import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { VIS_HELPER_JS, launchCdpBrowser } from './lib/cdp-harness.mjs';
import { createRequire } from 'node:module';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const require = createRequire(import.meta.url);

const BI_CSS = fs.readFileSync(path.join(REPO_ROOT, 'sites/bilibili/styles.css'), 'utf8');
const BI_MAIN_JS = fs.readFileSync(path.join(REPO_ROOT, 'sites/bilibili/main.js'), 'utf8');
const CORE_CONTENT_JS = fs.readFileSync(path.join(REPO_ROOT, 'core/content.js'), 'utf8');
const POPUP_JS = fs.readFileSync(path.join(REPO_ROOT, 'popup/popup.js'), 'utf8');
const POPUP_HTML = fs.readFileSync(path.join(REPO_ROOT, 'popup/popup.html'), 'utf8');
const POPUP_CSS = fs.readFileSync(path.join(REPO_ROOT, 'popup/popup.css'), 'utf8');
const SELECTOR_PARSER_JS = fs.readFileSync(path.join(REPO_ROOT, 'core/selector-parser.js'), 'utf8');
const INSPECTOR_JS = fs.readFileSync(path.join(REPO_ROOT, 'core/inspector.js'), 'utf8');
const INSPECTOR_CLIENT_JS = fs.readFileSync(path.join(REPO_ROOT, 'popup/inspector-client.js'), 'utf8');
const { parseSelectorsByOption } = require(path.join(REPO_ROOT, 'core/selector-parser.js'));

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

function extractBilibiliPopupConfigBlock() {
  const biStart = POPUP_JS.indexOf('siteKey: "bilibili"');
  const presetsStart = POPUP_JS.indexOf('const sitePresets');
  assert.ok(biStart !== -1 && presetsStart > biStart, 'bilibili config block must exist in popup/popup.js');
  return POPUP_JS.slice(biStart, presetsStart);
}

function extractBilibiliPopupOptionIds() {
  const biBlock = extractBilibiliPopupConfigBlock();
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

function extractBilibiliCategoryNames() {
  const biBlock = extractBilibiliPopupConfigBlock();
  const catRe = /name:\s*"([^"]+)",\s*options:\s*\[/g;
  const names = [];
  let cm;
  while ((cm = catRe.exec(biBlock))) names.push(cm[1]);
  return names;
}

function extractBilibiliPresets() {
  const presetsStart = POPUP_JS.indexOf('const sitePresets =');
  const afterPresets = POPUP_JS.indexOf('\nasync function initPopup()', presetsStart);
  assert.ok(presetsStart !== -1 && afterPresets > presetsStart, 'sitePresets must exist in popup/popup.js');
  const src = POPUP_JS.slice(presetsStart, afterPresets) + '\nreturn sitePresets;';
  const allPresets = new Function(src)();
  return allPresets.bilibili || null;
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

describe('Bilibili stylesheet & storage static guardrails', () => {
  it('contains zero nested :has() selectors', () => {
    const nested = findNestedHasViolations(BI_CSS);
    assert.deepEqual(nested, [], `nested :has() found: ${nested.join(', ')}`);
  });

  it('matches all 96 Bilibili options in popup/popup.js 1-to-1 with exact casing', () => {
    const popupKeys = extractBilibiliPopupOptionIds().sort();
    const cssKeys = Object.keys(parseSelectorsByOption(BI_CSS)).sort();
    assert.equal(popupKeys.length, 96, `expected 96 Bilibili popup options, got ${popupKeys.length}`);
    assert.deepEqual(cssKeys, popupKeys, 'CSS option keys must match popup Bilibili options 1-to-1 (case-sensitive)');
  });

  it('orders categories with Global first across 8 categories and enables inspector', () => {
    assert.deepEqual(extractBilibiliCategoryNames(), [
      'Global',
      'Home',
      'Header',
      'Video',
      'Search',
      'Live',
      'Space',
      'Dynamic',
    ]);
    assert.match(extractBilibiliPopupConfigBlock(), /inspector:\s*true/);
  });

  it('preserves all 17 legacy lowercase bi_video_* option IDs verbatim for storage compatibility', () => {
    const rawPopupKeys = extractBilibiliPopupOptionIds();
    const videoKeys = rawPopupKeys.filter((k) => k.startsWith('bi_video_'));
    assert.equal(videoKeys.length, 35, `expected 35 bi_video_* options (17 legacy + 18 new), got ${videoKeys.length}`);
    for (const legacyId of LEGACY_LOWERCASE_VIDEO_IDS) {
      assert.ok(videoKeys.includes(legacyId), `missing legacy lowercase video option ID: ${legacyId}`);
    }
  });

  it('maps every sitePresets.bilibili key 1-to-1 to a real Bilibili siteConfig option', () => {
    const presets = extractBilibiliPresets();
    assert.ok(Array.isArray(presets), 'sitePresets.bilibili must be an array');
    assert.deepEqual(presets.map((p) => p.id), ['cleanWatch', 'noDanmu', 'cleanLive', 'minimalFocus']);
    const validKeys = new Set(extractBilibiliPopupOptionIds());
    for (const preset of presets) {
      const keys = Object.keys(preset.settings || {});
      assert.ok(keys.length > 0, `preset ${preset.id} must have at least one setting`);
      for (const key of keys) {
        assert.ok(validKeys.has(key), `preset ${preset.id} references unknown option key: ${key}`);
      }
    }
  });

  it('guards bi_header_hideBiliBiliHome against unscoped [href*="www.bilibili.com"]', () => {
    const map = parseSelectorsByOption(BI_CSS);
    const homeSels = map['bi_header_hideBiliBiliHome'] || [];
    assert.ok(homeSels.length > 0, 'bi_header_hideBiliBiliHome must exist');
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
  let browser;
  let cdp;

  before(async () => {
    browser = await launchCdpBrowser({ tempPrefix: 'zm-bi-test-' });
    cdp = browser.cdp;
  });

  after(async () => {
    await browser?.close();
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
    // 96 hide/placeholder/grid rule blocks + 1 margin-top helper (bi_home_hideHeaderChannels)
    // + 1 row-alignment margin-top helper (bi_home_hideCarousel / bi_home_videosPerRow)
    // + 2 compact bar layout/contrast helpers (bi_header_hideHeaderBanner) = 100
    const expectedBlocks = Object.keys(parseSelectorsByOption(BI_CSS)).length + 4;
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

  it('ZenEngine.sanitizePathname redacts Bilibili and YouTube private paths while preserving public routes', async () => {
    await withFixturePage('<div id="stub"></div>', async ({ evalPage }) => {
      const results = await evalPage(`(() => {
        ${CORE_CONTENT_JS}
        const cases = [
          ['/@someHandle/videos', '/@<handle>/videos'],
          ['/channel/UC123456', '/channel/<id>'],
          ['/c/CreatorName', '/c/<name>'],
          ['/user/UserName', '/user/<name>'],
          ['/shorts/abc123', '/shorts/<id>'],
          ['/video/BV1s22bz4ECG/', '/video/<id>/'],
          ['/video/av170001', '/video/<id>'],
          ['/en/video/BV1s22bz4ECG/', '/en/video/<id>/'],
          ['/zh-Hans/video/BV1s22bz4ECG', '/zh-Hans/video/<id>'],
          ['/zh-Hant/video/av12345', '/zh-Hant/video/<id>'],
          ['/space/6054967', '/space/<id>'],
          ['/en/space/6054967/video', '/en/space/<id>/video'],
          ['/opus/1234567890', '/opus/<id>'],
          ['/zh-Hans/opus/987654321', '/zh-Hans/opus/<id>'],
          ['/6054967', '/<id>'],
          ['/6054967/video', '/<id>/video'],
          ['/zh-Hans/6054967/video', '/zh-Hans/<id>/video'],
          ['/en/14433523', '/en/<id>'],
          ['/14433523', '/<id>'],
          ['/feed/subscriptions', '/feed/subscriptions'],
          ['/watch', '/watch'],
          ['/anime', '/anime'],
          ['/en/anime', '/en/anime'],
          ['/history', '/history'],
          ['/', '/'],
          ['', '/'],
          [null, '/'],
          ['/2024recap', '/2024recap'],
        ];
        return cases.map(([input, expected]) => ({
          input,
          expected,
          actual: window.ZenEngine.sanitizePathname(input),
        }));
      })()`);

      for (const { input, expected, actual } of results) {
        assert.equal(actual, expected, `sanitizePathname(${JSON.stringify(input)})`);
      }
    });
  });

  it('Video (#68): all 15 new CSS toggles + 3 light-DOM comment fallbacks hide exact targets without bleeding into siblings', async () => {
    const video68Fixture = `
      <div class="bpx-player-container">
        <div id="v-dm" class="bpx-player-dm-wrap">DM</div>
        <div id="v-row-dm" class="bpx-player-row-dm-wrap">Row DM</div>
        <div id="v-cmd-dm" class="bpx-player-cmd-dm-wrap">Cmd DM</div>
        <div id="v-pbp" class="bpx-player-pbp">High Energy</div>
        <div id="v-ending" class="bpx-player-ending-wrap">Ending</div>
        <div id="v-vip-q" class="bpx-player-ctrl-quality-badge-bigvip">VIP Quality</div>
        <div id="v-login-q" class="bpx-player-ctrl-quality-badge-needlogin">Login Quality</div>
        <div id="v-unlogin-rate" class="bpx-player-ctrl-playbackrate-unlogin">Unlogin Rate</div>
        <div id="v-sending" class="bpx-player-sending-area">
          <div class="bpx-player-video-inputbar">Input</div>
        </div>
        <div id="v-mini-state" class="bpx-state-mini">Mini State</div>
      </div>
      <div id="v-mini-win" class="mini-player-window">Mini Window</div>
      <div id="v-ai-1" class="video-ai-assistant">AI 1</div>
      <div id="v-ai-2" class="custom-ai-assistant-btn">AI 2</div>
      <div id="viewbox_report">
        <h1 id="v-title" class="video-title">Title</h1>
        <div id="v-stats" class="video-info-detail">Stats</div>
      </div>
      <div class="left-container">
        <div id="v-activity" ></div>
        <div id="activity_vote">Activity Vote</div>
        <div id="v-ad-creative" class="video-ad-creative-card">Creative Ad</div>
        <div id="v-left-ad" class="ad-report">Left Ad</div>
        <div id="commentapp">
          <div id="v-c-replybox-wrap" class="reply-box-wrap">Light Reply Input</div>
          <div id="v-c-send" class="comment-send">Light Comment Send</div>
          <div id="v-c-subreply" class="sub-reply-container">Light Sub Reply</div>
          <div id="v-c-replybox" class="reply-box">Light Reply Box</div>
          <div id="v-c-root-avatar" class="root-reply-avatar">Root Avatar</div>
          <div id="v-c-sub-avatar" class="sub-user-avatar">Sub Avatar</div>
          <div id="v-c-user-face" class="user-face">User Face</div>
          <div id="v-c-text" class="reply-content">Comment text</div>
        </div>
      </div>
      <div class="right-container">
        <div id="v-up-panel" class="up-panel-container">UP Panel</div>
        <div id="v-up-info" class="up-info-container">UP Info</div>
        <div id="slide_ad">Slide Ad</div>
        <div id="v-right-ad" class="ad-report">Right Ad</div>
        <div id="v-ad-small" class="video-card-ad-small">Ad Small</div>
        <div id="v-special-small" class="video-page-special-card-small">Special Small</div>
        <div id="v-live-rec" class="pop-live-small-mode">Live Rec</div>
        <div id="v-next-play" class="next-play">Autoplay Next</div>
        <div id="v-pod" class="video-pod">Video Pod</div>
        <div id="multi_page">Multi Page</div>
        <div id="v-safe-sibling" class="video-page-card-small">Safe Sibling</div>
      </div>
    `;

    await withFixturePage(video68Fixture, async ({ evalPage }) => {
      const checks = [
        ['bi_video_hideDanmuOverlay', ['#v-dm', '#v-row-dm']],
        ['bi_video_hideInteractiveDanmu', ['#v-cmd-dm']],
        ['bi_video_hideHighEnergyBar', ['#v-pbp']],
        ['bi_video_hideEndingScreen', ['#v-ending']],
        ['bi_video_hideSendingArea', ['#v-sending']],
        ['bi_video_hideAiAssistant', ['#v-ai-1', '#v-ai-2']],
        ['bi_video_hidePlayerUpsells', ['#v-vip-q', '#v-login-q', '#v-unlogin-rate']],
        ['bi_video_hideMiniPlayer', ['#v-mini-win', '#v-mini-state']],
        ['bi_video_hideVideoStats', ['#v-stats']],
        ['bi_video_hideActivityBanner', ['#activity_vote', '#v-ad-creative', '#v-left-ad']],
        ['bi_video_hideCommentInput', ['#v-c-replybox-wrap', '#v-c-send']],
        ['bi_video_hideCommentReplies', ['#v-c-subreply', '#v-c-replybox']],
        ['bi_video_hideCommentAvatars', ['#v-c-root-avatar', '#v-c-sub-avatar', '#v-c-user-face']],
        ['bi_video_hideUpInfo', ['#v-up-panel', '#v-up-info']],
        ['bi_video_hideSidebarAds', ['#slide_ad', '#v-right-ad', '#v-ad-small', '#v-special-small']],
        ['bi_video_hideLiveRecommend', ['#v-live-rec']],
        ['bi_video_hideAutoplayNext', ['#v-next-play']],
        ['bi_video_hidePlaylist', ['#v-pod', '#multi_page']],
      ];
      const allTargets = [
        ...checks.flatMap(([, sels]) => sels),
        '#v-title',
        '#v-c-text',
        '#v-safe-sibling',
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

  it('Live (#69): all 12 toggles hide exact Live targets and never bleed into Home or Video', async () => {
    const liveFixture = `
      <div id="lv-nav-cls" class="link-navbar">Navbar Class</div>
      <div id="link-navbar-vm">Navbar VM</div>
      <div id="room-background-vm">Room BG VM</div>
      <div id="lv-bg-cls" class="room-bg-wrapper">Room BG Class</div>
      <div id="head-info-vm">Room Header</div>
      <div id="sections-vm">Bottom Sections</div>
      <div id="sidebar-vm">Floating Sidebar</div>
      <div id="gift-control-vm">Gift VM</div>
      <div id="lv-gift-cls" class="gift-control-panel">Gift Panel</div>
      <div id="web-player__bottom-bar__container">Bottom Bar</div>
      <div id="pk-vm">PK</div>
      <div id="universal-pk-vm">Universal PK</div>
      <div id="awesome-pk-vm">Awesome PK</div>
      <div id="interactive-sticker-vm">Sticker</div>
      <div id="__MF__liveroom-activity-pendant">Pendant</div>
      <div id="lv-activity" class="activity-gather-entry">Activity</div>
      <div id="switch-login-guide-vm">Login Guide</div>
      <div id="aside-area-vm">
        <div id="rank-list-vm">Rank VM</div>
        <div id="LiveRoomHotrankEntries">Hotrank</div>
        <div id="lv-medal" class="fans-medal-item-ctnr">Medal</div>
        <div id="lv-brush" class="brush-prompt">Brush</div>
        <div id="lv-wealth" class="wealth-medal-ctnr">Wealth</div>
        <div id="chat-control-panel-vm">Chat Input</div>
        <div id="lv-chat-msg" class="chat-item">Chat Msg</div>
      </div>
      <div id="aside-area-toggle-btn">Toggle Chat</div>
      <div id="lv-player" class="live-player-mounter">Player</div>
    `;

    await withFixturePage(liveFixture, async ({ evalPage }) => {
      const checks = [
        ['bi_live_hideNavbar', ['#lv-nav-cls', '#link-navbar-vm']],
        ['bi_live_hideRoomBackground', ['#room-background-vm', '#lv-bg-cls']],
        ['bi_live_hideRoomHeader', ['#head-info-vm']],
        ['bi_live_hideBottomSections', ['#sections-vm']],
        ['bi_live_hideFloatingSidebar', ['#sidebar-vm']],
        ['bi_live_hideGiftBar', ['#gift-control-vm', '#lv-gift-cls', '#web-player__bottom-bar__container']],
        ['bi_live_hidePkAndActivities', ['#pk-vm', '#universal-pk-vm', '#awesome-pk-vm', '#interactive-sticker-vm', '#__MF__liveroom-activity-pendant', '#lv-activity']],
        ['bi_live_hideLoginGuide', ['#switch-login-guide-vm']],
        ['bi_live_hideChatPanel', ['#aside-area-vm', '#aside-area-toggle-btn', '#rank-list-vm', '#LiveRoomHotrankEntries', '#lv-medal', '#lv-brush', '#lv-wealth', '#chat-control-panel-vm', '#lv-chat-msg']],
        ['bi_live_hideRankList', ['#rank-list-vm', '#LiveRoomHotrankEntries']],
        ['bi_live_hideChatMedals', ['#lv-medal', '#lv-brush', '#lv-wealth']],
        ['bi_live_hideChatInput', ['#chat-control-panel-vm']],
      ];
      const allTargets = [...new Set([...checks.flatMap(([, sels]) => sels), '#lv-player'])];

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

    // Zero bleed check on Home + Video fixture
    await withFixturePage(`
      <div id="home-header" class="bili-header">Header</div>
      <main id="home-feed" class="bili-feed4-layout"><div class="feed-card">Card</div></main>
      <div id="video-player" class="bpx-player-container"><div class="bpx-player-sending-area">Send</div></div>
      <div id="commentapp">Comments</div>
      <div id="right-box" class="right-container"><div id="danmukuBox">Danmu</div></div>
    `, async ({ evalPage }) => {
      const allLiveAttrs = [
        'bi_live_hideNavbar', 'bi_live_hideRoomBackground', 'bi_live_hideRoomHeader',
        'bi_live_hideBottomSections', 'bi_live_hideFloatingSidebar', 'bi_live_hideGiftBar',
        'bi_live_hidePkAndActivities', 'bi_live_hideLoginGuide', 'bi_live_hideChatPanel',
        'bi_live_hideRankList', 'bi_live_hideChatMedals', 'bi_live_hideChatInput',
      ];
      const visible = await evalPage(`(() => {
        for (const a of ${JSON.stringify(allLiveAttrs)}) document.documentElement.setAttribute('data-zm-' + a, 'true');
        return ['#home-header', '#home-feed', '#video-player', '#commentapp', '#right-box', '#danmukuBox'].every(vis);
      })()`);
      assert.equal(visible, true, 'Live toggles must never bleed onto Home or Video');
    });
  });

  it('Space & Dynamic (#70): all 8 toggles hide exact mainland/overseas targets and never bleed into Home or Video', async () => {
    const spaceDynFixture = `
      <div class="space-header">
        <div id="sp-toutu-1" class="header-toutu">Banner 1</div>
        <div id="sp-toutu-2" class="toutu">Banner 2</div>
        <div id="sp-stats-hdr" class="nav-statistics">Header Stats</div>
      </div>
      <div class="space-navbar">
        <div id="sp-stats-nav" class="nav-statistics">Nav Stats</div>
        <div id="sp-tabs-ov" class="nav-bar__main-left">Overseas Tabs</div>
      </div>
      <div class="n">
        <div id="sp-stats-ml" class="n-statistics">Mainland Stats</div>
        <div id="sp-tabs-ml" class="n-tab-links">Mainland Tabs</div>
      </div>
      <div class="space-home">
        <div id="sp-mp-block" class="masterpiece-block">Masterpiece</div>
        <section id="sp-mp-section"><div id="sp-mp-card" class="masterpiece-block__card">MP Card</div></section>
        <section id="sp-normal-section"><div id="sp-normal-card">Normal Video</div></section>
      </div>
      <div class="bili-dyn-home--member">
        <aside id="dyn-left" class="left">Left</aside>
        <main>
          <div id="dyn-composer" class="bili-dyn-publishing">Composer</div>
          <div id="dyn-normal" class="bili-dyn-list__item"><div class="bili-dyn-card-video">Normal</div></div>
          <div id="dyn-goods-1" class="bili-dyn-list__item"><div class="bili-dyn-card-goods">Goods 1</div></div>
          <div id="dyn-goods-2" class="bili-dyn-list__item"><div class="dyn-goods">Goods 2</div></div>
          <div id="dyn-ad" class="bili-dyn-list__item"><div class="bili-dyn-item__ad">Ad</div></div>
          <div id="dyn-goods-cls" class="bili-dyn-list__item"><div class="foo-goods-card">Goods Cls</div></div>
          <div id="dyn-mall" class="bili-dyn-list__item"><a href="https://mall.bilibili.com/item">Mall</a></div>
          <div id="dyn-cm" class="bili-dyn-list__item"><a href="https://cm.bilibili.com/track">CM</a></div>
        </main>
        <aside id="dyn-right" class="right">Right</aside>
      </div>
      <div id="dyn-topic" class="bili-dyn-topic-box">Topics</div>
    `;

    await withFixturePage(spaceDynFixture, async ({ evalPage }) => {
      const checks = [
        ['bi_space_hideBanner', ['#sp-toutu-1', '#sp-toutu-2']],
        ['bi_space_hideStats', ['#sp-stats-hdr', '#sp-stats-nav', '#sp-stats-ml']],
        ['bi_space_hideTabs', ['#sp-tabs-ov', '#sp-tabs-ml']],
        ['bi_space_hideMasterpiece', ['#sp-mp-block', '#sp-mp-section', '#sp-mp-card']],
        ['bi_dynamic_hideLeftSidebar', ['#dyn-left']],
        ['bi_dynamic_hideRightSidebar', ['#dyn-right', '#dyn-topic']],
        ['bi_dynamic_hideComposer', ['#dyn-composer']],
        ['bi_dynamic_hideAdsAndGoods', ['#dyn-goods-1', '#dyn-goods-2', '#dyn-ad', '#dyn-goods-cls', '#dyn-mall', '#dyn-cm']],
      ];
      const allTargets = [...new Set([
        ...checks.flatMap(([, sels]) => sels),
        '#sp-normal-section',
        '#dyn-normal',
      ])];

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

    // Zero bleed check on Home + Video fixture
    await withFixturePage(`
      <main id="home-feed" class="bili-feed4-layout"><div class="feed-card">Card</div></main>
      <div id="video-player" class="bpx-player-container"><div class="bpx-player-sending-area">Send</div></div>
      <div id="right-box" class="right-container"><div class="recommend-list-v1">Rec</div></div>
    `, async ({ evalPage }) => {
      const attrs = [
        'bi_space_hideBanner', 'bi_space_hideStats', 'bi_space_hideTabs', 'bi_space_hideMasterpiece',
        'bi_dynamic_hideLeftSidebar', 'bi_dynamic_hideRightSidebar', 'bi_dynamic_hideComposer', 'bi_dynamic_hideAdsAndGoods',
      ];
      const visible = await evalPage(`(() => {
        for (const a of ${JSON.stringify(attrs)}) document.documentElement.setAttribute('data-zm-' + a, 'true');
        return ['#home-feed', '#video-player', '#right-box'].every(vis);
      })()`);
      assert.equal(visible, true, 'Space & Dynamic toggles must never bleed onto Home or Video');
    });
  });

  it('Global (#71): hideAllAds, hideLoginPrompts, and hideAllDanmu apply across Home/Search/Video/Live/Dynamic', async () => {
    const globalFixture = `
      <div id="g-home-ad-1" class="feed-card"><div class="bili-video-card__info--ad">Ad</div></div>
      <div id="g-home-ad-2" class="bili-feed-card"><div class="bili-video-card__info--ad">Ad</div></div>
      <div id="g-home-ad-3" class="feed-card"><div class="ad-report">Ad</div></div>
      <div id="g-home-ad-4" class="bili-video-card__info--creative-ad">Creative</div>
      <div id="g-home-normal" class="feed-card"><div class="bili-video-card__info--tit">Normal</div></div>
      <div class="search-page-wrapper">
        <div id="g-s-banner" class="activity-banner">Search Banner</div>
        <div id="g-s-activity" class="search-activity">Search Activity</div>
        <div id="g-s-ad" class="bili-video-card"><div class="bili-video-card__info--ad">Search Ad</div></div>
        <div id="g-s-normal" class="bili-video-card"><div class="bili-video-card__info--tit">Normal</div></div>
      </div>
      <div class="left-container">
        <div id="activity_vote">Activity Vote</div>
        <div id="g-v-creative" class="video-ad-creative-card">Creative</div>
        <div id="g-v-lad" class="ad-report">Left Ad</div>
      </div>
      <div class="right-container">
        <div id="slide_ad">Slide Ad</div>
        <div id="g-v-rad" class="ad-report">Right Ad</div>
        <div id="g-v-small" class="video-card-ad-small">Small</div>
        <div id="g-v-special" class="video-page-special-card-small">Special</div>
        <div id="danmukuBox">Danmu Box</div>
      </div>
      <div id="g-d-goods" class="bili-dyn-list__item"><div class="bili-dyn-card-goods">Goods</div></div>
      <div id="g-d-dyngoods" class="bili-dyn-list__item"><div class="dyn-goods">Dyn Goods</div></div>
      <div id="g-d-ad" class="bili-dyn-list__item"><div class="bili-dyn-item__ad">Dyn Ad</div></div>
      <div id="g-d-card" class="bili-dyn-list__item"><div class="x-goods-card">Card</div></div>
      <div id="g-d-mall" class="bili-dyn-list__item"><a href="https://mall.bilibili.com/p">Mall</a></div>
      <div id="g-d-cm" class="bili-dyn-list__item"><a href="https://cm.bilibili.com/c">CM</a></div>
      <div id="g-d-normal" class="bili-dyn-list__item"><div class="bili-dyn-card-video">Dyn Normal</div></div>

      <div id="g-lp-1" class="login-panel-popover">Popover</div>
      <div id="g-lp-2" class="login-tip">Tip</div>
      <div id="g-lp-3" class="vip-login-tip">VIP Tip</div>
      <div id="g-lp-4" class="bili-mini-mask">Mask</div>
      <div id="g-lp-5" class="bili-mini-login-wrapper">Login</div>
      <div id="g-lp-6" class="unlogin-popover">Unlogin</div>
      <div id="g-lp-7" class="bpx-player-ctrl-quality-badge-needlogin">Need Login</div>
      <div id="g-lp-8" class="bpx-player-ctrl-playbackrate-unlogin">Unlogin Rate</div>
      <div id="switch-login-guide-vm">Live Login Guide</div>

      <div id="g-dm-1" class="bpx-player-dm-wrap">DM</div>
      <div id="g-dm-2" class="bpx-player-row-dm-wrap">Row DM</div>
      <div id="g-dm-3" class="bpx-player-cmd-dm-wrap">Cmd DM</div>
      <div class="bpx-player-sending-area"><div id="g-dm-4" class="bpx-player-video-inputbar">DM Input</div></div>
      <div id="g-dm-5" class="web-player-danmaku">Live DM</div>
      <div id="g-dm-6" class="danmaku-item-container">Live DM Item</div>
      <div id="chat-control-panel-vm">Live Chat Input</div>
    `;

    await withFixturePage(globalFixture, async ({ evalPage }) => {
      const checks = [
        ['bi_global_hideAllAds', [
          '#g-home-ad-1', '#g-home-ad-2', '#g-home-ad-3', '#g-home-ad-4',
          '#g-s-banner', '#g-s-activity', '#g-s-ad',
          '#activity_vote', '#g-v-creative', '#g-v-lad',
          '#slide_ad', '#g-v-rad', '#g-v-small', '#g-v-special',
          '#g-d-goods', '#g-d-dyngoods', '#g-d-ad', '#g-d-card', '#g-d-mall', '#g-d-cm',
        ]],
        ['bi_global_hideLoginPrompts', [
          '#g-lp-1', '#g-lp-2', '#g-lp-3', '#g-lp-4', '#g-lp-5',
          '#g-lp-6', '#g-lp-7', '#g-lp-8', '#switch-login-guide-vm',
        ]],
        ['bi_global_hideAllDanmu', [
          '#g-dm-1', '#g-dm-2', '#g-dm-3', '#g-dm-4', '#danmukuBox',
          '#g-dm-5', '#g-dm-6', '#chat-control-panel-vm',
        ]],
      ];
      const allTargets = [
        ...checks.flatMap(([, sels]) => sels),
        '#g-home-normal', '#g-s-normal', '#g-d-normal',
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

  it('CommentShadowSync (#68 BV16): hides input/replies/avatars across nested <bili-comments> Shadow DOM, handles pause/unpause, dynamic mounts, no duplicate styles, and cleans detached observers', async () => {
    await withFixturePage('<div id="commentapp"></div>', async ({ evalPage }) => {
      const res = await evalPage(`(async () => {
        window.chrome = {
          storage: {
            local: { get: async () => ({ zm_settings_bilibili: {} }) },
            onChanged: { addListener: () => {} },
          },
          runtime: {
            onMessage: { addListener: () => {} },
            getManifest: () => ({ version: '2.2' }),
          },
        };
        ${CORE_CONTENT_JS}
        ${BI_MAIN_JS}

        const waitTick = () => new Promise((r) => setTimeout(r, 25));

        function buildCommentTree() {
          const app = document.getElementById('commentapp');
          app.innerHTML = '';

          const comments = document.createElement('bili-comments');
          const commentsSR = comments.attachShadow({ mode: 'open' });

          const replyBoxTop = document.createElement('div');
          replyBoxTop.id = 'reply-commentbox';
          replyBoxTop.textContent = 'Top Reply Box';
          const commentBoxTop = document.createElement('bili-comment-box');
          const commentBoxTopSR = commentBoxTop.attachShadow({ mode: 'open' });
          const boxAvatar = document.createElement('bili-avatar');
          boxAvatar.id = 'user-avatar';
          boxAvatar.textContent = 'Box Avatar';
          commentBoxTopSR.appendChild(boxAvatar);

          const header = document.createElement('bili-comments-header-renderer');
          const headerSR = header.attachShadow({ mode: 'open' });
          const hCommentBox = document.createElement('div');
          hCommentBox.id = 'commentbox';
          hCommentBox.textContent = 'Header Input';
          const hDisabledBox = document.createElement('div');
          hDisabledBox.id = 'disabled-commentbox';
          hDisabledBox.textContent = 'Disabled Input';
          const hAvatar = document.createElement('div');
          hAvatar.id = 'user-avatar';
          hAvatar.textContent = 'Header Avatar';
          headerSR.append(hCommentBox, hDisabledBox, hAvatar);

          const thread = document.createElement('bili-comment-thread-renderer');
          const threadSR = thread.attachShadow({ mode: 'open' });
          const tReplyContainer = document.createElement('div');
          tReplyContainer.id = 'reply-container';
          tReplyContainer.textContent = 'Thread Reply Input';
          const tCommentBox = document.createElement('bili-comment-box');
          const tReplies = document.createElement('div');
          tReplies.id = 'replies';
          const repliesRenderer = document.createElement('bili-comment-replies-renderer');
          const repliesSR = repliesRenderer.attachShadow({ mode: 'open' });
          const replyRenderer = document.createElement('bili-comment-reply-renderer');
          const replySR = replyRenderer.attachShadow({ mode: 'open' });
          const replyAvatar = document.createElement('bili-avatar');
          replyAvatar.id = 'user-avatar';
          replyAvatar.textContent = 'Reply Avatar';
          replySR.appendChild(replyAvatar);
          repliesSR.appendChild(replyRenderer);
          tReplies.appendChild(repliesRenderer);

          const commentRenderer = document.createElement('bili-comment-renderer');
          const commentSR = commentRenderer.attachShadow({ mode: 'open' });
          const rootAvatar = document.createElement('div');
          rootAvatar.id = 'user-avatar';
          rootAvatar.textContent = 'Root Avatar';
          commentSR.appendChild(rootAvatar);

          threadSR.append(tReplyContainer, tCommentBox, tReplies, commentRenderer);
          commentsSR.append(replyBoxTop, commentBoxTop, header, thread);
          app.appendChild(comments);

          return {
            commentsSR, headerSR, threadSR, commentSR, repliesSR, replySR, commentBoxTopSR,
            els: {
              replyBoxTop, commentBoxTop, boxAvatar,
              hCommentBox, hDisabledBox, hAvatar,
              tReplyContainer, tCommentBox, tReplies, repliesRenderer,
              rootAvatar, replyAvatar,
            },
          };
        }

        const isDisp = (el) => getComputedStyle(el).display !== 'none';
        const styleCount = (sr) => sr.querySelectorAll('style[data-zm-comments-style="true"]').length;

        const t1 = buildCommentTree();
        await waitTick();

        // Initially visible, no injected styles
        const initial = {
          input: isDisp(t1.els.replyBoxTop) && isDisp(t1.els.hCommentBox) && isDisp(t1.els.tReplyContainer),
          replies: isDisp(t1.els.tReplies),
          avatars: isDisp(t1.els.boxAvatar) && isDisp(t1.els.hAvatar) && isDisp(t1.els.rootAvatar) && isDisp(t1.els.replyAvatar),
          styles: styleCount(t1.commentsSR) + styleCount(t1.headerSR) + styleCount(t1.threadSR) + styleCount(t1.commentSR) + styleCount(t1.replySR) + styleCount(t1.commentBoxTopSR),
        };

        // Enable all 3 shadow comment toggles (mixed case attribute names)
        document.documentElement.setAttribute('data-zm-bi_video_hideCommentInput', 'true');
        document.documentElement.setAttribute('data-zm-bi_video_hideCommentReplies', 'true');
        document.documentElement.setAttribute('data-zm-bi_video_hideCommentAvatars', 'true');
        await waitTick();

        const hidden = {
          replyBoxTop: isDisp(t1.els.replyBoxTop),
          commentBoxTop: isDisp(t1.els.commentBoxTop),
          hCommentBox: isDisp(t1.els.hCommentBox),
          hDisabledBox: isDisp(t1.els.hDisabledBox),
          tReplyContainer: isDisp(t1.els.tReplyContainer),
          tCommentBox: isDisp(t1.els.tCommentBox),
          tReplies: isDisp(t1.els.tReplies),
          repliesRenderer: isDisp(t1.els.repliesRenderer),
          boxAvatar: isDisp(t1.els.boxAvatar),
          hAvatar: isDisp(t1.els.hAvatar),
          rootAvatar: isDisp(t1.els.rootAvatar),
          replyAvatar: isDisp(t1.els.replyAvatar),
          styleCounts: [
            styleCount(t1.commentsSR),
            styleCount(t1.headerSR),
            styleCount(t1.threadSR),
            styleCount(t1.commentSR),
            styleCount(t1.replySR),
            styleCount(t1.commentBoxTopSR),
          ],
        };

        // Toggle off/on repeatedly: never duplicate <style>
        document.documentElement.removeAttribute('data-zm-bi_video_hideCommentInput');
        await waitTick();
        document.documentElement.setAttribute('data-zm-bi_video_hideCommentInput', 'true');
        await waitTick();
        const noDupCounts = [
          styleCount(t1.commentsSR),
          styleCount(t1.headerSR),
          styleCount(t1.threadSR),
          styleCount(t1.commentSR),
          styleCount(t1.replySR),
          styleCount(t1.commentBoxTopSR),
        ];

        // Pause removes all injected styles and restores visibility
        document.documentElement.setAttribute('data-zm-paused', 'true');
        await waitTick();
        const paused = {
          input: isDisp(t1.els.hCommentBox),
          replies: isDisp(t1.els.tReplies),
          avatars: isDisp(t1.els.rootAvatar) && isDisp(t1.els.replyAvatar),
          styles: styleCount(t1.commentsSR) + styleCount(t1.headerSR) + styleCount(t1.threadSR) + styleCount(t1.commentSR) + styleCount(t1.replySR) + styleCount(t1.commentBoxTopSR),
        };

        // Unpause re-applies
        document.documentElement.removeAttribute('data-zm-paused');
        await waitTick();
        const resumed = {
          input: isDisp(t1.els.hCommentBox),
          replies: isDisp(t1.els.tReplies),
          avatars: isDisp(t1.els.rootAvatar),
        };

        // Dynamic mount + SPA navigation replaces tree and prunes detached observers
        const observerCountBefore = window.ZenBilibiliComments?.getObserverCount?.() ?? -1;
        const t2 = buildCommentTree();
        window.dispatchEvent(new PopStateEvent('popstate'));
        await waitTick();
        const afterNav = {
          input: isDisp(t2.els.hCommentBox),
          replies: isDisp(t2.els.tReplies),
          avatars: isDisp(t2.els.rootAvatar) && isDisp(t2.els.replyAvatar),
          t2Styles: [styleCount(t2.commentsSR), styleCount(t2.headerSR), styleCount(t2.threadSR), styleCount(t2.commentSR), styleCount(t2.replySR), styleCount(t2.commentBoxTopSR)],
          observerCountBefore,
          observerCountAfter: window.ZenBilibiliComments?.getObserverCount?.() ?? -1,
        };

        return { initial, hidden, noDupCounts, paused, resumed, afterNav };
      })()`);

      assert.deepEqual(res.initial, { input: true, replies: true, avatars: true, styles: 0 });
      assert.deepEqual(res.hidden, {
        replyBoxTop: false,
        commentBoxTop: false,
        hCommentBox: false,
        hDisabledBox: false,
        tReplyContainer: false,
        tCommentBox: false,
        tReplies: false,
        repliesRenderer: false,
        boxAvatar: false,
        hAvatar: false,
        rootAvatar: false,
        replyAvatar: false,
        styleCounts: [1, 1, 1, 1, 1, 1],
      });
      assert.deepEqual(res.noDupCounts, [1, 1, 1, 1, 1, 1]);
      assert.deepEqual(res.paused, { input: true, replies: true, avatars: true, styles: 0 });
      assert.deepEqual(res.resumed, { input: false, replies: false, avatars: false });
      assert.deepEqual(res.afterNav.input, false);
      assert.deepEqual(res.afterNav.replies, false);
      assert.deepEqual(res.afterNav.avatars, false);
      assert.deepEqual(res.afterNav.t2Styles, [1, 1, 1, 1, 1, 1]);
      assert.ok(res.afterNav.observerCountBefore > 0, 'must track attached shadow-root observers');
      assert.equal(res.afterNav.observerCountAfter, res.afterNav.observerCountBefore,
        'SPA navigation must disconnect and prune detached shadow-root observers');
    });
  });

  it('DebugSnapshot: collects privacy-safe structural snapshot across page types/locales with zero private leaks', async () => {
    const richDom = `
      <div id="zenmode-inspector-root">Inspector Should Never Appear</div>
      <div class="bili-header">
        <div class="bili-header__menu is-zh bili-header__bar">
          <div class="left-entry">
            <div class="left-entry__item"><a href="//www.bilibili.com/en">Home</a></div>
            <div class="left-entry__item"><a href="//www.bilibili.com/en/anime">Anime</a></div>
          </div>
          <div class="center-search-container">
            <input value="SECRET_SEARCH_QUERY">
            <div class="search-panel">SECRET_SUGGESTION_KEYWORD</div>
          </div>
          <div class="right-entry">
            <div class="right-entry__item overseas-vip-entry">VIP<span class="red-num">3</span></div>
            <div class="right-entry__item"><a href="//space.bilibili.com/99887766">SECRET_USERNAME</a><span class="red-dot"></span></div>
          </div>
        </div>
        <div class="bili-header__banner">SECRET_BANNER_ALT</div>
      </div>
      <div class="login-panel-popover">SECRET_LOGIN_PROMPT</div>
      <div class="bpx-player-container">
        <div class="bpx-player-dm-wrap">SECRET_DANMU</div>
        <div class="bpx-player-cmd-dm-wrap">CMD</div>
        <div class="bpx-player-pbp">PBP</div>
        <div class="bpx-player-ending-wrap">END</div>
        <div class="bpx-player-sending-area"><div class="bpx-player-video-inputbar"></div></div>
      </div>
      <div id="viewbox_report">
        <h1 class="video-title">SECRET_VIDEO_TITLE_ABC123</h1>
        <div class="video-info-detail">12345 views</div>
      </div>
      <div id="v_desc">SECRET_EMAIL@example.com</div>
      <div id="commentapp"><div class="reply-content">SECRET_COMMENT_BODY</div></div>
      <div class="right-container">
        <div class="up-info-container"><a href="//space.bilibili.com/11223344">SECRET_UP_NAME</a></div>
        <div id="danmukuBox"></div>
        <div class="video-pod"></div>
        <div class="pop-live-small-mode"></div>
        <div class="next-play"></div>
        <div id="slide_ad"></div>
        <div class="rcmd-tab"><div class="recommend-list-v1"><div class="video-page-card-small">BV1SECRET999</div></div></div>
      </div>
      <div id="head-info-vm">Live Title SECRET_LIVE_ROOM</div>
      <div id="gift-control-vm"></div>
      <div id="pk-vm"></div>
      <div id="aside-area-vm"><div id="rank-list-vm"></div><div id="chat-control-panel-vm"></div></div>
      <div id="sections-vm"></div>
      <div id="sidebar-vm"></div>
      <div class="space-header"><div class="header-toutu"></div></div>
      <div class="space-navbar"><div class="nav-statistics"></div><div class="nav-bar__main-left"></div></div>
      <div class="space-home"><div class="masterpiece-block"></div></div>
      <div class="bili-dyn-home--member">
        <aside class="left"></aside>
        <div class="bili-dyn-publishing"></div>
        <div class="bili-dyn-list__item"><div class="bili-dyn-card-video"></div></div>
        <div class="bili-dyn-list__item"><div class="bili-dyn-card-goods"></div></div>
        <aside class="right"></aside>
      </div>
      <div class="search-header">
        <div class="search-tabs">SECRET_SEARCH_TAB</div>
        <div class="search-conditions"></div>
      </div>
      <div class="search-page-wrapper">
        <div class="activity-banner"></div>
        <div class="brand-ad-list"></div>
        <div class="search-page-all">
          <div class="live-room-card"></div>
          <div class="media-card"></div>
          <div class="user-card"></div>
          <div class="bili-video-card">
            <div class="bili-video-card__info--tit">SECRET_CARD_TITLE</div>
            <div class="bili-video-card__stats--left"><span class="bili-video-card__stats--item">1.2万</span></div>
          </div>
          <div class="bili-video-card">
            <div class="bili-video-card__info--ad">Ad</div>
          </div>
        </div>
      </div>
      <main class="bili-feed4-layout">
        <div class="container" style="display: grid; grid-template-columns: repeat(5, 1fr);">
          <div class="recommended-swipe">SECRET_CAROUSEL_TITLE</div>
          <div class="feed-card"><div class="bili-feed-card"><div class="bili-video-card"><a href="//www.bilibili.com/video/BV1HOME/">SECRET_HOME_TITLE</a></div></div></div>
          <div class="feed-card"><div class="bili-feed-card"><div class="bili-video-card__info--ad">SECRET_HOME_AD</div></div></div>
          <div class="bili-feed-card"><div class="bili-live-card">SECRET_HOME_LIVE</div></div>
          <div class="floor-single-card">SECRET_HOME_FLOOR</div>
        </div>
      </main>
      <div class="palette-button-wrap"></div>
      <div class="bili-footer">SECRET_FOOTER_TEXT</div>
    `;

    await withFixturePage(richDom, async ({ evalPage }) => {
      const res = await evalPage(`(async () => {
        // Override location via getter-safe mock URL passed to ZenEngine? Wait: we test actual collectDebugSnapshot
        // and verify helper classification with history.replaceState on about:blank won't change hostname,
        // so also verify ZenBilibiliDebug.detectSubdomain / detectPageType / detectLocaleVariant if exposed.
        window.chrome = {
          storage: {
            local: { get: async () => ({ zm_settings_bilibili: { bi_video_hideEndingScreen: true, __paused: false } }) },
            onChanged: { addListener: () => {} },
          },
          runtime: {
            onMessage: { addListener: () => {} },
            getManifest: () => ({ version: '2.2' }),
          },
        };
        ${CORE_CONTENT_JS}
        ${BI_MAIN_JS}
        await window.ZenEngine.init('bilibili');
        await new Promise((r) => setTimeout(r, 15));
        const snapshot = await window.ZenEngine.collectDebugSnapshot();
        return snapshot;
      })()`);

      assert.equal(res.schema, 'zenmode-debug/v1');
      assert.equal(res.site, 'bilibili');
      assert.ok(res.dom, 'DebugSnapshot collector must be registered with ZenEngine');
      assert.equal(typeof res.dom.subdomain, 'string');
      assert.equal(typeof res.dom.pageType, 'string');
      assert.equal(res.dom.localeVariant, 'zh-Hans', 'should detect overseas zh-Hans marker .bili-header__menu.is-zh');
      assert.equal(res.dom.header.layout, 'overseas');
      assert.equal(res.dom.header.leftItemCount, 2);
      assert.equal(res.dom.header.rightItemCount, 2);
      assert.equal(res.dom.header.searchBarDisplay, 'block');
      assert.equal(res.dom.header.bannerDisplay, 'block');
      assert.equal(res.dom.header.searchSuggestionsDisplay, 'block');
      assert.equal(res.dom.header.loginPopoverDisplay, 'block');
      assert.equal(res.dom.header.unreadBadgeCount, 2);
      assert.ok(res.dom.home, 'DebugSnapshot must include home section');
      assert.equal(res.dom.home.carouselDisplay, 'block');
      assert.equal(res.dom.home.feedContainerDisplay, 'grid');
      assert.equal(typeof res.dom.home.gridTemplateColumns, 'string');
      assert.equal(res.dom.home.gridTemplateColumns.split(/\s+/).length, 5);
      assert.equal(res.dom.home.floatingToolbarDisplay, 'block');
      assert.equal(res.dom.home.footerDisplay, 'block');
      assert.equal(res.dom.home.feedCardCount, 3);
      assert.equal(res.dom.home.adCount, 1);
      assert.equal(res.dom.home.liveCardCount, 1);
      assert.equal(res.dom.home.floorCardCount, 1);
      assert.equal(res.dom.video.endingScreenDisplay, 'none');
      assert.equal(res.dom.video.recommendedCount, 1);
      assert.equal(res.dom.search.tabsDisplay, 'block');
      assert.equal(res.dom.search.conditionsDisplay, 'block');
      assert.equal(res.dom.search.adCount, 3);
      assert.equal(res.dom.search.nonVideoCardCount, 3);
      assert.equal(res.dom.search.videoCardCount, 2);
      assert.equal(res.dom.search.cardStatsDisplay, 'block');
      assert.equal(res.dom.live.giftBarDisplay, 'block');
      assert.equal(res.dom.space.bannerDisplay, 'block');
      assert.equal(res.dom.dynamic.itemCount, 2);
      assert.equal(res.dom.dynamic.goodsOrAdCount, 1);

      const serialized = JSON.stringify(res);
      for (const secret of [
        'SECRET_VIDEO_TITLE_ABC123',
        'SECRET_SEARCH_QUERY',
        'SECRET_SUGGESTION_KEYWORD',
        'SECRET_BANNER_ALT',
        'SECRET_LOGIN_PROMPT',
        'SECRET_SEARCH_TAB',
        'SECRET_CARD_TITLE',
        'SECRET_CAROUSEL_TITLE',
        'SECRET_HOME_TITLE',
        'SECRET_HOME_AD',
        'SECRET_HOME_LIVE',
        'SECRET_HOME_FLOOR',
        'SECRET_FOOTER_TEXT',
        'BV1HOME',
        'SECRET_USERNAME',
        'SECRET_DANMU',
        'SECRET_EMAIL@example.com',
        'SECRET_COMMENT_BODY',
        'SECRET_UP_NAME',
        'BV1SECRET999',
        'SECRET_LIVE_ROOM',
        '99887766',
        '11223344',
        'zenmode-inspector-root',
      ]) {
        assert.equal(serialized.includes(secret), false, `snapshot leaked sensitive value: ${secret}`);
      }
    });
  });

  it('Popup UI & Inspector for Bilibili: Global first, subgroups/indent, 4 presets apply, Pick visible, hover preview uses exact-case selectors', async () => {
    const popupBodyMatch = POPUP_HTML.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
    assert.ok(popupBodyMatch, 'popup.html body must exist');
    const popupBody = popupBodyMatch[1].replace(/<script[\s\S]*?<\/script>/gi, '');

    const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
    await cdp.send('Page.enable', {}, sessionId);
    await cdp.send('Runtime.enable', {}, sessionId);
    const { frameTree } = await cdp.send('Page.getFrameTree', {}, sessionId);
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>${POPUP_CSS}</style></head><body>${popupBody}</body></html>`;
    await cdp.send('Page.setDocumentContent', { frameId: frameTree.frame.id, html }, sessionId);

    try {
      const res = await cdp.send('Runtime.evaluate', {
        expression: `(async () => {
          const sentMessages = [];
          const storageData = { zm_settings_bilibili: {} };
          window.__zmStylesCss = ${JSON.stringify(BI_CSS)};
          window.chrome = {
            tabs: {
              query: async () => [{ id: 1, url: 'https://www.bilibili.com/en/video/BV1test123/' }],
              connect: () => ({ onDisconnect: { addListener: () => {} }, disconnect: () => {} }),
              sendMessage: async (tabId, msg) => {
                sentMessages.push({ tabId, msg });
                if (msg.type === 'HIGHLIGHT_OPTION') {
                  return { status: 'visible', count: msg.selectors.length };
                }
                return { ok: true };
              },
            },
            storage: {
              local: {
                get: async (key) => ({ [key]: { ...(storageData[key] || {}) } }),
                set: async (obj) => { Object.assign(storageData, obj); },
              },
            },
            runtime: { lastError: null, getURL: (p) => 'chrome-extension://test/' + p },
          };
          ${SELECTOR_PARSER_JS}
          ${INSPECTOR_CLIENT_JS}
          ${POPUP_JS}
          await initPopup();

          const categoryTitles = Array.from(document.querySelectorAll('.category-title')).map((el) => el.textContent);
          const pickHidden = document.getElementById('pick-element-btn').hidden;
          const presetButtons = Array.from(document.querySelectorAll('#presets-bar .preset-btn')).map((el) => ({
            id: el.dataset.presetId,
            label: el.textContent,
          }));
          const subgroupHeaders = Array.from(document.querySelectorAll('.subgroup-header')).map((el) => el.textContent);
          const homeSection = Array.from(document.querySelectorAll('.category-section')).find(
            (s) => s.querySelector('.category-title')?.textContent === 'Home'
          );
          const homeSubgroups = Array.from(homeSection.querySelectorAll('.subgroup-header')).map((el) => el.textContent);
          const vprInput = document.getElementById('bi_home_videosPerRow');
          const vprMeta = vprInput ? {
            type: vprInput.type,
            min: vprInput.min,
            max: vprInput.max,
            value: vprInput.value,
          } : null;
          const indentedIds = Array.from(document.querySelectorAll('.option-item.is-indented')).map((el) => el.dataset.fullId);

          // Apply "Clean Live" preset and inspect stored settings
          document.querySelector('[data-preset-id="cleanLive"]').click();
          await new Promise((r) => setTimeout(r, 20));
          const cleanLiveStored = { ...storageData.zm_settings_bilibili };

          // Set bi_home_videosPerRow to 3, then Reset and verify clearOnReset clears it
          let resetMsg = null;
          if (vprInput) {
            vprInput.value = '3';
            vprInput.dispatchEvent(new Event('input', { bubbles: true }));
            await new Promise((r) => setTimeout(r, 20));
          }
          const vprStoredBeforeReset = storageData.zm_settings_bilibili.bi_home_videosPerRow;
          sentMessages.length = 0;
          document.getElementById('reset-btn').click();
          await new Promise((r) => setTimeout(r, 30));
          resetMsg = sentMessages.find((m) => m.msg.type === 'UPDATE_SETTINGS' && m.msg.replace === true)?.msg || null;
          const vprStoredAfterReset = Object.prototype.hasOwnProperty.call(storageData.zm_settings_bilibili, 'bi_home_videosPerRow');

          // Trigger hover preview on mixed-case options including placeholder & search tabs
          const item = document.querySelector('.option-item[data-full-id="bi_video_hideEndingScreen"]');
          item.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
          await new Promise((r) => setTimeout(r, 20));
          const highlightMsg = sentMessages.find((m) => m.msg.type === 'HIGHLIGHT_OPTION' && m.msg.fullId === 'bi_video_hideEndingScreen');
          const previewHint = item.querySelector('.option-preview-hint').textContent;

          const phItem = document.querySelector('.option-item[data-full-id="bi_header_hideSearchPlaceholder"]');
          phItem.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
          await new Promise((r) => setTimeout(r, 20));
          const phHighlightMsg = sentMessages.find((m) => m.msg.type === 'HIGHLIGHT_OPTION' && m.msg.fullId === 'bi_header_hideSearchPlaceholder');

          const stItem = document.querySelector('.option-item[data-full-id="bi_search_hideTabs"]');
          stItem.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
          await new Promise((r) => setTimeout(r, 20));
          const stHighlightMsg = sentMessages.find((m) => m.msg.type === 'HIGHLIGHT_OPTION' && m.msg.fullId === 'bi_search_hideTabs');

          const vprItem = document.querySelector('.option-item[data-full-id="bi_home_videosPerRow"]');
          if (vprItem) {
            vprItem.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
            await new Promise((r) => setTimeout(r, 20));
          }
          const vprHighlightMsg = sentMessages.find((m) => m.msg.type === 'HIGHLIGHT_OPTION' && m.msg.fullId === 'bi_home_videosPerRow');

          return {
            siteName: document.getElementById('site-name').textContent,
            categoryTitles,
            pickHidden,
            presetButtons,
            subgroupCount: subgroupHeaders.length,
            homeSubgroups,
            vprMeta,
            vprStoredBeforeReset,
            vprStoredAfterReset,
            vprResetMsgValue: resetMsg?.settings?.bi_home_videosPerRow,
            indentedIds,
            cleanLiveGiftBar: cleanLiveStored.bi_live_hideGiftBar,
            cleanLivePk: cleanLiveStored.bi_live_hidePkAndActivities,
            cleanLiveRank: cleanLiveStored.bi_live_hideRankList,
            cleanLiveBg: cleanLiveStored.bi_live_hideRoomBackground,
            cleanLiveBottom: cleanLiveStored.bi_live_hideBottomSections,
            highlightSelectors: highlightMsg ? highlightMsg.msg.selectors : null,
            previewHint,
            phHighlightSelectors: phHighlightMsg ? phHighlightMsg.msg.selectors : null,
            stHighlightSelectors: stHighlightMsg ? stHighlightMsg.msg.selectors : null,
            vprHighlightSelectors: vprHighlightMsg ? vprHighlightMsg.msg.selectors : null,
          };
        })()`,
        awaitPromise: true,
        returnByValue: true,
      }, sessionId);

      if (res.exceptionDetails) {
        throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text);
      }
      const out = res.result.value;
      assert.equal(out.siteName, 'bilibili');
      assert.deepEqual(out.categoryTitles, ['Global', 'Home', 'Header', 'Video', 'Search', 'Live', 'Space', 'Dynamic']);
      assert.equal(out.pickHidden, false, 'Pick button must be visible when inspector: true');
      assert.deepEqual(out.presetButtons, [
        { id: 'cleanWatch', label: 'Clean Watch' },
        { id: 'noDanmu', label: 'No Danmu' },
        { id: 'cleanLive', label: 'Clean Live' },
        { id: 'minimalFocus', label: 'Minimal Focus' },
      ]);
      assert.ok(out.subgroupCount >= 15, `expected >= 15 subgroup headers, got ${out.subgroupCount}`);
      assert.deepEqual(out.homeSubgroups, ['Top & Feed', 'Video Cards & Chrome', 'Layout']);
      assert.deepEqual(out.vprMeta, { type: 'range', min: '3', max: '6', value: '5' });
      assert.equal(out.vprStoredBeforeReset, '3');
      assert.equal(out.vprStoredAfterReset, false, 'clearOnReset must omit bi_home_videosPerRow from stored settings');
      assert.equal(out.vprResetMsgValue, false, 'reset UPDATE_SETTINGS must clear bi_home_videosPerRow');
      assert.deepEqual(out.indentedIds, [
        'bi_home_hideCustomerService',
        'bi_header_hideSearchPlaceholder',
        'bi_header_hideSearchSuggestions',
        'bi_video_hidedanmuinput',
        'bi_video_hideCommentInput',
        'bi_video_hideCommentReplies',
        'bi_video_hideCommentAvatars',
        'bi_video_hidesendmessage',
        'bi_video_hidechargebutton',
        'bi_video_hidefollowbutton',
        'bi_video_hidefollowedbutton',
        'bi_live_hideRankList',
        'bi_live_hideChatMedals',
        'bi_live_hideChatInput',
      ]);
      assert.equal(out.cleanLiveGiftBar, true);
      assert.equal(out.cleanLivePk, true);
      assert.equal(out.cleanLiveRank, true);
      assert.equal(out.cleanLiveBg, true);
      assert.equal(out.cleanLiveBottom, true);
      assert.deepEqual(out.highlightSelectors, ['.bpx-player-ending-wrap']);
      assert.equal(out.previewHint, 'Highlighted');
      assert.deepEqual(out.phHighlightSelectors, ['.nav-search-input']);
      assert.deepEqual(out.stHighlightSelectors, [
        '.search-header .search-tabs',
        '.search-layout .search-tabs',
        '.search-page-wrapper .search-tabs',
      ]);
      assert.ok(out.vprHighlightSelectors?.includes('.feed2 .container'), 'videosPerRow hover preview must include .feed2 .container');
      assert.ok(out.vprHighlightSelectors?.includes('.recommended-container_overseas'), 'videosPerRow hover preview must include .recommended-container_overseas');
    } finally {
      await cdp.send('Target.closeTarget', { targetId });
    }
  });

  it('Home (#67 BHO1-BHO9): scopes feed rules to mainland/overseas containers, overrides videosPerRow with clean revert, aligns rows, and avoids bleed', async () => {
    const home67Fixture = `
      <style>
        .feed2 .container,
        .bili-feed4-layout .container,
        .recommended-container_floor-aside .container,
        .recommended-container_overseas .container,
        .recommended-container_overseas {
          display: grid;
          grid-template-columns: repeat(5, 100px);
        }
        .bili-feed4-layout .container > .feed-card:nth-of-type(n+8) {
          margin-top: 40px;
        }
      </style>
      <main id="ml-layout" class="bili-feed4-layout">
        <div id="ml-container" class="container">
          <div id="ml-carousel-swipe" class="recommended-swipe">Carousel Swipe</div>
          <div id="ml-carousel-area" class="carousel-area">
            Carousel Area
            <div id="ml-carousel-footer" class="carousel-footer">Carousel Footer</div>
          </div>
          <div id="ml-ad-feed-1" class="feed-card"><div id="ml-ad-inner-1" class="bili-video-card__info--ad">Ad 1</div></div>
          <div id="ml-ad-feed-2" class="bili-feed-card"><div id="ml-ad-inner-2" class="bili-video-card__info--ad">Ad 2</div></div>
          <div id="ml-ad-feed-3" class="feed-card"><div id="ml-ad-inner-3" class="bili-video-card__info--creative-ad">Creative 1</div></div>
          <div id="ml-ad-feed-4" class="bili-feed-card"><div id="ml-ad-inner-4" class="bili-video-card__info--creative-ad">Creative 2</div></div>
          <div id="ml-ad-feed-5" class="feed-card"><div class="ad-report">Report 1</div></div>
          <div id="ml-ad-feed-6" class="bili-feed-card"><div class="ad-report">Report 2</div></div>
          <div id="ml-ad-feed-7" class="feed-card"><a href="//cm.bilibili.com/cm/api/1">CM 1</a></div>
          <div id="ml-ad-feed-8" class="bili-feed-card"><a href="//cm.bilibili.com/cm/api/2">CM 2</a></div>
          <div id="ml-live-wrap-1" class="feed-card"><div id="ml-live-card-1" class="bili-live-card">Live 1</div></div>
          <div id="ml-live-wrap-2" class="bili-feed-card"><div id="ml-live-card-2" class="bili-live-card">Live 2</div></div>
          <div id="ml-floor-card" class="floor-single-card">Bangumi Floor</div>
          <div id="ml-normal-card" class="feed-card">
            <div class="bili-feed-card">
              <div class="bili-video-card">
                <div class="bili-video-card__image">
                  <div id="ml-cover" class="bili-video-card__cover">Cover</div>
                  <div id="ml-watch-later" class="bili-watch-later--wrap">WL</div>
                  <div id="ml-prev-inline" class="v-inline-player">Inline</div>
                  <div id="ml-prev-live" class="v-inline-live-player">Live Inline</div>
                  <div id="ml-prev-bpx" class="bpx-player-container">BPX</div>
                  <video id="ml-prev-video"></video>
                  <div id="ml-prev-preview" class="bili-video-card__preview">Preview</div>
                  <div id="ml-prev-frame" class="van-framepreview">Frame</div>
                  <div id="ml-prev-danmu" class="bili-video-card__danmu">Danmu</div>
                </div>
                <div id="ml-stats" class="bili-video-card__stats">1.2万</div>
              </div>
            </div>
          </div>
        </div>
      </main>
      <div id="ml-feed2" class="feed2">
        <div id="ml-feed2-container" class="container">
          <div id="ml-feed2-carousel" class="recommended-swipe">Feed2 Carousel</div>
          <div id="ml-feed2-floor" class="floor-single-card">Feed2 Floor</div>
          <div id="ml-feed2-card" class="bili-feed-card">Feed2 Normal</div>
        </div>
      </div>
      <div id="ml-floor-aside" class="recommended-container_floor-aside">
        <div id="ml-floor-aside-container" class="container"><div>Aside Item</div></div>
      </div>
      <div id="ov-container-wrap" class="recommended-container_overseas">
        <div id="ov-inner-container" class="container">
          <div id="ov-carousel" class="carousel-area">Overseas Carousel</div>
          <div id="ov-ad" class="bili-feed-card"><div class="bili-video-card__info--ad">OV Ad</div></div>
          <div id="ov-live" class="bili-feed-card"><div class="bili-live-card">OV Live</div></div>
          <div id="ov-floor" class="floor-single-card">OV Floor</div>
          <div id="ov-normal" class="bili-feed-card">
            <div class="bili-video-card__image">
              <div id="ov-cover" class="bili-video-card__cover">OV Cover</div>
              <div id="ov-prev-inline" class="v-inline-player">OV Preview</div>
            </div>
          </div>
        </div>
      </div>
      <div id="toolbar-palette" class="palette-button-wrap">Palette</div>
      <div id="toolbar-fixed" class="fixed-sidenav-storage">Fixed</div>
      <footer id="footer-main" class="bili-footer">Main Footer</footer>
      <footer id="footer-intl" class="international-footer">Intl Footer</footer>
      <div class="search-page-wrapper">
        <div id="guard-search-live" class="bili-live-card">Search Live</div>
        <div id="guard-search-ad" class="feed-card"><div class="bili-video-card__info--ad">Search Ad</div></div>
        <div id="guard-search-floor" class="floor-single-card">Search Floor</div>
        <div id="guard-search-carousel" class="carousel-area">Search Carousel</div>
        <div class="bili-video-card__image"><div id="guard-search-preview" class="v-inline-player">Search Preview</div></div>
      </div>
      <div class="space-home">
        <div id="guard-space-live" class="bili-live-card">Space Live</div>
        <div id="guard-space-floor" class="floor-single-card">Space Floor</div>
        <div id="guard-space-ad" class="bili-feed-card"><div class="ad-report">Space Ad</div></div>
      </div>
    `;

    await withFixturePage(home67Fixture, async ({ evalPage }) => {
      const checks = [
        ['bi_home_hideCarousel', ['#ml-carousel-swipe', '#ml-carousel-area', '#ml-carousel-footer', '#ml-feed2-carousel', '#ov-carousel']],
        ['bi_home_hideAds', [
          '#ml-ad-feed-1', '#ml-ad-inner-1', '#ml-ad-feed-2', '#ml-ad-inner-2',
          '#ml-ad-feed-3', '#ml-ad-inner-3', '#ml-ad-feed-4', '#ml-ad-inner-4',
          '#ml-ad-feed-5', '#ml-ad-feed-6', '#ml-ad-feed-7', '#ml-ad-feed-8',
          '#ov-ad',
        ]],
        ['bi_global_hideAllAds', [
          '#ml-ad-feed-1', '#ml-ad-inner-1', '#ml-ad-feed-2', '#ml-ad-inner-2',
          '#ml-ad-feed-3', '#ml-ad-inner-3', '#ml-ad-feed-4', '#ml-ad-inner-4',
          '#ml-ad-feed-5', '#ml-ad-feed-6', '#ml-ad-feed-7', '#ml-ad-feed-8',
          '#ov-ad', '#guard-search-ad', '#guard-space-ad',
        ]],
        ['bi_home_hideLiveCards', ['#ml-live-wrap-1', '#ml-live-card-1', '#ml-live-wrap-2', '#ml-live-card-2', '#ov-live']],
        ['bi_home_hideFloorCards', ['#ml-floor-card', '#ml-feed2-floor', '#ov-floor']],
        ['bi_home_hideHoverPreview', [
          '#ml-prev-inline', '#ml-prev-live', '#ml-prev-bpx', '#ml-prev-video',
          '#ml-prev-preview', '#ml-prev-frame', '#ml-prev-danmu', '#ov-prev-inline',
        ]],
        ['bi_home_hideFloatingToolbar', ['#toolbar-palette', '#toolbar-fixed']],
        ['bi_home_hideFooter', ['#footer-main', '#footer-intl']],
      ];
      const allTargets = [
        ...new Set([
          ...checks.flatMap(([, sels]) => sels),
          '#ml-normal-card', '#ml-feed2-card', '#ov-normal',
          '#ml-cover', '#ml-watch-later', '#ml-stats', '#ov-cover',
          '#guard-search-live', '#guard-search-ad', '#guard-search-floor',
          '#guard-search-carousel', '#guard-search-preview',
          '#guard-space-live', '#guard-space-floor', '#guard-space-ad',
        ]),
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

      // Separate check for bi_home_hideAllVideos: hides Home feed containers without bleeding into Search/Space/chrome
      const allVideosRes = await evalPage(`(() => {
        document.documentElement.setAttribute('data-zm-bi_home_hideAllVideos', 'true');
        const hidden = ['#ml-feed2', '#ml-feed2-container', '#ml-container', '#ov-container-wrap', '#ov-inner-container'].map((s) => vis(s));
        const visible = [
          '#toolbar-palette', '#toolbar-fixed', '#footer-main', '#footer-intl',
          '#guard-search-live', '#guard-search-ad', '#guard-search-floor',
          '#guard-search-carousel', '#guard-search-preview',
          '#guard-space-live', '#guard-space-floor', '#guard-space-ad',
        ].map((s) => vis(s));
        document.documentElement.removeAttribute('data-zm-bi_home_hideAllVideos');
        return { hidden, visible };
      })()`);
      assert.deepEqual(allVideosRes.hidden, [false, false, false, false, false], 'bi_home_hideAllVideos must hide all Home containers');
      assert.ok(allVideosRes.visible.every(Boolean), 'bi_home_hideAllVideos must not bleed into Search, Space, toolbar, or footer');

      // Separate guard: bi_home_hideFooter must NOT hide .carousel-footer
      const footerGuard = await evalPage(`(() => {
        document.documentElement.setAttribute('data-zm-bi_home_hideFooter', 'true');
        const out = {
          mainFooter: vis('#footer-main'),
          intlFooter: vis('#footer-intl'),
          carouselFooter: vis('#ml-carousel-footer'),
        };
        document.documentElement.removeAttribute('data-zm-bi_home_hideFooter');
        return out;
      })()`);
      assert.deepEqual(footerGuard, { mainFooter: false, intlFooter: false, carouselFooter: true });

      // Row alignment helper + videosPerRow grid overrides (3, 4, 5, 6) + clean revert
      const gridRes = await evalPage(`(() => {
        const grids = ['#ml-container', '#ml-feed2-container', '#ml-floor-aside-container', '#ov-inner-container', '#ov-container-wrap'];
        const countCols = (sel) => getComputedStyle(document.querySelector(sel)).gridTemplateColumns.trim().split(/\\s+/).length;
        const marginOf = (sel) => getComputedStyle(document.querySelector(sel)).marginTop;

        const before = {
          cols: Object.fromEntries(grids.map((s) => [s, countCols(s)])),
          eighthMargin: marginOf('#ml-ad-feed-7'),
        };

        document.documentElement.setAttribute('data-zm-bi_home_hideCarousel', 'true');
        const carouselAlignedMargin = marginOf('#ml-ad-feed-7');
        document.documentElement.removeAttribute('data-zm-bi_home_hideCarousel');

        const perRow = {};
        for (const n of [3, 4, 5, 6]) {
          document.documentElement.setAttribute('data-zm-bi_home_videosPerRow', String(n));
          document.documentElement.style.setProperty('--zm-bi_home_videosPerRow', String(n));
          perRow[n] = {
            cols: Object.fromEntries(grids.map((s) => [s, countCols(s)])),
            eighthMargin: marginOf('#ml-ad-feed-7'),
          };
        }

        document.documentElement.removeAttribute('data-zm-bi_home_videosPerRow');
        document.documentElement.style.removeProperty('--zm-bi_home_videosPerRow');
        const after = {
          cols: Object.fromEntries(grids.map((s) => [s, countCols(s)])),
          eighthMargin: marginOf('#ml-ad-feed-7'),
        };
        return { before, carouselAlignedMargin, perRow, after };
      })()`);

      assert.equal(gridRes.before.eighthMargin, '40px');
      assert.equal(gridRes.carouselAlignedMargin, '0px', 'hideCarousel must zero out is-version8 nth-of-type(n+8) margin-top');
      for (const n of [3, 4, 5, 6]) {
        for (const [sel, count] of Object.entries(gridRes.perRow[n].cols)) {
          assert.equal(count, n, `videosPerRow=${n}: expected ${n} cols on ${sel}, got ${count}`);
        }
        assert.equal(gridRes.perRow[n].eighthMargin, '0px', `videosPerRow=${n}: must zero out margin-top`);
      }
      assert.deepEqual(gridRes.after, gridRes.before, 'removing videosPerRow must cleanly revert grid columns and margin-top');
    });
  });

  it('ZenInspector highlights Bilibili elements using exact-case parsed selectors', async () => {
    await withFixturePage(`
      <div class="bpx-player-container" style="width: 400px; height: 220px;">
        <div class="bpx-player-ending-wrap" style="width: 200px; height: 100px;">Ending</div>
      </div>
    `, async ({ evalPage }) => {
      const res = await evalPage(`(async () => {
        let messageListener = null;
        window.chrome = {
          runtime: {
            onMessage: { addListener: (fn) => { messageListener = fn; } },
            onConnect: { addListener: () => {} },
            lastError: null,
          },
          storage: { onChanged: { addListener: () => {} } },
        };
        ${SELECTOR_PARSER_JS}
        ${INSPECTOR_JS}
        const map = window.ZenSelectorParser.parseSelectorsByOption(${JSON.stringify(BI_CSS)});
        const selectors = map['bi_video_hideEndingScreen'];
        const reply = await new Promise((resolve) => {
          messageListener(
            { type: 'HIGHLIGHT_OPTION', fullId: 'bi_video_hideEndingScreen', label: 'Hide Ending Screen', category: 'Video', selectors, isAction: false },
            {},
            resolve
          );
        });
        const hostPresent = Boolean(document.getElementById('zenmode-inspector-root'));
        messageListener({ type: 'CLEAR_HIGHLIGHT' }, {}, () => {});
        const hostRemovedAfterClear = !document.getElementById('zenmode-inspector-root');
        return { selectors, reply, hostPresent, hostRemovedAfterClear };
      })()`);

      assert.deepEqual(res.selectors, ['.bpx-player-ending-wrap']);
      assert.equal(res.reply?.status, 'visible');
      assert.equal(res.reply?.count, 1);
      assert.equal(res.hostPresent, true);
      assert.equal(res.hostRemovedAfterClear, true);
    });
  });

  it('Live logged-in & modern DOM regressions: video-info-meta stats, cm.bilibili.com & fixed-card ads, video-resource-list, collab follow, and live PK/gift overlays', async () => {
    const liveFixture = `
      <main class="bili-feed4-layout">
        <div class="feed-card" id="home-cm-ad">
          <div class="bili-feed-card">
            <div class="bili-video-card is-rcmd">
              <a class="bili-video-card__image--link" href="//cm.bilibili.com/cm/api/fees/pc/sync/v2?msg=test">Ad</a>
            </div>
          </div>
        </div>
        <div class="feed-card" id="home-normal-card">
          <div class="bili-feed-card">
            <div class="bili-video-card is-rcmd">
              <a class="bili-video-card__image--link" href="//www.bilibili.com/video/BV1test/">Normal</a>
            </div>
          </div>
        </div>
      </main>
      <div class="palette-button-wrap">
        <div class="fixed-card" id="palette-ad-card">
          <div class="palette-button-adcard pop-ad">Ad</div>
          <span>查看详情</span>
        </div>
        <div class="watchlater-pip-button" id="palette-pip">0</div>
        <div class="to-top-btn" id="palette-top">顶部</div>
      </div>
      <div class="left-container">
        <div id="viewbox_report" class="video-info-container">
          <div class="video-info-title"><h1 id="v-title" class="video-title">Title</h1></div>
          <div class="video-info-meta" id="v-stats-meta">
            <div class="video-info-detail-list video-info-detail-content" id="v-stats-list">21.9万 1683</div>
          </div>
        </div>
        <div class="video-tag-container" id="v-tags">Tags</div>
        <div class="video-resource-list" id="v-resource-banner">一起来看LIVE跨年季 立即查看</div>
      </div>
      <div class="right-container">
        <div class="up-panel-container">
          <div class="members-info-container">
            <div class="membersinfo-upcard">
              <a id="collab-avatar" class="avatar" href="//space.bilibili.com/1">Avatar</a>
              <span id="collab-follow-btn" class="add-follow-btn">+</span>
              <a id="collab-name" class="staff-name" href="//space.bilibili.com/1">Creator</a>
            </div>
          </div>
        </div>
      </div>
      <div id="head-info-vm">
        <div id="live-title-keep">Live Room Title</div>
        <div class="activity-gather-entry activity-pendant" id="live-pendant">巅峰之夜</div>
      </div>
      <div id="anchor-team-pk-vm" class="anchor-team-pk-player">Team PK</div>
      <div id="gift-menu-vm" class="gift-menu-root">Gift Menu</div>
      <div id="gift-screen-animation-vm" class="gift-anim-setting">Gift Anim</div>
      <div id="aside-area-vm">Chat Sidebar</div>
    `;

    await withFixturePage(liveFixture, async ({ evalPage }) => {
      const cases = [
        ['bi_video_hideVideoStats', ['#v-stats-meta', '#v-stats-list'], ['#v-title', '#v-tags']],
        ['bi_global_hideAllAds', ['#home-cm-ad', '#palette-ad-card', '#v-resource-banner'], ['#home-normal-card', '#palette-pip', '#palette-top', '#v-title', '#v-tags']],
        ['bi_video_hideActivityBanner', ['#v-resource-banner'], ['#v-title', '#v-tags']],
        ['bi_video_hidefollowbutton', ['#collab-follow-btn'], ['#collab-avatar', '#collab-name']],
        ['bi_live_hidePkAndActivities', ['#anchor-team-pk-vm', '#live-pendant'], ['#live-title-keep', '#aside-area-vm']],
        ['bi_live_hideGiftBar', ['#gift-menu-vm', '#gift-screen-animation-vm'], ['#live-title-keep', '#aside-area-vm']],
      ];

      for (const [opt, hiddenSels, visibleSels] of cases) {
        const res = await evalPage(`(() => {
          const attr = 'data-zm-' + ${JSON.stringify(opt)};
          document.documentElement.setAttribute(attr, 'true');
          const out = {
            hidden: ${JSON.stringify(hiddenSels)}.map((s) => vis(s)),
            visible: ${JSON.stringify(visibleSels)}.map((s) => vis(s)),
          };
          document.documentElement.removeAttribute(attr);
          return out;
        })()`);
        assert.deepEqual(res.hidden, hiddenSels.map(() => false), `${opt}: expected hidden ${hiddenSels}`);
        assert.deepEqual(res.visible, visibleSels.map(() => true), `${opt}: expected visible ${visibleSels}`);
      }

      // Verify DebugSnapshot detects modern .video-info-meta stats, .video-resource-list, #anchor-team-pk-vm, #gift-menu-vm
      const snap = await evalPage(`(() => {
        let collector = null;
        window.ZenEngine = {
          init() {},
          registerDebugCollector(fn) { collector = fn; },
        };
        ${BI_MAIN_JS}
        return collector();
      })()`);
      assert.notEqual(snap.video?.statsDisplay, null, 'DebugSnapshot must detect .video-info-meta video stats');
      assert.notEqual(snap.video?.activityBannerDisplay, null, 'DebugSnapshot must detect .video-resource-list');
      assert.notEqual(snap.live?.pkDisplay, null, 'DebugSnapshot must detect #anchor-team-pk-vm');
      assert.notEqual(snap.live?.giftBarDisplay, null, 'DebugSnapshot must detect #gift-menu-vm');
    });
  });

  it('Header (#66 BH1-BH5): hides banner with compact bar contrast, placeholder, suggestions, login popovers, and unread badges without unintended bleed', async () => {
    const header66Fixture = `
      <style>
        .bili-header.bili-header--large .bili-header__bar { position: absolute; background: transparent; color: rgb(255, 255, 255); }
        .bili-header .left-entry a, .bili-header .right-entry a { color: rgb(255, 255, 255); }
        .bili-header .right-entry .header-upload-entry a { color: rgb(255, 255, 255); background: rgb(251, 114, 153); }
        .bili-header .right-entry .red-num { color: rgb(255, 255, 255); background: rgb(250, 90, 87); }
        .bili-header .right-entry .header-avatar-unlogin-wrap a { color: rgb(255, 255, 255); background: rgb(0, 174, 236); }
        .nav-search-input::placeholder { color: rgb(148, 153, 160); opacity: 1; }
      </style>
      <div class="bili-header bili-header--large">
        <div id="bh-bar" class="bili-header__bar">
          <ul class="left-entry">
            <li><a id="bh-left-link" href="//www.bilibili.com/">首页</a></li>
            <li><span id="bh-left-span" class="entry-title">番剧</span></li>
          </ul>
          <div id="bh-search-wrap" class="center-search-container">
            <input id="bh-search-input" class="nav-search-input" placeholder="Hot trending query">
            <div id="bh-trending" class="trending">Trending</div>
            <div id="bh-search-panel" class="search-panel">
              <div id="bh-panel-trending" class="trending">Panel Trending</div>
            </div>
            <div id="bh-nav-search-panel" class="nav-search-panel">Nav Panel</div>
            <div id="bh-popover-search-panel" class="search-panel-popover">Popover Panel</div>
          </div>
          <ul class="right-entry">
            <li id="bh-unlogin-avatar" class="header-avatar-unlogin-wrap"><a id="bh-login-trigger">登录</a></li>
            <li id="bh-msg-item">
              <a id="bh-msg-link" href="//message.bilibili.com/">消息</a>
              <span id="bh-badge-num" class="red-num">3</span>
              <span id="bh-badge-msg" class="red-num--message">2</span>
              <span id="bh-badge-point" class="red-point"></span>
              <span id="bh-badge-dot" class="red-dot"></span>
              <div class="message-entry"><span id="bh-badge-msg-inner" class="message-inner-list__item--num">5</span></div>
            </li>
            <li id="bh-dyn-item">
              <a id="bh-dyn-link" href="//t.bilibili.com/">动态</a>
              <span id="bh-badge-dyn" class="red-num--dynamic">1</span>
            </li>
            <li id="bh-upload-item" class="header-upload-entry"><a id="bh-upload-link" href="//member.bilibili.com/platform/upload">投稿</a></li>
          </ul>
        </div>
        <div id="bh-banner" class="bili-header__banner">Banner Artwork</div>
        <div id="bh-channel" class="bili-header__channel">Channel Row</div>
      </div>
      <div class="bili-header" id="bh-has-banner-hdr">
        <div id="bh-has-banner-bar" class="bili-header__bar"><span id="bh-hb-span" class="mini-header__title">Home</span></div>
        <div id="bh-banner-alt" class="bili-header__banner">Alt Banner</div>
      </div>
      <div id="bh-outside-badge" class="red-num">9</div>
      <div id="bh-lp-1" class="login-panel-popover">Login Popover</div>
      <div id="bh-lp-2" class="login-tip">Login Tip</div>
      <div id="bh-lp-3" class="login-tip-content">Login Tip Content</div>
      <div id="bh-lp-4" class="vip-login-tip">VIP Login Tip</div>
      <div id="bh-lp-5" class="unlogin-popover">Unlogin Popover</div>
      <div id="bh-lp-6" class="bili-mini-mask">Mini Mask</div>
      <div id="bh-lp-7" class="bili-mini-login-wrapper">Mini Login</div>
    `;

    await withFixturePage(header66Fixture, async ({ evalPage }) => {
      // BH1: Banner & compact bar contrast
      const bannerRes = await evalPage(`(() => {
        const before = {
          banner: vis('#bh-banner'),
          bannerAlt: vis('#bh-banner-alt'),
          channel: vis('#bh-channel'),
          barPos: getComputedStyle(document.querySelector('#bh-bar')).position,
          leftColor: getComputedStyle(document.querySelector('#bh-left-link')).color,
        };
        document.documentElement.setAttribute('data-zm-bi_header_hideHeaderBanner', 'true');
        const after = {
          banner: vis('#bh-banner'),
          bannerAlt: vis('#bh-banner-alt'),
          channel: vis('#bh-channel'),
          barPos: getComputedStyle(document.querySelector('#bh-bar')).position,
          barBg: getComputedStyle(document.querySelector('#bh-bar')).backgroundColor,
          barShadow: getComputedStyle(document.querySelector('#bh-bar')).boxShadow,
          hbBarPos: getComputedStyle(document.querySelector('#bh-has-banner-bar')).position,
          hbTextColor: getComputedStyle(document.querySelector('#bh-hb-span')).color,
          leftColor: getComputedStyle(document.querySelector('#bh-left-link')).color,
          leftSpanColor: getComputedStyle(document.querySelector('#bh-left-span')).color,
          rightColor: getComputedStyle(document.querySelector('#bh-msg-link')).color,
          uploadColor: getComputedStyle(document.querySelector('#bh-upload-link')).color,
          badgeColor: getComputedStyle(document.querySelector('#bh-badge-num')).color,
          loginColor: getComputedStyle(document.querySelector('#bh-login-trigger')).color,
        };
        document.documentElement.removeAttribute('data-zm-bi_header_hideHeaderBanner');
        return { before, after };
      })()`);
      assert.equal(bannerRes.before.banner, true);
      assert.equal(bannerRes.before.bannerAlt, true);
      assert.equal(bannerRes.before.barPos, 'absolute');
      assert.equal(bannerRes.after.banner, false);
      assert.equal(bannerRes.after.bannerAlt, false);
      assert.equal(bannerRes.after.channel, true);
      assert.equal(bannerRes.after.barPos, 'relative');
      assert.equal(bannerRes.after.barBg, 'rgb(255, 255, 255)');
      assert.notEqual(bannerRes.after.barShadow, 'none');
      assert.equal(bannerRes.after.hbBarPos, 'relative');
      assert.equal(bannerRes.after.hbTextColor, 'rgb(24, 25, 28)');
      assert.equal(bannerRes.after.leftColor, 'rgb(24, 25, 28)');
      assert.equal(bannerRes.after.leftSpanColor, 'rgb(24, 25, 28)');
      assert.equal(bannerRes.after.rightColor, 'rgb(24, 25, 28)');
      assert.equal(bannerRes.after.uploadColor, 'rgb(255, 255, 255)');
      assert.equal(bannerRes.after.badgeColor, 'rgb(255, 255, 255)');
      assert.equal(bannerRes.after.loginColor, 'rgb(255, 255, 255)');

      // BH2: Search placeholder
      const phRes = await evalPage(`(() => {
        const inp = document.querySelector('#bh-search-input');
        const before = {
          color: getComputedStyle(inp, '::placeholder').color,
          opacity: getComputedStyle(inp, '::placeholder').opacity,
        };
        document.documentElement.setAttribute('data-zm-bi_header_hideSearchPlaceholder', 'true');
        const after = {
          color: getComputedStyle(inp, '::placeholder').color,
          opacity: getComputedStyle(inp, '::placeholder').opacity,
          inputVisible: vis('#bh-search-input'),
        };
        document.documentElement.removeAttribute('data-zm-bi_header_hideSearchPlaceholder');
        return { before, after };
      })()`);
      assert.equal(phRes.before.opacity, '1');
      assert.equal(phRes.after.color, 'rgba(0, 0, 0, 0)');
      assert.equal(phRes.after.opacity, '0');
      assert.equal(phRes.after.inputVisible, true);

      // BH3-BH5: Suggestions, Login Popovers, Unread Badges
      const checks = [
        ['bi_header_hideSearchSuggestions', ['#bh-trending', '#bh-search-panel', '#bh-panel-trending', '#bh-nav-search-panel', '#bh-popover-search-panel']],
        ['bi_header_hideLoginPopover', ['#bh-lp-1', '#bh-lp-2', '#bh-lp-3', '#bh-lp-4', '#bh-lp-5', '#bh-lp-6', '#bh-lp-7']],
        ['bi_header_hideUnreadBadges', ['#bh-badge-num', '#bh-badge-msg', '#bh-badge-dyn', '#bh-badge-point', '#bh-badge-dot', '#bh-badge-msg-inner']],
      ];
      const allTargets = [
        ...checks.flatMap(([, sels]) => sels),
        '#bh-search-wrap', '#bh-search-input',
        '#bh-unlogin-avatar', '#bh-login-trigger',
        '#bh-msg-link', '#bh-dyn-link', '#bh-outside-badge',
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

  it('Search (#66 BS1-BS5): hides tabs, conditions, ads, non-video cards in All results, and card stats without bleeding into Home, Video, dedicated tabs, or duration', async () => {
    const search66Fixture = `
      <div class="search-header">
        <div id="bs-tabs-hdr" class="search-tabs">Tabs Header</div>
        <div id="bs-cond-hdr" class="search-conditions">Cond Header</div>
      </div>
      <div class="search-layout">
        <div id="bs-tabs-layout" class="search-tabs">Tabs Layout</div>
        <div id="bs-cond-layout" class="search-conditions">Cond Layout</div>
      </div>
      <div class="search-page-wrapper">
        <div id="bs-tabs-wrap" class="search-tabs">Tabs Wrapper</div>
        <div id="bs-cond-wrap" class="search-conditions">Cond Wrapper</div>
        <div id="bs-ad-banner" class="activity-banner">Banner Ad</div>
        <div id="bs-ad-activity" class="search-activity">Activity Ad</div>
        <div id="bs-ad-brand" class="brand-ad-list">Brand Ad List</div>
        <div id="bs-ad-game" class="activity-game-list">Game Activity List</div>
        <div id="bs-ad-card-1" class="bili-video-card"><div id="bs-ad-info-1" class="bili-video-card__info--ad">Ad Tag</div></div>
        <div id="bs-ad-card-2" class="bili-video-card"><div id="bs-ad-info-2" class="bili-video-card__info--creative-ad">Creative Ad</div></div>
        <div id="bs-ad-item-1" class="video-list-item"><div class="bili-video-card__info--ad">Item Ad</div></div>
        <div id="bs-ad-item-2" class="video-list-item"><div class="bili-video-card__info--creative-ad">Item Creative Ad</div></div>
        <div class="search-page-all">
          <div id="bs-all-live-1" class="live-room-card">Live 1</div>
          <div id="bs-all-live-2" class="bili-live-card">Live 2</div>
          <div id="bs-all-live-3" class="live-list">Live List</div>
          <div id="bs-all-live-4" class="live-room-list">Live Room List</div>
          <div id="bs-all-media-1" class="media-card">Media 1</div>
          <div id="bs-all-media-2" class="media-list">Media List</div>
          <div id="bs-all-media-3" class="bangumi-pgc-list">Bangumi List</div>
          <div id="bs-all-user-1" class="user-card">User 1</div>
          <div id="bs-all-user-2" class="user-list">User List</div>
          <div id="bs-all-user-3" class="b-user-video-card">User Video Card</div>
          <div class="video-list">
            <div id="bs-grid-ad-col" class="col_3">
              <div id="bs-grid-ad-card" class="bili-video-card">
                <a href="//cm.bilibili.com/cm/api/fees/pc/sync/v2">Promo</a>
                <div id="bs-grid-ad-badge" class="bili-video-card__stats--ad">广告</div>
              </div>
            </div>
            <div id="bs-grid-live-col" class="col_3">
              <div id="bs-grid-live-card" class="bili-video-card">
                <a href="//live.bilibili.com/545068">Live Room</a>
                <div class="v-inline-live-player"></div>
              </div>
            </div>
            <div id="bs-normal-col" class="col_3">
              <div id="bs-normal-card" class="bili-video-card">
                <a href="//www.bilibili.com/video/BV1test/">Normal Video</a>
                <div class="bili-video-card__stats">
                  <div id="bs-stats-left" class="bili-video-card__stats--left">
                    <span id="bs-stats-item" class="bili-video-card__stats--item">1.2万</span>
                  </div>
                  <span id="bs-stats-duration" class="bili-video-card__stats__duration">12:34</span>
                </div>
              </div>
            </div>
          </div>
        </div>
        <div class="search-page-live">
          <div id="bs-tab-live" class="live-room-card">Dedicated Live Tab</div>
        </div>
        <div class="search-page-bangumi">
          <div id="bs-tab-bangumi" class="media-card">Dedicated Bangumi Tab</div>
        </div>
        <div class="search-page-upuser">
          <div id="bs-tab-user" class="user-card">Dedicated User Tab</div>
        </div>
      </div>
      <main class="bili-feed4-layout">
        <div id="bs-home-card" class="bili-video-card">
          <div id="bs-home-stats-left" class="bili-video-card__stats--left">
            <span id="bs-home-stats-item" class="bili-video-card__stats--item">99万</span>
          </div>
          <span id="bs-home-duration" class="bili-video-card__stats__duration">05:00</span>
        </div>
        <div id="bs-home-live" class="live-room-card">Home Live</div>
      </main>
    `;

    await withFixturePage(search66Fixture, async ({ evalPage }) => {
      const checks = [
        ['bi_search_hideTabs', ['#bs-tabs-hdr', '#bs-tabs-layout', '#bs-tabs-wrap']],
        ['bi_search_hideConditions', ['#bs-cond-hdr', '#bs-cond-layout', '#bs-cond-wrap']],
        ['bi_search_hideAds', [
          '#bs-ad-banner', '#bs-ad-activity', '#bs-ad-brand', '#bs-ad-game',
          '#bs-ad-card-1', '#bs-ad-info-1', '#bs-ad-card-2', '#bs-ad-info-2',
          '#bs-ad-item-1', '#bs-ad-item-2',
          '#bs-grid-ad-col', '#bs-grid-ad-card', '#bs-grid-ad-badge',
        ]],
        ['bi_search_hideNonVideoCards', [
          '#bs-all-live-1', '#bs-all-live-2', '#bs-all-live-3', '#bs-all-live-4',
          '#bs-all-media-1', '#bs-all-media-2', '#bs-all-media-3',
          '#bs-all-user-1', '#bs-all-user-2', '#bs-all-user-3',
          '#bs-grid-live-col', '#bs-grid-live-card',
        ]],
        ['bi_search_hideCardStats', ['#bs-stats-left', '#bs-stats-item']],
        ['bi_global_hideAllAds', [
          '#bs-ad-banner', '#bs-ad-activity', '#bs-ad-brand', '#bs-ad-game',
          '#bs-ad-card-1', '#bs-ad-info-1', '#bs-ad-info-2',
          '#bs-grid-ad-col', '#bs-grid-ad-card', '#bs-grid-ad-badge',
        ]],
      ];
      const allTargets = [
        ...new Set([
          ...checks.flatMap(([, sels]) => sels),
          '#bs-normal-col', '#bs-normal-card', '#bs-stats-duration',
          '#bs-tab-live', '#bs-tab-bangumi', '#bs-tab-user',
          '#bs-home-card', '#bs-home-stats-left', '#bs-home-stats-item', '#bs-home-duration', '#bs-home-live',
        ]),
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
});
