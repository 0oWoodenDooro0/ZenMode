import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const require = createRequire(import.meta.url);

const BI_CSS = fs.readFileSync(path.join(REPO_ROOT, 'sites/bilibili/styles.css'), 'utf8');
const CORE_CONTENT_JS = fs.readFileSync(path.join(REPO_ROOT, 'core/content.js'), 'utf8');
const POPUP_JS = fs.readFileSync(path.join(REPO_ROOT, 'popup/popup.js'), 'utf8');
const { parseSelectorsByOption } = require(path.join(REPO_ROOT, 'core/selector-parser.js'));

const VIS_HELPER_JS = `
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

const LEGACY_LOWERCASE_VIDEO_IDS = [
  'bi_video_hidedanmuinput',
  'bi_video_hidelikebutton',
  'bi_video_hidecoinbutton',
  'bi_video_hidefavoritebutton',
  'bi_video_hidesharebutton',
  'bi_video_hidecomplaintbutton',
  'bi_video_hidenotebutton',
  'bi_video_hidemorebutton',
  'bi_video_hidedescription',
  'bi_video_hidetags',
  'bi_video_hidecomments',
  'bi_video_hidesendmessage',
  'bi_video_hidechargebutton',
  'bi_video_hidefollowbutton',
  'bi_video_hidefollowedbutton',
  'bi_video_hidedanmulist',
  'bi_video_hiderecommendedvideos',
];

function extractBilibiliPopupOptionIds() {
  const biStart = POPUP_JS.indexOf('siteKey: "bilibili"');
  const presetsStart = POPUP_JS.indexOf('const sitePresets');
  assert.ok(biStart !== -1 && presetsStart > biStart, 'bilibili config block must exist in popup/popup.js');
  const biBlock = POPUP_JS.slice(biStart, presetsStart);
  const catRe = /name:\s*"([^"]+)",\s*options:\s*\[([\s\S]*?)\]/g;
  const optRe = /id:\s*"([^"]+)"/g;
  const keys = [];
  let cm;
  while ((cm = catRe.exec(biBlock))) {
    const cat = cm[1].toLowerCase();
    let om;
    while ((om = optRe.exec(cm[2]))) {
      keys.push(`bi_${cat}_${om[1]}`);
    }
  }
  return keys;
}

function findNestedHasViolations(cssText) {
  const cleaned = cssText.replace(/\/\*[\s\S]*?\*\//g, '');
  const violations = [];
  let i = 0;
  while (i < cleaned.length) {
    const idx = cleaned.indexOf(':has(', i);
    if (idx === -1) break;
    let depth = 1;
    let j = idx + 5;
    let quote = null;
    while (j < cleaned.length && depth > 0) {
      const ch = cleaned[j];
      if (quote) {
        if (ch === '\\') { j += 2; continue; }
        if (ch === quote) quote = null;
      } else if (ch === '"' || ch === "'") {
        quote = ch;
      } else if (ch === '(') {
        depth += 1;
      } else if (ch === ')') {
        depth -= 1;
      }
      j += 1;
    }
    const inner = cleaned.slice(idx + 5, j - 1);
    if (/:has\s*\(/i.test(inner)) {
      violations.push(cleaned.slice(idx, j));
    }
    i = idx + 5;
  }
  return violations;
}

function findChromeBinary() {
  const candidates = [
    process.env.CHROME_BIN,
    '/usr/bin/google-chrome-stable',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].filter(Boolean);
  for (const bin of candidates) {
    if (fs.existsSync(bin)) return bin;
  }
  throw new Error('No Chrome/Chromium binary found (set CHROME_BIN to override)');
}

class CDPClient {
  constructor(url) {
    this.url = url;
    this.id = 0;
    this.pending = new Map();
  }
  async connect() {
    this.ws = new WebSocket(this.url);
    await new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve, { once: true });
      this.ws.addEventListener('error', reject, { once: true });
    });
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data.toString());
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(JSON.stringify(msg.error)));
        else resolve(msg.result);
      }
    });
  }
  send(method, params = {}, sessionId = undefined) {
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

describe('Bilibili stylesheet & storage static guardrails', () => {
  it('contains zero nested :has() selectors', () => {
    const nested = findNestedHasViolations(BI_CSS);
    assert.deepEqual(nested, [], `nested :has() found: ${nested.join(', ')}`);
  });

  it('matches all 36 Bilibili options in popup/popup.js 1-to-1', () => {
    const popupKeys = extractBilibiliPopupOptionIds().map((k) => k.toLowerCase()).sort();
    const cssKeys = Object.keys(parseSelectorsByOption(BI_CSS)).map((k) => k.toLowerCase()).sort();
    assert.equal(popupKeys.length, 36, `expected 36 Bilibili popup options, got ${popupKeys.length}`);
    assert.deepEqual(cssKeys, popupKeys, 'CSS option keys must match popup Bilibili options 1-to-1');
  });

  it('preserves all 17 legacy lowercase bi_video_* option IDs for storage compatibility', () => {
    const rawPopupKeys = extractBilibiliPopupOptionIds();
    const videoKeys = rawPopupKeys.filter((k) => k.startsWith('bi_video_'));
    assert.deepEqual(videoKeys, LEGACY_LOWERCASE_VIDEO_IDS);
  });

  it('guards bi_header_hidebilibilihome against unscoped [href*="www.bilibili.com"]', () => {
    const map = parseSelectorsByOption(BI_CSS);
    const homeSels = map['bi_header_hidebilibilihome'] || [];
    assert.ok(homeSels.length > 0, 'bi_header_hidebilibilihome must exist');
    for (const sel of homeSels) {
      assert.equal(
        /\[href\*="[^"]*www\.bilibili\.com"\]/.test(sel),
        false,
        `unscoped [href*="www.bilibili.com"] would bleed into Anime/Esports: ${sel}`
      );
    }
  });
});

describe('Bilibili ZenMode browser behavior', () => {
  let chrome;
  let userDataDir;
  let cdp;

  before(async () => {
    userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zm-bi-test-'));
    chrome = spawn(findChromeBinary(), [
      '--headless=new',
      '--no-sandbox',
      '--disable-gpu',
      '--mute-audio',
      '--window-size=1440,900',
      '--remote-debugging-port=0',
      `--user-data-dir=${userDataDir}`,
      'about:blank',
    ], { stdio: ['ignore', 'pipe', 'pipe'] });

    const stderr = [];
    const wsUrl = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Chrome start timeout: ' + stderr.join(''))), 15000);
      chrome.stderr.on('data', (chunk) => {
        const text = chunk.toString();
        stderr.push(text);
        const m = text.match(/DevTools listening on (ws:\/\/[^\s]+)/);
        if (m) {
          clearTimeout(timer);
          resolve(m[1]);
        }
      });
      chrome.on('exit', (code) => {
        clearTimeout(timer);
        reject(new Error(`Chrome exited (${code}): ${stderr.join('')}`));
      });
    });

    cdp = new CDPClient(wsUrl);
    await cdp.connect();
  });

  after(async () => {
    if (cdp) {
      await cdp.send('Browser.close').catch(() => {});
      cdp.close();
    }
    if (chrome && chrome.exitCode === null) {
      const exited = new Promise((resolve) => chrome.once('exit', resolve));
      chrome.kill('SIGTERM');
      await Promise.race([exited, new Promise((resolve) => setTimeout(resolve, 3000))]);
    }
    if (userDataDir) fs.rmSync(userDataDir, { recursive: true, force: true });
  });

  async function withFixturePage(bodyHtml, fn) {
    const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
    await cdp.send('Page.enable', {}, sessionId);
    await cdp.send('Runtime.enable', {}, sessionId);

    const { frameTree } = await cdp.send('Page.getFrameTree', {}, sessionId);
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>${BI_CSS}</style></head><body>${bodyHtml}</body></html>`;
    await cdp.send('Page.setDocumentContent', { frameId: frameTree.frame.id, html }, sessionId);

    const evalPage = async (expression) => {
      const res = await cdp.send('Runtime.evaluate', {
        expression,
        awaitPromise: true,
        returnByValue: true,
      }, sessionId);
      if (res.exceptionDetails) {
        throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text);
      }
      return res.result.value;
    };

    try {
      await evalPage(VIS_HELPER_JS);
      return await fn({ evalPage });
    } finally {
      await cdp.send('Target.closeTarget', { targetId });
    }
  }

  it('Chromium accepts every CSS rule block in sites/bilibili/styles.css without dropping any', async () => {
    // 36 hide rule blocks + 1 margin-top layout helper block for bi_home_hideheaderchannels = 37
    const expectedBlocks = Object.keys(parseSelectorsByOption(BI_CSS)).length + 1;
    await withFixturePage('<div id="stub"></div>', async ({ evalPage }) => {
      const ruleCount = await evalPage(`document.styleSheets[0].cssRules.length`);
      assert.equal(ruleCount, expectedBlocks, `expected ${expectedBlocks} valid CSSStyleRules, got ${ruleCount}`);
    });
  });

  it('Home: hides header channels (mainland + sticky + shim) and customer service (palette + fixed-sidenav) without touching feed or Back-to-Top', async () => {
    await withFixturePage(`
      <div class="bili-header">
        <div class="bili-header__channel">Channels</div>
        <div class="header-channel">Sticky Channels</div>
        <div class="fixed-channel-shim">Shim</div>
      </div>
      <main class="bili-feed4-layout">Home Feed</main>
      <div class="palette-button-wrap">
        <div class="storage-box">Storage Box</div>
        <div class="customer-service-btn"><div class="static-btn">Service</div></div>
        <div class="to-top-btn to-top">Top</div>
      </div>
      <div class="fixed-sidenav-storage">
        <div class="mini-player-window fixed-sidenav-storage-item">Mini</div>
        <div id="cs-wrap">
          <a class="customer-service fixed-sidenav-storage-item storable" href="//www.bilibili.com/blackboard/help.html">Customer Service</a>
        </div>
        <div id="cs-shared-wrap">
          <a id="cs-shared-link" class="customer-service fixed-sidenav-storage-item storable" href="//www.bilibili.com/blackboard/help.html">Help</a>
          <div id="cs-shared-sibling" class="fixed-sidenav-storage-item">Feedback</div>
        </div>
        <div class="back-to-top-wrap">
          <div class="back-to-top fixed-sidenav-storage-item">Top</div>
        </div>
      </div>
    `, async ({ evalPage }) => {
      const res = await evalPage(`(() => {
        const before = {
          ch1: vis('.bili-header__channel'),
          ch2: vis('.header-channel'),
          shim: vis('.fixed-channel-shim'),
          feed: vis('main.bili-feed4-layout'),
          storage: vis('.palette-button-wrap .storage-box'),
          csBtn: vis('.palette-button-wrap .customer-service-btn'),
          csSide: vis('#cs-wrap'),
          mini: vis('.mini-player-window'),
          top1: vis('.to-top-btn'),
          top2: vis('.back-to-top-wrap'),
        };

        document.documentElement.setAttribute('data-zm-bi_home_hideHeaderChannels', 'true');
        const channelsHidden = {
          ch1: vis('.bili-header__channel'),
          ch2: vis('.header-channel'),
          shim: vis('.fixed-channel-shim'),
          feed: vis('main.bili-feed4-layout'),
          marginTop: getComputedStyle(document.querySelector('main.bili-feed4-layout')).marginTop,
        };
        document.documentElement.removeAttribute('data-zm-bi_home_hideHeaderChannels');

        document.documentElement.setAttribute('data-zm-bi_home_hideCustomerService', 'true');
        const csHidden = {
          storage: vis('.palette-button-wrap .storage-box'),
          csBtn: vis('.palette-button-wrap .customer-service-btn'),
          csSide: vis('#cs-wrap'),
          csLink: vis('#cs-wrap .customer-service'),
          csSharedWrap: vis('#cs-shared-wrap'),
          csSharedLink: vis('#cs-shared-link'),
          csSharedSibling: vis('#cs-shared-sibling'),
          mini: vis('.mini-player-window'),
          top1: vis('.to-top-btn'),
          top2: vis('.back-to-top-wrap'),
        };
        return { before, channelsHidden, csHidden };
      })()`);

      assert.deepEqual(res.before, {
        ch1: true, ch2: true, shim: true, feed: true,
        storage: true, csBtn: true, csSide: true, mini: true, top1: true, top2: true,
      });
      assert.deepEqual(res.channelsHidden, {
        ch1: false, ch2: false, shim: false, feed: true, marginTop: '25px',
      });
      assert.deepEqual(res.csHidden, {
        storage: false, csBtn: false, csSide: false, csLink: false,
        csSharedWrap: true, csSharedLink: false, csSharedSibling: true,
        mini: true, top1: true, top2: true,
      });
    });
  });

  it('Header (overseas /en and /zh-Hans unified layout): hides every present header item without bleeding into siblings', async () => {
    const overseasHeader = `
      <div class="bili-header">
        <div class="bili-header__menu is-zh bili-header__bar">
          <div class="left-entry is-zh menu-left">
            <div class="left-entry-fake-triggers">
              <div id="ov-fake-home" class="left-entry__item home-page-entry">
                <div class="left-entry__item-trigger"><svg width="18" height="18" viewBox="0 0 18 18" class="trigger-icon"></svg><span class="trigger-text">Home</span></div>
              </div>
              <div id="ov-fake-other" class="left-entry__item">
                <div class="left-entry__item-trigger"><span class="trigger-text">Anime</span></div>
              </div>
              <div id="ov-fake-dl" class="left-entry__item">
                <div class="left-entry__item-trigger"><svg width="16" height="16" viewBox="0 0 16 16" class="trigger-icon"></svg><span class="trigger-text">Download</span></div>
              </div>
            </div>
            <div class="left-entry-main">
              <div id="ov-home" class="v-popover-wrap left-entry__item home-page-entry">
                <a class="left-entry__item-trigger" href="//www.bilibili.com/zh-Hans"><span class="trigger-text">首页</span></a>
              </div>
              <div id="ov-home-video" class="v-popover-wrap left-entry__item home-page-panel-entry">
                <a class="left-entry__item-trigger" href="//www.bilibili.com/en"><span class="trigger-text">Home</span></a>
              </div>
              <div id="ov-home-query" class="v-popover-wrap left-entry__item">
                <a class="left-entry__item-trigger" href="//www.bilibili.com/en/?spm_id_from=1"><span class="trigger-text">Home Query</span></a>
              </div>
              <div id="ov-en-anime" class="v-popover-wrap left-entry__item">
                <a class="left-entry__item-trigger" href="//www.bilibili.com/en/anime"><span class="trigger-text">Anime</span></a>
              </div>
              <div id="ov-other-popover" class="v-popover-wrap left-entry__item">
                <a class="left-entry__item-trigger"><span class="trigger-text">Custom Popover</span></a>
              </div>
              <div id="ov-dl" class="v-popover-wrap left-entry__item">
                <a target="_blank" class="left-entry__item-trigger"><svg width="16" height="16" viewBox="0 0 16 16" class="trigger-icon"></svg><span class="trigger-text">Download</span></a>
              </div>
              <div id="ov-dl-notify" class="download-notify-entry-wrap">Download Notify</div>
            </div>
          </div>
          <div id="ov-search" class="center-search-container menu-center"><input type="text"></div>
          <div class="right-entry is-zh menu-right">
            <div class="right-entry__main">
              <div id="ov-avatar-out" class="header-avatar-unlogin-wrap right-entry__item">
                <div class="header-avatar-unlogin-inner">Login</div>
              </div>
              <div id="ov-avatar-in" class="header-avatar-wrap right-entry__item">
                <a class="header-entry-avatar" href="//space.bilibili.com/en/12345">Avatar</a>
              </div>
              <div id="ov-more" class="v-popover-wrap right-entry__item">
                <div class="right-entry__item-trigger"><span class="trigger-text">More</span></div>
              </div>
              <div id="ov-vip" class="v-popover-wrap right-entry__item overseas-vip-entry">
                <div class="right-entry__item-trigger"><span class="trigger-text">VIP</span></div>
              </div>
              <div id="ov-msg" class="v-popover-wrap right-entry__item">
                <div class="right-entry__item-trigger" data-idx="message"><span class="trigger-text">Messages</span></div>
              </div>
              <div id="ov-dyn" class="v-popover-wrap right-entry__item">
                <div class="right-entry__item-trigger" data-idx="dynamic"><span class="trigger-text">Following</span></div>
              </div>
              <div id="ov-fav" class="v-popover-wrap right-entry__item">
                <div class="right-entry__item-trigger" data-idx="fav"><span class="trigger-text">Favorites</span></div>
              </div>
              <div id="ov-hist" class="v-popover-wrap right-entry__item">
                <div class="right-entry__item-trigger" data-idx="history"><span class="trigger-text">History</span></div>
              </div>
              <div id="ov-creator" class="right-entry__item">
                <div class="right-entry__item-trigger" data-idx="creation"><span class="trigger-text">Creator Hub</span></div>
              </div>
              <div id="ov-upload" class="v-popover-wrap upload-entry is-zh right-entry__item right-upload-entry">
                <div data-idx="upload"><div class="upload-entry__trigger">Upload</div></div>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;

    await withFixturePage(overseasHeader, async ({ evalPage }) => {
      const checks = [
        ['bi_header_hideBiliBiliHome', ['#ov-home', '#ov-home-video', '#ov-home-query', '#ov-fake-home']],
        ['bi_header_hideAnime', ['#ov-en-anime']],
        ['bi_header_hideDownloadClient', ['#ov-dl', '#ov-dl-notify', '#ov-fake-dl']],
        ['bi_header_hideSearchBar', ['#ov-search']],
        ['bi_header_hideAccountAvatar', ['#ov-avatar-out', '#ov-avatar-in']],
        ['bi_header_hideBigMember', ['#ov-vip']],
        ['bi_header_hideMessage', ['#ov-msg']],
        ['bi_header_hideDynamic', ['#ov-dyn']],
        ['bi_header_hideFavorite', ['#ov-fav']],
        ['bi_header_hideHistory', ['#ov-hist']],
        ['bi_header_hideCreatorCenter', ['#ov-creator']],
        ['bi_header_hideUpload', ['#ov-upload']],
      ];
      const allTargets = [
        '#ov-home', '#ov-home-video', '#ov-home-query', '#ov-en-anime', '#ov-other-popover',
        '#ov-fake-home', '#ov-fake-other', '#ov-dl', '#ov-dl-notify', '#ov-fake-dl', '#ov-search',
        '#ov-avatar-out', '#ov-avatar-in', '#ov-more', '#ov-vip',
        '#ov-msg', '#ov-dyn', '#ov-fav', '#ov-hist', '#ov-creator', '#ov-upload',
      ];

      for (const [opt, expectedHidden] of checks) {
        const state = await evalPage(`(() => {
          document.documentElement.setAttribute('data-zm-${opt}', 'true');
          const out = {};
          for (const sel of ${JSON.stringify(allTargets)}) out[sel] = vis(sel);
          document.documentElement.removeAttribute('data-zm-${opt}');
          return out;
        })()`);

        for (const sel of allTargets) {
          const shouldBeVisible = !expectedHidden.includes(sel);
          assert.equal(state[sel], shouldBeVisible, `${opt}: expected ${sel} visible=${shouldBeVisible}`);
        }
      }
    });
  });

  it('Header (mainland ul + modern href variants): all 17 toggles match exact targets without bleeding into siblings', async () => {
    const mainlandHeader = `
      <div class="bili-header">
        <ul class="left-entry">
          <li id="ml-home"><a href="//www.bilibili.com/">首页</a></li>
          <li id="ml-anime"><a href="//www.bilibili.com/anime/">番剧</a></li>
          <li id="ml-live"><a href="//live.bilibili.com/">直播</a></li>
          <li id="ml-game"><a href="//game.bilibili.com/platform?spm_id_from=1">游戏中心</a></li>
          <li id="ml-shop"><a href="//show.bilibili.com/platform/home.html?msource=main_web">会员购</a></li>
          <li id="ml-manga"><a href="//manga.bilibili.com/?from=bill_top_mhead">漫画</a></li>
          <li id="ml-esports-1"><a href="//www.bilibili.com/match/home/">赛事</a></li>
          <li id="ml-esports-2"><a href="//www.bilibili.com/v/game/match/">赛事2</a></li>
          <li id="ml-dl"><a href="//app.bilibili.com/?spm_id_from=333">下载客户端</a></li>
        </ul>
        <div id="ml-search" class="center-search-container"><input></div>
        <ul class="right-entry">
          <li id="ml-avatar"><a href="//space.bilibili.com/12345">Avatar</a></li>
          <li id="ml-login"><div class="header-login-entry">登录</div></li>
          <li id="ml-vip"><div><a href="//account.bilibili.com/big?spm_id_from=333">大会员</a></div></li>
          <li id="ml-msg"><a href="//message.bilibili.com/#/reply">消息</a></li>
          <li id="ml-dyn"><a href="//t.bilibili.com/?spm_id_from=333">动态</a></li>
          <li id="ml-fav"><a href="//space.bilibili.com/12345/favlist?spm_id_from=333">收藏</a></li>
          <li id="ml-hist"><a href="//www.bilibili.com/history?spm_id_from=333">历史</a></li>
          <li id="ml-creator"><a href="//member.bilibili.com/platform/home?spm_id_from=333">创作中心</a></li>
          <li id="ml-upload"><a href="//member.bilibili.com/platform/upload/video/frame">投稿</a></li>
        </ul>
      </div>
    `;

    await withFixturePage(mainlandHeader, async ({ evalPage }) => {
      const checks = [
        ['bi_header_hideBiliBiliHome', ['#ml-home']],
        ['bi_header_hideAnime', ['#ml-anime']],
        ['bi_header_hideLive', ['#ml-live']],
        ['bi_header_hideGame', ['#ml-game']],
        ['bi_header_hideShop', ['#ml-shop']],
        ['bi_header_hideManga', ['#ml-manga']],
        ['bi_header_hideEsports', ['#ml-esports-1', '#ml-esports-2']],
        ['bi_header_hideDownloadClient', ['#ml-dl']],
        ['bi_header_hideSearchBar', ['#ml-search']],
        ['bi_header_hideAccountAvatar', ['#ml-avatar', '#ml-login']],
        ['bi_header_hideBigMember', ['#ml-vip']],
        ['bi_header_hideMessage', ['#ml-msg']],
        ['bi_header_hideDynamic', ['#ml-dyn']],
        ['bi_header_hideFavorite', ['#ml-fav']],
        ['bi_header_hideHistory', ['#ml-hist']],
        ['bi_header_hideCreatorCenter', ['#ml-creator']],
        ['bi_header_hideUpload', ['#ml-upload']],
      ];
      const allTargets = checks.flatMap(([, sels]) => sels);

      for (const [opt, expectedHidden] of checks) {
        const state = await evalPage(`(() => {
          document.documentElement.setAttribute('data-zm-${opt}', 'true');
          const out = {};
          for (const sel of ${JSON.stringify(allTargets)}) out[sel] = vis(sel);
          document.documentElement.removeAttribute('data-zm-${opt}');
          return out;
        })()`);

        for (const sel of allTargets) {
          const shouldBeVisible = !expectedHidden.includes(sel);
          assert.equal(state[sel], shouldBeVisible, `${opt}: expected ${sel} visible=${shouldBeVisible}`);
        }
      }
    });
  });

  it('Video watch page: all 17 toggles hide exact targets (including Charge variants, Note variants, Complaint dropdown, and Shadow DOM comments)', async () => {
    const videoFixture = `
      <div class="bpx-player-container">
        <div class="high-level-video-cover">
          <div class="qa-toast"><div class="content"><div id="player-charge-btn" class="charge-btn">Player Cover Charge</div></div></div>
        </div>
        <div class="bpx-player-sending-area">
          <div id="v-danmu-input" class="bpx-player-video-inputbar">Danmu Input</div>
        </div>
      </div>

      <div id="arc_toolbar_report" class="video-toolbar-container">
        <div class="video-toolbar-left">
          <div id="v-like" class="toolbar-left-item-wrap"><div class="video-like">Like</div></div>
          <div id="v-coin" class="toolbar-left-item-wrap"><div class="video-coin">Coin</div></div>
          <div id="v-fav" class="toolbar-left-item-wrap"><div class="video-fav">Fav</div></div>
          <div id="v-share" class="toolbar-left-item-wrap"><div class="video-share-wrap">Share</div></div>
        </div>
        <div class="video-toolbar-right">
          <div id="v-complaint-direct" class="video-complaint video-toolbar-right-item">Complaint</div>
          <div id="v-note-direct" class="video-note video-toolbar-right-item">Note</div>
          <div id="v-note-fake" class="video-note-fake video-toolbar-right-item">Fake Note</div>
          <div id="v-note-wrap" class="toolbar-right-note video-toolbar-right-item">Note Wrap</div>
          <div id="v-note-sidebar" class="video-note-sidebar-entry video-toolbar-right-item">Note Sidebar</div>
          <div id="v-note-sidebar-wrap" class="toolbar-right-video-note-sidebar video-toolbar-right-item">Note Sidebar Wrap</div>
          <div id="v-more" class="video-tool-more video-toolbar-right-item">More</div>
        </div>
      </div>
      <div class="video-tool-more-popover">
        <div class="video-tool-more-dropdown">
          <div id="v-complaint-menu" class="video-complaint dropdown-item">Report</div>
          <div id="v-note-menu" class="video-note dropdown-item">Note Menu</div>
          <div id="v-watchlater-menu" class="video-watchlater dropdown-item">Watch Later</div>
        </div>
      </div>

      <div id="v_desc">Video Description</div>
      <div id="v-tags" class="video-tag-container">Tags</div>
      <div id="commentapp"><bili-comments id="v-bili-comments"></bili-comments></div>

      <div class="right-container">
        <div class="up-info-container">
          <a id="v-send-msg" class="send-msg">Send Message</a>
          <div class="upinfo-btn-panel">
            <div id="v-charge-old" class="old-charge-btn">Old Charge</div>
            <div id="v-charge-new" class="new-charge-btn">New Charge</div>
            <div id="v-charge-std" class="charge-btn">Charge</div>
            <div id="v-charge-fol" class="following-charge-btn">Following Charge</div>
            <div id="v-charge-notfol" class="not-follow-charge-btn">Not Follow Charge</div>
            <div id="v-follow" class="default-btn follow-btn not-follow">Follow</div>
            <div id="v-followed" class="default-btn follow-btn following">Following</div>
          </div>
        </div>
        <div class="up-info-v1">
          <div class="btn-panel">
            <div id="v-charge-v1" class="charge-btn">Legacy V1 Charge</div>
          </div>
        </div>
        <div id="danmukuBox">Danmu List</div>
        <div class="rcmd-tab">
          <div id="v-rcmd-tab" class="recommend-list-v1">Recommended Tab</div>
        </div>
      </div>
    `;

    await withFixturePage(videoFixture, async ({ evalPage }) => {
      // Attach an open ShadowRoot to <bili-comments> to match live Bilibili Web Component comments.
      const hasShadow = await evalPage(`(() => {
        const host = document.getElementById('v-bili-comments');
        const root = host.attachShadow({ mode: 'open' });
        root.innerHTML = '<div class="shadow-comment">Live comment inside shadow DOM</div>';
        return Boolean(host.shadowRoot);
      })()`);
      assert.equal(hasShadow, true);

      const checks = [
        ['bi_video_hidedanmuinput', ['#v-danmu-input']],
        ['bi_video_hidelikebutton', ['#v-like']],
        ['bi_video_hidecoinbutton', ['#v-coin']],
        ['bi_video_hidefavoritebutton', ['#v-fav']],
        ['bi_video_hidesharebutton', ['#v-share']],
        ['bi_video_hidecomplaintbutton', ['#v-complaint-direct', '#v-complaint-menu']],
        ['bi_video_hidenotebutton', ['#v-note-direct', '#v-note-fake', '#v-note-wrap', '#v-note-sidebar', '#v-note-sidebar-wrap', '#v-note-menu']],
        ['bi_video_hidemorebutton', ['#v-more']],
        ['bi_video_hidedescription', ['#v_desc']],
        ['bi_video_hidetags', ['#v-tags']],
        ['bi_video_hidecomments', ['#commentapp']],
        ['bi_video_hidesendmessage', ['#v-send-msg']],
        ['bi_video_hidechargebutton', ['#v-charge-old', '#v-charge-new', '#v-charge-std', '#v-charge-fol', '#v-charge-notfol', '#v-charge-v1']],
        ['bi_video_hidefollowbutton', ['#v-follow']],
        ['bi_video_hidefollowedbutton', ['#v-followed']],
        ['bi_video_hidedanmulist', ['#danmukuBox']],
        ['bi_video_hiderecommendedvideos', ['#v-rcmd-tab']],
      ];
      const allTargets = [
        ...checks.flatMap(([, sels]) => sels),
        '#player-charge-btn',
        '#v-watchlater-menu',
      ];

      for (const [opt, expectedHidden] of checks) {
        const state = await evalPage(`(() => {
          document.documentElement.setAttribute('data-zm-${opt}', 'true');
          const out = {};
          for (const sel of ${JSON.stringify(allTargets)}) out[sel] = vis(sel);
          document.documentElement.removeAttribute('data-zm-${opt}');
          return out;
        })()`);

        for (const sel of allTargets) {
          const shouldBeVisible = !expectedHidden.includes(sel);
          assert.equal(state[sel], shouldBeVisible, `${opt}: expected ${sel} visible=${shouldBeVisible}`);
        }
      }
    });
  });

  it('ZenEngine applies mixed-case + legacy lowercase Bilibili settings and cleanly handles pause/unpause', async () => {
    await withFixturePage(`
      <div class="left-entry">
        <div class="left-entry-main">
          <div id="h-home" class="left-entry__item home-page-entry"><a class="left-entry__item-trigger" href="//www.bilibili.com/en">Home</a></div>
        </div>
      </div>
      <div class="right-container">
        <div class="up-info-container">
          <div class="upinfo-btn-panel">
            <div id="v-charge" class="charge-btn">Charge</div>
          </div>
        </div>
      </div>
    `, async ({ evalPage }) => {
      const res = await evalPage(`(async () => {
        const stored = {
          zm_settings_bilibili: {
            bi_header_hideBiliBiliHome: true,
            bi_video_hidechargebutton: true,
          },
        };
        window.chrome = {
          storage: {
            local: { get: async () => stored },
            onChanged: { addListener: () => {} },
          },
          runtime: {
            onMessage: { addListener: () => {} },
            getManifest: () => ({ version: '2.2' }),
          },
        };
        ${CORE_CONTENT_JS}
        await window.ZenEngine.init('bilibili');
        const active = {
          site: document.documentElement.getAttribute('data-zm-site'),
          home: vis('#h-home'),
          charge: vis('#v-charge'),
        };
        window.ZenEngine.applySettingsObject({ ...stored.zm_settings_bilibili, __paused: true }, { clearMissing: true });
        const paused = {
          pausedAttr: document.documentElement.getAttribute('data-zm-paused'),
          home: vis('#h-home'),
          charge: vis('#v-charge'),
        };
        window.ZenEngine.applySettingsObject({ ...stored.zm_settings_bilibili, __paused: false }, { clearMissing: true });
        const resumed = {
          pausedAttr: document.documentElement.getAttribute('data-zm-paused'),
          home: vis('#h-home'),
          charge: vis('#v-charge'),
        };
        return { active, paused, resumed };
      })()`);

      assert.deepEqual(res.active, { site: 'bilibili', home: false, charge: false });
      assert.deepEqual(res.paused, { pausedAttr: 'true', home: true, charge: true });
      assert.deepEqual(res.resumed, { pausedAttr: null, home: false, charge: false });
    });
  });
});
