import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import puppeteer from 'puppeteer';

import { getProfileDir, normalizeBrowser, prepareRunProfile } from './profiles.mjs';
import { evaluateYouTubeCase } from './youtube-assertions.mjs';
import { evaluateTwitchCase } from './twitch-matrix.mjs';
import { evaluateBilibiliCase } from './bilibili-matrix.mjs';

const EXTENSION_ITEMS = ['manifest.json', 'core', 'sites', 'popup', 'icons'];

export const TEST_BRIDGE_FILENAME = 'zm-test-bridge.js';

// Suffixes used when no explicit allow-list is supplied. An origin is allowed
// when it uses https: and its hostname equals a suffix or is a subdomain of it.
export const DEFAULT_ALLOWED_BRIDGE_HOST_SUFFIXES = [
  'youtube.com',
  'twitch.tv',
  'bilibili.com',
];

// Handshake + port helpers shared by the extension bridge script and the
// Node-side puppeteer wrappers. They reference only globals available both in
// a browser main world and in a Node test harness.
function bridgeHandshake(token, timeoutMs) {
  const channel = new MessageChannel();
  const port = channel.port1;
  let settled = false;
  let timer = null;

  return new Promise((resolve, reject) => {
    function onReady(event) {
      const data = event && event.data;
      if (!data || data.__zmBridgeReady !== true) return;
      if (settled) return;
      settled = true;
      cleanup();
      resolve(port);
    }

    function cleanup() {
      if (timer) clearTimeout(timer);
      port.removeEventListener('message', onReady);
    }

    timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      try {
        port.close();
      } catch {
        // ignore
      }
      reject(new Error('Bridge handshake timeout'));
    }, timeoutMs);

    port.addEventListener('message', onReady);
    port.start();
    // Hand the private port to the extension bridge over a one-time window.postMessage.
    window.postMessage({ __zmBridgeInit: token }, window.location.origin, [channel.port2]);
  });
}

function invokeBridgePort(port, action, payload, timeoutMs) {
  return new Promise((resolve, reject) => {
    const id = Date.now() + '-' + Math.random().toString(36).slice(2);
    let settled = false;

    function onReply(event) {
      const data = event && event.data;
      if (!data || data.__zmBridgeReply !== true || data.id !== id) return;
      if (settled) return;
      settled = true;
      cleanup();
      if (data.ok) resolve(data.result);
      else reject(new Error(String(data.error || 'Bridge call failed')));
    }

    function cleanup() {
      if (timer) clearTimeout(timer);
      port.removeEventListener('message', onReply);
    }

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error(`Bridge timeout for action "${action}"`));
    }, timeoutMs);

    port.addEventListener('message', onReply);
    if (typeof port.start === 'function') port.start();
    port.postMessage({ id, action, payload });
  });
}

export async function connectBridge(page, token, { timeoutMs = 8000 } = {}) {
  return page.evaluateHandle(bridgeHandshake, token, timeoutMs);
}

export async function callBridge(page, portHandle, action, payload = {}, { timeoutMs = 8000 } = {}) {
  return page.evaluate(invokeBridgePort, portHandle, action, payload, timeoutMs);
}

export function resolveBrowserExecutable({ browser, overrideBin } = {}) {
  const normalizedBrowser = normalizeBrowser(browser);

  if (normalizedBrowser === 'chrome') {
    let puppeteerChrome = null;
    try {
      puppeteerChrome = puppeteer.executablePath();
    } catch {
      puppeteerChrome = null;
    }
    const candidates = [
      overrideBin,
      process.env.CHROMIUM_BIN,
      process.env.CHROME_TEST_BIN,
      '/usr/bin/chromium',
      '/usr/bin/chromium-browser',
      puppeteerChrome,
    ].filter(Boolean);
    for (const candidate of candidates) {
      if (fs.existsSync(candidate)) return candidate;
    }
    throw new Error(
      'No Chromium / Chrome for Testing binary found. Install chromium, run `npm install`, or set CHROMIUM_BIN.'
    );
  }

  const candidates = [
    overrideBin,
    process.env.FIREFOX_BIN,
    '/usr/bin/firefox-developer-edition',
    '/usr/bin/firefox-nightly',
    '/usr/bin/firefox',
    '/usr/bin/firefox-esr',
  ].filter(Boolean);
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  throw new Error(
    'No Firefox binary found. Install Firefox Developer Edition or set FIREFOX_BIN.'
  );
}

export function buildTestExtensionDir({ repoRoot, token, allowedOrigins = null }) {
  if (typeof token !== 'string' || token.trim().length === 0) {
    throw new Error('buildTestExtensionDir requires a non-empty string token');
  }
  if (
    allowedOrigins !== null &&
    (!Array.isArray(allowedOrigins) ||
      allowedOrigins.some((o) => typeof o !== 'string' || o.trim().length === 0))
  ) {
    throw new Error('buildTestExtensionDir allowedOrigins must be null or an array of non-empty origin strings');
  }

  // Guardrail: the ephemeral test bridge must never be written into the tracked
  // repo. Refuse to build if it already exists there or is referenced by the
  // tracked manifest, so the copy-under-test stays strictly ephemeral.
  const bridgeInRepo = path.join(repoRoot, TEST_BRIDGE_FILENAME);
  if (fs.existsSync(bridgeInRepo)) {
    throw new Error(
      `Refusing to build test extension: "${TEST_BRIDGE_FILENAME}" already exists at ${bridgeInRepo}. The test bridge must stay ephemeral and never enter the tracked repo.`
    );
  }
  const trackedManifest = JSON.parse(
    fs.readFileSync(path.join(repoRoot, 'manifest.json'), 'utf8')
  );
  for (const cs of trackedManifest.content_scripts || []) {
    for (const ref of [...(cs.js || []), ...(cs.css || [])]) {
      if (path.posix.basename(String(ref).replaceAll('\\', '/')) === TEST_BRIDGE_FILENAME) {
        throw new Error(
          `Refusing to build test extension: tracked manifest.json references "${TEST_BRIDGE_FILENAME}". The test bridge must stay ephemeral.`
        );
      }
    }
  }

  const extDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zm-ext-'));
  for (const item of EXTENSION_ITEMS) {
    fs.cpSync(path.join(repoRoot, item), path.join(extDir, item), { recursive: true });
  }

  const bridgeCode = `(function () {
  const TOKEN = ${JSON.stringify(token)};
  const ALLOWED_ORIGINS = ${JSON.stringify(allowedOrigins)};
  const DEFAULT_SUFFIXES = ${JSON.stringify(DEFAULT_ALLOWED_BRIDGE_HOST_SUFFIXES)};
  let bound = false;
  let activePort = null;

  function originAllowed(origin) {
    if (ALLOWED_ORIGINS) {
      return ALLOWED_ORIGINS.indexOf(origin) !== -1;
    }
    try {
      const parsed = new URL(origin);
      if (parsed.protocol !== 'https:') return false;
      const host = parsed.hostname;
      for (let i = 0; i < DEFAULT_SUFFIXES.length; i++) {
        const suffix = DEFAULT_SUFFIXES[i];
        if (host === suffix || host.slice(-(suffix.length + 1)) === '.' + suffix) {
          return true;
        }
      }
    } catch (err) {
      return false;
    }
    return false;
  }

  async function onPortMessage(event) {
    const msg = event && event.data;
    const id = msg ? msg.id : undefined;
    const action = msg ? msg.action : undefined;
    const payload = msg ? msg.payload : undefined;
    try {
      let result;
      if (action === 'PING') {
        result = { ok: true, site: (window.ZenEngine && window.ZenEngine.siteKey) || null };
      } else if (action === 'SET_SETTINGS') {
        if (
          !payload ||
          typeof payload !== 'object' ||
          Array.isArray(payload) ||
          typeof payload.site !== 'string' ||
          payload.site.trim().length === 0 ||
          !payload.settings ||
          typeof payload.settings !== 'object' ||
          Array.isArray(payload.settings)
        ) {
          throw new Error('SET_SETTINGS payload must include a non-empty site and plain settings object');
        }
        const key = 'zm_settings_' + payload.site;
        await chrome.storage.local.set({ [key]: payload.settings });
        result = { ok: true };
      } else if (action === 'GET_SNAPSHOT') {
        result = await window.ZenEngine.collectDebugSnapshot();
      } else {
        throw new Error('Unsupported bridge action: ' + String(action));
      }
      activePort.postMessage({ __zmBridgeReply: true, id, ok: true, result });
    } catch (err) {
      activePort.postMessage({
        __zmBridgeReply: true,
        id,
        ok: false,
        error: String((err && err.message) || err),
      });
    }
  }

  function onHandshake(event) {
    if (bound) return;
    if (event.source !== window) return;
    if (event.origin !== window.location.origin) return;
    if (!event.data || event.data.__zmBridgeInit !== TOKEN) return;
    if (!originAllowed(event.origin)) return;
    if (!event.ports || event.ports.length !== 1) return;

    bound = true;
    try {
      event.stopImmediatePropagation();
    } catch (err) {
      // stopImmediatePropagation may be unavailable in some hosts
    }
    window.removeEventListener('message', onHandshake, true);

    const port = event.ports[0];
    activePort = port;
    port.addEventListener('message', onPortMessage);
    port.start();
    port.postMessage({ __zmBridgeReady: true });
  }

  window.addEventListener('message', onHandshake, true);
})();
`;

  fs.writeFileSync(path.join(extDir, TEST_BRIDGE_FILENAME), bridgeCode);

  const manifestPath = path.join(extDir, 'manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  for (const cs of manifest.content_scripts || []) {
    cs.js = [...(cs.js || []), TEST_BRIDGE_FILENAME];
  }
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));

  return {
    extDir,
    cleanup() {
      fs.rmSync(extDir, { recursive: true, force: true });
    },
  };
}


export async function runWithConcurrency(items, concurrency, worker) {
  const limit = Math.max(1, Math.min(Number(concurrency) || 1, items.length || 1));
  const results = new Array(items.length);
  let nextIndex = 0;

  async function runNext() {
    while (nextIndex < items.length) {
      const idx = nextIndex;
      nextIndex += 1;
      results[idx] = await worker(items[idx], idx);
    }
  }

  await Promise.all(Array.from({ length: limit }, () => runNext()));
  return results;
}

export function resolveGuiEnv({
  baseEnv = process.env,
  runtimeDir = null,
  x11Dir = '/tmp/.X11-unix',
} = {}) {
  const env = { ...baseEnv };
  const uid = typeof process.getuid === 'function' ? process.getuid() : null;
  const resolvedRuntimeDir =
    runtimeDir || env.XDG_RUNTIME_DIR || (uid !== null ? `/run/user/${uid}` : null);

  if (!env.XDG_RUNTIME_DIR && resolvedRuntimeDir && fs.existsSync(resolvedRuntimeDir)) {
    env.XDG_RUNTIME_DIR = resolvedRuntimeDir;
  }

  if (!env.WAYLAND_DISPLAY && resolvedRuntimeDir && fs.existsSync(resolvedRuntimeDir)) {
    try {
      const waylandSocket = fs
        .readdirSync(resolvedRuntimeDir)
        .filter((name) => /^wayland-\d+$/.test(name))
        .sort()[0];
      if (waylandSocket) {
        env.WAYLAND_DISPLAY = waylandSocket;
      }
    } catch {
      // Ignore unreadable runtime dir
    }
  }

  if (!env.DISPLAY && x11Dir && fs.existsSync(x11Dir)) {
    try {
      const xSocket = fs
        .readdirSync(x11Dir)
        .filter((name) => /^X\d+$/.test(name))
        .sort()[0];
      if (xSocket) {
        env.DISPLAY = `:${xSocket.slice(1)}`;
      }
    } catch {
      // Ignore unreadable X11 dir
    }
  }

  if (env.WAYLAND_DISPLAY && !env.MOZ_ENABLE_WAYLAND) {
    env.MOZ_ENABLE_WAYLAND = '1';
  }

  return env;
}

export function buildLoginBrowserArgs({
  browser,
  profileDir,
  startUrl = 'https://www.youtube.com/',
  startUrls = null,
}) {
  const normalizedBrowser = normalizeBrowser(browser);
  const urls =
    Array.isArray(startUrls) && startUrls.length > 0
      ? startUrls.filter(Boolean)
      : [startUrl].filter(Boolean);

  if (normalizedBrowser === 'chrome') {
    return [
      `--user-data-dir=${profileDir}`,
      '--password-store=basic',
      '--ozone-platform-hint=auto',
      '--no-first-run',
      '--no-default-browser-check',
      ...urls,
    ];
  }

  return ['-profile', profileDir, '-no-remote', ...urls];
}

export async function launchLoginBrowser({
  browser,
  profile,
  rootDir,
  startUrl = 'https://www.youtube.com/',
  startUrls = null,
  overrideBin,
}) {
  if (profile === 'guest') {
    throw new Error('The "guest" profile is always fresh/logged-out and does not need login.');
  }

  const normalizedBrowser = normalizeBrowser(browser);
  const profileDir = getProfileDir({ rootDir, browser: normalizedBrowser, profile });
  fs.mkdirSync(profileDir, { recursive: true });
  const executablePath = resolveBrowserExecutable({ browser: normalizedBrowser, overrideBin });

  // Spawn a clean, non-automated browser process so site logins never trigger webdriver blocks.
  const args = buildLoginBrowserArgs({
    browser: normalizedBrowser,
    profileDir,
    startUrl,
    startUrls,
  });

  const env = resolveGuiEnv();
  const child = spawn(executablePath, args, { stdio: 'inherit', env });
  const exitCode = await new Promise((resolve, reject) => {
    child.on('error', reject);
    child.on('exit', (code) => resolve(code ?? 0));
  });

  return { profileDir, executablePath, exitCode };
}

async function dismissYouTubeConsentIfPresent(page) {
  const url = page.url();
  if (!url.includes('consent.youtube.com') && !url.includes('consent.google.com')) {
    return;
  }
  await page.evaluate(() => {
    const buttons = Array.from(document.querySelectorAll('button, input[type="submit"]'));
    const target = buttons.find((el) =>
      /reject all|decline|全部拒絕|拒絕全部/i.test((el.textContent || el.value || '').trim())
    );
    if (target) target.click();
  });
  await page
    .waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 15000 })
    .catch(() => {});
}

export async function waitForYouTubeHydration(page, route, options = {}) {
  const {
    guideWaitMs = 2500,
    guideRetryWaitMs = 2500,
    guideMaxRetries = 2,
  } = options;

  await page.waitForFunction(
    () => document.documentElement.getAttribute('data-zm-site') === 'youtube',
    { timeout: 15000 }
  );

  await page
    .waitForSelector(route.readySelector, { timeout: 15000 })
    .catch(() => {});

  if (route.id === 'home') {
    await page
      .waitForFunction(
        () =>
          Boolean(
            document.querySelector('ytd-browse[page-subtype="home"]:not([hidden])') &&
              (document.querySelector('ytd-guide-renderer #sections > *') ||
                document.querySelector('#guide-button'))
          ),
        { timeout: 15000 }
      )
      .catch(() => {});

    if (route.openGuide) {
      // Wait for the guide sections to populate. YouTube may auto-open the
      // persistent drawer shortly after domcontentloaded, so never click the
      // guide button while it is already opened or while sections are empty.
      await page
        .waitForFunction(
          () =>
            document.querySelectorAll('ytd-guide-renderer #sections > *').length > 0,
          { timeout: guideWaitMs }
        )
        .catch(() => {});

      // Only click #guide-button when the drawer exists and is closed. Clicking
      // while sections === 0 (or while already opened) toggles the persistent
      // drawer CLOSED. Keep up to guideMaxRetries retry clicks, waiting up to
      // guideRetryWaitMs after each for sections > 0 && drawer[opened].
      for (let attempt = 0; attempt <= guideMaxRetries; attempt += 1) {
        const state = await page.evaluate(() => {
          const drawer = document.querySelector('tp-yt-app-drawer#guide');
          return {
            hasDrawer: Boolean(drawer),
            opened: Boolean(drawer && drawer.hasAttribute('opened')),
            sections: document.querySelectorAll('ytd-guide-renderer #sections > *').length,
          };
        });

        if (state.sections > 0 && (state.opened || !state.hasDrawer)) break;
        if (!state.hasDrawer) break;

        if (!state.opened) {
          const btn = await page.$('#guide-button button, #guide-button');
          if (btn) {
            await btn.click().catch(() => {});
          }
        }

        const ok = await page
          .waitForFunction(
            () => {
              const drawer = document.querySelector('tp-yt-app-drawer#guide');
              const sections =
                document.querySelectorAll('ytd-guide-renderer #sections > *').length;
              return sections > 0 && Boolean(drawer && drawer.hasAttribute('opened'));
            },
            { timeout: guideRetryWaitMs }
          )
          .then(() => true)
          .catch(() => false);
        if (ok) break;
        await waitForLayoutSettle(page, 400);
      }
    }
  } else if (route.id === 'search') {
    await page
      .waitForFunction(
        () => document.querySelectorAll('ytd-search:not([hidden]) ytd-video-renderer').length > 0,
        { timeout: 15000 }
      )
      .catch(() => {});
  } else if (route.id === 'watch') {
    await page
      .waitForFunction(
        () =>
          Boolean(
            document.querySelector('ytd-watch-flexy:not([hidden]) #above-the-fold') &&
              document.querySelector('ytd-watch-next-secondary-results-renderer')
          ),
        { timeout: 15000 }
      )
      .catch(() => {});

    // Mute/pause video and scroll briefly so lazy comments section mounts when available
    await page.evaluate(() => {
      const video = document.querySelector('video');
      if (video) {
        video.muted = true;
        video.pause();
      }
      window.scrollTo(0, 600);
    });
    await page
      .waitForFunction(
        () => Boolean(document.querySelector('ytd-watch-flexy:not([hidden]) #comments')),
        { timeout: 5000 }
      )
      .catch(() => {});
    await page.evaluate(() => window.scrollTo(0, 0));
  } else if (route.id === 'channel') {
    await page
      .waitForFunction(
        () => Boolean(document.querySelector('ytd-browse:not([hidden]) #contents')),
        { timeout: 15000 }
      )
      .catch(() => {});
  }

  await waitForLayoutSettle(page, 400);
}

async function waitForLayoutSettle(page, extraMs = 350) {
  await page.evaluate(
    (ms) =>
      new Promise((resolve) => {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            setTimeout(resolve, ms);
          });
        });
      }),
    extraMs
  );
}

const SITE_ATTR_PREFIX = Object.freeze({
  youtube: 'data-zm-yt_',
  twitch: 'data-zm-tw_',
  bilibili: 'data-zm-bi_',
});

const TWITCH_STATIC_ROOTS = new Set([
  'directory',
  'downloads',
  'jobs',
  'turbo',
  'p',
  'wallet',
  'inventory',
  'drops',
  'settings',
  'friends',
  'subscriptions',
  'videos',
  'clips',
  'search',
  'popout',
  'moderator',
  'u',
]);

export async function waitForTwitchHydration(page, route) {
  await page.waitForFunction(
    () => document.documentElement.getAttribute('data-zm-site') === 'twitch',
    { timeout: 15000 }
  );

  await page
    .waitForSelector(route.readySelector || 'nav.top-nav', { timeout: 15000 })
    .catch(() => {});

  if (route.id === 'home') {
    await page
      .waitForFunction(
        () =>
          Boolean(
            document.querySelector('#side-nav .side-nav-section') &&
              (document.querySelector('nav.top-nav [data-a-target="login-button"]') ||
                document.querySelector('nav.top-nav [data-a-target="top-nav-get-bits-button"]') ||
                document.querySelector('nav.top-nav [data-a-target="prime-offers-icon"]'))
          ),
        { timeout: 10000 }
      )
      .catch(() => {});
  } else if (route.id === 'browse') {
    await page
      .waitForFunction(
        () =>
          document.querySelectorAll(
            '#browse-root-main-content [data-target="directory-page__card-container"]'
          ).length > 0,
        { timeout: 15000 }
      )
      .catch(() => {});
  } else if (route.id === 'channel') {
    await page
      .waitForFunction(
        () => Boolean(document.querySelector('#live-channel-stream-information')),
        { timeout: 15000 }
      )
      .catch(() => {});

    await page.evaluate(() => {
      const video = document.querySelector('video');
      if (video) {
        video.muted = true;
        video.pause();
      }
      window.scrollTo(0, 600);
    });
    await page
      .waitForFunction(
        () => Boolean(document.querySelector('#live-channel-about-panel')),
        { timeout: 5000 }
      )
      .catch(() => {});
    await page.evaluate(() => window.scrollTo(0, 0));
  }

  await waitForLayoutSettle(page, 400);
}

export async function waitForBilibiliHydration(page, route) {
  const isNavDestroyed = (err) =>
    /Execution context was destroyed|Cannot find context with specified id|Target closed/i.test(
      String(err?.message || err)
    );

  // Bilibili overseas/guest sessions may perform a client-side locale redirect
  // (e.g. `/` -> `/en`, `/video/BV...` -> `/en/video/BV...`) shortly after
  // domcontentloaded. Retry once if a mid-hydration navigation destroys the context.
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      await page.waitForFunction(
        () => document.documentElement.getAttribute('data-zm-site') === 'bilibili',
        { timeout: 15000 }
      );

      await page
        .waitForSelector(route.readySelector || '.bili-header', { timeout: 15000 })
        .catch(() => {});

      if (route.id === 'home') {
        await page
          .waitForFunction(
            () =>
              document.querySelectorAll(
                '.feed2 .bili-feed-card, .bili-feed4-layout .bili-feed-card, .recommended-container_overseas .bili-video-card'
              ).length > 0,
            { timeout: 15000 }
          )
          .catch(() => {});
      } else if (route.id === 'search') {
        await page
          .waitForFunction(
            () => document.querySelectorAll('.search-page-wrapper .bili-video-card').length > 0,
            { timeout: 15000 }
          )
          .catch(() => {});
      } else if (route.id === 'video') {
        await page
          .waitForFunction(
            () => Boolean(document.querySelector('.bpx-player-container, #viewbox_report')),
            { timeout: 15000 }
          )
          .catch(() => {});

        await page
          .waitForFunction(
            () => Boolean(document.querySelector('.bpx-player-video-wrap video, video')),
            { timeout: 4000 }
          )
          .catch(() => {});

        await page.evaluate(() => {
          const pauseVideo = (video) => {
            if (!video) return;
            video.muted = true;
            video.pause();
            if (!video.dataset.zmMatrixPaused) {
              video.dataset.zmMatrixPaused = '1';
              video.addEventListener('play', () => {
                video.muted = true;
                video.pause();
              });
            }
          };
          document.querySelectorAll('video').forEach(pauseVideo);
          window.scrollTo(0, 700);
        });
        await page
          .waitForFunction(
            () => Boolean(document.querySelector('#commentapp')),
            { timeout: 5000 }
          )
          .catch(() => {});
        await page.evaluate(() => {
          document.querySelectorAll('video').forEach((video) => {
            video.muted = true;
            video.pause();
          });
          window.scrollTo(0, 0);
        });
      }

      await waitForLayoutSettle(page, 600);
      return;
    } catch (err) {
      if (attempt === 0 && isNavDestroyed(err)) {
        await page.waitForNavigation({ waitUntil: 'load', timeout: 15000 }).catch(() => {});
        continue;
      }
      throw err;
    }
  }
}

export async function waitForSiteHydration(page, route, options = {}) {
  const site = route.site || 'youtube';
  if (site === 'twitch') return waitForTwitchHydration(page, route);
  if (site === 'bilibili') return waitForBilibiliHydration(page, route);
  return waitForYouTubeHydration(page, route, options);
}

export async function waitForSettingsSynced(page, settings, site = 'youtube') {
  const attrPrefix = SITE_ATTR_PREFIX[site] || `data-zm-${site}_`;
  const expectedEntries = Object.entries(settings)
    .filter(([, v]) => v !== false && v !== undefined)
    .map(([k, v]) => [`data-zm-${k}`.toLowerCase(), String(v)]);

  await page.waitForFunction(
    ({ expectedEntries, attrPrefix }) => {
      const root = document.documentElement;
      const actualAttrs = Array.from(root.attributes)
        .filter((a) => a.name.toLowerCase().startsWith(attrPrefix))
        .map((a) => [a.name.toLowerCase(), a.value]);
      if (actualAttrs.length !== expectedEntries.length) return false;
      const actualMap = new Map(actualAttrs);
      return expectedEntries.every(([name, val]) => actualMap.get(name) === val);
    },
    { timeout: 6000 },
    { expectedEntries, attrPrefix }
  );
}

export async function collectSiteRouteMetrics(page, site, routeId) {
  if (site === 'youtube' || !site) {
    return collectRouteMetrics(page, routeId);
  }

  if (site === 'twitch') {
    return page.evaluate((routeId) => {
      const isVisibleEl = (el) => {
        if (!el) return false;
        try {
          const style = getComputedStyle(el);
          if (style.display === 'none' || style.visibility === 'hidden') return false;
          const rect = el.getBoundingClientRect();
          return rect.width > 0 && rect.height > 0;
        } catch {
          return false;
        }
      };

      try {
        const metrics = {};

        const nonPromoRightNavSelectors = [
          'nav.top-nav [data-a-target="login-button"]',
          'nav.top-nav [data-a-target="signup-button"]',
          'nav.top-nav [data-a-target="user-menu-toggle"]',
          'nav.top-nav [data-a-target="notifications-button"]',
          'nav.top-nav [data-a-target="whisper-box-button"]',
          'nav.top-nav [data-test-selector="onsite-notifications-button"]',
          'nav.top-nav [data-test-selector="anon-user-menu__login-button"]',
          'nav.top-nav [data-test-selector="anon-user-menu__sign-up-button"]',
        ];
        metrics.visibleNonPromoRightNavButtons = Array.from(
          new Set(document.querySelectorAll(nonPromoRightNavSelectors.join(',')))
        ).filter(isVisibleEl).length;

        const stickyFooter = document.querySelector('#twilight-sticky-footer-root');
        if (stickyFooter && isVisibleEl(stickyFooter)) {
          const hasNonPromoMarker = Boolean(
            stickyFooter.querySelector(
              '[role="alert"], [role="alertdialog"], [role="dialog"], [data-a-target*="consent" i], [data-test-selector*="consent" i], [class*="consent" i], [class*="cookie" i], a[href*="cookie"], a[href*="privacy"]'
            )
          );
          const hasExplicitPromoMarker = Boolean(
            stickyFooter.querySelector(
              '.upsell-bottom-banner__coolcat, a[href*="annual-recap"], a[href*="/turbo"], a[href*="prime"], button[data-a-target="signup-button"]'
            )
          );
          const hasBannerClass = Boolean(stickyFooter.querySelector('[class*="banner--"]'));
          metrics.stickyFooterNonPromoVisible =
            !hasExplicitPromoMarker && (hasNonPromoMarker || !hasBannerClass);
        } else {
          metrics.stickyFooterNonPromoVisible = false;
        }

        if (routeId === 'home') {
          metrics.visibleSidebarViewerCounts = Array.from(
            document.querySelectorAll(
              '#side-nav .side-nav-card__live-status, #side-nav [data-a-target="side-nav-live-status"]'
            )
          ).filter(isVisibleEl).length;
          metrics.visibleHomeCardTags = Array.from(
            document.querySelectorAll(
              '#front-page-main-content .tw-tag, [data-a-target="front-page-main-content"] .tw-tag, [data-a-target="front-page-carousel"] .tw-tag, .front-page-carousel .tw-tag'
            )
          ).filter(isVisibleEl).length;
        }

        if (routeId === 'browse') {
          metrics.browseVisibleCards = Array.from(
            document.querySelectorAll(
              '#browse-root-main-content [data-target="directory-page__card-container"]'
            )
          ).filter(isVisibleEl).length;
        }

        if (routeId === 'channel') {
          const player = document.querySelector('.video-player, #channel-player');
          metrics.playerVisible = isVisibleEl(player);

          const goalSelectors = [
            '.about-section .about-section__actions > div:has([role="region"] [role="progressbar"])',
            '#live-channel-stream-information [data-a-target*="goal"]',
            '#live-channel-stream-information [data-test-selector*="goal"]',
            '.drops-campaign-callout',
            '.goal-bar',
            '.right-column [class*="dropsHighlight"]',
          ];
          metrics.visibleAboutGoalCards = Array.from(
            new Set(document.querySelectorAll(goalSelectors.join(',')))
          ).filter(isVisibleEl).length;

          metrics.visibleNonGoalAboutRegions = Array.from(
            new Set(
              document.querySelectorAll(
                '.about-section [role="region"], #live-channel-about-panel [role="region"]'
              )
            )
          ).filter((el) => {
            if (el.querySelector('[role="progressbar"]')) return false;
            if (
              el.matches(
                '[data-a-target*="goal"], [data-test-selector*="goal"], [data-a-target*="drops"], [data-test-selector*="drops"]'
              ) ||
              el.querySelector(
                '[data-a-target*="goal"], [data-test-selector*="goal"], [data-a-target*="drops"], [data-test-selector*="drops"]'
              )
            ) {
              return false;
            }
            return isVisibleEl(el);
          }).length;

          metrics.visibleLeaderboards = Array.from(
            new Set(
              document.querySelectorAll(
                '.channel-leaderboard, .hype-train-banner, .right-column [data-testid="leaderboard-top-three-entry"], .right-column [class*="bitsLeaderboard"], .right-column [class*="channelLeaderboard"]'
              )
            )
          ).filter(isVisibleEl).length;

          metrics.visibleHighlights = Array.from(
            new Set(
              document.querySelectorAll(
                '.community-highlight-stack__card, .sticky-community-highlight, .pinned-chat-message-card'
              )
            )
          ).filter(isVisibleEl).length;

          metrics.chatCalloutNonPromoVisible = Array.from(
            document.querySelectorAll(
              '.chat-input [data-test-selector="chat-private-callout-queue__callout-container"]'
            )
          ).some((el) => {
            if (!isVisibleEl(el)) return false;
            const nonPromoSelector =
              '[role="alert"], [role="alertdialog"], [data-test-selector*="moderation" i], [data-test-selector*="timeout" i], [data-test-selector*="ban" i], [data-test-selector*="verify" i], [data-test-selector*="verification" i], [data-a-target*="verify" i], [data-a-target*="moderation" i], a[href*="/settings/security"], a[href*="community-guidelines"]';
            return el.matches(nonPromoSelector) || Boolean(el.querySelector(nonPromoSelector));
          });
        }

        return metrics;
      } catch {
        return {};
      }
    }, routeId);
  }

  if (site === 'bilibili') {
    return page.evaluate((routeId) => {
      const isVisibleEl = (el) => {
        if (!el) return false;
        try {
          const style = getComputedStyle(el);
          if (style.display === 'none' || style.visibility === 'hidden') return false;
          const rect = el.getBoundingClientRect();
          return rect.width > 0 && rect.height > 0;
        } catch {
          return false;
        }
      };

      try {
        const metrics = {};

        if (routeId === 'home') {
          const homeScope = ':is(.feed2, .bili-feed4-layout, .recommended-container_overseas)';
          metrics.visibleBigMember = Array.from(
            document.querySelectorAll(
              '.right-entry .vip-entry, .right-entry .overseas-vip-entry, .right-entry a[href*="//account.bilibili.com/big"]'
            )
          ).filter(isVisibleEl).length;

          metrics.visibleDownloadClient = Array.from(
            document.querySelectorAll(
              '.left-entry a[href*="//app.bilibili.com"], .left-entry .download-notify-entry-wrap'
            )
          ).filter(isVisibleEl).length;

          metrics.visibleHomeFeedCards = Array.from(
            document.querySelectorAll(
              `${homeScope} .bili-feed-card, ${homeScope} .feed-card:not(:has(.bili-feed-card))`
            )
          ).filter(isVisibleEl).length;

          const adMarkers = [
            '.bili-video-card__info--ad',
            '.bili-video-card__info--creative-ad',
            '.ad-report',
            'a[href*="cm.bilibili.com"]',
          ];
          metrics.visibleHomeAds = Array.from(
            new Set(
              document.querySelectorAll(
                [
                  ...adMarkers.map((m) => `${homeScope} .bili-feed-card:has(${m})`),
                  ...adMarkers.map(
                    (m) => `${homeScope} .feed-card:not(:has(.bili-feed-card)):has(${m})`
                  ),
                ].join(',')
              )
            )
          ).filter(isVisibleEl).length;
        }

        if (routeId === 'search') {
          metrics.visibleSearchVideoCards = Array.from(
            document.querySelectorAll('.search-page-wrapper .bili-video-card')
          ).filter(isVisibleEl).length;

          metrics.visibleSearchAds = Array.from(
            new Set(
              document.querySelectorAll(
                [
                  '.search-page-wrapper .activity-banner',
                  '.search-page-wrapper .search-activity',
                  '.search-page-wrapper .brand-ad-list',
                  '.search-page-wrapper .activity-game-list',
                  '.search-page-wrapper .bili-video-card:has(.bili-video-card__info--ad)',
                  '.search-page-wrapper .bili-video-card:has(.bili-video-card__info--creative-ad)',
                  '.search-page-wrapper .bili-video-card:has(.bili-video-card__stats--ad)',
                  '.search-page-wrapper .bili-video-card:has(a[href*="cm.bilibili.com"])',
                ].join(',')
              )
            )
          ).filter(isVisibleEl).length;
        }

        if (routeId === 'video') {
          const player = document.querySelector('.bpx-player-container');
          metrics.playerVisible = isVisibleEl(player);
          metrics.visibleRecommendedVideos = Array.from(
            document.querySelectorAll('.right-container .recommend-list-v1 .video-page-card-small')
          ).filter(isVisibleEl).length;
        }

        return metrics;
      } catch {
        return {};
      }
    }, routeId);
  }

  return {};
}

async function extractTwitchLiveChannelUrl(page) {
  const staticRoots = Array.from(TWITCH_STATIC_ROOTS);
  return page.evaluate((staticRootsList) => {
    const blocked = new Set(staticRootsList);
    const toCleanUrl = (href) => {
      try {
        const parsed = new URL(href, 'https://www.twitch.tv/');
        if (!parsed.hostname.endsWith('twitch.tv')) return null;
        const segments = parsed.pathname.split('/').filter(Boolean);
        if (segments.length !== 1) return null;
        if (blocked.has(segments[0].toLowerCase())) return null;
        return `https://www.twitch.tv/${segments[0]}`;
      } catch {
        return null;
      }
    };

    const sideLinks = document.querySelectorAll(
      '#side-nav a.side-nav-card__link[href^="/"]:not(.side-nav-card__link--offline)'
    );
    for (const a of sideLinks) {
      const url = toCleanUrl(a.getAttribute('href'));
      if (url) return url;
    }

    const previewLinks = document.querySelectorAll(
      '#browse-root-main-content a[data-a-target="preview-card-image-link"][href^="/"]'
    );
    for (const a of previewLinks) {
      const url = toCleanUrl(a.getAttribute('href'));
      if (url) return url;
    }

    return null;
  }, staticRoots);
}

async function extractBilibiliVideoUrl(page) {
  return page.evaluate(() => {
    const links = document.querySelectorAll('a[href*="/video/BV"]');
    for (const a of links) {
      try {
        const parsed = new URL(a.getAttribute('href'), 'https://www.bilibili.com/');
        if (!parsed.hostname.endsWith('bilibili.com')) continue;
        const match = parsed.pathname.match(/\/video\/(BV[0-9A-Za-z]+)/);
        if (match) return `https://www.bilibili.com/video/${match[1]}/`;
      } catch {
        // ignore invalid href
      }
    }
    return null;
  });
}

async function resolveDynamicRouteUrl(page, route, discoveredUrls) {
  if (route.url !== 'auto') return route.url;
  const site = route.site || 'youtube';

  if (discoveredUrls[site]) return discoveredUrls[site];

  if (site === 'twitch') {
    await page.goto('https://www.twitch.tv/', { waitUntil: 'domcontentloaded', timeout: 45000 });
    await waitForTwitchHydration(page, { id: 'home', readySelector: 'nav.top-nav' });
    let url = await extractTwitchLiveChannelUrl(page);
    if (!url) {
      await page.goto('https://www.twitch.tv/directory/all', {
        waitUntil: 'domcontentloaded',
        timeout: 45000,
      });
      await waitForTwitchHydration(page, { id: 'browse', readySelector: 'nav.top-nav' });
      url = await extractTwitchLiveChannelUrl(page);
    }
    if (!url) {
      throw new Error('Could not discover a live Twitch channel URL automatically. Pass --channel-url.');
    }
    discoveredUrls.twitch = url;
    return url;
  }

  if (site === 'bilibili') {
    await page.goto('https://www.bilibili.com/', { waitUntil: 'domcontentloaded', timeout: 45000 });
    await waitForBilibiliHydration(page, { id: 'home', readySelector: '.bili-header' });
    const url = (await extractBilibiliVideoUrl(page)) || 'https://www.bilibili.com/video/BV1GJ411x7h7/';
    discoveredUrls.bilibili = url;
    return url;
  }

  throw new Error(`No dynamic URL resolver for site "${site}" route "${route.id}"`);
}

async function collectRouteMetrics(page, routeId) {
  return page.evaluate((routeId) => {
    const isVisibleEl = (el) => {
      if (!el) return false;
      try {
        const style = getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden') return false;
        const rect = el.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0;
      } catch {
        return false;
      }
    };

    // Never throw on null/detached elements during SPA transitions.
    try {
    if (routeId === 'search') {
      const items = Array.from(
        document.querySelectorAll('ytd-search:not([hidden]) ytd-video-renderer')
      ).filter(isVisibleEl);
      return { searchResultCount: items.length };
    }

    if (routeId === 'watch') {
      const player = document.querySelector(
        'ytd-watch-flexy:not([hidden]) #movie_player, ytd-watch-flexy:not([hidden]) #player, ytd-watch-flexy:not([hidden]) ytd-player'
      );
      return { playerVisible: isVisibleEl(player) };
    }

    if (routeId === 'channel') {
      const browse = document.querySelector(
        'ytd-browse:not([hidden]):not([page-subtype="home"])'
      );
      const contents = browse?.querySelector('#contents');
      return { channelContentsVisible: isVisibleEl(contents) };
    }

    if (routeId === 'subscriptions') {
      const browse = document.querySelector('ytd-browse[page-subtype="subscriptions"]:not([hidden])');
      if (!browse) return {};
      const visibleShortsShelves = Array.from(
        browse.querySelectorAll('ytd-rich-section-renderer')
      ).filter(
        (sec) =>
          isVisibleEl(sec) &&
          (Boolean(sec.querySelector('ytd-rich-shelf-renderer[is-shorts]')) ||
            Boolean(sec.querySelector('a[href*="/shorts"]')))
      ).length;
      return { subscriptionsVisibleShortsShelves: visibleShortsShelves };
    }

    return {};
    } catch {
      return {};
    }
  }, routeId);
}

export async function runSessionRoutes({
  repoRoot,
  browser: rawBrowserName,
  profile,
  routes,
  rootDir,
  screenshotsDir,
  headless = true,
  overrideBin,
  onProgress = () => {},
}) {
  const browserName = normalizeBrowser(rawBrowserName);
  const sessionKey = `${browserName}:${profile}`;
  const token = crypto.randomBytes(24).toString('hex');

  let preparedProfile = null;
  let testExt = null;
  let browser = null;
  const results = [];

  try {
    const executablePath = resolveBrowserExecutable({ browser: browserName, overrideBin });
    preparedProfile = await prepareRunProfile({ rootDir, browser: browserName, profile });
    testExt = buildTestExtensionDir({ repoRoot, token });
    const guiEnv = headless ? undefined : resolveGuiEnv();
    const launchOptions =
      browserName === 'chrome'
        ? {
            browser: 'chrome',
            executablePath,
            headless,
            pipe: true,
            userDataDir: preparedProfile.runDir,
            enableExtensions: true,
            ...(guiEnv ? { env: guiEnv } : {}),
            args: [
              '--no-first-run',
              '--no-default-browser-check',
              '--password-store=basic',
              ...(headless ? [] : ['--ozone-platform-hint=auto']),
              '--window-size=1440,900',
            ],
          }
        : {
            browser: 'firefox',
            executablePath,
            headless,
            userDataDir: preparedProfile.runDir,
            enableExtensions: true,
            ...(guiEnv ? { env: guiEnv } : {}),
            extraPrefsFirefox: {
              'xpinstall.signatures.required': false,
              'media.volume_scale': '0.0',
            },
          };

    browser = await puppeteer.launch(launchOptions);
    await browser.installExtension(testExt.extDir);

    const page = await browser.newPage();
    await page.setViewport({ width: 1440, height: 900 });

    let currentErrors = [];
    page.on('pageerror', (err) => {
      currentErrors.push(String(err?.stack || err));
    });

    const discoveredUrls = {};
    for (const route of routes) {
      const site = route.site || 'youtube';
      let baselineSnapshot = null;
      let baselineDomMetrics = null;
      let bridgePort = null;
      let targetUrl = route.url;

      try {
        targetUrl = await resolveDynamicRouteUrl(page, route, discoveredUrls);
        await page.goto(targetUrl, {
          waitUntil: site === 'bilibili' ? 'load' : 'domcontentloaded',
          timeout: 45000,
        });
        if (site === 'youtube') {
          await dismissYouTubeConsentIfPresent(page);
        }
        await waitForSiteHydration(page, route);

        if (site === 'twitch' && !discoveredUrls.twitch && (route.id === 'home' || route.id === 'browse')) {
          const discovered = await extractTwitchLiveChannelUrl(page);
          if (discovered) discoveredUrls.twitch = discovered;
        } else if (site === 'bilibili' && !discoveredUrls.bilibili && route.id === 'home') {
          const discovered = await extractBilibiliVideoUrl(page);
          if (discovered) discoveredUrls.bilibili = discovered;
        }

        // Connect the private bridge once per route. A handshake failure here
        // fails every preset for this route rather than silently degrading.
        bridgePort = await connectBridge(page, token);
      } catch (navErr) {
        for (const preset of route.presets) {
          results.push({
            site,
            sessionKey,
            browser: browserName,
            profile,
            routeId: route.id,
            presetId: preset.id,
            status: 'fail',
            error: `Navigation failed for ${targetUrl}: ${String(navErr)}`,
            checks: [],
            snapshot: null,
            screenshotRelPath: null,
          });
        }
        if (bridgePort) await bridgePort.dispose().catch(() => {});
        continue;
      }

      try {
        for (const preset of route.presets) {
          currentErrors = [];
          onProgress({ sessionKey, site, routeId: route.id, presetId: preset.id });

          try {
            await callBridge(page, bridgePort, 'SET_SETTINGS', {
              site,
              settings: preset.settings,
            });
            await waitForSettingsSynced(page, preset.settings, site);
            await waitForLayoutSettle(page, 350);

            const snapshot = await callBridge(page, bridgePort, 'GET_SNAPSHOT', {});
            const domMetrics = await collectSiteRouteMetrics(page, site, route.id);

            if (preset.id === 'baseline') {
              baselineSnapshot = snapshot;
              baselineDomMetrics = domMetrics;
            }

            let screenshotRelPath = null;
            if (screenshotsDir) {
              fs.mkdirSync(screenshotsDir, { recursive: true });
              const filename =
                site === 'youtube'
                  ? `${browserName}__${profile}__${route.id}__${preset.id}.png`
                  : `${site}__${browserName}__${profile}__${route.id}__${preset.id}.png`;
              const fullPath = path.join(screenshotsDir, filename);
              await page.screenshot({ path: fullPath, fullPage: false });
              screenshotRelPath = path.posix.join('screenshots', filename);
            }

            const evalArgs = {
              routeId: route.id,
              presetId: preset.id,
              settings: preset.settings,
              baselineSnapshot: baselineSnapshot || snapshot,
              activeSnapshot: snapshot,
              pageErrors: [...currentErrors],
              domMetrics,
              baselineDomMetrics: baselineDomMetrics || domMetrics,
            };
            const evaluation =
              site === 'twitch'
                ? evaluateTwitchCase(evalArgs)
                : site === 'bilibili'
                  ? evaluateBilibiliCase(evalArgs)
                  : evaluateYouTubeCase(evalArgs);

            results.push({
              site,
              sessionKey,
              browser: browserName,
              profile,
              routeId: route.id,
              presetId: preset.id,
              status: evaluation.status,
              checks: evaluation.checks,
              snapshot,
              domMetrics,
              screenshotRelPath,
            });
          } catch (caseErr) {
            results.push({
              site,
              sessionKey,
              browser: browserName,
              profile,
              routeId: route.id,
              presetId: preset.id,
              status: 'fail',
              error: String(caseErr?.stack || caseErr),
              checks: [],
              snapshot: null,
              screenshotRelPath: null,
            });
          }
        }
      } finally {
        if (bridgePort) {
          await page
            .evaluate((port) => {
              try {
                port.close();
              } catch {
                // ignore
              }
            }, bridgePort)
            .catch(() => {});
          await bridgePort.dispose().catch(() => {});
        }
      }
    }
  } finally {
    if (browser) {
      await browser.close().catch(() => {});
    }
    if (testExt) {
      testExt.cleanup();
    }
    if (preparedProfile) {
      await preparedProfile.cleanup();
    }
  }

  return results;
}
