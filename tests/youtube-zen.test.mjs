import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const YT_CSS = fs.readFileSync(path.join(REPO_ROOT, 'sites/youtube/styles.css'), 'utf8');
const CORE_CONTENT_JS = fs.readFileSync(path.join(REPO_ROOT, 'core/content.js'), 'utf8');
const YT_MAIN_JS = fs.readFileSync(path.join(REPO_ROOT, 'sites/youtube/main.js'), 'utf8');
const POPUP_JS = fs.readFileSync(path.join(REPO_ROOT, 'popup/popup.js'), 'utf8');

function extractYouTubePopupOptionIds() {
  const ytStart = POPUP_JS.indexOf('siteKey: "youtube"');
  const twStart = POPUP_JS.indexOf('siteKey: "twitch"');
  const ytBlock = POPUP_JS.slice(ytStart, twStart);
  const catRe = /name:\s*"([^"]+)",\s*options:\s*\[([\s\S]*?)\]/g;
  const optRe = /id:\s*"([^"]+)"/g;
  const keys = [];
  let cm;
  while ((cm = catRe.exec(ytBlock))) {
    const cat = cm[1].toLowerCase();
    let om;
    while ((om = optRe.exec(cm[2]))) {
      keys.push(`yt_${cat}_${om[1]}`);
    }
  }
  return keys;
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

describe('YouTube ZenMode browser behavior', () => {
  let chrome;
  let userDataDir;
  let cdp;

  before(async () => {
    userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zm-test-'));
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

  async function withFixturePage(bodyHtml, fn, { injectMainJs = false } = {}) {
    const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
    await cdp.send('Page.enable', {}, sessionId);
    await cdp.send('Runtime.enable', {}, sessionId);

    const startEventIdx = cdp.events.length;

    const { frameTree } = await cdp.send('Page.getFrameTree', {}, sessionId);
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>${YT_CSS}</style></head><body>${bodyHtml}</body></html>`;
    await cdp.send('Page.setDocumentContent', { frameId: frameTree.frame.id, html }, sessionId);

    if (injectMainJs) {
      await cdp.send('Runtime.evaluate', {
        expression: `window.ZenEngine = { init() {}, registerDebugCollector(fn) { this.debugCollector = fn; } };\n${YT_MAIN_JS}`,
        returnByValue: true,
      }, sessionId);
    }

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

    const getExceptions = () =>
      cdp.events
        .slice(startEventIdx)
        .filter((e) => e.sessionId === sessionId && e.method === 'Runtime.exceptionThrown')
        .map((e) => e.params.exceptionDetails.exception?.description || e.params.exceptionDetails.text);

    try {
      return await fn({ evalPage, getExceptions });
    } finally {
      await cdp.send('Target.closeTarget', { targetId });
    }
  }

  it('GridFixer does not throw uncaught TypeErrors on non-grid pages such as /watch', async () => {
    await withFixturePage(
      `<ytd-app><ytd-watch-flexy><div id="primary"></div></ytd-watch-flexy></ytd-app>`,
      async ({ evalPage, getExceptions }) => {
        await evalPage(`new Promise(r => {
          const el = document.createElement('div');
          document.querySelector('ytd-app').appendChild(el);
          setTimeout(r, 700);
        })`);
        assert.deepEqual(getExceptions(), []);
      },
      { injectMainJs: true }
    );
  });

  it('GridFixer reacts to data-zm-yt_home_videosPerRow attribute changes and skips hidden ads', async () => {
    await withFixturePage(
      `<ytd-app>
        <ytd-browse page-subtype="channels" hidden>
          <ytd-rich-grid-renderer id="hidden-grid">
            <div id="contents">
              <ytd-rich-item-renderer id="stale-item"></ytd-rich-item-renderer>
            </div>
          </ytd-rich-grid-renderer>
        </ytd-browse>
        <ytd-browse page-subtype="home">
          <ytd-rich-grid-renderer class="style-scope ytd-two-column-browse-results-renderer">
            <div id="contents" class="ytd-rich-grid-renderer">
              <ytd-rich-item-renderer id="ad-item"><ytd-ad-slot-renderer></ytd-ad-slot-renderer></ytd-rich-item-renderer>
              <ytd-rich-item-renderer id="v1"></ytd-rich-item-renderer>
              <ytd-rich-item-renderer id="v2"></ytd-rich-item-renderer>
              <ytd-rich-item-renderer id="v3"></ytd-rich-item-renderer>
              <ytd-rich-item-renderer id="v4"></ytd-rich-item-renderer>
              <ytd-rich-item-renderer id="v5"></ytd-rich-item-renderer>
              <ytd-rich-section-renderer id="shorts-shelf"><ytd-rich-shelf-renderer is-shorts></ytd-rich-shelf-renderer></ytd-rich-section-renderer>
              <ytd-rich-item-renderer id="v6"></ytd-rich-item-renderer>
            </div>
          </ytd-rich-grid-renderer>
        </ytd-browse>
      </ytd-app>`,
      async ({ evalPage, getExceptions }) => {
        // Wait for initial 500ms update (default 3 cols)
        await evalPage(`new Promise(r => setTimeout(r, 650))`);

        // Now change videosPerRow to 4 AND enable hideAds — attrObserver must fire!
        await evalPage(`new Promise(r => {
          document.documentElement.setAttribute('data-zm-yt_home_hideAds', 'true');
          document.documentElement.setAttribute('data-zm-yt_home_videosPerRow', '4');
          document.documentElement.style.setProperty('--zm-yt_home_videosPerRow', '4');
          setTimeout(r, 200);
        })`);

        const firstColIds = await evalPage(`
          Array.from(document.querySelectorAll('ytd-browse[page-subtype="home"] ytd-rich-item-renderer[is-in-first-column]')).map(el => el.id)
        `);
        assert.deepEqual(getExceptions(), []);
        // ad-item is hidden; visible items before shelf: v1 (col 0), v2 (1), v3 (2), v4 (3), v5 (col 0);
        // after visible shelf: v6 resets to col 0!
        assert.deepEqual(firstColIds, ['v1', 'v5', 'v6']);

        // Now hide the Shorts shelf via data-zm-yt_home_hideShorts — hidden shelf must NOT reset col!
        await evalPage(`new Promise(r => {
          document.documentElement.setAttribute('data-zm-yt_home_hideShorts', 'true');
          setTimeout(r, 200);
        })`);
        const firstColAfterHideShorts = await evalPage(`
          Array.from(document.querySelectorAll('ytd-browse[page-subtype="home"] ytd-rich-item-renderer[is-in-first-column]')).map(el => el.id)
        `);
        assert.deepEqual(firstColAfterHideShorts, ['v1', 'v5']);
      },
      { injectMainJs: true }
    );
  });

  it('hideSubscriptionsPanel only hides the Subscriptions section and never hides More from YouTube or Settings', async () => {
    await withFixturePage(
      `<ytd-guide-renderer>
        <div id="sections">
          <ytd-guide-section-renderer id="sec-home">
            <ytd-guide-entry-renderer line-end-style="none"><a href="/">Home</a><div id="newness-dot"></div></ytd-guide-entry-renderer>
          </ytd-guide-section-renderer>
          <ytd-guide-section-renderer id="sec-subs">
            <ytd-guide-entry-renderer line-end-style="none"><a href="/feed/subscriptions">Subscriptions</a><div id="newness-dot"></div></ytd-guide-entry-renderer>
            <ytd-guide-entry-renderer line-end-style="dot"><a href="/@veritasium">Veritasium</a><div id="newness-dot"></div></ytd-guide-entry-renderer>
            <ytd-guide-entry-renderer line-end-style="none"><a href="/feed/channels">All subscriptions</a><div id="newness-dot"></div></ytd-guide-entry-renderer>
          </ytd-guide-section-renderer>
          <ytd-guide-section-renderer id="sec-explore">
            <ytd-guide-entry-renderer line-end-style="none"><a href="/channel/UC-9-kyTW8ZkZNDHQJ6FgpwQ">Music</a><div id="newness-dot"></div></ytd-guide-entry-renderer>
          </ytd-guide-section-renderer>
          <ytd-guide-section-renderer id="sec-more">
            <ytd-guide-entry-renderer line-end-style="none"><a href="https://music.youtube.com/">YouTube Music</a><div id="newness-dot"></div></ytd-guide-entry-renderer>
          </ytd-guide-section-renderer>
          <ytd-guide-section-renderer id="sec-settings">
            <ytd-guide-entry-renderer line-end-style="none"><a href="/reporthistory">Report history</a><div id="newness-dot"></div></ytd-guide-entry-renderer>
            <ytd-guide-entry-renderer line-end-style="none"><a title="說明">說明</a><div id="newness-dot"></div></ytd-guide-entry-renderer>
            <ytd-guide-entry-renderer line-end-style="none"><a title="提供意見">提供意見</a><div id="newness-dot"></div></ytd-guide-entry-renderer>
          </ytd-guide-section-renderer>
        </div>
      </ytd-guide-renderer>`,
      async ({ evalPage }) => {
        const res = await evalPage(`(() => {
          const vis = (sel) => getComputedStyle(document.querySelector(sel)).display !== 'none';
          document.documentElement.setAttribute('data-zm-yt_sidebar_hideSubscriptionsPanel', 'true');
          const subPanel = {
            home: vis('#sec-home'),
            subs: vis('#sec-subs'),
            explore: vis('#sec-explore'),
            more: vis('#sec-more'),
            settings: vis('#sec-settings'),
          };
          document.documentElement.removeAttribute('data-zm-yt_sidebar_hideSubscriptionsPanel');

          document.documentElement.setAttribute('data-zm-yt_sidebar_hideSubscriptionsButton', 'true');
          const subBtnHiddenOutsideSec0 = !vis('#sec-subs ytd-guide-entry-renderer:has(a[href="/feed/subscriptions"])');
          document.documentElement.removeAttribute('data-zm-yt_sidebar_hideSubscriptionsButton');

          document.documentElement.setAttribute('data-zm-yt_sidebar_hideHelpButton', 'true');
          const helpHidden = !vis('#sec-settings ytd-guide-entry-renderer:has(a[title="說明"])');
          document.documentElement.removeAttribute('data-zm-yt_sidebar_hideHelpButton');

          document.documentElement.setAttribute('data-zm-yt_sidebar_hideFeedbackButton', 'true');
          const feedbackHidden = !vis('#sec-settings ytd-guide-entry-renderer:has(a[title="提供意見"])');
          document.documentElement.removeAttribute('data-zm-yt_sidebar_hideFeedbackButton');

          return { subPanel, subBtnHiddenOutsideSec0, helpHidden, feedbackHidden };
        })()`);

        assert.deepEqual(res.subPanel, {
          home: true,
          subs: false,
          explore: true,
          more: true,
          settings: true,
        });
        assert.equal(res.subBtnHiddenOutsideSec0, true);
        assert.equal(res.helpHidden, true);
        assert.equal(res.feedbackHidden, true);
      }
    );
  });

  it('hideHomePanel, hideSubscriptionsPanel, hideYouPanel, hideExplorePanel, hideYoutubePanel work independently in unified A/B sidebar', async () => {
    await withFixturePage(
      `<ytd-guide-renderer>
        <div id="sections">
          <ytd-guide-section-renderer id="sec-0">
            <div id="items">
              <ytd-guide-entry-renderer id="entry-home"><a href="/">首頁</a></ytd-guide-entry-renderer>
              <ytd-guide-entry-renderer id="entry-shorts"><a title="Shorts">Shorts</a></ytd-guide-entry-renderer>
              <ytd-guide-entry-renderer id="entry-subs"><a href="/feed/subscriptions">訂閱內容</a></ytd-guide-entry-renderer>
              <ytd-guide-collapsible-section-entry-renderer id="you-collapsible">
                <div id="header"><ytd-guide-entry-renderer id="entry-you"><a href="/feed/you">個人中心</a></ytd-guide-entry-renderer></div>
                <div id="section-items-wrapper">
                  <ytd-guide-entry-renderer id="entry-history"><a href="/feed/history">觀看記錄</a></ytd-guide-entry-renderer>
                </div>
              </ytd-guide-collapsible-section-entry-renderer>
              <ytd-guide-collapsible-section-entry-renderer id="subs-collapsible">
                <div id="header"><ytd-guide-entry-renderer><a href="/feed/subscriptions">訂閱內容</a></ytd-guide-entry-renderer></div>
                <div id="section-items-wrapper">
                  <ytd-guide-entry-renderer line-end-style="dot"><a href="/@veritasium">Veritasium</a></ytd-guide-entry-renderer>
                  <ytd-guide-entry-renderer id="entry-all-subs"><a href="/feed/channels">所有訂閱內容</a></ytd-guide-entry-renderer>
                </div>
              </ytd-guide-collapsible-section-entry-renderer>
              <ytd-guide-collapsible-section-entry-renderer id="more-collapsible">
                <div id="header"><ytd-guide-entry-renderer><a>更多</a></ytd-guide-entry-renderer></div>
                <div id="section-items-wrapper">
                  <ytd-guide-entry-renderer id="entry-yt-music"><a href="https://music.youtube.com/">YouTube Music</a></ytd-guide-entry-renderer>
                  <ytd-guide-entry-renderer id="entry-yt-premium"><a href="/premium">YouTube Premium</a></ytd-guide-entry-renderer>
                  <ytd-guide-entry-renderer id="entry-explore-music"><a href="/channel/UC-9-kyTW8ZkZNDHQJ6FgpwQ">音樂</a></ytd-guide-entry-renderer>
                  <ytd-guide-entry-renderer id="entry-explore-movies"><a href="/feed/storefront?bp=ogUCKAU%3D">電影</a></ytd-guide-entry-renderer>
                  <ytd-guide-entry-renderer id="entry-explore-charts"><a href="/feed/charts">排行榜</a></ytd-guide-entry-renderer>
                </div>
              </ytd-guide-collapsible-section-entry-renderer>
              <ytd-guide-collapsible-section-entry-renderer id="settings-collapsible">
                <div id="header"><ytd-guide-entry-renderer><a href="/account">設定</a></ytd-guide-entry-renderer></div>
                <div id="section-items-wrapper">
                  <ytd-guide-entry-renderer id="entry-report"><a href="/reporthistory">檢舉記錄</a></ytd-guide-entry-renderer>
                </div>
              </ytd-guide-collapsible-section-entry-renderer>
            </div>
          </ytd-guide-section-renderer>
        </div>
      </ytd-guide-renderer>`,
      async ({ evalPage }) => {
        const res = await evalPage(`(() => {
          const vis = (sel) => getComputedStyle(document.querySelector(sel)).display !== 'none';

          document.documentElement.setAttribute('data-zm-yt_sidebar_hideHomePanel', 'true');
          const afterHomePanel = {
            sec0: vis('#sec-0'),
            home: vis('#entry-home'),
            shorts: vis('#entry-shorts'),
            subsBtn: vis('#entry-subs'),
            youCollapsible: vis('#you-collapsible'),
            subsCollapsible: vis('#subs-collapsible'),
            moreCollapsible: vis('#more-collapsible'),
          };
          document.documentElement.removeAttribute('data-zm-yt_sidebar_hideHomePanel');

          document.documentElement.setAttribute('data-zm-yt_sidebar_hideYouPanel', 'true');
          const afterYouPanel = {
            sec0: vis('#sec-0'),
            home: vis('#entry-home'),
            youCollapsible: vis('#you-collapsible'),
            subsCollapsible: vis('#subs-collapsible'),
            moreCollapsible: vis('#more-collapsible'),
          };
          document.documentElement.removeAttribute('data-zm-yt_sidebar_hideYouPanel');

          document.documentElement.setAttribute('data-zm-yt_sidebar_hideSubscriptionsPanel', 'true');
          const afterSubsPanel = {
            sec0: vis('#sec-0'),
            home: vis('#entry-home'),
            youCollapsible: vis('#you-collapsible'),
            subsCollapsible: vis('#subs-collapsible'),
            moreCollapsible: vis('#more-collapsible'),
          };
          document.documentElement.removeAttribute('data-zm-yt_sidebar_hideSubscriptionsPanel');

          document.documentElement.setAttribute('data-zm-yt_sidebar_hideExplorePanel', 'true');
          const afterExplore = {
            sec0: vis('#sec-0'),
            home: vis('#entry-home'),
            exploreMusic: vis('#entry-explore-music'),
            exploreMovies: vis('#entry-explore-movies'),
            exploreCharts: vis('#entry-explore-charts'),
            ytMusic: vis('#entry-yt-music'),
          };
          document.documentElement.removeAttribute('data-zm-yt_sidebar_hideExplorePanel');

          document.documentElement.setAttribute('data-zm-yt_sidebar_hideYoutubePanel', 'true');
          const afterYoutube = {
            sec0: vis('#sec-0'),
            home: vis('#entry-home'),
            ytMusic: vis('#entry-yt-music'),
            ytPremium: vis('#entry-yt-premium'),
            exploreMusic: vis('#entry-explore-music'),
          };
          document.documentElement.removeAttribute('data-zm-yt_sidebar_hideYoutubePanel');

          document.documentElement.setAttribute('data-zm-yt_sidebar_hideSettingsPanel', 'true');
          const afterSettings = {
            sec0: vis('#sec-0'),
            home: vis('#entry-home'),
            settingsCollapsible: vis('#settings-collapsible'),
            moreCollapsible: vis('#more-collapsible'),
          };
          document.documentElement.removeAttribute('data-zm-yt_sidebar_hideSettingsPanel');

          return { afterHomePanel, afterYouPanel, afterSubsPanel, afterExplore, afterYoutube, afterSettings };
        })()`);

        assert.deepEqual(res.afterHomePanel, {
          sec0: true,
          home: false,
          shorts: false,
          subsBtn: false,
          youCollapsible: true,
          subsCollapsible: true,
          moreCollapsible: true,
        });
        assert.deepEqual(res.afterYouPanel, {
          sec0: true,
          home: true,
          youCollapsible: false,
          subsCollapsible: true,
          moreCollapsible: true,
        });
        assert.deepEqual(res.afterSubsPanel, {
          sec0: true,
          home: true,
          youCollapsible: true,
          subsCollapsible: false,
          moreCollapsible: true,
        });
        assert.deepEqual(res.afterExplore, {
          sec0: true,
          home: true,
          exploreMusic: false,
          exploreMovies: false,
          exploreCharts: false,
          ytMusic: true,
        });
        assert.deepEqual(res.afterYoutube, {
          sec0: true,
          home: true,
          ytMusic: false,
          ytPremium: false,
          exploreMusic: true,
        });
        assert.deepEqual(res.afterSettings, {
          sec0: true,
          home: true,
          settingsCollapsible: false,
          moreCollapsible: true,
        });
      }
    );
  });

  it('Home, Subscriptions, and Search toggles are scoped to their own pages and do not bleed into Channel pages', async () => {
    await withFixturePage(
      `<ytd-app>
        <ytd-browse page-subtype="home">
          <div id="primary">
            <ytd-rich-grid-renderer>
              <div id="header"><ytd-feed-filter-chip-bar-renderer id="home-chips"></ytd-feed-filter-chip-bar-renderer></div>
              <div id="contents" class="ytd-rich-grid-renderer">
                <ytd-rich-section-renderer id="home-shorts"><ytd-rich-shelf-renderer is-shorts><a href="/shorts/h1">S</a></ytd-rich-shelf-renderer></ytd-rich-section-renderer>
              </div>
            </ytd-rich-grid-renderer>
          </div>
        </ytd-browse>
        <ytd-browse page-subtype="subscriptions">
          <div id="primary">
            <ytd-rich-grid-renderer>
              <div id="contents" class="ytd-rich-grid-renderer">
                <ytd-rich-section-renderer id="subs-shorts"><ytd-rich-shelf-renderer is-shorts><a href="/shorts/s1">S</a></ytd-rich-shelf-renderer></ytd-rich-section-renderer>
              </div>
            </ytd-rich-grid-renderer>
          </div>
        </ytd-browse>
        <ytd-browse page-subtype="channels">
          <div id="primary">
            <ytd-rich-grid-renderer>
              <div id="header" class="channel-sort-tabs">Latest / Popular</div>
              <div id="contents" class="ytd-rich-grid-renderer">Channel Videos</div>
            </ytd-rich-grid-renderer>
          </div>
        </ytd-browse>
        <ytd-search>
          <grid-shelf-view-model id="search-shorts"><a href="/shorts/q1">S</a></grid-shelf-view-model>
        </ytd-search>
      </ytd-app>`,
      async ({ evalPage }) => {
        const res = await evalPage(`(() => {
          const vis = (sel) => getComputedStyle(document.querySelector(sel)).display !== 'none';

          document.documentElement.setAttribute('data-zm-yt_home_hideAllVideos', 'true');
          document.documentElement.setAttribute('data-zm-yt_home_hideTabs', 'true');
          document.documentElement.setAttribute('data-zm-yt_home_hideShorts', 'true');
          const homeOn = {
            homeVideos: vis('ytd-browse[page-subtype="home"] #primary #contents.ytd-rich-grid-renderer'),
            homeTabs: vis('#home-chips'),
            homeShorts: vis('#home-shorts'),
            subsVideosUnaffected: vis('ytd-browse[page-subtype="subscriptions"] #primary #contents.ytd-rich-grid-renderer'),
            subsShortsUnaffected: vis('#subs-shorts'),
            channelVideosUnaffected: vis('ytd-browse[page-subtype="channels"] #primary #contents.ytd-rich-grid-renderer'),
            channelTabsUnaffected: vis('ytd-browse[page-subtype="channels"] #header'),
            searchShortsUnaffected: vis('#search-shorts'),
          };
          document.documentElement.removeAttribute('data-zm-yt_home_hideAllVideos');
          document.documentElement.removeAttribute('data-zm-yt_home_hideTabs');
          document.documentElement.removeAttribute('data-zm-yt_home_hideShorts');

          document.documentElement.setAttribute('data-zm-yt_subscriptions_hideShorts', 'true');
          const subsShortsOn = {
            subsShortsHidden: !vis('#subs-shorts'),
            homeShortsUnaffected: vis('#home-shorts'),
          };
          document.documentElement.removeAttribute('data-zm-yt_subscriptions_hideShorts');

          return { homeOn, subsShortsOn };
        })()`);

        assert.deepEqual(res.homeOn, {
          homeVideos: false,
          homeTabs: false,
          homeShorts: false,
          subsVideosUnaffected: true,
          subsShortsUnaffected: true,
          channelVideosUnaffected: true,
          channelTabsUnaffected: true,
          searchShortsUnaffected: true,
        });
        assert.deepEqual(res.subsShortsOn, {
          subsShortsHidden: true,
          homeShortsUnaffected: true,
        });
      }
    );
  });

  it('Watch page hides modern ad panels, structured description/comments panels, and suggested tabs without hiding chapters', async () => {
    await withFixturePage(
      `<ytd-watch-flexy>
        <div id="primary">
          <ytd-watch-metadata><div id="description" class="ytd-watch-metadata">Desc</div></ytd-watch-metadata>
          <ytd-comments id="comments">Comments</ytd-comments>
        </div>
        <div id="secondary">
          <div id="panels">
            <ytd-engagement-panel-section-list-renderer id="panel-ads" target-id="engagement-panel-ads"></ytd-engagement-panel-section-list-renderer>
            <ytd-engagement-panel-section-list-renderer id="panel-desc" target-id="engagement-panel-structured-description"></ytd-engagement-panel-section-list-renderer>
            <ytd-engagement-panel-section-list-renderer id="panel-chapters" target-id="engagement-panel-macro-markers-description-chapters"></ytd-engagement-panel-section-list-renderer>
            <ytd-engagement-panel-section-list-renderer id="panel-comments" target-id="engagement-panel-comments-section"></ytd-engagement-panel-section-list-renderer>
          </div>
          <div id="related">
            <div id="player-ads"></div>
            <ytd-ad-slot-renderer id="sec-ad-slot"></ytd-ad-slot-renderer>
            <ytd-watch-next-secondary-results-renderer>
              <chip-bar-view-model id="sec-chip-bar"></chip-bar-view-model>
              <yt-related-chip-cloud-renderer id="sec-chip-cloud"></yt-related-chip-cloud-renderer>
            </ytd-watch-next-secondary-results-renderer>
          </div>
        </div>
      </ytd-watch-flexy>`,
      async ({ evalPage }) => {
        const res = await evalPage(`(() => {
          const vis = (sel) => getComputedStyle(document.querySelector(sel)).display !== 'none';

          document.documentElement.setAttribute('data-zm-yt_video_hideAdPanel', 'true');
          const ads = {
            engagementAd: vis('#panel-ads'),
            adSlot: vis('#sec-ad-slot'),
            playerAds: vis('#player-ads'),
            chaptersUnaffected: vis('#panel-chapters'),
          };
          document.documentElement.removeAttribute('data-zm-yt_video_hideAdPanel');

          document.documentElement.setAttribute('data-zm-yt_video_hideDescription', 'true');
          const desc = {
            inlineDesc: vis('#description'),
            panelDesc: vis('#panel-desc'),
            chaptersUnaffected: vis('#panel-chapters'),
          };
          document.documentElement.removeAttribute('data-zm-yt_video_hideDescription');

          document.documentElement.setAttribute('data-zm-yt_video_hideComments', 'true');
          const comments = {
            inlineComments: vis('#comments'),
            panelComments: vis('#panel-comments'),
          };
          document.documentElement.removeAttribute('data-zm-yt_video_hideComments');

          document.documentElement.setAttribute('data-zm-yt_video_hideSuggestedVideosTabs', 'true');
          const tabs = {
            chipBar: vis('#sec-chip-bar'),
            chipCloud: vis('#sec-chip-cloud'),
          };
          document.documentElement.removeAttribute('data-zm-yt_video_hideSuggestedVideosTabs');

          return { ads, desc, comments, tabs };
        })()`);

        assert.deepEqual(res.ads, {
          engagementAd: false,
          adSlot: false,
          playerAds: false,
          chaptersUnaffected: true,
        });
        assert.deepEqual(res.desc, {
          inlineDesc: false,
          panelDesc: false,
          chaptersUnaffected: true,
        });
        assert.deepEqual(res.comments, {
          inlineComments: false,
          panelComments: false,
        });
        assert.deepEqual(res.tabs, {
          chipBar: false,
          chipCloud: false,
        });
      }
    );
  });

  it('hideShorts only hides Shorts shelves (never regular shelves) and hideCreateIcon matches modern Create button without hiding Sign In', async () => {
    await withFixturePage(
      `<ytd-masthead>
        <div id="buttons">
          <yt-button-view-model id="create-btn">
            <button aria-label="建立"><svg><path d="M12 3a1 1 0 00-1 1v7H4a1 1 0 000 2h7v7a1 1 0 002 0v-7h7a1 1 0 000-2h-7V4a1 1 0 00-1-1z"></path></svg></button>
          </yt-button-view-model>
          <ytd-button-renderer id="signin-btn" class="ytd-masthead">
            <a href="https://accounts.google.com/ServiceLogin?service=youtube">登入</a>
          </ytd-button-renderer>
        </div>
      </ytd-masthead>
      <ytd-browse page-subtype="home">
        <ytd-rich-section-renderer id="shorts-rich-shelf"><ytd-rich-shelf-renderer is-shorts><a href="/shorts/abc">Short</a></ytd-rich-shelf-renderer></ytd-rich-section-renderer>
        <ytd-rich-section-renderer id="regular-rich-shelf"><ytd-rich-shelf-renderer><a href="/watch?v=123">Regular shelf</a></ytd-rich-shelf-renderer></ytd-rich-section-renderer>
      </ytd-browse>
      <ytd-browse page-subtype="subscriptions">
        <ytd-rich-section-renderer id="subs-shorts-rich-shelf"><ytd-rich-shelf-renderer is-shorts><a href="/shorts/sub1">Short</a></ytd-rich-shelf-renderer></ytd-rich-section-renderer>
        <ytd-rich-section-renderer id="subs-regular-rich-shelf"><ytd-rich-shelf-renderer><a href="/watch?v=sub2">Regular shelf</a></ytd-rich-shelf-renderer></ytd-rich-section-renderer>
      </ytd-browse>
      <ytd-search>
        <grid-shelf-view-model id="search-shorts-grid"><a href="/shorts/xyz">Short</a></grid-shelf-view-model>
        <grid-shelf-view-model id="search-regular-grid"><a href="/watch?v=456">Courses</a></grid-shelf-view-model>
      </ytd-search>`,
      async ({ evalPage }) => {
        const res = await evalPage(`(() => {
          const vis = (sel) => getComputedStyle(document.querySelector(sel)).display !== 'none';

          document.documentElement.setAttribute('data-zm-yt_home_hideShorts', 'true');
          const homeShorts = {
            shortsHidden: !vis('#shorts-rich-shelf'),
            regularVisible: vis('#regular-rich-shelf'),
          };
          document.documentElement.removeAttribute('data-zm-yt_home_hideShorts');

          document.documentElement.setAttribute('data-zm-yt_subscriptions_hideShorts', 'true');
          const subsShorts = {
            shortsHidden: !vis('#subs-shorts-rich-shelf'),
            regularVisible: vis('#subs-regular-rich-shelf'),
          };
          document.documentElement.removeAttribute('data-zm-yt_subscriptions_hideShorts');

          document.documentElement.setAttribute('data-zm-yt_search_hideShorts', 'true');
          const searchShorts = {
            shortsHidden: !vis('#search-shorts-grid'),
            regularVisible: vis('#search-regular-grid'),
          };
          document.documentElement.removeAttribute('data-zm-yt_search_hideShorts');

          document.documentElement.setAttribute('data-zm-yt_header_hideCreateIcon', 'true');
          const headerCreate = {
            createHidden: !vis('#create-btn'),
            signInVisible: vis('#signin-btn'),
          };
          document.documentElement.removeAttribute('data-zm-yt_header_hideCreateIcon');

          return { homeShorts, subsShorts, searchShorts, headerCreate };
        })()`);

        assert.deepEqual(res.homeShorts, { shortsHidden: true, regularVisible: true });
        assert.deepEqual(res.subsShorts, { shortsHidden: true, regularVisible: true });
        assert.deepEqual(res.searchShorts, { shortsHidden: true, regularVisible: true });
        assert.deepEqual(res.headerCreate, { createHidden: true, signInVisible: true });
      }
    );
  });

  it('every YouTube option in popup.js parses into at least one valid CSS rule in Chromium (no dropped selectors)', async () => {
    const popupKeys = extractYouTubePopupOptionIds();
    assert.ok(popupKeys.length >= 60, `expected >= 60 YouTube options, got ${popupKeys.length}`);

    await withFixturePage('<div></div>', async ({ evalPage }) => {
      const { parsedCssText, parsedRuleCount } = await evalPage(`(() => {
        const sheet = document.styleSheets[0];
        const flatten = (rules) => Array.from(rules).flatMap((r) =>
          r.cssRules && r.cssRules.length > 0 ? flatten(r.cssRules) : [r.cssText]
        );
        const flat = flatten(sheet.cssRules);
        return { parsedCssText: flat.join('\\n'), parsedRuleCount: flat.length };
      })()`);

      // Count non-comment rule blocks in source CSS (every declaration block `{ ... }` inside or outside @media)
      const stripped = YT_CSS.replace(/\/\*[\s\S]*?\*\//g, '');
      const sourceDeclBlocks = (stripped.match(/\{[^{}]*\}/g) || []).length;
      assert.equal(
        parsedRuleCount,
        sourceDeclBlocks,
        `Chromium dropped ${sourceDeclBlocks - parsedRuleCount} CSS rule block(s) from sites/youtube/styles.css`
      );

      const missingOrDropped = popupKeys.filter((key) => {
        const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const re = new RegExp(`(?:data-zm-${escaped}(?![a-z0-9_])|--zm-${escaped}(?![a-z0-9_]))`, 'i');
        return !re.test(parsedCssText);
      });
      assert.deepEqual(
        missingOrDropped,
        [],
        `CSS rules missing or dropped by Chromium parser for options: ${missingOrDropped.join(', ')}`
      );
    });
  });

  it('classic signed-in and signed-out sidebars keep Home Panel and You Panel properly separated', async () => {
    await withFixturePage(
      `<ytd-guide-renderer>
        <div id="sections">
          <ytd-guide-section-renderer id="classic-home-only">
            <div id="items">
              <ytd-guide-entry-renderer><a href="/">Home</a></ytd-guide-entry-renderer>
              <ytd-guide-entry-renderer><a title="Shorts">Shorts</a></ytd-guide-entry-renderer>
              <ytd-guide-entry-renderer><a href="/feed/subscriptions">Subscriptions</a></ytd-guide-entry-renderer>
            </div>
          </ytd-guide-section-renderer>
          <ytd-guide-section-renderer id="signedout-combined">
            <div id="items">
              <ytd-guide-entry-renderer id="so-home"><a href="/">首頁</a></ytd-guide-entry-renderer>
              <ytd-guide-entry-renderer id="so-shorts"><a title="Shorts">Shorts</a></ytd-guide-entry-renderer>
              <ytd-guide-entry-renderer id="so-subs"><a href="/feed/subscriptions">訂閱內容</a></ytd-guide-entry-renderer>
              <ytd-guide-entry-renderer id="so-you"><a href="/feed/you">個人中心</a></ytd-guide-entry-renderer>
              <ytd-guide-entry-renderer id="so-history"><a href="/feed/history">觀看記錄</a></ytd-guide-entry-renderer>
            </div>
          </ytd-guide-section-renderer>
        </div>
      </ytd-guide-renderer>`,
      async ({ evalPage }) => {
        const res = await evalPage(`(() => {
          const vis = (sel) => getComputedStyle(document.querySelector(sel)).display !== 'none';

          document.documentElement.setAttribute('data-zm-yt_sidebar_hideHomePanel', 'true');
          const afterHome = {
            classicSectionHidden: !vis('#classic-home-only'),
            signedOutSectionKept: vis('#signedout-combined'),
            soHomeHidden: !vis('#so-home'),
            soShortsHidden: !vis('#so-shorts'),
            soSubsHidden: !vis('#so-subs'),
            soYouKept: vis('#so-you'),
            soHistoryKept: vis('#so-history'),
          };
          document.documentElement.removeAttribute('data-zm-yt_sidebar_hideHomePanel');

          document.documentElement.setAttribute('data-zm-yt_sidebar_hideYouPanel', 'true');
          const afterYou = {
            signedOutSectionKept: vis('#signedout-combined'),
            soHomeKept: vis('#so-home'),
            soYouHidden: !vis('#so-you'),
            soHistoryHidden: !vis('#so-history'),
          };
          document.documentElement.removeAttribute('data-zm-yt_sidebar_hideYouPanel');

          return { afterHome, afterYou };
        })()`);

        assert.deepEqual(res.afterHome, {
          classicSectionHidden: true,
          signedOutSectionKept: true,
          soHomeHidden: true,
          soShortsHidden: true,
          soSubsHidden: true,
          soYouKept: true,
          soHistoryKept: true,
        });
        assert.deepEqual(res.afterYou, {
          signedOutSectionKept: true,
          soHomeKept: true,
          soYouHidden: true,
          soHistoryHidden: true,
        });
      }
    );
  });

  it('YouTube debug snapshot reports structural DOM & visibility while redacting private handles, IDs, and titles', async () => {
    await withFixturePage(
      `<ytd-app>
        <ytd-masthead>
          <div id="buttons">
            <ytd-topbar-menu-button-renderer>
              <button id="avatar-btn" aria-label="Account Secret Name private@example.com"></button>
            </ytd-topbar-menu-button-renderer>
          </div>
        </ytd-masthead>
        <ytd-guide-renderer>
          <div id="sections">
            <ytd-guide-section-renderer>
              <div id="items">
                <ytd-guide-entry-renderer line-end-style="none"><a href="/">Home</a></ytd-guide-entry-renderer>
                <ytd-guide-collapsible-section-entry-renderer>
                  <div id="header"><ytd-guide-entry-renderer><a href="/feed/subscriptions">Subscriptions</a></ytd-guide-entry-renderer></div>
                  <div id="section-items-wrapper">
                    <ytd-guide-entry-renderer line-end-style="dot"><a href="/@myPrivateCreator">My Private Creator</a></ytd-guide-entry-renderer>
                    <ytd-guide-entry-renderer line-end-style="none"><a href="/channel/UCPrivateSecret12345">Private Channel</a></ytd-guide-entry-renderer>
                    <ytd-guide-entry-renderer line-end-style="none"><a href="https://studio.youtube.com/channel/UCStudioOwnerSecret99/videos">Your videos</a></ytd-guide-entry-renderer>
                    <ytd-guide-entry-renderer line-end-style="none"><a href="/c/myLegacyCustomChannel">Legacy Channel</a></ytd-guide-entry-renderer>
                    <ytd-guide-entry-renderer line-end-style="none"><a href="/user/myLegacyUsername">Legacy User</a></ytd-guide-entry-renderer>
                    <ytd-guide-entry-renderer line-end-style="none"><a href="/channel/UC-9-kyTW8ZkZNDHQJ6FgpwQ">Music</a></ytd-guide-entry-renderer>
                    <ytd-guide-entry-renderer line-end-style="none"><a href="/playlist?list=WL">Watch Later</a></ytd-guide-entry-renderer>
                    <ytd-guide-entry-renderer line-end-style="none"><a href="/playlist?list=PLSecretPersonal123">Personal Playlist</a></ytd-guide-entry-renderer>
                  </div>
                </ytd-guide-collapsible-section-entry-renderer>
              </div>
            </ytd-guide-section-renderer>
          </div>
        </ytd-guide-renderer>
        <ytd-browse page-subtype="home">
          <ytd-rich-grid-renderer>
            <div id="contents">
              <ytd-rich-item-renderer><a href="/watch?v=SecretVideoId99">My Secret Video Title</a></ytd-rich-item-renderer>
            </div>
          </ytd-rich-grid-renderer>
        </ytd-browse>
      </ytd-app>`,
      async ({ evalPage }) => {
        await evalPage(`(() => {
          window.chrome = {
            runtime: {
              getManifest: () => ({ version: '2.0' }),
              onMessage: { addListener(fn) { window.__msgListener = fn; } },
            },
            storage: {
              local: { get: async () => ({ zm_settings_youtube: { yt_sidebar_hideHomePanel: true } }) },
              onChanged: { addListener() {} },
            },
          };
        })()`);
        await evalPage(CORE_CONTENT_JS);
        await evalPage(YT_MAIN_JS);

        const response = await evalPage(`Promise.race([
          new Promise((resolve) => {
            window.__msgListener({ type: 'GET_DEBUG_SNAPSHOT' }, {}, resolve);
          }),
          new Promise((_, reject) => setTimeout(() => reject(new Error('GET_DEBUG_SNAPSHOT timeout')), 2000)),
        ])`);

        assert.equal(response.ok, true);
        const snap = response.snapshot;
        assert.equal(snap.schema, 'zenmode-debug/v1');
        assert.equal(snap.site, 'youtube');
        assert.deepEqual(snap.activeSettings, { yt_sidebar_hideHomePanel: true });
        assert.ok(snap.dom?.sidebar?.sections?.length === 1);

        const serialized = JSON.stringify(snap);
        assert.equal(serialized.includes('myPrivateCreator'), false, 'must redact /@ handles');
        assert.equal(serialized.includes('UCPrivateSecret12345'), false, 'must redact private channel IDs');
        assert.equal(serialized.includes('UCStudioOwnerSecret99'), false, 'must redact studio.youtube.com channel IDs');
        assert.equal(serialized.includes('myLegacyCustomChannel'), false, 'must redact /c/ channel names');
        assert.equal(serialized.includes('myLegacyUsername'), false, 'must redact /user/ names');
        assert.equal(serialized.includes('PLSecretPersonal123'), false, 'must redact private playlist IDs');
        assert.equal(serialized.includes('SecretVideoId99'), false, 'must redact video IDs');
        assert.equal(serialized.includes('My Secret Video Title'), false, 'must not include video titles');
        assert.equal(serialized.includes('private@example.com'), false, 'must not leak account email/name');
        assert.equal(serialized.includes('/@<handle>'), true, 'should preserve handle shape');
        assert.equal(serialized.includes('studio.youtube.com/channel/<id>/videos'), true, 'should preserve studio route shape while redacting ID');
        assert.equal(serialized.includes('/channel/UC-9-kyTW8ZkZNDHQJ6FgpwQ'), true, 'should preserve known system Music channel');
        assert.equal(serialized.includes('/playlist?list=WL'), true, 'should preserve Watch Later route');

        // Also verify ZenEngine.sanitizePathname redacts private location.pathname values
        const sanitizedPaths = await evalPage(`({
          handle: window.ZenEngine.sanitizePathname('/@SecretOwnerHandle/videos'),
          channel: window.ZenEngine.sanitizePathname('/channel/UCPrivateOwner999/playlists'),
          legacyC: window.ZenEngine.sanitizePathname('/c/SecretCustomName'),
          legacyUser: window.ZenEngine.sanitizePathname('/user/SecretLegacyUser'),
          shorts: window.ZenEngine.sanitizePathname('/shorts/SecretShortId99'),
          feed: window.ZenEngine.sanitizePathname('/feed/subscriptions'),
        })`);
        assert.deepEqual(sanitizedPaths, {
          handle: '/@<handle>/videos',
          channel: '/channel/<id>/playlists',
          legacyC: '/c/<name>',
          legacyUser: '/user/<name>',
          shorts: '/shorts/<id>',
          feed: '/feed/subscriptions',
        });
      }
    );
  });
});
