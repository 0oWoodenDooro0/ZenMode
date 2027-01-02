import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { VIS_HELPER_JS, launchCdpBrowser } from './lib/cdp-harness.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const YT_CSS = fs.readFileSync(path.join(REPO_ROOT, 'sites/youtube/styles.css'), 'utf8');
const CORE_CONTENT_JS = fs.readFileSync(path.join(REPO_ROOT, 'core/content.js'), 'utf8');
const YT_MAIN_JS = fs.readFileSync(path.join(REPO_ROOT, 'sites/youtube/main.js'), 'utf8');
const POPUP_JS = fs.readFileSync(path.join(REPO_ROOT, 'popup/popup.js'), 'utf8');
const SELECTOR_PARSER_JS = fs.readFileSync(path.join(REPO_ROOT, 'core/selector-parser.js'), 'utf8');
const POPUP_INSPECTOR_CLIENT_JS = fs.readFileSync(path.join(REPO_ROOT, 'popup/inspector-client.js'), 'utf8');
const POPUP_CSS = fs.readFileSync(path.join(REPO_ROOT, 'popup/popup.css'), 'utf8');
const POPUP_HTML = fs.readFileSync(path.join(REPO_ROOT, 'popup/popup.html'), 'utf8');
const INSPECTOR_JS = fs.readFileSync(path.join(REPO_ROOT, 'core/inspector.js'), 'utf8');

// Real popup markup (script/style tags stripped; popup.js + popup.css are injected separately)
function popupBodyHtml() {
  return POPUP_HTML
    .replace(/<link[^>]*>/g, '')
    .replace(/<script[^>]*>[\s\S]*?<\/script>/g, '')
    .replace(/^[\s\S]*?<body[^>]*>/, '')
    .replace(/<\/body>[\s\S]*$/, '');
}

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

// ---------------------------------------------------------------------------
// Slice 1 contract (spec.md): exact YouTube popup category order, per-category
// ordered option ids, subgroup labels, and indented child rows. Deliberately
// duplicated from popup.js so reordering or dropped options fail here instead
// of silently passing through.
// ---------------------------------------------------------------------------
const EXPECTED_YT_CATEGORY_ORDER = [
  'Global', 'Header', 'Sidebar', 'Home', 'Video', 'Search', 'Subscriptions', 'Channel', 'Shorts',
];

const EXPECTED_YT_SUBGROUPS = {
  Global: [],
  Header: ['Left', 'Search', 'Right'],
  Sidebar: ['Home', 'Subscriptions', 'You', 'Explore', 'More from YouTube', 'Settings & Footer'],
  Home: ['Top & Feed', 'Video Cards', 'Layout'],
  Video: ['Player & Controls', 'Below Video & Actions', 'Description & Panels', 'Comments', 'Right Sidebar'],
  Search: [],
  Subscriptions: ['Feed', 'Layout'],
  Channel: ['Header & Content', 'Layout'],
  Shorts: [],
};

const EXPECTED_YT_ORDERED_IDS = {
  Global: ['hideAllShorts', 'hideAllAds'],
  Header: [
    'hideSidebar', 'hideYoutubeLogo', 'hideCountryCode', 'hideLogoDoodle',
    'hideSearchBar', 'hideSearchSuggestions', 'hideMircophoneSearchIcon',
    'hideCreateIcon', 'hideNotificationsIcon', 'hideNotificationsBadge', 'hideAccountIcon', 'hideSignInButton',
  ],
  Sidebar: [
    'hideHomePanel', 'hideHomeButton', 'hideShortsButton', 'hideSubscriptionsButton',
    'hideSubscriptionsPanel', 'hideAllSubscriptionsButton', 'hideSubscriptionsBadges',
    'hideYouPanel', 'hideYouButton', 'hideYourChannelButton', 'hideHistoryButton', 'hidePlaylistsButton',
    'hideWatchLaterButton', 'hideLikedVideosButton', 'hideYourVideosButton', 'hideDownloadsButton',
    'hideClipsButton', 'hideCoursesButton',
    'hideExplorePanel', 'hideMusicButton', 'hideMoviesButton', 'hideLiveButton', 'hideGamingButton',
    'hidePodcastsButton', 'hidePlayablesButton',
    'hideYoutubePanel', 'hideYoutubePremiumButton', 'hideYoutubeMusicButton', 'hideYoutubeKidsButton',
    'hideYoutubeLabsButton', 'hideMembershipsButton',
    'hideSettingsPanel', 'hideSettingsButton', 'hideReportHistoryButton', 'hideHelpButton', 'hideFeedbackButton',
    'hideSignInPromo', 'hideFooter',
  ],
  Home: [
    'hideTabs', 'hideFeedNudge', 'hideAllVideos', 'hideShorts', 'hideAds', 'hideFeedShelves', 'hideMixes', 'hideLiveVideos',
    'hideWatchedProgress', 'hideVideoBadges', 'hideThumbnailPreview',
    'videosPerRowAuto', 'videosPerRow',
  ],
  Video: [
    'hideAmbientMode', 'hidePaidPromotion', 'hideWatermark', 'hideInfoCards', 'hideEndscreenCards',
    'hideFullscreenGrid', 'hideMostReplayed', 'hideNextButton', 'hideAutoplayToggle', 'hideMiniplayerButton',
    'hideTheaterButton', 'hideCastButton',
    'hideTitle', 'hideChannelInfo', 'hideSubscribersCount', 'hideJoinButton', 'hideSubscribeButton',
    'hideSubscribedButton', 'hideLikesDislikesButton', 'hideShareButton', 'hideAskButton', 'hideHypeButton',
    'hideShopButton', 'hideSaveButton', 'hideThanksButton', 'hideDownloadButton', 'hideClipButton',
    'hideReportButton', 'hideCollaspedButton',
    'hideDescription', 'hideChapters', 'hideGameAndCategory', 'hideStore',
    'hideComments', 'hideCommentInput', 'hideCommentsAvatars', 'hideCommentBadges', 'hideCommentsReplies',
    'hideLivePremiumChat', 'hideAdPanel', 'hideSuggestedVideos', 'hideSuggestedVideosTabs',
    'hideSuggestedShorts', 'hideSuggestedMixes', 'hideSuggestedLive', 'hideWatchAndPlay', 'hideWatchedProgress',
  ],
  Search: [
    'hideSearchChips', 'hideAds', 'hideShorts', 'hideAiSummaries', 'hideOfficialCards',
    'hidePeopleAlsoSearchFor', 'hideSearchShelves', 'hideChapters', 'hideWatchedProgress',
  ],
  Subscriptions: [
    'hideHeaderControls', 'hideMostRelevant', 'hideShorts', 'hideLiveVideos', 'hideMembersOnly',
    'hideWatchedVideos', 'hideWatchedProgress',
    'videosPerRowAuto', 'videosPerRow',
  ],
  Channel: [
    'hideBanner', 'hideTrailer', 'hideShorts', 'hidePosts', 'hideStore', 'hideWatchedProgress',
    'videosPerRowAuto', 'videosPerRow',
  ],
  Shorts: ['redirectToWatch', 'hideNavArrows', 'hideActionButtons', 'hideOverlayInfo'],
};

const EXPECTED_YT_INDENTED_IDS = {
  Header: ['hideNotificationsBadge'],
  Sidebar: [
    'hideHomeButton', 'hideShortsButton', 'hideSubscriptionsButton',
    'hideAllSubscriptionsButton', 'hideSubscriptionsBadges',
    'hideYouButton', 'hideYourChannelButton', 'hideHistoryButton', 'hidePlaylistsButton',
    'hideWatchLaterButton', 'hideLikedVideosButton', 'hideYourVideosButton', 'hideDownloadsButton',
    'hideClipsButton', 'hideCoursesButton',
    'hideMusicButton', 'hideMoviesButton', 'hideLiveButton', 'hideGamingButton', 'hidePodcastsButton',
    'hidePlayablesButton',
    'hideYoutubePremiumButton', 'hideYoutubeMusicButton', 'hideYoutubeKidsButton', 'hideYoutubeLabsButton',
    'hideMembershipsButton',
    'hideSettingsButton', 'hideReportHistoryButton', 'hideHelpButton', 'hideFeedbackButton',
  ],
};

// Typo-fixed labels from Slice 1 (ids stay unchanged; only display text changes).
const EXPECTED_YT_LABEL_FIXES = {
  yt_header_hideYoutubeLogo: 'Hide YouTube Logo',
  yt_header_hideMircophoneSearchIcon: 'Hide Microphone Search Icon',
  yt_sidebar_hideYoutubePanel: 'Hide YouTube Panel',
  yt_home_hideAllVideos: 'Hide All Videos',
  yt_home_videosPerRowAuto: 'Videos Per Row Auto',
  yt_home_videosPerRow: 'Videos Per Row',
  yt_video_hideCollaspedButton: 'Hide Collapsed Button',
};

function expectedYouTubeFullIds() {
  const keys = [];
  for (const [cat, ids] of Object.entries(EXPECTED_YT_ORDERED_IDS)) {
    for (const id of ids) keys.push(`yt_${cat.toLowerCase()}_${id}`);
  }
  return keys;
}

describe('YouTube ZenMode browser behavior', () => {
  let browser;
  let cdp;

  before(async () => {
    browser = await launchCdpBrowser({ tempPrefix: 'zm-test-' });
    cdp = browser.cdp;
  });

  after(async () => {
    await browser?.close();
  });

  async function withFixturePage(bodyHtml, fn, { injectMainJs = false, css = YT_CSS } = {}) {
    const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
    await cdp.send('Page.enable', {}, sessionId);
    await cdp.send('Runtime.enable', {}, sessionId);

    const startEventIdx = cdp.events.length;

    const { frameTree } = await cdp.send('Page.getFrameTree', {}, sessionId);
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>${css}</style></head><body>${bodyHtml}</body></html>`;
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

    const getExceptions = () =>
      cdp.events
        .slice(startEventIdx)
        .filter((e) => e.sessionId === sessionId && e.method === 'Runtime.exceptionThrown')
        .map((e) => e.params.exceptionDetails.exception?.description || e.params.exceptionDetails.text);

    try {
      await evalPage(VIS_HELPER_JS);
      if (injectMainJs) {
        await cdp.send('Runtime.evaluate', {
          expression: `window.ZenEngine = { init() {}, registerDebugCollector(fn) { this.debugCollector = fn; } };\n${YT_MAIN_JS}`,
          returnByValue: true,
        }, sessionId);
      }
      return await fn({ evalPage, getExceptions, cdp, sessionId });
    } finally {
      await cdp.send('Target.closeTarget', { targetId });
    }
  }

  // Mocked chrome.* + real popup.js against the real popup.html/popup.css fixture.
  async function withPopupPage(fn, { settings = {}, tabUrl = 'https://www.youtube.com/' } = {}) {
    return withFixturePage(popupBodyHtml(), async (ctx) => {
      const { evalPage } = ctx;
      await evalPage(`(() => {
        window.__store = ${JSON.stringify({ zm_settings_youtube: settings })};
        window.__messages = [];
        window.chrome = {
          tabs: {
            query: async () => [{ id: 7, url: ${JSON.stringify(tabUrl)} }],
            sendMessage: (id, msg) => { window.__messages.push(msg); },
          },
          storage: {
            local: {
              get: async (key) => ({ [key]: window.__store[key] }),
              set: async (obj) => { Object.assign(window.__store, obj); },
            },
          },
        };
      })()`);
      // Inject scripts in the same order popup.html loads them.
      await evalPage(SELECTOR_PARSER_JS);
      await evalPage(POPUP_INSPECTOR_CLIENT_JS);
      await evalPage(POPUP_JS);
      return fn(ctx);
    }, { css: POPUP_CSS });
  }

  it('shared vis/isElementVisible helper contract: visible, hidden, hidden ancestor, missing selector, multi-match', async () => {
    await withFixturePage(
      `<div id="plain">text</div>
       <div id="hidden" style="display:none">text</div>
       <div id="outer" style="display:none"><div id="inner">text</div></div>
       <div class="multi" id="m1">a</div><div class="multi" id="m2">b</div>
       <div class="multi" id="m3" style="display:none">c</div>`,
      async ({ evalPage }) => {
        const res = await evalPage(`(() => ({
          visible: vis('#plain'),
          hidden: vis('#hidden'),
          hiddenAncestor: vis('#inner'),
          multiAllVisible: vis('#m1, #m2'),
          multiOneHidden: vis('.multi'),
          elVisible: isElementVisible(document.querySelector('#plain')),
          elHidden: isElementVisible(document.querySelector('#hidden')),
          elHiddenAncestor: isElementVisible(document.querySelector('#inner')),
          elNull: isElementVisible(null),
        }))()`);
        assert.deepEqual(res, {
          visible: true,
          hidden: false,
          hiddenAncestor: false,
          multiAllVisible: true,
          multiOneHidden: false,
          elVisible: true,
          elHidden: false,
          elHiddenAncestor: false,
          elNull: false,
        });
        await assert.rejects(
          () => evalPage(`vis('#no-such-element')`),
          /no elements matched.*#no-such-element/
        );
        await assert.rejects(
          () => evalPage(`!vis('#no-such-element')`),
          /no elements matched.*#no-such-element/
        );
      }
    );
  });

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
                  <ytd-guide-entry-renderer id="entry-yt-memberships"><a href="/channel_memberships">會員資格</a></ytd-guide-entry-renderer>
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
            moreCollapsible: vis('#more-collapsible'),
            ytMusic: vis('#entry-yt-music'),
            ytPremium: vis('#entry-yt-premium'),
            ytMemberships: vis('#entry-yt-memberships'),
            exploreMusic: vis('#entry-explore-music'),
          };
          document.documentElement.removeAttribute('data-zm-yt_sidebar_hideYoutubePanel');

          document.documentElement.setAttribute('data-zm-yt_sidebar_hideExplorePanel', 'true');
          document.documentElement.setAttribute('data-zm-yt_sidebar_hideYoutubePanel', 'true');
          const afterExploreAndYoutube = {
            sec0: vis('#sec-0'),
            home: vis('#entry-home'),
            youCollapsible: vis('#you-collapsible'),
            subsCollapsible: vis('#subs-collapsible'),
            moreCollapsible: vis('#more-collapsible'),
            settingsCollapsible: vis('#settings-collapsible'),
          };
          document.documentElement.removeAttribute('data-zm-yt_sidebar_hideExplorePanel');
          document.documentElement.removeAttribute('data-zm-yt_sidebar_hideYoutubePanel');

          document.documentElement.setAttribute('data-zm-yt_sidebar_hideSettingsPanel', 'true');
          const afterSettings = {
            sec0: vis('#sec-0'),
            home: vis('#entry-home'),
            settingsCollapsible: vis('#settings-collapsible'),
            moreCollapsible: vis('#more-collapsible'),
          };
          document.documentElement.removeAttribute('data-zm-yt_sidebar_hideSettingsPanel');

          return { afterHomePanel, afterYouPanel, afterSubsPanel, afterExplore, afterYoutube, afterExploreAndYoutube, afterSettings };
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
          moreCollapsible: true,
          ytMusic: false,
          ytPremium: false,
          ytMemberships: false,
          exploreMusic: true,
        });
        assert.deepEqual(res.afterExploreAndYoutube, {
          sec0: true,
          home: true,
          youCollapsible: true,
          subsCollapsible: true,
          moreCollapsible: false,
          settingsCollapsible: true,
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

  it('hideYourVideosButton matches Studio /content, /videos, and /feed/my_videos entries', async () => {
    await withFixturePage(
      `<ytd-guide-renderer>
        <div id="sections">
          <ytd-guide-section-renderer id="sec-you">
            <div id="items">
              <ytd-guide-entry-renderer id="entry-studio-content"><a href="https://studio.youtube.com/channel/UCMyChannel/content">Content</a></ytd-guide-entry-renderer>
              <ytd-guide-entry-renderer id="entry-studio-videos"><a href="https://studio.youtube.com/channel/UCMyChannel/videos">Videos</a></ytd-guide-entry-renderer>
              <ytd-guide-entry-renderer id="entry-my-videos"><a href="/feed/my_videos">My videos</a></ytd-guide-entry-renderer>
              <ytd-guide-entry-renderer id="entry-history"><a href="/feed/history">History</a></ytd-guide-entry-renderer>
            </div>
          </ytd-guide-section-renderer>
        </div>
      </ytd-guide-renderer>`,
      async ({ evalPage }) => {
        const res = await evalPage(`(() => {
          document.documentElement.setAttribute('data-zm-yt_sidebar_hideYourVideosButton', 'true');
          const res = {
            studioContent: vis('#entry-studio-content'),
            studioVideos: vis('#entry-studio-videos'),
            myVideos: vis('#entry-my-videos'),
            history: vis('#entry-history'),
          };
          document.documentElement.removeAttribute('data-zm-yt_sidebar_hideYourVideosButton');
          return res;
        })()`);
        assert.deepEqual(res, {
          studioContent: false,
          studioVideos: false,
          myVideos: false,
          history: true,
        });
      }
    );
  });

  it('hideYoutubePanel unified rule never hides Your Videos (Studio) inside the You collapsible', async () => {
    await withFixturePage(
      `<ytd-guide-renderer>
        <div id="sections">
          <ytd-guide-section-renderer id="sec-0">
            <div id="items">
              <ytd-guide-entry-renderer id="entry-home"><a href="/">Home</a></ytd-guide-entry-renderer>
              <ytd-guide-collapsible-section-entry-renderer id="you-collapsible">
                <div id="header"><ytd-guide-entry-renderer><a href="/feed/you">You</a></ytd-guide-entry-renderer></div>
                <div id="section-items-wrapper">
                  <ytd-guide-entry-renderer id="you-studio"><a href="https://studio.youtube.com/channel/UCMyChannel/videos">Your videos</a></ytd-guide-entry-renderer>
                </div>
              </ytd-guide-collapsible-section-entry-renderer>
              <ytd-guide-collapsible-section-entry-renderer id="more-collapsible">
                <div id="header"><ytd-guide-entry-renderer><a>More</a></ytd-guide-entry-renderer></div>
                <div id="section-items-wrapper">
                  <ytd-guide-entry-renderer id="more-studio"><a href="https://studio.youtube.com/channel/UCMyChannel/videos">YouTube Studio</a></ytd-guide-entry-renderer>
                  <ytd-guide-entry-renderer id="more-memberships"><a href="/channel_memberships">Memberships</a></ytd-guide-entry-renderer>
                </div>
              </ytd-guide-collapsible-section-entry-renderer>
            </div>
          </ytd-guide-section-renderer>
        </div>
      </ytd-guide-renderer>`,
      async ({ evalPage }) => {
        const res = await evalPage(`(() => {
          document.documentElement.setAttribute('data-zm-yt_sidebar_hideYoutubePanel', 'true');
          const res = {
            home: vis('#entry-home'),
            youCollapsible: vis('#you-collapsible'),
            youStudio: vis('#you-studio'),
            moreCollapsible: vis('#more-collapsible'),
            moreStudio: vis('#more-studio'),
            moreMemberships: vis('#more-memberships'),
          };
          document.documentElement.removeAttribute('data-zm-yt_sidebar_hideYoutubePanel');
          return res;
        })()`);
        assert.deepEqual(res, {
          home: true,
          youCollapsible: true,
          youStudio: true,
          moreCollapsible: true,
          moreStudio: false,
          moreMemberships: false,
        });
      }
    );
  });

  it('hideExplorePanel hides classic and unified Explore channels (incl. Sports/News/Fashion/Shopping) but never You-section Courses', async () => {
    await withFixturePage(
      `<ytd-guide-renderer>
        <div id="sections">
          <ytd-guide-section-renderer id="sec-classic-sports">
            <div id="items"><ytd-guide-entry-renderer><a href="/channel/UCEgdi0XIXXZ-qJOFPf4JSKw">Sports</a></ytd-guide-entry-renderer></div>
          </ytd-guide-section-renderer>
          <ytd-guide-section-renderer id="sec-classic-news">
            <div id="items"><ytd-guide-entry-renderer><a href="/channel/UCYfdidRxbB8Qhf0Nx7ioOYw">News</a></ytd-guide-entry-renderer></div>
          </ytd-guide-section-renderer>
          <ytd-guide-section-renderer id="sec-classic-fashion">
            <div id="items"><ytd-guide-entry-renderer><a href="/channel/UCrpQ4p1Ql_hG8rKXIKM1MOQ">Fashion and Beauty</a></ytd-guide-entry-renderer></div>
          </ytd-guide-section-renderer>
          <ytd-guide-section-renderer id="sec-classic-shopping">
            <div id="items"><ytd-guide-entry-renderer><a href="/channel/UCkYQyvc_i9hXEo4xic9Hh2g">Shopping</a></ytd-guide-entry-renderer></div>
          </ytd-guide-section-renderer>
          <ytd-guide-section-renderer id="sec-0">
            <div id="items">
              <ytd-guide-entry-renderer id="entry-home"><a href="/">Home</a></ytd-guide-entry-renderer>
              <ytd-guide-collapsible-section-entry-renderer id="you-collapsible">
                <div id="header"><ytd-guide-entry-renderer><a href="/feed/you">You</a></ytd-guide-entry-renderer></div>
                <div id="section-items-wrapper">
                  <ytd-guide-entry-renderer id="you-courses"><a href="/feed/courses">Courses</a></ytd-guide-entry-renderer>
                </div>
              </ytd-guide-collapsible-section-entry-renderer>
              <ytd-guide-collapsible-section-entry-renderer id="explore-collapsible">
                <div id="header"><ytd-guide-entry-renderer><a>Explore</a></ytd-guide-entry-renderer></div>
                <div id="section-items-wrapper">
                  <ytd-guide-entry-renderer id="ex-sports"><a href="/channel/UCEgdi0XIXXZ-qJOFPf4JSKw">Sports</a></ytd-guide-entry-renderer>
                  <ytd-guide-entry-renderer id="ex-courses"><a href="/feed/courses">Courses</a></ytd-guide-entry-renderer>
                  <ytd-guide-entry-renderer id="ex-gaming"><a href="/gaming">Gaming</a></ytd-guide-entry-renderer>
                </div>
              </ytd-guide-collapsible-section-entry-renderer>
            </div>
          </ytd-guide-section-renderer>
        </div>
      </ytd-guide-renderer>`,
      async ({ evalPage }) => {
        const res = await evalPage(`(() => {
          document.documentElement.setAttribute('data-zm-yt_sidebar_hideExplorePanel', 'true');
          const res = {
            classicSports: vis('#sec-classic-sports'),
            classicNews: vis('#sec-classic-news'),
            classicFashion: vis('#sec-classic-fashion'),
            classicShopping: vis('#sec-classic-shopping'),
            home: vis('#entry-home'),
            youCollapsible: vis('#you-collapsible'),
            youCourses: vis('#you-courses'),
            exSports: vis('#ex-sports'),
            exCourses: vis('#ex-courses'),
            exGaming: vis('#ex-gaming'),
          };
          document.documentElement.removeAttribute('data-zm-yt_sidebar_hideExplorePanel');
          return res;
        })()`);
        assert.deepEqual(res, {
          classicSports: false,
          classicNews: false,
          classicFashion: false,
          classicShopping: false,
          home: true,
          youCollapsible: true,
          youCourses: true,
          exSports: false,
          exCourses: false,
          exGaming: false,
        });
      }
    );
  });

  it('Explore + YouTube dual toggle hides the combined More collapsible AND the mini-guide More button', async () => {
    await withFixturePage(
      `<ytd-guide-renderer>
        <div id="sections">
          <ytd-guide-section-renderer id="sec-0">
            <div id="items">
              <ytd-guide-entry-renderer id="entry-home"><a href="/">Home</a></ytd-guide-entry-renderer>
              <ytd-guide-collapsible-section-entry-renderer id="you-collapsible">
                <div id="header"><ytd-guide-entry-renderer><a href="/feed/you">You</a></ytd-guide-entry-renderer></div>
              </ytd-guide-collapsible-section-entry-renderer>
              <ytd-guide-collapsible-section-entry-renderer id="subs-collapsible">
                <div id="header"><ytd-guide-entry-renderer><a href="/feed/subscriptions">Subscriptions</a></ytd-guide-entry-renderer></div>
                <div id="section-items-wrapper">
                  <ytd-guide-entry-renderer><a href="/feed/channels">All</a></ytd-guide-entry-renderer>
                </div>
              </ytd-guide-collapsible-section-entry-renderer>
              <ytd-guide-collapsible-section-entry-renderer id="more-collapsible">
                <div id="header"><ytd-guide-entry-renderer><a>More</a></ytd-guide-entry-renderer></div>
                <div id="section-items-wrapper">
                  <ytd-guide-entry-renderer><a href="https://music.youtube.com/">YouTube Music</a></ytd-guide-entry-renderer>
                  <ytd-guide-entry-renderer><a href="/premium">Premium</a></ytd-guide-entry-renderer>
                  <ytd-guide-entry-renderer><a href="/channel_memberships">Memberships</a></ytd-guide-entry-renderer>
                  <ytd-guide-entry-renderer><a href="/channel/UC-9-kyTW8ZkZNDHQJ6FgpwQ">Music</a></ytd-guide-entry-renderer>
                </div>
              </ytd-guide-collapsible-section-entry-renderer>
              <ytd-guide-collapsible-section-entry-renderer id="settings-collapsible">
                <div id="header"><ytd-guide-entry-renderer><a href="/account">Settings</a></ytd-guide-entry-renderer></div>
              </ytd-guide-collapsible-section-entry-renderer>
            </div>
          </ytd-guide-section-renderer>
        </div>
      </ytd-guide-renderer>
      <ytd-mini-guide-renderer>
        <ytd-mini-guide-entry-renderer id="mg-home"><a href="/"><svg><path d="M4 8l8-6 8 6v11a1 1 0 01-1 1h-5v-6h-4v6H5a1 1 0 01-1-1V8z"></path></svg></a></ytd-mini-guide-entry-renderer>
        <ytd-mini-guide-entry-renderer id="mg-more"><a><svg><path d="M6 10a2 2 0 100 4h12a2 2 0 100-4H6z"></path></svg></a></ytd-mini-guide-entry-renderer>
      </ytd-mini-guide-renderer>`,
      async ({ evalPage }) => {
        const res = await evalPage(`(() => {
          document.documentElement.setAttribute('data-zm-yt_sidebar_hideExplorePanel', 'true');
          document.documentElement.setAttribute('data-zm-yt_sidebar_hideYoutubePanel', 'true');
          const res = {
            home: vis('#entry-home'),
            youCollapsible: vis('#you-collapsible'),
            subsCollapsible: vis('#subs-collapsible'),
            moreCollapsible: vis('#more-collapsible'),
            settingsCollapsible: vis('#settings-collapsible'),
            mgHome: vis('#mg-home'),
            mgMore: vis('#mg-more'),
          };
          document.documentElement.removeAttribute('data-zm-yt_sidebar_hideExplorePanel');
          document.documentElement.removeAttribute('data-zm-yt_sidebar_hideYoutubePanel');
          return res;
        })()`);
        assert.deepEqual(res, {
          home: true,
          youCollapsible: true,
          subsCollapsible: true,
          moreCollapsible: false,
          settingsCollapsible: true,
          mgHome: true,
          mgMore: false,
        });
      }
    );
  });

  it('hideHomeButton and hideHomePanel never hide the mini-guide More button when its href resolves to /', async () => {
    await withFixturePage(
      `<ytd-mini-guide-renderer>
        <ytd-mini-guide-entry-renderer id="mg-home"><a href="/"><svg><path d="M4 8l8-6 8 6v11a1 1 0 01-1 1h-5v-6h-4v6H5a1 1 0 01-1-1V8z"></path></svg></a></ytd-mini-guide-entry-renderer>
        <ytd-mini-guide-entry-renderer id="mg-more"><a href="/"><svg><path d="M6 10a2 2 0 100 4h12a2 2 0 100-4H6z"></path></svg></a></ytd-mini-guide-entry-renderer>
        <ytd-mini-guide-entry-renderer id="mg-subs"><a href="/feed/subscriptions"><svg><path d="M10 3v18"></path></svg></a></ytd-mini-guide-entry-renderer>
      </ytd-mini-guide-renderer>`,
      async ({ evalPage }) => {
        const res = await evalPage(`(() => {
          document.documentElement.setAttribute('data-zm-yt_sidebar_hideHomeButton', 'true');
          const afterHomeButton = {
            home: vis('#mg-home'),
            more: vis('#mg-more'),
            subs: vis('#mg-subs'),
          };
          document.documentElement.removeAttribute('data-zm-yt_sidebar_hideHomeButton');

          document.documentElement.setAttribute('data-zm-yt_sidebar_hideHomePanel', 'true');
          const afterHomePanel = {
            home: vis('#mg-home'),
            more: vis('#mg-more'),
            subs: vis('#mg-subs'),
          };
          document.documentElement.removeAttribute('data-zm-yt_sidebar_hideHomePanel');

          return { afterHomeButton, afterHomePanel };
        })()`);
        assert.deepEqual(res.afterHomeButton, { home: false, more: true, subs: true });
        assert.deepEqual(res.afterHomePanel, { home: false, more: true, subs: false });
      }
    );
  });

  it('hideShortsButton hides mini-guide Shorts via title and SVG path fallbacks', async () => {
    await withFixturePage(
      `<ytd-mini-guide-renderer>
        <ytd-mini-guide-entry-renderer id="mg-title"><a title="Shorts" href="/feed/xyz"><svg><path d="M4 4h16v16H4z"></path></svg></a></ytd-mini-guide-entry-renderer>
        <ytd-mini-guide-entry-renderer id="mg-svg"><a href="/feed/abc"><svg><path d="m13.467 1.19l-9.19 5.31a1 1 0 00-.5.87v9.26a1 1 0 00.5.87l9.19 5.31"></path></svg></a></ytd-mini-guide-entry-renderer>
        <ytd-mini-guide-entry-renderer id="mg-home"><a href="/"><svg><path d="M4 8l8-6 8 6z"></path></svg></a></ytd-mini-guide-entry-renderer>
      </ytd-mini-guide-renderer>`,
      async ({ evalPage }) => {
        const res = await evalPage(`(() => {
          document.documentElement.setAttribute('data-zm-yt_sidebar_hideShortsButton', 'true');
          const res = {
            titleFallback: vis('#mg-title'),
            svgFallback: vis('#mg-svg'),
            home: vis('#mg-home'),
          };
          document.documentElement.removeAttribute('data-zm-yt_sidebar_hideShortsButton');
          return res;
        })()`);
        assert.deepEqual(res, { titleFallback: false, svgFallback: false, home: true });
      }
    );
  });

  it('hideSubscriptionsButton hides the collapsible Subscriptions header like hideYouButton', async () => {
    await withFixturePage(
      `<ytd-guide-renderer>
        <div id="sections">
          <ytd-guide-section-renderer id="sec-0">
            <div id="items">
              <ytd-guide-collapsible-section-entry-renderer id="subs-collapsible">
                <div id="header"><ytd-guide-entry-renderer id="subs-header-entry"><a href="/feed/subscriptions">Subscriptions</a></ytd-guide-entry-renderer></div>
                <div id="section-items-wrapper">
                  <ytd-guide-entry-renderer id="subs-channel"><a href="/@veritasium">Veritasium</a></ytd-guide-entry-renderer>
                </div>
              </ytd-guide-collapsible-section-entry-renderer>
              <ytd-guide-collapsible-section-entry-renderer id="you-collapsible">
                <div id="header"><ytd-guide-entry-renderer id="you-header-entry"><a href="/feed/you">You</a></ytd-guide-entry-renderer></div>
              </ytd-guide-collapsible-section-entry-renderer>
            </div>
          </ytd-guide-section-renderer>
        </div>
      </ytd-guide-renderer>
      <ytd-mini-guide-renderer>
        <ytd-mini-guide-entry-renderer id="mg-subs"><a href="/feed/subscriptions"><svg><path d="M10 3v18"></path></svg></a></ytd-mini-guide-entry-renderer>
      </ytd-mini-guide-renderer>`,
      async ({ evalPage }) => {
        const res = await evalPage(`(() => {
          document.documentElement.setAttribute('data-zm-yt_sidebar_hideSubscriptionsButton', 'true');
          const res = {
            subsHeader: vis('#subs-header-entry'),
            subsChannel: vis('#subs-channel'),
            youHeader: vis('#you-header-entry'),
            mgSubs: vis('#mg-subs'),
          };
          document.documentElement.removeAttribute('data-zm-yt_sidebar_hideSubscriptionsButton');
          return res;
        })()`);
        assert.deepEqual(res, {
          subsHeader: false,
          subsChannel: true,
          youHeader: true,
          mgSubs: false,
        });
      }
    );
  });

  it('home chip bar, in-feed ad renderers, and single Shorts items hide on Home, Search, and Subscriptions without touching regular items', async () => {
    await withFixturePage(
      `<ytd-browse page-subtype="home">
        <div id="primary">
          <chip-bar-view-model id="home-chip-bar"></chip-bar-view-model>
          <ytd-rich-grid-renderer>
            <div id="contents">
              <ytd-rich-item-renderer id="home-short-item"><a href="/shorts/short1">Short</a></ytd-rich-item-renderer>
              <ytd-rich-item-renderer id="home-regular-item"><a href="/watch?v=abc">Regular</a></ytd-rich-item-renderer>
              <ytd-in-feed-ad-layout-renderer id="home-ad-layout"></ytd-in-feed-ad-layout-renderer>
              <ytd-promoted-sparkles-web-renderer id="home-sparkles"></ytd-promoted-sparkles-web-renderer>
              <ytd-banner-promo-renderer id="home-banner-promo"></ytd-banner-promo-renderer>
              <ytd-statement-banner-renderer id="home-statement"></ytd-statement-banner-renderer>
            </div>
          </ytd-rich-grid-renderer>
        </div>
      </ytd-browse>
      <ytd-search>
        <ytd-item-section-renderer>
          <ytd-video-renderer id="search-short-video"><a href="/shorts/short2">Short video</a></ytd-video-renderer>
          <ytd-video-renderer id="search-regular-video"><a href="/watch?v=def">Regular video</a></ytd-video-renderer>
        </ytd-item-section-renderer>
      </ytd-search>
      <ytd-browse page-subtype="subscriptions">
        <div id="contents">
          <ytd-rich-item-renderer id="subs-short-item"><a href="/shorts/short4">Short</a></ytd-rich-item-renderer>
          <ytd-rich-item-renderer id="subs-regular-item"><a href="/watch?v=jkl">Regular</a></ytd-rich-item-renderer>
        </div>
      </ytd-browse>`,
      async ({ evalPage }) => {
        const res = await evalPage(`(() => {
          const toggle = (attr, fn) => {
            document.documentElement.setAttribute(attr, 'true');
            const out = fn();
            document.documentElement.removeAttribute(attr);
            return out;
          };
          return {
            tabs: toggle('data-zm-yt_home_hideTabs', () => vis('#home-chip-bar')),
            ads: toggle('data-zm-yt_home_hideAds', () => ({
              adLayout: vis('#home-ad-layout'),
              sparkles: vis('#home-sparkles'),
              bannerPromo: vis('#home-banner-promo'),
              statement: vis('#home-statement'),
            })),
            homeShorts: toggle('data-zm-yt_home_hideShorts', () => ({
              shortItem: vis('#home-short-item'),
              regularItem: vis('#home-regular-item'),
            })),
            searchShorts: toggle('data-zm-yt_search_hideShorts', () => ({
              shortVideo: vis('#search-short-video'),
              regularVideo: vis('#search-regular-video'),
            })),
            subsShorts: toggle('data-zm-yt_subscriptions_hideShorts', () => ({
              shortItem: vis('#subs-short-item'),
              regularItem: vis('#subs-regular-item'),
            })),
          };
        })()`);

        assert.equal(res.tabs, false);
        assert.deepEqual(res.ads, { adLayout: false, sparkles: false, bannerPromo: false, statement: false });
        assert.deepEqual(res.homeShorts, { shortItem: false, regularItem: true });
        assert.deepEqual(res.searchShorts, { shortVideo: false, regularVideo: true });
        assert.deepEqual(res.subsShorts, { shortItem: false, regularItem: true });
      }
    );
  });

  it('P2 home options hideWatchedProgress and hideFeedShelves hide their targets without bleeding into Channel pages or hiding Shorts/Ads shelves', async () => {
    await withFixturePage(
      `<ytd-browse page-subtype="home">
        <div id="primary">
          <ytd-rich-grid-renderer>
            <div id="contents">
              <ytd-rich-item-renderer id="home-progress-item">
                <yt-thumbnail-overlay-progress-bar-view-model id="progress-vm"></yt-thumbnail-overlay-progress-bar-view-model>
                <ytd-thumbnail-overlay-resume-playback-renderer id="progress-renderer"></ytd-thumbnail-overlay-resume-playback-renderer>
              </ytd-rich-item-renderer>
              <ytd-rich-item-renderer id="regular-item"><yt-thumbnail-view-model id="regular-thumb"></yt-thumbnail-view-model></ytd-rich-item-renderer>
              <ytd-rich-section-renderer id="shelf-section">
                <ytd-rich-shelf-renderer id="shelf-not-shorts"><a href="/watch?v=shelf1">Breaking news shelf</a></ytd-rich-shelf-renderer>
              </ytd-rich-section-renderer>
              <ytd-rich-section-renderer id="gridshelf-section">
                <grid-shelf-view-model id="grid-shelf"><a href="/watch?v=grid1">Grid shelf</a></grid-shelf-view-model>
              </ytd-rich-section-renderer>
              <ytd-rich-section-renderer id="shorts-section">
                <ytd-rich-shelf-renderer is-shorts id="shelf-shorts"><a href="/shorts/short9">Shorts shelf</a></ytd-rich-shelf-renderer>
              </ytd-rich-section-renderer>
              <ytd-rich-section-renderer id="ad-section">
                <ytd-ad-slot-renderer id="ad-slot"></ytd-ad-slot-renderer>
              </ytd-rich-section-renderer>
            </div>
          </ytd-rich-grid-renderer>
        </div>
      </ytd-browse>
      <ytd-browse page-subtype="channels">
        <ytd-rich-item-renderer>
          <yt-thumbnail-overlay-progress-bar-view-model id="channel-progress-vm"></yt-thumbnail-overlay-progress-bar-view-model>
        </ytd-rich-item-renderer>
        <ytd-rich-section-renderer id="channel-shelf-section">
          <ytd-rich-shelf-renderer><a href="/watch?v=ch1">Channel shelf</a></ytd-rich-shelf-renderer>
        </ytd-rich-section-renderer>
      </ytd-browse>
      <ytd-browse page-subtype="subscriptions">
        <ytd-rich-item-renderer>
          <ytd-thumbnail-overlay-resume-playback-renderer id="subs-progress-renderer"></ytd-thumbnail-overlay-resume-playback-renderer>
        </ytd-rich-item-renderer>
        <ytd-rich-section-renderer id="subs-most-relevant-section">
          <ytd-rich-shelf-renderer><a href="/watch?v=sub1">Most relevant</a></ytd-rich-shelf-renderer>
        </ytd-rich-section-renderer>
      </ytd-browse>`,
      async ({ evalPage }) => {
        const res = await evalPage(`(() => {
          const toggle = (attr, fn) => {
            document.documentElement.setAttribute(attr, 'true');
            const out = fn();
            document.documentElement.removeAttribute(attr);
            return out;
          };
          return {
            watchedProgress: toggle('data-zm-yt_home_hideWatchedProgress', () => ({
              progressVm: vis('#progress-vm'),
              progressRenderer: vis('#progress-renderer'),
              regularItemVisible: vis('#regular-thumb'),
              channelProgressPreserved: vis('#channel-progress-vm'),
              subsProgressPreserved: vis('#subs-progress-renderer'),
            })),
            feedShelves: toggle('data-zm-yt_home_hideFeedShelves', () => ({
              shelfSection: vis('#shelf-section'),
              gridShelfSection: vis('#gridshelf-section'),
              shortsSection: vis('#shorts-section'),
              adSection: vis('#ad-section'),
              channelShelfPreserved: vis('#channel-shelf-section'),
              subsShelfPreserved: vis('#subs-most-relevant-section'),
            })),
          };
        })()`);

        assert.deepEqual(res.watchedProgress, {
          progressVm: false,
          progressRenderer: false,
          regularItemVisible: true,
          channelProgressPreserved: true,
          subsProgressPreserved: true,
        });
        assert.deepEqual(res.feedShelves, {
          shelfSection: false,
          gridShelfSection: false,
          shortsSection: true,
          adSection: true,
          channelShelfPreserved: true,
          subsShelfPreserved: true,
        });
      }
    );
  });

  it('HM hideMixes hides Mixes/Radio playlist items in every DOM variant without bleeding into Channel or Subscriptions pages', async () => {
    await withFixturePage(
      `<ytd-browse page-subtype="home">
        <ytd-rich-grid-renderer id="home-grid">
          <div id="contents">
            <ytd-rich-item-renderer id="mix-list-amp"><a href="/watch?v=abc&amp;list=RDCLAK5uy_1"></a></ytd-rich-item-renderer>
            <ytd-rich-item-renderer id="mix-list-q"><a href="/playlist?list=RDabc"></a></ytd-rich-item-renderer>
            <ytd-rich-item-renderer id="mix-radio"><a href="/watch?v=abc&amp;start_radio=1"></a></ytd-rich-item-renderer>
            <ytd-rich-item-renderer id="mix-collection"><yt-collection-thumbnail-view-model></yt-collection-thumbnail-view-model></ytd-rich-item-renderer>
            <ytd-rich-item-renderer id="regular-home"><a href="/watch?v=xyz"></a></ytd-rich-item-renderer>
          </div>
        </ytd-rich-grid-renderer>
      </ytd-browse>
      <ytd-browse page-subtype="channels">
        <ytd-rich-item-renderer id="chan-mix"><a href="/watch?v=c1&amp;list=RDc1"></a></ytd-rich-item-renderer>
        <ytd-rich-item-renderer id="chan-collection"><yt-collection-thumbnail-view-model></yt-collection-thumbnail-view-model></ytd-rich-item-renderer>
      </ytd-browse>
      <ytd-browse page-subtype="subscriptions">
        <ytd-rich-item-renderer id="subs-mix"><a href="/watch?v=s1&amp;start_radio=1"></a></ytd-rich-item-renderer>
        <ytd-rich-item-renderer id="subs-collection"><yt-collection-thumbnail-view-model></yt-collection-thumbnail-view-model></ytd-rich-item-renderer>
      </ytd-browse>`,
      async ({ evalPage }) => {
        const res = await evalPage(`(() => {
          const targets = ['#mix-list-amp', '#mix-list-q', '#mix-radio', '#mix-collection', '#regular-home',
            '#chan-mix', '#chan-collection', '#subs-mix', '#subs-collection'];
          const baseline = Object.fromEntries(targets.map((t) => [t, vis(t)]));
          document.documentElement.setAttribute('data-zm-yt_home_hideMixes', 'true');
          const toggled = Object.fromEntries(targets.map((t) => [t, vis(t)]));
          document.documentElement.removeAttribute('data-zm-yt_home_hideMixes');
          const restored = Object.fromEntries(targets.map((t) => [t, vis(t)]));
          return { baseline, toggled, restored };
        })()`);

        // Baseline: everything visible before the toggle
        assert.deepEqual(Object.values(res.baseline), Array(9).fill(true));
        // Toggled: all four Mix variants hidden on Home; regular Home item and
        // identical items on Channel/Subscriptions pages preserved
        assert.deepEqual(res.toggled, {
          '#mix-list-amp': false,
          '#mix-list-q': false,
          '#mix-radio': false,
          '#mix-collection': false,
          '#regular-home': true,
          '#chan-mix': true,
          '#chan-collection': true,
          '#subs-mix': true,
          '#subs-collection': true,
        });
        // Restored: removing the attribute brings every item back
        assert.deepEqual(Object.values(res.restored), Array(9).fill(true));
      }
    );
  });

  it('HM hideLiveVideos hides Live/Upcoming items across camelCase, kebab-case and classic Polymer badge variants without bleeding into other pages', async () => {
    await withFixturePage(
      `<ytd-browse page-subtype="home">
        <ytd-rich-grid-renderer id="home-grid">
          <div id="contents">
            <ytd-rich-item-renderer id="live-kebab"><yt-badge-shape class="yt-badge-shape--live"></yt-badge-shape></ytd-rich-item-renderer>
            <ytd-rich-item-renderer id="live-kebab-thumb"><yt-badge-shape class="yt-badge-shape--thumbnail-live"></yt-badge-shape></ytd-rich-item-renderer>
            <ytd-rich-item-renderer id="live-camel"><yt-badge-shape class="ytBadgeShapeLive"></yt-badge-shape></ytd-rich-item-renderer>
            <ytd-rich-item-renderer id="live-camel-thumb"><yt-badge-shape class="ytBadgeShapeThumbnailLive"></yt-badge-shape></ytd-rich-item-renderer>
            <ytd-rich-item-renderer id="upcoming-kebab"><yt-badge-shape class="yt-badge-shape--upcoming"></yt-badge-shape></ytd-rich-item-renderer>
            <ytd-rich-item-renderer id="upcoming-camel"><yt-badge-shape class="ytBadgeShapeThumbnailUpcoming"></yt-badge-shape></ytd-rich-item-renderer>
            <ytd-rich-item-renderer id="live-classic-alt"><span class="badge-style-type-live-now-alternate"></span></ytd-rich-item-renderer>
            <ytd-rich-item-renderer id="live-classic"><span class="badge-style-type-live-now"></span></ytd-rich-item-renderer>
            <ytd-rich-item-renderer id="overlay-live"><ytd-thumbnail><ytd-thumbnail-overlay-time-status-renderer overlay-style="LIVE"></ytd-thumbnail-overlay-time-status-renderer></ytd-thumbnail></ytd-rich-item-renderer>
            <ytd-rich-item-renderer id="overlay-upcoming"><ytd-thumbnail><ytd-thumbnail-overlay-time-status-renderer overlay-style="UPCOMING"></ytd-thumbnail-overlay-time-status-renderer></ytd-thumbnail></ytd-rich-item-renderer>
            <ytd-rich-item-renderer id="regular-home"><yt-thumbnail-badge-view-model>12:34</yt-thumbnail-badge-view-model></ytd-rich-item-renderer>
          </div>
        </ytd-rich-grid-renderer>
      </ytd-browse>
      <ytd-browse page-subtype="channels">
        <ytd-rich-item-renderer id="chan-live"><yt-badge-shape class="yt-badge-shape--live"></yt-badge-shape></ytd-rich-item-renderer>
      </ytd-browse>
      <ytd-browse page-subtype="subscriptions">
        <ytd-rich-item-renderer id="subs-live"><ytd-thumbnail-overlay-time-status-renderer overlay-style="LIVE"></ytd-thumbnail-overlay-time-status-renderer></ytd-rich-item-renderer>
      </ytd-browse>`,
      async ({ evalPage }) => {
        const res = await evalPage(`(() => {
          const targets = ['#live-kebab', '#live-kebab-thumb', '#live-camel', '#live-camel-thumb',
            '#upcoming-kebab', '#upcoming-camel', '#live-classic-alt', '#live-classic',
            '#overlay-live', '#overlay-upcoming', '#regular-home', '#chan-live', '#subs-live'];
          const baseline = Object.fromEntries(targets.map((t) => [t, vis(t)]));
          document.documentElement.setAttribute('data-zm-yt_home_hideLiveVideos', 'true');
          const toggled = Object.fromEntries(targets.map((t) => [t, vis(t)]));
          document.documentElement.removeAttribute('data-zm-yt_home_hideLiveVideos');
          const restored = Object.fromEntries(targets.map((t) => [t, vis(t)]));
          return { baseline, toggled, restored };
        })()`);

        assert.deepEqual(Object.values(res.baseline), Array(13).fill(true));
        const liveIds = ['#live-kebab', '#live-kebab-thumb', '#live-camel', '#live-camel-thumb',
          '#upcoming-kebab', '#upcoming-camel', '#live-classic-alt', '#live-classic',
          '#overlay-live', '#overlay-upcoming'];
        for (const id of liveIds) {
          assert.equal(res.toggled[id], false, `expected ${id} hidden when hideLiveVideos is on`);
          assert.equal(res.restored[id], true, `expected ${id} visible again after toggle off`);
        }
        // Non-live Home item and identical live items on Channel/Subscriptions are preserved
        assert.equal(res.toggled['#regular-home'], true);
        assert.equal(res.toggled['#chan-live'], true);
        assert.equal(res.toggled['#subs-live'], true);
        assert.deepEqual(Object.values(res.restored), Array(13).fill(true));
      }
    );
  });

  it('HM hideVideoBadges hides promotional/status card chips while preserving duration, Shorts and verified-channel badges', async () => {
    await withFixturePage(
      `<ytd-browse page-subtype="home">
        <ytd-rich-grid-renderer id="home-grid">
          <div id="contents">
            <ytd-rich-item-renderer id="card-lockup">
              <yt-lockup-metadata-view-model><yt-badge-view-model id="badge-lockup">Featured</yt-badge-view-model></yt-lockup-metadata-view-model>
            </ytd-rich-item-renderer>
            <ytd-rich-item-renderer id="card-content-meta">
              <yt-content-metadata-view-model><yt-badge-view-model id="badge-content-meta">Members-only</yt-badge-view-model></yt-content-metadata-view-model>
            </ytd-rich-item-renderer>
            <ytd-rich-item-renderer id="card-details">
              <div id="details"><yt-badge-view-model id="badge-details">New</yt-badge-view-model></div>
            </ytd-rich-item-renderer>
            <ytd-rich-item-renderer id="card-meta">
              <div id="meta"><ytd-badge-supported-renderer id="badge-meta"></ytd-badge-supported-renderer></div>
            </ytd-rich-item-renderer>
            <ytd-rich-item-renderer id="card-details-plain">
              <div id="details"><ytd-badge-supported-renderer id="badge-details-plain"></ytd-badge-supported-renderer></div>
            </ytd-rich-item-renderer>
            <ytd-rich-item-renderer id="keep-duration">
              <yt-thumbnail-badge-view-model id="badge-duration">12:34</yt-thumbnail-badge-view-model>
            </ytd-rich-item-renderer>
            <ytd-rich-item-renderer id="keep-shorts">
              <ytm-shorts-lockup-view-model><yt-badge-view-model id="badge-shorts">Shorts</yt-badge-view-model></ytm-shorts-lockup-view-model>
            </ytd-rich-item-renderer>
            <ytd-rich-item-renderer id="keep-verified">
              <div id="details"><ytd-channel-name><ytd-badge-supported-renderer class="ytd-channel-name" id="badge-verified"><span class="badge-style-type-verified"></span></ytd-badge-supported-renderer></ytd-channel-name></div>
            </ytd-rich-item-renderer>
            <ytd-rich-item-renderer id="keep-verified-artist">
              <div id="details"><ytd-channel-name><ytd-badge-supported-renderer id="badge-verified-artist"><span class="badge-style-type-verified-artist"></span></ytd-badge-supported-renderer></ytd-channel-name></div>
            </ytd-rich-item-renderer>
          </div>
        </ytd-rich-grid-renderer>
      </ytd-browse>
      <ytd-browse page-subtype="channels">
        <ytd-rich-item-renderer id="chan-card">
          <div id="details"><yt-badge-view-model id="chan-badge-details">Featured</yt-badge-view-model></div>
          <yt-thumbnail-badge-view-model id="chan-badge-duration">8:00</yt-thumbnail-badge-view-model>
        </ytd-rich-item-renderer>
      </ytd-browse>`,
      async ({ evalPage }) => {
        const res = await evalPage(`(() => {
          const targets = ['#badge-lockup', '#badge-content-meta', '#badge-details', '#badge-meta',
            '#badge-details-plain', '#badge-duration', '#badge-shorts', '#badge-verified',
            '#badge-verified-artist', '#chan-badge-details', '#chan-badge-duration'];
          const baseline = Object.fromEntries(targets.map((t) => [t, vis(t)]));
          document.documentElement.setAttribute('data-zm-yt_home_hideVideoBadges', 'true');
          const toggled = Object.fromEntries(targets.map((t) => [t, vis(t)]));
          document.documentElement.removeAttribute('data-zm-yt_home_hideVideoBadges');
          const restored = Object.fromEntries(targets.map((t) => [t, vis(t)]));
          return { baseline, toggled, restored };
        })()`);

        assert.deepEqual(Object.values(res.baseline), Array(11).fill(true));
        // Hidden: lockup/content-metadata/details chips, #meta and plain #details polymer chips
        for (const id of ['#badge-lockup', '#badge-content-meta', '#badge-details', '#badge-meta', '#badge-details-plain']) {
          assert.equal(res.toggled[id], false, `expected ${id} hidden when hideVideoBadges is on`);
          assert.equal(res.restored[id], true, `expected ${id} visible again after toggle off`);
        }
        // Preserved: thumbnail duration badge, Shorts overlay badge, verified checkmarks (both variants),
        // and everything inside Channel pages
        for (const id of ['#badge-duration', '#badge-shorts', '#badge-verified', '#badge-verified-artist',
          '#chan-badge-details', '#chan-badge-duration']) {
          assert.equal(res.toggled[id], true, `expected ${id} preserved when hideVideoBadges is on`);
        }
        assert.deepEqual(Object.values(res.restored), Array(11).fill(true));
      }
    );
  });

  it('HM hideThumbnailPreview hides app-level and in-card hover previews while keeping hover-overlays, other pages, and restoring preview on SPA navigation', async () => {
    await withFixturePage(
      `<ytd-app>
        <div id="video-preview"><ytd-video-preview id="app-preview"></ytd-video-preview></div>
        <ytd-browse page-subtype="home">
          <ytd-rich-item-renderer id="home-item">
            <ytd-thumbnail id="home-thumb">
              <ytd-moving-thumbnail-renderer id="home-moving"></ytd-moving-thumbnail-renderer>
              <yt-animated-thumbnail-overlay-view-model id="home-animated"></yt-animated-thumbnail-overlay-view-model>
              <div id="mouseover-overlay" style="display:none"></div>
              <div id="hover-overlays"><button id="watch-later">Watch Later</button></div>
            </ytd-thumbnail>
          </ytd-rich-item-renderer>
        </ytd-browse>
        <ytd-browse page-subtype="channels">
          <ytd-rich-item-renderer id="chan-item">
            <ytd-thumbnail id="chan-thumb">
              <ytd-moving-thumbnail-renderer id="chan-moving"></ytd-moving-thumbnail-renderer>
              <yt-animated-thumbnail-overlay-view-model id="chan-animated"></yt-animated-thumbnail-overlay-view-model>
              <div id="chan-mouseover-overlay" style="display:none"></div>
            </ytd-thumbnail>
          </ytd-rich-item-renderer>
        </ytd-browse>
        <ytd-browse page-subtype="subscriptions">
          <ytd-rich-item-renderer id="subs-item">
            <ytd-thumbnail id="subs-thumb">
              <ytd-moving-thumbnail-renderer id="subs-moving"></ytd-moving-thumbnail-renderer>
              <yt-animated-thumbnail-overlay-view-model id="subs-animated"></yt-animated-thumbnail-overlay-view-model>
            </ytd-thumbnail>
          </ytd-rich-item-renderer>
        </ytd-browse>
      </ytd-app>`,
      async ({ evalPage }) => {
        const readStates = () => evalPage(`(() => {
          // Force-show the hidden-by-default overlay containers so visibility reflects only our CSS
          for (const id of ['mouseover-overlay', 'chan-mouseover-overlay']) {
            document.getElementById(id).style.display = '';
          }
          return {
            appPreview: vis('#video-preview'),
            appPreviewVm: vis('#app-preview'),
            homeMoving: vis('#home-moving'),
            homeAnimated: vis('#home-animated'),
            homeMouseover: vis('#mouseover-overlay'),
            watchLater: vis('#watch-later'),
            chanMoving: vis('#chan-moving'),
            chanAnimated: vis('#chan-animated'),
            subsMoving: vis('#subs-moving'),
            subsAnimated: vis('#subs-animated'),
          };
        })()`);

        // Baseline: everything visible with the toggle off
        const baseline = await readStates();
        assert.deepEqual(Object.values(baseline), Array(10).fill(true));

        // Toggle on while Home is the active page
        await evalPage(`document.documentElement.setAttribute('data-zm-yt_home_hideThumbnailPreview', 'true')`);
        const onHome = await readStates();
        assert.deepEqual(onHome, {
          appPreview: false,
          appPreviewVm: false,
          homeMoving: false,
          homeAnimated: false,
          homeMouseover: false,
          // Watch Later hover-overlay button must survive
          watchLater: true,
          // Identical in-card preview elements on Channel/Subscriptions pages preserved
          chanMoving: true,
          chanAnimated: true,
          subsMoving: true,
          subsAnimated: true,
        });

        // SPA navigation: Home gets [hidden] -> app-level preview becomes visible again
        // (in-Home elements are UA-hidden along with the page, so only the app-level
        // preview siblings of ytd-browse are checked here)
        await evalPage(`document.querySelector('ytd-browse[page-subtype="home"]').setAttribute('hidden', '')`);
        const afterNav = await readStates();
        assert.equal(afterNav.appPreview, true, 'app-level #video-preview must reappear when Home is no longer active');
        assert.equal(afterNav.appPreviewVm, true, 'ytd-video-preview must reappear when Home is no longer active');

        // Return to Home and toggle off: everything restores to baseline
        await evalPage(`document.querySelector('ytd-browse[page-subtype="home"]').removeAttribute('hidden')`);
        await evalPage(`document.documentElement.removeAttribute('data-zm-yt_home_hideThumbnailPreview')`);
        const off = await readStates();
        assert.deepEqual(Object.values(off), Array(10).fill(true));
      }
    );
  });

  it('HM hideFeedNudge hides nudge renderers and their wrapper sections without hiding regular sections or bleeding into other pages', async () => {
    await withFixturePage(
      `<ytd-app>
        <ytd-browse page-subtype="home">
          <ytd-rich-section-renderer id="nudge-section">
            <ytd-feed-nudge-renderer id="nudge-1">Subscribe to see better recommendations</ytd-feed-nudge-renderer>
          </ytd-rich-section-renderer>
          <ytd-feed-nudge-renderer id="nudge-bare">Try searching for something</ytd-feed-nudge-renderer>
          <ytd-rich-section-renderer id="regular-section">
            <ytd-rich-shelf-renderer id="regular-shelf"><a href="/watch?v=shelf1">Breaking news</a></ytd-rich-shelf-renderer>
          </ytd-rich-section-renderer>
          <ytd-rich-item-renderer id="regular-item"><a href="/watch?v=v1"></a></ytd-rich-item-renderer>
        </ytd-browse>
        <ytd-browse page-subtype="channels">
          <ytd-rich-section-renderer id="chan-nudge-section">
            <ytd-feed-nudge-renderer id="chan-nudge">Channel nudge</ytd-feed-nudge-renderer>
          </ytd-rich-section-renderer>
        </ytd-browse>
        <ytd-browse page-subtype="subscriptions">
          <ytd-feed-nudge-renderer id="subs-nudge">Subscriptions nudge</ytd-feed-nudge-renderer>
        </ytd-browse>
      </ytd-app>`,
      async ({ evalPage }) => {
        const res = await evalPage(`(() => {
          const targets = ['#nudge-section', '#nudge-1', '#nudge-bare', '#regular-section', '#regular-shelf',
            '#regular-item', '#chan-nudge-section', '#chan-nudge', '#subs-nudge'];
          const baseline = Object.fromEntries(targets.map((t) => [t, vis(t)]));
          document.documentElement.setAttribute('data-zm-yt_home_hideFeedNudge', 'true');
          const toggled = Object.fromEntries(targets.map((t) => [t, vis(t)]));
          document.documentElement.removeAttribute('data-zm-yt_home_hideFeedNudge');
          const restored = Object.fromEntries(targets.map((t) => [t, vis(t)]));
          return { baseline, toggled, restored };
        })()`);

        assert.deepEqual(Object.values(res.baseline), Array(9).fill(true));
        // Hidden: nudge wrapper section, nudge inside it, and the bare nudge
        assert.equal(res.toggled['#nudge-section'], false);
        assert.equal(res.toggled['#nudge-1'], false);
        assert.equal(res.toggled['#nudge-bare'], false);
        // Preserved: regular Home section/shelf/item and identical nudges on Channel/Subscriptions
        assert.equal(res.toggled['#regular-section'], true);
        assert.equal(res.toggled['#regular-shelf'], true);
        assert.equal(res.toggled['#regular-item'], true);
        assert.equal(res.toggled['#chan-nudge-section'], true);
        assert.equal(res.toggled['#chan-nudge'], true);
        assert.equal(res.toggled['#subs-nudge'], true);
        assert.deepEqual(Object.values(res.restored), Array(9).fill(true));
      }
    );
  });

  it('P2 sidebar options hideYourChannelButton and hideSignInPromo hide only You-section targets, and hideAiSummaries stays inside Search', async () => {
    await withFixturePage(
      `<ytd-guide-renderer>
        <div id="sections">
          <ytd-guide-section-renderer id="you-section">
            <div id="header"><a href="/feed/you">You</a></div>
            <div id="items">
              <ytd-guide-entry-renderer id="you-channel"><a href="/@myhandle">My channel</a></ytd-guide-entry-renderer>
              <ytd-guide-entry-renderer id="you-history"><a href="/feed/history">History</a></ytd-guide-entry-renderer>
            </div>
          </ytd-guide-section-renderer>
          <ytd-guide-section-renderer id="subs-section">
            <div id="header"><a href="/feed/subscriptions">Subscriptions</a></div>
            <div id="items">
              <ytd-guide-entry-renderer id="subs-channel-1"><a href="/@subscribed1">Sub 1</a></ytd-guide-entry-renderer>
              <ytd-guide-entry-renderer id="subs-channel-2"><a href="/@subscribed2">Sub 2</a></ytd-guide-entry-renderer>
            </div>
          </ytd-guide-section-renderer>
          <ytd-guide-section-renderer id="unified-section">
            <div id="items"><ytd-guide-entry-renderer id="unified-home"><a href="/">Home</a></ytd-guide-entry-renderer></div>
            <ytd-guide-collapsible-section-entry-renderer id="you-collapsible">
              <div id="header"><a href="/feed/you">You</a></div>
              <div id="section-items-wrapper">
                <ytd-guide-entry-renderer id="you-collab-channel"><a href="/@myhandle2">My channel</a></ytd-guide-entry-renderer>
              </div>
            </ytd-guide-collapsible-section-entry-renderer>
          </ytd-guide-section-renderer>
          <ytd-guide-signin-promo-renderer id="signin-promo"></ytd-guide-signin-promo-renderer>
        </div>
      </ytd-guide-renderer>
      <ytd-search>
        <ytd-video-renderer id="search-ai-video">
          <ytd-expandable-metadata-renderer show-prominent-label has-video-summary id="ai-meta-collapsed">
            <div id="prominent-collapsed-label">Summary</div>
            <video-summary-content-view-model></video-summary-content-view-model>
          </ytd-expandable-metadata-renderer>
        </ytd-video-renderer>
        <ytd-video-renderer id="search-ai-video-2">
          <ytd-expandable-metadata-renderer is-ai-summary id="ai-meta-flag"></ytd-expandable-metadata-renderer>
        </ytd-video-renderer>
        <yt-expandable-metadata-view-model id="ai-vm"></yt-expandable-metadata-view-model>
        <ytd-video-renderer id="search-chapters-video">
          <ytd-expandable-metadata-renderer show-prominent-label id="chapters-meta-collapsed">
            <div id="prominent-collapsed-label">30 chapters</div>
            <ytd-horizontal-card-list-renderer>
              <ytd-macro-markers-list-item-renderer></ytd-macro-markers-list-item-renderer>
            </ytd-horizontal-card-list-renderer>
          </ytd-expandable-metadata-renderer>
        </ytd-video-renderer>
        <ytd-video-renderer id="search-chapters-vm-video">
          <yt-expandable-metadata-view-model id="chapters-vm-cardlist">
            <ytd-horizontal-card-list-renderer></ytd-horizontal-card-list-renderer>
          </yt-expandable-metadata-view-model>
        </ytd-video-renderer>
        <ytd-video-renderer id="search-ai-unflagged-cardlist">
          <ytd-expandable-metadata-renderer show-prominent-label id="ai-unflagged-with-cardlist">
            <video-summary-content-view-model></video-summary-content-view-model>
            <ytd-horizontal-card-list-renderer></ytd-horizontal-card-list-renderer>
          </ytd-expandable-metadata-renderer>
        </ytd-video-renderer>
        <ytd-video-renderer id="search-regular-video">
          <ytd-video-metadata-renderer id="regular-meta">Regular metadata</ytd-video-metadata-renderer>
        </ytd-video-renderer>
      </ytd-search>
      <ytd-browse page-subtype="home">
        <ytd-video-renderer id="home-ai-video">
          <yt-expandable-metadata-view-model id="home-ai-vm"></yt-expandable-metadata-view-model>
          <ytd-expandable-metadata-renderer show-prominent-label id="home-chapters-meta">
            <ytd-horizontal-card-list-renderer>
              <ytd-macro-markers-list-item-renderer></ytd-macro-markers-list-item-renderer>
            </ytd-horizontal-card-list-renderer>
          </ytd-expandable-metadata-renderer>
        </ytd-video-renderer>
      </ytd-browse>`,
      async ({ evalPage }) => {
        const res = await evalPage(`(() => {
          const toggle = (attr, fn) => {
            document.documentElement.setAttribute(attr, 'true');
            const out = fn();
            document.documentElement.removeAttribute(attr);
            return out;
          };
          return {
            yourChannel: toggle('data-zm-yt_sidebar_hideYourChannelButton', () => ({
              youChannel: vis('#you-channel'),
              youHistory: vis('#you-history'),
              youCollabChannel: vis('#you-collab-channel'),
              subsChannel1: vis('#subs-channel-1'),
              subsChannel2: vis('#subs-channel-2'),
            })),
            signInPromo: toggle('data-zm-yt_sidebar_hideSignInPromo', () => vis('#signin-promo')),
            aiSummaries: toggle('data-zm-yt_search_hideAiSummaries', () => ({
              collapsedLabel: vis('#ai-meta-collapsed'),
              aiSummaryFlag: vis('#ai-meta-flag'),
              viewModel: vis('#ai-vm'),
              aiUnflaggedCardlist: vis('#ai-unflagged-with-cardlist'),
              chaptersPreserved: vis('#chapters-meta-collapsed'),
              chaptersVmCardlistPreserved: vis('#chapters-vm-cardlist'),
              regularMeta: vis('#regular-meta'),
              homeBleed: vis('#home-ai-vm'),
            })),
            searchChapters: toggle('data-zm-yt_search_hideChapters', () => ({
              chaptersHidden: vis('#chapters-meta-collapsed'),
              chaptersVmHidden: vis('#chapters-vm-cardlist'),
              aiSummaryPreserved: vis('#ai-meta-collapsed'),
              aiFlagPreserved: vis('#ai-meta-flag'),
              aiUnflaggedCardlistPreserved: vis('#ai-unflagged-with-cardlist'),
              regularMeta: vis('#regular-meta'),
              homeBleed: vis('#home-chapters-meta'),
            })),
          };
        })()`);

        assert.deepEqual(res.yourChannel, { youChannel: false, youHistory: true, youCollabChannel: false, subsChannel1: true, subsChannel2: true });
        assert.equal(res.signInPromo, false);
        assert.deepEqual(res.aiSummaries, {
          collapsedLabel: false,
          aiSummaryFlag: false,
          viewModel: false,
          aiUnflaggedCardlist: false,
          chaptersPreserved: true,
          chaptersVmCardlistPreserved: true,
          regularMeta: true,
          homeBleed: true,
        });
        assert.deepEqual(res.searchChapters, {
          chaptersHidden: false,
          chaptersVmHidden: false,
          aiSummaryPreserved: true,
          aiFlagPreserved: true,
          aiUnflaggedCardlistPreserved: true,
          regularMeta: true,
          homeBleed: true,
        });
      }
    );
  });

  it('P2 video options hide player UI, chapters, comment input, and paid promotion without breaking description or comments, and hideMostRelevant stays on Subscriptions shelves', async () => {
    await withFixturePage(
      `<ytd-watch-flexy id="watch" cinematic-active>
        <div id="player">
          <div id="cinematics"></div>
          <div class="ytp-heat-map" id="heat-map"><div class="ytp-heat-map-container" id="heat-map-inner"></div></div>
          <button class="ytp-button ytp-autonav-toggle delhi-fast-follow-autonav-toggle" id="autoplay-outer">
            <div class="ytp-autonav-toggle-button-container">
              <div class="ytp-autonav-toggle-button" id="autoplay-toggle"></div>
            </div>
          </button>
          <div class="ytp-chapter-container" id="chapter-container"></div>
          <div class="ytp-paid-content-overlay" id="paid-overlay"></div>
        </div>
        <ytd-watch-metadata>
          <div id="description">Description</div>
          <ytd-macro-markers-list-item-renderer id="chapter-item"><a>Chapter 1</a></ytd-macro-markers-list-item-renderer>
        </ytd-watch-metadata>
        <ytd-engagement-panel-section-list-renderer id="chapters-panel" target-id="engagement-panel-macro-markers-description-chapters"></ytd-engagement-panel-section-list-renderer>
        <ytd-comments id="comments">
          <ytd-comment-simplebox-renderer id="comment-input"></ytd-comment-simplebox-renderer>
          <ytd-comment-thread-renderer id="comment-thread">A comment</ytd-comment-thread-renderer>
        </ytd-comments>
      </ytd-watch-flexy>
      <ytd-browse page-subtype="subscriptions">
        <ytd-shelf-renderer id="subs-header-shelf"><a href="/feed/you">You</a></ytd-shelf-renderer>
        <ytd-rich-section-renderer id="most-relevant-section">
          <ytd-rich-shelf-renderer id="most-relevant-shelf"><a href="/watch?v=mr1">Most relevant shelf</a></ytd-rich-shelf-renderer>
        </ytd-rich-section-renderer>
        <ytd-rich-section-renderer id="subs-shorts-section">
          <ytd-rich-shelf-renderer is-shorts id="subs-shorts-shelf"><a href="/shorts/short8">Shorts</a></ytd-rich-shelf-renderer>
        </ytd-rich-section-renderer>
      </ytd-browse>`,
      async ({ evalPage }) => {
        const res = await evalPage(`(() => {
          const toggle = (attr, fn) => {
            document.documentElement.setAttribute(attr, 'true');
            const out = fn();
            document.documentElement.removeAttribute(attr);
            return out;
          };
          return {
            ambient: toggle('data-zm-yt_video_hideAmbientMode', () => vis('#cinematics')),
            mostReplayed: toggle('data-zm-yt_video_hideMostReplayed', () => ({
              heatMap: vis('#heat-map'),
              heatMapInner: vis('#heat-map-inner'),
            })),
            autoplay: toggle('data-zm-yt_video_hideAutoplayToggle', () => ({
              outer: vis('#autoplay-outer'),
              inner: vis('#autoplay-toggle'),
            })),
            chapters: toggle('data-zm-yt_video_hideChapters', () => ({
              chapterContainer: vis('#chapter-container'),
              chapterItem: vis('#chapter-item'),
              chaptersPanel: vis('#chapters-panel'),
              descriptionIntact: vis('#description'),
            })),
            commentInput: toggle('data-zm-yt_video_hideCommentInput', () => ({
              input: vis('#comment-input'),
              commentsIntact: vis('#comments'),
              threadIntact: vis('#comment-thread'),
            })),
            paidPromotion: toggle('data-zm-yt_video_hidePaidPromotion', () => vis('#paid-overlay')),
            mostRelevant: toggle('data-zm-yt_subscriptions_hideMostRelevant', () => ({
              mostRelevantSection: vis('#most-relevant-section'),
              headerShelf: vis('#subs-header-shelf'),
              shortsSection: vis('#subs-shorts-section'),
            })),
          };
        })()`);

        assert.equal(res.ambient, false);
        assert.deepEqual(res.mostReplayed, { heatMap: false, heatMapInner: false });
        assert.deepEqual(res.autoplay, { outer: false, inner: false });
        assert.deepEqual(res.chapters, { chapterContainer: false, chapterItem: false, chaptersPanel: false, descriptionIntact: true });
        assert.deepEqual(res.commentInput, { input: false, commentsIntact: true, threadIntact: true });
        assert.equal(res.paidPromotion, false);
        assert.deepEqual(res.mostRelevant, { mostRelevantSection: false, headerShelf: true, shortsSection: true });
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

  it('modern watch action buttons, Ask, business-agent chat, subscribe view-model, description variants, store, endscreen, and suggested shorts hide via modern selectors', async () => {
    await withFixturePage(
      `<ytd-app>
      <ytd-watch-flexy>
        <div id="below">
          <ytd-watch-metadata>
            <div id="actions">
              <div id="flexible-item-buttons">
                <yt-button-view-model id="btn-shop-en"><button aria-label="Shop">Shop</button></yt-button-view-model>
                <yt-button-view-model id="btn-shop-zh"><button aria-label="購物">購物</button></yt-button-view-model>
                <yt-button-view-model id="btn-workshop-keep"><button aria-label="Workshop">Workshop</button></yt-button-view-model>
                <yt-button-view-model id="btn-save-keep"><button aria-label="Save">Save</button></yt-button-view-model>
                <ytd-engagement-panel-section-list-renderer id="payou-chat" target-id="PAyouchat"></ytd-engagement-panel-section-list-renderer>
              </div>
              <subscribe-button-view-model id="sub-vm">
                <yt-button-view-model id="sub-btn"><button>Subscribe</button></yt-button-view-model>
              </subscribe-button-view-model>
            </div>
            <div id="description"><span id="desc-text">Description body</span></div>
          </ytd-watch-metadata>
          <div id="above-the-fold">
            <div id="bottom-row">
              <div id="description-inner">Inner description</div>
            </div>
          </div>
        </div>
        <div id="secondary">
          <ytd-engagement-panel-section-list-renderer id="panel-biz" target-id="engagement-panel-ads-business-agent-chat"></ytd-engagement-panel-section-list-renderer>
          <ytd-engagement-panel-section-list-renderer id="panel-shopping" target-id="engagement-panel-shopping"></ytd-engagement-panel-section-list-renderer>
          <ytd-product-details-section-renderer id="product-details"></ytd-product-details-section-renderer>
          <yt-shopping-shelf-view-model id="shopping-shelf"></yt-shopping-shelf-view-model>
          <div class="html5-endscreen" id="endscreen">
            <div class="ytp-videowall-still" id="still-classic"></div>
            <div class="ytp-modern-videowall-still" id="still-modern"></div>
          </div>
          <ytd-watch-next-secondary-results-renderer>
            <yt-lockup-view-model id="suggested-shorts"><a href="/shorts/abc123">Shorts lockup</a></yt-lockup-view-model>
            <ytd-compact-video-renderer id="suggested-regular"><a href="/watch?v=xyz">Regular video</a></ytd-compact-video-renderer>
          </ytd-watch-next-secondary-results-renderer>
        </div>
      </ytd-watch-flexy>
      <ytd-popup-container>
        <yt-list-item-view-model id="li-share"><button aria-label="Share"><svg><path d="M10 3.158c.226 1.112 1.196 1.948 2.35 2.03"></path></svg></button></yt-list-item-view-model>
        <yt-list-item-view-model id="li-save"><button aria-label="Save"><svg><path d="M19 2H5a2 2 0 00-2 2v16"></path></svg></button></yt-list-item-view-model>
        <yt-list-item-view-model id="li-thanks"><button aria-label="Thanks"><svg><path d="M16.25 2A6.75 6.75 0 009.5 8.75"></path></svg></button></yt-list-item-view-model>
        <yt-list-item-view-model id="li-download"><button aria-label="Download"><svg><path d="M12 2a1 1 0 011 1v10.58"></path></svg></button></yt-list-item-view-model>
        <yt-list-item-view-model id="li-clip"><button aria-label="Clip"><svg><path d="M6 2.002a4 4 0 00-4 4"></path></svg></button></yt-list-item-view-model>
        <yt-list-item-view-model id="li-report"><button aria-label="Report"><svg><path d="m4 2.999 8-2v18l-8-2"></path></svg></button></yt-list-item-view-model>
        <yt-list-item-view-model id="li-ask"><button aria-label="Ask"><svg><path d="M480-80q0-83"></path></svg></button></yt-list-item-view-model>
        <yt-list-item-view-model id="li-tasks-playlist"><div aria-label="Tasks">Tasks</div></yt-list-item-view-model>
        <yt-list-item-view-model id="li-eclipse-playlist"><div aria-label="Eclipse">Eclipse</div></yt-list-item-view-model>
        <yt-list-item-view-model id="li-shop-zh"><div aria-label="購物">購物</div></yt-list-item-view-model>
        <yt-list-item-view-model id="li-photoshop-playlist"><div aria-label="Photoshop Tutorials">Photoshop Tutorials</div></yt-list-item-view-model>
        <ytd-menu-service-item-download-renderer id="menu-download"><div>Download</div></ytd-menu-service-item-download-renderer>
        <ytd-menu-service-item-renderer id="menu-shop-icon"><button><svg><path d="M16 6h4a2 2 0 012 2v10a4 4 0 01-4 4H6"></path></svg></button></ytd-menu-service-item-renderer>
      </ytd-popup-container>
      <yt-list-item-view-model id="li-outside-popup-ask"><div aria-label="Ask">Ask</div></yt-list-item-view-model>
      </ytd-app>`,
      async ({ evalPage }) => {
        const res = await evalPage(`(() => {
          const toggle = (attr, fn) => {
            document.documentElement.setAttribute(attr, 'true');
            const out = fn();
            document.documentElement.removeAttribute(attr);
            return out;
          };
          return {
            share: toggle('data-zm-yt_video_hideShareButton', () => vis('#li-share')),
            save: toggle('data-zm-yt_video_hideSaveButton', () => vis('#li-save')),
            thanks: toggle('data-zm-yt_video_hideThanksButton', () => vis('#li-thanks')),
            download: toggle('data-zm-yt_video_hideDownloadButton', () => ({ listItem: vis('#li-download'), menuItem: vis('#menu-download') })),
            clip: toggle('data-zm-yt_video_hideClipButton', () => ({
              listItem: vis('#li-clip'),
              eclipsePreserved: vis('#li-eclipse-playlist'),
            })),
            report: toggle('data-zm-yt_video_hideReportButton', () => vis('#li-report')),
            ask: toggle('data-zm-yt_video_hideAskButton', () => ({
              listItem: vis('#li-ask'),
              payou: vis('#payou-chat'),
              tasksPreserved: vis('#li-tasks-playlist'),
              outsidePopupPreserved: vis('#li-outside-popup-ask'),
            })),
            bizChat: toggle('data-zm-yt_video_hideAdPanel', () => vis('#panel-biz')),
            subscribe: toggle('data-zm-yt_video_hideSubscribeButton', () => vis('#sub-vm')),
            store: toggle('data-zm-yt_video_hideStore', () => ({
              productDetails: vis('#product-details'),
              shoppingShelf: vis('#shopping-shelf'),
              shoppingPanel: vis('#panel-shopping'),
              shopBtnEn: vis('#btn-shop-en'),
              shopBtnZh: vis('#btn-shop-zh'),
              shopListItemZh: vis('#li-shop-zh'),
              shopMenuItemIcon: vis('#menu-shop-icon'),
              workshopBtnPreserved: vis('#btn-workshop-keep'),
              photoshopPlaylistPreserved: vis('#li-photoshop-playlist'),
              saveBtnPreserved: vis('#btn-save-keep'),
            })),
            endscreen: toggle('data-zm-yt_video_hideEndscreenCards', () => ({
              endscreen: vis('#endscreen'),
              classic: vis('#still-classic'),
              modern: vis('#still-modern'),
            })),
            suggestedShorts: toggle('data-zm-yt_video_hideSuggestedShorts', () => ({
              shortsLockup: vis('#suggested-shorts'),
              regularKept: vis('#suggested-regular'),
            })),
            description: toggle('data-zm-yt_video_hideDescription', () => ({
              metadataDesc: vis('#description'),
              innerDesc: vis('#description-inner'),
            })),
          };
        })()`);

        assert.equal(res.share, false);
        assert.equal(res.save, false);
        assert.equal(res.thanks, false);
        assert.deepEqual(res.download, { listItem: false, menuItem: false });
        assert.deepEqual(res.clip, { listItem: false, eclipsePreserved: true });
        assert.equal(res.report, false);
        assert.deepEqual(res.ask, { listItem: false, payou: false, tasksPreserved: true, outsidePopupPreserved: true });
        assert.equal(res.bizChat, false);
        assert.equal(res.subscribe, false);
        assert.deepEqual(res.store, {
          productDetails: false,
          shoppingShelf: false,
          shoppingPanel: false,
          shopBtnEn: false,
          shopBtnZh: false,
          shopListItemZh: false,
          shopMenuItemIcon: false,
          workshopBtnPreserved: true,
          photoshopPlaylistPreserved: true,
          saveBtnPreserved: true,
        });
        assert.deepEqual(res.endscreen, { endscreen: false, classic: false, modern: false });
        assert.deepEqual(res.suggestedShorts, { shortsLockup: false, regularKept: true });
        assert.deepEqual(res.description, { metadataDesc: false, innerDesc: false });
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

  it('search options hideAds, hideSearchChips, hideOfficialCards, and hideSearchShelves hide only Search-page targets while preserving organic results, Shorts, ads-exempt shelves, and other pages', async () => {
    await withFixturePage(
      `<ytd-app>
        <ytd-search>
          <ytd-search-header-renderer id="search-header">
            <div id="chip-bar">Filter chips</div>
            <button id="filter-button">Filters</button>
          </ytd-search-header-renderer>
          <ytd-feed-filter-chip-bar-renderer id="search-chip-bar"></ytd-feed-filter-chip-bar-renderer>
          <chip-bar-view-model id="search-chip-vm"></chip-bar-view-model>
          <ytd-item-section-renderer id="search-section">
            <ytd-ad-slot-renderer id="search-ad-slot"></ytd-ad-slot-renderer>
            <ytd-search-pyv-renderer id="search-pyv"></ytd-search-pyv-renderer>
            <ytd-promoted-sparkles-text-search-renderer id="search-sparkles-text"></ytd-promoted-sparkles-text-search-renderer>
            <ytd-in-feed-ad-layout-renderer id="search-infeed-ad"></ytd-in-feed-ad-layout-renderer>
            <ytd-promoted-sparkles-web-renderer id="search-sparkles-web"></ytd-promoted-sparkles-web-renderer>
            <ytd-promoted-video-renderer id="search-promoted-video"></ytd-promoted-video-renderer>
            <ytd-video-renderer id="search-organic-video"></ytd-video-renderer>
          </ytd-item-section-renderer>
          <yt-official-card-view-model id="search-official-card"></yt-official-card-view-model>
          <ytd-universal-watch-card-renderer id="search-universal-card"></ytd-universal-watch-card-renderer>
          <ytd-channel-renderer id="search-channel-card"><a href="/channel/UC123">Channel</a></ytd-channel-renderer>
          <ytd-shelf-renderer id="search-shelf-regular"><ytd-video-renderer></ytd-video-renderer></ytd-shelf-renderer>
          <ytd-shelf-renderer id="search-shelf-reel"><ytd-reel-shelf-renderer></ytd-reel-shelf-renderer></ytd-shelf-renderer>
          <ytd-shelf-renderer id="search-shelf-shortlink"><a href="/shorts/abc">Short</a></ytd-shelf-renderer>
          <ytd-shelf-renderer id="search-shelf-lockup"><ytm-shorts-lockup-view-model></ytm-shorts-lockup-view-model></ytd-shelf-renderer>
          <ytd-shelf-renderer id="search-shelf-ad"><ytd-ad-slot-renderer></ytd-ad-slot-renderer></ytd-shelf-renderer>
          <ytd-shelf-renderer id="search-shelf-refinement"><ytd-search-refinement-card-renderer></ytd-search-refinement-card-renderer></ytd-shelf-renderer>
          <grid-shelf-view-model id="search-grid-regular"><a href="/watch?v=789">Regular grid</a></grid-shelf-view-model>
          <grid-shelf-view-model id="search-grid-shortlink"><a href="/shorts/xyz">Short</a></grid-shelf-view-model>
          <grid-shelf-view-model id="search-grid-lockup"><ytm-shorts-lockup-view-model></ytm-shorts-lockup-view-model></grid-shelf-view-model>
          <grid-shelf-view-model id="search-grid-ad"><ytd-ad-slot-renderer></ytd-ad-slot-renderer></grid-shelf-view-model>
          <grid-shelf-view-model id="search-grid-refinement"><ytd-search-refinement-card-renderer></ytd-search-refinement-card-renderer></grid-shelf-view-model>
        </ytd-search>
        <ytd-browse page-subtype="home">
          <ytd-ad-slot-renderer id="home-ad"></ytd-ad-slot-renderer>
          <ytd-feed-filter-chip-bar-renderer id="home-chip-bar"></ytd-feed-filter-chip-bar-renderer>
          <yt-official-card-view-model id="home-official-card"></yt-official-card-view-model>
          <ytd-shelf-renderer id="home-shelf"><div>Home shelf</div></ytd-shelf-renderer>
        </ytd-browse>
        <ytd-browse page-subtype="subscriptions">
          <ytd-ad-slot-renderer id="subs-ad"></ytd-ad-slot-renderer>
        </ytd-browse>
        <ytd-browse page-subtype="channels">
          <ytd-shelf-renderer id="channel-shelf"><div>Channel shelf</div></ytd-shelf-renderer>
        </ytd-browse>
        <ytd-watch-flexy>
          <div id="secondary">
            <ytd-ad-slot-renderer id="watch-ad"></ytd-ad-slot-renderer>
            <chip-bar-view-model id="watch-chip-vm"></chip-bar-view-model>
            <ytd-shelf-renderer id="watch-shelf"><div>Watch shelf</div></ytd-shelf-renderer>
          </div>
        </ytd-watch-flexy>
      </ytd-app>`,
      async ({ evalPage }) => {
        const res = await evalPage(`(() => {
          const toggle = (attr, fn) => {
            document.documentElement.setAttribute(attr, 'true');
            const out = fn();
            document.documentElement.removeAttribute(attr);
            return out;
          };

          return {
            hideAds: toggle('data-zm-yt_search_hideAds', () => ({
              adSlot: vis('#search-ad-slot'),
              pyv: vis('#search-pyv'),
              sparklesText: vis('#search-sparkles-text'),
              infeedAd: vis('#search-infeed-ad'),
              sparklesWeb: vis('#search-sparkles-web'),
              promotedVideo: vis('#search-promoted-video'),
              organicPreserved: vis('#search-organic-video'),
              sectionPreserved: vis('#search-section'),
              homeAdUnaffected: vis('#home-ad'),
              subsAdUnaffected: vis('#subs-ad'),
              watchAdUnaffected: vis('#watch-ad'),
            })),
            hideSearchChips: toggle('data-zm-yt_search_hideSearchChips', () => ({
              chipBar: vis('#chip-bar'),
              feedFilterChipBar: vis('#search-chip-bar'),
              chipViewModel: vis('#search-chip-vm'),
              filterButtonPreserved: vis('#filter-button'),
              headerPreserved: vis('#search-header'),
              homeChipBarUnaffected: vis('#home-chip-bar'),
              watchChipUnaffected: vis('#watch-chip-vm'),
            })),
            hideOfficialCards: toggle('data-zm-yt_search_hideOfficialCards', () => ({
              officialCard: vis('#search-official-card'),
              universalWatchCard: vis('#search-universal-card'),
              organicVideoPreserved: vis('#search-organic-video'),
              channelRendererPreserved: vis('#search-channel-card'),
              homeOfficialUnaffected: vis('#home-official-card'),
              watchShelfUnaffected: vis('#watch-shelf'),
            })),
            hideSearchShelves: toggle('data-zm-yt_search_hideSearchShelves', () => ({
              regularShelf: vis('#search-shelf-regular'),
              reelShelf: vis('#search-shelf-reel'),
              shortLinkShelf: vis('#search-shelf-shortlink'),
              lockupShelf: vis('#search-shelf-lockup'),
              adShelf: vis('#search-shelf-ad'),
              refinementShelf: vis('#search-shelf-refinement'),
              regularGrid: vis('#search-grid-regular'),
              shortLinkGrid: vis('#search-grid-shortlink'),
              lockupGrid: vis('#search-grid-lockup'),
              adGrid: vis('#search-grid-ad'),
              refinementGrid: vis('#search-grid-refinement'),
              organicVideoPreserved: vis('#search-organic-video'),
              homeShelfUnaffected: vis('#home-shelf'),
              channelShelfUnaffected: vis('#channel-shelf'),
              watchShelfUnaffected: vis('#watch-shelf'),
            })),
          };
        })()`);

        assert.deepEqual(res.hideAds, {
          adSlot: false,
          pyv: false,
          sparklesText: false,
          infeedAd: false,
          sparklesWeb: false,
          promotedVideo: false,
          organicPreserved: true,
          sectionPreserved: true,
          homeAdUnaffected: true,
          subsAdUnaffected: true,
          watchAdUnaffected: true,
        });
        assert.deepEqual(res.hideSearchChips, {
          chipBar: false,
          feedFilterChipBar: false,
          chipViewModel: false,
          filterButtonPreserved: true,
          headerPreserved: true,
          homeChipBarUnaffected: true,
          watchChipUnaffected: true,
        });
        assert.deepEqual(res.hideOfficialCards, {
          officialCard: false,
          universalWatchCard: false,
          organicVideoPreserved: true,
          channelRendererPreserved: true,
          homeOfficialUnaffected: true,
          watchShelfUnaffected: true,
        });
        assert.deepEqual(res.hideSearchShelves, {
          regularShelf: false,
          reelShelf: true,
          shortLinkShelf: true,
          lockupShelf: true,
          adShelf: true,
          refinementShelf: true,
          regularGrid: false,
          shortLinkGrid: true,
          lockupGrid: true,
          adGrid: true,
          refinementGrid: true,
          organicVideoPreserved: true,
          homeShelfUnaffected: true,
          channelShelfUnaffected: true,
          watchShelfUnaffected: true,
        });
      }
    );
  });

  it('header hide options (country code, logo doodle, search suggestions, notifications badge, sign-in button) hide targets without bleeding into siblings', async () => {
    await withFixturePage(
      `<ytd-masthead id="masthead-signedin">
        <div id="buttons">
          <ytd-button-renderer id="create-btn" class="ytd-masthead">
            <button aria-label="Create"><yt-icon icon="create"></yt-icon></button>
          </ytd-button-renderer>
          <yt-button-view-model id="create-vm">
            <button aria-label="Create"><yt-icon icon="create"></yt-icon></button>
          </yt-button-view-model>
          <ytd-topbar-menu-button-renderer id="create-menu">
            <button aria-label="Create"><svg viewBox="0 0 24 24"><path d="M12 3a1 1 0 00-1 1v7H4a1 1 0 000 2h7v7a1 1 0 002 0v-7h7a1 1 0 000-2h-7V4a1 1 0 00-1-1z"></path></svg></button>
          </ytd-topbar-menu-button-renderer>
          <ytd-notification-topbar-button-renderer id="notif-btn" class="ytd-masthead">
            <button aria-label="Notifications">
              <yt-icon icon="notifications"></yt-icon>
              <div class="yt-spec-icon-badge-shape__badge" id="badge-shape">9+</div>
              <div id="notification-count">9</div>
            </button>
          </ytd-notification-topbar-button-renderer>
          <ytd-topbar-menu-button-renderer id="avatar-wrap">
            <button id="avatar-btn" aria-label="Account"><yt-img-shadow id="avatar"></yt-img-shadow></button>
          </ytd-topbar-menu-button-renderer>
        </div>
      </ytd-masthead>
      <ytd-masthead id="masthead-signedout">
        <div id="buttons">
          <ytd-topbar-menu-button-renderer id="dots-unknown">
            <button><svg viewBox="0 0 24 24"><path d="M9 9h6v6H9z"></path></svg></button>
          </ytd-topbar-menu-button-renderer>
          <ytd-button-renderer id="signin-btn" class="ytd-masthead">
            <a href="https://accounts.google.com/ServiceLogin?service=youtube">Sign in</a>
          </ytd-button-renderer>
          <yt-button-view-model id="signin-vm">
            <a href="https://accounts.google.com/ServiceLogin?service=youtube">Sign in</a>
          </yt-button-view-model>
        </div>
      </ytd-masthead>
      <ytd-masthead id="masthead-dots-only">
        <div id="buttons">
          <ytd-topbar-menu-button-renderer id="dots-modern">
            <button><svg viewBox="0 0 24 24"><path d="M12 4a2 2 0 100 4 2 2 0 000-4z"></path></svg></button>
          </ytd-topbar-menu-button-renderer>
          <ytd-topbar-menu-button-renderer id="dots-legacy">
            <button><svg viewBox="0 0 24 24"><path d="M12 16.5a1.75 1.75 0 100 3.5 1.75 1.75 0 000-3.5z"></path></svg></button>
          </ytd-topbar-menu-button-renderer>
          <ytd-topbar-menu-button-renderer id="dots-circle">
            <button><svg viewBox="0 0 24 24"><path d="M12 8c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2z"></path></svg></button>
          </ytd-topbar-menu-button-renderer>
        </div>
      </ytd-masthead>
      <ytd-topbar-logo-renderer id="logo">
        <a href="/" id="logo-link"><yt-logo id="yt-logo-el"><svg viewBox="0 0 90 20"><path d="M27 3h4l-5 14h-4l-3-10-3 10h-4L7 3h4l3 11 3-11h4l3 11z"></path></svg></yt-logo></a>
        <ytd-yoodle-renderer id="yoodle-el"><a href="/doodle"><img alt="Doodle" src="data:image/gif;base64,R0lGODlhAQABAAAAACw="></a></ytd-yoodle-renderer>
        <div id="country-code">TW</div>
      </ytd-topbar-logo-renderer>
      <yt-searchbox id="searchbox-el" class="ytd-masthead">
        <div id="search-form" class="ytd-searchbox">
          <input id="search-input" placeholder="Search">
        </div>
      </yt-searchbox>
      <div class="ytSearchboxComponentSuggestionsContainer" id="suggestions-container">
        <div>Suggestion</div>
      </div>
      <div class="gstl_50" id="legacy-suggestions">
        <div>Legacy suggestion</div>
      </div>
      <div id="other-badge-wrap"><span class="yt-spec-icon-badge-shape__badge" id="other-badge">3</span></div>
      <ytd-guide-signin-promo-renderer id="sidebar-promo">
        <a href="https://accounts.google.com/ServiceLogin">Sign in</a>
      </ytd-guide-signin-promo-renderer>`,
      async ({ evalPage }) => {
        const res = await evalPage(`(() => {
          const setAttr = (name, on) => on
            ? document.documentElement.setAttribute('data-zm-' + name, 'true')
            : document.documentElement.removeAttribute('data-zm-' + name);

          // Baseline: nothing hidden while all toggles are off.
          const baseline = {
            countryCode: vis('#country-code'),
            yoodle: vis('#yoodle-el'),
            suggestions: vis('#suggestions-container') && vis('#legacy-suggestions'),
            badges: vis('#badge-shape') && vis('#notification-count') && vis('#other-badge'),
            signInTargets: vis('#signin-btn') && vis('#signin-vm') && vis('#dots-modern') && vis('#dots-legacy') && vis('#dots-circle') && vis('#dots-unknown'),
          };

          const results = {};

          setAttr('yt_header_hideSearchSuggestions', true);
          results.suggestions = {
            containerHidden: !vis('#suggestions-container'),
            legacyHidden: !vis('#legacy-suggestions'),
            searchboxVisible: vis('#searchbox-el'),
            searchFormVisible: vis('#search-form'),
            searchInputVisible: vis('#search-input'),
          };
          setAttr('yt_header_hideSearchSuggestions', false);

          setAttr('yt_header_hideCountryCode', true);
          results.countryCode = {
            hidden: !vis('#country-code'),
            logoVisible: vis('#yt-logo-el'),
            yoodleVisible: vis('#yoodle-el'),
          };
          setAttr('yt_header_hideCountryCode', false);

          setAttr('yt_header_hideLogoDoodle', true);
          results.doodle = {
            yoodleHidden: !vis('#yoodle-el'),
            logoVisible: vis('#yt-logo-el'),
            countryCodeVisible: vis('#country-code'),
          };
          setAttr('yt_header_hideLogoDoodle', false);

          setAttr('yt_header_hideNotificationsBadge', true);
          results.badge = {
            shapeHidden: !vis('#badge-shape'),
            countHidden: !vis('#notification-count'),
            bellVisible: vis('#notif-btn'),
            outsideBadgeVisible: vis('#other-badge'),
          };
          setAttr('yt_header_hideNotificationsBadge', false);

          setAttr('yt_header_hideSignInButton', true);
          results.signIn = {
            signinButtonHidden: !vis('#signin-btn'),
            signinViewModelHidden: !vis('#signin-vm'),
            dotsModernHidden: !vis('#dots-modern'),
            dotsLegacyHidden: !vis('#dots-legacy'),
            dotsCircleHidden: !vis('#dots-circle'),
            dotsUnknownHidden: !vis('#dots-unknown'),
            createBtnVisible: vis('#create-btn'),
            createVmVisible: vis('#create-vm'),
            createMenuVisible: vis('#create-menu'),
            notifBtnVisible: vis('#notif-btn'),
            avatarWrapVisible: vis('#avatar-wrap'),
            sidebarPromoVisible: vis('#sidebar-promo'),
          };
          setAttr('yt_header_hideSignInButton', false);

          return { baseline, ...results };
        })()`);

        assert.deepEqual(res.baseline, {
          countryCode: true,
          yoodle: true,
          suggestions: true,
          badges: true,
          signInTargets: true,
        });
        assert.deepEqual(res.suggestions, {
          containerHidden: true,
          legacyHidden: true,
          searchboxVisible: true,
          searchFormVisible: true,
          searchInputVisible: true,
        });
        assert.deepEqual(res.countryCode, {
          hidden: true,
          logoVisible: true,
          yoodleVisible: true,
        });
        assert.deepEqual(res.doodle, {
          yoodleHidden: true,
          logoVisible: true,
          countryCodeVisible: true,
        });
        assert.deepEqual(res.badge, {
          shapeHidden: true,
          countHidden: true,
          bellVisible: true,
          outsideBadgeVisible: true,
        });
        assert.deepEqual(res.signIn, {
          signinButtonHidden: true,
          signinViewModelHidden: true,
          dotsModernHidden: true,
          dotsLegacyHidden: true,
          dotsCircleHidden: true,
          dotsUnknownHidden: true,
          createBtnVisible: true,
          createVmVisible: true,
          createMenuVisible: true,
          notifBtnVisible: true,
          avatarWrapVisible: true,
          sidebarPromoVisible: true,
        });
      }
    );
  });

  it('hideSubscriptionsBadges hides unread dots and live badges without hiding subscribed channels in classic and unified sidebars', async () => {
    await withFixturePage(
      `<ytd-guide-renderer id="classic-guide">
        <div id="sections">
          <ytd-guide-section-renderer id="sec-home-classic">
            <div id="items">
              <ytd-guide-entry-renderer id="classic-home" line-end-style="none"><a href="/">Home</a></ytd-guide-entry-renderer>
            </div>
          </ytd-guide-section-renderer>
          <ytd-guide-section-renderer id="sec-subs-classic">
            <div id="items">
              <ytd-guide-entry-renderer id="classic-sub-dot" line-end-style="dot">
                <a id="classic-sub-dot-link" href="/@channelA">Channel A</a>
                <div id="newness-dot" class="classic-dot"></div>
              </ytd-guide-entry-renderer>
              <ytd-guide-entry-renderer id="classic-sub-live" line-end-style="badge">
                <a id="classic-sub-live-link" href="/@channelB">Channel B</a>
                <yt-icon class="guide-entry-badge classic-live-badge">LIVE</yt-icon>
              </ytd-guide-entry-renderer>
              <ytd-guide-entry-renderer id="classic-sub-live-id" line-end-style="badge">
                <a id="classic-sub-live-id-link" href="/@channelC">Channel C</a>
                <div id="guide-entry-badge" class="classic-live-id-badge">LIVE</div>
              </ytd-guide-entry-renderer>
              <ytd-guide-entry-renderer id="classic-sub-none" line-end-style="none">
                <a href="/@channelD">Channel D</a>
              </ytd-guide-entry-renderer>
            </div>
          </ytd-guide-section-renderer>
        </div>
      </ytd-guide-renderer>
      <ytd-guide-renderer id="unified-guide">
        <div id="sections">
          <ytd-guide-section-renderer id="sec-0-unified">
            <div id="items">
              <ytd-guide-entry-renderer id="unified-home" line-end-style="none"><a href="/">Home</a></ytd-guide-entry-renderer>
              <ytd-guide-collapsible-section-entry-renderer id="subs-collapsible-unified">
                <div id="header"><ytd-guide-entry-renderer line-end-style="none"><a href="/feed/subscriptions">Subscriptions</a></ytd-guide-entry-renderer></div>
                <div id="section-items-wrapper">
                  <ytd-guide-entry-renderer id="unified-sub-dot" line-end-style="dot">
                    <a id="unified-sub-dot-link" href="/@channelE">Channel E</a>
                    <div id="newness-dot" class="unified-dot"></div>
                  </ytd-guide-entry-renderer>
                  <ytd-guide-entry-renderer id="unified-sub-live" line-end-style="badge">
                    <a id="unified-sub-live-link" href="/@channelF">Channel F</a>
                    <yt-icon class="guide-entry-badge unified-live-badge">LIVE</yt-icon>
                  </ytd-guide-entry-renderer>
                </div>
              </ytd-guide-collapsible-section-entry-renderer>
            </div>
          </ytd-guide-section-renderer>
        </div>
      </ytd-guide-renderer>
      <div id="outside-wrap">
        <div id="newness-dot" class="outside-dot">dot</div>
        <span class="guide-entry-badge outside-badge">badge</span>
      </div>`,
      async ({ evalPage }) => {
        const res = await evalPage(`(() => {

          const baseline = {
            classicDot: vis('#classic-sub-dot #newness-dot'),
            classicLive: vis('#classic-sub-live .guide-entry-badge'),
            classicLiveId: vis('#classic-sub-live-id #guide-entry-badge'),
            unifiedDot: vis('#unified-sub-dot #newness-dot'),
            unifiedLive: vis('#unified-sub-live .guide-entry-badge'),
          };

          document.documentElement.setAttribute('data-zm-yt_sidebar_hideSubscriptionsBadges', 'true');
          const toggled = {
            classicDotHidden: !vis('#classic-sub-dot #newness-dot'),
            classicLiveHidden: !vis('#classic-sub-live .guide-entry-badge'),
            classicLiveIdHidden: !vis('#classic-sub-live-id #guide-entry-badge'),
            unifiedDotHidden: !vis('#unified-sub-dot #newness-dot'),
            unifiedLiveHidden: !vis('#unified-sub-live .guide-entry-badge'),
            classicSubDotVisible: vis('#classic-sub-dot') && vis('#classic-sub-dot-link'),
            classicSubLiveVisible: vis('#classic-sub-live') && vis('#classic-sub-live-link'),
            classicSubLiveIdVisible: vis('#classic-sub-live-id') && vis('#classic-sub-live-id-link'),
            classicSubNoneVisible: vis('#classic-sub-none'),
            unifiedSubDotVisible: vis('#unified-sub-dot') && vis('#unified-sub-dot-link'),
            unifiedSubLiveVisible: vis('#unified-sub-live') && vis('#unified-sub-live-link'),
            secSubsVisible: vis('#sec-subs-classic') && vis('#subs-collapsible-unified') && vis('#sec-0-unified'),
            outsideVisible: vis('.outside-dot') && vis('.outside-badge'),
          };
          document.documentElement.removeAttribute('data-zm-yt_sidebar_hideSubscriptionsBadges');

          return { baseline, toggled };
        })()`);

        assert.deepEqual(res.baseline, {
          classicDot: true,
          classicLive: true,
          classicLiveId: true,
          unifiedDot: true,
          unifiedLive: true,
        });
        assert.deepEqual(res.toggled, {
          classicDotHidden: true,
          classicLiveHidden: true,
          classicLiveIdHidden: true,
          unifiedDotHidden: true,
          unifiedLiveHidden: true,
          classicSubDotVisible: true,
          classicSubLiveVisible: true,
          classicSubLiveIdVisible: true,
          classicSubNoneVisible: true,
          unifiedSubDotVisible: true,
          unifiedSubLiveVisible: true,
          secSubsVisible: true,
          outsideVisible: true,
        });
      }
    );
  });

  it('granular Explore and More from YouTube sidebar toggles hide only their target entries in classic and unified sidebars', async () => {
    await withFixturePage(
      `<ytd-guide-renderer id="classic-guide">
        <div id="sections">
          <ytd-guide-section-renderer id="sec-classic-explore">
            <div id="items">
              <ytd-guide-entry-renderer id="c-music"><a href="/channel/UC-9-kyTW8ZkZNDHQJ6FgpwQ">Music</a></ytd-guide-entry-renderer>
              <ytd-guide-entry-renderer id="c-movies"><a href="/feed/storefront?bp=ogUCKAU%3D">Movies</a></ytd-guide-entry-renderer>
              <ytd-guide-entry-renderer id="c-movies-ch"><a href="/channel/UClgRkhTL3_hImCAmdLfDE4g">Movies Classic</a></ytd-guide-entry-renderer>
              <ytd-guide-entry-renderer id="c-live"><a href="/channel/UC4R8DWoMoI7CAwX8_LjQHig">Live</a></ytd-guide-entry-renderer>
              <ytd-guide-entry-renderer id="c-gaming"><a href="/gaming">Gaming</a></ytd-guide-entry-renderer>
              <ytd-guide-entry-renderer id="c-gaming-ch"><a href="/channel/UCOpNcN46UbXVtpKMrmU4Abg">Gaming Classic</a></ytd-guide-entry-renderer>
              <ytd-guide-entry-renderer id="c-podcasts"><a href="/podcasts">Podcasts</a></ytd-guide-entry-renderer>
              <ytd-guide-entry-renderer id="c-playables"><a href="/playables">Playables</a></ytd-guide-entry-renderer>
            </div>
          </ytd-guide-section-renderer>
          <ytd-guide-section-renderer id="sec-classic-more">
            <div id="items">
              <ytd-guide-entry-renderer id="c-yt-premium"><a href="/premium">YouTube Premium</a></ytd-guide-entry-renderer>
              <ytd-guide-entry-renderer id="c-yt-music"><a href="https://music.youtube.com/">YouTube Music</a></ytd-guide-entry-renderer>
              <ytd-guide-entry-renderer id="c-yt-kids"><a href="https://www.youtubekids.com/?source=youtube_web">YouTube Kids</a></ytd-guide-entry-renderer>
              <ytd-guide-entry-renderer id="c-yt-labs"><a href="/labs">YouTube Labs</a></ytd-guide-entry-renderer>
              <ytd-guide-entry-renderer id="c-memberships"><a href="/channel_memberships">Memberships</a></ytd-guide-entry-renderer>
            </div>
          </ytd-guide-section-renderer>
        </div>
      </ytd-guide-renderer>
      <ytd-guide-renderer id="unified-guide">
        <div id="sections">
          <ytd-guide-section-renderer id="sec-0-unified">
            <div id="items">
              <ytd-guide-entry-renderer id="u-home"><a href="/">Home</a></ytd-guide-entry-renderer>
              <ytd-guide-collapsible-section-entry-renderer id="u-you">
                <div id="header"><ytd-guide-entry-renderer><a href="/feed/you">You</a></ytd-guide-entry-renderer></div>
              </ytd-guide-collapsible-section-entry-renderer>
              <ytd-guide-collapsible-section-entry-renderer id="u-more">
                <div id="header"><ytd-guide-entry-renderer><a>More</a></ytd-guide-entry-renderer></div>
                <div id="section-items-wrapper">
                  <ytd-guide-entry-renderer id="u-music"><a href="/channel/UC-9-kyTW8ZkZNDHQJ6FgpwQ">Music</a></ytd-guide-entry-renderer>
                  <ytd-guide-entry-renderer id="u-movies"><a href="/feed/storefront">Movies</a></ytd-guide-entry-renderer>
                  <ytd-guide-entry-renderer id="u-live"><a href="/channel/UC4R8DWoMoI7CAwX8_LjQHig">Live</a></ytd-guide-entry-renderer>
                  <ytd-guide-entry-renderer id="u-gaming"><a href="/gaming?bp=1">Gaming</a></ytd-guide-entry-renderer>
                  <ytd-guide-entry-renderer id="u-podcasts"><a href="/podcasts?bp=1">Podcasts</a></ytd-guide-entry-renderer>
                  <ytd-guide-entry-renderer id="u-playables"><a href="/playables?bp=1">Playables</a></ytd-guide-entry-renderer>
                  <ytd-guide-entry-renderer id="u-yt-premium"><a href="/premium?bp=1">YouTube Premium</a></ytd-guide-entry-renderer>
                  <ytd-guide-entry-renderer id="u-yt-music"><a href="https://music.youtube.com/">YouTube Music</a></ytd-guide-entry-renderer>
                  <ytd-guide-entry-renderer id="u-yt-kids"><a href="https://www.youtubekids.com/">YouTube Kids</a></ytd-guide-entry-renderer>
                  <ytd-guide-entry-renderer id="u-yt-labs"><a href="/labs?bp=1">YouTube Labs</a></ytd-guide-entry-renderer>
                  <ytd-guide-entry-renderer id="u-memberships"><a href="/channel_memberships?bp=1">Memberships</a></ytd-guide-entry-renderer>
                  <ytd-guide-entry-renderer id="decoy-gaming"><a href="/gamingchannel">Gaming Channel Decoy</a></ytd-guide-entry-renderer>
                  <ytd-guide-entry-renderer id="decoy-podcasts"><a href="/podcasts_archive">Podcasts Decoy</a></ytd-guide-entry-renderer>
                  <ytd-guide-entry-renderer id="decoy-playables"><a href="/playables2">Playables Decoy</a></ytd-guide-entry-renderer>
                  <ytd-guide-entry-renderer id="decoy-premium"><a href="/premium_extra">Premium Decoy</a></ytd-guide-entry-renderer>
                  <ytd-guide-entry-renderer id="decoy-labs"><a href="/labrador">Labs Decoy</a></ytd-guide-entry-renderer>
                  <ytd-guide-entry-renderer id="decoy-memberships"><a href="/channel_memberships_help">Memberships Decoy</a></ytd-guide-entry-renderer>
                </div>
              </ytd-guide-collapsible-section-entry-renderer>
            </div>
          </ytd-guide-section-renderer>
        </div>
      </ytd-guide-renderer>`,
      async ({ evalPage }) => {
        const res = await evalPage(`(() => {

          const cases = [
            { attr: 'yt_sidebar_hideMusicButton', targets: ['#c-music', '#u-music'] },
            { attr: 'yt_sidebar_hideMoviesButton', targets: ['#c-movies', '#c-movies-ch', '#u-movies'] },
            { attr: 'yt_sidebar_hideLiveButton', targets: ['#c-live', '#u-live'] },
            { attr: 'yt_sidebar_hideGamingButton', targets: ['#c-gaming', '#c-gaming-ch', '#u-gaming'] },
            { attr: 'yt_sidebar_hidePodcastsButton', targets: ['#c-podcasts', '#u-podcasts'] },
            { attr: 'yt_sidebar_hidePlayablesButton', targets: ['#c-playables', '#u-playables'] },
            { attr: 'yt_sidebar_hideYoutubePremiumButton', targets: ['#c-yt-premium', '#u-yt-premium'] },
            { attr: 'yt_sidebar_hideYoutubeMusicButton', targets: ['#c-yt-music', '#u-yt-music'] },
            { attr: 'yt_sidebar_hideYoutubeKidsButton', targets: ['#c-yt-kids', '#u-yt-kids'] },
            { attr: 'yt_sidebar_hideYoutubeLabsButton', targets: ['#c-yt-labs', '#u-yt-labs'] },
            { attr: 'yt_sidebar_hideMembershipsButton', targets: ['#c-memberships', '#u-memberships'] },
          ];

          const allTargets = cases.flatMap((c) => c.targets);
          const alwaysVisible = [
            '#sec-classic-explore',
            '#sec-classic-more',
            '#sec-0-unified',
            '#u-home',
            '#u-you',
            '#u-more',
            '#decoy-gaming',
            '#decoy-podcasts',
            '#decoy-playables',
            '#decoy-premium',
            '#decoy-labs',
            '#decoy-memberships',
          ];

          const failures = [];
          for (const sel of [...allTargets, ...alwaysVisible]) {
            if (!vis(sel)) failures.push('baseline hidden: ' + sel);
          }

          for (const c of cases) {
            const targetSet = new Set(c.targets);
            document.documentElement.setAttribute('data-zm-' + c.attr, 'true');
            for (const sel of c.targets) {
              if (vis(sel)) failures.push(c.attr + ' did not hide ' + sel);
            }
            for (const sel of allTargets) {
              if (!targetSet.has(sel) && !vis(sel)) {
                failures.push(c.attr + ' unexpectedly hid sibling ' + sel);
              }
            }
            for (const sel of alwaysVisible) {
              if (!vis(sel)) {
                failures.push(c.attr + ' unexpectedly hid guard ' + sel);
              }
            }
            document.documentElement.removeAttribute('data-zm-' + c.attr);
          }
          return failures;
        })()`);

        assert.deepEqual(res, []);
      }
    );
  });

  it('video player overlay and control toggles hide only their targets, preserve core controls, and never bleed off the Watch page', async () => {
    await withFixturePage(
      `<ytd-watch-flexy id="watch">
        <div id="player">
          <div class="iv-branding" id="watermark"></div>
          <div class="branding-img" id="branding-img"></div>
          <button class="ytp-cards-button" id="info-cards-btn"></button>
          <div class="ytp-cards-teaser" id="info-cards-teaser"></div>
          <div class="ytp-suggested-action" id="suggested-action"></div>
          <div class="ytp-fullscreen-grid" id="fullscreen-grid"></div>
          <div class="ytp-fullscreen-quick-actions" id="fullscreen-quick"></div>
          <button class="ytp-size-button" id="theater-btn"></button>
          <button class="ytp-miniplayer-button" id="miniplayer-btn"></button>
          <button class="ytp-remote-button" id="cast-btn"></button>
          <button class="ytp-next-button" id="next-btn"></button>
          <button class="ytp-play-button" id="play-btn"></button>
          <div class="ytp-volume-area" id="volume-area"></div>
          <button class="ytp-subtitles-button" id="subtitles-btn"></button>
          <button class="ytp-settings-button" id="settings-btn"></button>
          <button class="ytp-fullscreen-button" id="fullscreen-btn"></button>
          <div class="ytp-endscreen-content" id="endscreen"></div>
        </div>
      </ytd-watch-flexy>
      <ytd-browse page-subtype="channels" id="channel">
        <div class="iv-branding" id="channel-watermark"></div>
        <button class="ytp-size-button" id="channel-theater-btn"></button>
        <div class="ytp-fullscreen-grid" id="channel-grid"></div>
        <button class="ytp-remote-button" id="channel-cast-btn"></button>
      </ytd-browse>`,
      async ({ evalPage }) => {
        const res = await evalPage(`(() => {
          const toggle = (attr, fn) => {
            document.documentElement.setAttribute('data-zm-' + attr, 'true');
            const out = fn();
            document.documentElement.removeAttribute('data-zm-' + attr);
            return out;
          };
          const preserved = () => ({
            play: vis('#play-btn'),
            volume: vis('#volume-area'),
            subtitles: vis('#subtitles-btn'),
            settings: vis('#settings-btn'),
            fullscreen: vis('#fullscreen-btn'),
            endscreen: vis('#endscreen'),
          });
          const offWatch = () => ({
            watermark: vis('#channel-watermark'),
            theater: vis('#channel-theater-btn'),
            grid: vis('#channel-grid'),
            cast: vis('#channel-cast-btn'),
          });
          return {
            watermark: toggle('yt_video_hideWatermark', () => ({
              watermark: vis('#watermark'),
              brandingImg: vis('#branding-img'),
              preserved: preserved(),
              offWatch: offWatch(),
            })),
            infoCards: toggle('yt_video_hideInfoCards', () => ({
              button: vis('#info-cards-btn'),
              teaser: vis('#info-cards-teaser'),
              suggested: vis('#suggested-action'),
              preserved: preserved(),
              offWatch: offWatch(),
            })),
            fullscreenGrid: toggle('yt_video_hideFullscreenGrid', () => ({
              grid: vis('#fullscreen-grid'),
              quick: vis('#fullscreen-quick'),
              preserved: preserved(),
              offWatch: offWatch(),
            })),
            theater: toggle('yt_video_hideTheaterButton', () => ({
              theater: vis('#theater-btn'),
              preserved: preserved(),
              offWatch: offWatch(),
            })),
            miniplayer: toggle('yt_video_hideMiniplayerButton', () => ({
              miniplayer: vis('#miniplayer-btn'),
              preserved: preserved(),
              offWatch: offWatch(),
            })),
            cast: toggle('yt_video_hideCastButton', () => ({
              cast: vis('#cast-btn'),
              preserved: preserved(),
              offWatch: offWatch(),
            })),
            next: toggle('yt_video_hideNextButton', () => ({
              next: vis('#next-btn'),
              preserved: preserved(),
              offWatch: offWatch(),
            })),
          };
        })()`);

        const allVisible = (obj) => Object.values(obj).every((v) => (typeof v === 'boolean' ? v : allVisible(v)));
        const noneVisible = (obj) => Object.values(obj).every((v) => (typeof v === 'boolean' ? !v : noneVisible(v)));

        assert.equal(res.watermark.watermark, false);
        assert.equal(res.watermark.brandingImg, false);
        assert.equal(allVisible(res.watermark.preserved), true);
        assert.equal(allVisible(res.watermark.offWatch), true);

        assert.equal(res.infoCards.button, false);
        assert.equal(res.infoCards.teaser, false);
        assert.equal(res.infoCards.suggested, false);
        assert.equal(allVisible(res.infoCards.preserved), true);
        assert.equal(allVisible(res.infoCards.offWatch), true);

        assert.equal(res.fullscreenGrid.grid, false);
        assert.equal(res.fullscreenGrid.quick, false);
        assert.equal(allVisible(res.fullscreenGrid.preserved), true);
        assert.equal(allVisible(res.fullscreenGrid.offWatch), true);

        assert.equal(res.theater.theater, false);
        assert.equal(allVisible(res.theater.preserved), true);
        assert.equal(allVisible(res.theater.offWatch), true);

        assert.equal(res.miniplayer.miniplayer, false);
        assert.equal(allVisible(res.miniplayer.preserved), true);
        assert.equal(allVisible(res.miniplayer.offWatch), true);

        assert.equal(res.cast.cast, false);
        assert.equal(allVisible(res.cast.preserved), true);
        assert.equal(allVisible(res.cast.offWatch), true);

        assert.equal(res.next.next, false);
        assert.equal(allVisible(res.next.preserved), true);
        assert.equal(allVisible(res.next.offWatch), true);
      }
    );
  });

  it('video suggested Mixes and Live toggles hide only mix/live secondary results, preserve regular suggestions, and stay off Home', async () => {
    await withFixturePage(
      `<ytd-watch-flexy id="watch">
        <ytd-watch-next-secondary-results-renderer id="sec">
          <yt-lockup-view-model id="mix-amp"><a href="https://www.youtube.com/watch?v=abc&list=RDMC">mix</a></yt-lockup-view-model>
          <yt-lockup-view-model id="mix-q"><a href="https://www.youtube.com/watch?v=abc?list=RDMC">mix</a></yt-lockup-view-model>
          <yt-lockup-view-model id="mix-radio"><a href="https://www.youtube.com/watch?v=abc&start_radio=1">mix</a></yt-lockup-view-model>
          <yt-lockup-view-model id="mix-collection"><yt-collection-thumbnail-view-model id="coll-thumb"></yt-collection-thumbnail-view-model><a href="/watch?v=x">coll</a></yt-lockup-view-model>
          <ytd-compact-radio-renderer id="compact-radio"><a href="/watch?v=x">radio</a></ytd-compact-radio-renderer>
          <ytd-compact-video-renderer id="compact-video-rd"><a href="/watch?v=x&list=RDMC">v</a></ytd-compact-video-renderer>
          <ytd-compact-playlist-renderer id="compact-playlist-rd"><a href="/watch?v=x&list=RDMC">p</a></ytd-compact-playlist-renderer>
          <yt-lockup-view-model id="regular-lockup"><a href="/watch?v=xyz">regular</a></yt-lockup-view-model>
          <ytd-compact-video-renderer id="regular-compact"><a href="/watch?v=xyz">regular</a></ytd-compact-video-renderer>
          <yt-lockup-view-model id="non-rd-playlist"><a href="/watch?v=x&list=PLabc123">playlist</a></yt-lockup-view-model>
          <yt-lockup-view-model id="live-kw"><div class="yt-badge-shape--live"></div><a href="/watch?v=x">live</a></yt-lockup-view-model>
          <yt-lockup-view-model id="live-thumb"><div class="yt-badge-shape--thumbnail-live"></div><a href="/watch?v=x">live</a></yt-lockup-view-model>
          <yt-lockup-view-model id="live-camel"><div class="ytBadgeShapeLive"></div><a href="/watch?v=x">live</a></yt-lockup-view-model>
          <yt-lockup-view-model id="live-camel-thumb"><div class="ytBadgeShapeThumbnailLive"></div><a href="/watch?v=x">live</a></yt-lockup-view-model>
          <yt-lockup-view-model id="upcoming-kw"><div class="yt-badge-shape--upcoming"></div><a href="/watch?v=x">up</a></yt-lockup-view-model>
          <yt-lockup-view-model id="upcoming-thumb"><div class="yt-badge-shape--thumbnail-upcoming"></div><a href="/watch?v=x">up</a></yt-lockup-view-model>
          <yt-lockup-view-model id="upcoming-camel"><div class="ytBadgeShapeUpcoming"></div><a href="/watch?v=x">up</a></yt-lockup-view-model>
          <yt-lockup-view-model id="upcoming-camel-thumb"><div class="ytBadgeShapeThumbnailUpcoming"></div><a href="/watch?v=x">up</a></yt-lockup-view-model>
          <yt-lockup-view-model id="live-alt"><div class="badge-style-type-live-now-alternate"></div><a href="/watch?v=x">live</a></yt-lockup-view-model>
          <yt-lockup-view-model id="live-now"><div class="badge-style-type-live-now"></div><a href="/watch?v=x">live</a></yt-lockup-view-model>
          <yt-lockup-view-model id="overlay-live"><ytd-thumbnail-overlay-time-status-renderer id="ov-live" overlay-style="LIVE"></ytd-thumbnail-overlay-time-status-renderer><a href="/watch?v=x">live</a></yt-lockup-view-model>
          <yt-lockup-view-model id="overlay-upcoming"><ytd-thumbnail-overlay-time-status-renderer id="ov-up" overlay-style="UPCOMING"></ytd-thumbnail-overlay-time-status-renderer><a href="/watch?v=x">up</a></yt-lockup-view-model>
          <ytd-compact-video-renderer id="compact-live"><div class="yt-badge-shape--live"></div><a href="/watch?v=x">live</a></ytd-compact-video-renderer>
          <ytd-compact-video-renderer id="compact-upcoming"><div class="yt-badge-shape--upcoming"></div><a href="/watch?v=x">up</a></ytd-compact-video-renderer>
        </ytd-watch-next-secondary-results-renderer>
      </ytd-watch-flexy>
      <ytd-browse page-subtype="home" id="home">
        <yt-lockup-view-model id="home-mix"><a href="/watch?v=x&list=RDMC">home mix</a></yt-lockup-view-model>
        <ytd-compact-video-renderer id="home-live"><div class="yt-badge-shape--live"></div><a href="/watch?v=x">home live</a></ytd-compact-video-renderer>
      </ytd-browse>`,
      async ({ evalPage }) => {
        const res = await evalPage(`(() => {
          const toggle = (attr, fn) => {
            document.documentElement.setAttribute('data-zm-' + attr, 'true');
            const out = fn();
            document.documentElement.removeAttribute('data-zm-' + attr);
            return out;
          };
          const mixes = ['#mix-amp', '#mix-q', '#mix-radio', '#mix-collection', '#compact-radio', '#compact-video-rd', '#compact-playlist-rd'];
          const live = ['#live-kw', '#live-thumb', '#live-camel', '#live-camel-thumb', '#upcoming-kw', '#upcoming-thumb', '#upcoming-camel', '#upcoming-camel-thumb', '#live-alt', '#live-now', '#overlay-live', '#overlay-upcoming', '#compact-live', '#compact-upcoming'];
          const preserved = ['#regular-lockup', '#regular-compact', '#non-rd-playlist'];
          const offWatch = ['#home-mix', '#home-live'];
          const report = (targets) => {
            const out = {};
            for (const sel of targets) out[sel] = vis(sel);
            return out;
          };
          return {
            mixesHidden: toggle('yt_video_hideSuggestedMixes', () => ({
              targets: report(mixes),
              preserved: report(preserved),
              offWatch: report(offWatch),
            })),
            liveHidden: toggle('yt_video_hideSuggestedLive', () => ({
              targets: report(live),
              preserved: report(preserved),
              offWatch: report(offWatch),
            })),
          };
        })()`);

        const allHidden = (obj) => Object.values(obj).every((v) => !v);
        const allVisible = (obj) => Object.values(obj).every((v) => v);

        assert.equal(allHidden(res.mixesHidden.targets), true, 'mixes not hidden: ' + JSON.stringify(res.mixesHidden.targets));
        assert.equal(allVisible(res.mixesHidden.preserved), true, 'mixes broke preserved: ' + JSON.stringify(res.mixesHidden.preserved));
        assert.equal(allVisible(res.mixesHidden.offWatch), true, 'mixes bled off watch: ' + JSON.stringify(res.mixesHidden.offWatch));

        assert.equal(allHidden(res.liveHidden.targets), true, 'live not hidden: ' + JSON.stringify(res.liveHidden.targets));
        assert.equal(allVisible(res.liveHidden.preserved), true, 'live broke preserved: ' + JSON.stringify(res.liveHidden.preserved));
        assert.equal(allVisible(res.liveHidden.offWatch), true, 'live bled off watch: ' + JSON.stringify(res.liveHidden.offWatch));
      }
    );
  });

  it('video hideWatchAndPlay hides Watch & Play cards in both right-sidebar scopes and preserves regular suggestions and off-watch pages', async () => {
    await withFixturePage(
      `<ytd-app>
        <ytd-watch-flexy id="watch">
          <div id="secondary">
            <ytd-watch-next-secondary-results-renderer id="sec"></ytd-watch-next-secondary-results-renderer>
          </div>
        </ytd-watch-flexy>
        <ytd-watch-flexy id="watch-narrow">
          <div id="below-narrow">
            <ytd-watch-next-secondary-results-renderer id="sec-narrow"></ytd-watch-next-secondary-results-renderer>
          </div>
        </ytd-watch-flexy>
        <ytd-browse page-subtype="home" id="home"></ytd-browse>
        <ytd-browse page-subtype="playables" id="playables-page"></ytd-browse>
      </ytd-app>`,
      async ({ evalPage }) => {
        const res = await evalPage(`(() => {
          const targets = [
            ['hcp-portrait', '<ytd-horizontal-card-list-renderer has-portrait-mini-app></ytd-horizontal-card-list-renderer>'],
            ['hcp-square', '<ytd-horizontal-card-list-renderer has-square-mini-app></ytd-horizontal-card-list-renderer>'],
            ['hcp-skinny', '<ytd-horizontal-card-list-renderer has-skinny-width-portrait-mini-app></ytd-horizontal-card-list-renderer>'],
            ['hcp-minigame', '<ytd-horizontal-card-list-renderer><ytd-mini-game-card-view-model></ytd-mini-game-card-view-model></ytd-horizontal-card-list-renderer>'],
            ['hcp-minigame-plain', '<ytd-horizontal-card-list-renderer><mini-game-card-view-model></mini-game-card-view-model></ytd-horizontal-card-list-renderer>'],
            ['hcp-minigame-dismissed', '<ytd-horizontal-card-list-renderer><dismissed-mini-game-card-view-model></dismissed-mini-game-card-view-model></ytd-horizontal-card-list-renderer>'],
            ['hcp-playables-rel', '<ytd-horizontal-card-list-renderer><a href="/playables/Ugkx1">play</a></ytd-horizontal-card-list-renderer>'],
            ['hcp-playables-abs', '<ytd-horizontal-card-list-renderer><a href="https://www.youtube.com/playables/Ugkx2">play</a></ytd-horizontal-card-list-renderer>'],
            ['grid-minigame', '<grid-shelf-view-model><ytd-mini-game-card-view-model></ytd-mini-game-card-view-model></grid-shelf-view-model>'],
            ['grid-playables', '<grid-shelf-view-model><a href="/playables/Ugkx3">play</a></grid-shelf-view-model>'],
            ['hshelf-minigame', '<horizontal-shelf-view-model><dismissed-mini-game-card-view-model></dismissed-mini-game-card-view-model></horizontal-shelf-view-model>'],
            ['hshelf-playables', '<horizontal-shelf-view-model><a href="https://www.youtube.com/playables/Ugkx4">play</a></horizontal-shelf-view-model>'],
            ['rich-section-minigame', '<ytd-rich-section-renderer><ytd-mini-game-card-view-model></ytd-mini-game-card-view-model></ytd-rich-section-renderer>'],
            ['rich-section-playables', '<ytd-rich-section-renderer><a href="/playables/Ugkx5">play</a></ytd-rich-section-renderer>'],
            ['rich-shelf-minigame', '<ytd-rich-shelf-renderer><mini-game-card-view-model></mini-game-card-view-model></ytd-rich-shelf-renderer>'],
            ['rich-shelf-playables', '<ytd-rich-shelf-renderer><a href="/playables/Ugkx6">play</a></ytd-rich-shelf-renderer>'],
            ['shelf-minigame', '<ytd-shelf-renderer><ytd-mini-game-card-view-model></ytd-mini-game-card-view-model></ytd-shelf-renderer>'],
            ['shelf-playables', '<ytd-shelf-renderer><a href="https://www.youtube.com/playables/Ugkx7">play</a></ytd-shelf-renderer>'],
            ['reel-minigame', '<ytd-reel-shelf-renderer><dismissed-mini-game-card-view-model></dismissed-mini-game-card-view-model></ytd-reel-shelf-renderer>'],
            ['reel-playables', '<ytd-reel-shelf-renderer><a href="/playables/Ugkx8">play</a></ytd-reel-shelf-renderer>'],
            ['rich-item-minigame', '<ytd-rich-item-renderer><ytd-mini-game-card-view-model></ytd-mini-game-card-view-model></ytd-rich-item-renderer>'],
            ['rich-item-playables', '<ytd-rich-item-renderer><a href="https://www.youtube.com/playables/Ugkx9">play</a></ytd-rich-item-renderer>'],
            ['item-section-dedicated', '<ytd-item-section-renderer><ytd-mini-game-card-view-model></ytd-mini-game-card-view-model></ytd-item-section-renderer>'],
            ['item-section-playables', '<ytd-item-section-renderer><a href="/playables/Ugkx10">play</a></ytd-item-section-renderer>'],
            ['lockup-playables', '<yt-lockup-view-model><a href="/playables/Ugkx11">play</a></yt-lockup-view-model>'],
            ['lockup-playables-abs', '<yt-lockup-view-model><a href="https://www.youtube.com/playables/Ugkx12">play</a></yt-lockup-view-model>'],
            ['compact-playables', '<ytd-compact-video-renderer><a href="/playables/Ugkx13">play</a></ytd-compact-video-renderer>'],
            ['compact-playables-abs', '<ytd-compact-video-renderer><a href="https://www.youtube.com/playables/Ugkx14">play</a></ytd-compact-video-renderer>'],
            ['mini-game-standalone', '<ytd-mini-game-card-view-model></ytd-mini-game-card-view-model>'],
            ['mini-game-plain-standalone', '<mini-game-card-view-model></mini-game-card-view-model>'],
            ['mini-game-dismissed-standalone', '<dismissed-mini-game-card-view-model></dismissed-mini-game-card-view-model>'],
          ];
          const preserved = [
            ['regular-lockup', '<yt-lockup-view-model><a href="/watch?v=abc">regular</a></yt-lockup-view-model>'],
            ['regular-compact', '<ytd-compact-video-renderer><a href="/watch?v=def">regular</a></ytd-compact-video-renderer>'],
            ['regular-radio', '<ytd-compact-radio-renderer><a href="/watch?v=ghi">radio</a></ytd-compact-radio-renderer>'],
            ['shorts-reel-shelf', '<ytd-reel-shelf-renderer><a href="/shorts/xyz">shorts</a></ytd-reel-shelf-renderer>'],
            ['hcp-chapters', '<ytd-horizontal-card-list-renderer><ytd-macro-markers-list-item-renderer></ytd-macro-markers-list-item-renderer></ytd-horizontal-card-list-renderer>'],
            ['hcp-gaming', '<ytd-horizontal-card-list-renderer><ytd-game-card-renderer></ytd-game-card-renderer></ytd-horizontal-card-list-renderer>'],
            ['grid-regular', '<grid-shelf-view-model><yt-lockup-view-model><a href="/watch?v=jkl">v</a></yt-lockup-view-model></grid-shelf-view-model>'],
          ];
          const mount = (containerSel, prefix) => {
            const container = document.querySelector(containerSel);
            for (const [name, html] of [...targets, ...preserved]) {
              const wrap = document.createElement('template');
              wrap.innerHTML = html.trim();
              const el = wrap.content.firstElementChild;
              el.id = prefix + '-' + name;
              container.appendChild(el);
            }
            // Mixed section: Watch & Play card list AND a regular lockup in the SAME item-section.
            const mixed = document.createElement('ytd-item-section-renderer');
            mixed.id = prefix + '-mixed-section';
            mixed.innerHTML = '<ytd-horizontal-card-list-renderer has-portrait-mini-app id="' + prefix + '-mixed-hcp"></ytd-horizontal-card-list-renderer>' +
              '<yt-lockup-view-model><a href="/watch?v=mno">regular</a></yt-lockup-view-model>';
            container.appendChild(mixed);
          };
          mount('#sec', 'wide');
          mount('#sec-narrow', 'narrow');

          // Off-watch Playables content must never be affected.
          document.querySelector('#home').innerHTML =
            '<ytd-rich-section-renderer id="home-wp"><ytd-mini-game-card-view-model></ytd-mini-game-card-view-model></ytd-rich-section-renderer>' +
            '<yt-lockup-view-model id="home-lockup"><a href="/playables/Ugkx20">play</a></yt-lockup-view-model>';
          document.querySelector('#playables-page').innerHTML =
            '<ytd-rich-item-renderer id="playables-item"><a href="/playables/Ugkx21">play</a></ytd-rich-item-renderer>';

          const targetsReport = (prefix) => {
            const out = {};
            for (const [name] of targets) out[name] = vis('#' + prefix + '-' + name);
            return out;
          };
          const preservedReport = (prefix) => {
            const out = {};
            for (const [name] of preserved) out[name] = vis('#' + prefix + '-' + name);
            return out;
          };
          const offReport = () => ({
            homeWp: vis('#home-wp'),
            homeLockup: vis('#home-lockup'),
            playablesItem: vis('#playables-item'),
          });

          const baselineWide = targetsReport('wide');
          const baselineNarrow = targetsReport('narrow');
          const baselinePreserved = { ...preservedReport('wide'), ...preservedReport('narrow') };
          const baselineOff = offReport();

          document.documentElement.setAttribute('data-zm-yt_video_hideWatchAndPlay', 'true');
          const toggledWide = targetsReport('wide');
          const toggledNarrow = targetsReport('narrow');
          const toggledPreserved = { ...preservedReport('wide'), ...preservedReport('narrow') };
          const toggledOff = offReport();
          const toggledMixed = {
            wideSection: vis('#wide-mixed-section'),
            wideInnerHcp: vis('#wide-mixed-hcp'),
            narrowSection: vis('#narrow-mixed-section'),
            narrowInnerHcp: vis('#narrow-mixed-hcp'),
          };
          document.documentElement.removeAttribute('data-zm-yt_video_hideWatchAndPlay');

          return { baselineWide, baselineNarrow, baselinePreserved, baselineOff, toggledWide, toggledNarrow, toggledPreserved, toggledOff, toggledMixed };
        })()`);

        const allTrue = (obj) => Object.values(obj).every(Boolean);
        const allFalse = (obj) => Object.values(obj).every((v) => v === false);

        assert.equal(allTrue(res.baselineWide), true, 'baseline wide targets must start visible: ' + JSON.stringify(res.baselineWide));
        assert.equal(allTrue(res.baselineNarrow), true, 'baseline narrow targets must start visible: ' + JSON.stringify(res.baselineNarrow));
        assert.equal(allTrue(res.baselinePreserved), true, 'baseline preserved must start visible: ' + JSON.stringify(res.baselinePreserved));
        assert.equal(allTrue(res.baselineOff), true, 'baseline off-watch content must start visible');

        assert.equal(allFalse(res.toggledWide), true, 'wide sidebar targets not hidden: ' + JSON.stringify(res.toggledWide));
        assert.equal(allFalse(res.toggledNarrow), true, 'narrow sidebar targets not hidden: ' + JSON.stringify(res.toggledNarrow));
        assert.equal(allTrue(res.toggledPreserved), true, 'preserved suggestions broken: ' + JSON.stringify(res.toggledPreserved));
        assert.equal(res.toggledMixed.wideSection, true, 'mixed section containing a regular lockup must stay visible');
        assert.equal(res.toggledMixed.wideInnerHcp, false, 'Watch & Play card list inside the mixed section must hide');
        assert.equal(res.toggledMixed.narrowSection, true, 'narrow mixed section must stay visible');
        assert.equal(res.toggledMixed.narrowInnerHcp, false, 'narrow mixed inner card list must hide');
        assert.equal(allTrue(res.toggledOff), true, 'off-watch Playables content bled into: ' + JSON.stringify(res.toggledOff));
      }
    );
  });

  it('DebugSnapshot watch.watchAndPlayVisible tracks Watch & Play visibility in both sidebar scopes', async () => {
    await withFixturePage(
      `<ytd-app>
        <ytd-watch-flexy id="watch">
          <div id="secondary">
            <ytd-watch-next-secondary-results-renderer id="sec">
              <ytd-horizontal-card-list-renderer has-portrait-mini-app id="hcp">
                <ytd-mini-game-card-view-model></ytd-mini-game-card-view-model>
              </ytd-horizontal-card-list-renderer>
              <yt-lockup-view-model id="regular"><a href="/watch?v=abc">regular</a></yt-lockup-view-model>
            </ytd-watch-next-secondary-results-renderer>
          </div>
        </ytd-watch-flexy>
      </ytd-app>`,
      async ({ evalPage }) => {
        const before = await evalPage(`window.ZenEngine.debugCollector()`);
        assert.equal(before.watch.watchAndPlayVisible, true, 'Watch & Play must report visible before toggling');
        assert.equal(typeof before.watch.watchAndPlayVisible, 'boolean', 'watchAndPlayVisible must be a boolean');

        await evalPage(`document.documentElement.setAttribute('data-zm-yt_video_hideWatchAndPlay', 'true')`);
        const after = await evalPage(`window.ZenEngine.debugCollector()`);
        assert.equal(after.watch.watchAndPlayVisible, false, 'Watch & Play must report hidden once the toggle hides it');

        // Narrow layout: renderer relocated under #below must still be tracked.
        await evalPage(`(() => {
          document.documentElement.removeAttribute('data-zm-yt_video_hideWatchAndPlay');
          const below = document.createElement('div');
          below.id = 'below';
          below.innerHTML = '<ytd-watch-next-secondary-results-renderer><ytd-mini-game-card-view-model id="below-game"></ytd-mini-game-card-view-model></ytd-watch-next-secondary-results-renderer>';
          document.querySelector('#watch').appendChild(below);
        })()`);
        const narrow = await evalPage(`window.ZenEngine.debugCollector()`);
        assert.equal(narrow.watch.watchAndPlayVisible, true, '#below narrow-layout renderer must count as visible');
        await evalPage(`document.documentElement.setAttribute('data-zm-yt_video_hideWatchAndPlay', 'true')`);
        const narrowHidden = await evalPage(`window.ZenEngine.debugCollector()`);
        assert.equal(narrowHidden.watch.watchAndPlayVisible, false, '#below narrow-layout renderer must hide with the toggle');

        // No Watch & Play content at all -> false (privacy-safe boolean, never throws).
        await evalPage(`(() => {
          document.documentElement.removeAttribute('data-zm-yt_video_hideWatchAndPlay');
          document.querySelector('#watch').innerHTML = '<div id="secondary"><ytd-watch-next-secondary-results-renderer><yt-lockup-view-model><a href="/watch?v=abc">regular</a></yt-lockup-view-model></ytd-watch-next-secondary-results-renderer></div>';
        })()`);
        const none = await evalPage(`window.ZenEngine.debugCollector()`);
        assert.equal(none.watch.watchAndPlayVisible, false, 'no Watch & Play content must report false');
      },
      { injectMainJs: true }
    );
  });

  it('video channel info, comment badges, Shop, and Hype toggles hide only their targets and preserve siblings and decoys', async () => {
    await withFixturePage(
      `<ytd-app>
      <ytd-watch-flexy id="watch">
        <ytd-video-owner-renderer id="owner">
          <a href="/@veritasium" class="yt-simple-endpoint" id="owner-link"><img id="avatar" src="x"></a>
          <a href="/@veritasium/membership" class="yt-simple-endpoint" id="owner-other-link">Other</a>
          <div id="channel-name">Veritasium</div>
          <div id="upload-info"><ytd-badge-supported-renderer id="badge"></ytd-badge-supported-renderer></div>
          <yt-formatted-string id="owner-sub-count">12.4M subscribers</yt-formatted-string>
          <button id="sponsor-button">Become a member</button>
          <yt-button-view-model id="subscribe-button"><button>Subscribe</button></yt-button-view-model>
        </ytd-video-owner-renderer>
        <div id="flexible-item-buttons">
          <yt-button-view-model id="shop-flex"><button aria-label="Shop">Shop</button></yt-button-view-model>
          <yt-button-view-model id="shop-flex-zh"><button aria-label="購物">購物</button></yt-button-view-model>
          <yt-button-view-model id="shop-flex-store"><button aria-label="商店">商店</button></yt-button-view-model>
          <yt-button-view-model id="hype-flex"><button aria-label="Hype">Hype</button></yt-button-view-model>
          <yt-button-view-model id="hype-flex-zh"><button aria-label="熱推">熱推</button></yt-button-view-model>
          <yt-button-view-model id="hype-flex-tui"><button aria-label="推一波">推一波</button></yt-button-view-model>
          <yt-button-view-model id="hype-flex-promote"><button aria-label="推廣">推廣</button></yt-button-view-model>
          <yt-button-view-model id="share-flex"><button aria-label="Share">Share</button></yt-button-view-model>
          <yt-button-view-model id="save-flex"><button aria-label="Save">Save</button></yt-button-view-model>
          <yt-button-view-model id="download-flex"><button aria-label="Download">Download</button></yt-button-view-model>
          <yt-button-view-model id="clip-flex"><button aria-label="Clip">Clip</button></yt-button-view-model>
          <yt-button-view-model id="shop-flex-icon"><button><svg><path d="M16 6h4a2 2 0 012 2v10a4 4 0 01-4 4H6"></path></svg></button></yt-button-view-model>
          <yt-button-view-model id="hype-flex-icon"><button><svg><path d="M10.374 1.52a1 1 0 00-.543.805"></path></svg></button></yt-button-view-model>
          <yt-button-view-model id="decoy-shopify"><button aria-label="Shopify Partner">Shopify</button></yt-button-view-model>
          <yt-button-view-model id="decoy-hyperlink"><button aria-label="Hyperlink">Hyperlink</button></yt-button-view-model>
        </div>
        <div id="top-level-buttons-computed">
          <yt-button-view-model id="shop-top"><button aria-label="Shop now">Shop now</button></yt-button-view-model>
          <yt-button-view-model id="hype-top"><button aria-label="Hype now">Hype now</button></yt-button-view-model>
          <yt-button-view-model id="share-top"><button aria-label="Share">Share</button></yt-button-view-model>
        </div>
        <ytd-merch-shelf-renderer id="merch"></ytd-merch-shelf-renderer>
        <ytd-comments id="comments">
          <div id="pinned-comment-badge"></div>
          <div id="creator-heart"></div>
          <div id="paid-comment-chip"></div>
          <ytd-author-comment-badge-renderer id="author-badge"></ytd-author-comment-badge-renderer>
          <div id="sponsor-comment-badge"></div>
          <div id="comment-thread"><span id="comment-body">Great video</span><a id="author-name" href="/@user">Author</a><span id="timestamp">2 hours ago</span></div>
          <ytd-comment-replies-renderer id="replies">Replies</ytd-comment-replies-renderer>
        </ytd-comments>
      </ytd-watch-flexy>
      <ytd-popup-container>
        <ytd-menu-service-item-renderer id="menu-shop"><div aria-label="Shop">Shop</div></ytd-menu-service-item-renderer>
        <yt-list-item-view-model id="li-shop-zh"><button aria-label="購物">購物</button></yt-list-item-view-model>
        <yt-list-item-view-model id="li-hype"><button aria-label="Hype">Hype</button></yt-list-item-view-model>
        <yt-list-item-view-model id="li-hype-zh"><button aria-label="熱推">熱推</button></yt-list-item-view-model>
        <yt-list-item-view-model id="li-share"><button aria-label="Share">Share</button></yt-list-item-view-model>
        <yt-list-item-view-model id="li-save"><button aria-label="Save">Save</button></yt-list-item-view-model>
        <yt-list-item-view-model id="li-download"><button aria-label="Download">Download</button></yt-list-item-view-model>
        <yt-list-item-view-model id="li-clip"><button aria-label="Clip">Clip</button></yt-list-item-view-model>
        <ytd-menu-service-item-renderer id="menu-shop-icon"><button><svg><path d="M16 6h4a2 2 0 012 2v10a4 4 0 01-4 4H6"></path></svg></button></ytd-menu-service-item-renderer>
        <yt-list-item-view-model id="li-shop-icon"><button><svg><path d="M16 6h4a2 2 0 012 2v10a4 4 0 01-4 4H6"></path></svg></button></yt-list-item-view-model>
        <ytd-menu-service-item-renderer id="menu-hype-icon"><button><svg><path d="M10.374 1.52a1 1 0 00-.543.805"></path></svg></button></ytd-menu-service-item-renderer>
        <yt-list-item-view-model id="li-hype-icon"><button><svg><path d="M10.374 1.52a1 1 0 00-.543.805"></path></svg></button></yt-list-item-view-model>
      </ytd-popup-container>
      </ytd-app>`,
      async ({ evalPage }) => {
        const res = await evalPage(`(() => {
          const toggle = (attr, fn) => {
            document.documentElement.setAttribute('data-zm-' + attr, 'true');
            const out = fn();
            document.documentElement.removeAttribute('data-zm-' + attr);
            return out;
          };
          const report = (targets) => {
            const out = {};
            for (const sel of targets) out[sel] = vis(sel);
            return out;
          };
          const shopTargets = ['#shop-flex', '#shop-flex-zh', '#shop-flex-store', '#shop-top', '#menu-shop', '#li-shop-zh', '#shop-flex-icon', '#menu-shop-icon', '#li-shop-icon'];
          const hypeTargets = ['#hype-flex', '#hype-flex-zh', '#hype-flex-tui', '#hype-flex-promote', '#hype-top', '#li-hype', '#li-hype-zh', '#hype-flex-icon', '#menu-hype-icon', '#li-hype-icon'];
          const siblingTargets = ['#share-flex', '#save-flex', '#download-flex', '#clip-flex', '#share-top', '#li-share', '#li-save', '#li-download', '#li-clip'];
          const decoyTargets = ['#decoy-shopify', '#decoy-hyperlink'];
          const channelTargets = ['#avatar', '#channel-name', '#badge', '#owner-link'];
          const channelGuard = ['#owner-sub-count', '#sponsor-button', '#subscribe-button', '#owner-other-link'];
          const commentTargets = ['#pinned-comment-badge', '#creator-heart', '#paid-comment-chip', '#author-badge', '#sponsor-comment-badge'];
          const commentGuard = ['#comment-body', '#author-name', '#timestamp', '#replies'];
          return {
            channel: toggle('yt_video_hideChannelInfo', () => ({ targets: report(channelTargets), guard: report(channelGuard) })),
            comments: toggle('yt_video_hideCommentBadges', () => ({ targets: report(commentTargets), guard: report(commentGuard) })),
            shop: toggle('yt_video_hideShopButton', () => ({
              targets: report(shopTargets),
              siblings: report(siblingTargets),
              decoys: report(decoyTargets),
              merch: vis('#merch'),
            })),
            hype: toggle('yt_video_hideHypeButton', () => ({
              targets: report(hypeTargets),
              siblings: report(siblingTargets),
              decoys: report(decoyTargets),
              merch: vis('#merch'),
            })),
          };
        })()`);

        const allHidden = (obj) => Object.values(obj).every((v) => !v);
        const allVisible = (obj) => Object.values(obj).every((v) => v);

        assert.equal(allHidden(res.channel.targets), true, 'channel targets not hidden: ' + JSON.stringify(res.channel.targets));
        assert.equal(allVisible(res.channel.guard), true, 'channel guard broken: ' + JSON.stringify(res.channel.guard));

        assert.equal(allHidden(res.comments.targets), true, 'comment badges not hidden: ' + JSON.stringify(res.comments.targets));
        assert.equal(allVisible(res.comments.guard), true, 'comment guard broken: ' + JSON.stringify(res.comments.guard));

        assert.equal(allHidden(res.shop.targets), true, 'shop targets not hidden: ' + JSON.stringify(res.shop.targets));
        assert.equal(allVisible(res.shop.siblings), true, 'shop broke siblings: ' + JSON.stringify(res.shop.siblings));
        assert.equal(allVisible(res.shop.decoys), true, 'shop hit decoys: ' + JSON.stringify(res.shop.decoys));
        assert.equal(res.shop.merch, true, 'shop hid merch shelf');

        assert.equal(allHidden(res.hype.targets), true, 'hype targets not hidden: ' + JSON.stringify(res.hype.targets));
        assert.equal(allVisible(res.hype.siblings), true, 'hype broke siblings: ' + JSON.stringify(res.hype.siblings));
        assert.equal(allVisible(res.hype.decoys), true, 'hype hit decoys: ' + JSON.stringify(res.hype.decoys));
        assert.equal(res.hype.merch, true, 'hype hid merch shelf');
      }
    );
  });

  it('yt_video_* popup menu rules stay inert while <ytd-watch-flexy> is hidden or absent, and activate when it is visible', async () => {
    await withFixturePage(
      `<ytd-app id="app">
        <ytd-watch-flexy id="wf" hidden>
          <div id="flexible-item-buttons">
            <yt-button-view-model id="ab-share"><button aria-label="Share"><svg><path d="M10 3.158c.226"></path></svg></button></yt-button-view-model>
          </div>
        </ytd-watch-flexy>
        <ytd-popup-container id="popup">
          <ytd-menu-service-item-renderer id="p-share"><div aria-label="Share">Share</div></ytd-menu-service-item-renderer>
          <yt-list-item-view-model id="p-ask"><div aria-label="Ask">Ask</div></yt-list-item-view-model>
          <ytd-menu-service-item-renderer id="p-save"><div aria-label="Save">Save</div></ytd-menu-service-item-renderer>
          <yt-list-item-view-model id="p-thanks"><div aria-label="Thanks">Thanks</div></yt-list-item-view-model>
          <ytd-menu-service-item-download-renderer id="p-download"><div>Download</div></ytd-menu-service-item-download-renderer>
          <ytd-menu-service-item-renderer id="p-clip"><svg><path d="M6 2.002a4 4 0 00-4 4"></path></svg></ytd-menu-service-item-renderer>
          <ytd-menu-service-item-renderer id="p-report"><svg><path d="m4 2.999 8-2v18l-8-2"></path></svg></ytd-menu-service-item-renderer>
          <ytd-menu-service-item-renderer id="p-store"><button><svg><path d="M16 6h4a2 2 0 012 2v10a4 4 0 01-4 4H6"></path></svg></button></ytd-menu-service-item-renderer>
          <yt-list-item-view-model id="p-shop"><button><svg><path d="M16 6h4a2 2 0 012 2v10a4 4 0 01-4 4H6"></path></svg></button></yt-list-item-view-model>
          <ytd-menu-service-item-renderer id="p-hype"><button><svg><path d="M10.374 1.52a1 1 0 00-.543.805"></path></svg></button></ytd-menu-service-item-renderer>
        </ytd-popup-container>
      </ytd-app>`,
      async ({ evalPage }) => {
        const res = await evalPage(`(() => {
          const toggles = [
            ['yt_video_hideShareButton', '#p-share'],
            ['yt_video_hideAskButton', '#p-ask'],
            ['yt_video_hideSaveButton', '#p-save'],
            ['yt_video_hideThanksButton', '#p-thanks'],
            ['yt_video_hideDownloadButton', '#p-download'],
            ['yt_video_hideClipButton', '#p-clip'],
            ['yt_video_hideReportButton', '#p-report'],
            ['yt_video_hideStore', '#p-store'],
            ['yt_video_hideShopButton', '#p-shop'],
            ['yt_video_hideHypeButton', '#p-hype'],
          ];
          const allIds = toggles.map(([, target]) => target);
          const wf = document.querySelector('#wf');
          const snapshot = () => toggles.map(([attr, target]) => {
            document.documentElement.setAttribute('data-zm-' + attr, 'true');
            const abShare = document.querySelector('#ab-share');
            const out = {
              attr,
              targetHidden: !vis(target),
              anyPopupHidden: allIds.some((id) => !vis(id)),
              actionBarHidden: abShare ? !vis('#ab-share') : null,
            };
            document.documentElement.removeAttribute('data-zm-' + attr);
            return out;
          });

          // SPA navigation away: <ytd-watch-flexy hidden> stays in the DOM with popups mounted.
          const hiddenWatch = snapshot();
          // Back on Watch: only the hidden attribute is removed.
          wf.removeAttribute('hidden');
          const visibleWatch = snapshot();
          // Watch container fully unmounted.
          wf.remove();
          const removedWatch = snapshot();

          return { hiddenWatch, visibleWatch, removedWatch };
        })()`);

        for (const row of res.hiddenWatch) {
          assert.equal(row.targetHidden, false, `${row.attr} must not hide its popup target while <ytd-watch-flexy hidden>`);
          assert.equal(row.anyPopupHidden, false, `${row.attr} must not hide any popup item while <ytd-watch-flexy hidden>`);
        }
        for (const row of res.visibleWatch) {
          assert.equal(row.targetHidden, true, `${row.attr} must hide its popup target on a visible Watch page`);
        }
        assert.equal(
          res.visibleWatch.find((r) => r.attr === 'yt_video_hideShareButton').actionBarHidden,
          true,
          'hideShareButton must still hide the Watch action-bar Share button when <ytd-watch-flexy> is visible'
        );
        for (const row of res.removedWatch) {
          assert.equal(row.targetHidden, false, `${row.attr} must not hide its popup target when <ytd-watch-flexy> is absent`);
          assert.equal(row.anyPopupHidden, false, `${row.attr} must not hide any popup item when <ytd-watch-flexy> is absent`);
        }
      }
    );
  });

  it('every YouTube option in popup.js parses into at least one valid CSS rule in Chromium (no dropped selectors)', async () => {
    const popupKeys = extractYouTubePopupOptionIds();
    assert.ok(popupKeys.length >= 142, `expected >= 142 YouTube options, got ${popupKeys.length}`);
    assert.ok(popupKeys.includes('yt_global_hideAllShorts'), 'missing yt_global_hideAllShorts in popup option ids');
    assert.ok(popupKeys.includes('yt_global_hideAllAds'), 'missing yt_global_hideAllAds in popup option ids');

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

  it('all Home, Subscriptions, and Search CSS selectors are scoped to their own page containers', async () => {
    const splitTopLevelSelectors = (selectorText) => {
      const parts = [];
      let depth = 0;
      let start = 0;
      for (let i = 0; i < selectorText.length; i += 1) {
        const ch = selectorText[i];
        if (ch === '(' || ch === '[') depth += 1;
        else if (ch === ')' || ch === ']') depth = Math.max(0, depth - 1);
        else if (ch === ',' && depth === 0) {
          parts.push(selectorText.slice(start, i).trim());
          start = i + 1;
        }
      }
      parts.push(selectorText.slice(start).trim());
      return parts.filter(Boolean);
    };

    const PAGE_SCOPE_RULES = [
      { attrRe: /data-zm-yt_home_/i, requiredScope: 'ytd-browse[page-subtype="home"]' },
      { attrRe: /data-zm-yt_subscriptions_/i, requiredScope: 'ytd-browse[page-subtype="subscriptions"]' },
      { attrRe: /data-zm-yt_channel_/i, requiredScope: 'ytd-browse[page-subtype="channels"]' },
      { attrRe: /data-zm-yt_search_/i, requiredScope: 'ytd-search' },
      { attrRe: /data-zm-yt_shorts_/i, requiredScope: 'ytd-shorts' },
    ];

    const findUnscopedSelectors = (selectorTexts) => {
      const violations = [];
      for (const raw of selectorTexts) {
        for (const sel of splitTopLevelSelectors(raw)) {
          for (const rule of PAGE_SCOPE_RULES) {
            if (rule.attrRe.test(sel) && !sel.includes(rule.requiredScope)) {
              violations.push({ selector: sel, missingScope: rule.requiredScope });
            }
          }
        }
      }
      return violations;
    };

    // Sanity check: confirm validator catches an unscoped Home selector (non-tautological guard).
    assert.equal(
      findUnscopedSelectors(['html[data-zm-yt_home_hideWatchedProgress] yt-thumbnail-overlay-progress-bar-view-model']).length,
      1
    );

    await withFixturePage('<div></div>', async ({ evalPage }) => {
      const selectorTexts = await evalPage(`(() => {
        const sheet = document.styleSheets[0];
        const flatten = (rules) => Array.from(rules).flatMap((r) =>
          r.cssRules && r.cssRules.length > 0 ? flatten(r.cssRules) : (r.selectorText ? [r.selectorText] : [])
        );
        return flatten(sheet.cssRules);
      })()`);

      assert.ok(selectorTexts.length >= 80, `expected >= 80 parsed CSS rules, got ${selectorTexts.length}`);
      assert.deepEqual(
        findUnscopedSelectors(selectorTexts),
        [],
        'Found page-specific YouTube CSS selectors missing their required page scope'
      );
    });
  });

  it('all yt_video_* action-bar/menu CSS selectors are scoped and avoid loose English aria-label*= substring matches', async () => {
    const splitTopLevelSelectors = (selectorText) => {
      const parts = [];
      let depth = 0;
      let start = 0;
      for (let i = 0; i < selectorText.length; i += 1) {
        const ch = selectorText[i];
        if (ch === '(' || ch === '[') depth += 1;
        else if (ch === ')' || ch === ']') depth = Math.max(0, depth - 1);
        else if (ch === ',' && depth === 0) {
          parts.push(selectorText.slice(start, i).trim());
          start = i + 1;
        }
      }
      parts.push(selectorText.slice(start).trim());
      return parts.filter(Boolean);
    };

    const findVideoSelectorViolations = (selectorTexts) => {
      const violations = [];
      for (const raw of selectorTexts) {
        for (const sel of splitTopLevelSelectors(raw)) {
          if (!/data-zm-yt_video_/i.test(sel)) continue;

          if (
            /\b(yt-list-item-view-model|ytd-menu-service-item-renderer|ytd-menu-service-item-download-renderer)\b/i.test(sel) &&
            !/ytd-app:has\(ytd-watch-flexy:not\(\[hidden\]\)\)\s+ytd-popup-container\b/i.test(sel)
          ) {
            violations.push({
              selector: sel,
              reason: 'missing ytd-app:has(ytd-watch-flexy:not([hidden])) ytd-popup-container Watch scope for menu item',
            });
          }

          if (
            /(#flexible-item-buttons|#top-level-buttons-computed)\b/i.test(sel) &&
            !/\bytd-watch-flexy\b/i.test(sel)
          ) {
            violations.push({ selector: sel, reason: 'missing ytd-watch-flexy scope for watch action bar' });
          }

          const substrRe = /\[aria-label\*="([^"]+)"[^\]]*\]/gi;
          let m;
          while ((m = substrRe.exec(sel))) {
            if (/[a-z]/i.test(m[1])) {
              violations.push({
                selector: sel,
                reason: `loose English substring aria-label*="${m[1]}" (use word-bounded ~= or exact =)`,
              });
            }
          }
        }
      }
      return violations;
    };

    // Non-tautological sanity checks: validator must flag every unscoped anti-pattern and allow valid ones.
    assert.equal(
      findVideoSelectorViolations([
        'html[data-zm-yt_video_hideStore] yt-list-item-view-model:has([aria-label="購物"])',
      ]).length,
      1
    );
    assert.equal(
      findVideoSelectorViolations([
        'html[data-zm-yt_video_hideStore] #flexible-item-buttons yt-button-view-model:has(button[aria-label="Shop" i])',
      ]).length,
      1
    );
    assert.equal(
      findVideoSelectorViolations([
        'html[data-zm-yt_video_hideStore] ytd-popup-container yt-list-item-view-model:has([aria-label~="Shop" i])',
      ]).length,
      1
    );
    // ytd-popup-container alone is NOT enough: the Watch-visibility scope must be present.
    assert.equal(
      findVideoSelectorViolations([
        'html[data-zm-yt_video_hideStore] ytd-app:has(ytd-watch-flexy[hidden]) ytd-popup-container yt-list-item-view-model:has([aria-label~="Shop" i])',
      ]).length,
      1
    );
    assert.equal(
      findVideoSelectorViolations([
        'html[data-zm-yt_video_hideDownloadButton] ytd-menu-service-item-download-renderer',
      ]).length,
      1
    );
    // Properly scoped, but still using a loose English substring match.
    assert.equal(
      findVideoSelectorViolations([
        'html[data-zm-yt_video_hideStore] ytd-app:has(ytd-watch-flexy:not([hidden])) ytd-popup-container yt-list-item-view-model:has([aria-label*="Shop" i])',
      ]).length,
      1
    );
    assert.deepEqual(
      findVideoSelectorViolations([
        'html[data-zm-yt_video_hideSaveButton] ytd-watch-flexy #flexible-item-buttons yt-button-view-model:has(button[aria-label~="Save" i], button[aria-label*="儲存"])',
        'html[data-zm-yt_video_hideStore] ytd-app:has(ytd-watch-flexy:not([hidden])) ytd-popup-container yt-list-item-view-model:has([aria-label~="Shop" i], [aria-label="購物"])',
        'html[data-zm-yt_video_hideDownloadButton] ytd-app:has(ytd-watch-flexy:not([hidden])) ytd-popup-container ytd-menu-service-item-download-renderer',
      ]),
      []
    );

    await withFixturePage('<div></div>', async ({ evalPage }) => {
      const selectorTexts = await evalPage(`(() => {
        const sheet = document.styleSheets[0];
        const flatten = (rules) => Array.from(rules).flatMap((r) =>
          r.cssRules && r.cssRules.length > 0 ? flatten(r.cssRules) : (r.selectorText ? [r.selectorText] : [])
        );
        return flatten(sheet.cssRules);
      })()`);

      assert.deepEqual(
        findVideoSelectorViolations(selectorTexts),
        [],
        'Found yt_video_* CSS selectors violating menu/watch scoping or English aria-label*= guardrail'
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

  it('YouTube debug snapshot exposes playerUi displays, watchedProgressVisible, AI summary counts, subscriptions sections, and sanitizeHref null-guards fragment/javascript hrefs', async () => {
    await withFixturePage(
      `<ytd-app>
        <ytd-guide-renderer>
          <div id="sections">
            <ytd-guide-section-renderer>
              <div id="items">
                <ytd-guide-entry-renderer id="frag-entry"><a href="#frag">Frag</a></ytd-guide-entry-renderer>
                <ytd-guide-entry-renderer id="js-entry"><a href="javascript:void(0)">JS</a></ytd-guide-entry-renderer>
                <ytd-guide-entry-renderer id="feed-entry"><a href="/feed/history">History</a></ytd-guide-entry-renderer>
              </div>
            </ytd-guide-section-renderer>
          </div>
        </ytd-guide-renderer>
        <ytd-browse page-subtype="home">
          <ytd-rich-grid-renderer>
            <yt-thumbnail-overlay-progress-bar-view-model id="progress-vm"></yt-thumbnail-overlay-progress-bar-view-model>
          </ytd-rich-grid-renderer>
        </ytd-browse>
        <ytd-search>
          <ytd-video-renderer>
            <ytd-expandable-metadata-renderer is-ai-summary id="ai-meta"></ytd-expandable-metadata-renderer>
            <ytd-expandable-metadata-renderer show-prominent-label id="ch-meta">
              <ytd-horizontal-card-list-renderer><ytd-macro-markers-list-item-renderer></ytd-macro-markers-list-item-renderer></ytd-horizontal-card-list-renderer>
            </ytd-expandable-metadata-renderer>
            <yt-thumbnail-overlay-progress-bar-view-model id="search-prog"></yt-thumbnail-overlay-progress-bar-view-model>
          </ytd-video-renderer>
          <yt-expandable-metadata-view-model id="ai-vm2"></yt-expandable-metadata-view-model>
        </ytd-search>
        <ytd-watch-flexy>
          <div id="cinematics"></div>
          <button class="ytp-button ytp-autonav-toggle" id="autoplay-outer-snap">
            <div class="ytp-autonav-toggle-button" id="autoplay-btn" style="display:none"></div>
          </button>
          <div class="ytp-chapter-container" id="chapter-ctr"></div>
          <div class="ytp-heat-map" id="heatmap"></div>
          <div class="ytp-paid-content-overlay" id="paid-ov"></div>
          <ytd-watch-metadata>
            <div id="flexible-item-buttons">
              <yt-button-view-model id="snap-shop-btn"><button aria-label="Shop">Shop</button></yt-button-view-model>
            </div>
            <div id="above-the-fold">
              <div id="description">Description text</div>
            </div>
          </ytd-watch-metadata>
          <ytd-watch-next-secondary-results-renderer>
            <yt-thumbnail-overlay-progress-bar-view-model id="watch-prog"></yt-thumbnail-overlay-progress-bar-view-model>
          </ytd-watch-next-secondary-results-renderer>
          <ytd-comments id="comments">
            <ytd-comment-simplebox-renderer id="comment-box"></ytd-comment-simplebox-renderer>
          </ytd-comments>
        </ytd-watch-flexy>
        <ytd-browse page-subtype="subscriptions">
          <ytd-rich-grid-renderer>
            <ytd-rich-item-renderer>
              <yt-thumbnail-overlay-progress-bar-view-model id="subs-prog"></yt-thumbnail-overlay-progress-bar-view-model>
            </ytd-rich-item-renderer>
          </ytd-rich-grid-renderer>
          <ytd-rich-section-renderer id="subs-sec">
            <ytd-rich-shelf-renderer id="subs-shelf"><a href="/watch?v=abc">shelf</a></ytd-rich-shelf-renderer>
          </ytd-rich-section-renderer>
        </ytd-browse>
        <ytd-browse page-subtype="channels">
          <ytd-rich-grid-renderer>
            <ytd-rich-item-renderer>
              <yt-thumbnail-overlay-progress-bar-view-model id="chan-prog"></yt-thumbnail-overlay-progress-bar-view-model>
            </ytd-rich-item-renderer>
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
              local: { get: async () => ({ zm_settings_youtube: {} }) },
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
        const dom = snap.dom;

        // sanitizeHref null-guards: fragment-only and javascript: hrefs become null
        const guideItems = dom.sidebar.sections[0].items;
        assert.equal(guideItems[0].href, null, 'fragment-only href must sanitize to null');
        assert.equal(guideItems[1].href, null, 'javascript: href must sanitize to null');
        assert.equal(guideItems[2].href, '/feed/history');
        const serialized = JSON.stringify(snap);
        assert.equal(serialized.includes('javascript:'), false, 'must not leak javascript: hrefs');

        // home.watchedProgressVisible
        assert.equal(dom.home.watchedProgressVisible, true);

        // search AI summary, chapters, and watched progress fields
        assert.equal(dom.search.aiSummaryCount, 2);
        assert.equal(dom.search.aiSummaryVisible, true);
        assert.equal(dom.search.chaptersCount, 1);
        assert.equal(dom.search.chaptersVisible, true);
        assert.equal(dom.search.watchedProgressVisible, true);

        // watch.playerUi displays (autoplayDisplay must prefer outer .ytp-autonav-toggle even when inner is hidden)
        assert.ok(dom.watch.playerUi, 'watch.playerUi must exist');
        for (const key of ['cinematicsDisplay', 'autoplayDisplay', 'chaptersDisplay', 'heatMapDisplay', 'paidPromoDisplay', 'commentInputDisplay']) {
          assert.equal(typeof dom.watch.playerUi[key], 'string', `playerUi.${key} must be a display string`);
        }
        assert.notEqual(dom.watch.playerUi.autoplayDisplay, 'none', 'autoplayDisplay must reflect visible outer .ytp-autonav-toggle');
        assert.ok(dom.watch.descDisplay, 'descDisplay must resolve via #above-the-fold #description');
        assert.equal(typeof dom.watch.shopButtonDisplay, 'string');
        assert.notEqual(dom.watch.shopButtonDisplay, 'none');
        assert.equal(dom.watch.watchedProgressVisible, true);

        // subscriptions & channel fields
        assert.ok(Array.isArray(dom.subscriptions.sections), 'subscriptions.sections must be an array');
        assert.equal(dom.subscriptions.sections.length, 1);
        assert.equal(dom.subscriptions.sections[0].hasRichShelf, true);
        assert.equal(dom.subscriptions.richItemCount, 1);
        assert.equal(dom.subscriptions.watchedProgressVisible, true);
        assert.equal(dom.channel.richItemCount, 1);
        assert.equal(dom.channel.watchedProgressVisible, true);
      }
    );
  });

  it('yt-list-item-view-model hides Chinese non-button aria-labels, SYSTEM_CHANNELS preserves public Explore IDs, and subscriptions.hasRichShelf excludes grid-shelf-view-model', async () => {
    await withFixturePage(
      `<ytd-app>
        <ytd-watch-flexy></ytd-watch-flexy>
        <ytd-popup-container>
          <yt-list-item-view-model id="li-share-zh"><div aria-label="分享">分享</div></yt-list-item-view-model>
          <yt-list-item-view-model id="li-save-zh"><div aria-label="儲存">儲存</div></yt-list-item-view-model>
          <yt-list-item-view-model id="li-thanks-zh"><div aria-label="超級感謝">超級感謝</div></yt-list-item-view-model>
          <yt-list-item-view-model id="li-dl-zh"><div aria-label="下載">下載</div></yt-list-item-view-model>
          <yt-list-item-view-model id="li-clip-zh"><div aria-label="剪輯">剪輯</div></yt-list-item-view-model>
          <yt-list-item-view-model id="li-report-zh"><div aria-label="檢舉">檢舉</div></yt-list-item-view-model>
        </ytd-popup-container>
        <ytd-guide-renderer>
          <div id="sections">
            <ytd-guide-section-renderer>
              <div id="items">
                <ytd-guide-entry-renderer><a href="/channel/UCEgdi0XIXXZ-qJOFPf4JSKw">Sports</a></ytd-guide-entry-renderer>
                <ytd-guide-entry-renderer><a href="/channel/UCYfdidRxbB8Qhf0Nx7ioOYw">News</a></ytd-guide-entry-renderer>
                <ytd-guide-entry-renderer><a href="/channel/UCrpQ4p1Ql_hG8rKXIKM1MOQ">Fashion</a></ytd-guide-entry-renderer>
                <ytd-guide-entry-renderer><a href="/channel/UCkYQyvc_i9hXEo4xic9Hh2g">Shopping</a></ytd-guide-entry-renderer>
                <ytd-guide-entry-renderer><a href="/channel/UCPrivateSecretChannel88">Private</a></ytd-guide-entry-renderer>
              </div>
            </ytd-guide-section-renderer>
          </div>
        </ytd-guide-renderer>
        <ytd-browse page-subtype="subscriptions">
          <ytd-rich-section-renderer id="sub-rich"><ytd-rich-shelf-renderer></ytd-rich-shelf-renderer></ytd-rich-section-renderer>
          <ytd-rich-section-renderer id="sub-grid"><grid-shelf-view-model></grid-shelf-view-model></ytd-rich-section-renderer>
        </ytd-browse>
      </ytd-app>`,
      async ({ evalPage }) => {
        const zhRes = await evalPage(`(() => {
          const check = (attr, sel) => {
            document.documentElement.setAttribute(attr, 'true');
            const hidden = !vis(sel);
            document.documentElement.removeAttribute(attr);
            return hidden;
          };
          return {
            share: check('data-zm-yt_video_hideShareButton', '#li-share-zh'),
            save: check('data-zm-yt_video_hideSaveButton', '#li-save-zh'),
            thanks: check('data-zm-yt_video_hideThanksButton', '#li-thanks-zh'),
            download: check('data-zm-yt_video_hideDownloadButton', '#li-dl-zh'),
            clip: check('data-zm-yt_video_hideClipButton', '#li-clip-zh'),
            report: check('data-zm-yt_video_hideReportButton', '#li-report-zh'),
          };
        })()`);
        assert.deepEqual(zhRes, {
          share: true,
          save: true,
          thanks: true,
          download: true,
          clip: true,
          report: true,
        });

        await evalPage(`window.ZenEngine = { init() {}, registerDebugCollector(fn) { this.debugCollector = fn; } };\n${YT_MAIN_JS}`);
        const snap = await evalPage(`window.ZenEngine.debugCollector()`);
        const hrefs = snap.sidebar.sections[0].items.map((i) => i.href);
        assert.deepEqual(hrefs, [
          '/channel/UCEgdi0XIXXZ-qJOFPf4JSKw',
          '/channel/UCYfdidRxbB8Qhf0Nx7ioOYw',
          '/channel/UCrpQ4p1Ql_hG8rKXIKM1MOQ',
          '/channel/UCkYQyvc_i9hXEo4xic9Hh2g',
          '/channel/<id>',
        ]);
        assert.equal(snap.subscriptions.sections[0].hasRichShelf, true);
        assert.equal(snap.subscriptions.sections[1].hasRichShelf, false);
      }
    );
  });

  it('GridFixer reschedules column alignment when data-zm-yt_home_hidefeedshelves toggles', async () => {
    await withFixturePage(
      `<ytd-app>
        <ytd-browse page-subtype="home">
          <ytd-rich-grid-renderer>
            <div id="contents">
              <ytd-rich-item-renderer id="gi0"></ytd-rich-item-renderer>
              <ytd-rich-item-renderer id="gi1"></ytd-rich-item-renderer>
              <ytd-rich-item-renderer id="gi2"></ytd-rich-item-renderer>
              <ytd-rich-item-renderer id="gi3"></ytd-rich-item-renderer>
              <ytd-rich-item-renderer id="gi4"></ytd-rich-item-renderer>
              <ytd-rich-item-renderer id="gi5"></ytd-rich-item-renderer>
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
              local: { get: async () => ({ zm_settings_youtube: {} }) },
              onChanged: { addListener() {} },
            },
          };
        })()`);
        await evalPage(CORE_CONTENT_JS);
        await evalPage(YT_MAIN_JS);

        // Wait for GridFixer's initial 500ms update pass
        await evalPage(`new Promise((resolve) => setTimeout(resolve, 700))`);
        const before = await evalPage(`({
          gi0: document.querySelector('#gi0').hasAttribute('is-in-first-column'),
          gi1: document.querySelector('#gi1').hasAttribute('is-in-first-column'),
        })`);
        assert.deepEqual(before, { gi0: true, gi1: false });

        // Hide the first item and toggle hidefeedshelves: GridFixer must reschedule and realign columns
        await evalPage(`(() => {
          document.querySelector('#gi0').style.display = 'none';
          document.documentElement.setAttribute('data-zm-yt_home_hidefeedshelves', 'true');
        })()`);
        await evalPage(`new Promise((resolve) => setTimeout(resolve, 200))`);
        const after = await evalPage(`({
          gi0: document.querySelector('#gi0').hasAttribute('is-in-first-column'),
          gi1: document.querySelector('#gi1').hasAttribute('is-in-first-column'),
        })`);
        assert.deepEqual(after, { gi0: false, gi1: true });
      }
    );
  });

  it('GridFixer reschedules column alignment when data-zm-yt_home_hideMixes, hideLiveVideos, or hideFeedNudge toggles', async () => {
    await withFixturePage(
      `<ytd-app>
        <ytd-browse page-subtype="home">
          <ytd-rich-grid-renderer style="--ytd-rich-grid-items-per-row: 3">
            <div id="contents">
              <ytd-rich-item-renderer id="gi0"><a href="/watch?v=m1&amp;list=RDm1"></a></ytd-rich-item-renderer>
              <ytd-rich-item-renderer id="gi1"><yt-badge-shape class="yt-badge-shape--live"></yt-badge-shape></ytd-rich-item-renderer>
              <ytd-rich-item-renderer id="gi2"></ytd-rich-item-renderer>
              <ytd-rich-item-renderer id="gi3"></ytd-rich-item-renderer>
              <ytd-rich-item-renderer id="gi4"></ytd-rich-item-renderer>
              <ytd-rich-section-renderer id="nudge-section"><ytd-feed-nudge-renderer></ytd-feed-nudge-renderer></ytd-rich-section-renderer>
              <ytd-rich-item-renderer id="gi5"></ytd-rich-item-renderer>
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
              local: { get: async () => ({ zm_settings_youtube: {} }) },
              onChanged: { addListener() {} },
            },
          };
        })()`);
        await evalPage(CORE_CONTENT_JS);
        await evalPage(YT_MAIN_JS);

        const firstColIds = () => evalPage(`
          Array.from(document.querySelectorAll('#contents ytd-rich-item-renderer[is-in-first-column]')).map(el => el.id)
        `);

        // Wait for GridFixer's initial 500ms update pass; 3 cols with a section reset before gi5
        await evalPage(`new Promise((resolve) => setTimeout(resolve, 700))`);
        assert.deepEqual(await firstColIds(), ['gi0', 'gi3', 'gi5']);

        // hideMixes hides gi0 (RD playlist link): gi1 takes column 0, shifting gi3/gi4
        await evalPage(`document.documentElement.setAttribute('data-zm-yt_home_hideMixes', 'true')`);
        await evalPage(`new Promise((resolve) => setTimeout(resolve, 200))`);
        assert.deepEqual(await firstColIds(), ['gi1', 'gi4', 'gi5']);

        // hideLiveVideos additionally hides gi1 (live badge): gi2 takes column 0
        await evalPage(`document.documentElement.setAttribute('data-zm-yt_home_hideLiveVideos', 'true')`);
        await evalPage(`new Promise((resolve) => setTimeout(resolve, 200))`);
        assert.deepEqual(await firstColIds(), ['gi2', 'gi5']);

        // Reset to baseline, then hideFeedNudge removes the section column reset: gi5 no
        // longer lands on column 0 because counting continues through the hidden section
        await evalPage(`(() => {
          document.documentElement.removeAttribute('data-zm-yt_home_hideMixes');
          document.documentElement.removeAttribute('data-zm-yt_home_hideLiveVideos');
        })()`);
        await evalPage(`new Promise((resolve) => setTimeout(resolve, 200))`);
        assert.deepEqual(await firstColIds(), ['gi0', 'gi3', 'gi5']);
        await evalPage(`document.documentElement.setAttribute('data-zm-yt_home_hideFeedNudge', 'true')`);
        await evalPage(`new Promise((resolve) => setTimeout(resolve, 200))`);
        assert.deepEqual(await firstColIds(), ['gi0', 'gi3']);
      }
    );
  });

  it('F4 cross-page hideWatchedProgress and videosPerRow work on Subscriptions, Channel, Search, and Watch without cross-page bleed', async () => {
    await withFixturePage(
      `<ytd-app>
        <ytd-browse page-subtype="home" hidden>
          <ytd-rich-grid-renderer id="home-grid">
            <div id="contents">
              <ytd-rich-item-renderer>
                <yt-thumbnail-overlay-progress-bar-view-model id="home-prog"></yt-thumbnail-overlay-progress-bar-view-model>
              </ytd-rich-item-renderer>
            </div>
          </ytd-rich-grid-renderer>
        </ytd-browse>
        <ytd-browse page-subtype="subscriptions">
          <ytd-rich-grid-renderer id="subs-grid">
            <div id="contents">
              <ytd-rich-item-renderer id="s0"><yt-thumbnail-overlay-progress-bar-view-model id="subs-prog-vm"></yt-thumbnail-overlay-progress-bar-view-model></ytd-rich-item-renderer>
              <ytd-rich-item-renderer id="s1"><ytd-thumbnail-overlay-resume-playback-renderer id="subs-prog-old"></ytd-thumbnail-overlay-resume-playback-renderer></ytd-rich-item-renderer>
              <ytd-rich-item-renderer id="s2"></ytd-rich-item-renderer>
              <ytd-rich-item-renderer id="s3"></ytd-rich-item-renderer>
              <ytd-rich-item-renderer id="s4"></ytd-rich-item-renderer>
            </div>
          </ytd-rich-grid-renderer>
        </ytd-browse>
        <ytd-browse page-subtype="channels">
          <ytd-rich-grid-renderer id="chan-grid">
            <div id="contents">
              <ytd-rich-item-renderer id="c0"><yt-thumbnail-overlay-progress-bar-view-model id="chan-prog-vm"></yt-thumbnail-overlay-progress-bar-view-model></ytd-rich-item-renderer>
              <ytd-rich-item-renderer id="c1"><ytd-thumbnail-overlay-resume-playback-renderer id="chan-prog-old"></ytd-thumbnail-overlay-resume-playback-renderer></ytd-rich-item-renderer>
              <ytd-rich-item-renderer id="c2"></ytd-rich-item-renderer>
              <ytd-rich-item-renderer id="c3"></ytd-rich-item-renderer>
              <ytd-rich-item-renderer id="c4"></ytd-rich-item-renderer>
            </div>
          </ytd-rich-grid-renderer>
        </ytd-browse>
        <ytd-search>
          <ytd-video-renderer>
            <yt-thumbnail-overlay-progress-bar-view-model id="search-prog-vm"></yt-thumbnail-overlay-progress-bar-view-model>
            <ytd-thumbnail-overlay-resume-playback-renderer id="search-prog-old"></ytd-thumbnail-overlay-resume-playback-renderer>
          </ytd-video-renderer>
        </ytd-search>
        <ytd-watch-flexy>
          <ytd-watch-next-secondary-results-renderer>
            <yt-thumbnail-overlay-progress-bar-view-model id="watch-prog-vm"></yt-thumbnail-overlay-progress-bar-view-model>
            <ytd-thumbnail-overlay-resume-playback-renderer id="watch-prog-old"></ytd-thumbnail-overlay-resume-playback-renderer>
          </ytd-watch-next-secondary-results-renderer>
        </ytd-watch-flexy>
      </ytd-app>`,
      async ({ evalPage, getExceptions }) => {
        const res = await evalPage(`(() => {
          const cols = (sel) => getComputedStyle(document.querySelector(sel)).getPropertyValue('--ytd-rich-grid-items-per-row').trim();
          const toggle = (attr, fn, val = 'true') => {
            document.documentElement.setAttribute(attr, val);
            const out = fn();
            document.documentElement.removeAttribute(attr);
            return out;
          };

          const baselineCols = { subs: cols('#subs-grid'), chan: cols('#chan-grid') };

          const subsProg = toggle('data-zm-yt_subscriptions_hideWatchedProgress', () => ({
            subsVm: vis('#subs-prog-vm'),
            subsOld: vis('#subs-prog-old'),
            chanKept: vis('#chan-prog-vm'),
            searchKept: vis('#search-prog-vm'),
            watchKept: vis('#watch-prog-vm'),
          }));

          const chanProg = toggle('data-zm-yt_channel_hideWatchedProgress', () => ({
            chanVm: vis('#chan-prog-vm'),
            chanOld: vis('#chan-prog-old'),
            subsKept: vis('#subs-prog-vm'),
            searchKept: vis('#search-prog-vm'),
            watchKept: vis('#watch-prog-vm'),
          }));

          const searchProg = toggle('data-zm-yt_search_hideWatchedProgress', () => ({
            searchVm: vis('#search-prog-vm'),
            searchOld: vis('#search-prog-old'),
            subsKept: vis('#subs-prog-vm'),
            chanKept: vis('#chan-prog-vm'),
            watchKept: vis('#watch-prog-vm'),
          }));

          const watchProg = toggle('data-zm-yt_video_hideWatchedProgress', () => ({
            watchVm: vis('#watch-prog-vm'),
            watchOld: vis('#watch-prog-old'),
            subsKept: vis('#subs-prog-vm'),
            chanKept: vis('#chan-prog-vm'),
            searchKept: vis('#search-prog-vm'),
          }));

          document.documentElement.setAttribute('data-zm-yt_subscriptions_videosPerRow', '5');
          document.documentElement.style.setProperty('--zm-yt_subscriptions_videosPerRow', '5');
          const subsManual = { subs: cols('#subs-grid'), chan: cols('#chan-grid') };
          document.documentElement.setAttribute('data-zm-yt_subscriptions_videosPerRowAuto', 'true');
          const subsAuto = { subs: cols('#subs-grid'), chan: cols('#chan-grid') };
          document.documentElement.removeAttribute('data-zm-yt_subscriptions_videosPerRowAuto');
          document.documentElement.removeAttribute('data-zm-yt_subscriptions_videosPerRow');
          document.documentElement.style.removeProperty('--zm-yt_subscriptions_videosPerRow');

          document.documentElement.setAttribute('data-zm-yt_channel_videosPerRow', '6');
          document.documentElement.style.setProperty('--zm-yt_channel_videosPerRow', '6');
          const chanManual = { subs: cols('#subs-grid'), chan: cols('#chan-grid') };
          document.documentElement.setAttribute('data-zm-yt_channel_videosPerRowAuto', 'true');
          const chanAuto = { subs: cols('#subs-grid'), chan: cols('#chan-grid') };
          document.documentElement.removeAttribute('data-zm-yt_channel_videosPerRowAuto');
          document.documentElement.removeAttribute('data-zm-yt_channel_videosPerRow');
          document.documentElement.style.removeProperty('--zm-yt_channel_videosPerRow');

          return { baselineCols, subsProg, chanProg, searchProg, watchProg, subsManual, subsAuto, chanManual, chanAuto };
        })()`);

        // Untouched subscriptions/channel grids must not be forced to 3 in baseline
        assert.deepEqual(res.baselineCols, { subs: '', chan: '' });
        assert.deepEqual(res.subsProg, { subsVm: false, subsOld: false, chanKept: true, searchKept: true, watchKept: true });
        assert.deepEqual(res.chanProg, { chanVm: false, chanOld: false, subsKept: true, searchKept: true, watchKept: true });
        assert.deepEqual(res.searchProg, { searchVm: false, searchOld: false, subsKept: true, chanKept: true, watchKept: true });
        assert.deepEqual(res.watchProg, { watchVm: false, watchOld: false, subsKept: true, chanKept: true, searchKept: true });
        assert.deepEqual(res.subsManual, { subs: '5', chan: '' });
        // Window width is 1440px -> auto breakpoint >= 1300px -> 4 cols
        assert.deepEqual(res.subsAuto, { subs: '4', chan: '' });
        assert.deepEqual(res.chanManual, { subs: '', chan: '6' });
        assert.deepEqual(res.chanAuto, { subs: '', chan: '4' });

        // Verify GridFixer reacts to data-zm-yt_subscriptions_videosPerRow changes on visible Subscriptions grid
        await evalPage(`new Promise(r => setTimeout(r, 650))`);
        await evalPage(`new Promise(r => {
          document.documentElement.setAttribute('data-zm-yt_subscriptions_videosPerRow', '4');
          document.documentElement.style.setProperty('--zm-yt_subscriptions_videosPerRow', '4');
          setTimeout(r, 200);
        })`);
        const subsFirstCol = await evalPage(`
          Array.from(document.querySelectorAll('#subs-grid ytd-rich-item-renderer[is-in-first-column]')).map(el => el.id)
        `);
        assert.deepEqual(getExceptions(), []);
        assert.deepEqual(subsFirstCol, ['s0', 's4']);
      },
      { injectMainJs: true }
    );
  });

  it('consolidated videosPerRowAuto columns respond per breakpoint without cross-page bleed', async () => {
    await withFixturePage(
      `<ytd-app>
        <ytd-browse page-subtype="home">
          <ytd-rich-grid-renderer id="home-grid"><ytd-rich-item-renderer></ytd-rich-item-renderer></ytd-rich-grid-renderer>
        </ytd-browse>
        <ytd-browse page-subtype="subscriptions">
          <ytd-rich-grid-renderer id="subs-grid"><ytd-rich-item-renderer></ytd-rich-item-renderer></ytd-rich-grid-renderer>
        </ytd-browse>
        <ytd-browse page-subtype="channels">
          <ytd-rich-grid-renderer id="chan-grid"><ytd-rich-item-renderer></ytd-rich-item-renderer></ytd-rich-grid-renderer>
        </ytd-browse>
      </ytd-app>`,
      async ({ evalPage, cdp, sessionId }) => {
        const setViewport = async (width) => {
          await cdp.send(
            'Emulation.setDeviceMetricsOverride',
            { width, height: 900, deviceScaleFactor: 1, mobile: false },
            sessionId
          );
          // Let the media queries settle before reading computed styles.
          await evalPage('new Promise((resolve) => requestAnimationFrame(() => resolve()))');
        };

        const cols = () =>
          evalPage(`(() => ({
            home: getComputedStyle(document.querySelector('#home-grid')).getPropertyValue('--ytd-rich-grid-items-per-row').trim(),
            subs: getComputedStyle(document.querySelector('#subs-grid')).getPropertyValue('--ytd-rich-grid-items-per-row').trim(),
            chan: getComputedStyle(document.querySelector('#chan-grid')).getPropertyValue('--ytd-rich-grid-items-per-row').trim(),
          }))()`);

        const breakpoints = [
          [599, '1'],
          [600, '2'],
          [949, '2'],
          [950, '3'],
          [1299, '3'],
          [1300, '4'],
          [1649, '4'],
          [1650, '5'],
          [1999, '5'],
          [2000, '6'],
        ];

        try {
          for (const [width, expected] of breakpoints) {
            await setViewport(width);

            // Only the Home toggle on: Home follows the breakpoint, the other
            // pages keep their native layout (no cross-page bleed).
            await evalPage(`(() => {
              document.documentElement.setAttribute('data-zm-yt_home_videosPerRowAuto', 'true');
            })()`);
            let res = await cols();
            assert.deepEqual(res, { home: expected, subs: '', chan: '' }, `width ${width} home-only`);

            // All three toggles on: every page follows the shared breakpoints.
            await evalPage(`(() => {
              document.documentElement.setAttribute('data-zm-yt_subscriptions_videosPerRowAuto', 'true');
              document.documentElement.setAttribute('data-zm-yt_channel_videosPerRowAuto', 'true');
            })()`);
            res = await cols();
            assert.deepEqual(
              res,
              { home: expected, subs: expected, chan: expected },
              `width ${width} all-pages`
            );

            await evalPage(`(() => {
              document.documentElement.removeAttribute('data-zm-yt_home_videosPerRowAuto');
              document.documentElement.removeAttribute('data-zm-yt_subscriptions_videosPerRowAuto');
              document.documentElement.removeAttribute('data-zm-yt_channel_videosPerRowAuto');
            })()`);
          }
        } finally {
          await cdp.send(
            'Emulation.setDeviceMetricsOverride',
            { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false },
            sessionId
          );
        }
      }
    );
  });

  it('popup resetSettings clears opt-in Subscriptions and Channel videosPerRow keys so grids revert to native layout', async () => {
    await withFixturePage(
      `<div id="site-name"></div><div id="options-container"></div><footer><button id="copy-debug-btn"></button><button id="reset-btn"></button></footer>`,
      async ({ evalPage }) => {
        const res = await evalPage(`(async () => {
          const store = {
            zm_settings_youtube: {
              yt_subscriptions_videosPerRow: '5',
              yt_channel_videosPerRow: '6',
              yt_home_hideAds: true,
            },
          };
          const sentMessages = [];
          window.chrome = {
            tabs: {
              query: async () => [{ id: 1, url: 'https://www.youtube.com/' }],
              sendMessage: (id, msg) => { sentMessages.push(msg); },
            },
            storage: {
              local: {
                get: async (key) => ({ [key]: store[key] }),
                set: async (obj) => { Object.assign(store, obj); },
              },
            },
          };
          ${POPUP_JS}
          const ytConfig = siteConfig.find((c) => c.siteKey === 'youtube');
          await resetSettings('youtube', ytConfig);
          const lastMsg = sentMessages[sentMessages.length - 1];
          return {
            hasSubsInStorage: Object.prototype.hasOwnProperty.call(store.zm_settings_youtube, 'yt_subscriptions_videosPerRow'),
            hasChanInStorage: Object.prototype.hasOwnProperty.call(store.zm_settings_youtube, 'yt_channel_videosPerRow'),
            subsMsgVal: lastMsg?.settings?.yt_subscriptions_videosPerRow,
            chanMsgVal: lastMsg?.settings?.yt_channel_videosPerRow,
            homeAdsInStorage: store.zm_settings_youtube.yt_home_hideAds,
          };
        })()`);

        assert.deepEqual(res, {
          hasSubsInStorage: false,
          hasChanInStorage: false,
          subsMsgVal: false,
          chanMsgVal: false,
          homeAdsInStorage: false,
        });
      }
    );
  });

  it('Subscriptions hideWatchedVideos hides watched rich/grid/video renderers without bleeding into Home or Channel', async () => {
    await withFixturePage(
      `<ytd-browse page-subtype="subscriptions">
        <ytd-rich-item-renderer id="sub-watched-vm">
          <yt-thumbnail-overlay-progress-bar-view-model></yt-thumbnail-overlay-progress-bar-view-model>
        </ytd-rich-item-renderer>
        <ytd-rich-item-renderer id="sub-watched-old">
          <ytd-thumbnail-overlay-resume-playback-renderer></ytd-thumbnail-overlay-resume-playback-renderer>
        </ytd-rich-item-renderer>
        <ytd-grid-video-renderer id="sub-grid-watched">
          <yt-thumbnail-overlay-progress-bar-view-model></yt-thumbnail-overlay-progress-bar-view-model>
        </ytd-grid-video-renderer>
        <ytd-video-renderer id="sub-list-watched">
          <ytd-thumbnail-overlay-resume-playback-renderer></ytd-thumbnail-overlay-resume-playback-renderer>
        </ytd-video-renderer>
        <ytd-rich-item-renderer id="sub-unwatched"><yt-thumbnail-view-model></yt-thumbnail-view-model></ytd-rich-item-renderer>
        <ytd-grid-video-renderer id="sub-grid-unwatched"><yt-thumbnail-view-model></yt-thumbnail-view-model></ytd-grid-video-renderer>
      </ytd-browse>
      <ytd-browse page-subtype="home">
        <ytd-rich-item-renderer id="home-watched">
          <yt-thumbnail-overlay-progress-bar-view-model></yt-thumbnail-overlay-progress-bar-view-model>
        </ytd-rich-item-renderer>
      </ytd-browse>
      <ytd-browse page-subtype="channels">
        <ytd-rich-item-renderer id="chan-watched">
          <ytd-thumbnail-overlay-resume-playback-renderer></ytd-thumbnail-overlay-resume-playback-renderer>
        </ytd-rich-item-renderer>
      </ytd-browse>`,
      async ({ evalPage }) => {
        const res = await evalPage(`(() => {
          document.documentElement.setAttribute('data-zm-yt_subscriptions_hideWatchedVideos', 'true');
          const on = {
            watchedVm: vis('#sub-watched-vm'),
            watchedOld: vis('#sub-watched-old'),
            gridWatched: vis('#sub-grid-watched'),
            listWatched: vis('#sub-list-watched'),
            unwatched: vis('#sub-unwatched'),
            gridUnwatched: vis('#sub-grid-unwatched'),
            homeKept: vis('#home-watched'),
            chanKept: vis('#chan-watched'),
          };
          document.documentElement.removeAttribute('data-zm-yt_subscriptions_hideWatchedVideos');
          const off = {
            watchedVm: vis('#sub-watched-vm'),
            watchedOld: vis('#sub-watched-old'),
            gridWatched: vis('#sub-grid-watched'),
            listWatched: vis('#sub-list-watched'),
          };
          return { on, off };
        })()`);

        assert.deepEqual(res.on, {
          watchedVm: false,
          watchedOld: false,
          gridWatched: false,
          listWatched: false,
          unwatched: true,
          gridUnwatched: true,
          homeKept: true,
          chanKept: true,
        });
        assert.deepEqual(res.off, {
          watchedVm: true,
          watchedOld: true,
          gridWatched: true,
          listWatched: true,
        });
      }
    );
  });

  it('Subscriptions hideLiveVideos hides Live/Upcoming items across all badge and overlay variants without bleeding into Home or Channel', async () => {
    await withFixturePage(
      `<ytd-browse page-subtype="subscriptions">
        <ytd-rich-item-renderer id="s-live-kebab"><span class="yt-badge-shape--live">LIVE</span></ytd-rich-item-renderer>
        <ytd-rich-item-renderer id="s-live-kebab-thumb"><span class="yt-badge-shape--thumbnail-live">LIVE</span></ytd-rich-item-renderer>
        <ytd-rich-item-renderer id="s-live-camel"><span class="ytBadgeShapeLive">LIVE</span></ytd-rich-item-renderer>
        <ytd-rich-item-renderer id="s-live-camel-thumb"><span class="ytBadgeShapeThumbnailLive">LIVE</span></ytd-rich-item-renderer>
        <ytd-rich-item-renderer id="s-upcoming-kebab"><span class="yt-badge-shape--upcoming">Upcoming</span></ytd-rich-item-renderer>
        <ytd-rich-item-renderer id="s-upcoming-kebab-thumb"><span class="yt-badge-shape--thumbnail-upcoming">Upcoming</span></ytd-rich-item-renderer>
        <ytd-rich-item-renderer id="s-upcoming-camel"><span class="ytBadgeShapeUpcoming">Upcoming</span></ytd-rich-item-renderer>
        <ytd-rich-item-renderer id="s-upcoming-camel-thumb"><span class="ytBadgeShapeThumbnailUpcoming">Upcoming</span></ytd-rich-item-renderer>
        <ytd-rich-item-renderer id="s-live-classic-alt"><span class="badge-style-type-live-now-alternate">LIVE</span></ytd-rich-item-renderer>
        <ytd-rich-item-renderer id="s-live-classic"><span class="badge-style-type-live-now">LIVE NOW</span></ytd-rich-item-renderer>
        <ytd-rich-item-renderer id="s-overlay-live"><ytd-thumbnail-overlay-time-status-renderer overlay-style="LIVE"></ytd-thumbnail-overlay-time-status-renderer></ytd-rich-item-renderer>
        <ytd-rich-item-renderer id="s-overlay-upcoming"><ytd-thumbnail-overlay-time-status-renderer overlay-style="UPCOMING"></ytd-thumbnail-overlay-time-status-renderer></ytd-rich-item-renderer>
        <ytd-rich-item-renderer id="s-modern-notify"><lockup-attachments-view-model><toggle-button-view-model></toggle-button-view-model></lockup-attachments-view-model></ytd-rich-item-renderer>
        <ytd-rich-item-renderer id="s-classic-notify"><ytd-rich-grid-media><div id="buttons"><ytd-toggle-button-renderer></ytd-toggle-button-renderer></div></ytd-rich-grid-media></ytd-rich-item-renderer>
        <ytd-grid-video-renderer id="s-grid-live"><span class="yt-badge-shape--live">LIVE</span></ytd-grid-video-renderer>
        <ytd-video-renderer id="s-list-upcoming"><span class="ytBadgeShapeUpcoming">Upcoming</span></ytd-video-renderer>
        <ytd-grid-video-renderer id="s-grid-classic-notify"><div id="buttons"><ytd-toggle-button-renderer></ytd-toggle-button-renderer></div></ytd-grid-video-renderer>
        <ytd-video-renderer id="s-list-classic-notify"><div id="buttons"><ytd-toggle-button-renderer></ytd-toggle-button-renderer></div></ytd-video-renderer>
        <ytd-rich-item-renderer id="s-regular"><yt-thumbnail-view-model></yt-thumbnail-view-model></ytd-rich-item-renderer>
        <ytd-grid-video-renderer id="s-grid-regular"><yt-thumbnail-view-model></yt-thumbnail-view-model></ytd-grid-video-renderer>
        <ytd-video-renderer id="s-list-regular"><yt-thumbnail-view-model></yt-thumbnail-view-model></ytd-video-renderer>
      </ytd-browse>
      <ytd-browse page-subtype="home">
        <ytd-rich-item-renderer id="home-live"><span class="yt-badge-shape--live">LIVE</span></ytd-rich-item-renderer>
      </ytd-browse>
      <ytd-browse page-subtype="channels">
        <ytd-rich-item-renderer id="chan-upcoming"><span class="yt-badge-shape--upcoming">Upcoming</span></ytd-rich-item-renderer>
      </ytd-browse>`,
      async ({ evalPage }) => {
        const res = await evalPage(`(() => {
          const liveIds = [
            's-live-kebab', 's-live-kebab-thumb', 's-live-camel', 's-live-camel-thumb',
            's-upcoming-kebab', 's-upcoming-kebab-thumb', 's-upcoming-camel', 's-upcoming-camel-thumb',
            's-live-classic-alt', 's-live-classic', 's-overlay-live', 's-overlay-upcoming',
            's-modern-notify', 's-classic-notify', 's-grid-live', 's-list-upcoming',
            's-grid-classic-notify', 's-list-classic-notify',
          ];
          document.documentElement.setAttribute('data-zm-yt_subscriptions_hideLiveVideos', 'true');
          const on = {
            liveHidden: liveIds.every((id) => !vis('#' + id)),
            regularRich: vis('#s-regular'),
            regularGrid: vis('#s-grid-regular'),
            regularList: vis('#s-list-regular'),
            homeKept: vis('#home-live'),
            chanKept: vis('#chan-upcoming'),
          };
          document.documentElement.removeAttribute('data-zm-yt_subscriptions_hideLiveVideos');
          const off = {
            allVisible: liveIds.every((id) => vis('#' + id)),
          };
          return { on, off };
        })()`);

        assert.deepEqual(res.on, {
          liveHidden: true,
          regularRich: true,
          regularGrid: true,
          regularList: true,
          homeKept: true,
          chanKept: true,
        });
        assert.deepEqual(res.off, { allVisible: true });
      }
    );
  });

  it('Subscriptions hideMembersOnly hides Members-Only items across badge, commerce, and aria-label variants without bleeding into Home or Channel', async () => {
    await withFixturePage(
      `<ytd-browse page-subtype="subscriptions">
        <ytd-rich-item-renderer id="m-classic"><span class="badge-style-type-members-only">Members only</span></ytd-rich-item-renderer>
        <ytd-rich-item-renderer id="m-commerce-kebab"><span class="yt-badge-shape--commerce">Member</span></ytd-rich-item-renderer>
        <ytd-rich-item-renderer id="m-commerce-camel"><span class="ytBadgeShapeCommerce">Member</span></ytd-rich-item-renderer>
        <ytd-rich-item-renderer id="m-membership-kebab"><span class="yt-badge-shape--membership">Member</span></ytd-rich-item-renderer>
        <ytd-rich-item-renderer id="m-membership-camel"><span class="ytBadgeShapeMembership">Member</span></ytd-rich-item-renderer>
        <ytd-grid-video-renderer id="m-aria-en"><a href="/watch?v=m1" aria-label="Members only">Video</a></ytd-grid-video-renderer>
        <ytd-video-renderer id="m-aria-en-case"><a href="/watch?v=m2" aria-label="MEMBERS ONLY">Video</a></ytd-video-renderer>
        <ytd-rich-item-renderer id="m-aria-zh-tw"><a href="/watch?v=m3" aria-label="會員專屬">Video</a></ytd-rich-item-renderer>
        <ytd-grid-video-renderer id="m-aria-zh-hk"><a href="/watch?v=m4" aria-label="僅限會員">Video</a></ytd-grid-video-renderer>
        <ytd-rich-item-renderer id="m-regular"><yt-thumbnail-view-model></yt-thumbnail-view-model></ytd-rich-item-renderer>
        <ytd-grid-video-renderer id="m-grid-regular"><yt-thumbnail-view-model></yt-thumbnail-view-model></ytd-grid-video-renderer>
        <ytd-video-renderer id="m-list-regular"><yt-thumbnail-view-model></yt-thumbnail-view-model></ytd-video-renderer>
      </ytd-browse>
      <ytd-browse page-subtype="home">
        <ytd-rich-item-renderer id="home-member"><span class="badge-style-type-members-only">Members only</span></ytd-rich-item-renderer>
      </ytd-browse>
      <ytd-browse page-subtype="channels">
        <ytd-rich-item-renderer id="chan-member"><span class="yt-badge-shape--membership">Member</span></ytd-rich-item-renderer>
      </ytd-browse>`,
      async ({ evalPage }) => {
        const res = await evalPage(`(() => {
          const memberIds = [
            'm-classic', 'm-commerce-kebab', 'm-commerce-camel', 'm-membership-kebab', 'm-membership-camel',
            'm-aria-en', 'm-aria-en-case', 'm-aria-zh-tw', 'm-aria-zh-hk',
          ];
          document.documentElement.setAttribute('data-zm-yt_subscriptions_hideMembersOnly', 'true');
          const on = {
            membersHidden: memberIds.every((id) => !vis('#' + id)),
            regularRich: vis('#m-regular'),
            regularGrid: vis('#m-grid-regular'),
            regularList: vis('#m-list-regular'),
            homeKept: vis('#home-member'),
            chanKept: vis('#chan-member'),
          };
          document.documentElement.removeAttribute('data-zm-yt_subscriptions_hideMembersOnly');
          const off = { allVisible: memberIds.every((id) => vis('#' + id)) };
          return { on, off };
        })()`);

        assert.deepEqual(res.on, {
          membersHidden: true,
          regularRich: true,
          regularGrid: true,
          regularList: true,
          homeKept: true,
          chanKept: true,
        });
        assert.deepEqual(res.off, { allVisible: true });
      }
    );
  });

  it('Subscriptions hideHeaderControls hides channel-management headers/controls while preserving shelves, videos, and the Shorts shelf container', async () => {
    await withFixturePage(
      `<ytd-browse page-subtype="subscriptions">
        <ytd-rich-section-renderer id="latest-section">
          <ytd-shelf-renderer id="latest-shelf">
            <div class="grid-subheader" id="latest-subheader"><a href="/feed/channels">Manage channels</a></div>
          </ytd-shelf-renderer>
        </ytd-rich-section-renderer>
        <ytd-shelf-renderer id="populated-shelf">
          <div id="title-container"><a href="/feed/subscriptions?flow=chip">New videos</a></div>
          <div class="grid-subheader" id="populated-subheader">Recent activity</div>
          <ytd-video-renderer id="populated-video1"><a href="/watch?v=p1">Video 1</a></ytd-video-renderer>
          <ytd-video-renderer id="populated-video2"><a href="/watch?v=p2">Video 2</a></ytd-video-renderer>
        </ytd-shelf-renderer>
        <ytd-rich-section-renderer id="shorts-section">
          <ytd-shelf-renderer id="shorts-shelf">
            <yt-button-view-model id="shorts-viewall"><a href="/feed/subscriptions/shorts">View all</a></yt-button-view-model>
            <ytd-rich-item-renderer id="shorts-item"><a href="/shorts/s1">Short</a></ytd-rich-item-renderer>
          </ytd-shelf-renderer>
        </ytd-rich-section-renderer>
        <ytd-rich-section-renderer id="relevant-section">
          <ytd-rich-shelf-renderer id="most-relevant"><a href="/watch?v=r1">Most relevant video</a></ytd-rich-shelf-renderer>
        </ytd-rich-section-renderer>
        <ytd-rich-grid-renderer id="subs-grid">
          <div id="header"><ytd-button-renderer id="flow-btn"><a href="/feed/subscriptions?flow=grid">Manage</a></ytd-button-renderer></div>
          <div id="contents">
            <ytd-rich-item-renderer id="grid-item1"><a href="/watch?v=g1">Grid video</a></ytd-rich-item-renderer>
          </div>
        </ytd-rich-grid-renderer>
      </ytd-browse>
      <div id="guide">
        <ytd-guide-entry-renderer id="sidebar-channels"><a href="/feed/channels">Channels sidebar entry</a></ytd-guide-entry-renderer>
      </div>
      <ytd-browse page-subtype="home">
        <ytd-rich-section-renderer id="home-latest-section">
          <ytd-shelf-renderer id="home-latest-shelf">
            <div class="grid-subheader"><a href="/feed/channels">Home manage channels</a></div>
          </ytd-shelf-renderer>
        </ytd-rich-section-renderer>
      </ytd-browse>`,
      async ({ evalPage }) => {
        const res = await evalPage(`(() => {
          const probe = () => ({
            latestSection: vis('#latest-section'),
            populatedShelf: vis('#populated-shelf'),
            populatedTitle: vis('#title-container'),
            populatedSubheader: vis('#populated-subheader'),
            populatedVideo1: vis('#populated-video1'),
            populatedVideo2: vis('#populated-video2'),
            shortsShelf: vis('#shorts-shelf'),
            shortsViewAll: vis('#shorts-viewall'),
            shortsItem: vis('#shorts-item'),
            mostRelevant: vis('#most-relevant'),
            gridHeader: vis('#subs-grid #header'),
            flowBtn: vis('#flow-btn'),
            gridItem: vis('#grid-item1'),
            sidebarChannels: vis('#sidebar-channels'),
            homeLatestSection: vis('#home-latest-section'),
          });
          const baseline = probe();
          document.documentElement.setAttribute('data-zm-yt_subscriptions_hideHeaderControls', 'true');
          const on = probe();
          document.documentElement.removeAttribute('data-zm-yt_subscriptions_hideHeaderControls');
          const off = probe();
          return { baseline, on, off };
        })()`);

        // Baseline and post-toggle-off state: everything visible
        for (const state of ['baseline', 'off']) {
          for (const [key, value] of Object.entries(res[state])) {
            assert.equal(value, true, `${state}: expected #${key} visible`);
          }
        }

        // Toggled on: header controls hidden, content preserved
        assert.deepEqual(res.on, {
          latestSection: false,
          populatedShelf: true,
          populatedTitle: false,
          populatedSubheader: false,
          populatedVideo1: true,
          populatedVideo2: true,
          shortsShelf: true,
          shortsViewAll: false,
          shortsItem: true,
          mostRelevant: true,
          gridHeader: false,
          flowBtn: false,
          gridItem: true,
          sidebarChannels: true,
          homeLatestSection: true,
        });
      }
    );
  });

  it('GridFixer reschedules column alignment when Subscriptions hideWatchedVideos, hideLiveVideos, hideMembersOnly, or hideHeaderControls toggles', async () => {
    await withFixturePage(
      `<ytd-app>
        <ytd-browse page-subtype="subscriptions">
          <ytd-rich-grid-renderer style="--ytd-rich-grid-items-per-row: 3">
            <div id="contents">
              <ytd-rich-item-renderer id="gi0">
                <yt-thumbnail-overlay-progress-bar-view-model></yt-thumbnail-overlay-progress-bar-view-model>
                <span class="yt-badge-shape--live">LIVE</span>
              </ytd-rich-item-renderer>
              <ytd-rich-item-renderer id="gi1"></ytd-rich-item-renderer>
              <ytd-rich-section-renderer id="latest-header">
                <ytd-shelf-renderer><div class="grid-subheader"><a href="/feed/channels">Manage channels</a></div></ytd-shelf-renderer>
              </ytd-rich-section-renderer>
              <ytd-rich-item-renderer id="gi2"><span class="badge-style-type-members-only">Members only</span></ytd-rich-item-renderer>
              <ytd-rich-item-renderer id="gi3"></ytd-rich-item-renderer>
              <ytd-rich-item-renderer id="gi4"></ytd-rich-item-renderer>
              <ytd-rich-item-renderer id="gi5"></ytd-rich-item-renderer>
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
              local: { get: async () => ({ zm_settings_youtube: {} }) },
              onChanged: { addListener() {} },
            },
          };
        })()`);
        await evalPage(CORE_CONTENT_JS);
        await evalPage(YT_MAIN_JS);

        const firstColIds = () => evalPage(`
          Array.from(document.querySelectorAll('#contents ytd-rich-item-renderer[is-in-first-column]')).map(el => el.id)
        `);
        const toggleAttr = (name) => evalPage(`(() => {
          document.documentElement.setAttribute('${name}', 'true');
          return new Promise((resolve) => setTimeout(resolve, 200));
        })()`).then(() => firstColIds()).then(async (ids) => {
          await evalPage(`document.documentElement.removeAttribute('${name}')`);
          await evalPage(`new Promise((resolve) => setTimeout(resolve, 200))`);
          return ids;
        });

        // Wait for GridFixer's initial 500ms update pass.
        // Baseline (3 per row): gi0 sits at column 0, the header section resets the row, gi2
        // starts a fresh row, then gi5 wraps into column 0.
        await evalPage(`new Promise((resolve) => setTimeout(resolve, 700))`);
        assert.deepEqual(await firstColIds(), ['gi0', 'gi2', 'gi5']);

        // hideWatchedVideos hides gi0 (column 0): gi1 is promoted into column 0
        assert.deepEqual(await toggleAttr('data-zm-yt_subscriptions_hideWatchedVideos'), ['gi1', 'gi2', 'gi5']);
        assert.deepEqual(await firstColIds(), ['gi0', 'gi2', 'gi5']);

        // hideLiveVideos also hides gi0 (it carries a live badge): gi1 is promoted into column 0
        assert.deepEqual(await toggleAttr('data-zm-yt_subscriptions_hideLiveVideos'), ['gi1', 'gi2', 'gi5']);
        assert.deepEqual(await firstColIds(), ['gi0', 'gi2', 'gi5']);

        // hideMembersOnly hides gi2: gi3 takes the fresh row after the header section reset
        assert.deepEqual(await toggleAttr('data-zm-yt_subscriptions_hideMembersOnly'), ['gi0', 'gi3']);
        assert.deepEqual(await firstColIds(), ['gi0', 'gi2', 'gi5']);

        // hideHeaderControls hides the empty header section (removing its column reset):
        // gi3 shifts into column 0 and gi5 drops out of the first column
        assert.deepEqual(await toggleAttr('data-zm-yt_subscriptions_hideHeaderControls'), ['gi0', 'gi3']);
        assert.deepEqual(await firstColIds(), ['gi0', 'gi2', 'gi5']);
      }
    );
  });

  // ---------------------------------------------------------------------------
  // Issue #33: Shorts player page category
  // ---------------------------------------------------------------------------

  it('Shorts player toggles hide only their own targets, keep player controls, and never bleed into Watch or Home', async () => {
    await withFixturePage(
      `<ytd-app>
        <ytd-shorts id="shorts">
          <div id="navigation-button-up"></div>
          <div id="navigation-button-down"></div>
          <div class="navigation-container"><button id="nav-inner-btn"></button></div>
          <reel-action-bar-view-model></reel-action-bar-view-model>
          <div class="ytReelPlayerOverlayViewModelActionsContainer"><button id="actions-wrap-btn"></button></div>
          <ytd-reel-player-overlay-renderer>
            <div id="actions"></div>
            <div class="metadata-container"></div>
            <div id="metapanel"></div>
          </ytd-reel-player-overlay-renderer>
          <yt-reel-metapanel-view-model></yt-reel-metapanel-view-model>
          <yt-shorts-suggested-action-view-model></yt-shorts-suggested-action-view-model>
          <div class="ytReelPlayerOverlayViewModelMetadataContainer"></div>
          <ytd-shorts-player-controls></ytd-shorts-player-controls>
        </ytd-shorts>
        <ytd-watch-flexy id="watch">
          <div id="navigation-button-up"></div>
          <div id="navigation-button-down"></div>
          <div class="navigation-container"></div>
          <reel-action-bar-view-model></reel-action-bar-view-model>
          <div class="ytReelPlayerOverlayViewModelActionsContainer"></div>
          <ytd-reel-player-overlay-renderer>
            <div id="actions"></div>
            <div class="metadata-container"></div>
            <div id="metapanel"></div>
          </ytd-reel-player-overlay-renderer>
          <yt-reel-metapanel-view-model></yt-reel-metapanel-view-model>
          <yt-shorts-suggested-action-view-model></yt-shorts-suggested-action-view-model>
          <div class="ytReelPlayerOverlayViewModelMetadataContainer"></div>
          <ytd-shorts-player-controls></ytd-shorts-player-controls>
        </ytd-watch-flexy>
        <ytd-browse page-subtype="home">
          <div class="navigation-container"></div>
          <reel-action-bar-view-model></reel-action-bar-view-model>
        </ytd-browse>
      </ytd-app>`,
      async ({ evalPage }) => {
        const res = await evalPage(`(() => {
          const snap = (sels) => Object.fromEntries(sels.map((sel) => [sel, vis(sel)]));
          const navTargets = ['#shorts #navigation-button-up', '#shorts #navigation-button-down', '#shorts .navigation-container'];
          const actionTargets = [
            '#shorts reel-action-bar-view-model',
            '#shorts .ytReelPlayerOverlayViewModelActionsContainer',
            '#shorts ytd-reel-player-overlay-renderer #actions',
          ];
          const overlayTargets = [
            '#shorts yt-reel-metapanel-view-model',
            '#shorts yt-shorts-suggested-action-view-model',
            '#shorts .ytReelPlayerOverlayViewModelMetadataContainer',
            '#shorts ytd-reel-player-overlay-renderer .metadata-container',
            '#shorts ytd-reel-player-overlay-renderer #metapanel',
          ];
          const keepVisible = [
            '#shorts ytd-shorts-player-controls',
            '#watch #navigation-button-up', '#watch #navigation-button-down', '#watch .navigation-container',
            '#watch reel-action-bar-view-model', '#watch .ytReelPlayerOverlayViewModelActionsContainer',
            '#watch ytd-reel-player-overlay-renderer #actions', '#watch ytd-reel-player-overlay-renderer .metadata-container',
            '#watch ytd-reel-player-overlay-renderer #metapanel',
            '#watch yt-reel-metapanel-view-model', '#watch yt-shorts-suggested-action-view-model',
            '#watch .ytReelPlayerOverlayViewModelMetadataContainer', '#watch ytd-shorts-player-controls',
            'ytd-browse[page-subtype="home"] .navigation-container',
            'ytd-browse[page-subtype="home"] reel-action-bar-view-model',
          ];

          const setAttr = (name) => document.documentElement.setAttribute(name, 'true');
          const clearAttrs = () => {
            for (const a of ['data-zm-yt_shorts_hideNavArrows', 'data-zm-yt_shorts_hideActionButtons', 'data-zm-yt_shorts_hideOverlayInfo', 'data-zm-yt_shorts_redirectToWatch']) {
              document.documentElement.removeAttribute(a);
            }
          };

          const out = {};
          out.baseline = snap([...navTargets, ...actionTargets, ...overlayTargets, ...keepVisible]);

          setAttr('data-zm-yt_shorts_hideNavArrows');
          out.navArrows = { targets: snap(navTargets), others: snap([...actionTargets, ...overlayTargets, ...keepVisible]) };
          clearAttrs();

          setAttr('data-zm-yt_shorts_hideActionButtons');
          out.actionButtons = { targets: snap(actionTargets), others: snap([...navTargets, ...overlayTargets, ...keepVisible]) };
          clearAttrs();

          setAttr('data-zm-yt_shorts_hideOverlayInfo');
          out.overlayInfo = { targets: snap(overlayTargets), others: snap([...navTargets, ...actionTargets, ...keepVisible]) };
          clearAttrs();

          // redirectToWatch suppresses the Shorts player UI (visibility) without touching Watch/Home
          setAttr('data-zm-yt_shorts_redirectToWatch');
          out.redirectVisibility = {
            shorts: getComputedStyle(document.getElementById('shorts')).visibility,
            watch: getComputedStyle(document.getElementById('watch')).visibility,
            home: getComputedStyle(document.querySelector('ytd-browse[page-subtype="home"]')).visibility,
            controlsStillInDom: !!document.querySelector('#shorts ytd-shorts-player-controls'),
            controlsDisplay: getComputedStyle(document.querySelector('#shorts ytd-shorts-player-controls')).display,
          };
          clearAttrs();
          out.afterClear = snap([...navTargets, ...actionTargets, ...overlayTargets, ...keepVisible]);
          return out;
        })()`);

        const allHidden = (obj) => Object.values(obj).every((v) => v === false);
        const allVisible = (obj) => Object.values(obj).every((v) => v === true);

        assert.ok(allVisible(res.baseline), 'baseline should be fully visible: ' + JSON.stringify(res.baseline));

        assert.ok(allHidden(res.navArrows.targets), 'nav arrow targets not hidden: ' + JSON.stringify(res.navArrows.targets));
        assert.ok(allVisible(res.navArrows.others), 'hideNavArrows bled outside its targets: ' + JSON.stringify(res.navArrows.others));

        assert.ok(allHidden(res.actionButtons.targets), 'action button targets not hidden: ' + JSON.stringify(res.actionButtons.targets));
        assert.ok(allVisible(res.actionButtons.others), 'hideActionButtons bled outside its targets: ' + JSON.stringify(res.actionButtons.others));

        assert.ok(allHidden(res.overlayInfo.targets), 'overlay info targets not hidden: ' + JSON.stringify(res.overlayInfo.targets));
        assert.ok(allVisible(res.overlayInfo.others), 'hideOverlayInfo bled outside its targets: ' + JSON.stringify(res.overlayInfo.others));

        assert.equal(res.redirectVisibility.shorts, 'hidden', 'redirectToWatch must suppress the Shorts player');
        assert.equal(res.redirectVisibility.watch, 'visible', 'redirectToWatch bled into Watch');
        assert.equal(res.redirectVisibility.home, 'visible', 'redirectToWatch bled into Home');
        assert.equal(res.redirectVisibility.controlsStillInDom, true, 'player controls must remain in the DOM');
        assert.notEqual(res.redirectVisibility.controlsDisplay, 'none', 'player controls must never be display:none');
        assert.ok(allVisible(res.afterClear), 'toggles left elements hidden after removal: ' + JSON.stringify(res.afterClear));
      }
    );
  });

  // Helper: real local HTTP site so ShortsRedirect can exercise real navigations,
  // history.pushState/replaceState, location.replace, and browser Back.
  async function withShortsSite(initialPath, fn) {
    const server = http.createServer((req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!DOCTYPE html><html><head><meta charset="utf-8"><style>${YT_CSS}</style></head><body><ytd-app><ytd-shorts id="shorts"><ytd-shorts-player-controls id="controls"></ytd-shorts-player-controls></ytd-shorts></ytd-app></body></html>`);
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const origin = `http://127.0.0.1:${server.address().port}`;
    const closeServer = () => new Promise((resolve) => {
      server.closeAllConnections?.(); // Chrome keep-alive sockets would otherwise block close()
      server.close(resolve);
    });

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

    const getState = async () => {
      try {
        return await evalPage(`({ href: location.href, pathname: location.pathname, search: location.search, hash: location.hash })`);
      } catch {
        return null; // execution context destroyed mid-navigation
      }
    };

    const waitForPathname = async (expected, timeoutMs = 8000) => {
      const deadline = Date.now() + timeoutMs;
      let state = null;
      while (Date.now() < deadline) {
        state = await getState();
        if (state && state.pathname === expected) return state;
        await new Promise((r) => setTimeout(r, 50));
      }
      throw new Error(`Timed out waiting for pathname ${expected}; last state: ${JSON.stringify(state)}`);
    };

    const goto = async (p) => {
      await cdp.send('Page.navigate', { url: origin + p }, sessionId);
      return waitForPathname(new URL(p, origin).pathname);
    };

    const injectEngine = async ({ enableRedirect = false } = {}) => {
      await evalPage(`(() => {
        window.ZenEngine = { init() {}, registerDebugCollector(fn) { this.debugCollector = fn; } };
        ${enableRedirect ? `document.documentElement.setAttribute('data-zm-yt_shorts_redirectToWatch', 'true');` : ''}
      })()`);
      await evalPage(YT_MAIN_JS);
    };

    try {
      await goto(initialPath);
      return await fn({ evalPage, getState, waitForPathname, goto, injectEngine, origin });
    } finally {
      await cdp.send('Target.closeTarget', { targetId });
      await closeServer();
    }
  }

  it('yt_shorts_redirectToWatch rewrites /shorts/<id> to /watch?v=<id> preserving query and hash on initial load', async () => {
    await withShortsSite('/shorts/abc12345678?t=15#top', async ({ waitForPathname, injectEngine }) => {
      await injectEngine({ enableRedirect: true });
      const state = await waitForPathname('/watch');
      const params = new URLSearchParams(state.search);
      assert.equal(params.get('v'), 'abc12345678');
      assert.equal(params.get('t'), '15');
      assert.equal(state.hash, '#top');
    });
  });

  it('yt_shorts_redirectToWatch handles SPA pushState navigations via location.replace and keeps browser Back working', async () => {
    await withShortsSite('/', async ({ evalPage, waitForPathname, injectEngine }) => {
      await injectEngine({ enableRedirect: true });
      // The dispatched yt-navigate-finish triggers location.replace synchronously, which
      // destroys the execution context and makes this CDP evaluate reject; ignore that.
      await evalPage(`(() => {
        history.pushState({}, '', '/shorts/xyz98765432');
        window.dispatchEvent(new Event('yt-navigate-finish'));
        return new Promise((resolve) => setTimeout(() => resolve(location.pathname), 50));
      })()`).catch(() => {});
      const state = await waitForPathname('/watch');
      assert.equal(new URLSearchParams(state.search).get('v'), 'xyz98765432');

      // Back must land cleanly on Home: the /shorts entry was replaced, not appended,
      // so no Shorts URL remains in history to re-trigger the redirect (no loop).
      // history.back() tears down the execution context, so the CDP evaluate may reject; ignore it.
      await evalPage(`history.back()`).catch(() => {});
      const back = await waitForPathname('/');
      assert.equal(back.pathname, '/');
    });
  });

  it('yt_shorts_redirectToWatch redirects immediately when toggled ON live on a /shorts page', async () => {
    await withShortsSite('/shorts/abc12345678', async ({ evalPage, waitForPathname, injectEngine }) => {
      await injectEngine(); // toggle OFF
      await evalPage(`new Promise((r) => setTimeout(r, 200))`);
      const before = await evalPage(`location.pathname + location.search`);
      assert.equal(before, '/shorts/abc12345678', 'must stay on /shorts while the toggle is OFF');

      await evalPage(`document.documentElement.setAttribute('data-zm-yt_shorts_redirectToWatch', 'true')`);
      const state = await waitForPathname('/watch');
      assert.equal(new URLSearchParams(state.search).get('v'), 'abc12345678');
    });
  });

  it('yt_shorts_redirectToWatch never redirects non-Shorts paths', async () => {
    await withShortsSite('/shorts', async ({ evalPage, goto, injectEngine }) => {
      for (const p of ['/shorts', '/shorts/', '/feed/subscriptions/shorts', '/@creator/shorts']) {
        await goto(p);
        await injectEngine({ enableRedirect: true });
        await evalPage(`new Promise((r) => setTimeout(r, 250))`);
        const state = await evalPage(`({ pathname: location.pathname, search: location.search })`);
        assert.equal(state.pathname, p, `must not redirect ${p}`);
        assert.ok(!state.pathname.startsWith('/watch'), `must not redirect ${p} to /watch`);
      }
    });
  });

  it('DebugSnapshot collects privacy-safe Shorts display fields only when a visible ytd-shorts exists', async () => {
    await withFixturePage(
      `<ytd-app>
        <ytd-shorts id="shorts">
          <div id="navigation-button-up"></div>
          <div id="navigation-button-down"></div>
          <div class="navigation-container"></div>
          <reel-action-bar-view-model></reel-action-bar-view-model>
          <div class="ytReelPlayerOverlayViewModelMetadataContainer"></div>
          <yt-shorts-suggested-action-view-model></yt-shorts-suggested-action-view-model>
          <ytd-shorts-player-controls></ytd-shorts-player-controls>
        </ytd-shorts>
      </ytd-app>`,
      async ({ evalPage }) => {
        await evalPage(`window.ZenEngine = { init() {}, registerDebugCollector(fn) { this.debugCollector = fn; } };\n${YT_MAIN_JS}`);
        const snap = await evalPage(`window.ZenEngine.debugCollector()`);
        assert.ok(snap.shorts, 'expected shorts field when ytd-shorts is present');
        const expectedKeys = [
          'navUpDisplay', 'navDownDisplay', 'navContainerDisplay', 'actionBarDisplay',
          'overlayInfoDisplay', 'suggestedActionDisplay', 'playerControlsDisplay',
        ];
        assert.deepEqual(Object.keys(snap.shorts).sort(), [...expectedKeys].sort());
        for (const key of expectedKeys) {
          assert.equal(typeof snap.shorts[key], 'string', `${key} should be a display string`);
        }
        // Privacy: structural display strings only — no hrefs, titles, IDs, or handles
        const serialized = JSON.stringify(snap.shorts);
        assert.ok(!/href|title|videoId|handle|channel\//i.test(serialized), 'shorts snapshot leaked identifying data: ' + serialized);

        // Hidden ytd-shorts must yield shorts: null
        await evalPage(`document.getElementById('shorts').setAttribute('hidden', '')`);
        const snapHidden = await evalPage(`window.ZenEngine.debugCollector()`);
        assert.equal(snapHidden.shorts, null);

        // Classic Shorts overlay fallback selectors must also resolve in DebugSnapshot
        await evalPage(`(() => {
          const s = document.getElementById('shorts');
          s.removeAttribute('hidden');
          s.innerHTML = '<ytd-reel-player-overlay-renderer><div id="actions"></div><div class="metadata-container"></div></ytd-reel-player-overlay-renderer>';
        })()`);
        const snapClassic = await evalPage(`window.ZenEngine.debugCollector()`);
        assert.equal(typeof snapClassic.shorts.actionBarDisplay, 'string');
        assert.equal(typeof snapClassic.shorts.overlayInfoDisplay, 'string');
      }
    );
  });

  // ---------------------------------------------------------------------------
  // Issue #34: Channel page category (hideShorts, hideTrailer, hideBanner,
  // hidePosts, hideStore) + ChannelTrailerStopper + GridFixer/DebugSnapshot.
  // ---------------------------------------------------------------------------

  const CHANNEL_FIXTURE = `<ytd-app>
    <ytd-browse page-subtype="channels">
      <yt-tab-shape tab-title="Home" id="tab-home"></yt-tab-shape>
      <yt-tab-shape tab-title="Videos" id="tab-videos"></yt-tab-shape>
      <yt-tab-shape tab-title="Shorts" id="tab-shorts"></yt-tab-shape>
      <yt-tab-shape tab-title="Playlists" id="tab-playlists"></yt-tab-shape>
      <yt-tab-shape tab-title="Posts" id="tab-posts"></yt-tab-shape>
      <yt-tab-shape tab-title="Community" id="tab-community"></yt-tab-shape>
      <yt-tab-shape tab-title="貼文" id="tab-tiewen"></yt-tab-shape>
      <yt-tab-shape tab-title="帖子" id="tab-tiezi"></yt-tab-shape>
      <yt-tab-shape tab-title="社区" id="tab-shequ"></yt-tab-shape>
      <yt-tab-shape tab-title="Store" id="tab-store"></yt-tab-shape>
      <yt-tab-shape tab-title="Shop" id="tab-shop"></yt-tab-shape>
      <yt-tab-shape tab-title="商店" id="tab-shangdian"></yt-tab-shape>
      <yt-tab-shape tab-title="購物" id="tab-gouwu"></yt-tab-shape>
      <yt-tab-shape tab-title="购物" id="tab-gouwu2"></yt-tab-shape>
      <tp-yt-paper-tab aria-label="Home" id="paper-tab-home"></tp-yt-paper-tab>
      <tp-yt-paper-tab aria-label="Shorts" id="paper-tab-shorts"></tp-yt-paper-tab>
      <tp-yt-paper-tab aria-label="Posts" id="paper-tab-posts"></tp-yt-paper-tab>
      <tp-yt-paper-tab aria-label="Community" id="paper-tab-community"></tp-yt-paper-tab>
      <tp-yt-paper-tab aria-label="貼文" id="paper-tab-tiewen"></tp-yt-paper-tab>
      <tp-yt-paper-tab aria-label="社群" id="paper-tab-shequ"></tp-yt-paper-tab>
      <tp-yt-paper-tab aria-label="Store" id="paper-tab-store"></tp-yt-paper-tab>
      <tp-yt-paper-tab aria-label="Shop" id="paper-tab-shop"></tp-yt-paper-tab>
      <tp-yt-paper-tab aria-label="商店" id="paper-tab-shangdian"></tp-yt-paper-tab>
      <tp-yt-paper-tab aria-label="購物" id="paper-tab-gouwu"></tp-yt-paper-tab>

      <div id="page-header-banner" class="banner-target"></div>
      <yt-image-banner-view-model id="img-banner" class="banner-target"></yt-image-banner-view-model>
      <div id="modern-banner" class="yt-page-header-view-model__page-header-banner banner-target"></div>
      <div id="channel-header-container">
        <div id="banner" class="banner-target"></div>
        <img id="avatar" alt="avatar">
        <h1 id="channel-title">@SecretHandle999</h1>
        <button id="subscribe-btn">Subscribe</button>
      </div>
      <ytd-c4-tabbed-header-renderer>
        <div id="banner" class="banner-target"></div>
      </ytd-c4-tabbed-header-renderer>

      <ytd-item-section-renderer id="trailer-section">
        <ytd-channel-video-player-renderer id="trailer-player"><video id="trailer-video"></video></ytd-channel-video-player-renderer>
      </ytd-item-section-renderer>
      <ytd-item-section-renderer id="featured-section">
        <ytd-channel-featured-content-renderer id="featured-content"></ytd-channel-featured-content-renderer>
      </ytd-item-section-renderer>
      <ytd-channel-video-player-renderer id="standalone-trailer"></ytd-channel-video-player-renderer>

      <ytd-item-section-renderer id="reel-section">
        <ytd-reel-shelf-renderer id="reel-shelf"></ytd-reel-shelf-renderer>
      </ytd-item-section-renderer>
      <ytd-item-section-renderer id="lockup-section">
        <ytm-shorts-lockup-view-model id="lockup-v1"></ytm-shorts-lockup-view-model>
        <ytm-shorts-lockup-view-model-v2 id="lockup-v2"></ytm-shorts-lockup-view-model-v2>
      </ytd-item-section-renderer>
      <ytd-item-section-renderer id="gridshelf-section">
        <grid-shelf-view-model id="grid-shelf"><a href="/@SecretHandle999/shorts" id="grid-shortcut"></a></grid-shelf-view-model>
      </ytd-item-section-renderer>
      <ytd-rich-section-renderer id="rich-short-section">
        <ytd-rich-shelf-renderer is-shorts id="rich-shortshelf"></ytd-rich-shelf-renderer>
      </ytd-rich-section-renderer>
      <ytd-rich-item-renderer id="rich-short-item"><a href="/shorts/abc123"></a></ytd-rich-item-renderer>

      <ytd-item-section-renderer id="posts-section">
        <ytd-post-renderer id="post-1"></ytd-post-renderer>
        <ytd-backstage-post-thread-renderer id="thread-1"></ytd-backstage-post-thread-renderer>
      </ytd-item-section-renderer>
      <ytd-item-section-renderer id="shelf-posts-section">
        <ytd-shelf-renderer id="posts-shelf"><a href="/@SecretHandle999/posts" id="shelf-post-link"></a></ytd-shelf-renderer>
      </ytd-item-section-renderer>

      <ytd-item-section-renderer id="merch-section">
        <ytd-merch-shelf-renderer id="merch-shelf"></ytd-merch-shelf-renderer>
      </ytd-item-section-renderer>
      <ytd-item-section-renderer id="store-grid-section">
        <ytd-shelf-renderer id="store-shelf"><ytd-product-item-renderer id="product-1"></ytd-product-item-renderer></ytd-shelf-renderer>
      </ytd-item-section-renderer>

      <ytd-item-section-renderer id="videos-section">
        <ytd-rich-shelf-renderer id="videos-shelf"><a href="/@SecretHandle999/videos"></a></ytd-rich-shelf-renderer>
      </ytd-item-section-renderer>
      <ytd-item-section-renderer id="playlists-section">
        <ytd-shelf-renderer id="playlists-shelf"><a href="/playlist?list=PLsecret"></a></ytd-shelf-renderer>
      </ytd-item-section-renderer>
      <ytd-rich-item-renderer id="rich-video-item"><a href="/watch?v=xyz"></a></ytd-rich-item-renderer>
    </ytd-browse>
    <ytd-browse page-subtype="home">
      <yt-tab-shape tab-title="Shorts" id="home-tab-shorts"></yt-tab-shape>
      <div class="yt-page-header-view-model__page-header-banner" id="home-banner"></div>
      <ytd-item-section-renderer id="home-reel-section"><ytd-reel-shelf-renderer id="home-reel"></ytd-reel-shelf-renderer></ytd-item-section-renderer>
      <ytd-item-section-renderer id="home-trailer-section"><ytd-channel-video-player-renderer id="home-trailer"><video id="home-trailer-video"></video></ytd-channel-video-player-renderer></ytd-item-section-renderer>
      <ytd-item-section-renderer id="home-posts-section"><ytd-post-renderer id="home-post"></ytd-post-renderer></ytd-item-section-renderer>
      <ytd-item-section-renderer id="home-merch-section"><ytd-merch-shelf-renderer id="home-merch"></ytd-merch-shelf-renderer></ytd-item-section-renderer>
    </ytd-browse>
    <ytd-watch-flexy>
      <video id="watch-video"></video>
    </ytd-watch-flexy>
  </ytd-app>`;

  const CHANNEL_CHECK_JS = `
    const check = (attr) => {
      if (attr) document.documentElement.setAttribute(attr, 'true');
      const out = {
        // Shorts targets
        tabShorts: vis('#tab-shorts'),
        paperTabShorts: vis('#paper-tab-shorts'),
        reelSection: vis('#reel-section'),
        lockupSection: vis('#lockup-section'),
        gridShelfSection: vis('#gridshelf-section'),
        richShortSection: vis('#rich-short-section'),
        richShortItem: vis('#rich-short-item'),
        // Trailer targets
        trailerSection: vis('#trailer-section'),
        featuredSection: vis('#featured-section'),
        standaloneTrailer: vis('#standalone-trailer'),
        // Banner targets
        bannersHiddenCount: Array.from(document.querySelectorAll('.banner-target')).filter((el) => !isElementVisible(el)).length,
        bannerTargetCount: document.querySelectorAll('.banner-target').length,
        // Posts targets
        tabPosts: vis('#tab-posts'),
        tabCommunity: vis('#tab-community'),
        tabTiewen: vis('#tab-tiewen'),
        tabTiezi: vis('#tab-tiezi'),
        tabShequ: vis('#tab-shequ'),
        paperTabPosts: vis('#paper-tab-posts'),
        paperTabCommunity: vis('#paper-tab-community'),
        paperTabTiewen: vis('#paper-tab-tiewen'),
        paperTabShequ: vis('#paper-tab-shequ'),
        postsSection: vis('#posts-section'),
        shelfPostsSection: vis('#shelf-posts-section'),
        // Store targets
        tabStore: vis('#tab-store'),
        tabShop: vis('#tab-shop'),
        tabShangdian: vis('#tab-shangdian'),
        tabGouwu: vis('#tab-gouwu'),
        tabGouwu2: vis('#tab-gouwu2'),
        paperTabStore: vis('#paper-tab-store'),
        paperTabShop: vis('#paper-tab-shop'),
        paperTabShangdian: vis('#paper-tab-shangdian'),
        paperTabGouwu: vis('#paper-tab-gouwu'),
        merchSection: vis('#merch-section'),
        storeGridSection: vis('#store-grid-section'),
        // Preserved siblings
        keepHomeTab: vis('#tab-home'),
        keepVideosTab: vis('#tab-videos'),
        keepPlaylistsTab: vis('#tab-playlists'),
        keepPaperHomeTab: vis('#paper-tab-home'),
        keepVideosSection: vis('#videos-section'),
        keepPlaylistsSection: vis('#playlists-section'),
        keepRichVideoItem: vis('#rich-video-item'),
        keepAvatar: vis('#avatar'),
        keepChannelTitle: vis('#channel-title'),
        keepSubscribe: vis('#subscribe-btn'),
        keepHeaderContainer: vis('#channel-header-container'),
        // Off-page decoys (must never be touched by Channel rules)
        homeTabShorts: vis('#home-tab-shorts'),
        homeBanner: vis('#home-banner'),
        homeReelSection: vis('#home-reel-section'),
        homeTrailerSection: vis('#home-trailer-section'),
        homePostsSection: vis('#home-posts-section'),
        homeMerchSection: vis('#home-merch-section'),
        watchVideo: vis('#watch-video'),
      };
      if (attr) document.documentElement.removeAttribute(attr);
      return out;
    };
  `;

  it('Channel hideShorts hides only Shorts tabs/shelves on Channel pages and preserves regular tabs and shelves', async () => {
    await withFixturePage(CHANNEL_FIXTURE, async ({ evalPage }) => {
      const res = await evalPage(`(() => {${CHANNEL_CHECK_JS}
        const on = check('data-zm-yt_channel_hideShorts');
        const off = check(null);
        return { on, off };
      })()`);

      const shortsTargets = ['tabShorts', 'paperTabShorts', 'reelSection', 'lockupSection', 'gridShelfSection', 'richShortSection', 'richShortItem'];
      for (const key of shortsTargets) {
        assert.equal(res.on[key], false, `hideShorts must hide ${key}`);
      }
      for (const key of ['keepHomeTab', 'keepVideosTab', 'keepPlaylistsTab', 'keepPaperHomeTab', 'keepVideosSection', 'keepPlaylistsSection', 'keepRichVideoItem', 'tabPosts', 'tabStore', 'trailerSection', 'merchSection', 'postsSection']) {
        assert.equal(res.on[key], true, `hideShorts must preserve ${key}`);
      }
      for (const key of ['homeTabShorts', 'homeReelSection', 'homeTrailerSection', 'homePostsSection', 'homeMerchSection', 'watchVideo']) {
        assert.equal(res.on[key], true, `hideShorts bled off Channel into ${key}`);
      }
      for (const [key, val] of Object.entries(res.off)) {
        if (typeof val === 'number') continue;
        assert.equal(val, true, `after removal ${key} must be visible again`);
      }
      assert.equal(res.off.bannersHiddenCount, 0);
    });
  });

  it('Channel hideTrailer hides only trailer/featured players and preserves sibling shelves', async () => {
    await withFixturePage(CHANNEL_FIXTURE, async ({ evalPage }) => {
      const res = await evalPage(`(() => {${CHANNEL_CHECK_JS}
        const on = check('data-zm-yt_channel_hideTrailer');
        const off = check(null);
        return { on, off };
      })()`);

      for (const key of ['trailerSection', 'featuredSection', 'standaloneTrailer']) {
        assert.equal(res.on[key], false, `hideTrailer must hide ${key}`);
      }
      for (const key of ['keepVideosSection', 'keepPlaylistsSection', 'keepRichVideoItem', 'tabShorts', 'tabPosts', 'tabStore', 'merchSection', 'postsSection', 'reelSection']) {
        assert.equal(res.on[key], true, `hideTrailer must preserve ${key}`);
      }
      for (const key of ['homeTrailerSection', 'watchVideo', 'homeReelSection']) {
        assert.equal(res.on[key], true, `hideTrailer bled off Channel into ${key}`);
      }
      for (const [key, val] of Object.entries(res.off)) {
        if (typeof val === 'number') continue;
        assert.equal(val, true, `after removal ${key} must be visible again`);
      }
    });
  });

  it('Channel hideBanner hides all banner variants while preserving avatar, header text, and tabs', async () => {
    await withFixturePage(CHANNEL_FIXTURE, async ({ evalPage }) => {
      const res = await evalPage(`(() => {${CHANNEL_CHECK_JS}
        const on = check('data-zm-yt_channel_hideBanner');
        const off = check(null);
        return { on, off };
      })()`);

      assert.ok(res.on.bannerTargetCount >= 5, `fixture must contain >=5 banner variants, got ${res.on.bannerTargetCount}`);
      assert.equal(res.on.bannersHiddenCount, res.on.bannerTargetCount, 'hideBanner must hide every banner variant');
      for (const key of ['keepAvatar', 'keepChannelTitle', 'keepSubscribe', 'keepHeaderContainer', 'keepHomeTab', 'keepVideosTab', 'tabShorts', 'tabPosts', 'tabStore', 'keepVideosSection', 'keepPlaylistsSection']) {
        assert.equal(res.on[key], true, `hideBanner must preserve ${key}`);
      }
      for (const key of ['homeBanner', 'homeTabShorts', 'watchVideo']) {
        assert.equal(res.on[key], true, `hideBanner bled off Channel into ${key}`);
      }
      assert.equal(res.off.bannersHiddenCount, 0, 'banners must reappear after removal');
    });
  });

  it('Channel hidePosts hides Posts/Community tabs (EN + zh-Hant + zh-Hans) and post shelves only', async () => {
    await withFixturePage(CHANNEL_FIXTURE, async ({ evalPage }) => {
      const res = await evalPage(`(() => {${CHANNEL_CHECK_JS}
        const on = check('data-zm-yt_channel_hidePosts');
        const off = check(null);
        return { on, off };
      })()`);

      for (const key of ['tabPosts', 'tabCommunity', 'tabTiewen', 'tabTiezi', 'tabShequ', 'paperTabPosts', 'paperTabCommunity', 'paperTabTiewen', 'paperTabShequ', 'postsSection', 'shelfPostsSection']) {
        assert.equal(res.on[key], false, `hidePosts must hide ${key}`);
      }
      for (const key of ['keepHomeTab', 'keepVideosTab', 'keepPlaylistsTab', 'keepPaperHomeTab', 'tabShorts', 'tabStore', 'tabShop', 'tabShangdian', 'keepVideosSection', 'keepPlaylistsSection', 'keepRichVideoItem', 'trailerSection', 'merchSection', 'storeGridSection']) {
        assert.equal(res.on[key], true, `hidePosts must preserve ${key}`);
      }
      for (const key of ['homeTabShorts', 'homePostsSection', 'homeReelSection', 'watchVideo']) {
        assert.equal(res.on[key], true, `hidePosts bled off Channel into ${key}`);
      }
      for (const [key, val] of Object.entries(res.off)) {
        if (typeof val === 'number') continue;
        assert.equal(val, true, `after removal ${key} must be visible again`);
      }
    });
  });

  it('Channel hideStore hides Store/Shop tabs (EN + zh-Hant + zh-Hans) and merch shelves only', async () => {
    await withFixturePage(CHANNEL_FIXTURE, async ({ evalPage }) => {
      const res = await evalPage(`(() => {${CHANNEL_CHECK_JS}
        const on = check('data-zm-yt_channel_hideStore');
        const off = check(null);
        return { on, off };
      })()`);

      for (const key of ['tabStore', 'tabShop', 'tabShangdian', 'tabGouwu', 'tabGouwu2', 'paperTabStore', 'paperTabShop', 'paperTabShangdian', 'paperTabGouwu', 'merchSection', 'storeGridSection']) {
        assert.equal(res.on[key], false, `hideStore must hide ${key}`);
      }
      for (const key of ['keepHomeTab', 'keepVideosTab', 'keepPlaylistsTab', 'keepPaperHomeTab', 'tabShorts', 'tabPosts', 'tabCommunity', 'keepVideosSection', 'keepPlaylistsSection', 'keepRichVideoItem', 'trailerSection', 'postsSection', 'shelfPostsSection']) {
        assert.equal(res.on[key], true, `hideStore must preserve ${key}`);
      }
      for (const key of ['homeMerchSection', 'homeTabShorts', 'homePostsSection', 'watchVideo']) {
        assert.equal(res.on[key], true, `hideStore bled off Channel into ${key}`);
      }
      for (const [key, val] of Object.entries(res.off)) {
        if (typeof val === 'number') continue;
        assert.equal(val, true, `after removal ${key} must be visible again`);
      }
    });
  });

  it('ChannelTrailerStopper pauses channel trailer videos when hideTrailer is ON, ignores play elsewhere, and allows playback when OFF', async () => {
    await withFixturePage(CHANNEL_FIXTURE, async ({ evalPage, getExceptions }) => {
      await evalPage(`(() => {
        window.__pauses = { 'trailer-video': 0, 'home-trailer-video': 0, 'watch-video': 0 };
        for (const id of Object.keys(window.__pauses)) {
          const v = document.getElementById(id);
          Object.defineProperty(v, 'paused', { get: () => false }); // simulate an actively playing video
          const orig = id;
          v.pause = () => { window.__pauses[orig] += 1; };
        }
      })()`);
      const counts = () => evalPage(`({ ...window.__pauses })`);
      const firePlay = (id) => evalPage(`document.getElementById('${id}').dispatchEvent(new Event('play', { bubbles: true }))`);

      // Toggle OFF: play events must not pause anything.
      await firePlay('trailer-video');
      await firePlay('home-trailer-video');
      await firePlay('watch-video');
      assert.deepEqual(await counts(), { 'trailer-video': 0, 'home-trailer-video': 0, 'watch-video': 0 }, 'must not pause when hideTrailer is OFF');

      // Toggle ON: already-playing trailer videos are stopped immediately.
      await evalPage(`document.documentElement.setAttribute('data-zm-yt_channel_hideTrailer', 'true')`);
      await evalPage(`new Promise((r) => setTimeout(r, 50))`);
      let c = await counts();
      assert.ok(c['trailer-video'] >= 1, 'toggling ON must pause the playing trailer video');
      assert.equal(c['home-trailer-video'], 0, 'must never pause videos outside Channel trailers');
      assert.equal(c['watch-video'], 0, 'must never pause Watch page videos');

      // While ON: new play events on trailer videos are paused; elsewhere they are not.
      await firePlay('trailer-video');
      await firePlay('home-trailer-video');
      await firePlay('watch-video');
      c = await counts();
      assert.ok(c['trailer-video'] >= 2, 'play events on trailer videos must be paused while ON');
      assert.equal(c['home-trailer-video'], 0, 'Home-page videos must stay untouched while ON');
      assert.equal(c['watch-video'], 0, 'Watch-page videos must stay untouched while ON');

      // SPA navigation re-stops trailers.
      const beforeNav = c['trailer-video'];
      await evalPage(`window.dispatchEvent(new Event('yt-navigate-finish'))`);
      assert.ok((await counts())['trailer-video'] > beforeNav, 'yt-navigate-finish must re-run trailer stop');

      // Toggle OFF: playback is allowed again.
      await evalPage(`document.documentElement.removeAttribute('data-zm-yt_channel_hideTrailer')`);
      await evalPage(`new Promise((r) => setTimeout(r, 50))`);
      const offCount = (await counts())['trailer-video'];
      await firePlay('trailer-video');
      assert.equal((await counts())['trailer-video'], offCount, 'must allow playback when toggled OFF');

      assert.deepEqual(getExceptions(), []);
    }, { injectMainJs: true });
  });

  it('GridFixer reschedules column alignment when data-zm-yt_channel_hideShorts toggles', async () => {
    await withFixturePage(`<ytd-app>
      <ytd-browse page-subtype="channels">
        <ytd-rich-grid-renderer style="--ytd-rich-grid-items-per-row: 3">
          <div id="contents">
            <ytd-rich-item-renderer id="ci0"></ytd-rich-item-renderer>
            <ytd-rich-item-renderer id="ci1"><a href="/shorts/abc123"></a></ytd-rich-item-renderer>
            <ytd-rich-item-renderer id="ci2"></ytd-rich-item-renderer>
            <ytd-rich-item-renderer id="ci3"></ytd-rich-item-renderer>
            <ytd-rich-item-renderer id="ci4"></ytd-rich-item-renderer>
            <ytd-rich-item-renderer id="ci5"></ytd-rich-item-renderer>
          </div>
        </ytd-rich-grid-renderer>
      </ytd-browse>
    </ytd-app>`, async ({ evalPage }) => {
      const firstColIds = () => evalPage(`
        Array.from(document.querySelectorAll('#contents ytd-rich-item-renderer[is-in-first-column]')).map(el => el.id)
      `);

      await evalPage(`new Promise((resolve) => setTimeout(resolve, 700))`);
      assert.deepEqual(await firstColIds(), ['ci0', 'ci3'], 'baseline 3-per-row alignment');

      await evalPage(`document.documentElement.setAttribute('data-zm-yt_channel_hideShorts', 'true')`);
      await evalPage(`new Promise((resolve) => setTimeout(resolve, 200))`);
      // ci1 is hidden by CSS: ci0(col0), ci2(col1), ci3(col2), ci4(col0), ci5(col1)
      assert.deepEqual(await firstColIds(), ['ci0', 'ci4'], 'GridFixer must re-run alignment after hideShorts hides a grid item');

      await evalPage(`document.documentElement.removeAttribute('data-zm-yt_channel_hideShorts')`);
      await evalPage(`new Promise((resolve) => setTimeout(resolve, 200))`);
      assert.deepEqual(await firstColIds(), ['ci0', 'ci3'], 'alignment must be restored after removal');
    }, { injectMainJs: true });
  });

  it('DebugSnapshot reports Channel banner/trailer/tabs/shelves fields (privacy-safe) and nulls out when hidden', async () => {
    await withFixturePage(CHANNEL_FIXTURE, async ({ evalPage }) => {
      await evalPage(`window.ZenEngine = { init() {}, registerDebugCollector(fn) { this.debugCollector = fn; } };\n${YT_MAIN_JS}`);
      const snap = await evalPage(`window.ZenEngine.debugCollector()`);
      assert.ok(snap.channel, 'expected channel field when visible ytd-browse[page-subtype=channels] exists');

      const expectedKeys = [
        'gridItemsPerRowVar', 'richItemCount', 'watchedProgressVisible',
        'bannerDisplay', 'trailerDisplay', 'shortsTabDisplay', 'postsTabDisplay', 'storeTabDisplay',
        'shortsShelfVisible', 'postsShelfVisible', 'storeShelfVisible',
      ];
      assert.deepEqual(Object.keys(snap.channel).sort(), [...expectedKeys].sort());
      for (const key of ['bannerDisplay', 'trailerDisplay', 'shortsTabDisplay', 'postsTabDisplay', 'storeTabDisplay']) {
        assert.equal(typeof snap.channel[key], 'string', `${key} should be a display string`);
        assert.notEqual(snap.channel[key], 'none', `${key} should be visible in the baseline fixture`);
      }
      for (const key of ['shortsShelfVisible', 'postsShelfVisible', 'storeShelfVisible']) {
        assert.equal(snap.channel[key], true, `${key} should be true in the baseline fixture`);
      }

      // Toggles flip the corresponding snapshot fields.
      await evalPage(`
        document.documentElement.setAttribute('data-zm-yt_channel_hideBanner', 'true');
        document.documentElement.setAttribute('data-zm-yt_channel_hideShorts', 'true');
        document.documentElement.setAttribute('data-zm-yt_channel_hidePosts', 'true');
        document.documentElement.setAttribute('data-zm-yt_channel_hideStore', 'true');
        document.documentElement.setAttribute('data-zm-yt_channel_hideTrailer', 'true');
      `);
      const toggled = await evalPage(`window.ZenEngine.debugCollector()`);
      assert.equal(toggled.channel.bannerDisplay, 'none');
      assert.equal(toggled.channel.trailerDisplay, 'none');
      assert.equal(toggled.channel.shortsTabDisplay, 'none');
      assert.equal(toggled.channel.postsTabDisplay, 'none');
      assert.equal(toggled.channel.storeTabDisplay, 'none');
      assert.equal(toggled.channel.shortsShelfVisible, false);
      assert.equal(toggled.channel.postsShelfVisible, false);
      assert.equal(toggled.channel.storeShelfVisible, false);

      // Privacy: display strings/booleans only — no titles, handles, or channel IDs.
      const serialized = JSON.stringify(snap.channel);
      assert.ok(!serialized.includes('SecretHandle999'), 'channel snapshot must not leak handles');
      assert.ok(!serialized.includes('UCSecret'), 'channel snapshot must not leak channel IDs');
      assert.ok(!/href|title=|videoId/i.test(serialized), 'channel snapshot must not leak hrefs/titles: ' + serialized);

      // Hidden channel browse yields null.
      await evalPage(`document.querySelector('ytd-browse[page-subtype="channels"]').setAttribute('hidden', '')`);
      const hidden = await evalPage(`window.ZenEngine.debugCollector()`);
      assert.equal(hidden.channel, null);

      // Variant-only channel DOM (bare link-based Posts/Store shelves, class banner, zh-Hans paper tabs)
      await evalPage(`(() => {
        for (const a of ['data-zm-yt_channel_hideBanner', 'data-zm-yt_channel_hideShorts', 'data-zm-yt_channel_hidePosts', 'data-zm-yt_channel_hideStore', 'data-zm-yt_channel_hideTrailer']) {
          document.documentElement.removeAttribute(a);
        }
        const b = document.querySelector('ytd-browse[page-subtype="channels"]');
        b.removeAttribute('hidden');
        b.innerHTML = '<div class="yt-page-header-view-model__page-header-banner"></div>' +
          '<tp-yt-paper-tab aria-label="帖子">帖子</tp-yt-paper-tab>' +
          '<tp-yt-paper-tab aria-label="购物">购物</tp-yt-paper-tab>' +
          '<ytd-shelf-renderer id="bare-posts"><a href="/channel/UCSecret/posts">Posts</a></ytd-shelf-renderer>' +
          '<ytd-shelf-renderer id="bare-store"><a href="/channel/UCSecret/store">Store</a></ytd-shelf-renderer>' +
          '<ytd-item-section-renderer><ytm-shorts-lockup-view-model-v2></ytm-shorts-lockup-view-model-v2></ytd-item-section-renderer>';
      })()`);
      const variantBefore = await evalPage(`window.ZenEngine.debugCollector()`);
      assert.notEqual(variantBefore.channel.bannerDisplay, 'none');
      assert.notEqual(variantBefore.channel.postsTabDisplay, 'none');
      assert.notEqual(variantBefore.channel.storeTabDisplay, 'none');
      assert.equal(variantBefore.channel.shortsShelfVisible, true);
      assert.equal(variantBefore.channel.postsShelfVisible, true);
      assert.equal(variantBefore.channel.storeShelfVisible, true);

      await evalPage(`
        document.documentElement.setAttribute('data-zm-yt_channel_hideBanner', 'true');
        document.documentElement.setAttribute('data-zm-yt_channel_hideShorts', 'true');
        document.documentElement.setAttribute('data-zm-yt_channel_hidePosts', 'true');
        document.documentElement.setAttribute('data-zm-yt_channel_hideStore', 'true');
      `);
      const variantAfter = await evalPage(`window.ZenEngine.debugCollector()`);
      assert.equal(variantAfter.channel.bannerDisplay, 'none');
      assert.equal(variantAfter.channel.postsTabDisplay, 'none');
      assert.equal(variantAfter.channel.storeTabDisplay, 'none');
      assert.equal(variantAfter.channel.shortsShelfVisible, false);
      assert.equal(variantAfter.channel.postsShelfVisible, false);
      assert.equal(variantAfter.channel.storeShelfVisible, false);
    });
  });
  // ---------------------------------------------------------------------------
  // Issue #35 Slice 1: Global toggles (hideAllShorts, hideAllAds) + Master Pause
  // ---------------------------------------------------------------------------

  it('Global hideAllShorts hides Shorts on Home, Sidebar, Mini-guide, Search, Watch, Subscriptions, and Channel while preserving regular content', async () => {
    await withFixturePage(`<ytd-app>
      <ytd-browse page-subtype="home">
        <ytd-rich-grid-renderer><div id="contents">
          <ytd-rich-item-renderer id="home-video"><a href="/watch?v=abc"></a></ytd-rich-item-renderer>
          <ytd-rich-section-renderer id="home-shelf-section">
            <ytd-rich-shelf-renderer is-shorts id="home-shorts-shelf"><a href="/shorts"></a></ytd-rich-shelf-renderer>
          </ytd-rich-section-renderer>
          <ytd-rich-section-renderer id="home-grid-shorts-section">
            <grid-shelf-view-model id="home-grid-shorts-shelf">
              <div id="home-grid-shorts-header">Shorts</div>
              <a href="/shorts/grid1"></a>
            </grid-shelf-view-model>
          </ytd-rich-section-renderer>
          <ytd-rich-section-renderer id="home-link-shorts-section">
            <ytd-rich-shelf-renderer id="home-link-shorts-shelf">
              <div id="home-link-shorts-header">Shorts</div>
              <a href="/shorts/link1"></a>
            </ytd-rich-shelf-renderer>
          </ytd-rich-section-renderer>
          <ytd-rich-section-renderer id="home-regular-section">
            <ytd-rich-shelf-renderer id="home-regular-shelf"><a href="/playlist?list=PLregular"></a></ytd-rich-shelf-renderer>
          </ytd-rich-section-renderer>
          <ytd-rich-item-renderer id="home-shorts-item"><a href="/shorts/abc123"></a></ytd-rich-item-renderer>
        </div></ytd-rich-grid-renderer>
      </ytd-browse>
      <ytd-guide-renderer>
        <ytd-mini-guide-renderer>
          <ytd-mini-guide-entry-renderer id="mini-shorts"><a href="/shorts" title="Shorts"></a></ytd-mini-guide-entry-renderer>
          <ytd-mini-guide-entry-renderer id="mini-shorts-svg"><svg viewBox="0 0 24 24"><path d="m13.467 1.19 6 10h-4v10l-8-16h6z"></path></svg></ytd-mini-guide-entry-renderer>
          <ytd-mini-guide-entry-renderer id="mini-history"><a href="/feed/history"></a></ytd-mini-guide-entry-renderer>
        </ytd-mini-guide-renderer>
        <ytd-guide-section-renderer id="guide-section">
          <ytd-guide-entry-renderer id="guide-shorts"><a href="/shorts"></a></ytd-guide-entry-renderer>
          <ytd-guide-entry-renderer id="guide-subs"><a href="/feed/subscriptions"></a></ytd-guide-entry-renderer>
        </ytd-guide-section-renderer>
      </ytd-guide-renderer>
      <ytd-search>
        <grid-shelf-view-model id="search-shorts-shelf"><a href="/shorts"></a></grid-shelf-view-model>
        <ytd-shelf-renderer id="search-reel-wrap"><ytd-reel-shelf-renderer id="search-reel"></ytd-reel-shelf-renderer></ytd-shelf-renderer>
        <ytd-video-renderer id="search-video"><a href="/watch?v=xyz"></a></ytd-video-renderer>
        <ytd-video-renderer id="search-shorts-video"><a href="/shorts/def456"></a></ytd-video-renderer>
      </ytd-search>
      <ytd-watch-flexy>
        <div id="secondary">
          <ytd-watch-next-secondary-results-renderer>
            <ytd-reel-shelf-renderer id="watch-reel"></ytd-reel-shelf-renderer>
            <yt-lockup-view-model id="watch-lockup-short"><a href="/shorts/ghi789"></a></yt-lockup-view-model>
            <ytd-compact-video-renderer id="watch-compact"><a href="/watch?v=norm"></a></ytd-compact-video-renderer>
          </ytd-watch-next-secondary-results-renderer>
        </div>
      </ytd-watch-flexy>
      <ytd-browse page-subtype="subscriptions">
        <ytd-rich-section-renderer id="subs-shorts-section"><ytd-rich-shelf-renderer is-shorts></ytd-rich-shelf-renderer></ytd-rich-section-renderer>
        <ytd-rich-item-renderer id="subs-video"><a href="/watch?v=sub1"></a></ytd-rich-item-renderer>
        <ytd-rich-item-renderer id="subs-shorts-item"><a href="/shorts/jkl012"></a></ytd-rich-item-renderer>
      </ytd-browse>
      <ytd-browse page-subtype="channels">
        <yt-tab-shape tab-title="Home" id="chan-tab-home"></yt-tab-shape>
        <yt-tab-shape tab-title="Shorts" id="chan-tab-shorts"></yt-tab-shape>
        <tp-yt-paper-tab aria-label="Shorts" id="chan-paper-shorts"></tp-yt-paper-tab>
        <ytd-item-section-renderer id="chan-videos"><ytd-rich-shelf-renderer><a href="/playlist?list=PLchan"></a></ytd-rich-shelf-renderer></ytd-item-section-renderer>
        <ytd-item-section-renderer id="chan-short-section"><ytm-shorts-lockup-view-model id="chan-lockup"></ytm-shorts-lockup-view-model></ytd-item-section-renderer>
        <ytd-item-section-renderer id="chan-rich-short-item-section"><ytd-rich-shelf-renderer is-shorts></ytd-rich-shelf-renderer></ytd-item-section-renderer>
        <ytd-rich-section-renderer id="chan-grid-short-section"><grid-shelf-view-model><a href="/shorts/cg1"></a></grid-shelf-view-model></ytd-rich-section-renderer>
        <ytd-rich-item-renderer id="chan-short-item"><a href="/shorts/mno345"></a></ytd-rich-item-renderer>
      </ytd-browse>
    </ytd-app>`, async ({ evalPage }) => {
      const res = await evalPage(`(() => {
        const hiddenTargets = ['home-shelf-section', 'home-shorts-shelf', 'home-grid-shorts-section', 'home-grid-shorts-header',
          'home-link-shorts-section', 'home-link-shorts-header', 'home-shorts-item', 'guide-shorts', 'mini-shorts', 'mini-shorts-svg',
          'search-shorts-shelf', 'search-reel-wrap', 'search-shorts-video', 'watch-reel', 'watch-lockup-short',
          'subs-shorts-section', 'subs-shorts-item', 'chan-tab-shorts', 'chan-paper-shorts', 'chan-short-section',
          'chan-rich-short-item-section', 'chan-grid-short-section', 'chan-short-item'];
        const keepTargets = ['home-video', 'home-regular-section', 'guide-subs', 'mini-history', 'search-video',
          'watch-compact', 'subs-video', 'chan-tab-home', 'chan-videos'];
        const report = () => Object.fromEntries([...hiddenTargets, ...keepTargets].map((id) => [id, vis('#' + id)]));
        const before = report();
        document.documentElement.setAttribute('data-zm-yt_global_hideAllShorts', 'true');
        const on = report();
        document.documentElement.removeAttribute('data-zm-yt_global_hideAllShorts');
        const after = report();
        return { before, on, after };
      })()`);

      for (const [id, v] of Object.entries(res.before)) {
        assert.equal(v, true, `${id} should be visible before the toggle`);
      }
      for (const id of ['home-shelf-section', 'home-shorts-shelf', 'home-grid-shorts-section', 'home-grid-shorts-header',
        'home-link-shorts-section', 'home-link-shorts-header', 'home-shorts-item', 'guide-shorts', 'mini-shorts', 'mini-shorts-svg',
        'search-shorts-shelf', 'search-reel-wrap', 'search-shorts-video', 'watch-reel', 'watch-lockup-short',
        'subs-shorts-section', 'subs-shorts-item', 'chan-tab-shorts', 'chan-paper-shorts', 'chan-short-section',
        'chan-rich-short-item-section', 'chan-grid-short-section', 'chan-short-item']) {
        assert.equal(res.on[id], false, `hideAllShorts must hide ${id}`);
      }
      for (const id of ['home-video', 'home-regular-section', 'guide-subs', 'mini-history', 'search-video',
        'watch-compact', 'subs-video', 'chan-tab-home', 'chan-videos']) {
        assert.equal(res.on[id], true, `hideAllShorts must preserve ${id}`);
      }
      for (const [id, v] of Object.entries(res.after)) {
        assert.equal(v, true, `${id} must be restored after removing the toggle`);
      }
    });
  });

  it('Global hideAllAds hides Home/Search/Watch ads and promo overlays while preserving regular videos and non-promo dialogs', async () => {
    await withFixturePage(`<ytd-app>
      <ytd-browse page-subtype="home">
        <ytd-rich-grid-renderer><div id="contents">
          <ytd-rich-item-renderer id="home-ad"><ytd-ad-slot-renderer></ytd-ad-slot-renderer></ytd-rich-item-renderer>
          <ytd-rich-item-renderer id="home-infeed-ad"><ytd-in-feed-ad-layout-renderer></ytd-in-feed-ad-layout-renderer></ytd-rich-item-renderer>
          <ytd-rich-item-renderer id="home-sparkle"><ytd-promoted-sparkles-web-renderer></ytd-promoted-sparkles-web-renderer></ytd-rich-item-renderer>
          <ytd-rich-item-renderer id="home-video"><a href="/watch?v=abc"></a></ytd-rich-item-renderer>
        </div></ytd-rich-grid-renderer>
      </ytd-browse>
      <ytd-search>
        <ytd-ad-slot-renderer id="search-ad"></ytd-ad-slot-renderer>
        <ytd-search-pyv-renderer id="search-pyv"></ytd-search-pyv-renderer>
        <ytd-promoted-sparkles-text-search-renderer id="search-sparkles-text"></ytd-promoted-sparkles-text-search-renderer>
        <ytd-in-feed-ad-layout-renderer id="search-infeed"></ytd-in-feed-ad-layout-renderer>
        <ytd-promoted-video-renderer id="search-promoted-video"></ytd-promoted-video-renderer>
        <ytd-video-renderer id="search-video"><a href="/watch?v=xyz"></a></ytd-video-renderer>
      </ytd-search>
      <ytd-watch-flexy>
        <div id="secondary">
          <div id="player-ads"><ytd-ad-slot-renderer></ytd-ad-slot-renderer></div>
          <ytd-player-legacy-desktop-watch-ads-renderer id="watch-legacy-ads"></ytd-player-legacy-desktop-watch-ads-renderer>
          <ytd-engagement-panel-section-list-renderer target-id="engagement-panel-ads" id="watch-ads-panel"></ytd-engagement-panel-section-list-renderer>
          <ytd-companion-slot-renderer id="watch-companion"></ytd-companion-slot-renderer>
          <ytd-in-feed-ad-layout-renderer id="watch-infeed"></ytd-in-feed-ad-layout-renderer>
          <ytd-engagement-panel-section-list-renderer target-id="engagement-panel-ads-business-agent-chat" id="watch-biz-chat"></ytd-engagement-panel-section-list-renderer>
          <ytd-watch-metadata id="watch-meta"><h1>Regular Video</h1></ytd-watch-metadata>
        </div>
      </ytd-watch-flexy>
      <ytd-popup-container>
        <tp-yt-paper-dialog id="dialog-mealbar"><ytd-mealbar-promo-renderer></ytd-mealbar-promo-renderer></tp-yt-paper-dialog>
        <tp-yt-paper-dialog id="dialog-save"><div>Save to playlist</div></tp-yt-paper-dialog>
      </ytd-popup-container>
      <ytd-mealbar-promo-renderer id="global-mealbar"></ytd-mealbar-promo-renderer>
      <yt-mealbar-promo-renderer id="global-mealbar-alt"></yt-mealbar-promo-renderer>
      <ytd-enforcement-message-view-model id="global-enforcement"></ytd-enforcement-message-view-model>
      <ytd-primetime-promo-renderer id="global-primetime"></ytd-primetime-promo-renderer>
      <ytd-banner-promo-renderer id="global-banner-promo"></ytd-banner-promo-renderer>
      <ytd-statement-banner-renderer id="global-statement"></ytd-statement-banner-renderer>
      <ytd-brand-video-shelf-renderer id="global-brand-shelf"></ytd-brand-video-shelf-renderer>
      <ytd-brand-video-singleton-renderer id="global-brand-singleton"></ytd-brand-video-singleton-renderer>
    </ytd-app>`, async ({ evalPage }) => {
      const res = await evalPage(`(() => {
        const hiddenTargets = ['home-ad', 'home-infeed-ad', 'home-sparkle',
          'search-ad', 'search-pyv', 'search-sparkles-text', 'search-infeed', 'search-promoted-video',
          'player-ads', 'watch-legacy-ads', 'watch-ads-panel', 'watch-companion', 'watch-infeed', 'watch-biz-chat',
          'dialog-mealbar', 'global-mealbar', 'global-mealbar-alt', 'global-enforcement', 'global-primetime',
          'global-banner-promo', 'global-statement', 'global-brand-shelf', 'global-brand-singleton'];
        const keepTargets = ['home-video', 'search-video', 'watch-meta', 'dialog-save'];
        const report = () => Object.fromEntries([...hiddenTargets, ...keepTargets].map((id) => [id, vis('#' + id)]));
        const before = report();
        document.documentElement.setAttribute('data-zm-yt_global_hideAllAds', 'true');
        const on = report();
        document.documentElement.removeAttribute('data-zm-yt_global_hideAllAds');
        const after = report();
        return { before, on, after };
      })()`);

      for (const [id, v] of Object.entries(res.before)) {
        assert.equal(v, true, `${id} should be visible before the toggle`);
      }
      for (const id of ['home-ad', 'home-infeed-ad', 'home-sparkle',
        'search-ad', 'search-pyv', 'search-sparkles-text', 'search-infeed', 'search-promoted-video',
        'player-ads', 'watch-legacy-ads', 'watch-ads-panel', 'watch-companion', 'watch-infeed', 'watch-biz-chat',
        'dialog-mealbar', 'global-mealbar', 'global-mealbar-alt', 'global-enforcement', 'global-primetime',
        'global-banner-promo', 'global-statement', 'global-brand-shelf', 'global-brand-singleton']) {
        assert.equal(res.on[id], false, `hideAllAds must hide ${id}`);
      }
      for (const id of ['home-video', 'search-video', 'watch-meta', 'dialog-save']) {
        assert.equal(res.on[id], true, `hideAllAds must preserve ${id}`);
      }
      for (const [id, v] of Object.entries(res.after)) {
        assert.equal(v, true, `${id} must be restored after removing the toggle`);
      }
    });
  });

  it('Master Pause (__paused) clears active options, bypasses the Home videosPerRow default, reports paused snapshots, and restores cleanly via applySettings/storage/UPDATE_SETTINGS', async () => {
    await withFixturePage(`<ytd-app>
      <ytd-browse page-subtype="home">
        <ytd-rich-grid-renderer id="home-grid"><div id="contents">
          <ytd-rich-item-renderer id="gi0"></ytd-rich-item-renderer>
          <ytd-rich-item-renderer id="gi1"></ytd-rich-item-renderer>
          <ytd-rich-item-renderer id="gi2"></ytd-rich-item-renderer>
        </div></ytd-rich-grid-renderer>
      </ytd-browse>
      <ytd-browse page-subtype="channels">
        <ytd-rich-shelf-renderer id="chan-shelf"><a href="/shorts"></a></ytd-rich-shelf-renderer>
      </ytd-browse>
    </ytd-app>`, async ({ evalPage }) => {
      const stateJs = `(() => {
        const d = document.documentElement;
        const attrs = Array.from(d.attributes).filter(a => a.name.startsWith('data-zm-')).map(a => a.name);
        const vars = [];
        for (let i = 0; i < d.style.length; i++) vars.push(d.style.item(i));
        return {
          site: d.getAttribute('data-zm-site'),
          paused: d.getAttribute('data-zm-paused'),
          attrs, vars,
          rows: d.getAttribute('data-zm-yt_home_videosPerRow'),
          varValue: d.style.getPropertyValue('--zm-yt_home_videosPerRow'),
          shorts: d.getAttribute('data-zm-yt_global_hideAllShorts'),
          trailer: d.getAttribute('data-zm-yt_channel_hideTrailer'),
          computedRows: getComputedStyle(document.getElementById('home-grid')).getPropertyValue('--ytd-rich-grid-items-per-row').trim(),
        };
      })()`;

      await evalPage(`(() => {
        window.__store = { yt_home_videosPerRow: 4, yt_global_hideAllShorts: true, yt_channel_hideTrailer: true };
        window.chrome = {
          runtime: {
            getManifest: () => ({ version: '2.0' }),
            onMessage: { addListener(fn) { window.__msgListener = fn; } },
          },
          storage: {
            local: { get: async (k) => ({ [k]: window.__store }) },
            onChanged: { addListener(fn) { window.__storageListener = fn; } },
          },
        };
      })()`);
      await evalPage(CORE_CONTENT_JS);
      await evalPage(YT_MAIN_JS);
      await evalPage(`window.ZenEngine.applySettings()`);

      // Not paused: options applied normally.
      let s = await evalPage(stateJs);
      assert.equal(s.site, 'youtube');
      assert.equal(s.paused, null);
      assert.equal(s.rows, '4');
      assert.equal(s.varValue, '4');
      assert.equal(s.shorts, 'true');
      assert.equal(s.trailer, 'true');
      assert.equal(s.computedRows, '4', 'videosPerRow default must apply when not paused');

      // UPDATE_SETTINGS message pauses: keeps site+paused only, drops every --zm-* var.
      await evalPage(`new Promise((resolve) => {
        window.__msgListener({ type: 'UPDATE_SETTINGS', settings: { __paused: true } }, {}, resolve);
        setTimeout(resolve, 25);
      })`);
      s = await evalPage(stateJs);
      assert.equal(s.paused, 'true');
      assert.deepEqual(s.attrs.slice().sort(), ['data-zm-paused', 'data-zm-site']);
      assert.deepEqual(s.vars.filter((v) => v.startsWith('--zm-')), []);
      assert.equal(s.computedRows, '', 'paused must bypass the Home videosPerRow default');
      assert.equal(s.rows, null);
      assert.equal(s.shorts, null);
      assert.equal(s.trailer, null, 'paused must strip the trailer-stopper option (disables ChannelTrailerStopper)');

      // Partial UPDATE_SETTINGS omitting __paused while paused must NOT unpause or leak attributes.
      await evalPage(`new Promise((resolve) => {
        window.__msgListener({ type: 'UPDATE_SETTINGS', settings: { yt_home_hideAds: true, yt_home_hideMixes: undefined } }, {}, resolve);
        setTimeout(resolve, 25);
      })`);
      s = await evalPage(stateJs);
      assert.equal(s.paused, 'true', 'partial UPDATE_SETTINGS while paused must stay paused');
      assert.deepEqual(s.attrs.slice().sort(), ['data-zm-paused', 'data-zm-site']);

      // Storage-persisted paused state keeps working and snapshots report it.
      await evalPage(`(() => {
        window.__store = { ...window.__store, __paused: true };
        window.__storageListener({ zm_settings_youtube: { newValue: window.__store } }, 'local');
      })()`);
      const snapRes = await evalPage(`Promise.race([
        new Promise((resolve) => { window.__msgListener({ type: 'GET_DEBUG_SNAPSHOT' }, {}, resolve); }),
        new Promise((_, reject) => setTimeout(() => reject(new Error('GET_DEBUG_SNAPSHOT timeout')), 2000)),
      ])`);
      assert.equal(snapRes.ok, true);
      assert.equal(snapRes.snapshot.paused, true);
      assert.equal('__paused' in snapRes.snapshot.activeSettings, false);
      assert.equal(snapRes.snapshot.activeSettings.yt_home_videosPerRow, 4);
      assert.equal(snapRes.snapshot.schema, 'zenmode-debug/v1');

      // Unpause via storage change restores every saved option cleanly.
      await evalPage(`(() => {
        window.__store = { yt_home_videosPerRow: 4, yt_global_hideAllShorts: true, yt_channel_hideTrailer: true, __paused: false };
        window.__storageListener({ zm_settings_youtube: { newValue: window.__store } }, 'local');
      })()`);
      s = await evalPage(stateJs);
      assert.equal(s.paused, null);
      assert.equal(s.rows, '4');
      assert.equal(s.varValue, '4');
      assert.equal(s.shorts, 'true');
      assert.equal(s.trailer, 'true', 'unpausing must restore the trailer-stopper option');
      assert.equal(s.computedRows, '4');

      // applySettings() path: paused wins; unpause re-applies.
      await evalPage(`(() => { window.__store = { yt_home_videosPerRow: 5, __paused: true }; return window.ZenEngine.applySettings(); })()`);
      s = await evalPage(stateJs);
      assert.equal(s.paused, 'true');
      assert.equal(s.rows, null);
      assert.equal(s.computedRows, '');

      await evalPage(`(() => { window.__store = { yt_home_videosPerRow: 5, __paused: false }; return window.ZenEngine.applySettings(); })()`);
      s = await evalPage(stateJs);
      assert.equal(s.paused, null);
      assert.equal(s.rows, '5');
      assert.equal(s.computedRows, '5');

      // UPDATE_SETTINGS with replace:true swaps the whole active set (clearMissing).
      await evalPage(`new Promise((resolve) => {
        window.__msgListener({ type: 'UPDATE_SETTINGS', settings: { yt_global_hideAllShorts: true } }, {}, resolve);
        setTimeout(resolve, 25);
      })`);
      s = await evalPage(stateJs);
      assert.equal(s.rows, '5', 'without replace, prior options must be kept');
      assert.equal(s.shorts, 'true');
      await evalPage(`new Promise((resolve) => {
        window.__msgListener({ type: 'UPDATE_SETTINGS', settings: { yt_global_hideAllShorts: true }, replace: true }, {}, resolve);
        setTimeout(resolve, 25);
      })`);
      s = await evalPage(stateJs);
      assert.equal(s.rows, null);
      assert.equal(s.shorts, 'true');
    });
  });

  it('Master Pause disables ShortsRedirect even when the redirect option is saved ON, and unpausing re-enables it', async () => {
    await withShortsSite('/shorts/pauseMe12345', async ({ evalPage, waitForPathname }) => {
      await evalPage(`(() => {
        window.__store = { yt_shorts_redirectToWatch: true, __paused: true };
        window.chrome = {
          runtime: { getManifest: () => ({ version: '2.0' }), onMessage: { addListener(fn) { window.__msgListener = fn; } } },
          storage: {
            local: { get: async (k) => ({ [k]: window.__store }) },
            onChanged: { addListener(fn) { window.__storageListener = fn; } },
          },
        };
      })()`);
      await evalPage(CORE_CONTENT_JS);
      await evalPage(YT_MAIN_JS);
      await evalPage(`window.ZenEngine.applySettings()`);
      await evalPage(`new Promise(r => setTimeout(r, 300))`);

      assert.equal(await evalPage(`document.documentElement.getAttribute('data-zm-paused')`), 'true');
      assert.equal(await evalPage(`document.documentElement.getAttribute('data-zm-yt_shorts_redirectToWatch')`), null,
        'paused must strip the redirect option attribute');
      assert.equal(await evalPage(`location.pathname`), '/shorts/pauseMe12345', 'must NOT redirect while paused');

      // Unpause via storage change: redirect option returns and takes effect immediately.
      await evalPage(`(() => {
        window.__store = { yt_shorts_redirectToWatch: true, __paused: false };
        window.__storageListener({ zm_settings_youtube: { newValue: window.__store } }, 'local');
        return new Promise((resolve) => setTimeout(() => resolve(true), 50));
      })()`).catch(() => {}); // location.replace may destroy the execution context

      const state = await waitForPathname('/watch');
      assert.equal(new URLSearchParams(state.search).get('v'), 'pauseMe12345');
    });
  });

  it('GridFixer reschedules column alignment when global Shorts/Ads hides items or Master Pause drops the per-row default', async () => {
    await withFixturePage(`<ytd-app>
      <ytd-browse page-subtype="home">
        <ytd-rich-grid-renderer>
          <div id="contents">
            <ytd-rich-item-renderer id="g0"></ytd-rich-item-renderer>
            <ytd-rich-item-renderer id="g1"><a href="/shorts/aaa"></a></ytd-rich-item-renderer>
            <ytd-rich-item-renderer id="g2"><ytd-ad-slot-renderer></ytd-ad-slot-renderer></ytd-rich-item-renderer>
            <ytd-rich-item-renderer id="g3"></ytd-rich-item-renderer>
            <ytd-rich-item-renderer id="g4"></ytd-rich-item-renderer>
            <ytd-rich-item-renderer id="g5"></ytd-rich-item-renderer>
            <ytd-rich-item-renderer id="g6"></ytd-rich-item-renderer>
          </div>
        </ytd-rich-grid-renderer>
      </ytd-browse>
    </ytd-app>`, async ({ evalPage }) => {
      const firstCol = () => evalPage(`Array.from(document.querySelectorAll('#contents ytd-rich-item-renderer[is-in-first-column]')).map(el => el.id)`);

      await evalPage(`new Promise(r => setTimeout(r, 700))`);
      // Default 3-per-row on all 7 items: g0(0) g1(1) g2(2) g3(0) g4(1) g5(2) g6(0)
      assert.deepEqual(await firstCol(), ['g0', 'g3', 'g6']);

      await evalPage(`document.documentElement.setAttribute('data-zm-yt_global_hideAllShorts', 'true')`);
      await evalPage(`new Promise(r => setTimeout(r, 200))`);
      // g1 hidden: g0(0) g2(1) g3(2) g4(0) g5(1) g6(2)
      assert.deepEqual(await firstCol(), ['g0', 'g4']);

      await evalPage(`(() => {
        document.documentElement.removeAttribute('data-zm-yt_global_hideAllShorts');
        document.documentElement.setAttribute('data-zm-yt_global_hideAllAds', 'true');
      })()`);
      await evalPage(`new Promise(r => setTimeout(r, 200))`);
      // g2 hidden: g0(0) g1(1) g3(2) g4(0) g5(1) g6(2)
      assert.deepEqual(await firstCol(), ['g0', 'g4']);

      await evalPage(`document.documentElement.setAttribute('data-zm-paused', 'true')`);
      await evalPage(`new Promise(r => setTimeout(r, 200))`);
      // Paused drops the 3-col default -> fallback 5 per row: g0(0) g1(1) g3(2) g4(3) g5(4) g6(0)
      assert.deepEqual(await firstCol(), ['g0', 'g6']);

      await evalPage(`document.documentElement.removeAttribute('data-zm-paused')`);
      await evalPage(`new Promise(r => setTimeout(r, 200))`);
      // Back to 3 per row with g2 still hidden.
      assert.deepEqual(await firstCol(), ['g0', 'g4']);
    }, { injectMainJs: true });
  });

  it('popup Slice 2: Global category renders first and every preset key maps to a real siteConfig option', async () => {
    await withPopupPage(async ({ evalPage }) => {
      await evalPage(`initPopup()`);

      const firstCategory = await evalPage(`document.querySelector('.category-section .category-header .category-title')?.textContent`);
      assert.equal(firstCategory, 'Global');

      const globalInputs = await evalPage(`
        Array.from(document.querySelectorAll('.category-section input[id]')).slice(0, 2).map(i => i.id)
      `);
      assert.deepEqual(globalInputs, ['yt_global_hideAllShorts', 'yt_global_hideAllAds']);

      const presetCheck = await evalPage(`(() => {
        const yt = siteConfig.find(c => c.siteKey === 'youtube');
        const valid = new Set();
        yt.categories.forEach(cat => cat.options.forEach(opt => {
          valid.add(\`\${yt.prefix}_\${cat.name.toLowerCase()}_\${opt.id}\`);
        }));
        const presets = sitePresets.youtube || [];
        return {
          count: presets.length,
          labels: presets.map(p => p.label),
          unknown: presets.flatMap(p => Object.keys(p.settings)).filter(k => !valid.has(k)),
        };
      })()`);
      assert.equal(presetCheck.count, 3);
      assert.deepEqual(presetCheck.labels, ['No Shorts', 'Clean Watch', 'Minimal Focus']);
      assert.deepEqual(presetCheck.unknown, [], `preset settings reference unknown option keys: ${presetCheck.unknown.join(', ')}`);

      // Preset buttons render in the toolbar
      const presetButtons = await evalPage(`
        Array.from(document.querySelectorAll('#presets-bar .preset-btn')).map(b => b.textContent)
      `);
      assert.deepEqual(presetButtons, ['No Shorts', 'Clean Watch', 'Minimal Focus']);
    });
  });

  it('popup Slice 2: master pause stores __paused without losing options, syncs the tab with replace, and updates UI', async () => {
    await withPopupPage(async ({ evalPage }) => {
      await evalPage(`window.__store.zm_settings_youtube.yt_home_hideAds = true;`);
      await evalPage(`initPopup()`);

      // Pause via the real switch
      await evalPage(`(() => {
        const t = document.getElementById('master-toggle');
        t.checked = false;
        t.dispatchEvent(new Event('change'));
      })()`);
      await evalPage(`new Promise(r => setTimeout(r, 50))`);

      const paused = await evalPage(`(() => {
        const msgs = window.__messages.filter(m => m.type === 'UPDATE_SETTINGS');
        return {
          stored: window.__store.zm_settings_youtube,
          lastMsg: msgs[msgs.length - 1],
          bodyClass: document.body.classList.contains('is-paused'),
          bannerHidden: document.getElementById('paused-banner').hidden,
          status: document.getElementById('master-status').textContent,
          toggleChecked: document.getElementById('master-toggle').checked,
        };
      })()`);
      assert.equal(paused.stored.__paused, true);
      assert.equal(paused.stored.yt_home_hideAds, true, 'pause must not drop existing options');
      assert.equal(paused.lastMsg.replace, true);
      assert.equal(paused.lastMsg.settings.__paused, true);
      assert.equal(paused.lastMsg.settings.yt_home_hideAds, true);
      assert.equal(paused.bodyClass, true);
      assert.equal(paused.bannerHidden, false);
      assert.equal(paused.status, 'Paused');
      assert.equal(paused.toggleChecked, false);

      // Unpause restores active state and removes __paused from storage
      await evalPage(`(() => {
        const t = document.getElementById('master-toggle');
        t.checked = true;
        t.dispatchEvent(new Event('change'));
      })()`);
      await evalPage(`new Promise(r => setTimeout(r, 50))`);

      const resumed = await evalPage(`(() => {
        const msgs = window.__messages.filter(m => m.type === 'UPDATE_SETTINGS');
        return {
          stored: window.__store.zm_settings_youtube,
          lastMsg: msgs[msgs.length - 1],
          bodyClass: document.body.classList.contains('is-paused'),
          bannerHidden: document.getElementById('paused-banner').hidden,
          status: document.getElementById('master-status').textContent,
        };
      })()`);
      assert.equal('__paused' in resumed.stored, false);
      assert.equal(resumed.stored.yt_home_hideAds, true);
      assert.equal(resumed.lastMsg.replace, true);
      assert.equal(resumed.lastMsg.settings.__paused, false);
      assert.equal(resumed.bodyClass, false);
      assert.equal(resumed.bannerHidden, true);
      assert.equal(resumed.status, 'Active');
    }, { settings: {} });
  });

  it('popup Slice 2: option search filters by label/id/category name, auto-expands, and restores prior expand state on clear', async () => {
    await withPopupPage(async ({ evalPage }) => {
      await evalPage(`initPopup()`);

      // Expand Video manually before searching; everything else stays collapsed
      await evalPage(`(() => {
        const sections = Array.from(document.querySelectorAll('.category-section'));
        const video = sections.find(s => s.querySelector('.category-title').textContent === 'Video');
        video.querySelector('.category-header').click();
      })()`);

      const visibleState = () => evalPage(`(() => {
        return Array.from(document.querySelectorAll('.category-section')).map(s => ({
          name: s.querySelector('.category-title').textContent,
          sectionVisible: !s.hidden,
          expanded: s.querySelector('.category-header').classList.contains('expanded'),
          optionsVisible: Array.from(s.querySelectorAll('.option-item')).filter(i => !i.hidden).length,
          optionTotal: s.querySelectorAll('.option-item').length,
        }));
      })()`);

      // Match by option id substring -> only Video shows, and only matching options
      await evalPage(`(() => {
        const s = document.getElementById('option-search');
        s.value = 'hideComments';
        s.dispatchEvent(new Event('input'));
      })()`);
      let state = await visibleState();
      let video = state.find(c => c.name === 'Video');
      assert.equal(video.sectionVisible, true);
      assert.ok(video.optionsVisible >= 1 && video.optionsVisible < video.optionTotal,
        `expected only matching options visible in Video, got ${video.optionsVisible}/${video.optionTotal}`);
      assert.equal(state.filter(c => c.sectionVisible && c.name !== 'Video').length, 0, 'non-matching sections must hide');

      // Match by category name -> whole category reveals ('global' appears in no option id/label)
      await evalPage(`(() => {
        const s = document.getElementById('option-search');
        s.value = 'global';
        s.dispatchEvent(new Event('input'));
      })()`);
      state = await visibleState();
      const globalCat = state.find(c => c.name === 'Global');
      assert.equal(globalCat.sectionVisible, true);
      assert.equal(globalCat.optionsVisible, globalCat.optionTotal, 'category-name match reveals all options in the category');
      assert.equal(state.filter(c => c.sectionVisible && c.name !== 'Global').length, 0);

      // Zero matches -> empty state
      await evalPage(`(() => {
        const s = document.getElementById('option-search');
        s.value = 'zzz-nothing-matches';
        s.dispatchEvent(new Event('input'));
      })()`);
      const emptyInfo = await evalPage(`(() => {
        const el = document.querySelector('.empty-state.search-empty');
        return {
          exists: !!el,
          visible: !!el && getComputedStyle(el).display !== 'none',
          text: el?.textContent,
          anySectionVisible: Array.from(document.querySelectorAll('.category-section')).some(s => getComputedStyle(s).display !== 'none'),
        };
      })()`);
      assert.equal(emptyInfo.exists, true);
      assert.equal(emptyInfo.visible, true);
      assert.match(emptyInfo.text, /No matching options\./);
      assert.equal(emptyInfo.anySectionVisible, false);

      // Clear -> restore sections and prior expand/collapse states (Video expanded, rest collapsed)
      await evalPage(`(() => {
        const s = document.getElementById('option-search');
        s.value = '';
        s.dispatchEvent(new Event('input'));
      })()`);
      state = await visibleState();
      assert.equal(state.every(c => c.sectionVisible), true, 'all sections return after clearing');
      assert.equal(state.find(c => c.name === 'Video').expanded, true, 'Video keeps its pre-search expanded state');
      assert.equal(state.filter(c => c.name !== 'Video' && c.expanded).length, 0, 'other sections stay collapsed as before');
      assert.equal(state.every(c => c.optionsVisible === c.optionTotal), true);
      const emptyGone = await evalPage(`(() => {
        const el = document.querySelector('.empty-state.search-empty');
        return !el || getComputedStyle(el).display === 'none';
      })()`);
      assert.equal(emptyGone, true);
    });
  });

  it('popup Slice 2: presets apply expected settings, honor clearOnReset, unpause, replace-sync, and refresh badges', async () => {
    await withPopupPage(async ({ evalPage }) => {
      await evalPage(`window.__store.zm_settings_youtube = { yt_subscriptions_videosPerRow: '5', yt_channel_videosPerRow: '6', __paused: true };`);
      await evalPage(`initPopup()`);

      const clickPreset = (label) => evalPage(`(() => {
        const btn = Array.from(document.querySelectorAll('#presets-bar .preset-btn')).find(b => b.textContent === ${JSON.stringify(label)});
        btn.click();
      })()`);

      // Clean Watch
      await clickPreset('Clean Watch');
      await evalPage(`new Promise(r => setTimeout(r, 50))`);
      let res = await evalPage(`(() => {
        const msgs = window.__messages.filter(m => m.type === 'UPDATE_SETTINGS');
        return {
          stored: window.__store.zm_settings_youtube,
          lastMsg: msgs[msgs.length - 1],
          bodyClass: document.body.classList.contains('is-paused'),
          badges: Array.from(document.querySelectorAll('.category-section')).map(s => ({
            name: s.querySelector('.category-title').textContent,
            badge: s.querySelector('.category-badge')?.textContent,
            badgeHidden: s.querySelector('.category-badge')?.hidden,
          })),
        };
      })()`);
      assert.equal(res.stored.yt_video_hideComments, true);
      assert.equal(res.stored.yt_global_hideAllShorts, false, 'Clean Watch must not enable hideAllShorts');
      assert.equal('__paused' in res.stored, false, 'preset applies must clear pause');
      assert.equal(res.bodyClass, false);
      assert.equal(res.lastMsg.replace, true);
      assert.equal(res.lastMsg.settings.__paused, false);
      assert.equal('__paused' in res.lastMsg.settings, true);
      // clearOnReset opt-in keys stay out of storage even though unrelated keys were reset
      assert.equal('__paused' in res.stored, false);
      assert.equal(Object.prototype.hasOwnProperty.call(res.stored, 'yt_subscriptions_videosPerRow'), false,
        'clearOnReset key must not be written back by a preset apply');
      assert.equal(res.lastMsg.settings.yt_subscriptions_videosPerRow, false);
      // Video badge counts the 9 enabled video options; Global shows 1
      const videoBadge = res.badges.find(b => b.name === 'Video');
      assert.equal(videoBadge.badge, '9');
      assert.equal(videoBadge.badgeHidden, false);
      const globalBadge = res.badges.find(b => b.name === 'Global');
      assert.equal(globalBadge.badge, '1');
      // Categories with zero active options hide their badge
      const shortsBadge = res.badges.find(b => b.name === 'Shorts');
      assert.equal(shortsBadge.badgeHidden, true);

      // No Shorts
      await clickPreset('No Shorts');
      await evalPage(`new Promise(r => setTimeout(r, 50))`);
      res = await evalPage(`window.__store.zm_settings_youtube`);
      assert.equal(res.yt_global_hideAllShorts, true);
      assert.equal(res.yt_shorts_redirectToWatch, true);
      assert.equal(res.yt_video_hideComments, false, 'preset apply replaces previous preset state');
      assert.equal('__paused' in res, false);

      // Minimal Focus while search filter is active -> re-render preserves filter & marks last visible item
      await evalPage(`(() => {
        const s = document.getElementById('option-search');
        s.value = 'shorts';
        s.dispatchEvent(new Event('input'));
      })()`);
      await clickPreset('Minimal Focus');
      await evalPage(`new Promise(r => setTimeout(r, 50))`);
      res = await evalPage(`(() => ({
        stored: window.__store.zm_settings_youtube,
        activePresets: Array.from(document.querySelectorAll('#presets-bar .preset-btn.active')).map(b => b.dataset.presetId),
        hiddenSectionsCount: Array.from(document.querySelectorAll('.category-section')).filter(s => s.hidden).length,
      }))()`);
      assert.equal(res.stored.yt_home_hideTabs, true);
      assert.equal(res.stored.yt_sidebar_hideExplorePanel, true);
      assert.equal(res.stored.yt_video_hideFullscreenGrid, true);
      assert.equal(Object.prototype.hasOwnProperty.call(res.stored, 'yt_subscriptions_videosPerRow'), false);
      assert.equal(Object.prototype.hasOwnProperty.call(res.stored, 'yt_channel_videosPerRow'), false);
      assert.deepEqual(res.activePresets, ['minimalFocus']);
      assert.ok(res.hiddenSectionsCount > 0, 'active search filter must stay applied after preset re-render');

      // Manual toggle clears stale active preset button highlight
      await evalPage(`(() => {
        const cb = document.getElementById('yt_global_hideAllShorts');
        cb.checked = false;
        cb.dispatchEvent(new Event('change'));
      })()`);
      await evalPage(`new Promise(r => setTimeout(r, 50))`);
      const activeAfterEdit = await evalPage(`Array.from(document.querySelectorAll('#presets-bar .preset-btn.active')).length`);
      assert.equal(activeAfterEdit, 0, 'manual toggle must clear stale active preset highlight');
    }, { settings: {} });
  });

  it('popup Slice 2: export emits zenmode-settings/v1 and import round-trips, validates ranges, and rejects bad payloads without touching storage', async () => {
    await withPopupPage(async ({ evalPage }) => {
      await evalPage(`window.__store.zm_settings_youtube = {
        yt_home_hideAds: true,
        yt_home_videosPerRow: '5',
        yt_subscriptions_videosPerRow: '7',
        bogus_key: true
      };`);
      await evalPage(`initPopup()`);

      // Export payload shape (known keys only + schema/site/exportedAt)
      const exported = await evalPage(`(() => {
        const yt = siteConfig.find(c => c.siteKey === 'youtube');
        const payload = buildExportPayload('youtube', yt, window.__store.zm_settings_youtube);
        return payload;
      })()`);
      assert.equal(exported.schema, 'zenmode-settings/v1');
      assert.equal(exported.site, 'youtube');
      assert.ok(typeof exported.exportedAt === 'string' && exported.exportedAt.length > 0);
      assert.equal(exported.settings.yt_home_hideAds, true);
      assert.equal(exported.settings.yt_home_videosPerRow, '5');
      assert.equal(Object.prototype.hasOwnProperty.call(exported.settings, 'bogus_key'), false, 'export must omit unknown keys');
      assert.equal(exported.settings.yt_subscriptions_videosPerRow, '7', 'known clearOnReset keys still export');

      // Export click shows a toast and does not throw
      await evalPage(`document.getElementById('export-btn').click(); new Promise(r => setTimeout(r, 30))`);
      const exportToast = await evalPage(`(() => {
        const t = document.getElementById('status-toast');
        return { hidden: t.hidden, text: t.textContent, isError: t.classList.contains('is-error') };
      })()`);
      assert.equal(exportToast.hidden, false);
      assert.match(exportToast.text, /Exported/i);
      assert.equal(exportToast.isError, false);

      // Successful import round-trip (replace sync, paused flag honored).
      // The "__proto__" key is injected as raw JSON text so JSON.parse produces
      // the real own-property prototype-pollution shape.
      const importOk = await evalPage(`(() => {
        const yt = siteConfig.find(c => c.siteKey === 'youtube');
        let raw = JSON.stringify({
          schema: 'zenmode-settings/v1',
          site: 'youtube',
          exportedAt: new Date().toISOString(),
          settings: {
            yt_home_hideAds: true,
            yt_home_videosPerRow: '4',
            constructor: true,
            unknown_option: true,
            __paused: true
          }
        });
        raw = raw.replace('"settings":{', '"settings":{"__proto__":{"polluted":true},');
        return importSettingsFromText(raw, 'youtube', yt);
      })()`);
      assert.equal(importOk.ok, true);
      assert.equal(importOk.ignoredCount >= 2, true, `expected unknown + prototype keys ignored, got ${importOk.ignoredCount}`);

      const afterImport = await evalPage(`(() => {
        const msgs = window.__messages.filter(m => m.type === 'UPDATE_SETTINGS');
        return {
          stored: window.__store.zm_settings_youtube,
          lastMsg: msgs[msgs.length - 1],
          bodyClass: document.body.classList.contains('is-paused'),
          bannerHidden: document.getElementById('paused-banner').hidden,
          polluted: ({}).polluted,
          toast: (() => { const t = document.getElementById('status-toast'); return { hidden: t.hidden, text: t.textContent, isError: t.classList.contains('is-error') }; })(),
        };
      })()`);
      assert.equal(afterImport.stored.yt_home_hideAds, true);
      assert.equal(afterImport.stored.yt_home_videosPerRow, '4');
      assert.equal(afterImport.stored.__paused, true);
      assert.equal(afterImport.lastMsg.replace, true);
      assert.equal(afterImport.lastMsg.settings.__paused, true);
      // messageSettings covers every known option so stale attributes clear
      const coverage = await evalPage(`(() => {
        const yt = siteConfig.find(c => c.siteKey === 'youtube');
        const msgs = window.__messages.filter(m => m.type === 'UPDATE_SETTINGS');
        const last = msgs[msgs.length - 1].settings;
        let missing = [];
        yt.categories.forEach(cat => cat.options.forEach(opt => {
          const id = \`\${yt.prefix}_\${cat.name.toLowerCase()}_\${opt.id}\`;
          if (!(id in last)) missing.push(id);
        }));
        return missing;
      })()`);
      assert.deepEqual(coverage, [], `messageSettings missing known options: ${coverage.slice(0, 5).join(', ')}`);
      assert.equal(afterImport.bodyClass, true);
      assert.equal(afterImport.bannerHidden, false);
      assert.equal(afterImport.polluted, undefined, 'prototype pollution must not leak');
      assert.equal(afterImport.toast.isError, false);

      // Rejections leave storage untouched and show an inline error toast
      const rejectCases = [
        { raw: 'not json at all', label: 'invalid JSON' },
        { raw: JSON.stringify({ schema: 'other/v1', site: 'youtube', settings: {} }), label: 'wrong schema' },
        { raw: JSON.stringify({ schema: 'zenmode-settings/v1', site: 'twitch', settings: {} }), label: 'wrong site' },
        { raw: JSON.stringify({ schema: 'zenmode-settings/v1', site: 'youtube', settings: { yt_home_videosPerRow: '99' } }), label: 'out-of-range value' },
        { raw: JSON.stringify({ schema: 'zenmode-settings/v1', site: 'youtube', settings: { yt_home_hideAds: 'yes' } }), label: 'non-boolean checkbox' },
      ];
      for (const c of rejectCases) {
        const before = await evalPage(`JSON.stringify(window.__store.zm_settings_youtube)`);
        const result = await evalPage(`(() => {
          const yt = siteConfig.find(cc => cc.siteKey === 'youtube');
          return importSettingsFromText(${JSON.stringify(c.raw)}, 'youtube', yt);
        })()`);
        assert.equal(result.ok, false, `${c.label} must be rejected`);
        assert.ok(typeof result.error === 'string' && result.error.length > 0, `${c.label} needs an error message`);
        const after = await evalPage(`JSON.stringify(window.__store.zm_settings_youtube)`);
        assert.equal(after, before, `${c.label} must not mutate storage`);
        const toast = await evalPage(`(() => {
          const t = document.getElementById('status-toast');
          return { hidden: t.hidden, isError: t.classList.contains('is-error'), text: t.textContent };
        })()`);
        assert.equal(toast.hidden, false, `${c.label} should surface an inline error toast`);
        assert.equal(toast.isError, true, `${c.label} toast must use the error style`);
      }

      // Numeric-string range value inside bounds is accepted and stored as a string
      const rangeOk = await evalPage(`(() => {
        const yt = siteConfig.find(cc => cc.siteKey === 'youtube');
        return importSettingsFromText(JSON.stringify({
          schema: 'zenmode-settings/v1', site: 'youtube',
          settings: { yt_home_videosPerRow: 6 }
        }), 'youtube', yt);
      })()`);
      assert.equal(rangeOk.ok, true);
      const rangeStored = await evalPage(`window.__store.zm_settings_youtube.yt_home_videosPerRow`);
      assert.equal(rangeStored, '6');
    }, { settings: {} });
  });

  it('popup Slice 1: YouTube category order matches spec and all 142 option ids are preserved verbatim', async () => {
    const expectedFlat = expectedYouTubeFullIds();
    assert.equal(expectedFlat.length, 142, 'spec contract must enumerate exactly 142 options');
    assert.equal(new Set(expectedFlat).size, 142, 'spec contract ids must be unique');

    await withPopupPage(async ({ evalPage }) => {
      await evalPage(`initPopup()`);

      // siteConfig structure: exact category order + exact ordered ids per category
      const configShape = await evalPage(`(() => {
        const yt = siteConfig.find(c => c.siteKey === 'youtube');
        return yt.categories.map(cat => ({
          name: cat.name,
          ids: cat.options.map(o => o.id),
        }));
      })()`);
      assert.deepEqual(configShape.map(c => c.name), EXPECTED_YT_CATEGORY_ORDER);
      for (const cat of configShape) {
        assert.ok(EXPECTED_YT_ORDERED_IDS[cat.name], `unexpected category "${cat.name}"`);
        assert.deepEqual(cat.ids, EXPECTED_YT_ORDERED_IDS[cat.name],
          `category "${cat.name}" option ids/order diverge from spec`);
      }

      // Rendered DOM follows the same order (sections + input ids)
      const domOrder = await evalPage(`(() => {
        const sections = Array.from(document.querySelectorAll('.category-section'));
        return {
          titles: sections.map(s => s.querySelector('.category-title').textContent),
          inputIds: Array.from(document.querySelectorAll('.category-section input[id]')).map(i => i.id),
        };
      })()`);
      assert.deepEqual(domOrder.titles, EXPECTED_YT_CATEGORY_ORDER);
      assert.deepEqual(domOrder.inputIds, expectedFlat);

      // Typo-fixed labels render with corrected text under their unchanged ids
      const labelChecks = await evalPage(`Object.entries(${JSON.stringify(EXPECTED_YT_LABEL_FIXES)}).map(([fullId, label]) => {
        const el = document.querySelector('.option-item[data-full-id="' + fullId + '"] .option-label');
        return { fullId, actual: el ? el.textContent : null, expected: label };
      })`);
      for (const c of labelChecks) {
        assert.equal(c.actual, c.expected, `label fix for ${c.fullId}`);
      }
    });
  });

  it('popup Slice 1: subgroup headers, data-subgroup membership, indentation, and preview-hint slots render per spec', async () => {
    await withPopupPage(async ({ evalPage }) => {
      await evalPage(`initPopup()`);

      const perCategory = await evalPage(`(() => {
        return Array.from(document.querySelectorAll('.category-section')).map(section => {
          const group = section.querySelector('.options-group');
          const children = Array.from(group.children);
          const headers = children.filter(n => n.classList.contains('subgroup-header'));
          let currentSubgroup = null;
          const membershipErrors = [];
          children.forEach(node => {
            if (node.classList.contains('subgroup-header')) {
              currentSubgroup = node.dataset.subgroup || null;
            } else if (node.classList.contains('option-item')) {
              const itemSubgroup = node.hasAttribute('data-subgroup') ? node.dataset.subgroup : null;
              if (itemSubgroup !== currentSubgroup) {
                membershipErrors.push(node.dataset.fullId + ' has subgroup ' + JSON.stringify(itemSubgroup)
                  + ' expected ' + JSON.stringify(currentSubgroup));
              }
            }
          });
          return {
            name: section.querySelector('.category-title').textContent,
            headerLabels: headers.map(h => h.textContent),
            headerAttrs: headers.map(h => h.dataset.subgroup),
            membershipErrors,
            indentedIds: Array.from(section.querySelectorAll('.option-item.is-indented')).map(i => i.dataset.fullId),
          };
        });
      })()`);

      assert.deepEqual(perCategory.map(c => c.name), EXPECTED_YT_CATEGORY_ORDER);
      for (const cat of perCategory) {
        const expectedHeaders = EXPECTED_YT_SUBGROUPS[cat.name];
        assert.deepEqual(cat.headerLabels, expectedHeaders, `subgroup headers for ${cat.name}`);
        assert.deepEqual(cat.headerAttrs, expectedHeaders, `data-subgroup attrs for ${cat.name}`);
        assert.deepEqual(cat.membershipErrors, [], `subgroup membership errors in ${cat.name}`);
        const expectedIndented = (EXPECTED_YT_INDENTED_IDS[cat.name] || [])
          .map(id => `yt_${cat.name.toLowerCase()}_${id}`);
        assert.deepEqual(cat.indentedIds, expectedIndented, `indented rows for ${cat.name}`);
      }

      // Every option row wraps its label in .option-meta with a hidden preview-hint slot
      const metaInfo = await evalPage(`(() => {
        const items = Array.from(document.querySelectorAll('.option-item'));
        return {
          total: items.length,
          withMetaLabel: items.filter(i => i.querySelector(':scope > .option-meta > .option-label')).length,
          withHiddenHint: items.filter(i => {
            const h = i.querySelector(':scope > .option-meta > .option-preview-hint');
            return h && h.hidden;
          }).length,
        };
      })()`);
      assert.equal(metaInfo.total, 142);
      assert.equal(metaInfo.withMetaLabel, 142, 'every option label must sit inside .option-meta');
      assert.equal(metaInfo.withHiddenHint, 142, 'every option row reserves a hidden preview-hint slot');

      // Indentation is visually distinct: left rail + extra indent vs plain rows
      const indentStyles = await evalPage(`(() => {
        const ind = document.querySelector('.option-item.is-indented');
        const plain = document.querySelector('.category-section .option-item');
        const gi = getComputedStyle(ind);
        const gp = getComputedStyle(plain);
        return {
          indBorderLeftWidth: parseFloat(gi.borderLeftWidth),
          plainBorderLeftWidth: parseFloat(gp.borderLeftWidth),
          indPaddingLeft: parseFloat(gi.paddingLeft),
          plainPaddingLeft: parseFloat(gp.paddingLeft),
          indMarginLeft: parseFloat(gi.marginLeft),
          plainMarginLeft: parseFloat(gp.marginLeft),
        };
      })()`);
      assert.ok(indentStyles.indBorderLeftWidth >= 1, 'indented rows need a visible left rail');
      assert.equal(indentStyles.plainBorderLeftWidth, 0, 'plain rows must not have a left rail');
      assert.ok(indentStyles.indPaddingLeft > indentStyles.plainPaddingLeft, 'indented rows need extra left padding');
      assert.ok(indentStyles.indMarginLeft > indentStyles.plainMarginLeft, 'indented rows need a left offset');
    });
  });

  it('popup Slice 1: search matches subgroup names, hides empty subgroup headers, marks last visible, and restores on clear', async () => {
    await withPopupPage(async ({ evalPage }) => {
      await evalPage(`initPopup()`);

      const headerState = () => evalPage(`(() => {
        const headers = Array.from(document.querySelectorAll('.subgroup-header'));
        return {
          total: headers.length,
          notHidden: headers.filter(h => !h.hidden).length,
          lastVisibleCount: document.querySelectorAll('.option-item.is-last-visible').length,
        };
      })()`);

      // Initial render: every subgroup header present and unhidden
      let st = await headerState();
      assert.equal(st.total, 21, 'expected 21 subgroup headers across the six grouped categories');
      assert.equal(st.notHidden, 21);
      assert.equal(st.lastVisibleCount, 0);

      const runQuery = async (q) => {
        await evalPage(`(() => {
          const s = document.getElementById('option-search');
          s.value = ${JSON.stringify(q)};
          s.dispatchEvent(new Event('input'));
        })()`);
        return evalPage(`(() => {
          return Array.from(document.querySelectorAll('.category-section'))
            .filter(sec => !sec.hidden)
            .map(sec => ({
              name: sec.querySelector('.category-title').textContent,
              visibleHeaders: Array.from(sec.querySelectorAll('.subgroup-header')).filter(h => !h.hidden).map(h => h.textContent),
              hiddenHeaderCount: Array.from(sec.querySelectorAll('.subgroup-header')).filter(h => h.hidden).length,
              visibleItems: Array.from(sec.querySelectorAll('.option-item')).filter(i => !i.hidden).map(i => i.dataset.fullId),
              itemSubgroups: Array.from(new Set(Array.from(sec.querySelectorAll('.option-item')).filter(i => !i.hidden).map(i => i.dataset.subgroup))),
              lastVisible: Array.from(sec.querySelectorAll('.option-item.is-last-visible')).map(i => i.dataset.fullId),
            }));
        })()`);
      };

      // Subgroup-name query reveals only the owning section + subgroup
      let sections = await runQuery('right sidebar');
      assert.deepEqual(sections.map(s => s.name), ['Video']);
      assert.deepEqual(sections[0].visibleHeaders, ['Right Sidebar']);
      assert.equal(sections[0].hiddenHeaderCount, 4, 'other Video subgroup headers must hide during search');
      assert.deepEqual(sections[0].itemSubgroups, ['Right Sidebar']);
      assert.equal(sections[0].visibleItems.length, 9);
      assert.deepEqual(sections[0].lastVisible, ['yt_video_hideWatchedProgress'],
        'last visible item of the section loses its bottom border');

      sections = await runQuery('settings & footer');
      assert.deepEqual(sections.map(s => s.name), ['Sidebar']);
      assert.deepEqual(sections[0].visibleHeaders, ['Settings & Footer']);
      assert.equal(sections[0].visibleItems.length, 7);
      assert.deepEqual(sections[0].itemSubgroups, ['Settings & Footer']);
      assert.deepEqual(sections[0].lastVisible, ['yt_sidebar_hideFooter']);

      // Clearing restores every header and drops transient last-visible marks
      await evalPage(`(() => {
        const s = document.getElementById('option-search');
        s.value = '';
        s.dispatchEvent(new Event('input'));
      })()`);
      st = await headerState();
      assert.equal(st.notHidden, 21, 'all subgroup headers return after clearing');
      assert.equal(st.lastVisibleCount, 0, 'no stale is-last-visible marks remain');
      const allItemsVisible = await evalPage(`Array.from(document.querySelectorAll('.option-item')).every(i => !i.hidden)`);
      assert.equal(allItemsVisible, true);
    });
  });

  it('popup Slice 1: Pick button lives in the toolbar search row and shows only for inspector sites', async () => {
    // YouTube (inspector: true): visible with icon + label inside .search-row
    await withPopupPage(async ({ evalPage }) => {
      await evalPage(`initPopup()`);
      const st = await evalPage(`(() => {
        const btn = document.getElementById('pick-element-btn');
        if (!btn) return { exists: false };
        const row = btn.closest('.search-row');
        return {
          exists: true,
          hidden: btn.hidden,
          display: getComputedStyle(btn).display,
          inSearchRow: !!row,
          rowHasSearchWrap: !!row && !!row.querySelector(':scope > .search-wrap'),
          toolbarHasRow: !!document.querySelector('#popup-toolbar > .search-row'),
          type: btn.getAttribute('type'),
          classes: btn.className.split(/\\s+/),
          title: btn.getAttribute('title'),
          ariaLabel: btn.getAttribute('aria-label'),
          hasSvgIcon: !!btn.querySelector('svg'),
          text: btn.textContent.trim(),
        };
      })()`);
      assert.equal(st.exists, true, '#pick-element-btn must exist in popup.html');
      assert.equal(st.hidden, false);
      assert.notEqual(st.display, 'none');
      assert.equal(st.toolbarHasRow, true, '.search-wrap and Pick button must share a .search-row in #popup-toolbar');
      assert.equal(st.inSearchRow, true);
      assert.equal(st.rowHasSearchWrap, true);
      assert.equal(st.type, 'button');
      assert.ok(st.classes.includes('pick-btn'));
      assert.match(st.title, /pick an element on the page/i);
      assert.equal(st.ariaLabel, 'Pick element on page');
      assert.equal(st.hasSvgIcon, true, 'Pick button needs an inline SVG icon');
      assert.equal(st.text, 'Pick');
    });

    // Supported non-inspector site: toolbar renders but Pick stays hidden
    await withPopupPage(async ({ evalPage }) => {
      await evalPage(`(() => {
        siteConfig.push({ regex: /example\\.test$/, siteKey: 'example', prefix: 'ex', categories: [] });
        return initPopup();
      })()`);
      const st = await evalPage(`(() => {
        const btn = document.getElementById('pick-element-btn');
        return {
          site: document.getElementById('site-name').textContent,
          toolbarHidden: document.getElementById('popup-toolbar').hidden,
          hidden: btn.hidden,
          display: getComputedStyle(btn).display,
        };
      })()`);
      assert.equal(st.site, 'example');
      assert.equal(st.toolbarHidden, false);
      assert.equal(st.hidden, true, 'Pick must stay hidden on non-inspector sites');
      assert.equal(st.display, 'none');
    }, { tabUrl: 'https://www.example.test/' });

    // Unsupported site: entire toolbar (incl. Pick) hidden
    await withPopupPage(async ({ evalPage }) => {
      await evalPage(`initPopup()`);
      const st = await evalPage(`(() => {
        const btn = document.getElementById('pick-element-btn');
        return {
          site: document.getElementById('site-name').textContent,
          toolbarHidden: document.getElementById('popup-toolbar').hidden,
          hidden: btn.hidden,
        };
      })()`);
      assert.equal(st.site, 'Unsupported Site');
      assert.equal(st.toolbarHidden, true);
      assert.equal(st.hidden, true);
    }, { tabUrl: 'https://example.com/nope' });
  });

  it('popup.html loads selector-parser.js, inspector-client.js, then popup.js in that exact order', () => {
    const scripts = Array.from(POPUP_HTML.matchAll(/<script[^>]*src="([^"]+)"[^>]*><\/script>/g))
      .map((m) => m[1]);
    assert.deepEqual(scripts, [
      '../core/selector-parser.js',
      'inspector-client.js',
      'popup.js',
    ], 'popup.html must load scripts in dependency order');
  });

  // -------------------------------------------------------------------------
  // Slice 2: CSS selector parser + hover highlight + pick-on-page inspector
  // ---------------------------------------------------------------------------

  it('parseSelectorsByOption: real styles.css maps 141/142 visual options, excludes helpers and redirect, keeps grid rules', async () => {
    await withPopupPage(async ({ evalPage }) => {
      const result = await evalPage(`(async () => {
        window.__zmStylesCss = ${JSON.stringify(YT_CSS)};
        const map = await window.ZenSelectorParser.loadSiteSelectors('youtube');
        return { keys: Object.keys(map), map };
      })()`);

      const allKeys = expectedYouTubeFullIds();
      assert.equal(allKeys.length, 142);
      const expectedVisual = allKeys.filter((k) => k !== 'yt_shorts_redirectToWatch');
      assert.equal(expectedVisual.length, 141);

      assert.deepEqual(
        [...result.keys].sort(),
        [...expectedVisual].sort(),
        'parsed selector map must cover exactly the 141 visual options'
      );
      assert.equal(result.map['yt_shorts_redirectToWatch'], undefined,
        'pure-JS redirect option must not appear (its rule uses visibility, not display:none)');

      // Every mapped option has at least one non-empty target selector
      for (const key of expectedVisual) {
        const sels = result.map[key];
        assert.ok(Array.isArray(sels) && sels.length >= 1, `${key} must map to >=1 selector`);
        assert.ok(sels.every((s) => typeof s === 'string' && s.trim().length > 0), `${key} has empty selector`);
      }

      // Non-hide helper rules must not leak in as targets
      const allSelectors = Object.values(result.map).flat();
      assert.ok(!allSelectors.some((s) => s.includes('#frosted-glass')),
        'frosted-glass helper rule must be excluded');
      assert.ok(!result.map['yt_header_hideSidebar'].includes('ytd-app'),
        'ytd-app persistent-guide-width helper must be excluded');

      // videosPerRow / videosPerRowAuto grid rules are mapped per page subtype
      assert.ok(result.map['yt_home_videosPerRowAuto'].some((s) =>
        s === 'ytd-browse[page-subtype="home"] ytd-rich-grid-renderer'), 'home auto grid target');
      assert.ok(result.map['yt_subscriptions_videosPerRowAuto'].some((s) =>
        s.includes('ytd-browse[page-subtype="subscriptions"] ytd-rich-grid-renderer')), 'subscriptions auto grid target');
      assert.ok(result.map['yt_channel_videosPerRowAuto'].some((s) =>
        s.includes('ytd-browse[page-subtype="channels"] ytd-rich-grid-renderer')), 'channel auto grid target');
      assert.ok(result.map['yt_home_videosPerRow'].some((s) =>
        s.includes('ytd-browse[page-subtype="home"] ytd-rich-grid-renderer')), 'home manual grid target');
      assert.ok(result.map['yt_subscriptions_videosPerRow'].some((s) =>
        s.includes('ytd-browse[page-subtype="subscriptions"]')), 'subscriptions manual grid target');
      assert.ok(result.map['yt_channel_videosPerRow'].some((s) =>
        s.includes('ytd-browse[page-subtype="channels"]')), 'channel manual grid target');

      // Spot-check a display:none option keeps its full target chain
      assert.ok(result.map['yt_home_hideShorts'].some((s) =>
        s.includes('ytd-rich-item-renderer:has(a[href*="/shorts/"])')), 'hideShorts target chain intact');
    });
  });

  it('parseSelectorsByOption: handles @media, quoted/bracketed commas, :not prefixes, pseudo-elements, dual attrs, and non-hide rules', async () => {
    const syntheticCss = [
      '/* comment with { braces } and html[data-zm-fake] inside */',
      'html[data-zm-test_a] foo::before { display: none !important; }',
      '@media (min-width: 100px) {',
      '  html:not([data-zm-paused]):not([data-zm-test_b]) bar { --ytd-rich-grid-items-per-row: var(--zm-test_b, 3) !important; }',
      '}',
      'html[data-zm-test_c][data-zm-test_d] a:has([title="x,y"], b[k="z,w"]), sibling { display: none; }',
      'html[data-zm-helper] ytd-app { height: 56px !important; }',
      'html[data-zm-visrule] player { visibility: hidden !important; }',
      'html[data-zm-plain] div { display: block; }',
      'no-html-prefix rule { display: none; }',
    ].join('\n');

    await withPopupPage(async ({ evalPage }) => {
      const map = await evalPage(`window.ZenSelectorParser.parseSelectorsByOption(${JSON.stringify(syntheticCss)})`);
      assert.deepEqual(Object.keys(map).sort(), ['test_a', 'test_b', 'test_c', 'test_d']);
      // pseudo-element stripped from target
      assert.deepEqual(map.test_a, ['foo']);
      // :not(...) attrs are NOT positive; body var(--zm-...) maps the key; target intact
      assert.deepEqual(map.test_b, ['bar']);
      // dual positive attrs each map the target; comma split respects quotes/brackets;
      // un-gated parts (no html[...] prefix) are dropped since they map to no option
      assert.deepEqual(map.test_c, ['a:has([title="x,y"], b[k="z,w"])']);
      assert.deepEqual(map.test_d, ['a:has([title="x,y"], b[k="z,w"])']);
    });
  });

  it('manifest wires core/inspector.js directly after core/content.js for every site', () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'manifest.json'), 'utf8'));
    assert.ok(Array.isArray(manifest.content_scripts) && manifest.content_scripts.length >= 3);
    for (const entry of manifest.content_scripts) {
      const js = entry.js || [];
      const idx = js.indexOf('core/content.js');
      assert.ok(idx >= 0, `site ${JSON.stringify(entry.matches)} missing core/content.js`);
      assert.equal(js[idx + 1], 'core/inspector.js',
        `site ${JSON.stringify(entry.matches)} must load core/inspector.js right after core/content.js`);
    }
  });

  // Shared harness for Slice 2 popup inspector tests: extends the base mock
  // with tabs.connect, a script-controlled sendMessage responder, and a
  // window.close spy so nothing actually navigates/closes.
  async function withInspectorPopupPage(fn, { settings = {}, tabUrl } = {}) {
    return withPopupPage(async (ctx) => {
      const { evalPage } = ctx;
      await evalPage(`(() => {
        window.__closed = 0;
        window.close = () => { window.__closed += 1; };
        window.__ports = [];
        chrome.tabs.connect = (tabId, opts) => {
          window.__ports.push({ tabId, opts });
          return { onDisconnect: { addListener() {} }, postMessage() {} };
        };
        window.__sentMessages = [];
        window.__responder = null;
        chrome.tabs.sendMessage = (tabId, msg) => {
          window.__sentMessages.push({ tabId, msg });
          const resp = typeof window.__responder === 'function' ? window.__responder(msg) : { ok: true };
          return Promise.resolve(resp);
        };
        window.__zmStylesCss = ${JSON.stringify(YT_CSS)};
      })()`);
      return fn(ctx);
    }, { settings, ...(tabUrl ? { tabUrl } : {}) });
  }

  const hoverRow = (evalPage, fullId) => evalPage(`(() => {
    const row = document.querySelector('.option-item[data-full-id="${fullId}"]');
    row.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
  })()`);

  const leaveRow = (evalPage, fullId) => evalPage(`(() => {
    const row = document.querySelector('.option-item[data-full-id="${fullId}"]');
    row.dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: document.body }));
  })()`);

  const hintState = (evalPage, fullId) => evalPage(`(() => {
    const h = document.querySelector('.option-item[data-full-id="${fullId}"] .option-preview-hint');
    return { exists: !!h, hidden: h.hidden, text: h.textContent, classes: h.className.split(/\\s+/) };
  })()`);

  it('popup hover preview: opens zenmode-preview port, sends HIGHLIGHT_OPTION with parsed selectors, renders every status hint, clears on leave', async () => {
    await withInspectorPopupPage(async ({ evalPage }) => {
      await evalPage(`initPopup()`);

      // Inspector site opens the preview port exactly once
      const ports = await evalPage(`window.__ports`);
      assert.equal(ports.length, 1);
      assert.equal(ports[0].tabId, 7);
      assert.equal(ports[0].opts.name, 'zenmode-preview');

      // Non-inspector behavior stays clean on unsupported sites (covered
      // elsewhere); here verify hover -> message + hint lifecycle.
      await evalPage(`window.__responder = (msg) => {
        if (msg.fullId === 'yt_home_hideShorts') return { ok: true, status: 'visible', count: 3 };
        if (msg.fullId === 'yt_home_hideTabs') return { ok: true, status: 'visible', count: 1 };
        if (msg.fullId === 'yt_sidebar_hideFooter') return { ok: true, status: 'hidden', count: 0 };
        if (msg.fullId === 'yt_video_hideTitle') return { ok: true, status: 'offscreen', count: 0 };
        if (msg.fullId === 'yt_channel_hideBanner') return { ok: true, status: 'not-found', count: 0 };
        if (msg.fullId === 'yt_shorts_redirectToWatch') return { ok: true, status: 'action', count: 0 };
        return { ok: true, status: 'not-found', count: 0 };
      }`);

      const cases = [
        ['yt_home_hideShorts', '3 on page', 'is-visible'],
        ['yt_home_hideTabs', 'Highlighted', 'is-visible'],
        ['yt_sidebar_hideFooter', 'Hidden', 'is-hidden'],
        ['yt_video_hideTitle', 'Off-screen', 'is-muted'],
        ['yt_channel_hideBanner', 'Not on page', 'is-muted'],
        ['yt_shorts_redirectToWatch', 'Action', 'is-muted'],
      ];
      for (const [fullId, text, cls] of cases) {
        await hoverRow(evalPage, fullId);
        await evalPage(`new Promise(r => setTimeout(r, 30))`);
        const st = await hintState(evalPage, fullId);
        assert.equal(st.hidden, false, `${fullId} hint must show`);
        assert.equal(st.text, text, `${fullId} hint text`);
        assert.ok(st.classes.includes(cls), `${fullId} hint class ${cls}, got ${st.classes.join(' ')}`);
      }

      // Message contract for a real option row
      const msgs = await evalPage(`window.__sentMessages.filter(m => m.msg.type === 'HIGHLIGHT_OPTION')`);
      const shortsMsg = msgs.find((m) => m.msg.fullId === 'yt_home_hideShorts');
      assert.ok(shortsMsg, 'HIGHLIGHT_OPTION sent for hovered row');
      assert.equal(shortsMsg.tabId, 7);
      assert.equal(shortsMsg.msg.category, 'Home');
      assert.equal(shortsMsg.msg.label, 'Hide Shorts');
      assert.ok(Array.isArray(shortsMsg.msg.selectors) && shortsMsg.msg.selectors.length >= 1,
        'parsed selectors travel with the message');
      assert.equal(shortsMsg.msg.isAction, false);
      const redirectMsg = msgs.find((m) => m.msg.fullId === 'yt_shorts_redirectToWatch');
      assert.ok(redirectMsg && redirectMsg.msg.isAction === true && redirectMsg.msg.selectors.length === 0,
        'redirectToWatch is flagged as an action with no selectors');

      // Leaving a row clears the highlight and hides the hint
      await hoverRow(evalPage, 'yt_home_hideShorts');
      await evalPage(`new Promise(r => setTimeout(r, 30))`);
      const clearsBefore = await evalPage(`window.__sentMessages.filter(m => m.msg.type === 'CLEAR_HIGHLIGHT').length`);
      await leaveRow(evalPage, 'yt_home_hideShorts');
      await evalPage(`new Promise(r => setTimeout(r, 20))`);
      const clearsAfter = await evalPage(`window.__sentMessages.filter(m => m.msg.type === 'CLEAR_HIGHLIGHT').length`);
      assert.equal(clearsAfter, clearsBefore + 1);
      const stAfter = await hintState(evalPage, 'yt_home_hideShorts');
      assert.equal(stAfter.hidden, true, 'hint hides after mouseleave');

      // Toggling a checkbox in the hovered row re-triggers the preview
      await hoverRow(evalPage, 'yt_home_hideTabs');
      await evalPage(`new Promise(r => setTimeout(r, 30))`);
      const beforeToggle = await evalPage(`window.__sentMessages.filter(m => m.msg.type === 'HIGHLIGHT_OPTION' && m.msg.fullId === 'yt_home_hideTabs').length`);
      await evalPage(`(() => {
        const cb = document.getElementById('yt_home_hideTabs');
        cb.checked = !cb.checked;
        cb.dispatchEvent(new Event('change'));
      })()`);
      await evalPage(`new Promise(r => setTimeout(r, 50))`);
      const afterToggle = await evalPage(`window.__sentMessages.filter(m => m.msg.type === 'HIGHLIGHT_OPTION' && m.msg.fullId === 'yt_home_hideTabs').length`);
      assert.equal(afterToggle, beforeToggle + 1, 'checkbox toggle in hovered row re-triggers preview');
    });
  });

  it('popup hover preview stability: labels show full text without idle ellipsis, zero row/label height shift on hover, and clear control gap across all sites', async () => {
    const sites = [
      {
        tabUrl: 'https://www.youtube.com/',
        ids: [
          'yt_header_hideMircophoneSearchIcon',
          'yt_sidebar_hideAllSubscriptionsButton',
          'yt_sidebar_hideYoutubePremiumButton',
          'yt_home_videosPerRow',
          'yt_global_hideAllShorts',
        ],
      },
      {
        tabUrl: 'https://www.twitch.tv/',
        ids: [
          'tw_chat_hidePinnedAndHighlights',
          'tw_stream_hideExtensionsOverlay',
          'tw_global_hideAllPromos',
        ],
      },
      {
        tabUrl: 'https://www.bilibili.com/',
        ids: [
          'bi_video_hideCommentReplies',
          'bi_space_hideMasterpiece',
          'bi_global_hideAllAds',
        ],
      },
    ];
    const hintResponses = [
      { ok: true, status: 'hidden', count: 0 },
      { ok: true, status: 'visible', count: 1 },
      { ok: true, status: 'visible', count: 12 },
      { ok: true, status: 'not-found', count: 0 },
      { ok: true, status: 'offscreen', count: 0 },
      { ok: true, status: 'action', count: 0 },
    ];

    for (const site of sites) {
      await withInspectorPopupPage(async ({ evalPage }) => {
        await evalPage(`initPopup()`);
        await evalPage(`document.querySelectorAll('.category-header').forEach(h => h.click())`);
        await evalPage(`new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))`);

        for (const fullId of site.ids) {
          const before = await evalPage(`(() => {
            const row = document.querySelector('.option-item[data-full-id="${fullId}"]');
            const label = row.querySelector('.option-label');
            const cs = getComputedStyle(label);
            return {
              rowHeight: row.getBoundingClientRect().height,
              labelHeight: label.getBoundingClientRect().height,
              labelTruncated: label.scrollWidth > label.clientWidth + 1,
              textOverflow: cs.textOverflow,
              overflowX: row.scrollWidth > row.clientWidth + 1,
            };
          })()`);

          assert.equal(before.overflowX, false, `${fullId} must not overflow horizontally at idle`);
          assert.equal(before.labelTruncated, false, `${fullId} must show full label text without truncation at idle`);
          assert.notEqual(before.textOverflow, 'ellipsis', `${fullId} must not ellipsis-truncate label text`);

          for (const resp of hintResponses) {
            await evalPage(`window.__responder = () => (${JSON.stringify(resp)})`);
            await hoverRow(evalPage, fullId);
            await evalPage(`new Promise(r => setTimeout(r, 25))`);

            const after = await evalPage(`(() => {
              const row = document.querySelector('.option-item[data-full-id="${fullId}"]');
              const label = row.querySelector('.option-label');
              const hint = row.querySelector('.option-preview-hint');
              const control = row.querySelector('.switch, .option-range-control, input[type="range"]');
              const hintRect = hint.getBoundingClientRect();
              const controlRect = control.getBoundingClientRect();
              return {
                rowHeight: row.getBoundingClientRect().height,
                labelHeight: label.getBoundingClientRect().height,
                hintHidden: hint.hidden,
                hintPointerEvents: getComputedStyle(hint).pointerEvents,
                gapToControl: controlRect.left - hintRect.right,
                overflowX: row.scrollWidth > row.clientWidth + 1,
              };
            })()`);

            assert.equal(after.hintHidden, false, `${fullId} (${resp.status}) hint must be visible`);
            assert.equal(after.overflowX, false, `${fullId} (${resp.status}) must not overflow horizontally on hover`);
            assert.equal(after.hintPointerEvents, 'none', `${fullId} (${resp.status}) overlay hint must ignore pointer events`);
            assert.ok(
              Math.abs(after.rowHeight - before.rowHeight) <= 0.5,
              `${fullId} (${resp.status}) row height must not shift on hover (before=${before.rowHeight}, after=${after.rowHeight})`
            );
            assert.ok(
              Math.abs(after.labelHeight - before.labelHeight) <= 0.5,
              `${fullId} (${resp.status}) label must not re-wrap on hover (before=${before.labelHeight}, after=${after.labelHeight})`
            );
            assert.ok(
              after.gapToControl >= 4,
              `${fullId} (${resp.status}) hint pill must keep clear spacing before control (gap=${after.gapToControl})`
            );

            await leaveRow(evalPage, fullId);
          }
        }
      }, { tabUrl: site.tabUrl });
    }
  });

  it('popup Pick button: sends START_ELEMENT_PICKER with hideable options, closes popup on ok, toasts on failure', async () => {
    await withInspectorPopupPage(async ({ evalPage }) => {
      await evalPage(`initPopup()`);

      await evalPage(`document.getElementById('pick-element-btn').click()`);
      await evalPage(`new Promise(r => setTimeout(r, 80))`);

      const start = await evalPage(`(() => {
        const m = window.__sentMessages.find(x => x.msg.type === 'START_ELEMENT_PICKER');
        return m ? { tabId: m.tabId, msg: m.msg } : null;
      })()`);
      assert.ok(start, 'START_ELEMENT_PICKER must be sent');
      assert.equal(start.tabId, 7);
      assert.equal(start.msg.siteKey, 'youtube');
      assert.equal(start.msg.type, 'START_ELEMENT_PICKER');

      const ids = start.msg.options.map((o) => o.fullId);
      assert.ok(ids.includes('yt_sidebar_hideMusicButton'));
      assert.ok(ids.includes('yt_global_hideAllShorts'));
      assert.ok(!ids.includes('yt_home_videosPerRowAuto'), 'videosPerRowAuto is not pickable');
      assert.ok(!ids.includes('yt_shorts_redirectToWatch'), 'redirectToWatch is not pickable');
      assert.ok(!ids.includes('yt_home_videosPerRow'), 'range options are not pickable');
      assert.equal(ids.length, start.msg.options.length);
      // order is strictly ascending and unique; selectorsByKey carries parsed selectors
      const orders = start.msg.options.map((o) => o.order);
      assert.deepEqual(orders, [...orders].sort((a, b) => a - b));
      assert.equal(new Set(orders).size, orders.length);
      assert.ok(Array.isArray(start.msg.selectorsByKey['yt_sidebar_hideMusicButton']) &&
        start.msg.selectorsByKey['yt_sidebar_hideMusicButton'].length >= 1);
      // every option row keeps label + category for the popover
      assert.ok(start.msg.options.every((o) => typeof o.label === 'string' && o.label.length > 0 && typeof o.category === 'string'));

      // success closes the popup
      assert.equal(await evalPage(`window.__closed`), 1);
    });

    // Failure path: responder rejects -> error toast, popup stays open
    await withInspectorPopupPage(async ({ evalPage }) => {
      await evalPage(`window.__responder = () => ({ ok: false });`);
      await evalPage(`initPopup()`);
      await evalPage(`document.getElementById('pick-element-btn').click()`);
      await evalPage(`new Promise(r => setTimeout(r, 80))`);

      const toast = await evalPage(`(() => {
        const t = document.getElementById('status-toast');
        return { hidden: t.hidden, text: t.textContent, isError: t.classList.contains('is-error') };
      })()`);
      assert.equal(toast.hidden, false);
      assert.equal(toast.isError, true);
      assert.match(toast.text, /reload the tab/i);
      assert.equal(await evalPage(`window.__closed`), 0);
    });

    // Non-inspector site: Pick stays hidden and never fires
    await withInspectorPopupPage(async ({ evalPage }) => {
      await evalPage(`(() => {
        siteConfig.push({ regex: /example\\.test$/, siteKey: 'example', prefix: 'ex', categories: [] });
        return initPopup();
      })()`);
      const hidden = await evalPage(`document.getElementById('pick-element-btn').hidden`);
      assert.equal(hidden, true, 'non-inspector site fixture keeps Pick hidden');
    }, { tabUrl: 'https://www.example.test/' });
  });

  // -------------------------------------------------------------------------
  // core/inspector.js — hover highlight lifecycle + pick-on-page mode
  // -------------------------------------------------------------------------

  // Fixture page with the inspector script loaded against mocked chrome.*
  // APIs. Exposes __send(msg) for message dispatch, __connect(port) for port
  // simulation, and spies on storage writes + ZenEngine.applySettingsObject.
  async function withInspectorPage(bodyHtml, fn) {
    return withFixturePage(bodyHtml, async (ctx) => {
      const { evalPage } = ctx;
      await evalPage(`(() => {
        window.__storageData = {};
        window.__messageHandlers = [];
        window.__connectHandlers = [];
        window.__storageChangedHandlers = [];
        window.__applied = [];
        window.ZenEngine = {
          applySettingsObject(settings, opts) { window.__applied.push({ settings, opts }); },
        };
        window.chrome = {
          runtime: {
            onMessage: { addListener(fn) { window.__messageHandlers.push(fn); } },
            onConnect: { addListener(fn) { window.__connectHandlers.push(fn); } },
          },
          storage: {
            local: {
              async get(key) {
                const v = window.__storageData[key];
                return { [key]: v === undefined ? undefined : structuredClone(v) };
              },
              async set(obj) { Object.assign(window.__storageData, structuredClone(obj)); },
              async remove(key) { delete window.__storageData[key]; },
            },
            onChanged: { addListener(fn) { window.__storageChangedHandlers.push(fn); } },
          },
        };
        window.__send = (msg) => {
          let result;
          let wentAsync = false;
          for (const fn of window.__messageHandlers) {
            const ret = fn(msg, {}, (resp) => { result = resp; });
            if (ret === true) wentAsync = true;
          }
          if (!wentAsync) return Promise.resolve(result);
          return new Promise((resolve) => {
            const iv = setInterval(() => {
              if (result !== undefined) { clearInterval(iv); resolve(result); }
            }, 5);
            setTimeout(() => { clearInterval(iv); resolve(result); }, 1500);
          });
        };
        window.__connect = (port) => { window.__connectHandlers.forEach((fn) => fn(port)); };
        window.__mkPort = (name) => {
          const listeners = [];
          return {
            port: { name, onDisconnect: { addListener(fn) { listeners.push(fn); } }, postMessage() {} },
            disconnect: () => listeners.forEach((fn) => fn()),
          };
        };
      })()`);
      await evalPage(INSPECTOR_JS);
      return fn(ctx);
    });
  }

  const HOST_QUERY = `(() => {
    const h = document.getElementById('zenmode-inspector-root');
    if (!h) return { exists: false };
    const sr = h.shadowRoot;
    return {
      exists: true,
      ui: h.getAttribute('data-zm-ui'),
      inBody: h.parentElement === document.body,
      boxes: sr ? sr.querySelectorAll('.zm-highlight-box').length : -1,
      pills: sr ? Array.from(sr.querySelectorAll('.zm-highlight-pill')).map(p => p.textContent) : [],
      hud: sr ? (sr.querySelector('.zm-hud')?.textContent || '') : '',
      pausedNoticeHidden: sr ? sr.querySelector('.zm-hud-paused')?.hidden : null,
      popoverRows: sr ? Array.from(sr.querySelectorAll('.zm-popover-row')).map(r => ({
        label: r.querySelector('.zm-row-label')?.textContent,
        badge: r.querySelector('.zm-badge')?.textContent,
        checked: r.querySelector('input[type="checkbox"]')?.checked,
      })) : [],
      boxRects: sr ? Array.from(sr.querySelectorAll('.zm-highlight-box')).map(b => ({
        left: parseFloat(b.style.left), top: parseFloat(b.style.top),
        width: parseFloat(b.style.width), height: parseFloat(b.style.height),
      })) : [],
    };
  })()`;

  it('inspector: hover highlight mounts/removes Shadow host and reports visible/action/hidden/not-found/offscreen', async () => {
    await withInspectorPage(`<ytd-app>
      <div id="t-a" style="width:80px;height:40px">A</div>
      <div id="t-b" style="width:60px;height:30px">B</div>
      <div id="t-hidden" style="display:none;width:50px;height:50px">H</div>
      <div id="t-off" style="position:absolute;top:8000px;left:0;width:50px;height:50px">O</div>
      <div id="parent" style="width:200px;height:200px"><div id="child" style="width:100px;height:100px">C</div></div>
    </ytd-app>`, async ({ evalPage }) => {
      // Idle: no host mounted at all
      let st = await evalPage(HOST_QUERY);
      assert.equal(st.exists, false, 'inspector must not touch the DOM while idle');

      // Multi-match visible highlight
      let res = await evalPage(`__send({ type: 'HIGHLIGHT_OPTION', fullId: 'yt_home_hideShorts', label: 'Hide Shorts', category: 'Home', selectors: ['#t-a', '#t-b'], isAction: false })`);
      assert.equal(res.ok, true);
      assert.equal(res.status, 'visible');
      assert.equal(res.count, 2);
      st = await evalPage(HOST_QUERY);
      assert.equal(st.exists, true);
      assert.equal(st.ui, 'true');
      assert.equal(st.inBody, true);
      assert.equal(st.boxes, 2);
      assert.ok(st.pills.some((p) => p.includes('Home › Hide Shorts')), `pill text: ${st.pills.join('|')}`);

      // Ancestor dedupe: parent+child both match -> only the tight child box
      res = await evalPage(`__send({ type: 'HIGHLIGHT_OPTION', fullId: 'f', label: 'L', category: 'C', selectors: ['#parent', '#child'], isAction: false })`);
      assert.equal(res.count, 1);
      st = await evalPage(HOST_QUERY);
      assert.equal(st.boxes, 1);

      // Invalid selectors are skipped safely, valid ones still highlight
      res = await evalPage(`__send({ type: 'HIGHLIGHT_OPTION', fullId: 'f', label: 'L', category: 'C', selectors: ['#t-a', '>>>bogus[['], isAction: false })`);
      assert.equal(res.status, 'visible');
      assert.equal(res.count, 1);

      // Action (no selectors / isAction) clears everything and unmounts
      res = await evalPage(`__send({ type: 'HIGHLIGHT_OPTION', fullId: 'yt_shorts_redirectToWatch', label: 'Redirect', category: 'Shorts', selectors: [], isAction: true })`);
      assert.equal(res.status, 'action');
      assert.equal(res.count, 0);
      st = await evalPage(HOST_QUERY);
      assert.equal(st.exists, false, 'host fully removed when idle after action');

      // Hidden target: attribute set on <html> while NOT paused -> clears stale boxes & returns 'hidden'
      await evalPage(`__send({ type: 'HIGHLIGHT_OPTION', fullId: 'yt_home_hideShorts', label: 'Hide Shorts', category: 'Home', selectors: ['#t-a'], isAction: false })`);
      st = await evalPage(HOST_QUERY);
      assert.equal(st.boxes, 1, 'sanity: highlight box mounted before hiding');
      await evalPage(`document.documentElement.setAttribute('data-zm-yt_home_hideShorts', 'true')`);
      res = await evalPage(`__send({ type: 'HIGHLIGHT_OPTION', fullId: 'yt_home_hideShorts', label: 'Hide Shorts', category: 'Home', selectors: ['#does-not-exist'], isAction: false })`);
      assert.equal(res.status, 'hidden');
      assert.equal(res.total, 0);
      st = await evalPage(HOST_QUERY);
      assert.equal(st.exists, false, 'stale highlight boxes must be cleared when status becomes hidden');

      // While paused, 0 visible elements must report 'not-found' (paused disables hiding) and clear stale boxes
      await evalPage(`__send({ type: 'HIGHLIGHT_OPTION', fullId: 'yt_home_hideShorts', label: 'Hide Shorts', category: 'Home', selectors: ['#t-a'], isAction: false })`);
      await evalPage(`document.documentElement.setAttribute('data-zm-paused', 'true')`);
      res = await evalPage(`__send({ type: 'HIGHLIGHT_OPTION', fullId: 'yt_home_hideShorts', label: 'Hide Shorts', category: 'Home', selectors: ['#does-not-exist'], isAction: false })`);
      assert.equal(res.status, 'not-found', 'paused must not falsely report hidden');
      assert.equal(res.total, 0);
      st = await evalPage(HOST_QUERY);
      assert.equal(st.exists, false, 'stale highlight boxes must be cleared when status becomes not-found');
      await evalPage(`document.documentElement.removeAttribute('data-zm-paused')`);
      await evalPage(`document.documentElement.removeAttribute('data-zm-yt_home_hideShorts')`);

      res = await evalPage(`__send({ type: 'HIGHLIGHT_OPTION', fullId: 'yt_home_hideShorts', label: 'Hide Shorts', category: 'Home', selectors: ['#does-not-exist'], isAction: false })`);
      assert.equal(res.status, 'not-found');
      assert.equal(res.total, 0);

      // display:none element never counts as visible -> not-found
      res = await evalPage(`__send({ type: 'HIGHLIGHT_OPTION', fullId: 'f', label: 'L', category: 'C', selectors: ['#t-hidden'], isAction: false })`);
      assert.equal(res.status, 'not-found');

      // Off-screen element -> 'offscreen', highlight cleared, total reports matched visible count
      res = await evalPage(`__send({ type: 'HIGHLIGHT_OPTION', fullId: 'f', label: 'L', category: 'C', selectors: ['#t-off'], isAction: false })`);
      assert.equal(res.status, 'offscreen');
      assert.equal(res.total, 1);
      st = await evalPage(HOST_QUERY);
      assert.equal(st.exists, false, 'host removed after offscreen clears highlight');

      // CLEAR_HIGHLIGHT message removes boxes and unmounts
      await evalPage(`__send({ type: 'HIGHLIGHT_OPTION', fullId: 'f', label: 'L', category: 'C', selectors: ['#t-a'], isAction: false })`);
      res = await evalPage(`__send({ type: 'CLEAR_HIGHLIGHT' })`);
      assert.equal(res.ok, true);
      st = await evalPage(HOST_QUERY);
      assert.equal(st.exists, false);

      // DebugSnapshot privacy: inspector never adds attributes to <html>/<body>
      const domClean = await evalPage(`(() => ({
        htmlAttrs: Array.from(document.documentElement.attributes).map(a => a.name).filter(n => n.startsWith('data-zm-')),
        bodyAttrs: Array.from(document.body.attributes).map(a => a.name),
      }))()`);
      assert.deepEqual(domClean.htmlAttrs, []);
      assert.deepEqual(domClean.bodyAttrs, []);
    });
  });

  it('inspector: preview port disconnect clears the active highlight', async () => {
    await withInspectorPage(`<div id="t" style="width:50px;height:50px"></div>`, async ({ evalPage }) => {
      await evalPage(`(() => { window.__pa = window.__mkPort('zenmode-preview'); window.__connect(window.__pa.port); })()`);
      await evalPage(`__send({ type: 'HIGHLIGHT_OPTION', fullId: 'f', label: 'L', category: 'C', selectors: ['#t'], isAction: false })`);
      let st = await evalPage(HOST_QUERY);
      assert.equal(st.exists, true);

      await evalPage(`window.__pa.disconnect()`);
      st = await evalPage(HOST_QUERY);
      assert.equal(st.exists, false, 'port disconnect must clear highlight + unmount host');

      // A non-preview port must not be wired to highlight clearing
      await evalPage(`(() => { window.__pb = window.__mkPort('some-other-port'); window.__connect(window.__pb.port); })()`);
      await evalPage(`__send({ type: 'HIGHLIGHT_OPTION', fullId: 'f', label: 'L', category: 'C', selectors: ['#t'], isAction: false })`);
      await evalPage(`window.__pb.disconnect()`);
      st = await evalPage(HOST_QUERY);
      assert.equal(st.exists, true, 'unrelated port disconnect must leave highlight intact');

      await evalPage(`__send({ type: 'CLEAR_HIGHLIGHT' })`);
    });
  });

  it('inspector: pick mode ranks matches (area, Global-last, specific-before-broad, order) and shows popover rows', async () => {
    await withInspectorPage(`<ytd-app>
      <div id="sec-explore" style="width:240px;height:600px">
        <div id="entry-music" style="width:240px;height:40px"><a href="/music">Music</a></div>
      </div>
      <div id="feed" style="width:800px;height:1000px"><ytd-rich-item-renderer id="item-1" style="width:300px;height:200px"><a id="nav-link" href="https://example.com/nav">Video</a></ytd-rich-item-renderer></div>
    </ytd-app>`, async ({ evalPage }) => {
      const start = await evalPage(`__send({
        type: 'START_ELEMENT_PICKER', siteKey: 'youtube',
        options: [
          { fullId: 'yt_sidebar_hideExplorePanel', label: 'Hide Explore Panel', category: 'Sidebar', id: 'hideExplorePanel', indent: false, order: 0 },
          { fullId: 'yt_sidebar_hideMusicButton', label: 'Hide Music Button', category: 'Sidebar', id: 'hideMusicButton', indent: true, order: 1 },
          { fullId: 'yt_global_hideAllVideos', label: 'Hide All Videos', category: 'Global', id: 'hideAllVideos', indent: false, order: 2 },
        ],
        selectorsByKey: {
          yt_sidebar_hideExplorePanel: ['#sec-explore'],
          yt_sidebar_hideMusicButton: ['#entry-music'],
          yt_global_hideAllVideos: ['#feed'],
        },
      })`);
      assert.equal(start.ok, true);

      let st = await evalPage(HOST_QUERY);
      assert.equal(st.exists, true);
      assert.match(st.hud, /ZenMode Pick Mode/);

      // Hover inside the music entry: tightest match first, Global/ broad demoted
      await evalPage(`(() => {
        const el = document.getElementById('entry-music');
        const r = el.getBoundingClientRect();
        el.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: r.left + 10, clientY: r.top + 10 }));
      })()`);
      await evalPage(`new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))`);
      st = await evalPage(HOST_QUERY);
      assert.equal(st.boxes, 1, 'single tightest highlight box while picking');
      assert.ok(st.pills.some((p) => p.includes('Hide Music Button')), `pick pill shows tightest option: ${st.pills.join('|')}`);
      assert.ok(st.pills.some((p) => /\(\+\d+ more\)/.test(p)), 'pill notes additional matches');

      // Clicking the page must NOT trigger underlying pointerdown/mousedown/auxclick/click listeners, and opens the popover
      await evalPage(`(() => {
        window.__pageEvents = [];
        const link = document.getElementById('nav-link');
        for (const ev of ['pointerdown', 'mousedown', 'auxclick', 'click']) {
          link.addEventListener(ev, () => { window.__pageEvents.push(ev); });
        }
        const r = link.getBoundingClientRect();
        const opts = { bubbles: true, cancelable: true, clientX: r.left + 5, clientY: r.top + 5 };
        link.dispatchEvent(new PointerEvent('pointerdown', opts));
        link.dispatchEvent(new MouseEvent('mousedown', opts));
        link.dispatchEvent(new MouseEvent('auxclick', opts));
        link.dispatchEvent(new MouseEvent('click', opts));
      })()`);
      assert.deepEqual(await evalPage(`window.__pageEvents`), [], 'pick mode must intercept pointerdown/mousedown/auxclick/click on page');

      st = await evalPage(HOST_QUERY);
      assert.equal(st.popoverRows.length, 1, 'feed point matches only Hide All Videos');
      assert.equal(st.popoverRows[0].label, 'Hide All Videos');
      assert.equal(st.popoverRows[0].badge, 'Global');

      // Clicking the music entry (after closing the previous popover) opens
      // a popover in specificity order: the indented child button beats the
      // broad panel here (smallest area first, then child-before-broad).
      await evalPage(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
      await evalPage(`(() => {
        const el = document.getElementById('entry-music');
        const r = el.getBoundingClientRect();
        el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: r.left + 10, clientY: r.top + 10 }));
      })()`);
      st = await evalPage(HOST_QUERY);
      assert.deepEqual(st.popoverRows.map((r) => r.label),
        ['Hide Music Button', 'Hide Explore Panel'],
        'popover rows follow specificity ranking');

      // Row hover previews that option\u2019s scope (box moves to the section)
      await evalPage(`(() => {
        const rows = document.getElementById('zenmode-inspector-root').shadowRoot.querySelectorAll('.zm-popover-row');
        const row = Array.from(rows).find(r => r.querySelector('.zm-row-label').textContent === 'Hide Explore Panel');
        row.dispatchEvent(new MouseEvent('mouseenter', { bubbles: false }));
      })()`);
      const secRect = await evalPage(`(() => { const r = document.getElementById('sec-explore').getBoundingClientRect(); return { left: r.left, top: r.top, width: r.width, height: r.height }; })()`);
      st = await evalPage(HOST_QUERY);
      assert.equal(st.boxes, 1);
      const box = st.boxRects[0];
      assert.ok(Math.abs(box.left - secRect.left) <= 2 && Math.abs(box.top - secRect.top) <= 2
        && Math.abs(box.width - secRect.width) <= 2 && Math.abs(box.height - secRect.height) <= 2,
        `highlight box follows hovered row scope: ${JSON.stringify(box)} vs ${JSON.stringify(secRect)}`);

      // Toggle switch writes storage + applies settings live
      await evalPage(`(() => {
        const rows = document.getElementById('zenmode-inspector-root').shadowRoot.querySelectorAll('.zm-popover-row');
        const row = Array.from(rows).find(r => r.querySelector('.zm-row-label').textContent === 'Hide Music Button');
        const input = row.querySelector('input[type="checkbox"]');
        input.checked = true;
        input.dispatchEvent(new Event('change'));
      })()`);
      await evalPage(`new Promise(r => setTimeout(r, 80))`);
      const toggleState = await evalPage(`(() => ({
        stored: window.__storageData['zm_settings_youtube'],
        applied: window.__applied.slice(-1)[0],
      }))()`);
      assert.equal(toggleState.stored.yt_sidebar_hideMusicButton, true);
      assert.ok(toggleState.applied, 'applySettingsObject invoked');
      assert.equal(toggleState.applied.settings.yt_sidebar_hideMusicButton, true);
      assert.equal(toggleState.applied.opts.clearMissing, false);

      // Escape closes the popover first, host stays for the HUD
      await evalPage(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
      st = await evalPage(HOST_QUERY);
      assert.equal(st.popoverRows.length, 0, 'first Escape closes popover');
      assert.equal(st.exists, true, 'HUD remains after popover closes');

      // Second Escape exits pick mode entirely
      await evalPage(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
      st = await evalPage(HOST_QUERY);
      assert.equal(st.exists, false, 'second Escape unmounts everything');

      // Mouse moves after exit no longer re-mount the host
      await evalPage(`document.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 10, clientY: 10 }))`);
      st = await evalPage(HOST_QUERY);
      assert.equal(st.exists, false);
    });
  });

  it('inspector: pick ranking demotes Global and broad-panel options when matched areas tie', async () => {
    await withInspectorPage(`<div id="shared" style="width:100px;height:50px"></div>`, async ({ evalPage }) => {
      await evalPage(`__send({
        type: 'START_ELEMENT_PICKER', siteKey: 'youtube',
        options: [
          { fullId: 'yt_global_hideAllStuff', label: 'Hide All Stuff', category: 'Global', id: 'hideAllStuff', indent: false, order: 0 },
          { fullId: 'yt_sidebar_hideExplorePanel', label: 'Hide Explore Panel', category: 'Sidebar', id: 'hideExplorePanel', indent: false, order: 1 },
          { fullId: 'yt_sidebar_hideMusicButton', label: 'Hide Music Button', category: 'Sidebar', id: 'hideMusicButton', indent: true, order: 2 },
        ],
        selectorsByKey: {
          yt_global_hideAllStuff: ['#shared'],
          yt_sidebar_hideExplorePanel: ['#shared'],
          yt_sidebar_hideMusicButton: ['#shared'],
        },
      })`);

      // All three options match the same-sized element: area ties, so the
      // tiebreakers decide — indented child first, broad panel second,
      // Global last (regardless of popup order).
      await evalPage(`(() => {
        const el = document.getElementById('shared');
        const r = el.getBoundingClientRect();
        el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: r.left + 5, clientY: r.top + 5 }));
      })()`);
      const st = await evalPage(HOST_QUERY);
      assert.deepEqual(st.popoverRows.map((r) => r.label),
        ['Hide Music Button', 'Hide Explore Panel', 'Hide All Stuff']);
      assert.deepEqual(st.popoverRows.map((r) => r.badge),
        ['Sidebar', 'Sidebar', 'Global']);

      await evalPage(`__send({ type: 'STOP_ELEMENT_PICKER' })`);
    });
  });

  it('inspector: pick mode Done button and STOP_ELEMENT_PICKER tear down cleanly; Unpause clears pause', async () => {
    await withInspectorPage(`<div id="t" style="width:50px;height:50px"></div>`, async ({ evalPage }) => {
      await evalPage(`window.__storageData['zm_settings_youtube'] = { __paused: true };`);
      await evalPage(`document.documentElement.setAttribute('data-zm-paused', 'true')`);

      let res = await evalPage(`__send({
        type: 'START_ELEMENT_PICKER', siteKey: 'youtube',
        options: [{ fullId: 'yt_home_hideTabs', label: 'Hide Tabs', category: 'Home', id: 'hideTabs', indent: false, order: 0 }],
        selectorsByKey: { yt_home_hideTabs: ['#t'] },
      })`);
      assert.equal(res.ok, true);

      let st = await evalPage(HOST_QUERY);
      assert.match(st.hud, /ZenMode Pick Mode/);
      assert.match(st.hud, /paused/i, 'HUD surfaces the paused notice');

      // Unpause clears storage flag, applies unpause, hides the notice
      await evalPage(`(() => {
        const btn = Array.from(document.getElementById('zenmode-inspector-root').shadowRoot.querySelectorAll('button'))
          .find(b => /unpause/i.test(b.textContent));
        btn.click();
      })()`);
      await evalPage(`new Promise(r => setTimeout(r, 80))`);
      const unpauseState = await evalPage(`(() => ({
        stored: window.__storageData['zm_settings_youtube'],
        applied: window.__applied.slice(-1)[0],
        pausedNoticeHidden: document.getElementById('zenmode-inspector-root')?.shadowRoot.querySelector('.zm-hud-paused')?.hidden,
      }))()`);
      assert.equal('__paused' in (unpauseState.stored || {}), false, 'Unpause removes __paused from storage');
      assert.ok(unpauseState.applied, 'Unpause applies settings');
      assert.equal(unpauseState.applied.settings.__paused, false);
      assert.equal(unpauseState.applied.opts.clearMissing, true);
      assert.equal(unpauseState.pausedNoticeHidden, true, 'paused notice hides after unpause');

      // Regression: toggling an option AFTER Unpause must NOT re-write stale __paused:true back to storage
      await evalPage(`(() => {
        const el = document.getElementById('t');
        const r = el.getBoundingClientRect();
        el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: r.left + 5, clientY: r.top + 5 }));
        const input = document.getElementById('zenmode-inspector-root').shadowRoot.querySelector('.zm-popover-row input[type="checkbox"]');
        input.checked = true;
        input.dispatchEvent(new Event('change'));
      })()`);
      await evalPage(`new Promise(r => setTimeout(r, 80))`);
      const afterToggle = await evalPage(`window.__storageData['zm_settings_youtube']`);
      assert.equal(afterToggle.yt_home_hideTabs, true);
      assert.equal('__paused' in afterToggle, false, 'toggling after Unpause must never re-pause ZenMode');

      // External storage edit via onChanged must be preserved on subsequent Pick Mode toggle
      await evalPage(`(() => {
        window.__storageData['zm_settings_youtube'] = { ...window.__storageData['zm_settings_youtube'], yt_home_hideAds: true };
        window.__storageChangedHandlers.forEach((fn) => fn({ zm_settings_youtube: { newValue: window.__storageData['zm_settings_youtube'] } }, 'local'));
        const input = document.getElementById('zenmode-inspector-root').shadowRoot.querySelector('.zm-popover-row input[type="checkbox"]');
        input.checked = false;
        input.dispatchEvent(new Event('change'));
      })()`);
      await evalPage(`new Promise(r => setTimeout(r, 80))`);
      const afterExternal = await evalPage(`window.__storageData['zm_settings_youtube']`);
      assert.equal(afterExternal.yt_home_hideAds, true, 'external storage edit must not be clobbered by stale picker.settings');
      assert.equal(afterExternal.yt_home_hideTabs, false);

      // Done button exits pick mode
      await evalPage(`(() => {
        const btn = Array.from(document.getElementById('zenmode-inspector-root').shadowRoot.querySelectorAll('button'))
          .find(b => /done/i.test(b.textContent));
        btn.click();
      })()`);
      st = await evalPage(HOST_QUERY);
      assert.equal(st.exists, false, 'Done unmounts the inspector host');

      // STOP_ELEMENT_PICKER is idempotent and safe when idle
      res = await evalPage(`__send({ type: 'STOP_ELEMENT_PICKER' })`);
      assert.equal(res.ok, true);
      st = await evalPage(HOST_QUERY);
      assert.equal(st.exists, false);

      // Restarting after teardown works again
      res = await evalPage(`__send({
        type: 'START_ELEMENT_PICKER', siteKey: 'youtube',
        options: [{ fullId: 'yt_home_hideTabs', label: 'Hide Tabs', category: 'Home', id: 'hideTabs', indent: false, order: 0 }],
        selectorsByKey: { yt_home_hideTabs: ['#t'] },
      })`);
      assert.equal(res.ok, true);
      st = await evalPage(HOST_QUERY);
      assert.equal(st.exists, true);
      await evalPage(`__send({ type: 'STOP_ELEMENT_PICKER' })`);
    });
  });

  it('inspector integration: real ZenEngine + styles.css live toggle hides/restores DOM and DebugSnapshot stays isolated while mounted', async () => {
    await withFixturePage(
      `<ytd-app>
        <ytd-browse page-subtype="home">
          <ytd-feed-filter-chip-bar-renderer id="home-chips" style="display:block;width:600px;height:40px">Chips</ytd-feed-filter-chip-bar-renderer>
        </ytd-browse>
      </ytd-app>`,
      async ({ evalPage }) => {
        await evalPage(`(() => {
          window.__storageData = { zm_settings_youtube: { __paused: true, yt_home_hideAds: true } };
          window.__messageHandlers = [];
          window.__connectHandlers = [];
          window.__storageChangedHandlers = [];
          window.chrome = {
            runtime: {
              getManifest: () => ({ version: '2.1' }),
              onMessage: { addListener(fn) { window.__messageHandlers.push(fn); } },
              onConnect: { addListener(fn) { window.__connectHandlers.push(fn); } },
            },
            storage: {
              local: {
                async get(key) {
                  const v = window.__storageData[key];
                  return { [key]: v === undefined ? undefined : structuredClone(v) };
                },
                async set(obj) {
                  const cloned = structuredClone(obj);
                  Object.assign(window.__storageData, cloned);
                  const changes = {};
                  for (const [k, v] of Object.entries(cloned)) changes[k] = { newValue: structuredClone(v) };
                  window.__storageChangedHandlers.forEach((fn) => fn(changes, 'local'));
                },
              },
              onChanged: {
                addListener(fn) { window.__storageChangedHandlers.push(fn); },
                removeListener(fn) {
                  const i = window.__storageChangedHandlers.indexOf(fn);
                  if (i >= 0) window.__storageChangedHandlers.splice(i, 1);
                },
              },
            },
          };
          window.__send = (msg) => {
            let result;
            let wentAsync = false;
            for (const fn of window.__messageHandlers) {
              const ret = fn(msg, {}, (resp) => { result = resp; });
              if (ret === true) wentAsync = true;
            }
            if (!wentAsync) return Promise.resolve(result);
            return new Promise((resolve) => {
              const iv = setInterval(() => { if (result !== undefined) { clearInterval(iv); resolve(result); } }, 5);
              setTimeout(() => { clearInterval(iv); resolve(result); }, 1500);
            });
          };
        })()`);
        await evalPage(CORE_CONTENT_JS);
        await evalPage(INSPECTOR_JS);
        await evalPage(YT_MAIN_JS);
        await evalPage(`new Promise(r => setTimeout(r, 60))`);

        // Start Pick Mode while paused (with real ZenEngine)
        await evalPage(`__send({
          type: 'START_ELEMENT_PICKER', siteKey: 'youtube',
          options: [{ fullId: 'yt_home_hideTabs', label: 'Hide Tabs', category: 'Home', id: 'hideTabs', indent: false, order: 0 }],
          selectorsByKey: { yt_home_hideTabs: ['ytd-browse[page-subtype="home"] ytd-feed-filter-chip-bar-renderer'] },
        })`);

        // Collect real DebugSnapshot WHILE #zenmode-inspector-root is mounted
        const snapWhileMounted = await evalPage(`window.ZenEngine.collectDebugSnapshot()`);
        assert.equal(snapWhileMounted.schema, 'zenmode-debug/v1');
        assert.equal(snapWhileMounted.paused, true);
        assert.ok(!JSON.stringify(snapWhileMounted).includes('zenmode-inspector-root'), 'DebugSnapshot must not include inspector host');
        assert.ok(!snapWhileMounted.htmlAttributes.some((a) => a.includes('data-zm-ui')), 'DebugSnapshot htmlAttributes must stay clean');

        // Unpause via HUD -> real ZenEngine prunes paused attr & restores active yt_home_hideAds
        await evalPage(`(() => {
          const btn = Array.from(document.getElementById('zenmode-inspector-root').shadowRoot.querySelectorAll('button'))
            .find(b => /unpause/i.test(b.textContent));
          btn.click();
        })()`);
        await evalPage(`new Promise(r => setTimeout(r, 80))`);
        assert.equal(await evalPage(`document.documentElement.hasAttribute('data-zm-paused')`), false);
        assert.equal(await evalPage(`document.documentElement.getAttribute('data-zm-yt_home_hideAds')`), 'true');

        // Click chips -> toggle Hide Tabs ON -> element actually becomes display:none live via YT_CSS
        assert.equal(await evalPage(`vis('#home-chips')`), true);
        await evalPage(`(() => {
          const el = document.getElementById('home-chips');
          const r = el.getBoundingClientRect();
          el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: r.left + 10, clientY: r.top + 10 }));
          const input = document.getElementById('zenmode-inspector-root').shadowRoot.querySelector('.zm-popover-row input[type="checkbox"]');
          input.checked = true;
          input.dispatchEvent(new Event('change'));
        })()`);
        await evalPage(`new Promise(r => setTimeout(r, 80))`);
        assert.equal(await evalPage(`vis('#home-chips')`), false, 'toggling ON in Pick Mode popover must hide live DOM element');
        assert.equal(await evalPage(`document.documentElement.hasAttribute('data-zm-paused')`), false, 'must stay unpaused after toggle');
        const boxesAfterHide = await evalPage(`document.getElementById('zenmode-inspector-root')?.shadowRoot?.querySelectorAll('.zm-highlight-box').length`);
        assert.equal(boxesAfterHide, 0, 'toggling ON in Pick Mode popover must clear stale highlight box for vanished element');

        // Toggle Hide Tabs OFF -> element becomes visible again live
        await evalPage(`(() => {
          const input = document.getElementById('zenmode-inspector-root').shadowRoot.querySelector('.zm-popover-row input[type="checkbox"]');
          input.checked = false;
          input.dispatchEvent(new Event('change'));
        })()`);
        await evalPage(`new Promise(r => setTimeout(r, 80))`);
        assert.equal(await evalPage(`vis('#home-chips')`), true, 'toggling OFF in Pick Mode popover must restore live DOM element');

        await evalPage(`__send({ type: 'STOP_ELEMENT_PICKER' })`);
      },
      { css: YT_CSS }
    );
  });
});
