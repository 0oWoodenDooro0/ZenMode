import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { VIS_HELPER_JS, launchCdpBrowser } from './lib/cdp-harness.mjs';
import { collectSiteRouteMetrics } from '../scripts/lib/browser-driver.mjs';
import { createRequire } from 'node:module';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const require = createRequire(import.meta.url);

const TW_CSS = fs.readFileSync(path.join(REPO_ROOT, 'sites/twitch/styles.css'), 'utf8');
const TW_MAIN_JS = fs.readFileSync(path.join(REPO_ROOT, 'sites/twitch/main.js'), 'utf8');
const CORE_CONTENT_JS = fs.readFileSync(path.join(REPO_ROOT, 'core/content.js'), 'utf8');
const CORE_INSPECTOR_JS = fs.readFileSync(path.join(REPO_ROOT, 'core/inspector.js'), 'utf8');
const POPUP_JS = fs.readFileSync(path.join(REPO_ROOT, 'popup/popup.js'), 'utf8');
const { parseSelectorsByOption } = require(path.join(REPO_ROOT, 'core/selector-parser.js'));

function extractTwitchPopupOptionIds() {
  const twStart = POPUP_JS.indexOf('siteKey: "twitch"');
  const biStart = POPUP_JS.indexOf('siteKey: "bilibili"');
  assert.ok(twStart !== -1 && biStart > twStart, 'twitch config block must exist in popup/popup.js');
  const twBlock = POPUP_JS.slice(twStart, biStart);
  const catRe = /name:\s*"([^"]+)",\s*options:\s*\[([\s\S]*?)\]/g;
  const optRe = /id:\s*"([^"]+)"/g;
  const keys = [];
  let cm;
  while ((cm = catRe.exec(twBlock))) {
    const cat = cm[1].toLowerCase();
    let om;
    while ((om = optRe.exec(cm[2]))) {
      keys.push(`tw_${cat}_${om[1]}`);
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

function findHashedClassViolations(cssText) {
  const cleaned = cssText.replace(/\/\*[\s\S]*?\*\//g, '');
  // Strip quoted attribute values so class-like strings inside attr values aren't misread
  const withoutQuotes = cleaned.replace(/"[^"]*"|'[^']*'/g, '""');
  const violations = [];
  // Match CSS class selectors outside declaration blocks
  const selectorBlocks = withoutQuotes.replace(/\{[^}]*\}/g, '\n');
  const classRe = /\.([A-Za-z_][A-Za-z0-9_-]*)/g;
  let m;
  while ((m = classRe.exec(selectorBlocks))) {
    const cls = m[1];
    // Styled-components generated component class (e.g., Layout-sc-1xcs6mc-0)
    if (/-sc-[a-z0-9]+-\d+$/i.test(cls)) {
      violations.push(`.${cls}`);
      continue;
    }
    // Ephemeral Emotion/styled-components hash class (mixed-case 5-8 ASCII letters, no hyphen/underscore)
    if (/^[A-Za-z]{5,8}$/.test(cls) && /[A-Z]/.test(cls) && /[a-z]/.test(cls)) {
      violations.push(`.${cls}`);
    }
  }
  return violations;
}

describe('Twitch stylesheet static guardrails', () => {
  it('contains zero nested :has() selectors', () => {
    const nested = findNestedHasViolations(TW_CSS);
    assert.deepEqual(nested, [], `nested :has() found: ${nested.join(', ')}`);
  });

  it('contains zero ephemeral styled-components / Emotion hashed class names', () => {
    const hashed = findHashedClassViolations(TW_CSS);
    assert.deepEqual(hashed, [], `hashed class selectors found: ${hashed.join(', ')}`);
  });

  it('contains zero brittle full SVG path[d="..."] selectors', () => {
    const cleaned = TW_CSS.replace(/\/\*[\s\S]*?\*\//g, '');
    assert.equal(/path\[d=/i.test(cleaned), false, 'styles.css must not match raw SVG path[d=...] strings');
  });

  it('does not target unscoped main.twilight-main for tw_home_hideAllStream', () => {
    const map = parseSelectorsByOption(TW_CSS);
    const homeAllSelectors = map['tw_home_hideAllStream'] || [];
    assert.ok(homeAllSelectors.length > 0, 'tw_home_hideAllStream must exist');
    assert.equal(
      homeAllSelectors.some((s) => /^main\.twilight-main$/i.test(s.trim())),
      false,
      'tw_home_hideAllStream must be scoped to front-page content, not bare main.twilight-main'
    );
  });

  it('matches all 69 Twitch options in popup/popup.js 1-to-1 case-sensitively', () => {
    const popupKeys = extractTwitchPopupOptionIds().sort();
    const cssKeys = Object.keys(parseSelectorsByOption(TW_CSS)).sort();
    assert.equal(popupKeys.length, 69, `expected 69 Twitch popup options, got ${popupKeys.length}`);
    assert.deepEqual(cssKeys, popupKeys, 'CSS option keys must match popup Twitch options 1-to-1 (case-sensitive)');
  });

  it('enables inspector: true for Twitch in popup/popup.js', () => {
    const twStart = POPUP_JS.indexOf('siteKey: "twitch"');
    const biStart = POPUP_JS.indexOf('siteKey: "bilibili"');
    const twBlock = POPUP_JS.slice(twStart, biStart);
    assert.match(twBlock, /\binspector:\s*true\b/, 'Twitch siteConfig must enable inspector: true');
  });

  it('defines sitePresets.twitch (cleanStream, noMonetization, minimalFocus) with valid option keys', () => {
    const validKeys = new Set(extractTwitchPopupOptionIds());
    const presetsStart = POPUP_JS.indexOf('const sitePresets = {');
    assert.ok(presetsStart !== -1, 'sitePresets must exist in popup/popup.js');
    // Extract sitePresets object via Function evaluation (no DOM required)
    const presetsEnd = POPUP_JS.indexOf('async function initPopup()', presetsStart);
    const presetsSrc = POPUP_JS.slice(presetsStart, presetsEnd);
    const presetsObj = new Function(`${presetsSrc}; return sitePresets;`)();
    const twPresets = presetsObj.twitch;
    assert.ok(Array.isArray(twPresets), 'sitePresets.twitch must be an array');
    const ids = twPresets.map((p) => p.id);
    assert.deepEqual(ids, ['cleanStream', 'noMonetization', 'minimalFocus']);
    for (const preset of twPresets) {
      const keys = Object.keys(preset.settings || {});
      assert.ok(keys.length > 0, `preset ${preset.id} must define at least one setting`);
      for (const k of keys) {
        assert.ok(validKeys.has(k), `preset ${preset.id} references unknown Twitch option ${k}`);
      }
    }
  });
});

describe('Twitch ZenMode browser behavior', () => {
  let browser;
  let cdp;

  before(async () => {
    browser = await launchCdpBrowser({ tempPrefix: 'zm-tw-test-' });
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
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>${TW_CSS}</style></head><body>${bodyHtml}</body></html>`;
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

  it('Chromium accepts every CSS rule block in sites/twitch/styles.css without dropping any', async () => {
    const cleaned = TW_CSS.replace(/\/\*[\s\S]*?\*\//g, '');
    const expectedBlocks = (cleaned.match(/\{/g) || []).length;
    const optionCount = Object.keys(parseSelectorsByOption(TW_CSS)).length;
    assert.equal(expectedBlocks, optionCount, `expected ${optionCount} CSS rule blocks matching options, got ${expectedBlocks}`);
    await withFixturePage('<div id="stub"></div>', async ({ evalPage }) => {
      const ruleCount = await evalPage(`document.styleSheets[0].cssRules.length`);
      assert.equal(ruleCount, expectedBlocks, `expected ${expectedBlocks} valid CSSStyleRules, got ${ruleCount}`);
    });
  });

  it('Home scoping: tw_home_hideAllStream hides front-page content on Home but never hides /directory or /<channel>', async () => {
    // 1. Home page fixture matching live Twitch DOM
    await withFixturePage(`
      <main class="twilight-main">
        <div data-a-target="root-scroller" class="root-scrollable__content">
          <div class="root-scrollable__wrapper">
            <div>
              <div data-a-target="front-page-carousel" class="front-page-carousel">Featured Carousel</div>
              <div>
                <div class="common-centered-column">
                  <section id="front-page-main-content" data-a-target="front-page-main-content">Live on Twitch Shelves</section>
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>
    `, async ({ evalPage }) => {
      const res = await evalPage(`(() => {
        const before = {
          carousel: vis('[data-a-target="front-page-carousel"]'),
          feed: vis('[data-a-target="front-page-main-content"]'),
        };
        document.documentElement.setAttribute('data-zm-tw_home_hideCarousel', 'true');
        const onlyCarousel = {
          carousel: vis('[data-a-target="front-page-carousel"]'),
          feed: vis('[data-a-target="front-page-main-content"]'),
        };
        document.documentElement.removeAttribute('data-zm-tw_home_hideCarousel');

        document.documentElement.setAttribute('data-zm-tw_home_hideAllStream', 'true');
        const allHidden = {
          main: vis('main.twilight-main'),
          carousel: vis('[data-a-target="front-page-carousel"]'),
          feed: vis('[data-a-target="front-page-main-content"]'),
        };
        return { before, onlyCarousel, allHidden };
      })()`);

      assert.deepEqual(res.before, { carousel: true, feed: true });
      assert.deepEqual(res.onlyCarousel, { carousel: false, feed: true });
      assert.deepEqual(res.allHidden, { main: true, carousel: false, feed: false });
    });

    // 2. Directory page fixture
    await withFixturePage(`
      <main class="twilight-main">
        <div data-a-target="root-scroller">
          <ul data-a-target="browse-type-tab-list"><li>Categories</li><li>Live Channels</li></ul>
          <div id="directory-grid">Browse Directory Cards</div>
        </div>
      </main>
    `, async ({ evalPage }) => {
      const visible = await evalPage(`(() => {
        document.documentElement.setAttribute('data-zm-tw_home_hideAllStream', 'true');
        return {
          main: vis('main.twilight-main'),
          tabs: vis('[data-a-target="browse-type-tab-list"]'),
          grid: vis('#directory-grid'),
        };
      })()`);
      assert.deepEqual(visible, { main: true, tabs: true, grid: true });
    });

    // 3. Live stream page fixture
    await withFixturePage(`
      <main class="twilight-main">
        <div id="channel-player">Video Player</div>
        <div id="live-channel-stream-information">Stream Metadata</div>
      </main>
    `, async ({ evalPage }) => {
      const visible = await evalPage(`(() => {
        document.documentElement.setAttribute('data-zm-tw_home_hideAllStream', 'true');
        return {
          main: vis('main.twilight-main'),
          player: vis('#channel-player'),
          info: vis('#live-channel-stream-information'),
        };
      })()`);
      assert.deepEqual(visible, { main: true, player: true, info: true });
    });
  });

  it('Header (logged-in): all 11 toggles hide their exact semantic targets without bleeding into siblings', async () => {
    const loggedInHeader = `
      <nav class="top-nav" data-a-target="top-nav-container">
        <div class="top-nav__menu">
          <div id="nav-left">
            <a data-a-target="home-link" href="/">Twitch</a>
            <div id="nav-links-group">
              <div id="following-slot">
                <div>
                  <a data-a-target="following-link" data-test-selector="top-nav__following-link" href="/directory/following">Following</a>
                  <div class="navigation-link__indicator-container"></div>
                </div>
              </div>
              <div id="browse-slot">
                <div>
                  <a data-a-target="browse-link" data-test-selector="top-nav__browse-link" href="/directory">Browse</a>
                  <div class="navigation-link__indicator-container"></div>
                </div>
              </div>
            </div>
            <div id="more-slot">
              <button data-a-target="ellipsis-button" aria-label="More Options">...</button>
            </div>
          </div>
          <div id="nav-center">
            <div class="top-nav__search-container">
              <div class="search-box" data-a-target="nav-search-box"><input aria-label="Search Input"></div>
            </div>
          </div>
          <div id="nav-right">
            <div id="prime-slot" class="top-nav__prime">
              <div class="prime-offers">
                <div data-test-selector="test_selector_prime_tracking_button_wrapper">
                  <button data-a-target="prime-offers-icon">Prime</button>
                </div>
              </div>
            </div>
            <div id="notif-slot">
              <div class="onsite-notifications">
                <button data-a-target="notifications-button">Notifications</button>
              </div>
            </div>
            <div id="whisper-slot">
              <button data-a-target="whisper-box-button" data-test-selector="whisper-box-button">Whispers</button>
            </div>
            <div id="bits-slot">
              <button data-a-target="top-nav-get-bits-button">Get Bits</button>
            </div>
            <div id="turbo-slot">
              <a href="/turbo" data-a-target="top-nav-turbo-link">Turbo</a>
            </div>
            <div id="account-slot">
              <div data-a-target="dropdown-up">
                <button data-a-target="user-menu-toggle" data-test-selector="user-menu__toggle">Account</button>
              </div>
            </div>
          </div>
        </div>
      </nav>
    `;

    const cases = [
      ['tw_header_hideTwitchLogo', 'a[data-a-target="home-link"]', '#browse-slot'],
      ['tw_header_hideFollowing', '#following-slot', '#browse-slot'],
      ['tw_header_hideBrowse', '#browse-slot', '#following-slot'],
      ['tw_header_hideMoreOptions', '#more-slot', '#browse-slot'],
      ['tw_header_hideSearchBar', '[data-a-target="nav-search-box"]', '#prime-slot'],
      ['tw_header_hideLunaIcon', '#prime-slot', '#account-slot'],
      ['tw_header_hideNotificationsIcon', '#notif-slot', '#account-slot'],
      ['tw_header_hideWhispersIcon', '#whisper-slot', '#account-slot'],
      ['tw_header_hideBitsIcon', '#bits-slot', '#account-slot'],
      ['tw_header_hideTurboIcon', '#turbo-slot', '#account-slot'],
      ['tw_header_hideAccountIcon', '#account-slot', '#prime-slot'],
    ];

    await withFixturePage(loggedInHeader, async ({ evalPage }) => {
      for (const [opt, targetSel, siblingSel] of cases) {
        const res = await evalPage(`(() => {
          const attr = 'data-zm-' + ${JSON.stringify(opt)};
          const beforeTarget = vis(${JSON.stringify(targetSel)});
          const beforeSibling = vis(${JSON.stringify(siblingSel)});
          document.documentElement.setAttribute(attr, 'true');
          const afterTarget = vis(${JSON.stringify(targetSel)});
          const afterSibling = vis(${JSON.stringify(siblingSel)});
          document.documentElement.removeAttribute(attr);
          return { beforeTarget, beforeSibling, afterTarget, afterSibling };
        })()`);
        assert.deepEqual(
          res,
          { beforeTarget: true, beforeSibling: true, afterTarget: false, afterSibling: true },
          `Header toggle ${opt} failed isolation check`
        );
      }
    });
  });

  it('Header (logged-out): hideAccountIcon hides user menu toggle without hiding Log In / Sign Up', async () => {
    const loggedOutHeader = `
      <nav class="top-nav" data-a-target="top-nav-container">
        <div class="top-nav__menu">
          <div><a data-a-target="home-link" href="/">Twitch</a></div>
          <div><div class="top-nav__search-container"><div class="search-box" data-a-target="nav-search-box">Search</div></div></div>
          <div>
            <div id="auth-wrapper">
              <div data-a-target="user-card" class="anon-user">
                <button data-a-target="login-button">Log In</button>
                <button data-a-target="signup-button">Sign Up</button>
              </div>
              <div data-a-target="dropdown-up">
                <button data-a-target="user-menu-toggle" data-test-selector="user-menu__toggle">Menu</button>
              </div>
            </div>
          </div>
        </div>
      </nav>
    `;

    await withFixturePage(loggedOutHeader, async ({ evalPage }) => {
      const res = await evalPage(`(() => {
        document.documentElement.setAttribute('data-zm-tw_header_hideAccountIcon', 'true');
        return {
          login: vis('button[data-a-target="login-button"]'),
          signup: vis('button[data-a-target="signup-button"]'),
          menu: vis('button[data-a-target="user-menu-toggle"]'),
        };
      })()`);
      assert.deepEqual(res, { login: true, signup: true, menu: false });
    });

    // Shared-wrapper defensive check: More Options never hides sibling Browse link
    await withFixturePage(`
      <nav class="top-nav"><div class="top-nav__menu"><div>
        <div id="shared-left">
          <a data-a-target="browse-link" href="/directory">Browse</a>
          <button data-a-target="ellipsis-button">...</button>
        </div>
      </div></div></nav>
    `, async ({ evalPage }) => {
      const res = await evalPage(`(() => {
        document.documentElement.setAttribute('data-zm-tw_header_hideMoreOptions', 'true');
        return {
          browse: vis('a[data-a-target="browse-link"]'),
          ellipsis: vis('button[data-a-target="ellipsis-button"]'),
        };
      })()`);
      assert.deepEqual(res, { browse: true, ellipsis: false });
    });
  });

  it('Sidebar (expanded + collapsed): hides Followed, Live, and Recommended Categories without hiding Viewers Also Watch', async () => {
    const expandedSidebar = `
      <div id="side-nav">
        <div id="sec-followed" class="side-nav-section" role="group" aria-label="Followed Channels">
          <div class="followed-side-nav-header--expanded">Followed Channels</div>
          <a data-test-selector="followed-channel" data-a-id="followed-channel-0" href="/streamerA">StreamerA</a>
        </div>
        <div id="sec-live" class="side-nav-section" role="group" aria-label="Live Channels">
          <div data-a-target="side-nav-header-expanded">Live Channels</div>
          <a data-test-selector="recommended-channel" data-a-id="recommended-channel-0" href="/streamerB">StreamerB</a>
          <a href="/directory/category/just-chatting">Category Tag Link</a>
        </div>
        <div id="sec-cats" class="side-nav-section" role="group" aria-label="Recommended Categories">
          <div data-a-target="side-nav-header-expanded">Recommended Categories</div>
          <a data-test-selector="recommended-category" data-a-id="recommended-category-0" href="/directory/category/just-chatting">Just Chatting</a>
        </div>
        <div id="sec-similar" class="side-nav-section" role="group" aria-label="StreamerB Viewers Also Watch">
          <div data-a-target="side-nav-header-expanded">Viewers Also Watch</div>
          <a data-test-selector="similarity-channel" data-a-id="similarity-channel-0" href="/streamerC">StreamerC</a>
        </div>
      </div>
    `;

    const collapsedSidebar = `
      <div id="side-nav">
        <div id="sec-followed" class="side-nav-section" role="group" aria-label="Followed Channels">
          <div data-a-target="side-nav-header-collapsed"><svg><path d="M0 0"></path></svg></div>
          <a data-test-selector="followed-channel" data-a-id="followed-channel-0" href="/streamerA">A</a>
        </div>
        <div id="sec-live" class="side-nav-section" role="group" aria-label="Live Channels">
          <div data-a-target="side-nav-header-collapsed"><svg><path d="M1 1"></path></svg></div>
          <a data-test-selector="recommended-channel" data-a-id="recommended-channel-0" href="/streamerB">B</a>
        </div>
        <div id="sec-cats" class="side-nav-section" role="group" aria-label="Recommended Categories">
          <div data-a-target="side-nav-header-collapsed"><svg><path d="M2 2"></path></svg></div>
          <a href="/directory/category/just-chatting">JC</a>
        </div>
        <div id="sec-similar" class="side-nav-section" role="group" aria-label="StreamerB Viewers Also Watch">
          <div data-a-target="side-nav-header-collapsed"><svg><path d="M3 3"></path></svg></div>
          <a data-test-selector="similarity-channel" data-a-id="similarity-channel-0" href="/streamerC">C</a>
        </div>
      </div>
    `;

    for (const [mode, html] of [['expanded', expandedSidebar], ['collapsed', collapsedSidebar]]) {
      await withFixturePage(html, async ({ evalPage }) => {
        const res = await evalPage(`(() => {
          const check = (attr) => {
            document.documentElement.setAttribute(attr, 'true');
            const state = {
              followed: vis('#sec-followed'),
              live: vis('#sec-live'),
              cats: vis('#sec-cats'),
              similar: vis('#sec-similar'),
            };
            document.documentElement.removeAttribute(attr);
            return state;
          };
          return {
            followed: check('data-zm-tw_sidebar_hideFollowedChannels'),
            live: check('data-zm-tw_sidebar_hideLiveChannels'),
            cats: check('data-zm-tw_sidebar_hideRecommendedCategories'),
          };
        })()`);

        assert.deepEqual(res.followed, { followed: false, live: true, cats: true, similar: true }, `${mode}: hideFollowedChannels`);
        assert.deepEqual(res.live, { followed: true, live: false, cats: true, similar: true }, `${mode}: hideLiveChannels`);
        assert.deepEqual(res.cats, { followed: true, live: true, cats: false, similar: true }, `${mode}: hideRecommendedCategories`);
      });
    }
  });

  it('Stream: all 10 toggles hide their exact semantic button/panel without touching siblings', async () => {
    const streamFixture = `
      <main class="twilight-main">
        <div id="live-channel-stream-information">
          <div class="metadata-layout__support">
            <a id="channel-name-link" href="/streamer">Streamer</a>
            <div id="actions-row">
              <div>
                <div><button data-a-target="follow-button" data-test-selector="follow-button">Follow</button></div>
                <div><button data-a-target="unfollow-button" data-test-selector="unfollow-button">Unfollow</button></div>
                <div><button data-a-target="notifications-toggle-button" aria-label="Turn on notifications">Bell</button></div>
              </div>
              <div>
                <div><button data-a-target="top-nav-get-bits-button" data-test-selector="bits-button">Cheer</button></div>
                <div id="gift-wrap"><div><div><button data-a-target="gift-button">Gift a Sub</button></div></div></div>
                <div id="sub-wrap"><div><button data-a-target="subscribe-button">Subscribe</button></div></div>
              </div>
            </div>
          </div>
          <div id="share-more-row">
            <button data-a-target="share-button" aria-label="Share">Share</button>
            <button data-a-target="report-button-more-button" aria-label="More options">More</button>
          </div>
        </div>
        <div id="live-channel-about-panel" class="about-section">About Streamer</div>
        <div class="channel-panels-container">Channel Panels</div>
      </main>
    `;

    const cases = [
      ['tw_stream_hideFollowButton', 'button[data-a-target="follow-button"]', 'button[data-a-target="subscribe-button"]'],
      ['tw_stream_hideFollowedButton', 'button[data-a-target="unfollow-button"]', 'button[data-a-target="follow-button"]'],
      ['tw_stream_hideNotificationButton', 'button[data-a-target="notifications-toggle-button"]', 'button[data-a-target="unfollow-button"]'],
      ['tw_stream_hideBitsButton', 'button[data-a-target="top-nav-get-bits-button"]', 'button[data-a-target="subscribe-button"]'],
      ['tw_stream_hideGiftButton', 'button[data-a-target="gift-button"]', 'button[data-a-target="subscribe-button"]'],
      ['tw_stream_hideSubscribeButton', 'button[data-a-target="subscribe-button"]', 'button[data-a-target="gift-button"]'],
      ['tw_stream_hideShareButton', 'button[data-a-target="share-button"]', 'button[data-a-target="report-button-more-button"]'],
      ['tw_stream_hideMoreOptionsButton', 'button[data-a-target="report-button-more-button"]', 'button[data-a-target="share-button"]'],
      ['tw_stream_hideAboutPanel', '#live-channel-about-panel', '.channel-panels-container'],
      ['tw_stream_hideChannelPanels', '.channel-panels-container', '#live-channel-about-panel'],
    ];

    await withFixturePage(streamFixture, async ({ evalPage }) => {
      for (const [opt, targetSel, siblingSel] of cases) {
        const res = await evalPage(`(() => {
          const attr = 'data-zm-' + ${JSON.stringify(opt)};
          document.documentElement.setAttribute(attr, 'true');
          const state = {
            target: vis(${JSON.stringify(targetSel)}),
            sibling: vis(${JSON.stringify(siblingSel)}),
            channelName: vis('#channel-name-link'),
          };
          document.documentElement.removeAttribute(attr);
          return state;
        })()`);
        assert.deepEqual(
          res,
          { target: false, sibling: true, channelName: true },
          `Stream toggle ${opt} failed isolation check`
        );
      }
    });
  });

  it('ZenEngine pause/unpause cleanly toggles Twitch attributes', async () => {
    await withFixturePage(`
      <main class="twilight-main">
        <div data-a-target="front-page-carousel" class="front-page-carousel">Carousel</div>
      </main>
    `, async ({ evalPage }) => {
      const res = await evalPage(`(async () => {
        let stored = { zm_settings_twitch: { tw_home_hideCarousel: true } };
        window.chrome = {
          storage: {
            local: { get: async (k) => ({ [k]: stored[k] }) },
            onChanged: { addListener() {} },
          },
          runtime: { onMessage: { addListener() {} }, getManifest: () => ({ version: '2.2' }) },
        };
        ${CORE_CONTENT_JS}
        await window.ZenEngine.init('twitch');
        const activeHidden = !vis('[data-a-target="front-page-carousel"]');
        window.ZenEngine.applySettingsObject({ __paused: true, tw_home_hideCarousel: true }, { clearMissing: true });
        const pausedVisible = vis('[data-a-target="front-page-carousel"]');
        window.ZenEngine.applySettingsObject({ __paused: false, tw_home_hideCarousel: true }, { clearMissing: true });
        const resumedHidden = !vis('[data-a-target="front-page-carousel"]');
        return { activeHidden, pausedVisible, resumedHidden };
      })()`);
      assert.deepEqual(res, { activeHidden: true, pausedVisible: true, resumedHidden: true });
    });
  });

  it('ZenEngine.sanitizePathname redacts Twitch channels, videos, clips, and private routes while preserving static roots and YouTube rules', async () => {
    await withFixturePage('<div id="stub"></div>', async ({ evalPage }) => {
      const res = await evalPage(`(() => {
        ${CORE_CONTENT_JS}
        const z = window.ZenEngine;
        z.siteKey = 'twitch';
        return {
          hasStaticRoots: z.TWITCH_STATIC_ROOTS instanceof Set && z.TWITCH_STATIC_ROOTS.has('directory'),
          home: z.sanitizePathname('/'),
          directory: z.sanitizePathname('/directory'),
          category: z.sanitizePathname('/directory/category/just-chatting'),
          following: z.sanitizePathname('/following'),
          settings: z.sanitizePathname('/settings'),
          channel: z.sanitizePathname('/secretStreamer'),
          channelAbout: z.sanitizePathname('/secretStreamer/about'),
          channelClip: z.sanitizePathname('/secretStreamer/clip/SecretClip123'),
          channelVideo: z.sanitizePathname('/secretStreamer/video/555666'),
          videos: z.sanitizePathname('/videos/987654321'),
          popout: z.sanitizePathname('/popout/secretStreamer/chat'),
          popoutUpper: z.sanitizePathname('/POPOUT/secretStreamer/chat'),
          clips: z.sanitizePathname('/clips/SecretClipSlug'),
          moderator: z.sanitizePathname('/moderator/secretStreamer'),
          embed: z.sanitizePathname('/embed/secretStreamer/chat'),
          user: z.sanitizePathname('/u/secretUser/settings'),
          team: z.sanitizePathname('/team/secretTeam'),
          ytHandle: z.sanitizePathname('/@alice', 'youtube'),
          ytChannel: z.sanitizePathname('/channel/UC12345', 'youtube'),
          ytShorts: z.sanitizePathname('/shorts/abc123', 'youtube'),
          ytVideos: z.sanitizePathname('/videos/987654321', 'youtube'),
          ytOther: z.sanitizePathname('/feed/subscriptions', 'youtube'),
        };
      })()`);

      assert.equal(res.hasStaticRoots, true);
      assert.equal(res.home, '/');
      assert.equal(res.directory, '/directory');
      assert.equal(res.category, '/directory/category/just-chatting');
      assert.equal(res.following, '/following');
      assert.equal(res.settings, '/settings');
      assert.equal(res.channel, '/<channel>');
      assert.equal(res.channelAbout, '/<channel>/about');
      assert.equal(res.channelClip, '/<channel>/clip/<id>');
      assert.equal(res.channelVideo, '/<channel>/video/<id>');
      assert.equal(res.videos, '/videos/<id>');
      assert.equal(res.popout, '/popout/<channel>/chat');
      assert.equal(res.popoutUpper, '/popout/<channel>/chat');
      assert.equal(res.clips, '/clips/<id>');
      assert.equal(res.moderator, '/moderator/<channel>');
      assert.equal(res.embed, '/embed/<channel>/chat');
      assert.equal(res.user, '/u/<user>/settings');
      assert.equal(res.team, '/team/<name>');
      assert.equal(res.ytHandle, '/@<handle>');
      assert.equal(res.ytChannel, '/channel/<id>');
      assert.equal(res.ytShorts, '/shorts/<id>');
      assert.equal(res.ytVideos, '/videos/<id>');
      assert.equal(res.ytOther, '/feed/subscriptions');
    });
  });

  it('DebugSnapshot reports pageType and structural section telemetry with zero PII leakage', async () => {
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>${TW_CSS}</style></head><body>
      <nav class="top-nav">
        <a data-a-target="home-link" href="/">Twitch</a>
        <div data-a-target="nav-search-box">Search</div>
        <div class="search-tray" id="dbg-tray">Suggestions</div>
        <div class="anon-user"><button data-a-target="login-button">Log In</button></div>
        <div class="prime-offers"><span class="prime-offers__pill">Prime</span></div>
        <div class="onsite-notifications"><span class="tw-number-badge">1</span></div>
        <button data-a-target="user-menu-toggle">SECRET_USER_99</button>
      </nav>
      <div id="side-nav" class="side-nav">
        <div class="side-nav-section" aria-label="Followed Channels">
          <a data-test-selector="followed-channel" href="/SECRET_CHANNEL_99">SECRET_CHANNEL_99</a>
        </div>
        <div class="side-nav-section" aria-label="Live Channels">
          <a data-test-selector="recommended-channel" href="/SECRET_OTHER_CHANNEL">SECRET_OTHER_CHANNEL</a>
        </div>
        <div class="storiesLeftNavSection">Stories</div>
        <div class="side-nav-section" aria-label="Viewers Also Watch">
          <a data-test-selector="similarity-channel" href="/SECRET_OTHER_CHANNEL">SECRET_OTHER_CHANNEL</a>
        </div>
        <div class="side-nav-card">
          <span data-a-target="side-nav-game-title">SECRET_GAME_99</span>
          <span class="side-nav-card__metadata">SECRET_META_99</span>
        </div>
        <div class="side-nav-card"><a class="side-nav-card__link--offline" href="/SECRET_CHANNEL_99">SECRET_CHANNEL_99</a></div>
      </div>
      <main class="twilight-main">
        <div id="live-channel-stream-information">
          <h2 data-a-target="stream-title">SECRET_TITLE_99</h2>
          <span data-a-target="animated-channel-viewers-count">1,234</span>
        </div>
        <div class="right-column">
          <div class="stream-chat-header">Stream Chat</div>
          <div class="chat-line__message">
            <span class="chat-author__display-name">SECRET_CHATTER_99</span>
            <span class="text-fragment">SECRET_CHAT_MSG_99</span>
          </div>
          <div class="chat-input">Send a message</div>
        </div>
      </main>
    </body></html>`;

    const server = http.createServer((req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', Connection: 'close' });
      res.end(html);
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
    await cdp.send('Page.enable', {}, sessionId);
    await cdp.send('Runtime.enable', {}, sessionId);
    const evalPage = async (expression) => {
      const res = await cdp.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, sessionId);
      if (res.exceptionDetails) {
        throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text);
      }
      return res.result.value;
    };

    try {
      await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/SECRET_CHANNEL_99?secretToken=XYZ123` }, sessionId);
      const deadline = Date.now() + 8000;
      while (Date.now() < deadline) {
        try {
          const ready = await evalPage(`location.pathname === '/SECRET_CHANNEL_99' && document.readyState === 'complete'`);
          if (ready) break;
        } catch {
          // execution context destroyed mid-navigation
        }
        await new Promise((r) => setTimeout(r, 25));
      }
      assert.equal(await evalPage(`location.pathname`), '/SECRET_CHANNEL_99');
      const res = await evalPage(`(async () => {
        window.chrome = {
          storage: {
            local: { get: async () => ({ zm_settings_twitch: { tw_stream_hideStreamTitle: true } }) },
            onChanged: { addListener() {} },
          },
          runtime: { onMessage: { addListener() {} }, getManifest: () => ({ version: '2.2' }) },
        };
        ${CORE_CONTENT_JS}
        ${TW_MAIN_JS}
        await window.ZenEngine.init('twitch');
        const snap = await window.ZenEngine.collectDebugSnapshot();

        const typeFor = (p) => {
          window.history.replaceState({}, '', p);
          return window.ZenEngine.debugCollector().pageType;
        };
        const pageTypes = {
          home: typeFor('/'),
          directory: typeFor('/directory'),
          category: typeFor('/directory/category/just-chatting'),
          videos: typeFor('/videos/987654321'),
          clips: typeFor('/SECRET_CHANNEL_99/clip/SecretClip123'),
          settings: typeFor('/settings'),
          channel: typeFor('/SECRET_CHANNEL_99'),
        };
        return { snap, pageTypes };
      })()`);

      assert.equal(res.snap.schema, 'zenmode-debug/v1');
      assert.equal(res.snap.site, 'twitch');
      assert.equal(res.snap.pathname, '/<channel>');
      assert.ok(res.snap.dom && typeof res.snap.dom === 'object', 'dom snapshot must be populated');
      assert.equal(res.snap.dom.pageType, 'channel');
      for (const sec of ['header', 'sidebar', 'home', 'browse', 'stream', 'chat']) {
        assert.ok(res.snap.dom[sec] && typeof res.snap.dom[sec] === 'object', `missing section ${sec}`);
      }
      assert.equal(res.snap.dom.stream.titleDisplay, 'none');
      assert.equal(res.snap.dom.chat.chatColumnDisplay, 'block');
      assert.equal(res.snap.dom.chat.messageCount, 1);
      assert.deepEqual(res.pageTypes, {
        home: 'home',
        directory: 'directory',
        category: 'directory',
        videos: 'videos',
        clips: 'clips',
        settings: 'other',
        channel: 'channel',
      });

      const serialized = JSON.stringify(res.snap);
      for (const secret of [
        'SECRET_USER_99',
        'SECRET_CHANNEL_99',
        'SECRET_OTHER_CHANNEL',
        'SECRET_TITLE_99',
        'SECRET_CHATTER_99',
        'SECRET_CHAT_MSG_99',
        'secretToken',
        'XYZ123',
        'SECRET_GAME_99',
        'SECRET_META_99',
      ]) {
        assert.equal(serialized.includes(secret), false, `DebugSnapshot leaked ${secret}`);
      }

      // New header/sidebar telemetry fields report display strings and counts only.
      assert.equal(res.snap.dom.header.searchSuggestionsDisplay, 'block');
      assert.equal(res.snap.dom.header.loginButtonsDisplay, 'block');
      assert.equal(res.snap.dom.header.primeBadgeDisplay, 'inline');
      assert.equal(res.snap.dom.header.notificationsBadgeDisplay, 'inline');
      assert.equal(res.snap.dom.sidebar.sidebarContainerDisplay, 'block');
      assert.equal(res.snap.dom.sidebar.similarSectionDisplay, 'block');
      assert.equal(res.snap.dom.sidebar.storiesDisplay, 'block');
      assert.equal(res.snap.dom.sidebar.gameNameCount, 2);
      assert.equal(res.snap.dom.sidebar.offlineCount, 1);
    } finally {
      await cdp.send('Target.closeTarget', { targetId });
      await new Promise((resolve) => {
        server.closeAllConnections?.(); // Chrome keep-alive sockets would otherwise block close()
        server.close(resolve);
      });
    }
  });

  it('Home (5 new options + strict scoping): hides shelves, signup banner, clips/stories, card tags, and viewer counts without bleeding into /directory or /<channel>', async () => {
    const homeFixture = `
      <main class="twilight-main">
        <div data-a-target="front-page-carousel" class="front-page-carousel">
          <span class="tw-channel-status-text-indicator" id="car-live">LIVE</span>
          <span class="tw-tag" id="car-tag">English</span>
        </div>
        <section id="front-page-main-content" data-a-target="front-page-main-content">
          <div class="find-me" id="live-shelf">
            <article class="tw-tower-card">
              <div class="tw-media-card-stat" id="home-stat">1.2K viewers</div>
              <span class="tw-channel-status-text-indicator" id="home-live">LIVE</span>
              <span class="tw-tag" id="home-tag">FPS</span>
            </article>
            <div class="game-card"><div class="tw-card-body"><p id="home-cat-viewers">50K viewers</p></div></div>
          </div>
          <div class="find-me" id="clips-shelf">
            <a href="/someChannel/clip/CoolClip">Top Clip</a>
          </div>
          <div data-a-target="front-page-stories-shelf" id="stories-shelf">Stories</div>
        </section>
      </main>
      <div id="twilight-sticky-footer-root">
        <div class="upsell-bottom-banner__coolcat">Sign up for Twitch!</div>
      </div>
      <div class="anon-front-page-banner" data-a-target="anon-front-page-banner">Anon Banner</div>
    `;

    await withFixturePage(homeFixture, async ({ evalPage }) => {
      const check = async (opt, hiddenSels, visibleSels) => {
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
      };

      await check('tw_home_hideShelves', ['#front-page-main-content'], ['[data-a-target="front-page-carousel"]', '#twilight-sticky-footer-root']);
      await check('tw_home_hideSignupBanner', ['#twilight-sticky-footer-root', '.anon-front-page-banner'], ['[data-a-target="front-page-carousel"]', '#front-page-main-content']);
      await check('tw_home_hideClipsAndStories', ['#clips-shelf', '#stories-shelf'], ['#live-shelf', '[data-a-target="front-page-carousel"]']);
      await check('tw_home_hideCardTags', ['#home-tag', '#car-tag'], ['#home-stat', '#live-shelf']);
      await check('tw_home_hideCardViewerCounts', ['#home-stat', '#home-live', '#car-live', '#home-cat-viewers'], ['#home-tag', '#live-shelf']);
    });

    // Strict scoping check on /directory and /<channel>: sticky signup footer & tags stay visible
    const nonHomeFixtures = [
      ['/directory', `
        <main class="twilight-main">
          <div id="browse-root-main-content">
            <ul data-a-target="browse-type-tab-list"><li>Categories</li></ul>
            <div class="game-card"><div class="tw-card-body"><p id="cat-viewers">10K viewers</p><span class="tw-tag" id="dir-tag">Action</span></div></div>
            <div class="tw-media-card-stat" id="dir-stat">500 viewers</div>
          </div>
        </main>
        <div id="twilight-sticky-footer-root"><div class="upsell-bottom-banner__coolcat">Sign up</div></div>
      `, ['#browse-root-main-content', '#dir-tag', '#dir-stat', '#cat-viewers', '#twilight-sticky-footer-root']],
      ['/<channel>', `
        <main class="twilight-main">
          <div id="live-channel-stream-information">
            <span class="tw-tag" id="stream-tag">Chill</span>
            <span class="tw-channel-status-text-indicator" id="stream-live">LIVE</span>
          </div>
        </main>
        <div id="twilight-sticky-footer-root"><div class="upsell-bottom-banner__coolcat">Sign up</div></div>
      `, ['#live-channel-stream-information', '#stream-tag', '#stream-live', '#twilight-sticky-footer-root']],
    ];

    for (const [route, html, mustStayVisible] of nonHomeFixtures) {
      await withFixturePage(html, async ({ evalPage }) => {
        const res = await evalPage(`(() => {
          for (const opt of [
            'tw_home_hideAllStream', 'tw_home_hideCarousel', 'tw_home_hideShelves',
            'tw_home_hideSignupBanner', 'tw_home_hideClipsAndStories',
            'tw_home_hideCardTags', 'tw_home_hideCardViewerCounts',
          ]) {
            document.documentElement.setAttribute('data-zm-' + opt, 'true');
          }
          return ${JSON.stringify(mustStayVisible)}.map((s) => vis(s));
        })()`);
        assert.deepEqual(res, mustStayVisible.map(() => true), `Home options bled onto ${route}: ${mustStayVisible}`);
      });
    }
  });

  it('Browse (5 options + strict scoping): hides banner ad, tabs, tag filter, promoted streams, and category tags without bleeding into Home or /<channel>', async () => {
    const browseFixture = `
      <main class="twilight-main">
        <div data-a-target="browse-banner-ad-slot" id="ad-slot">Banner Ad</div>
        <ul data-a-target="browse-type-tab-list" id="browse-tabs"><li>Categories</li><li>Live Channels</li></ul>
        <div id="browse-root-filter-sort-options">
          <button data-a-target="tags-filter-dropdown" id="tag-drop">Tags</button>
          <button data-a-target="browse-sort-menu" id="sort-menu">Sort</button>
        </div>
        <div id="browse-root-main-content">
          <div data-target="directory-page__card-container" id="promoted-card">
            <span data-a-target="promoted-badge" class="promoted-badge">Sponsored</span>
          </div>
          <div data-target="directory-page__card-container" id="organic-card">
            <a data-a-target="tw-box-art-card-link" href="/directory/category/rpg">RPG</a>
            <span class="tw-tag" id="box-tag">Strategy</span>
          </div>
          <div class="game-card" id="game-card">
            <span class="tw-tag" id="game-tag">Indie</span>
          </div>
        </div>
      </main>
    `;

    await withFixturePage(browseFixture, async ({ evalPage }) => {
      const check = async (opt, hiddenSels, visibleSels) => {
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
      };

      await check('tw_browse_hideBannerAd', ['#ad-slot'], ['#browse-tabs', '#organic-card']);
      await check('tw_browse_hideTabs', ['#browse-tabs'], ['#ad-slot', '#browse-root-filter-sort-options']);
      await check('tw_browse_hideTagFilter', ['#browse-root-filter-sort-options', '#tag-drop', '#sort-menu'], ['#browse-tabs', '#organic-card']);
      await check('tw_browse_hidePromotedStreams', ['#promoted-card'], ['#organic-card', '#game-card']);
      await check('tw_browse_hideCategoryTags', ['#box-tag', '#game-tag'], ['#organic-card', '#game-card']);
    });

    // Strict scoping check on Home & /<channel>
    for (const [route, html, mustStayVisible] of [
      ['/', `<main class="twilight-main"><section id="front-page-main-content"><span class="tw-tag" id="home-tag">FPS</span><div class="game-card"><span class="tw-tag" id="home-cat-tag">RPG</span></div></section></main>`, ['#home-tag', '#home-cat-tag']],
      ['/<channel>', `<main class="twilight-main"><div id="live-channel-stream-information"><span class="tw-tag" id="ch-tag">Chill</span></div></main>`, ['#ch-tag']],
    ]) {
      await withFixturePage(html, async ({ evalPage }) => {
        const res = await evalPage(`(() => {
          for (const opt of [
            'tw_browse_hideBannerAd', 'tw_browse_hideTabs', 'tw_browse_hideTagFilter',
            'tw_browse_hidePromotedStreams', 'tw_browse_hideCategoryTags',
          ]) {
            document.documentElement.setAttribute('data-zm-' + opt, 'true');
          }
          return ${JSON.stringify(mustStayVisible)}.map((s) => vis(s));
        })()`);
        assert.deepEqual(res, mustStayVisible.map(() => true), `Browse options bled onto ${route}`);
      });
    }
  });

  it('Stream (11 new options): hides player overlays/controls, metadata/info, offline banner, and channel tabs without bleeding into siblings', async () => {
    const streamNewFixture = `
      <main class="twilight-main channel-root">
        <div class="video-player" id="player">
          <div class="extensions-video-overlay-size-container" id="ext-overlay">Ext</div>
          <div class="extensions-dock__layout" id="ext-dock">Dock</div>
          <div class="extension-taskbar" id="ext-taskbar">Taskbar</div>
          <button data-a-target="player-clip-button" id="clip-btn">Clip</button>
          <button aria-label="Theatre Mode (alt+t)" id="theatre-btn">Theatre</button>
          <button data-a-target="player-theatre-mode-button" id="theatre-btn-2">Theatre2</button>
          <span class="tw-channel-status-text-indicator" id="live-badge">LIVE</span>
        </div>
        <div id="live-channel-stream-information" class="channel-info-content">
          <h2 data-a-target="stream-title" id="title">Stream Title</h2>
          <div id="viewer-wrap"><span data-a-target="animated-channel-viewers-count" id="viewers">1,234</span></div>
          <span class="live-time" id="uptime">2:15:30</span>
          <a data-a-target="stream-game-link" id="game-link" href="/directory/category/rpg">RPG</a>
          <span class="tw-tag" id="stream-tag">English</span>
          <div data-a-target="creator-goal-bar" id="goal-bar" class="goal-bar">Sub Goal</div>
          <div class="drops-campaign-callout" id="drops-callout">Drops Enabled</div>
          <div class="community-highlight-stack__card" id="goal-card">
            <span data-test-selector="community-goal-text">Goal Card</span>
          </div>
        </div>
        <div class="channel-root__player--offline" id="offline-player">Offline</div>
        <div class="home-offline-hero" id="offline-hero">Trailer</div>
        <div class="home-header-sticky">
          <ul role="tablist" id="channel-tabs">
            <li data-a-target="channel-home-tab">Home</li>
            <li data-a-target="channel-about-tab">About</li>
          </ul>
        </div>
      </main>
    `;

    const cases = [
      ['tw_stream_hideExtensionsOverlay', ['#ext-overlay', '#ext-dock', '#ext-taskbar'], ['#player', '#clip-btn']],
      ['tw_stream_hideClipButton', ['#clip-btn'], ['#theatre-btn', '#live-badge']],
      ['tw_stream_hideTheatreButton', ['#theatre-btn', '#theatre-btn-2'], ['#clip-btn', '#live-badge']],
      ['tw_stream_hideLiveBadge', ['#live-badge'], ['#clip-btn', '#title']],
      ['tw_stream_hideStreamTitle', ['#title'], ['#viewers', '#uptime', '#game-link']],
      ['tw_stream_hideViewerCount', ['#viewer-wrap', '#viewers'], ['#title', '#uptime']],
      ['tw_stream_hideUptime', ['#uptime'], ['#title', '#viewers']],
      ['tw_stream_hideCategoryAndTags', ['#game-link', '#stream-tag'], ['#title', '#uptime']],
      ['tw_stream_hideGoalsAndDrops', ['#goal-bar', '#drops-callout', '#goal-card'], ['#title', '#game-link']],
      ['tw_stream_hideOfflineBanner', ['#offline-player', '#offline-hero'], ['#player', '#channel-tabs']],
      ['tw_stream_hideChannelTabs', ['#channel-tabs'], ['#title', '#player']],
    ];

    await withFixturePage(streamNewFixture, async ({ evalPage }) => {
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
    });
  });

  it('Chat (all 10 options) hides exact elements without touching siblings or native collapse controls', async () => {
    const chatFixture = `
      <div class="channel-root channel-root--watch-chat" id="root">
        <div class="right-column channel-root__right-column" id="chat-col">
          <div class="stream-chat-header" id="chat-header">
            <span data-a-target="chat-room-header-label">Stream Chat</span>
            <button data-test-selector="chat-viewer-list">Users</button>
          </div>
          <div class="channel-leaderboard" id="leaderboard">LB</div>
          <div class="hype-train-banner" id="hype-train">Hype Train</div>
          <div class="community-highlight-stack__card" id="highlight-card">Highlight</div>
          <div class="pinned-chat-message-card" id="pinned-msg">Pinned</div>
          <div data-test-selector="poll-banner-active" id="poll-banner">Poll</div>
          <div data-test-selector="prediction-banner-active" id="pred-banner">Prediction</div>
          <div data-a-target="chat-welcome-message" id="welcome">Welcome</div>
          <div class="chat-rules" id="rules">Rules</div>
          <div class="chat-line__message" id="msg">
            <span class="chat-line__timestamp" id="ts">12:00</span>
            <img class="chat-badge" id="badge" alt="">
            <button class="chat-line__message--emote-button" id="emote"><span data-a-target="emote-name">Kappa</span></button>
            <span class="text-fragment" id="msg-text">Hello</span>
          </div>
          <div class="chat-line__status" id="pts-status">
            <div class="community-points-summary" id="pts-summary">100 pts</div>
          </div>
          <div class="chat-input" id="chat-input">
            <button data-a-target="bits-button" id="chat-bits">Bits</button>
            <span class="reward-icon__cost" id="reward-cost">50</span>
            <div data-test-selector="chat-input-buttons-container" id="input-btns">Send</div>
          </div>
        </div>
        <button class="right-column__toggle-visibility" id="chat-toggle">Collapse</button>
        <div class="whispers-threads-box__container" id="whispers-drawer">Whispers</div>
      </div>
    `;

    const cases = [
      ['tw_chat_hideChatHeader', ['#chat-header'], ['#chat-col', '#msg-text', '#chat-toggle']],
      ['tw_chat_hideWhispersDrawer', ['#whispers-drawer'], ['#chat-col', '#msg-text', '#chat-toggle']],
      ['tw_chat_hideLeaderboard', ['#leaderboard', '#hype-train'], ['#pinned-msg', '#msg-text']],
      ['tw_chat_hidePinnedAndHighlights', ['#highlight-card', '#pinned-msg', '#poll-banner', '#pred-banner'], ['#leaderboard', '#msg-text']],
      ['tw_chat_hideChannelPoints', ['#pts-summary', '#pts-status', '#chat-bits', '#reward-cost'], ['#msg-text', '#chat-header']],
      ['tw_chat_hideChatBadges', ['#badge'], ['#msg-text', '#emote', '#ts']],
      ['tw_chat_hideEmotes', ['#emote'], ['#msg-text', '#badge', '#ts']],
      ['tw_chat_hideTimestamps', ['#ts'], ['#msg-text', '#badge', '#emote']],
      ['tw_chat_hideWelcomeMessage', ['#welcome', '#rules'], ['#msg-text', '#chat-input']],
      ['tw_chat_hideChatInput', ['#chat-input', '#input-btns'], ['#chat-header', '#msg-text']],
    ];

    await withFixturePage(chatFixture, async ({ evalPage }) => {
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
    });
  });

  it('Global (hideAllPromos, hideAllViewerCounts) hides targets across all surfaces without harming core UI', async () => {
    const globalFixture = `
      <nav class="top-nav"><div class="top-nav__menu"><div>
        <div id="g-prime" class="top-nav__prime"><div class="prime-offers"><button data-a-target="prime-offers-icon">Prime</button></div></div>
        <div id="g-turbo"><a href="/turbo">Turbo</a></div>
        <div id="g-bits-nav"><button data-a-target="top-nav-get-bits-button">Bits</button></div>
        <div id="g-account"><button data-a-target="user-menu-toggle">Account</button></div>
      </div></div></nav>
      <div id="side-nav">
        <div class="side-nav-card__live-status" id="g-side-count">10K</div>
        <span data-a-target="side-nav-live-status" id="g-side-count-2">5K</span>
      </div>
      <main class="twilight-main">
        <div class="tw-media-card-stat" id="g-card-stat">2K viewers</div>
        <div class="game-card"><div class="tw-card-body"><p id="g-cat-stat">100K viewers</p></div></div>
        <div data-a-target="browse-banner-ad-slot" id="g-browse-ad">Ad</div>
        <div id="live-channel-stream-information">
          <h2 data-a-target="stream-title" id="g-title">Title</h2>
          <span class="live-time" id="g-uptime">1:00:00</span>
          <div id="g-stream-viewer-wrap"><span data-a-target="animated-channel-viewers-count" id="g-stream-viewers">500</span></div>
          <button data-a-target="follow-button" id="g-follow">Follow</button>
          <button data-a-target="subscribe-button" id="g-sub">Subscribe</button>
          <div id="g-gift-wrap"><div><div><button data-a-target="gift-button" id="g-gift">Gift</button></div></div></div>
          <button data-a-target="top-nav-get-bits-button" id="g-bits-stream">Cheer</button>
        </div>
        <div class="right-column"><div class="chat-input"><button data-a-target="bits-button" id="g-bits-chat">Bits</button></div></div>
      </main>
      <div id="twilight-sticky-footer-root"><div class="upsell-bottom-banner__coolcat">Sign up</div></div>
      <div class="anon-front-page-banner" id="g-anon">Anon</div>
    `;

    await withFixturePage(globalFixture, async ({ evalPage }) => {
      const promos = await evalPage(`(() => {
        document.documentElement.setAttribute('data-zm-tw_global_hideAllPromos', 'true');
        const out = {
          hidden: ['#g-prime', '#g-turbo', '#g-bits-nav', '#g-bits-stream', '#g-bits-chat', '#g-gift', '#g-browse-ad', '#twilight-sticky-footer-root', '#g-anon'].map((s) => vis(s)),
          visible: ['#g-account', '#g-title', '#g-follow', '#g-sub'].map((s) => vis(s)),
        };
        document.documentElement.removeAttribute('data-zm-tw_global_hideAllPromos');
        return out;
      })()`);
      assert.deepEqual(promos.hidden, Array(9).fill(false), 'tw_global_hideAllPromos must hide all promos across surfaces');
      assert.deepEqual(promos.visible, Array(4).fill(true), 'tw_global_hideAllPromos must preserve account, title, follow, subscribe');

      const counts = await evalPage(`(() => {
        document.documentElement.setAttribute('data-zm-tw_global_hideAllViewerCounts', 'true');
        const out = {
          hidden: ['#g-side-count', '#g-side-count-2', '#g-card-stat', '#g-cat-stat', '#g-stream-viewer-wrap', '#g-stream-viewers'].map((s) => vis(s)),
          visible: ['#g-title', '#g-uptime', '#g-follow'].map((s) => vis(s)),
        };
        document.documentElement.removeAttribute('data-zm-tw_global_hideAllViewerCounts');
        return out;
      })()`);
      assert.deepEqual(counts.hidden, Array(6).fill(false), 'tw_global_hideAllViewerCounts must hide viewer counts across surfaces');
      assert.deepEqual(counts.visible, Array(3).fill(true), 'tw_global_hideAllViewerCounts must preserve title, uptime, follow');
    });
  });

  it('Header (4 new options): search suggestions, prime badge, notification badge, and login buttons hide without touching sibling controls', async () => {
    const header = `
      <nav class="top-nav" data-a-target="top-nav-container">
        <div class="top-nav__menu">
          <div id="nav-left"><a data-a-target="home-link" href="/">Twitch</a></div>
          <div id="nav-center">
            <div class="top-nav__search-container">
              <div class="search-box" data-a-target="nav-search-box">
                <form>
                  <div>
                    <div class="search-suggestions-wrap" id="suggestions-wrap">
                      <div class="search-tray" data-a-target="nav-search-tray" id="search-tray">Suggestions</div>
                    </div>
                    <input data-a-target="tray-search-input" id="search-input" aria-label="Search">
                  </div>
                </form>
                <div id="search-tray__container">Legacy Tray</div>
              </div>
            </div>
          </div>
          <div id="nav-right">
            <div id="prime-slot" class="top-nav__prime">
              <div class="prime-offers">
                <div data-test-selector="test_selector_prime_tracking_button_wrapper">
                  <button data-a-target="prime-offers-icon" id="prime-icon">Prime</button>
                  <span class="prime-offers__pill" id="prime-pill">Prime</span>
                  <span class="tw-number-badge" id="prime-badge">2</span>
                </div>
              </div>
            </div>
            <div id="notif-slot">
              <div class="onsite-notifications">
                <div data-a-target="tw-animation-target" id="notif-shared-anim">
                  <button data-a-target="notifications-button" id="notif-btn">Bell</button>
                  <span class="tw-number-badge" id="notif-badge">3</span>
                </div>
                <span class="onsite-notifications__badge" id="notif-badge2">!</span>
              </div>
            </div>
            <div id="account-slot">
              <div data-a-target="dropdown-up">
                <button data-a-target="user-menu-toggle" data-test-selector="user-menu__toggle" id="account-btn">Account</button>
              </div>
            </div>
          </div>
        </div>
      </nav>
    `;

    const cases = [
      ['tw_header_hideSearchSuggestions',
        ['#suggestions-wrap', '#search-tray', '#search-tray__container'],
        ['#search-input', '[data-a-target="nav-search-box"]', '#prime-icon']],
      ['tw_header_hidePrimeBadge',
        ['#prime-pill', '#prime-badge'],
        ['#prime-icon', '#notif-btn', '#account-btn']],
      ['tw_header_hideNotificationsBadge',
        ['#notif-badge', '#notif-badge2'],
        ['#notif-btn', '#prime-icon', '#account-btn']],
    ];

    await withFixturePage(header, async ({ evalPage }) => {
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
    });

    // Logged-out anon wrapper: login/signup buttons hide while the account menu toggle stays.
    await withFixturePage(`
      <nav class="top-nav">
        <div class="top-nav__menu">
          <div id="nav-right">
            <div class="anon-user" data-a-target="user-card" id="anon-wrap">
              <button data-a-target="login-button" id="login-btn">Log In</button>
              <button data-a-target="signup-button" id="signup-btn">Sign Up</button>
            </div>
            <div data-a-target="dropdown-up">
              <button data-a-target="user-menu-toggle" data-test-selector="user-menu__toggle" id="menu-btn">Menu</button>
            </div>
          </div>
        </div>
      </nav>
    `, async ({ evalPage }) => {
      const res = await evalPage(`(() => {
        document.documentElement.setAttribute('data-zm-tw_header_hideLoginButtons', 'true');
        const out = {
          hidden: ['#anon-wrap', '#login-btn', '#signup-btn'].map((s) => vis(s)),
          visible: ['#menu-btn', '[data-a-target="user-menu-toggle"]'].map((s) => vis(s)),
        };
        document.documentElement.removeAttribute('data-zm-tw_header_hideLoginButtons');
        return out;
      })()`);
      assert.deepEqual(res.hidden, Array(3).fill(false), 'tw_header_hideLoginButtons must hide anon wrapper + login/signup');
      assert.deepEqual(res.visible, Array(2).fill(true), 'tw_header_hideLoginButtons must keep the account menu toggle visible');
    });
  });

  it('Sidebar (6 new options): entire sidebar, stories, offline channels, similar channels, viewer counts, and game name hide without bleeding', async () => {
    const sidebar = `
      <div class="side-nav" data-test-selector="side-nav" id="side-nav-outer">
        <div id="side-nav">
          <div class="storiesLeftNavSection" id="stories-sec">Stories</div>
          <div class="side-nav-section" id="sec-followed" aria-label="Followed Channels">
            <a data-test-selector="followed-channel" href="/streamerA">StreamerA</a>
          </div>
          <div class="side-nav-section" id="sec-live" aria-label="Live Channels">
            <a data-test-selector="recommended-channel" href="/streamerB">StreamerB</a>
          </div>
          <div class="side-nav-section" id="sec-similar" aria-label="Viewers Also Watch">
            <a data-test-selector="similarity-channel" href="/streamerC">StreamerC</a>
          </div>
          <div class="side-nav-section" id="sec-similar-local" aria-label="Les spectateurs de StreamerB regardent aussi">
            <a data-test-selector="similarity-channel" href="/streamerD">StreamerD</a>
          </div>
          <div class="side-nav-card" id="card1">
            <a data-a-target="side-nav-title" id="card-title">StreamerB</a>
            <span class="side-nav-card__live-status" id="card-viewers">1.2K viewers</span>
            <span data-a-target="side-nav-live-status" id="card-live">LIVE</span>
            <span data-a-target="side-nav-game-title" id="card-game">Music</span>
            <div data-a-target="side-nav-card-metadata">
              <span class="side-nav-card__metadata" id="card-meta">Just Chatting</span>
            </div>
          </div>
          <div class="tw-transition" id="offline-wrap">
            <div class="side-nav-card">
              <a class="side-nav-card__link side-nav-card__link--offline" href="/streamerE">StreamerE</a>
            </div>
          </div>
          <div class="tw-transition" id="online-wrap">
            <div class="side-nav-card">
              <a class="side-nav-card__link" href="/streamerF">StreamerF</a>
            </div>
          </div>
          <div class="tw-transition" id="mixed-wrap">
            <div class="side-nav-card" id="mixed-offline-card">
              <a class="side-nav-card__link side-nav-card__link--offline" href="/streamerG">StreamerG</a>
            </div>
            <div class="side-nav-card" id="mixed-online-card">
              <a class="side-nav-card__link" href="/streamerH">StreamerH</a>
            </div>
          </div>
        </div>
      </div>
      <main class="twilight-main"><section id="front-page-main-content">Feed</section></main>
    `;

    await withFixturePage(sidebar, async ({ evalPage }) => {
      const check = async (opt, hiddenSels, visibleSels) => {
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
      };

      await check('tw_sidebar_hideSidebar',
        ['#side-nav-outer', '[data-test-selector="side-nav"]', '#side-nav'],
        ['main.twilight-main', '#front-page-main-content']);
      await check('tw_sidebar_hideStories',
        ['#stories-sec'],
        ['#sec-followed', '#sec-live', '#sec-similar', '#sec-similar-local']);
      await check('tw_sidebar_hideOfflineChannels',
        ['#offline-wrap', '#offline-wrap .side-nav-card', '#mixed-offline-card'],
        ['#online-wrap', '#mixed-wrap', '#mixed-online-card', '#sec-followed']);
      await check('tw_sidebar_hideSimilarChannels',
        ['#sec-similar', '#sec-similar-local'],
        ['#sec-followed', '#sec-live', '#stories-sec']);
      await check('tw_sidebar_hideViewerCounts',
        ['#card-viewers', '#card-live', '[data-a-target="side-nav-live-status"]'],
        ['#card-title', '#card-game', '#card-meta']);
      await check('tw_sidebar_hideGameName',
        ['#card-game', '#card-meta', '[data-a-target="side-nav-game-title"]'],
        ['#card-title', '#card-viewers', '#card-live']);
    });
  });

  it('Element Inspector highlights Twitch options via HIGHLIGHT_OPTION and maps clicked elements via START_ELEMENT_PICKER', async () => {
    const selectorsByKey = parseSelectorsByOption(TW_CSS);
    const fixture = `
      <main class="twilight-main">
        <div data-a-target="front-page-carousel" style="width:300px;height:120px;background:#ccc;">Carousel</div>
        <section id="front-page-main-content" data-a-target="front-page-main-content" style="width:300px;height:120px;">Feed</section>
      </main>
      <div id="twilight-sticky-footer-root" style="width:300px;height:60px;">
        <div class="upsell-bottom-banner__coolcat" style="width:300px;height:60px;">Sign up</div>
      </div>
      <div id="live-channel-stream-information" style="width:300px;height:80px;">
        <button data-a-target="gift-button" id="pick-target" style="width:120px;height:40px;">Gift a Sub</button>
      </div>
    `;

    await withFixturePage(fixture, async ({ evalPage }) => {
      const res = await evalPage(`(async () => {
        window.chrome = {
          storage: {
            local: { get: async () => ({ zm_settings_twitch: {} }), set: async () => {} },
            onChanged: { addListener() {}, removeListener() {} },
          },
          runtime: { onMessage: { addListener() {} }, onConnect: { addListener() {} } },
        };
        ${CORE_INSPECTOR_JS}
        const map = ${JSON.stringify(selectorsByKey)};

        // 1. HIGHLIGHT_OPTION on tw_home_hideCarousel
        const hlCarousel = await window.ZenInspector.highlightOption({
          fullId: 'tw_home_hideCarousel',
          category: 'Home',
          label: 'Hide Carousel',
          selectors: map.tw_home_hideCarousel,
        });
        const hostAfterHl = Boolean(document.getElementById('zenmode-inspector-root'));
        const boxCountCarousel = document.getElementById('zenmode-inspector-root')?.shadowRoot.querySelectorAll('.zm-highlight-box').length || 0;

        // 2. HIGHLIGHT_OPTION on tw_home_hideSignupBanner (uses leading :has() on html)
        const hlSignup = await window.ZenInspector.highlightOption({
          fullId: 'tw_home_hideSignupBanner',
          category: 'Home',
          label: 'Hide Logged-Out Signup Banner',
          selectors: map.tw_home_hideSignupBanner,
        });
        window.ZenInspector.clearHighlight();

        // 3. START_ELEMENT_PICKER and click #pick-target -> resolves tw_stream_hideGiftButton
        const startRes = await window.ZenInspector.startPicker({
          siteKey: 'twitch',
          options: [
            { fullId: 'tw_stream_hideGiftButton', category: 'Stream', label: 'Hide Gift Button' },
            { fullId: 'tw_global_hideAllPromos', category: 'Global', label: 'Hide All Promos' },
          ],
          selectorsByKey: map,
        });
        const target = document.getElementById('pick-target');
        const rect = target.getBoundingClientRect();
        target.dispatchEvent(new MouseEvent('click', {
          bubbles: true, cancelable: true, clientX: rect.left + 10, clientY: rect.top + 10,
        }));
        const shadow = document.getElementById('zenmode-inspector-root')?.shadowRoot;
        const popoverRows = Array.from(shadow?.querySelectorAll('.zm-popover-row .zm-row-label') || []).map((el) => el.textContent);
        window.ZenInspector.stopPicker();
        const hostAfterStop = Boolean(document.getElementById('zenmode-inspector-root'));

        return { hlCarousel, hostAfterHl, boxCountCarousel, hlSignup, startRes, popoverRows, hostAfterStop };
      })()`);

      assert.equal(res.hlCarousel.ok, true);
      assert.equal(res.hlCarousel.status, 'visible');
      assert.equal(res.hostAfterHl, true);
      assert.equal(res.boxCountCarousel, 1);
      assert.equal(res.hlSignup.ok, true);
      assert.equal(res.hlSignup.status, 'visible', 'tw_home_hideSignupBanner selector must highlight visible banner');
      assert.equal(res.startRes.ok, true);
      assert.ok(res.popoverRows.includes('Hide Gift Button'), `expected Hide Gift Button in popover, got ${res.popoverRows}`);
      assert.ok(res.popoverRows.includes('Hide All Promos'), `expected Hide All Promos in popover, got ${res.popoverRows}`);
      assert.equal(res.hostAfterStop, false, 'stopping picker must unmount Shadow DOM host');
    });
  });

  it('Live logged-in & localized DOM regressions: Turbo button, localized Clip/Theatre/Bell, CSS-module leaderboard, sticky highlights & promos', async () => {
    const liveFixture = `
      <nav class="top-nav">
        <div class="top-nav__menu">
          <div><a data-a-target="home-link" href="/">Home</a></div>
          <div><div data-a-target="nav-search-box"><input></div></div>
          <div id="right-nav">
            <div id="nav-prime" class="top-nav__prime"><button data-a-target="prime-offers-icon">Prime</button></div>
            <div id="nav-notif" class="onsite-notifications"><button aria-label="開啟通知">Notif</button></div>
            <div id="nav-whispers"><button data-a-target="whisper-box-button">Whispers</button></div>
            <div id="nav-bits"><button data-a-target="top-nav-get-bits-button">Bits</button></div>
            <div id="nav-turbo-btn-wrap">
              <div><div><div>
                <button id="nav-turbo-btn">
                  <div><div data-a-target="tw-core-button-label-text">Turbo 享 40% 折扣 · 6 天 後結束</div></div>
                </button>
              </div></div></div>
            </div>
            <div id="nav-login-wrap"><button id="nav-login" data-a-target="login-button"><div data-a-target="tw-core-button-label-text">Log In</div></button></div>
            <div id="nav-signup-wrap"><button id="nav-signup" data-a-target="signup-button"><div data-a-target="tw-core-button-label-text">Sign Up</div></button></div>
            <div id="nav-account"><button id="nav-user" data-a-target="user-menu-toggle">Account</button></div>
          </div>
        </div>
      </nav>
      <div class="video-player">
        <div class="player-controls__right-control-group">
          <button id="ctrl-play" data-a-target="player-play-pause-button" aria-label="暫停 (空白鍵/k)">Pause</button>
          <div><div><button id="ctrl-clip" aria-label="剪輯 (alt+x)">剪輯</button></div></div>
          <button id="ctrl-settings" data-a-target="player-settings-button" aria-label="設定">Settings</button>
          <div><button id="ctrl-theatre" aria-label="劇院模式 (alt+t)">Theatre</button></div>
          <button id="ctrl-fs" data-a-target="player-fullscreen-button" aria-label="全螢幕 (f)">FS</button>
        </div>
      </div>
      <div class="channel-info-content">
        <div id="live-channel-stream-information">
          <h2 data-a-target="stream-title" id="live-title">Stream Title</h2>
          <div id="action-bar-group">
            <div id="unfollow-wrap">
              <div><button id="btn-unfollow" data-a-target="unfollow-button" aria-label="取消追蹤">Unfollow</button></div>
            </div>
            <div id="bell-wrap">
              <div><button id="btn-bell" aria-expanded="false" aria-label="修改頻道通知喜好設定">Bell</button></div>
            </div>
            <div id="sub-wrap">
              <button id="btn-gift" data-a-target="gift-button">Gift</button>
              <button id="btn-sub" data-a-target="subscribe-button">Sub</button>
              <button id="btn-share" data-a-target="share-button">Share</button>
            </div>
          </div>
        </div>
        <div id="turbo-inline-banner" role="banner" aria-label="Turbo 折扣促銷">
          <img src="https://static-cdn.jtvnw.net/twilight-static-assets/Turbo_Target_Promo_Gradient.avif" alt="">
          <button>Turbo 可現省 40%</button>
        </div>
        <div id="live-channel-about-panel" class="about-section">
          <div id="about-bio-keep">About streamer bio</div>
          <div id="about-goals-section" class="about-section__actions about-section__actions--wide">
            <div>
              <h3>粒鷗滴 的目標</h3>
              <div role="region">
                <div role="progressbar" aria-valuenow="50" aria-valuemin="0" aria-valuemax="100"></div>
                <div aria-label="訂閱目標">還差 4,526 份訂閱！</div>
              </div>
            </div>
          </div>
        </div>
      </div>
      <div class="right-column">
        <div id="lb-marquee" class="marqueeAnimation--RVNWa">
          <div><div class="marqueeAnimation__original--RVNWa">
            <div><div id="lb-entry" class="bitsLeaderboardExpandedTopThreeEntry--cmhnc" data-testid="leaderboard-top-three-entry">1st 50</div></div>
          </div></div>
        </div>
        <div id="sticky-hl-drops" class="sticky-community-highlight">
          <div class="dropsHighlight--aEhSV">Drops Campaign</div>
        </div>
        <div id="sticky-hl-generic" class="sticky-community-highlight">
          <div>Treasure Train Incoming</div>
        </div>
        <div id="chat-msg" class="chat-line__message">Hello chat</div>
        <div class="chat-input" id="chat-input-box">
          <div id="chat-callout" data-test-selector="chat-private-callout-queue__callout-container">Animated Emotes can be disabled in Settings</div>
          <textarea id="chat-textarea"></textarea>
        </div>
      </div>
      <footer id="twilight-sticky-footer-root">
        <div id="recap-banner" class="banner--dFhRQ">
          <a href="https://www.twitch.tv/annual-recap?tt_medium=annual_recap_banner">Twitch 年度回顧</a>
        </div>
      </footer>
    `;

    await withFixturePage(liveFixture, async ({ evalPage }) => {
      const cases = [
        ['tw_header_hideTurboIcon', ['#nav-turbo-btn-wrap', '#nav-turbo-btn'], ['#nav-login', '#nav-signup', '#nav-user', '#nav-bits', '#nav-prime', '#nav-notif', '#nav-whispers']],
        ['tw_stream_hideClipButton', ['#ctrl-clip'], ['#ctrl-play', '#ctrl-settings', '#ctrl-theatre', '#ctrl-fs']],
        ['tw_stream_hideTheatreButton', ['#ctrl-theatre'], ['#ctrl-play', '#ctrl-clip', '#ctrl-settings', '#ctrl-fs']],
        ['tw_stream_hideNotificationButton', ['#bell-wrap', '#btn-bell'], ['#btn-unfollow', '#btn-gift', '#btn-sub', '#btn-share']],
        ['tw_chat_hideLeaderboard', ['#lb-marquee', '#lb-entry'], ['#sticky-hl-generic', '#chat-msg']],
        ['tw_stream_hideGoalsAndDrops', ['#sticky-hl-drops', '#about-goals-section'], ['#about-bio-keep', '#sticky-hl-generic', '#lb-marquee', '#chat-msg']],
        ['tw_chat_hidePinnedAndHighlights', ['#sticky-hl-drops', '#sticky-hl-generic'], ['#lb-marquee', '#chat-msg']],
        ['tw_global_hideAllPromos', ['#nav-turbo-btn-wrap', '#turbo-inline-banner', '#twilight-sticky-footer-root', '#chat-callout'], ['#nav-login', '#nav-signup', '#nav-user', '#nav-notif', '#nav-whispers', '#btn-unfollow', '#btn-sub', '#chat-msg', '#chat-textarea']],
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

      // Also verify DebugSnapshot detects modern selectors cleanly
      const snap = await evalPage(`(() => {
        let collector = null;
        window.ZenEngine = {
          TWITCH_STATIC_ROOTS: new Set(['directory']),
          init() {},
          registerDebugCollector(fn) { collector = fn; },
        };
        ${TW_MAIN_JS}
        return collector();
      })()`);
      assert.notEqual(snap.header.turboDisplay, null, 'DebugSnapshot must detect button-based Turbo header promo');
      assert.notEqual(snap.home.signupBannerDisplay, null, 'DebugSnapshot must detect modern sticky footer promo banner');
      assert.notEqual(snap.stream.clipBtnDisplay, null, 'DebugSnapshot must detect localized (alt+x) clip button');
      assert.notEqual(snap.stream.theatreBtnDisplay, null, 'DebugSnapshot must detect localized (alt+t) theatre button');
      assert.notEqual(snap.stream.notifBtnDisplay, null, 'DebugSnapshot must detect localized bell notification sibling');
      assert.ok(snap.stream.goalsAndDropsCount >= 1, 'DebugSnapshot must count About Creator Goals and dropsHighlight');
      assert.notEqual(snap.chat.privateCalloutDisplay, null, 'DebugSnapshot must detect non-alert chat private callout promo');
      assert.ok(snap.chat.leaderboardCount >= 1, 'DebugSnapshot must count CSS-module leaderboard entries');
      assert.ok(snap.chat.highlightCount >= 1, 'DebugSnapshot must count .sticky-community-highlight entries');

      // Non-bleed guard: when no bell exists, an adjacent subscribe/gift wrapper with aria-expanded must NOT be hidden
      const nonBellRes = await evalPage(`(() => {
        document.getElementById('bell-wrap').remove();
        document.getElementById('btn-sub').setAttribute('aria-expanded', 'false');
        document.documentElement.setAttribute('data-zm-tw_stream_hideNotificationButton', 'true');
        const out = {
          subWrapVis: vis('#sub-wrap'),
          subBtnVis: vis('#btn-sub'),
          giftBtnVis: vis('#btn-gift'),
        };
        document.documentElement.removeAttribute('data-zm-tw_stream_hideNotificationButton');
        return out;
      })()`);
      assert.deepEqual(nonBellRes, { subWrapVis: true, subBtnVis: true, giftBtnVis: true }, 'tw_stream_hideNotificationButton must never bleed into adjacent subscribe/gift wrapper with aria-expanded');
    });
  });
  it('Tightened heuristic selectors preserve non-promo sticky footers, alert/moderation chat callouts, non-goal About regions, and attributed right-nav CTAs', async () => {
    const fixture = `
      <nav class="top-nav">
        <div class="top-nav__menu">
          <div><a data-a-target="home-link" href="/">Home</a></div>
          <div id="right-nav">
            <div id="nav-turbo-promo">
              <div><div><div>
                <button id="nav-turbo-btn"><div><div data-a-target="tw-core-button-label-text">Turbo 40% off</div></div></button>
              </div></div></div>
            </div>
            <div id="nav-creator-dash"><button data-a-target="creator-dashboard-button"><div data-a-target="tw-core-button-label-text">Creator Dashboard</div></button></div>
            <div id="nav-go-live"><button data-test-selector="go-live-cta"><div data-a-target="tw-core-button-label-text">Go Live</div></button></div>
            <div id="nav-more-menu"><button aria-haspopup="menu"><div data-a-target="tw-core-button-label-text">More</div></button></div>
          </div>
        </div>
      </nav>
      <div class="channel-info-content">
        <div id="live-channel-about-panel" class="about-section">
          <div id="about-social-row" class="about-section__actions">
            <a id="about-social-link" class="social-media-link" href="https://twitter.com/example">Twitter</a>
            <div id="about-goal-block"><div role="region"><div role="progressbar" aria-valuenow="50" aria-valuemin="0" aria-valuemax="100"></div></div></div>
          </div>
          <div id="about-nongoal-row" class="about-section__actions">
            <div id="about-region-nongoal" role="region"><span>Team info</span></div>
          </div>
        </div>
      </div>
      <div class="right-column">
        <div class="chat-input" id="chat-input-box">
          <div id="callout-promo" data-test-selector="chat-private-callout-queue__callout-container">Enable emotes</div>
          <div id="callout-alert" role="alert" data-test-selector="chat-private-callout-queue__callout-container">You were timed out</div>
          <div id="callout-mod" data-test-selector="chat-private-callout-queue__callout-container"><span data-test-selector="chat-moderation-notice">Mod note</span></div>
          <div id="callout-security" data-test-selector="chat-private-callout-queue__callout-container"><a href="/settings/security">Secure account</a></div>
        </div>
      </div>
      <footer id="twilight-sticky-footer-root">
        <div id="footer-consent" class="banner--xyz"><a href="https://www.twitch.tv/privacy-policy">Privacy</a></div>
      </footer>
    `;

    // a. Sticky footer: consent/privacy banner stays visible, promo banner is hidden
    await withFixturePage(fixture, async ({ evalPage }) => {
      const consentRes = await evalPage(`(() => {
        document.documentElement.setAttribute('data-zm-tw_global_hideAllPromos', 'true');
        const out = { consentVis: vis('#footer-consent') };
        document.documentElement.removeAttribute('data-zm-tw_global_hideAllPromos');
        return out;
      })()`);
      assert.equal(consentRes.consentVis, true, 'consent/privacy banner-- footer must stay visible under tw_global_hideAllPromos');
    });

    await withFixturePage(fixture.replace(
      '<div id="footer-consent" class="banner--xyz"><a href="https://www.twitch.tv/privacy-policy">Privacy</a></div>',
      '<div id="footer-promo" class="banner--promo"><span>Twitch Prime offer</span></div>',
    ), async ({ evalPage }) => {
      const promoRes = await evalPage(`(() => {
        document.documentElement.setAttribute('data-zm-tw_global_hideAllPromos', 'true');
        const out = { promoVis: vis('#footer-promo') };
        document.documentElement.removeAttribute('data-zm-tw_global_hideAllPromos');
        return out;
      })()`);
      assert.equal(promoRes.promoVis, false, 'promo banner-- footer must be hidden under tw_global_hideAllPromos');
    });

    await withFixturePage(fixture, async ({ evalPage }) => {

      // b. Chat callouts: alert / moderation / security stay visible, plain promo is hidden
      const calloutRes = await evalPage(`(() => {
        document.documentElement.setAttribute('data-zm-tw_global_hideAllPromos', 'true');
        const out = {
          promoVis: vis('#callout-promo'),
          alertVis: vis('#callout-alert'),
          modVis: vis('#callout-mod'),
          securityVis: vis('#callout-security'),
        };
        document.documentElement.removeAttribute('data-zm-tw_global_hideAllPromos');
        return out;
      })()`);
      assert.equal(calloutRes.promoVis, false, 'plain promo chat private callout must be hidden');
      assert.equal(calloutRes.alertVis, true, 'role="alert" chat callout must stay visible');
      assert.equal(calloutRes.modVis, true, 'moderation-notice chat callout must stay visible');
      assert.equal(calloutRes.securityVis, true, 'security-link chat callout must stay visible');

      // c. About actions: non-goal region stays; goal div hidden while .social-media-link stays
      const aboutRes = await evalPage(`(() => {
        document.documentElement.setAttribute('data-zm-tw_stream_hideGoalsAndDrops', 'true');
        const out = {
          nongoalRowVis: vis('#about-nongoal-row'),
          nongoalRegionVis: vis('#about-region-nongoal'),
          socialVis: vis('#about-social-link'),
          goalVis: vis('#about-goal-block'),
        };
        document.documentElement.removeAttribute('data-zm-tw_stream_hideGoalsAndDrops');
        return out;
      })()`);
      assert.equal(aboutRes.nongoalRegionVis, true, 'About region without a progressbar goal must stay visible');
      assert.equal(aboutRes.nongoalRowVis, true, 'About actions row without a progressbar goal must stay visible');
      assert.equal(aboutRes.socialVis, true, '.social-media-link must stay visible alongside a Creator Goal');
      assert.equal(aboutRes.goalVis, false, 'goal div containing region + progressbar must be hidden');

      // d. Right-nav attributed CTAs stay visible; unattributed Turbo promo button is hidden
      for (const opt of ['tw_header_hideTurboIcon', 'tw_global_hideAllPromos']) {
        const navRes = await evalPage(`(() => {
          document.documentElement.setAttribute('data-zm-${opt}', 'true');
          const out = {
            turboVis: vis('#nav-turbo-btn'),
            creatorVis: vis('[data-a-target="creator-dashboard-button"]'),
            goLiveVis: vis('[data-test-selector="go-live-cta"]'),
            haspopupVis: vis('[aria-haspopup="menu"]'),
          };
          document.documentElement.removeAttribute('data-zm-${opt}');
          return out;
        })()`);
        assert.equal(navRes.turboVis, false, `${opt}: unattributed Turbo header button must be hidden`);
        assert.equal(navRes.creatorVis, true, `${opt}: creator-dashboard-button CTA must stay visible`);
        assert.equal(navRes.goLiveVis, true, `${opt}: go-live-cta CTA must stay visible`);
        assert.equal(navRes.haspopupVis, true, `${opt}: aria-haspopup menu CTA must stay visible`);
      }
    });
  });

  it('collectSiteRouteMetrics stays 1-to-1 aligned with tightened Twitch heuristic CSS selectors', async () => {
    const channelFixture = `
      <div class="video-player" style="width:640px;height:360px;">Player</div>
      <div class="channel-info-content">
        <div id="live-channel-about-panel" class="about-section">
          <div class="about-section__actions" id="about-mixed">
            <div id="about-social-wrap"><a class="social-media-link" href="https://example.com">Social</a></div>
            <div id="about-nongoal-wrap">
              <div role="region" id="about-nongoal-region">Creator Schedule Widget</div>
            </div>
            <div id="about-goal-wrap">
              <div role="region"><div role="progressbar" aria-valuenow="50" aria-valuemin="0" aria-valuemax="100">Goal</div></div>
            </div>
          </div>
        </div>
      </div>
      <div class="right-column">
        <div class="chat-input">
          <div id="callout-unmatched-attr" data-test-selector="chat-private-callout-queue__callout-container">
            <span data-a-target="slow-promo-hint">Promo hint</span>
          </div>
        </div>
      </div>
      <footer id="twilight-sticky-footer-root">
        <div class="banner--xyz">
          <a href="https://www.twitch.tv/p/legal/privacy-notice">Privacy Notice</a>
        </div>
      </footer>
    `;

    await withFixturePage(channelFixture, async ({ evalPage }) => {
      const cdpPage = {
        evaluate: (fn, arg) => evalPage(`(${fn.toString()})(${JSON.stringify(arg)})`),
      };

      const baseMetrics = await collectSiteRouteMetrics(cdpPage, 'twitch', 'channel');
      assert.equal(baseMetrics.visibleAboutGoalCards, 1, 'only the progressbar goal child counts as a goal card');
      assert.equal(baseMetrics.visibleNonGoalAboutRegions, 1, 'non-goal role="region" inside .about-section__actions must be monitored');
      assert.equal(baseMetrics.stickyFooterNonPromoVisible, true, 'privacy-link banner-- footer must be classified as non-promo');
      assert.equal(baseMetrics.chatCalloutNonPromoVisible, false, 'chat callout without CSS-excluded markers must not be classified as non-promo');

      await evalPage(`document.documentElement.setAttribute('data-zm-tw_stream_hideGoalsAndDrops', 'true')`);
      const goalsHiddenMetrics = await collectSiteRouteMetrics(cdpPage, 'twitch', 'channel');
      assert.equal(goalsHiddenMetrics.visibleAboutGoalCards, 0, 'hiding goals drops visibleAboutGoalCards to 0 even when .about-section__actions stays visible for social links');
      assert.equal(goalsHiddenMetrics.visibleNonGoalAboutRegions, 1, 'non-goal region inside .about-section__actions stays visible');
      await evalPage(`document.documentElement.removeAttribute('data-zm-tw_stream_hideGoalsAndDrops')`);

      await evalPage(`document.documentElement.setAttribute('data-zm-tw_global_hideAllPromos', 'true')`);
      const promosHiddenMetrics = await collectSiteRouteMetrics(cdpPage, 'twitch', 'channel');
      assert.equal(promosHiddenMetrics.stickyFooterNonPromoVisible, true, 'privacy-link sticky footer stays visible under tw_global_hideAllPromos');
      await evalPage(`document.documentElement.removeAttribute('data-zm-tw_global_hideAllPromos')`);
    });

    // Also verify turbo/prime sticky footer promo is NOT misclassified as non-promo
    const turboFooterFixture = `
      <footer id="twilight-sticky-footer-root">
        <div><a href="https://www.twitch.tv/turbo">Try Turbo</a></div>
      </footer>
    `;
    await withFixturePage(turboFooterFixture, async ({ evalPage }) => {
      const cdpPage = {
        evaluate: (fn, arg) => evalPage(`(${fn.toString()})(${JSON.stringify(arg)})`),
      };
      const base = await collectSiteRouteMetrics(cdpPage, 'twitch', 'home');
      assert.equal(base.stickyFooterNonPromoVisible, false, '/turbo sticky footer must be classified as promo');
    });
  });
});
