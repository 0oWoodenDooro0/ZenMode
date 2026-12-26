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

const TW_CSS = fs.readFileSync(path.join(REPO_ROOT, 'sites/twitch/styles.css'), 'utf8');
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
    this.events = [];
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
      } else if (msg.method) {
        this.events.push(msg);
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

  it('does not target unscoped main.twilight-main for tw_home_hideallstream', () => {
    const map = parseSelectorsByOption(TW_CSS);
    const homeAllSelectors = map['tw_home_hideallstream'] || [];
    assert.ok(homeAllSelectors.length > 0, 'tw_home_hideallstream must exist');
    assert.equal(
      homeAllSelectors.some((s) => /^main\.twilight-main$/i.test(s.trim())),
      false,
      'tw_home_hideallstream must be scoped to front-page content, not bare main.twilight-main'
    );
  });

  it('matches all 26 Twitch options in popup/popup.js 1-to-1', () => {
    const popupKeys = extractTwitchPopupOptionIds().map((k) => k.toLowerCase()).sort();
    const cssKeys = Object.keys(parseSelectorsByOption(TW_CSS)).map((k) => k.toLowerCase()).sort();
    assert.equal(popupKeys.length, 26, `expected 26 Twitch popup options, got ${popupKeys.length}`);
    assert.deepEqual(cssKeys, popupKeys, 'CSS option keys must match popup Twitch options 1-to-1');
  });
});

describe('Twitch ZenMode browser behavior', () => {
  let chrome;
  let userDataDir;
  let cdp;

  before(async () => {
    userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zm-tw-test-'));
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
    const expectedBlocks = Object.keys(parseSelectorsByOption(TW_CSS)).length;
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
        <div id="live-channel-about-panel">About Streamer</div>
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
});
