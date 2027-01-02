import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  VIS_HELPER_JS,
  findChromeBinary,
  CDPClient,
  launchCdpBrowser,
} from './lib/cdp-harness.mjs';

describe('findChromeBinary', () => {
  it('prefers CHROME_BIN when it exists', () => {
    const bin = findChromeBinary({
      env: { CHROME_BIN: '/opt/custom/chrome' },
      existsSync: (p) => p === '/opt/custom/chrome',
    });
    assert.equal(bin, '/opt/custom/chrome');
  });

  it('prefers /usr/bin/chromium over google-chrome candidates for --load-extension support', () => {
    const existing = new Set(['/usr/bin/google-chrome-stable', '/usr/bin/google-chrome', '/usr/bin/chromium']);
    const bin = findChromeBinary({ env: {}, existsSync: (p) => existing.has(p) });
    assert.equal(bin, '/usr/bin/chromium');
  });

  it('falls back to google-chrome when no chromium candidate exists', () => {
    const existing = new Set(['/usr/bin/google-chrome-stable', '/usr/bin/google-chrome']);
    const bin = findChromeBinary({ env: {}, existsSync: (p) => existing.has(p) });
    assert.equal(bin, '/usr/bin/google-chrome-stable');
  });

  it('throws when no candidate binary exists', () => {
    assert.throws(
      () => findChromeBinary({ env: {}, existsSync: () => false }),
      /No Chrome\/Chromium binary found \(set CHROME_BIN to override\)/,
    );
  });
});

describe('CDPClient + launchCdpBrowser integration', () => {
  it('launches headless Chromium, evaluates VIS_HELPER_JS, and closes idempotently', async () => {
    const browser = await launchCdpBrowser({ tempPrefix: 'zm-harness-test-' });
    try {
      assert.ok(browser.cdp instanceof CDPClient, 'browser.cdp should be a CDPClient instance');
      assert.ok(fs.existsSync(browser.userDataDir), 'userDataDir should exist while running');

      const { targetId } = await browser.cdp.send('Target.createTarget', { url: 'about:blank' });
      const { sessionId } = await browser.cdp.send('Target.attachToTarget', { targetId, flatten: true });
      await browser.cdp.send('Runtime.enable', {}, sessionId);

      const evalJs = async (expression) => {
        const res = await browser.cdp.send(
          'Runtime.evaluate',
          { expression, awaitPromise: true, returnByValue: true },
          sessionId,
        );
        if (res.exceptionDetails) {
          throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text);
        }
        return res.result.value;
      };

      await evalJs(VIS_HELPER_JS);
      await evalJs(`document.body.innerHTML =
        '<div id="a">A</div>' +
        '<div id="b" style="display:none">B</div>' +
        '<div style="display:none"><div id="c">C</div></div>'`);

      assert.equal(await evalJs(`vis('#a')`), true, 'visible element must report true');
      assert.equal(await evalJs(`vis('#b')`), false, 'display:none element must report false');
      assert.equal(await evalJs(`vis('#c')`), false, 'element under hidden ancestor must report false');
      await assert.rejects(
        () => evalJs(`vis('#missing')`),
        /vis: no elements matched selector "#missing"/,
        'vis() must throw when selector matches no nodes',
      );

      // Protocol errors surface as rejected sends.
      await assert.rejects(() => browser.cdp.send('Totally.Not.A.CDPMethod'));

      // Push notifications (e.g. Runtime.executionContextCreated after Runtime.enable) are recorded.
      assert.ok(
        browser.cdp.events.some((e) => e.method === 'Runtime.executionContextCreated'),
        'cdp.events should record push notifications',
      );

      await browser.cdp.send('Target.closeTarget', { targetId });
    } finally {
      await browser.close();
      await browser.close(); // idempotent
    }

    assert.ok(!fs.existsSync(browser.userDataDir), 'userDataDir must be removed after close');
    assert.ok(
      browser.chrome.exitCode !== null || browser.chrome.killed,
      'chrome process must be terminated after close',
    );
  });

  it('fails fast (rejects pending and post-close sends) when the browser process dies', async () => {
    const browser = await launchCdpBrowser({ tempPrefix: 'zm-harness-die-test-' });
    try {
      const { targetId } = await browser.cdp.send('Target.createTarget', { url: 'about:blank' });
      const { sessionId } = await browser.cdp.send('Target.attachToTarget', { targetId, flatten: true });
      // Never-resolving evaluate guarantees the request is still in-flight when Chrome dies.
      const pending = browser.cdp.send(
        'Runtime.evaluate',
        { expression: 'new Promise(() => {})', awaitPromise: true },
        sessionId,
      );
      browser.chrome.kill('SIGKILL');
      await assert.rejects(() => pending, /CDP connection closed/);
      await assert.rejects(() => browser.cdp.send('Browser.getVersion'), /CDP connection closed/);
    } finally {
      await browser.close();
    }
    assert.ok(!fs.existsSync(browser.userDataDir), 'userDataDir must be removed after close');
  });

  it('cleans up and rejects when the launched command never produces a DevTools URL', async () => {
    const tempPrefix = `zm-harness-bad-${process.pid}-${Date.now()}-`;
    const tmp = os.tmpdir();
    await assert.rejects(
      () => launchCdpBrowser({ chromeBin: '/bin/true', tempPrefix }),
      /Chrome start|Chrome exited/,
    );
    const leaked = fs.readdirSync(tmp).filter((name) => name.startsWith(tempPrefix));
    assert.deepEqual(leaked, [], 'no temp user-data dirs may leak on startup failure');
  });
});
