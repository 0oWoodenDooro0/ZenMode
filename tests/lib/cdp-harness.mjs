// Shared zero-dependency Chromium CDP test harness (issue #72).
// Pure Node built-ins only: used by youtube/twitch/bilibili regression suites.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

// Browser-side visibility helpers, injected into every fixture page so tests
// can call vis(sel) / isElementVisible(el) directly. vis(sel) returns
// true/false when the selector matches at least one node, and throws when it
// matches none (so missing-element typos never silently pass either
// `assert.equal(vis(...), false)` or `!vis(...)` assertions).
export const VIS_HELPER_JS = `
  window.isElementVisible = (el) => {
    if (!el) return false;
    let node = el;
    while (node && node.nodeType === 1) {
      if (getComputedStyle(node).display === 'none') return false;
      node = node.parentElement;
    }
    return true;
  };
  window.vis = (sel) => {
    const nodes = document.querySelectorAll(sel);
    if (!nodes.length) throw new Error('vis: no elements matched selector "' + sel + '"');
    return Array.from(nodes).every(window.isElementVisible);
  };
`;

export function findChromeBinary({ env = process.env, existsSync = fs.existsSync } = {}) {
  const candidates = [
    env.CHROME_BIN,
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/google-chrome',
  ].filter(Boolean);
  for (const bin of candidates) {
    if (existsSync(bin)) return bin;
  }
  throw new Error('No Chrome/Chromium binary found (set CHROME_BIN to override)');
}

export class CDPClient {
  constructor(url) {
    this.url = url;
    this.id = 0;
    this.pending = new Map();
    this.events = [];
  }
  async connect() {
    this.ws = new WebSocket(this.url);
    await new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve, { once: true });
      this.ws.addEventListener('error', reject, { once: true });
    });
    this.ws.addEventListener('close', () => {
      // Fail fast: reject everything still in flight instead of hanging forever.
      for (const { reject } of this.pending.values()) {
        reject(new Error('CDP connection closed'));
      }
      this.pending.clear();
    });
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(JSON.stringify(msg.error)));
        else resolve(msg.result);
      } else if (msg.method) {
        this.events.push(msg);
      }
    });
  }
  send(method, params = {}, sessionId = undefined) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return Promise.reject(new Error('CDP connection closed'));
    }
    const id = ++this.id;
    const payload = { id, method, params };
    if (sessionId) payload.sessionId = sessionId;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify(payload));
    });
  }
  close() {
    this.ws?.close();
  }
}

function isProcessAlive(proc) {
  return Boolean(proc && proc.exitCode === null && proc.signalCode === null);
}

function killProcessGroup(proc, signal) {
  if (!proc?.pid) return;
  if (process.platform !== 'win32') {
    try {
      process.kill(-proc.pid, signal);
      return;
    } catch {
      // Process group already gone; fall through to direct kill if needed.
    }
  }
  if (isProcessAlive(proc)) {
    try {
      proc.kill(signal);
    } catch {
      // Already exited.
    }
  }
}

async function stopChrome(proc, signal, timeoutMs) {
  if (!isProcessAlive(proc)) return;
  let timer;
  let onExit;
  const exited = new Promise((resolve) => {
    onExit = resolve;
    proc.once('exit', onExit);
  });
  const timedOut = new Promise((resolve) => {
    timer = setTimeout(resolve, timeoutMs);
    timer.unref?.();
  });
  proc.kill(signal);
  try {
    await Promise.race([exited, timedOut]);
  } finally {
    clearTimeout(timer);
    proc.off('exit', onExit);
  }
}

export async function launchCdpBrowser({ tempPrefix = 'zm-test-', chromeBin } = {}) {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), tempPrefix));
  const cleanupDir = () => fs.promises.rm(userDataDir, {
    recursive: true,
    force: true,
    maxRetries: 10,
    retryDelay: 100,
  });

  let chrome;
  try {
    chrome = spawn(chromeBin || findChromeBinary(), [
      '--headless=new',
      '--no-sandbox',
      '--disable-gpu',
      '--mute-audio',
      '--window-size=1440,900',
      '--remote-debugging-port=0',
      `--user-data-dir=${userDataDir}`,
      'about:blank',
    ], {
      stdio: ['ignore', 'ignore', 'pipe'],
      detached: process.platform !== 'win32',
    });
  } catch (err) {
    await cleanupDir();
    throw err;
  }

  let cdp;
  try {
    const stderr = [];
    const wsUrl = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        cleanupListeners();
        reject(new Error('Chrome start timeout: ' + stderr.join('')));
      }, 15000);
      const onData = (chunk) => {
        const text = chunk.toString();
        stderr.push(text);
        const m = text.match(/DevTools listening on (ws:\/\/[^\s]+)/);
        if (m) {
          clearTimeout(timer);
          cleanupListeners();
          resolve(m[1]);
        }
      };
      const onExit = (code) => {
        clearTimeout(timer);
        cleanupListeners();
        reject(new Error(`Chrome exited (${code}): ${stderr.join('')}`));
      };
      const onError = (err) => {
        clearTimeout(timer);
        cleanupListeners();
        reject(new Error(`Chrome spawn error: ${err.message}`));
      };
      const cleanupListeners = () => {
        chrome.stderr.off('data', onData);
        chrome.stderr.resume();
        chrome.off('exit', onExit);
        chrome.off('error', onError);
      };
      chrome.stderr.on('data', onData);
      chrome.once('exit', onExit);
      chrome.once('error', onError);
    });

    cdp = new CDPClient(wsUrl);
    await cdp.connect();
  } catch (err) {
    cdp?.close();
    await stopChrome(chrome, 'SIGKILL', 1000);
    killProcessGroup(chrome, 'SIGKILL');
    await cleanupDir();
    throw err;
  }

  let closed = false;
  async function close() {
    if (closed) return;
    closed = true;
    try {
      await cdp.send('Browser.close');
    } catch {
      // Browser may already be gone; SIGTERM below handles it.
    }
    cdp.close();
    await stopChrome(chrome, 'SIGTERM', 3000);
    if (isProcessAlive(chrome)) {
      await stopChrome(chrome, 'SIGKILL', 1000);
    }
    killProcessGroup(chrome, 'SIGKILL');
    await cleanupDir();
  }

  return { cdp, chrome, userDataDir, close };
}
