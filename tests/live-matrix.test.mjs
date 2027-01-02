import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  getProfileDir,
  listProfiles,
  normalizeBrowser,
  prepareRunProfile,
} from '../scripts/lib/profiles.mjs';
import {
  YOUTUBE_ROUTES,
  YOUTUBE_PRESETS,
  buildRunPlan,
} from '../scripts/lib/youtube-matrix.mjs';
import {
  evaluateYouTubeCase,
  expectedAutoVideosPerRow,
  diffSessionSnapshots,
  createKeyedMatcher,
} from '../scripts/lib/youtube-assertions.mjs';
import { writeMatrixReport } from '../scripts/lib/report-html.mjs';
import vm from 'node:vm';
import { MessageChannel } from 'node:worker_threads';
import {
  buildLoginBrowserArgs,
  buildTestExtensionDir,
  callBridge,
  connectBridge,
  resolveBrowserExecutable,
  resolveGuiEnv,
  runWithConcurrency,
  waitForYouTubeHydration,
} from '../scripts/lib/browser-driver.mjs';
import { parseCliArgs, buildMultiSiteRunPlan } from '../scripts/live-matrix.mjs';
import {
  TWITCH_ROUTES,
  TWITCH_PRESETS,
  buildTwitchRunPlan,
  evaluateTwitchCase,
  summarizeTwitchLayoutFingerprint,
} from '../scripts/lib/twitch-matrix.mjs';
import {
  BILIBILI_ROUTES,
  BILIBILI_PRESETS,
  buildBilibiliRunPlan,
  evaluateBilibiliCase,
  summarizeBilibiliLayoutFingerprint,
} from '../scripts/lib/bilibili-matrix.mjs';

describe('profiles management', () => {
  let tmpRoot;

  beforeEach(() => {
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'zm-profiles-test-'));
  });

  afterEach(() => {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  });

  it('lists guest plus persisted browser profiles and rejects invalid profile names', () => {
    fs.mkdirSync(path.join(tmpRoot, 'chrome', 'free-user'), { recursive: true });
    fs.mkdirSync(path.join(tmpRoot, 'chrome', 'premium_ab'), { recursive: true });
    fs.mkdirSync(path.join(tmpRoot, 'firefox', 'free-user'), { recursive: true });

    assert.deepEqual(listProfiles({ rootDir: tmpRoot, browser: 'chrome' }), [
      'guest',
      'free-user',
      'premium_ab',
    ]);
    assert.deepEqual(listProfiles({ rootDir: tmpRoot, browser: 'firefox' }), [
      'guest',
      'free-user',
    ]);
    assert.equal(normalizeBrowser('chromium'), 'chrome');
    assert.deepEqual(listProfiles({ rootDir: tmpRoot, browser: 'chromium' }), [
      'guest',
      'free-user',
      'premium_ab',
    ]);
    assert.throws(() => getProfileDir({ rootDir: tmpRoot, browser: 'chrome', profile: '../escape' }));
    assert.throws(() => getProfileDir({ rootDir: tmpRoot, browser: 'safari', profile: 'free-user' }));
  });

  it('prepares an empty temporary runDir for guest profile and cleans it up', async () => {
    const prepared = await prepareRunProfile({
      rootDir: tmpRoot,
      browser: 'chrome',
      profile: 'guest',
    });

    assert.equal(prepared.isGuest, true);
    assert.ok(fs.existsSync(prepared.runDir));
    assert.deepEqual(fs.readdirSync(prepared.runDir), []);

    await prepared.cleanup();
    assert.equal(fs.existsSync(prepared.runDir), false);
  });

  it('copies persisted profile on run while excluding lock files and caches, without mutating source', async () => {
    const srcDir = getProfileDir({ rootDir: tmpRoot, browser: 'chrome', profile: 'free-user' });
    fs.mkdirSync(path.join(srcDir, 'Default', 'Cache'), { recursive: true });
    fs.mkdirSync(path.join(srcDir, 'Default', 'Code Cache'), { recursive: true });
    fs.mkdirSync(path.join(srcDir, 'Crashpad'), { recursive: true });
    fs.writeFileSync(path.join(srcDir, 'Default', 'Cookies'), 'cookie-data');
    fs.writeFileSync(path.join(srcDir, 'Default', 'Preferences'), '{"ok":true}');
    fs.writeFileSync(path.join(srcDir, 'Default', 'Cache', 'blob'), 'heavy-cache');
    fs.writeFileSync(path.join(srcDir, 'Default', 'Code Cache', 'js'), 'heavy-code-cache');
    fs.writeFileSync(path.join(srcDir, 'Crashpad', 'dump'), 'dump');
    fs.writeFileSync(path.join(srcDir, 'SingletonLock'), 'lock');
    fs.writeFileSync(path.join(srcDir, 'parent.lock'), 'ff-lock');

    const prepared = await prepareRunProfile({
      rootDir: tmpRoot,
      browser: 'chrome',
      profile: 'free-user',
    });

    assert.equal(prepared.isGuest, false);
    assert.notEqual(prepared.runDir, srcDir);
    assert.equal(fs.readFileSync(path.join(prepared.runDir, 'Default', 'Cookies'), 'utf8'), 'cookie-data');
    assert.equal(fs.readFileSync(path.join(prepared.runDir, 'Default', 'Preferences'), 'utf8'), '{"ok":true}');
    assert.equal(fs.existsSync(path.join(prepared.runDir, 'Default', 'Cache')), false);
    assert.equal(fs.existsSync(path.join(prepared.runDir, 'Default', 'Code Cache')), false);
    assert.equal(fs.existsSync(path.join(prepared.runDir, 'Crashpad')), false);
    assert.equal(fs.existsSync(path.join(prepared.runDir, 'SingletonLock')), false);
    assert.equal(fs.existsSync(path.join(prepared.runDir, 'parent.lock')), false);

    // Mutating the run copy must not affect the source profile
    fs.writeFileSync(path.join(prepared.runDir, 'Default', 'Cookies'), 'mutated');
    assert.equal(fs.readFileSync(path.join(srcDir, 'Default', 'Cookies'), 'utf8'), 'cookie-data');

    await prepared.cleanup();
    assert.equal(fs.existsSync(prepared.runDir), false);
  });

  it('throws a helpful error when a non-guest profile does not exist yet', async () => {
    await assert.rejects(
      () => prepareRunProfile({ rootDir: tmpRoot, browser: 'firefox', profile: 'missing-acc' }),
      /login --browser firefox --profile missing-acc/
    );
  });
});

describe('youtube matrix planning', () => {
  const EXPECTED_YOUTUBE_PRESET_SETTINGS = {
    baseline: {},
    'header-zen': {
      yt_header_hideSidebar: true,
      yt_header_hideYoutubeLogo: true,
      yt_header_hideSearchBar: true,
      yt_header_hideMircophoneSearchIcon: true,
      yt_header_hideCreateIcon: true,
      yt_header_hideNotificationsIcon: true,
      yt_header_hideAccountIcon: true,
    },
    'home-zen': {
      yt_home_hideTabs: true,
      yt_home_hideShorts: true,
      yt_home_hideAds: true,
      yt_home_hideWatchedProgress: true,
      yt_home_hideFeedShelves: true,
      yt_home_videosPerRowAuto: false,
      yt_home_videosPerRow: '5',
    },
    'sidebar-home-panel': {
      yt_sidebar_hideHomePanel: true,
    },
    'sidebar-you-subs': {
      yt_sidebar_hideYourVideosButton: true,
      yt_sidebar_hideYourChannelButton: true,
      yt_sidebar_hideSignInPromo: true,
      yt_sidebar_hideYoutubePanel: true,
    },
    'sidebar-explore-footer': {
      yt_sidebar_hideExplorePanel: true,
      yt_sidebar_hideYoutubePanel: true,
      yt_sidebar_hideFooter: true,
    },
    'search-zen': {
      yt_search_hideShorts: true,
      yt_search_hidePeopleAlsoSearchFor: true,
      yt_search_hideAiSummaries: true,
      yt_search_hideWatchedProgress: true,
    },
    'search-chapters': {
      yt_search_hideChapters: true,
    },
    'watch-zen': {
      yt_video_hideTitle: true,
      yt_video_hideSubscribersCount: true,
      yt_video_hideJoinButton: true,
      yt_video_hideSubscribeButton: true,
      yt_video_hideLikesDislikesButton: true,
      yt_video_hideShareButton: true,
      yt_video_hideAskButton: true,
      yt_video_hideSaveButton: true,
      yt_video_hideDescription: true,
      yt_video_hideStore: true,
      yt_video_hideComments: true,
      yt_video_hideAdPanel: true,
      yt_video_hideSuggestedVideosTabs: true,
      yt_video_hideSuggestedVideos: true,
      yt_video_hideAmbientMode: true,
      yt_video_hideMostReplayed: true,
      yt_video_hideAutoplayToggle: true,
      yt_video_hideChapters: true,
      yt_video_hideCommentInput: true,
      yt_video_hidePaidPromotion: true,
      yt_video_hideWatchedProgress: true,
    },
    'subscriptions-zen': {
      yt_subscriptions_hideShorts: true,
      yt_subscriptions_hideMostRelevant: true,
      yt_subscriptions_hideWatchedProgress: true,
      yt_subscriptions_videosPerRowAuto: false,
      yt_subscriptions_videosPerRow: '5',
    },
    'channel-zen': {
      yt_channel_hideWatchedProgress: true,
      yt_channel_videosPerRowAuto: false,
      yt_channel_videosPerRow: '5',
    },
  };

  const EXPECTED_ROUTE_PRESETS = {
    home: [
      'baseline',
      'header-zen',
      'home-zen',
      'sidebar-home-panel',
      'sidebar-you-subs',
      'sidebar-explore-footer',
    ],
    search: ['baseline', 'search-zen', 'search-chapters'],
    watch: ['baseline', 'watch-zen'],
    subscriptions: ['baseline', 'subscriptions-zen'],
    channel: ['baseline', 'home-zen', 'channel-zen'],
  };

  it('defines the full preset catalogue with exact settings for every toggle group', () => {
    assert.deepEqual(
      Object.keys(YOUTUBE_PRESETS).sort(),
      Object.keys(EXPECTED_YOUTUBE_PRESET_SETTINGS).sort()
    );
    for (const [presetId, expectedSettings] of Object.entries(EXPECTED_YOUTUBE_PRESET_SETTINGS)) {
      const preset = YOUTUBE_PRESETS[presetId];
      assert.ok(preset, `Missing preset "${presetId}"`);
      assert.equal(preset.id, presetId);
      assert.deepEqual(preset.settings, expectedSettings, `Preset "${presetId}" settings mismatch`);
    }
  });

  it('maps each route to its full preset list and only references defined presets', () => {
    const routeById = new Map(YOUTUBE_ROUTES.map((r) => [r.id, r]));
    for (const [routeId, presetIds] of Object.entries(EXPECTED_ROUTE_PRESETS)) {
      const route = routeById.get(routeId);
      assert.ok(route, `Missing route "${routeId}"`);
      assert.deepEqual(route.presets, presetIds, `Route "${routeId}" preset list mismatch`);
    }
    for (const route of YOUTUBE_ROUTES) {
      for (const presetId of route.presets) {
        assert.ok(YOUTUBE_PRESETS[presetId], `Route "${route.id}" references unknown preset "${presetId}"`);
      }
    }
  });

  it('plans every expanded preset for its routes while skipping routes without a match', () => {
    const full = buildRunPlan({
      browsers: ['chrome'],
      profilesByBrowser: { chrome: ['guest'] },
    });
    assert.equal(full.routes.length, YOUTUBE_ROUTES.length);
    for (const route of full.routes) {
      assert.deepEqual(
        route.presets.map((p) => p.id),
        EXPECTED_ROUTE_PRESETS[route.id]
      );
    }

    const filtered = buildRunPlan({
      browsers: ['chrome'],
      profilesByBrowser: { chrome: ['guest'] },
      presetFilter: ['header-zen', 'watch-zen', 'subscriptions-zen'],
    });
    assert.deepEqual(filtered.routes.map((r) => r.id), ['home', 'watch', 'subscriptions']);
    assert.deepEqual(
      filtered.routes.find((r) => r.id === 'home').presets.map((p) => p.id),
      ['baseline', 'header-zen']
    );
    assert.deepEqual(
      filtered.routes.find((r) => r.id === 'watch').presets.map((p) => p.id),
      ['baseline', 'watch-zen']
    );
    assert.deepEqual(
      filtered.routes.find((r) => r.id === 'subscriptions').presets.map((p) => p.id),
      ['baseline', 'subscriptions-zen']
    );
  });

  it('always includes baseline first for each route and filters by browser, profile, route, and preset', () => {
    const plan = buildRunPlan({
      browsers: ['chrome', 'firefox'],
      profilesByBrowser: {
        chrome: ['guest', 'free-user'],
        firefox: ['guest'],
      },
      routeFilter: ['home', 'channel'],
      presetFilter: ['home-zen'],
    });

    assert.equal(plan.sessions.length, 3);
    assert.deepEqual(
      plan.sessions.map((s) => `${s.browser}:${s.profile}`),
      ['chrome:guest', 'chrome:free-user', 'firefox:guest']
    );

    const homePlan = plan.routes.find((r) => r.id === 'home');
    assert.ok(homePlan);
    assert.deepEqual(
      homePlan.presets.map((p) => p.id),
      ['baseline', 'home-zen']
    );

    const channelPlan = plan.routes.find((r) => r.id === 'channel');
    assert.ok(channelPlan);
    assert.deepEqual(
      channelPlan.presets.map((p) => p.id),
      ['baseline', 'home-zen']
    );
  });

  it('rejects unknown route or preset filters', () => {
    assert.throws(
      () =>
        buildRunPlan({
          browsers: ['chrome'],
          profilesByBrowser: { chrome: ['guest'] },
          routeFilter: ['nonexistent'],
        }),
      /Unknown route/
    );
    assert.throws(
      () =>
        buildRunPlan({
          browsers: ['chrome'],
          profilesByBrowser: { chrome: ['guest'] },
          presetFilter: ['nonexistent'],
        }),
      /Unknown preset/
    );
  });

  it('uses only valid YouTube option keys defined in popup.js for all presets', () => {
    const popupJs = fs.readFileSync(path.resolve('popup/popup.js'), 'utf8');
    const ytStart = popupJs.indexOf('siteKey: "youtube"');
    const twStart = popupJs.indexOf('siteKey: "twitch"');
    const ytBlock = popupJs.slice(ytStart, twStart);
    const catRe = /name:\s*"([^"]+)",\s*options:\s*\[([\s\S]*?)\]/g;
    const optRe = /id:\s*"([^"]+)"/g;
    const validKeys = new Set();
    let cm;
    while ((cm = catRe.exec(ytBlock))) {
      const cat = cm[1].toLowerCase();
      let om;
      while ((om = optRe.exec(cm[2]))) {
        validKeys.add(`yt_${cat}_${om[1]}`);
      }
    }

    for (const [presetId, preset] of Object.entries(YOUTUBE_PRESETS)) {
      for (const key of Object.keys(preset.settings)) {
        assert.ok(validKeys.has(key), `Preset "${presetId}" uses unknown YouTube key "${key}"`);
      }
    }
    assert.ok(YOUTUBE_ROUTES.some((r) => r.id === 'home'));
    assert.ok(YOUTUBE_ROUTES.some((r) => r.id === 'watch'));
  });
});

describe('youtube deterministic assertions and snapshot diff', () => {
  function makeSnapshot(overrides = {}) {
    return {
      schema: 'zenmode-debug/v1',
      version: '2.0',
      site: 'youtube',
      pathname: '/',
      htmlAttributes: ['data-zm-site=youtube'],
      activeSettings: {},
      dom: {
        sidebar: {
          drawerOpened: true,
          drawerDisplay: 'block',
          footerDisplay: 'block',
          sections: [
            {
              tag: 'ytd-guide-section-renderer',
              display: 'block',
              items: [
                { tag: 'ytd-guide-entry-renderer', display: 'block', href: '/' },
                { tag: 'ytd-guide-entry-renderer', display: 'block', href: '/shorts' },
              ],
            },
            {
              tag: 'ytd-guide-section-renderer',
              display: 'block',
              items: [
                { tag: 'ytd-guide-entry-renderer', display: 'block', href: '/feed/history' },
              ],
            },
          ],
        },
        home: {
          gridItemsPerRowVar: '3',
          chipBarDisplay: 'flex',
          contentsDisplay: 'flex',
          richItemCount: 12,
          sections: [
            { display: 'block', isShortsAttr: true, hasShortsLink: true, hasAdSlot: false },
            { display: 'block', isShortsAttr: false, hasShortsLink: false, hasAdSlot: true },
          ],
        },
        search: null,
        watch: null,
      },
      ...overrides,
    };
  }

  it('passes home-zen when tabs, shorts, ads hide, grid columns update, and main feed remains visible', () => {
    const baseline = makeSnapshot();
    const active = makeSnapshot({
      htmlAttributes: [
        'data-zm-site=youtube',
        'data-zm-yt_home_hidetabs=true',
        'data-zm-yt_home_hideshorts=true',
        'data-zm-yt_home_hideads=true',
        'data-zm-yt_home_hidewatchedprogress=true',
        'data-zm-yt_home_hidefeedshelves=true',
        'data-zm-yt_home_videosperrow=5',
      ],
      dom: {
        ...baseline.dom,
        home: {
          gridItemsPerRowVar: '5',
          chipBarDisplay: 'none',
          contentsDisplay: 'flex',
          richItemCount: 12,
          watchedProgressVisible: false,
          sections: [
            { display: 'none', isShortsAttr: true, hasShortsLink: true, hasAdSlot: false },
            { display: 'none', isShortsAttr: false, hasShortsLink: false, hasAdSlot: true },
          ],
        },
      },
    });

    const res = evaluateYouTubeCase({
      routeId: 'home',
      presetId: 'home-zen',
      settings: YOUTUBE_PRESETS['home-zen'].settings,
      baselineSnapshot: baseline,
      activeSnapshot: active,
      pageErrors: [],
    });

    assert.equal(res.status, 'pass');
    assert.equal(res.checks.some((c) => c.status === 'fail'), false);
  });

  it('catches unified A/B sidebar regression when hideHomePanel wipes out all other sidebar items', () => {
    const baseline = makeSnapshot({
      dom: {
        ...makeSnapshot().dom,
        sidebar: {
          drawerOpened: true,
          drawerDisplay: 'block',
          footerDisplay: 'block',
          sections: [
            {
              tag: 'ytd-guide-section-renderer',
              display: 'block',
              items: [
                { tag: 'ytd-guide-entry-renderer', display: 'block', href: '/' },
                {
                  tag: 'collapsible',
                  display: 'block',
                  entryCount: 4,
                  entries: [
                    { inHeader: true, display: 'block', href: '/feed/you' },
                    { inHeader: false, display: 'block', href: '/feed/history' },
                  ],
                },
              ],
            },
          ],
        },
      },
    });

    // Broken rule hides the entire Section 0 in unified A/B layout
    const brokenActive = makeSnapshot({
      htmlAttributes: ['data-zm-site=youtube', 'data-zm-yt_sidebar_hidehomepanel=true'],
      dom: {
        ...baseline.dom,
        sidebar: {
          drawerOpened: true,
          drawerDisplay: 'block',
          footerDisplay: 'block',
          sections: [
            {
              tag: 'ytd-guide-section-renderer',
              display: 'none',
              items: [
                { tag: 'ytd-guide-entry-renderer', display: 'block', href: '/' },
                {
                  tag: 'collapsible',
                  display: 'block',
                  entryCount: 4,
                  entries: [
                    { inHeader: true, display: 'block', href: '/feed/you' },
                    { inHeader: false, display: 'block', href: '/feed/history' },
                  ],
                },
              ],
            },
          ],
        },
      },
    });

    const res = evaluateYouTubeCase({
      routeId: 'home',
      presetId: 'sidebar-home-panel',
      settings: YOUTUBE_PRESETS['sidebar-home-panel'].settings,
      baselineSnapshot: baseline,
      activeSnapshot: brokenActive,
      pageErrors: [],
    });

    assert.equal(res.status, 'fail');
    const guardCheck = res.checks.find((c) => c.id === 'sidebar_other_sections_preserved');
    assert.equal(guardCheck?.status, 'fail');
  });

  it('skips missing baseline elements gracefully for logged-out guest home pages', () => {
    const emptyGuest = makeSnapshot({
      dom: {
        ...makeSnapshot().dom,
        home: {
          gridItemsPerRowVar: '3',
          chipBarDisplay: null,
          contentsDisplay: 'flex',
          richItemCount: 0,
          sections: [],
        },
      },
    });
    const activeGuest = makeSnapshot({
      htmlAttributes: [
        'data-zm-site=youtube',
        'data-zm-yt_home_hidetabs=true',
        'data-zm-yt_home_hideshorts=true',
        'data-zm-yt_home_hideads=true',
        'data-zm-yt_home_hidewatchedprogress=true',
        'data-zm-yt_home_hidefeedshelves=true',
        'data-zm-yt_home_videosperrow=5',
      ],
      dom: emptyGuest.dom,
    });

    const res = evaluateYouTubeCase({
      routeId: 'home',
      presetId: 'home-zen',
      settings: YOUTUBE_PRESETS['home-zen'].settings,
      baselineSnapshot: emptyGuest,
      activeSnapshot: activeGuest,
      pageErrors: [],
    });

    assert.equal(res.status, 'pass');
    assert.equal(res.checks.find((c) => c.id === 'home_tabs_hidden')?.status, 'skip');
    assert.equal(res.checks.find((c) => c.id === 'home_shorts_hidden')?.status, 'skip');
  });

  const HOME_ZEN_ATTRS = [
    'data-zm-site=youtube',
    'data-zm-yt_home_hidetabs=true',
    'data-zm-yt_home_hideshorts=true',
    'data-zm-yt_home_hideads=true',
    'data-zm-yt_home_hidewatchedprogress=true',
    'data-zm-yt_home_hidefeedshelves=true',
    'data-zm-yt_home_videosperrow=5',
  ];

  function makeHomeSnapshot(home, overrides = {}) {
    const baseDom = makeSnapshot().dom;
    return makeSnapshot({ ...overrides, dom: { ...baseDom, home } });
  }

  it('passes home_watched_progress_hidden and home_feed_shelves_hidden when both hide', () => {
    const baseline = makeHomeSnapshot(
      {
        gridItemsPerRowVar: '5',
        chipBarDisplay: 'none',
        contentsDisplay: 'flex',
        richItemCount: 12,
        watchedProgressVisible: true,
        sections: [
          {
            display: 'block',
            hasRichShelf: true,
            isShortsAttr: false,
            hasShortsLink: false,
            hasAdSlot: false,
          },
          {
            display: 'block',
            hasRichShelf: true,
            isShortsAttr: true,
            hasShortsLink: true,
            hasAdSlot: false,
          },
          {
            display: 'block',
            hasRichShelf: false,
            isShortsAttr: false,
            hasShortsLink: false,
            hasAdSlot: true,
          },
        ],
      },
      { htmlAttributes: HOME_ZEN_ATTRS.slice(0, 1) }
    );
    const active = makeHomeSnapshot(
      {
        gridItemsPerRowVar: '5',
        chipBarDisplay: 'none',
        contentsDisplay: 'flex',
        richItemCount: 12,
        watchedProgressVisible: false,
        sections: baseline.dom.home.sections.map((s) => ({ ...s, display: 'none' })),
      },
      { htmlAttributes: HOME_ZEN_ATTRS }
    );

    const res = evaluateYouTubeCase({
      routeId: 'home',
      presetId: 'home-zen',
      settings: YOUTUBE_PRESETS['home-zen'].settings,
      baselineSnapshot: baseline,
      activeSnapshot: active,
      pageErrors: [],
    });

    assert.equal(res.status, 'pass');
    assert.equal(
      res.checks.find((c) => c.id === 'home_watched_progress_hidden')?.status,
      'pass'
    );
    assert.equal(res.checks.find((c) => c.id === 'home_feed_shelves_hidden')?.status, 'pass');
  });

  it('fails home_watched_progress_hidden and home_feed_shelves_hidden when both remain', () => {
    const baseline = makeHomeSnapshot(
      {
        gridItemsPerRowVar: '5',
        chipBarDisplay: 'none',
        contentsDisplay: 'flex',
        richItemCount: 12,
        watchedProgressVisible: true,
        sections: [
          {
            display: 'block',
            hasRichShelf: true,
            isShortsAttr: false,
            hasShortsLink: false,
            hasAdSlot: false,
          },
        ],
      },
      { htmlAttributes: HOME_ZEN_ATTRS.slice(0, 1) }
    );
    const active = makeHomeSnapshot(
      {
        ...baseline.dom.home,
        watchedProgressVisible: true,
      },
      { htmlAttributes: HOME_ZEN_ATTRS }
    );

    const res = evaluateYouTubeCase({
      routeId: 'home',
      presetId: 'home-zen',
      settings: YOUTUBE_PRESETS['home-zen'].settings,
      baselineSnapshot: baseline,
      activeSnapshot: active,
      pageErrors: [],
    });

    assert.equal(res.status, 'fail');
    assert.equal(
      res.checks.find((c) => c.id === 'home_watched_progress_hidden')?.status,
      'fail'
    );
    assert.equal(res.checks.find((c) => c.id === 'home_feed_shelves_hidden')?.status, 'fail');
  });

  it('skips home_watched_progress_hidden and home_feed_shelves_hidden for guests without either', () => {
    const guestHome = {
      gridItemsPerRowVar: '3',
      chipBarDisplay: null,
      contentsDisplay: 'flex',
      richItemCount: 0,
      watchedProgressVisible: false,
      sections: [],
    };
    const baseline = makeHomeSnapshot(guestHome, { htmlAttributes: HOME_ZEN_ATTRS.slice(0, 1) });
    const active = makeHomeSnapshot(guestHome, { htmlAttributes: HOME_ZEN_ATTRS });

    const res = evaluateYouTubeCase({
      routeId: 'home',
      presetId: 'home-zen',
      settings: YOUTUBE_PRESETS['home-zen'].settings,
      baselineSnapshot: baseline,
      activeSnapshot: active,
      pageErrors: [],
    });

    assert.equal(res.status, 'pass');
    assert.equal(
      res.checks.find((c) => c.id === 'home_watched_progress_hidden')?.status,
      'skip'
    );
    assert.equal(res.checks.find((c) => c.id === 'home_feed_shelves_hidden')?.status, 'skip');
  });

  function withHeader(header, overrides = {}) {
    const baseDom = makeSnapshot().dom;
    return makeSnapshot({
      ...overrides,
      dom: { ...baseDom, header },
    });
  }

  const HEADER_ZEN_ATTRS = [
    'data-zm-site=youtube',
    'data-zm-yt_header_hidesidebar=true',
    'data-zm-yt_header_hideyoutubelogo=true',
    'data-zm-yt_header_hidesearchbar=true',
    'data-zm-yt_header_hidemircophonesearchicon=true',
    'data-zm-yt_header_hidecreateicon=true',
    'data-zm-yt_header_hidenotificationsicon=true',
    'data-zm-yt_header_hideaccounticon=true',
  ];

  const SIGNED_IN_HEADER = {
    guideBtn: 'block',
    logo: 'block',
    searchBoxes: [
      { tag: 'yt-searchbox', id: null, display: 'block' },
      { tag: 'ytd-searchbox', id: 'search-button-narrow', display: 'none' },
    ],
    voiceBtn: 'block',
    buttons: [
      {
        tag: 'yt-icon-button',
        id: 'trigger-btn',
        display: 'block',
        hasAvatar: false,
        href: null,
        svg: 'M12 3a1 1 0 012 0v7h7',
      },
      {
        tag: 'ytd-notification-topbar-button-renderer',
        id: null,
        display: 'block',
        hasAvatar: false,
        href: null,
        svg: 'M3 9h4v11H3V9z',
      },
      {
        tag: 'ytd-topbar-menu-button-renderer',
        id: 'account-btn',
        display: 'block',
        hasAvatar: true,
        href: null,
        svg: null,
      },
    ],
  };

  const GUEST_HEADER = {
    guideBtn: 'block',
    logo: 'block',
    searchBoxes: [{ tag: 'yt-searchbox', id: null, display: 'block' }],
    voiceBtn: 'block',
    buttons: [
      {
        tag: 'yt-icon-button',
        id: 'trigger-btn',
        display: 'block',
        hasAvatar: false,
        href: 'ServiceLogin',
        svg: null,
      },
      {
        tag: 'ytd-topbar-menu-button-renderer',
        id: 'settings-btn',
        display: 'block',
        hasAvatar: false,
        href: null,
        svg: 'M12 4a2 2 0 00-2 2v12',
      },
    ],
  };

  function hideAllHeaderCore(header) {
    return {
      ...header,
      guideBtn: 'none',
      logo: 'none',
      voiceBtn: 'none',
      searchBoxes: header.searchBoxes.map((b) => ({ ...b, display: 'none' })),
    };
  }

  it('passes header-zen when visible header core and signed-in buttons hide, skipping guest controls', () => {
    const baseline = withHeader(SIGNED_IN_HEADER);
    const activeHeader = hideAllHeaderCore(SIGNED_IN_HEADER);
    activeHeader.buttons = SIGNED_IN_HEADER.buttons.map((b) => ({ ...b, display: 'none' }));
    const active = withHeader(activeHeader, { htmlAttributes: HEADER_ZEN_ATTRS });

    const res = evaluateYouTubeCase({
      routeId: 'home',
      presetId: 'header-zen',
      settings: YOUTUBE_PRESETS['header-zen'].settings,
      baselineSnapshot: baseline,
      activeSnapshot: active,
      pageErrors: [],
    });

    assert.equal(res.status, 'pass');
    assert.equal(res.checks.find((c) => c.id === 'header_core_hidden')?.status, 'pass');
    assert.equal(res.checks.find((c) => c.id === 'header_signedin_buttons_hidden')?.status, 'pass');
    assert.equal(
      res.checks.find((c) => c.id === 'header_guest_controls_preserved')?.status,
      'skip'
    );
  });

  it('fails header_core_hidden when the logo or a search box remains visible', () => {
    const baseline = withHeader(SIGNED_IN_HEADER);
    const activeHeader = hideAllHeaderCore(SIGNED_IN_HEADER);
    activeHeader.logo = 'block';
    activeHeader.buttons = SIGNED_IN_HEADER.buttons.map((b) => ({ ...b, display: 'none' }));
    const active = withHeader(activeHeader, { htmlAttributes: HEADER_ZEN_ATTRS });

    const res = evaluateYouTubeCase({
      routeId: 'home',
      presetId: 'header-zen',
      settings: YOUTUBE_PRESETS['header-zen'].settings,
      baselineSnapshot: baseline,
      activeSnapshot: active,
      pageErrors: [],
    });

    assert.equal(res.status, 'fail');
    assert.equal(res.checks.find((c) => c.id === 'header_core_hidden')?.status, 'fail');
  });

  it('fails header_signedin_buttons_hidden when the account button remains visible', () => {
    const baseline = withHeader(SIGNED_IN_HEADER);
    const activeHeader = hideAllHeaderCore(SIGNED_IN_HEADER);
    activeHeader.buttons = SIGNED_IN_HEADER.buttons.map((b) =>
      b.id === 'account-btn' ? { ...b, display: 'block' } : { ...b, display: 'none' }
    );
    const active = withHeader(activeHeader, { htmlAttributes: HEADER_ZEN_ATTRS });

    const res = evaluateYouTubeCase({
      routeId: 'home',
      presetId: 'header-zen',
      settings: YOUTUBE_PRESETS['header-zen'].settings,
      baselineSnapshot: baseline,
      activeSnapshot: active,
      pageErrors: [],
    });

    assert.equal(res.status, 'fail');
    assert.equal(
      res.checks.find((c) => c.id === 'header_signedin_buttons_hidden')?.status,
      'fail'
    );
  });

  it('passes header_guest_controls_preserved for guests and skips signed-in-only checks', () => {
    const baseline = withHeader(GUEST_HEADER);
    const activeHeader = hideAllHeaderCore(GUEST_HEADER);
    const active = withHeader(activeHeader, { htmlAttributes: HEADER_ZEN_ATTRS });

    const res = evaluateYouTubeCase({
      routeId: 'home',
      presetId: 'header-zen',
      settings: YOUTUBE_PRESETS['header-zen'].settings,
      baselineSnapshot: baseline,
      activeSnapshot: active,
      pageErrors: [],
    });

    assert.equal(res.status, 'pass');
    assert.equal(
      res.checks.find((c) => c.id === 'header_guest_controls_preserved')?.status,
      'pass'
    );
    assert.equal(
      res.checks.find((c) => c.id === 'header_signedin_buttons_hidden')?.status,
      'skip'
    );
  });

  it('fails header_guest_controls_preserved when the sign-in button gets hidden', () => {
    const baseline = withHeader(GUEST_HEADER);
    const activeHeader = hideAllHeaderCore(GUEST_HEADER);
    activeHeader.buttons = GUEST_HEADER.buttons.map((b) =>
      b.href === 'ServiceLogin' ? { ...b, display: 'none' } : { ...b, display: 'block' }
    );
    const active = withHeader(activeHeader, { htmlAttributes: HEADER_ZEN_ATTRS });

    const res = evaluateYouTubeCase({
      routeId: 'home',
      presetId: 'header-zen',
      settings: YOUTUBE_PRESETS['header-zen'].settings,
      baselineSnapshot: baseline,
      activeSnapshot: active,
      pageErrors: [],
    });

    assert.equal(res.status, 'fail');
    assert.equal(
      res.checks.find((c) => c.id === 'header_guest_controls_preserved')?.status,
      'fail'
    );
  });

  it('skips all header checks when baseline header elements are absent', () => {
    const emptyHeader = {
      guideBtn: null,
      logo: null,
      searchBoxes: [],
      voiceBtn: null,
      buttons: [],
    };
    const baseline = withHeader(emptyHeader);
    const active = withHeader(emptyHeader, { htmlAttributes: HEADER_ZEN_ATTRS });

    const res = evaluateYouTubeCase({
      routeId: 'home',
      presetId: 'header-zen',
      settings: YOUTUBE_PRESETS['header-zen'].settings,
      baselineSnapshot: baseline,
      activeSnapshot: active,
      pageErrors: [],
    });

    assert.equal(res.status, 'pass');
    for (const id of [
      'header_core_hidden',
      'header_signedin_buttons_hidden',
      'header_guest_controls_preserved',
    ]) {
      assert.equal(res.checks.find((c) => c.id === id)?.status, 'skip', `${id} should skip`);
    }
  });

  it('evaluates subscriptions-zen Shorts hiding using baseline and active domMetrics', () => {
    const snap = makeSnapshot({
      pathname: '/feed/subscriptions',
      htmlAttributes: [
        'data-zm-site=youtube',
        'data-zm-yt_subscriptions_hideshorts=true',
        'data-zm-yt_subscriptions_hidemostrelevant=true',
        'data-zm-yt_subscriptions_hidewatchedprogress=true',
        'data-zm-yt_subscriptions_videosperrow=5',
      ],
    });
    const passRes = evaluateYouTubeCase({
      routeId: 'subscriptions',
      presetId: 'subscriptions-zen',
      settings: YOUTUBE_PRESETS['subscriptions-zen'].settings,
      baselineSnapshot: snap,
      activeSnapshot: snap,
      baselineDomMetrics: { subscriptionsVisibleShortsShelves: 2 },
      domMetrics: { subscriptionsVisibleShortsShelves: 0 },
    });
    assert.equal(passRes.status, 'pass');
    assert.equal(passRes.checks.find((c) => c.id === 'subscriptions_shorts_hidden')?.status, 'pass');

    const failRes = evaluateYouTubeCase({
      routeId: 'subscriptions',
      presetId: 'subscriptions-zen',
      settings: YOUTUBE_PRESETS['subscriptions-zen'].settings,
      baselineSnapshot: snap,
      activeSnapshot: snap,
      baselineDomMetrics: { subscriptionsVisibleShortsShelves: 2 },
      domMetrics: { subscriptionsVisibleShortsShelves: 1 },
    });
    assert.equal(failRes.status, 'fail');
    assert.equal(failRes.checks.find((c) => c.id === 'subscriptions_shorts_hidden')?.status, 'fail');
  });

  function makeSubscriptionsSnapshot(sections, overrides = {}) {
    const baseDom = makeSnapshot().dom;
    return makeSnapshot({
      ...overrides,
      dom: { ...baseDom, subscriptions: { sections } },
    });
  }

  const SUBS_ZEN_ATTRS = [
    'data-zm-site=youtube',
    'data-zm-yt_subscriptions_hideshorts=true',
    'data-zm-yt_subscriptions_hidemostrelevant=true',
    'data-zm-yt_subscriptions_hidewatchedprogress=true',
    'data-zm-yt_subscriptions_videosperrow=5',
  ];

  const SUBS_SECTIONS = [
    {
      display: 'block',
      hasRichShelf: true,
      isShortsAttr: true,
      hasShortsLink: true,
      hasAdSlot: false,
    },
    {
      display: 'block',
      hasRichShelf: true,
      isShortsAttr: false,
      hasShortsLink: false,
      hasAdSlot: false,
    },
    {
      display: 'block',
      hasRichShelf: false,
      isShortsAttr: false,
      hasShortsLink: false,
      hasAdSlot: false,
    },
  ];

  it('passes subscriptions_most_relevant_hidden while plain sections stay visible', () => {
    const baseline = makeSubscriptionsSnapshot(SUBS_SECTIONS);
    const active = makeSubscriptionsSnapshot(
      SUBS_SECTIONS.map((s, idx) => ({ ...s, display: idx === 2 ? 'block' : 'none' })),
      { htmlAttributes: SUBS_ZEN_ATTRS }
    );

    const res = evaluateYouTubeCase({
      routeId: 'subscriptions',
      presetId: 'subscriptions-zen',
      settings: YOUTUBE_PRESETS['subscriptions-zen'].settings,
      baselineSnapshot: baseline,
      activeSnapshot: active,
      pageErrors: [],
      baselineDomMetrics: { subscriptionsVisibleShortsShelves: 1 },
      domMetrics: { subscriptionsVisibleShortsShelves: 0 },
    });

    assert.equal(res.status, 'pass');
    assert.equal(
      res.checks.find((c) => c.id === 'subscriptions_most_relevant_hidden')?.status,
      'pass'
    );
  });

  it('fails subscriptions_most_relevant_hidden when a most-relevant shelf leaks', () => {
    const baseline = makeSubscriptionsSnapshot(SUBS_SECTIONS);
    const active = makeSubscriptionsSnapshot(
      SUBS_SECTIONS.map((s, idx) => ({ ...s, display: idx === 1 ? 'block' : 'none' })),
      { htmlAttributes: SUBS_ZEN_ATTRS }
    );

    const res = evaluateYouTubeCase({
      routeId: 'subscriptions',
      presetId: 'subscriptions-zen',
      settings: YOUTUBE_PRESETS['subscriptions-zen'].settings,
      baselineSnapshot: baseline,
      activeSnapshot: active,
      pageErrors: [],
      baselineDomMetrics: { subscriptionsVisibleShortsShelves: 1 },
      domMetrics: { subscriptionsVisibleShortsShelves: 0 },
    });

    assert.equal(res.status, 'fail');
    assert.equal(
      res.checks.find((c) => c.id === 'subscriptions_most_relevant_hidden')?.status,
      'fail'
    );
  });

  it('fails subscriptions_most_relevant_hidden when a non-rich-shelf section gets hidden', () => {
    const baseline = makeSubscriptionsSnapshot(SUBS_SECTIONS);
    const active = makeSubscriptionsSnapshot(
      SUBS_SECTIONS.map((s, idx) => ({ ...s, display: idx === 2 ? 'none' : 'none' })),
      { htmlAttributes: SUBS_ZEN_ATTRS }
    );

    const res = evaluateYouTubeCase({
      routeId: 'subscriptions',
      presetId: 'subscriptions-zen',
      settings: YOUTUBE_PRESETS['subscriptions-zen'].settings,
      baselineSnapshot: baseline,
      activeSnapshot: active,
      pageErrors: [],
      baselineDomMetrics: { subscriptionsVisibleShortsShelves: 1 },
      domMetrics: { subscriptionsVisibleShortsShelves: 0 },
    });

    assert.equal(res.status, 'fail');
    assert.equal(
      res.checks.find((c) => c.id === 'subscriptions_most_relevant_hidden')?.status,
      'fail'
    );
  });

  it('skips subscriptions_most_relevant_hidden when baseline has no visible sections', () => {
    const baseline = makeSubscriptionsSnapshot([]);
    const active = makeSubscriptionsSnapshot([], { htmlAttributes: SUBS_ZEN_ATTRS });

    const res = evaluateYouTubeCase({
      routeId: 'subscriptions',
      presetId: 'subscriptions-zen',
      settings: YOUTUBE_PRESETS['subscriptions-zen'].settings,
      baselineSnapshot: baseline,
      activeSnapshot: active,
      pageErrors: [],
      baselineDomMetrics: { subscriptionsVisibleShortsShelves: 0 },
      domMetrics: { subscriptionsVisibleShortsShelves: 0 },
    });

    assert.equal(res.status, 'pass');
    assert.equal(
      res.checks.find((c) => c.id === 'subscriptions_most_relevant_hidden')?.status,
      'skip'
    );
  });

  it('catches leaked Explore/YouTube entries under sidebar-explore-footer and passes when hidden', () => {
    const base = makeSnapshot({
      dom: {
        ...makeSnapshot().dom,
        sidebar: {
          drawerOpened: true,
          drawerDisplay: 'block',
          footerDisplay: 'block',
          sections: [
            {
              tag: 'ytd-guide-section-renderer',
              display: 'block',
              items: [
                { tag: 'ytd-guide-entry-renderer', display: 'block', href: '/' },
                {
                  tag: 'collapsible',
                  display: 'block',
                  entryCount: 3,
                  entries: [
                    { inHeader: true, display: 'block', href: null },
                    { inHeader: false, display: 'block', href: 'music.youtube.com' },
                    { inHeader: false, display: 'block', href: '/channel_memberships' },
                  ],
                },
              ],
            },
          ],
        },
      },
    });

    const leaked = makeSnapshot({
      htmlAttributes: [
        'data-zm-site=youtube',
        'data-zm-yt_sidebar_hideexplorepanel=true',
        'data-zm-yt_sidebar_hideyoutubepanel=true',
        'data-zm-yt_sidebar_hidefooter=true',
      ],
      dom: {
        ...base.dom,
        sidebar: {
          ...base.dom.sidebar,
          footerDisplay: 'none',
          sections: [
            {
              tag: 'ytd-guide-section-renderer',
              display: 'block',
              items: [
                { tag: 'ytd-guide-entry-renderer', display: 'block', href: '/' },
                {
                  tag: 'collapsible',
                  display: 'block',
                  entryCount: 3,
                  entries: [
                    { inHeader: true, display: 'block', href: null },
                    { inHeader: false, display: 'none', href: 'music.youtube.com' },
                    { inHeader: false, display: 'block', href: '/channel_memberships' },
                  ],
                },
              ],
            },
          ],
        },
      },
    });

    const failRes = evaluateYouTubeCase({
      routeId: 'home',
      presetId: 'sidebar-explore-footer',
      settings: YOUTUBE_PRESETS['sidebar-explore-footer'].settings,
      baselineSnapshot: base,
      activeSnapshot: leaked,
    });
    assert.equal(failRes.status, 'fail');
    assert.equal(
      failRes.checks.find((c) => c.id === 'sidebar_explore_youtube_hidden')?.status,
      'fail'
    );

    const hiddenAll = makeSnapshot({
      htmlAttributes: leaked.htmlAttributes,
      dom: {
        ...base.dom,
        sidebar: {
          ...base.dom.sidebar,
          footerDisplay: 'none',
          sections: [
            {
              tag: 'ytd-guide-section-renderer',
              display: 'block',
              items: [
                { tag: 'ytd-guide-entry-renderer', display: 'block', href: '/' },
                {
                  tag: 'collapsible',
                  display: 'none',
                  entryCount: 3,
                  entries: base.dom.sidebar.sections[0].items[1].entries,
                },
              ],
            },
          ],
        },
      },
    });

    const passRes = evaluateYouTubeCase({
      routeId: 'home',
      presetId: 'sidebar-explore-footer',
      settings: YOUTUBE_PRESETS['sidebar-explore-footer'].settings,
      baselineSnapshot: base,
      activeSnapshot: hiddenAll,
    });
    assert.equal(passRes.status, 'pass');
    assert.equal(
      passRes.checks.find((c) => c.id === 'sidebar_explore_youtube_hidden')?.status,
      'pass'
    );
  });

  function makeSidebarSnapshot(sidebar, overrides = {}) {
    const baseDom = makeSnapshot().dom;
    return makeSnapshot({ ...overrides, dom: { ...baseDom, sidebar } });
  }

  const MINI_MORE_SVG = 'M6 10a2 2 0 100 4';

  function guideSidebar({ miniEntries, sectionItems, footerDisplay = 'block' }) {
    return {
      drawerOpened: true,
      drawerDisplay: 'block',
      miniGuideDisplay: 'block',
      miniEntries,
      sections: [
        {
          tag: 'ytd-guide-section-renderer',
          display: 'block',
          items: sectionItems,
        },
      ],
      footerDisplay,
    };
  }

  const YOU_SUBS_VIDEOS_HREF = 'studio.youtube.com/channel/UCx/videos';
  const YOU_SUBS_CHANNEL_HREF = '/@mychannel';
  const YOU_SUBS_SUBS_HANDLE_HREF = '/@subscribedchannel';

  function youSubsSidebar({
    baseline = false,
    hiddenHrefs = null,
    extraHidden = [],
    promoHidden = true,
  } = {}) {
    const hidden = new Set(
      hiddenHrefs || [
        YOU_SUBS_CHANNEL_HREF,
        YOU_SUBS_VIDEOS_HREF,
        'music.youtube.com',
      ]
    );
    for (const href of extraHidden) hidden.add(href);
    const disp = (href) => (baseline || !hidden.has(href) ? 'block' : 'none');
    return {
      drawerOpened: true,
      drawerDisplay: 'block',
      miniGuideDisplay: 'block',
      miniEntries: [],
      sections: [
        {
          tag: 'ytd-guide-section-renderer',
          display: 'block',
          items: [
            { tag: 'ytd-guide-entry-renderer', display: 'block', href: '/' },
            { tag: 'ytd-guide-entry-renderer', display: 'block', href: '/shorts' },
            { tag: 'ytd-guide-entry-renderer', display: 'block', href: '/feed/subscriptions' },
          ],
        },
        {
          tag: 'ytd-guide-section-renderer',
          display: 'block',
          items: [
            { tag: 'ytd-guide-entry-renderer', display: 'block', href: '/feed/you' },
            { tag: 'ytd-guide-entry-renderer', display: disp(YOU_SUBS_CHANNEL_HREF), href: YOU_SUBS_CHANNEL_HREF },
            { tag: 'ytd-guide-entry-renderer', display: disp(YOU_SUBS_VIDEOS_HREF), href: YOU_SUBS_VIDEOS_HREF },
            { tag: 'ytd-guide-entry-renderer', display: 'block', href: '/feed/history' },
          ],
        },
        {
          tag: 'ytd-guide-section-renderer',
          display: 'block',
          items: [
            { tag: 'ytd-guide-entry-renderer', display: 'block', href: '/feed/subscriptions' },
            { tag: 'ytd-guide-entry-renderer', display: disp(YOU_SUBS_SUBS_HANDLE_HREF), href: YOU_SUBS_SUBS_HANDLE_HREF },
          ],
        },
        {
          tag: 'ytd-guide-section-renderer',
          display: 'block',
          items: [
            { tag: 'ytd-guide-entry-renderer', display: disp('/feed/trending'), href: '/feed/trending' },
            { tag: 'ytd-guide-entry-renderer', display: disp('/gaming'), href: '/gaming' },
            { tag: 'ytd-guide-entry-renderer', display: disp('music.youtube.com'), href: 'music.youtube.com' },
          ],
        },
        {
          tag: 'ytd-guide-signin-promo-renderer',
          display: baseline || !promoHidden ? 'block' : 'none',
          items: [
            { tag: 'ytd-guide-entry-renderer', display: 'block', href: 'ServiceLogin' },
          ],
        },
      ],
      footerDisplay: 'block',
    };
  }

  it('passes sidebar_miniguide_more_preserved when hideHomePanel keeps the mini-guide More button', () => {
    const miniEntries = [
      { display: 'block', href: '/', svg: null },
      { display: 'block', href: null, svg: MINI_MORE_SVG },
    ];
    const sectionItems = [
      { tag: 'ytd-guide-entry-renderer', display: 'block', href: '/' },
      { tag: 'ytd-guide-entry-renderer', display: 'block', href: '/feed/history' },
    ];
    const baseline = makeSidebarSnapshot(guideSidebar({ miniEntries, sectionItems }));
    const active = makeSidebarSnapshot(
      guideSidebar({
        miniEntries: [
          { display: 'none', href: '/', svg: null },
          { display: 'block', href: null, svg: MINI_MORE_SVG },
        ],
        sectionItems: [
          { tag: 'ytd-guide-entry-renderer', display: 'none', href: '/' },
          { tag: 'ytd-guide-entry-renderer', display: 'block', href: '/feed/history' },
        ],
      }),
      { htmlAttributes: ['data-zm-site=youtube', 'data-zm-yt_sidebar_hidehomepanel=true'] }
    );

    const res = evaluateYouTubeCase({
      routeId: 'home',
      presetId: 'sidebar-home-panel',
      settings: YOUTUBE_PRESETS['sidebar-home-panel'].settings,
      baselineSnapshot: baseline,
      activeSnapshot: active,
      pageErrors: [],
    });

    assert.equal(res.status, 'pass');
    assert.equal(
      res.checks.find((c) => c.id === 'sidebar_miniguide_more_preserved')?.status,
      'pass'
    );
  });

  it('fails sidebar_miniguide_more_preserved when the mini-guide More button gets hidden', () => {
    const miniEntries = [
      { display: 'block', href: '/', svg: null },
      { display: 'block', href: null, svg: MINI_MORE_SVG },
    ];
    const sectionItems = [
      { tag: 'ytd-guide-entry-renderer', display: 'block', href: '/' },
      { tag: 'ytd-guide-entry-renderer', display: 'block', href: '/feed/history' },
    ];
    const baseline = makeSidebarSnapshot(guideSidebar({ miniEntries, sectionItems }));
    const active = makeSidebarSnapshot(
      guideSidebar({
        miniEntries: [
          { display: 'none', href: '/', svg: null },
          { display: 'none', href: null, svg: MINI_MORE_SVG },
        ],
        sectionItems: [
          { tag: 'ytd-guide-entry-renderer', display: 'none', href: '/' },
          { tag: 'ytd-guide-entry-renderer', display: 'block', href: '/feed/history' },
        ],
      }),
      { htmlAttributes: ['data-zm-site=youtube', 'data-zm-yt_sidebar_hidehomepanel=true'] }
    );

    const res = evaluateYouTubeCase({
      routeId: 'home',
      presetId: 'sidebar-home-panel',
      settings: YOUTUBE_PRESETS['sidebar-home-panel'].settings,
      baselineSnapshot: baseline,
      activeSnapshot: active,
      pageErrors: [],
    });

    assert.equal(res.status, 'fail');
    assert.equal(
      res.checks.find((c) => c.id === 'sidebar_miniguide_more_preserved')?.status,
      'fail'
    );
  });

  it('skips sidebar_miniguide_more_preserved when no visible More button exists in baseline', () => {
    const baseline = makeSidebarSnapshot(
      guideSidebar({
        miniEntries: [{ display: 'block', href: '/', svg: null }],
        sectionItems: [
          { tag: 'ytd-guide-entry-renderer', display: 'block', href: '/' },
          { tag: 'ytd-guide-entry-renderer', display: 'block', href: '/feed/history' },
        ],
      })
    );
    const active = makeSidebarSnapshot(
      guideSidebar({
        miniEntries: [{ display: 'none', href: '/', svg: null }],
        sectionItems: [
          { tag: 'ytd-guide-entry-renderer', display: 'none', href: '/' },
          { tag: 'ytd-guide-entry-renderer', display: 'block', href: '/feed/history' },
        ],
      }),
      { htmlAttributes: ['data-zm-site=youtube', 'data-zm-yt_sidebar_hidehomepanel=true'] }
    );

    const res = evaluateYouTubeCase({
      routeId: 'home',
      presetId: 'sidebar-home-panel',
      settings: YOUTUBE_PRESETS['sidebar-home-panel'].settings,
      baselineSnapshot: baseline,
      activeSnapshot: active,
      pageErrors: [],
    });

    assert.equal(
      res.checks.find((c) => c.id === 'sidebar_miniguide_more_preserved')?.status,
      'skip'
    );
  });

  it('passes sidebar_miniguide_more_hidden under sidebar-explore-footer and fails when it leaks', () => {
    const exploreFooterAttrs = [
      'data-zm-site=youtube',
      'data-zm-yt_sidebar_hideexplorepanel=true',
      'data-zm-yt_sidebar_hideyoutubepanel=true',
      'data-zm-yt_sidebar_hidefooter=true',
    ];
    const miniEntries = [
      { display: 'block', href: '/', svg: null },
      { display: 'block', href: null, svg: MINI_MORE_SVG },
    ];
    const sectionItems = [
      { tag: 'ytd-guide-entry-renderer', display: 'block', href: '/' },
      { tag: 'ytd-guide-entry-renderer', display: 'block', href: '/feed/history' },
    ];
    const baseline = makeSidebarSnapshot(guideSidebar({ miniEntries, sectionItems }));

    const hiddenActive = makeSidebarSnapshot(
      guideSidebar({
        miniEntries: [
          { display: 'block', href: '/', svg: null },
          { display: 'none', href: null, svg: MINI_MORE_SVG },
        ],
        sectionItems,
        footerDisplay: 'none',
      }),
      { htmlAttributes: exploreFooterAttrs }
    );
    const passRes = evaluateYouTubeCase({
      routeId: 'home',
      presetId: 'sidebar-explore-footer',
      settings: YOUTUBE_PRESETS['sidebar-explore-footer'].settings,
      baselineSnapshot: baseline,
      activeSnapshot: hiddenActive,
      pageErrors: [],
    });
    assert.equal(passRes.status, 'pass');
    assert.equal(
      passRes.checks.find((c) => c.id === 'sidebar_miniguide_more_hidden')?.status,
      'pass'
    );

    const leakedActive = makeSidebarSnapshot(
      guideSidebar({
        miniEntries: [
          { display: 'block', href: '/', svg: null },
          { display: 'block', href: null, svg: MINI_MORE_SVG },
        ],
        sectionItems,
        footerDisplay: 'none',
      }),
      { htmlAttributes: exploreFooterAttrs }
    );
    const failRes = evaluateYouTubeCase({
      routeId: 'home',
      presetId: 'sidebar-explore-footer',
      settings: YOUTUBE_PRESETS['sidebar-explore-footer'].settings,
      baselineSnapshot: baseline,
      activeSnapshot: leakedActive,
      pageErrors: [],
    });
    assert.equal(failRes.status, 'fail');
    assert.equal(
      failRes.checks.find((c) => c.id === 'sidebar_miniguide_more_hidden')?.status,
      'fail'
    );
  });

  it('skips sidebar_miniguide_more_hidden when baseline has no visible More button', () => {
    const baseline = makeSidebarSnapshot(
      guideSidebar({
        miniEntries: [{ display: 'block', href: '/', svg: null }],
        sectionItems: [
          { tag: 'ytd-guide-entry-renderer', display: 'block', href: '/' },
        ],
      })
    );
    const active = makeSidebarSnapshot(
      guideSidebar({
        miniEntries: [{ display: 'block', href: '/', svg: null }],
        sectionItems: [
          { tag: 'ytd-guide-entry-renderer', display: 'block', href: '/' },
        ],
        footerDisplay: 'none',
      }),
      {
        htmlAttributes: [
          'data-zm-site=youtube',
          'data-zm-yt_sidebar_hideexplorepanel=true',
          'data-zm-yt_sidebar_hideyoutubepanel=true',
          'data-zm-yt_sidebar_hidefooter=true',
        ],
      }
    );

    const res = evaluateYouTubeCase({
      routeId: 'home',
      presetId: 'sidebar-explore-footer',
      settings: YOUTUBE_PRESETS['sidebar-explore-footer'].settings,
      baselineSnapshot: baseline,
      activeSnapshot: active,
      pageErrors: [],
    });

    assert.equal(
      res.checks.find((c) => c.id === 'sidebar_miniguide_more_hidden')?.status,
      'skip'
    );
  });

  it('hides the new Explore channel IDs under sidebar-explore-footer', () => {
    const exploreAttrs = [
      'data-zm-site=youtube',
      'data-zm-yt_sidebar_hideexplorepanel=true',
      'data-zm-yt_sidebar_hideyoutubepanel=true',
      'data-zm-yt_sidebar_hidefooter=true',
    ];
    const sectionItems = [
      { tag: 'ytd-guide-entry-renderer', display: 'block', href: '/' },
      { tag: 'ytd-guide-entry-renderer', display: 'block', href: '/channel/UCEgdi0XIXXZ-qJOFPf4JSKw' },
      { tag: 'ytd-guide-entry-renderer', display: 'block', href: '/channel/UCYfdidRxbB8Qhf0Nx7ioOYw' },
      { tag: 'ytd-guide-entry-renderer', display: 'block', href: '/channel/UCrpQ4p1Ql_hG8rKXIKM1MOQ' },
      { tag: 'ytd-guide-entry-renderer', display: 'block', href: '/channel/UCkYQyvc_i9hXEo4xic9Hh2g' },
    ];
    const baseline = makeSidebarSnapshot(
      guideSidebar({ miniEntries: [{ display: 'block', href: '/', svg: null }], sectionItems })
    );

    const leaked = makeSidebarSnapshot(
      guideSidebar({
        miniEntries: [{ display: 'block', href: '/', svg: null }],
        sectionItems: sectionItems.map((item, idx) =>
          idx === 0 ? item : { ...item, display: 'block' }
        ),
        footerDisplay: 'none',
      }),
      { htmlAttributes: exploreAttrs }
    );
    const failRes = evaluateYouTubeCase({
      routeId: 'home',
      presetId: 'sidebar-explore-footer',
      settings: YOUTUBE_PRESETS['sidebar-explore-footer'].settings,
      baselineSnapshot: baseline,
      activeSnapshot: leaked,
      pageErrors: [],
    });
    assert.equal(failRes.status, 'fail');
    assert.equal(
      failRes.checks.find((c) => c.id === 'sidebar_explore_youtube_hidden')?.status,
      'fail'
    );

    const hidden = makeSidebarSnapshot(
      guideSidebar({
        miniEntries: [{ display: 'block', href: '/', svg: null }],
        sectionItems: sectionItems.map((item, idx) =>
          idx === 0 ? item : { ...item, display: 'none' }
        ),
        footerDisplay: 'none',
      }),
      { htmlAttributes: exploreAttrs }
    );
    const passRes = evaluateYouTubeCase({
      routeId: 'home',
      presetId: 'sidebar-explore-footer',
      settings: YOUTUBE_PRESETS['sidebar-explore-footer'].settings,
      baselineSnapshot: baseline,
      activeSnapshot: hidden,
      pageErrors: [],
    });
    assert.equal(passRes.status, 'pass');
    assert.equal(
      passRes.checks.find((c) => c.id === 'sidebar_explore_youtube_hidden')?.status,
      'pass'
    );
  });

  it('passes all sidebar-you-subs checks on a fully applied sidebar', () => {
    const baseline = makeSidebarSnapshot(youSubsSidebar({ baseline: true }));
    const active = makeSidebarSnapshot(youSubsSidebar({}));
    const res = evaluateYouTubeCase({
      routeId: 'home',
      presetId: 'sidebar-you-subs',
      settings: {},
      baselineSnapshot: baseline,
      activeSnapshot: active,
      domMetrics: { sidebarVisibleCount: 12 },
      baselineDomMetrics: { sidebarVisibleCount: 12 },
    });
    const get = (id) => res.checks.find((c) => c.id === id);
    assert.equal(get('sidebar_your_videos_hidden').status, 'pass');
    assert.equal(get('sidebar_your_channel_hidden').status, 'pass');
    assert.equal(get('sidebar_signin_promo_hidden').status, 'pass');
    assert.equal(get('sidebar_youtube_panel_without_explore').status, 'pass');
    assert.equal(res.status, 'pass');
  });

  it('fails when Your-videos or Your-channel entries leak under sidebar-you-subs', () => {
    const baseline = makeSidebarSnapshot(youSubsSidebar({ baseline: true }));
    const active = makeSidebarSnapshot(youSubsSidebar({ hiddenHrefs: [] }));
    const res = evaluateYouTubeCase({
      routeId: 'home',
      presetId: 'sidebar-you-subs',
      settings: {},
      baselineSnapshot: baseline,
      activeSnapshot: active,
      domMetrics: { sidebarVisibleCount: 12 },
      baselineDomMetrics: { sidebarVisibleCount: 12 },
    });
    const get = (id) => res.checks.find((c) => c.id === id);
    assert.equal(get('sidebar_your_videos_hidden').status, 'fail');
    assert.equal(get('sidebar_your_channel_hidden').status, 'fail');
    assert.equal(res.status, 'fail');
  });

  it('fails when Subscriptions handles or Explore entries are hidden under sidebar-you-subs', () => {
    const baseline = makeSidebarSnapshot(youSubsSidebar({ baseline: true }));
    const active = makeSidebarSnapshot(
      youSubsSidebar({
        hiddenHrefs: ['/feed/you', '/@mychannel', 'studio.youtube.com/channel/UCx/videos'],
        extraHidden: ['/@subscribedchannel', '/feed/trending'],
      })
    );
    const res = evaluateYouTubeCase({
      routeId: 'home',
      presetId: 'sidebar-you-subs',
      settings: {},
      baselineSnapshot: baseline,
      activeSnapshot: active,
      domMetrics: { sidebarVisibleCount: 12 },
      baselineDomMetrics: { sidebarVisibleCount: 12 },
    });
    const get = (id) => res.checks.find((c) => c.id === id);
    assert.equal(get('sidebar_your_channel_hidden').status, 'fail');
    assert.equal(get('sidebar_youtube_panel_without_explore').status, 'fail');
    assert.equal(res.status, 'fail');
  });

  it('fails when the sign-in promo stays visible under sidebar-you-subs', () => {
    const baseline = makeSidebarSnapshot(youSubsSidebar({ baseline: true }));
    const active = makeSidebarSnapshot(
      youSubsSidebar({
        hiddenHrefs: ['/feed/you', '/@mychannel', 'studio.youtube.com/channel/UCx/videos'],
        promoHidden: false,
      })
    );
    const res = evaluateYouTubeCase({
      routeId: 'home',
      presetId: 'sidebar-you-subs',
      settings: {},
      baselineSnapshot: baseline,
      activeSnapshot: active,
      domMetrics: { sidebarVisibleCount: 12 },
      baselineDomMetrics: { sidebarVisibleCount: 12 },
    });
    const get = (id) => res.checks.find((c) => c.id === id);
    assert.equal(get('sidebar_signin_promo_hidden').status, 'fail');
    assert.equal(res.status, 'fail');
  });

  it('evaluates sidebar_your_channel_hidden accurately on unified A/B Section 0 collapsibles', () => {
    const makeUnified = ({ youHandleDisp = 'block', subsHandleDisp = 'block' } = {}) => ({
      drawerOpened: true,
      drawerDisplay: 'block',
      footerDisplay: 'block',
      miniEntries: [],
      sections: [
        {
          tag: 'ytd-guide-section-renderer',
          display: 'block',
          items: [
            { tag: 'ytd-guide-entry-renderer', display: 'block', href: '/' },
            {
              tag: 'collapsible',
              display: 'block',
              entryCount: 2,
              entries: [
                { inHeader: true, display: 'block', href: '/feed/you' },
                { inHeader: false, display: youHandleDisp, href: '/@<handle>' },
              ],
            },
            {
              tag: 'collapsible',
              display: 'block',
              entryCount: 2,
              entries: [
                { inHeader: true, display: 'block', href: '/feed/subscriptions' },
                { inHeader: false, display: subsHandleDisp, href: '/@<handle>' },
              ],
            },
          ],
        },
      ],
    });

    const baseline = makeSidebarSnapshot(makeUnified());
    const passActive = makeSidebarSnapshot(makeUnified({ youHandleDisp: 'none', subsHandleDisp: 'block' }));
    const passRes = evaluateYouTubeCase({
      routeId: 'home',
      presetId: 'sidebar-you-subs',
      settings: {},
      baselineSnapshot: baseline,
      activeSnapshot: passActive,
    });
    const passCheck = passRes.checks.find((c) => c.id === 'sidebar_your_channel_hidden');
    assert.equal(passCheck.status, 'pass');
    assert.match(passCheck.detail, /You-section handles: 1 -> 0/);
    assert.match(passCheck.detail, /Subscriptions handles preserved: 1\/1/);

    const leakActive = makeSidebarSnapshot(makeUnified({ youHandleDisp: 'block', subsHandleDisp: 'block' }));
    const leakRes = evaluateYouTubeCase({
      routeId: 'home',
      presetId: 'sidebar-you-subs',
      settings: {},
      baselineSnapshot: baseline,
      activeSnapshot: leakActive,
    });
    assert.equal(leakRes.checks.find((c) => c.id === 'sidebar_your_channel_hidden').status, 'fail');
  });

  it('skips sidebar-you-subs checks when the baseline lacks You/promo entries', () => {
    const plainSidebar = {
      drawerOpened: true,
      drawerDisplay: 'block',
      miniGuideDisplay: 'block',
      miniEntries: [],
      sections: [
        {
          tag: 'ytd-guide-section-renderer',
          display: 'block',
          items: [
            { tag: 'ytd-guide-entry-renderer', display: 'block', href: '/' },
            { tag: 'ytd-guide-entry-renderer', display: 'block', href: '/feed/trending' },
          ],
        },
      ],
      footerDisplay: 'block',
    };
    const baseline = makeSidebarSnapshot(plainSidebar);
    const active = makeSidebarSnapshot(plainSidebar);
    const res = evaluateYouTubeCase({
      routeId: 'home',
      presetId: 'sidebar-you-subs',
      settings: {},
      baselineSnapshot: baseline,
      activeSnapshot: active,
      domMetrics: { sidebarVisibleCount: 2 },
      baselineDomMetrics: { sidebarVisibleCount: 2 },
    });
    const get = (id) => res.checks.find((c) => c.id === id);
    assert.equal(get('sidebar_your_videos_hidden').status, 'skip');
    assert.equal(get('sidebar_your_channel_hidden').status, 'skip');
    assert.equal(get('sidebar_signin_promo_hidden').status, 'skip');
    assert.equal(get('sidebar_youtube_panel_without_explore').status, 'pass');
    assert.equal(res.status, 'pass');
  });

  function makeSearchSnapshot(search, overrides = {}) {
    const baseDom = makeSnapshot().dom;
    return makeSnapshot({ ...overrides, dom: { ...baseDom, search } });
  }

  const SEARCH_ZEN_ATTRS = [
    'data-zm-site=youtube',
    'data-zm-yt_search_hideshorts=true',
    'data-zm-yt_search_hidepeoplealsosearchfor=true',
    'data-zm-yt_search_hideaisummaries=true',
    'data-zm-yt_search_hidewatchedprogress=true',
  ];

  it('passes search_ai_summaries_hidden, search_chapters_preserved, and search_watched_progress_hidden under search-zen', () => {
    const search = {
      gridShelves: [{ display: 'block', hasShortsLink: true }],
      reelShelfCount: 0,
      refinementCards: [{ display: 'block' }],
      aiSummaryCount: 2,
      aiSummaryVisible: true,
      chaptersCount: 3,
      chaptersVisible: true,
      watchedProgressVisible: true,
    };
    const baseline = makeSearchSnapshot(search);
    const active = makeSearchSnapshot(
      {
        ...search,
        gridShelves: search.gridShelves.map((s) => ({ ...s, display: 'none' })),
        refinementCards: search.refinementCards.map((c) => ({ ...c, display: 'none' })),
        aiSummaryVisible: false,
        chaptersVisible: true,
        watchedProgressVisible: false,
      },
      { htmlAttributes: SEARCH_ZEN_ATTRS }
    );

    const res = evaluateYouTubeCase({
      routeId: 'search',
      presetId: 'search-zen',
      settings: YOUTUBE_PRESETS['search-zen'].settings,
      baselineSnapshot: baseline,
      activeSnapshot: active,
      pageErrors: [],
      domMetrics: { searchResultCount: 5 },
    });

    assert.equal(res.status, 'pass');
    assert.equal(res.checks.find((c) => c.id === 'search_ai_summaries_hidden')?.status, 'pass');
    assert.equal(res.checks.find((c) => c.id === 'search_chapters_preserved')?.status, 'pass');
    assert.equal(res.checks.find((c) => c.id === 'search_watched_progress_hidden')?.status, 'pass');
    assert.equal(res.checks.find((c) => c.id === 'search_shorts_hidden')?.status, 'pass');
    assert.equal(res.checks.find((c) => c.id === 'search_refinement_hidden')?.status, 'pass');
    assert.equal(res.checks.find((c) => c.id === 'search_results_preserved')?.status, 'pass');
  });

  it('fails search_chapters_preserved when hideAiSummaries accidentally hides search chapters, and verifies search-chapters preset', () => {
    const search = {
      gridShelves: [],
      reelShelfCount: 0,
      refinementCards: [],
      aiSummaryCount: 1,
      aiSummaryVisible: true,
      chaptersCount: 2,
      chaptersVisible: true,
      watchedProgressVisible: true,
    };
    const baseline = makeSearchSnapshot(search);
    const brokenActive = makeSearchSnapshot(
      { ...search, aiSummaryVisible: false, chaptersVisible: false, watchedProgressVisible: true },
      { htmlAttributes: SEARCH_ZEN_ATTRS }
    );

    const failRes = evaluateYouTubeCase({
      routeId: 'search',
      presetId: 'search-zen',
      settings: YOUTUBE_PRESETS['search-zen'].settings,
      baselineSnapshot: baseline,
      activeSnapshot: brokenActive,
      pageErrors: [],
      domMetrics: { searchResultCount: 5 },
    });
    assert.equal(failRes.status, 'fail');
    assert.equal(failRes.checks.find((c) => c.id === 'search_chapters_preserved')?.status, 'fail');
    assert.equal(failRes.checks.find((c) => c.id === 'search_watched_progress_hidden')?.status, 'fail');

    const chaptersPassActive = makeSearchSnapshot(
      { ...search, aiSummaryVisible: true, chaptersVisible: false },
      { htmlAttributes: ['data-zm-site=youtube', 'data-zm-yt_search_hidechapters=true'] }
    );
    const chaptersRes = evaluateYouTubeCase({
      routeId: 'search',
      presetId: 'search-chapters',
      settings: YOUTUBE_PRESETS['search-chapters'].settings,
      baselineSnapshot: baseline,
      activeSnapshot: chaptersPassActive,
      pageErrors: [],
      domMetrics: { searchResultCount: 5 },
    });
    assert.equal(chaptersRes.status, 'pass');
    assert.equal(chaptersRes.checks.find((c) => c.id === 'search_chapters_hidden')?.status, 'pass');
    assert.equal(chaptersRes.checks.find((c) => c.id === 'search_ai_summaries_preserved')?.status, 'pass');
  });

  it('fails search_ai_summaries_hidden when an AI summary remains visible', () => {
    const search = {
      gridShelves: [],
      reelShelfCount: 0,
      refinementCards: [],
      aiSummaryCount: 1,
      aiSummaryVisible: true,
    };
    const baseline = makeSearchSnapshot(search);
    const active = makeSearchSnapshot(search, { htmlAttributes: SEARCH_ZEN_ATTRS });

    const res = evaluateYouTubeCase({
      routeId: 'search',
      presetId: 'search-zen',
      settings: YOUTUBE_PRESETS['search-zen'].settings,
      baselineSnapshot: baseline,
      activeSnapshot: active,
      pageErrors: [],
      domMetrics: { searchResultCount: 5 },
    });

    assert.equal(res.status, 'fail');
    assert.equal(
      res.checks.find((c) => c.id === 'search_ai_summaries_hidden')?.status,
      'fail'
    );
  });

  it('skips search_ai_summaries_hidden when no AI summary is visible in baseline', () => {
    const search = {
      gridShelves: [],
      reelShelfCount: 0,
      refinementCards: [],
      aiSummaryCount: 0,
      aiSummaryVisible: false,
    };
    const baseline = makeSearchSnapshot(search);
    const active = makeSearchSnapshot(search, { htmlAttributes: SEARCH_ZEN_ATTRS });

    const res = evaluateYouTubeCase({
      routeId: 'search',
      presetId: 'search-zen',
      settings: YOUTUBE_PRESETS['search-zen'].settings,
      baselineSnapshot: baseline,
      activeSnapshot: active,
      pageErrors: [],
      domMetrics: { searchResultCount: 5 },
    });

    assert.equal(res.status, 'pass');
    assert.equal(
      res.checks.find((c) => c.id === 'search_ai_summaries_hidden')?.status,
      'skip'
    );
  });

  function makeWatchSnapshot(watch, overrides = {}) {
    const baseDom = makeSnapshot().dom;
    return makeSnapshot({ ...overrides, dom: { ...baseDom, watch } });
  }

  const WATCH_ZEN_ATTRS = [
    'data-zm-site=youtube',
    'data-zm-yt_video_hidetitle=true',
    'data-zm-yt_video_hidesubscriberscount=true',
    'data-zm-yt_video_hidejoinbutton=true',
    'data-zm-yt_video_hidesubscribebutton=true',
    'data-zm-yt_video_hidelikesdislikesbutton=true',
    'data-zm-yt_video_hidesharebutton=true',
    'data-zm-yt_video_hideaskbutton=true',
    'data-zm-yt_video_hidesavebutton=true',
    'data-zm-yt_video_hidedescription=true',
    'data-zm-yt_video_hidestore=true',
    'data-zm-yt_video_hidecomments=true',
    'data-zm-yt_video_hideadpanel=true',
    'data-zm-yt_video_hidesuggestedvideostabs=true',
    'data-zm-yt_video_hidesuggestedvideos=true',
    'data-zm-yt_video_hideambientmode=true',
    'data-zm-yt_video_hidemostreplayed=true',
    'data-zm-yt_video_hideautoplaytoggle=true',
    'data-zm-yt_video_hidechapters=true',
    'data-zm-yt_video_hidecommentinput=true',
    'data-zm-yt_video_hidepaidpromotion=true',
    'data-zm-yt_video_hidewatchedprogress=true',
  ];

  const WATCH_BASELINE = {
    titleDisplay: 'block',
    subCountDisplay: 'block',
    sponsorDisplay: 'block',
    subBtnDisplay: 'block',
    likeDislikeDisplay: 'block',
    descDisplay: 'block',
    commentsDisplay: 'block',
    secondaryResultsDisplay: 'block',
    shopButtonDisplay: 'inline-block',
    watchedProgressVisible: true,
    actionButtons: [
      {
        parent: 'top-level-buttons-computed',
        tag: 'yt-button-view-model',
        id: null,
        display: 'block',
        svg: 'M10 3.158V7.51c-5.428.22',
      },
      {
        parent: 'flexible-item-buttons',
        tag: 'yt-button-view-model',
        id: null,
        display: 'inline-block',
        svg: 'M19 2H5a2 2 0 00-2 2v16.',
      },
      {
        parent: 'ytd-menu-renderer',
        tag: 'yt-button-shape',
        id: 'button-shape',
        display: 'flex',
        svg: 'M6 10a2 2 0 100 4 2 2 0 ',
      },
    ],
    engagementPanels: [],
    secondaryAds: [],
    secondaryChips: [
      { tag: 'yt-related-chip-cloud-renderer', display: 'block' },
      { tag: 'ytd-feed-filter-chip-bar-renderer', display: 'block' },
    ],
    playerUi: {
      cinematicsDisplay: 'none',
      autoplayDisplay: 'block',
      chaptersDisplay: 'block',
      heatMapDisplay: 'block',
      paidPromoDisplay: 'none',
      commentInputDisplay: 'block',
    },
  };

  function fullyZenWatch(watch) {
    return {
      ...watch,
      titleDisplay: 'none',
      subCountDisplay: 'none',
      sponsorDisplay: 'none',
      subBtnDisplay: 'none',
      likeDislikeDisplay: 'none',
      descDisplay: 'none',
      commentsDisplay: 'none',
      secondaryResultsDisplay: 'none',
      shopButtonDisplay: 'none',
      watchedProgressVisible: false,
      // Keep untoggled overflow menu visible to verify watch_action_buttons_hidden ignores untoggled buttons.
      actionButtons: watch.actionButtons.map((b) =>
        b.parent === 'ytd-menu-renderer' ? b : { ...b, display: 'none' }
      ),
      secondaryChips: watch.secondaryChips.map((c) => ({ ...c, display: 'none' })),
      playerUi: Object.fromEntries(
        Object.keys(watch.playerUi).map((k) => [k, 'none'])
      ),
    };
  }

  it('passes all watch-zen checks including metadata, action buttons, suggested tabs, and player UI', () => {
    const baseline = makeWatchSnapshot(WATCH_BASELINE);
    const active = makeWatchSnapshot(fullyZenWatch(WATCH_BASELINE), {
      htmlAttributes: WATCH_ZEN_ATTRS,
    });

    const res = evaluateYouTubeCase({
      routeId: 'watch',
      presetId: 'watch-zen',
      settings: YOUTUBE_PRESETS['watch-zen'].settings,
      baselineSnapshot: baseline,
      activeSnapshot: active,
      pageErrors: [],
      domMetrics: { playerVisible: true },
    });

    assert.equal(res.status, 'pass');
    for (const id of [
      'watch_comments_hidden',
      'watch_suggested_hidden',
      'watch_join_hidden',
      'watch_player_preserved',
      'watch_metadata_hidden',
      'watch_action_buttons_hidden',
      'watch_suggested_tabs_hidden',
      'watch_player_ui_hidden',
      'watch_shop_button_hidden',
      'watch_watched_progress_hidden',
    ]) {
      assert.equal(res.checks.find((c) => c.id === id)?.status, 'pass', `${id} should pass`);
    }
  });

  it('fails watch metadata, action buttons, suggested tabs, and player UI when any remain visible', () => {
    const baseline = makeWatchSnapshot(WATCH_BASELINE);
    const zen = fullyZenWatch(WATCH_BASELINE);
    // Leak: title, first action button, first suggested chip, and autoplay toggle stay visible.
    const active = makeWatchSnapshot(
      {
        ...zen,
        titleDisplay: 'block',
        actionButtons: zen.actionButtons.map((b, idx) =>
          idx === 0 ? { ...b, display: 'block' } : b
        ),
        secondaryChips: zen.secondaryChips.map((c, idx) =>
          idx === 0 ? { ...c, display: 'block' } : c
        ),
        playerUi: { ...zen.playerUi, autoplayDisplay: 'block' },
      },
      { htmlAttributes: WATCH_ZEN_ATTRS }
    );

    const res = evaluateYouTubeCase({
      routeId: 'watch',
      presetId: 'watch-zen',
      settings: YOUTUBE_PRESETS['watch-zen'].settings,
      baselineSnapshot: baseline,
      activeSnapshot: active,
      pageErrors: [],
      domMetrics: { playerVisible: true },
    });

    assert.equal(res.status, 'fail');
    assert.equal(
      res.checks.find((c) => c.id === 'watch_metadata_hidden')?.status,
      'fail'
    );
    assert.equal(
      res.checks.find((c) => c.id === 'watch_action_buttons_hidden')?.status,
      'fail'
    );
    assert.equal(
      res.checks.find((c) => c.id === 'watch_suggested_tabs_hidden')?.status,
      'fail'
    );
    assert.equal(
      res.checks.find((c) => c.id === 'watch_player_ui_hidden')?.status,
      'fail'
    );
  });

  it('fails watch_shop_button_hidden and watch_watched_progress_hidden when Shop button or watched progress remains visible', () => {
    const baseline = makeWatchSnapshot(WATCH_BASELINE);
    const zen = fullyZenWatch(WATCH_BASELINE);
    const active = makeWatchSnapshot(
      { ...zen, shopButtonDisplay: 'inline-block', watchedProgressVisible: true },
      { htmlAttributes: WATCH_ZEN_ATTRS }
    );
    const res = evaluateYouTubeCase({
      routeId: 'watch',
      presetId: 'watch-zen',
      settings: YOUTUBE_PRESETS['watch-zen'].settings,
      baselineSnapshot: baseline,
      activeSnapshot: active,
      pageErrors: [],
      domMetrics: { playerVisible: true },
    });
    assert.equal(res.status, 'fail');
    assert.equal(res.checks.find((c) => c.id === 'watch_shop_button_hidden')?.status, 'fail');
    assert.equal(res.checks.find((c) => c.id === 'watch_watched_progress_hidden')?.status, 'fail');
  });

  it('evaluates subscriptions-zen and channel-zen watched progress and grid column assertions', () => {
    const subsBase = makeSnapshot({
      dom: {
        ...makeSnapshot().dom,
        subscriptions: {
          gridItemsPerRowVar: '3',
          richItemCount: 12,
          watchedProgressVisible: true,
          sections: [],
        },
      },
    });
    const subsActivePass = makeSnapshot({
      htmlAttributes: [
        'data-zm-site=youtube',
        'data-zm-yt_subscriptions_hideshorts=true',
        'data-zm-yt_subscriptions_hidemostrelevant=true',
        'data-zm-yt_subscriptions_hidewatchedprogress=true',
        'data-zm-yt_subscriptions_videosperrow=5',
      ],
      dom: {
        ...subsBase.dom,
        subscriptions: {
          gridItemsPerRowVar: '5',
          richItemCount: 12,
          watchedProgressVisible: false,
          sections: [],
        },
      },
    });
    const subsPass = evaluateYouTubeCase({
      routeId: 'subscriptions',
      presetId: 'subscriptions-zen',
      settings: YOUTUBE_PRESETS['subscriptions-zen'].settings,
      baselineSnapshot: subsBase,
      activeSnapshot: subsActivePass,
      pageErrors: [],
    });
    assert.equal(subsPass.status, 'pass');
    assert.equal(subsPass.checks.find((c) => c.id === 'subscriptions_watched_progress_hidden')?.status, 'pass');
    assert.equal(subsPass.checks.find((c) => c.id === 'subscriptions_grid_columns')?.status, 'pass');

    const chanBase = makeSnapshot({
      dom: {
        ...makeSnapshot().dom,
        channel: {
          gridItemsPerRowVar: '3',
          richItemCount: 12,
          watchedProgressVisible: true,
        },
      },
    });
    const chanActivePass = makeSnapshot({
      htmlAttributes: [
        'data-zm-site=youtube',
        'data-zm-yt_channel_hidewatchedprogress=true',
        'data-zm-yt_channel_videosperrow=5',
      ],
      dom: {
        ...chanBase.dom,
        channel: {
          gridItemsPerRowVar: '5',
          richItemCount: 12,
          watchedProgressVisible: false,
        },
      },
    });
    const chanPass = evaluateYouTubeCase({
      routeId: 'channel',
      presetId: 'channel-zen',
      settings: YOUTUBE_PRESETS['channel-zen'].settings,
      baselineSnapshot: chanBase,
      activeSnapshot: chanActivePass,
      pageErrors: [],
    });
    assert.equal(chanPass.status, 'pass');
    assert.equal(chanPass.checks.find((c) => c.id === 'channel_watched_progress_hidden')?.status, 'pass');
    assert.equal(chanPass.checks.find((c) => c.id === 'channel_grid_columns')?.status, 'pass');

    const chanFail = evaluateYouTubeCase({
      routeId: 'channel',
      presetId: 'channel-zen',
      settings: YOUTUBE_PRESETS['channel-zen'].settings,
      baselineSnapshot: chanBase,
      activeSnapshot: makeSnapshot({
        htmlAttributes: chanActivePass.htmlAttributes,
        dom: chanBase.dom,
      }),
      pageErrors: [],
    });
    assert.equal(chanFail.status, 'fail');
    assert.equal(chanFail.checks.find((c) => c.id === 'channel_watched_progress_hidden')?.status, 'fail');
    assert.equal(chanFail.checks.find((c) => c.id === 'channel_grid_columns')?.status, 'fail');
  });

  it('maps videosPerRowAuto viewport widths to responsive column counts', () => {
    assert.equal(expectedAutoVideosPerRow(599), 1);
    assert.equal(expectedAutoVideosPerRow(600), 2);
    assert.equal(expectedAutoVideosPerRow(949), 2);
    assert.equal(expectedAutoVideosPerRow(950), 3);
    assert.equal(expectedAutoVideosPerRow(1299), 3);
    assert.equal(expectedAutoVideosPerRow(1300), 4);
    assert.equal(expectedAutoVideosPerRow(1649), 4);
    assert.equal(expectedAutoVideosPerRow(1650), 5);
    assert.equal(expectedAutoVideosPerRow(1999), 5);
    assert.equal(expectedAutoVideosPerRow(2000), 6);
    assert.equal(expectedAutoVideosPerRow(3840), 6);
    assert.equal(expectedAutoVideosPerRow(0), null);
    assert.equal(expectedAutoVideosPerRow(-1), null);
    assert.equal(expectedAutoVideosPerRow(null), null);
    assert.equal(expectedAutoVideosPerRow(undefined), null);
    assert.equal(expectedAutoVideosPerRow('1440'), null);
    assert.equal(expectedAutoVideosPerRow(NaN), null);
    assert.equal(expectedAutoVideosPerRow(Infinity), null);
  });

  it('validates videosPerRowAuto grid columns against the active viewport width', () => {
    const homeBase = makeSnapshot();
    const autoSettings = {
      yt_home_videosPerRowAuto: true,
      yt_home_videosPerRow: '5',
    };
    const runHome = (viewport, cols) =>
      evaluateYouTubeCase({
        routeId: 'home',
        presetId: 'home-zen',
        settings: autoSettings,
        baselineSnapshot: homeBase,
        activeSnapshot: makeSnapshot({
          viewport,
          dom: {
            ...homeBase.dom,
            home: { ...homeBase.dom.home, gridItemsPerRowVar: cols },
          },
        }),
        pageErrors: [],
      });

    const pass = runHome({ w: 1440 }, '4');
    const passCheck = pass.checks.find((c) => c.id === 'home_grid_columns');
    assert.equal(passCheck.status, 'pass');
    assert.equal(passCheck.detail, '--ytd-rich-grid-items-per-row (auto): expected 4, got 4');

    const fail = runHome({ w: 1440 }, '3');
    assert.equal(
      fail.checks.find((c) => c.id === 'home_grid_columns')?.status,
      'fail'
    );

    const noViewport = runHome(undefined, '4');
    const skipCheck = noViewport.checks.find((c) => c.id === 'home_grid_columns');
    assert.equal(skipCheck.status, 'skip');
    assert.equal(skipCheck.detail, 'Viewport width unavailable for videosPerRowAuto check');

    // Subscriptions and Channel share the same auto-validation path.
    const subsBase = makeSnapshot({
      dom: {
        ...makeSnapshot().dom,
        subscriptions: {
          gridItemsPerRowVar: '3',
          richItemCount: 12,
          sections: [],
        },
      },
    });
    const subsPass = evaluateYouTubeCase({
      routeId: 'subscriptions',
      presetId: 'subscriptions-zen',
      settings: { yt_subscriptions_videosPerRowAuto: true },
      baselineSnapshot: subsBase,
      activeSnapshot: makeSnapshot({
        viewport: { w: 950 },
        dom: {
          ...subsBase.dom,
          subscriptions: { ...subsBase.dom.subscriptions, gridItemsPerRowVar: '3' },
        },
      }),
      pageErrors: [],
    });
    assert.equal(
      subsPass.checks.find((c) => c.id === 'subscriptions_grid_columns')?.status,
      'pass'
    );

    const chanBase = makeSnapshot({
      dom: {
        ...makeSnapshot().dom,
        channel: { gridItemsPerRowVar: '3', richItemCount: 12 },
      },
    });
    const chanFail = evaluateYouTubeCase({
      routeId: 'channel',
      presetId: 'channel-zen',
      settings: { yt_channel_videosPerRowAuto: true },
      baselineSnapshot: chanBase,
      activeSnapshot: makeSnapshot({
        viewport: { w: 2000 },
        dom: {
          ...chanBase.dom,
          channel: { ...chanBase.dom.channel, gridItemsPerRowVar: '5' },
        },
      }),
      pageErrors: [],
    });
    assert.equal(
      chanFail.checks.find((c) => c.id === 'channel_grid_columns')?.status,
      'fail'
    );
  });

  it('passes channel bleed checks when home rules leave the channel page untouched', () => {
    const base = makeSnapshot({
      dom: {
        ...makeSnapshot().dom,
        channel: {
          gridItemsPerRowVar: '3',
          richItemCount: 12,
          watchedProgressVisible: true,
        },
      },
    });
    const settings = {
      yt_home_hideWatchedProgress: true,
      yt_home_videosPerRow: '5',
    };
    const active = makeSnapshot({
      htmlAttributes: [
        'data-zm-site=youtube',
        'data-zm-yt_home_hidewatchedprogress=true',
        'data-zm-yt_home_videosperrow=5',
      ],
      dom: {
        ...base.dom,
        channel: {
          gridItemsPerRowVar: '3',
          richItemCount: 12,
          watchedProgressVisible: true,
        },
      },
    });

    const res = evaluateYouTubeCase({
      routeId: 'channel',
      presetId: 'home-zen',
      settings,
      baselineSnapshot: base,
      activeSnapshot: active,
      pageErrors: [],
      domMetrics: { channelContentsVisible: true },
    });

    assert.equal(res.status, 'pass');
    assert.equal(
      res.checks.find((c) => c.id === 'channel_watched_progress_not_affected_by_home_rules')
        ?.status,
      'pass'
    );
    assert.equal(
      res.checks.find((c) => c.id === 'channel_grid_columns_not_affected_by_home_rules')?.status,
      'pass'
    );
  });

  it('fails channel bleed checks when home rules hide progress or mutate grid columns', () => {
    const base = makeSnapshot({
      dom: {
        ...makeSnapshot().dom,
        channel: {
          gridItemsPerRowVar: '3',
          richItemCount: 12,
          watchedProgressVisible: true,
        },
      },
    });
    const settings = {
      yt_home_hideWatchedProgress: true,
      yt_home_videosPerRowAuto: true,
    };

    const progressLeak = evaluateYouTubeCase({
      routeId: 'channel',
      presetId: 'home-zen',
      settings,
      baselineSnapshot: base,
      activeSnapshot: makeSnapshot({
        htmlAttributes: [
          'data-zm-site=youtube',
          'data-zm-yt_home_hidewatchedprogress=true',
          'data-zm-yt_home_videosperrowauto=true',
        ],
        dom: {
          ...base.dom,
          channel: {
            gridItemsPerRowVar: '3',
            richItemCount: 12,
            watchedProgressVisible: false,
          },
        },
      }),
      pageErrors: [],
      domMetrics: { channelContentsVisible: true },
    });
    assert.equal(
      progressLeak.checks.find(
        (c) => c.id === 'channel_watched_progress_not_affected_by_home_rules'
      )?.status,
      'fail'
    );

    const gridLeak = evaluateYouTubeCase({
      routeId: 'channel',
      presetId: 'home-zen',
      settings,
      baselineSnapshot: base,
      activeSnapshot: makeSnapshot({
        htmlAttributes: [
          'data-zm-site=youtube',
          'data-zm-yt_home_hidewatchedprogress=true',
          'data-zm-yt_home_videosperrowauto=true',
        ],
        dom: {
          ...base.dom,
          channel: {
            gridItemsPerRowVar: '5',
            richItemCount: 12,
            watchedProgressVisible: true,
          },
        },
      }),
      pageErrors: [],
      domMetrics: { channelContentsVisible: true },
    });
    const gridCheck = gridLeak.checks.find(
      (c) => c.id === 'channel_grid_columns_not_affected_by_home_rules'
    );
    assert.equal(gridCheck.status, 'fail');
    assert.equal(gridCheck.detail, 'channel gridItemsPerRowVar: 3 -> 5');
  });

  it('skips channel bleed checks without a comparable baseline channel grid', () => {
    const bareBase = makeSnapshot();
    const settings = {
      yt_home_hideWatchedProgress: true,
      yt_home_videosPerRow: '5',
    };

    const noGrid = evaluateYouTubeCase({
      routeId: 'channel',
      presetId: 'home-zen',
      settings,
      baselineSnapshot: bareBase,
      activeSnapshot: makeSnapshot(),
      pageErrors: [],
      domMetrics: { channelContentsVisible: true },
    });
    for (const id of [
      'channel_watched_progress_not_affected_by_home_rules',
      'channel_grid_columns_not_affected_by_home_rules',
    ]) {
      assert.equal(noGrid.checks.find((c) => c.id === id)?.status, 'skip', `${id} should skip`);
    }

    const homeRowsOff = evaluateYouTubeCase({
      routeId: 'channel',
      presetId: 'home-zen',
      settings: {},
      baselineSnapshot: bareBase,
      activeSnapshot: makeSnapshot(),
      pageErrors: [],
      domMetrics: { channelContentsVisible: true },
    });
    assert.equal(
      homeRowsOff.checks.find(
        (c) => c.id === 'channel_watched_progress_not_affected_by_home_rules'
      )?.status,
      'skip'
    );
    assert.equal(
      homeRowsOff.checks.find(
        (c) => c.id === 'channel_grid_columns_not_affected_by_home_rules'
      )?.status,
      'skip'
    );
  });

  it('skips the new watch checks when nothing is visible in baseline', () => {
    const emptyWatch = {
      titleDisplay: null,
      subCountDisplay: null,
      sponsorDisplay: null,
      subBtnDisplay: null,
      likeDislikeDisplay: null,
      descDisplay: null,
      commentsDisplay: null,
      secondaryResultsDisplay: null,
      actionButtons: [],
      engagementPanels: [],
      secondaryAds: [],
      secondaryChips: [],
      playerUi: {
        cinematicsDisplay: 'none',
        autoplayDisplay: 'none',
        chaptersDisplay: 'none',
        heatMapDisplay: 'none',
        paidPromoDisplay: 'none',
        commentInputDisplay: 'none',
      },
    };
    const baseline = makeWatchSnapshot(emptyWatch);
    const active = makeWatchSnapshot(emptyWatch, { htmlAttributes: WATCH_ZEN_ATTRS });

    const res = evaluateYouTubeCase({
      routeId: 'watch',
      presetId: 'watch-zen',
      settings: YOUTUBE_PRESETS['watch-zen'].settings,
      baselineSnapshot: baseline,
      activeSnapshot: active,
      pageErrors: [],
      domMetrics: { playerVisible: true },
    });

    assert.equal(res.status, 'pass');
    for (const id of [
      'watch_metadata_hidden',
      'watch_action_buttons_hidden',
      'watch_suggested_tabs_hidden',
      'watch_player_ui_hidden',
      'watch_shop_button_hidden',
      'watch_watched_progress_hidden',
    ]) {
      assert.equal(res.checks.find((c) => c.id === id)?.status, 'skip', `${id} should skip`);
    }
  });

  it('diffs layout fingerprints across sessions to surface A/B sidebar differences', () => {
    const classicSnap = makeSnapshot();
    const unifiedSnap = makeSnapshot({
      dom: {
        ...makeSnapshot().dom,
        sidebar: {
          drawerOpened: true,
          drawerDisplay: 'block',
          footerDisplay: 'block',
          sections: [
            {
              tag: 'ytd-guide-section-renderer',
              display: 'block',
              items: [
                { tag: 'ytd-guide-entry-renderer', display: 'block', href: '/' },
                { tag: 'collapsible', display: 'block', entryCount: 3, entries: [] },
              ],
            },
          ],
        },
      },
    });

    const diffs = diffSessionSnapshots([
      { sessionKey: 'chrome:guest', routeId: 'home', presetId: 'baseline', snapshot: classicSnap },
      { sessionKey: 'firefox:premium', routeId: 'home', presetId: 'baseline', snapshot: unifiedSnap },
    ]);

    assert.equal(diffs.length, 1);
    assert.equal(diffs[0].routeId, 'home');
    assert.equal(diffs[0].presetId, 'baseline');
    assert.ok(diffs[0].differences.some((d) => d.field === 'sidebarLayout'));
  });
});

describe('youtube assertion helpers: createKeyedMatcher', () => {
  const keyFn = (item) => item.key;

  it('pairs base items with active items sharing a key, in arrival order', () => {
    const active = [
      { key: 'a', id: 1 },
      { key: 'b', id: 2 },
      { key: 'a', id: 3 },
    ];
    const match = createKeyedMatcher(active, keyFn);
    const base = [{ key: 'a' }, { key: 'b' }, { key: 'a' }];
    assert.deepEqual(base.map(match), [
      { key: 'a', id: 1 },
      { key: 'b', id: 2 },
      { key: 'a', id: 3 },
    ]);
  });

  it('never double-consumes an active item when duplicate keys are exhausted', () => {
    const active = [{ key: 'a', id: 1 }];
    const match = createKeyedMatcher(active, keyFn);
    assert.deepEqual(match({ key: 'a' }), { key: 'a', id: 1 });
    assert.equal(match({ key: 'a' }), undefined);
    // A different key must not steal the exhausted group's slot.
    assert.equal(match({ key: 'b' }), undefined);
  });

  it('returns undefined for keys missing from the active snapshot', () => {
    const match = createKeyedMatcher([{ key: 'a', id: 1 }], keyFn);
    assert.equal(match({ key: 'missing' }), undefined);
  });

  it('tolerates null or empty active collections', () => {
    assert.equal(createKeyedMatcher(null, keyFn)({ key: 'a' }), undefined);
    assert.equal(createKeyedMatcher([], keyFn)({ key: 'a' }), undefined);
  });

  it('keeps separate matchers independent (no shared consumption state)', () => {
    const active = [{ key: 'a', id: 1 }];
    const first = createKeyedMatcher(active, keyFn);
    const second = createKeyedMatcher(active, keyFn);
    assert.deepEqual(first({ key: 'a' }), { key: 'a', id: 1 });
    assert.equal(first({ key: 'a' }), undefined);
    assert.deepEqual(second({ key: 'a' }), { key: 'a', id: 1 });
  });

  it('preserves multiset order when interleaved keys are consumed out of sequence', () => {
    const active = [
      { key: 'x', id: 'x1' },
      { key: 'y', id: 'y1' },
      { key: 'x', id: 'x2' },
    ];
    const match = createKeyedMatcher(active, keyFn);
    // Consuming 'y' first must not shift which 'x' pairs come next.
    assert.deepEqual(match({ key: 'y' }), { key: 'y', id: 'y1' });
    assert.deepEqual(match({ key: 'x' }), { key: 'x', id: 'x1' });
    assert.deepEqual(match({ key: 'x' }), { key: 'x', id: 'x2' });
  });
});

describe('html matrix report generation', () => {
  let tmpReportRoot;

  beforeEach(() => {
    tmpReportRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'zm-report-test-'));
  });

  afterEach(() => {
    fs.rmSync(tmpReportRoot, { recursive: true, force: true });
  });

  it('writes index.html, results.json, escapes dynamic content, and updates latest symlink', () => {
    const runDir = path.join(tmpReportRoot, '2026-12-20T09-30-00Z');
    fs.mkdirSync(runDir, { recursive: true });

    const out = writeMatrixReport({
      reportsRoot: tmpReportRoot,
      runDir,
      startedAt: '2026-12-20T09:30:00.000Z',
      sessions: [
        { browser: 'chrome', profile: 'guest' },
        { browser: 'firefox', profile: 'free-user' },
      ],
      cases: [
        {
          sessionKey: 'chrome:guest',
          browser: 'chrome',
          profile: 'guest',
          routeId: 'home',
          presetId: 'baseline',
          status: 'pass',
          screenshotRelPath: 'screenshots/chrome__guest__home__baseline.png',
          checks: [{ id: 'extension_loaded', status: 'pass', detail: 'OK <script>alert(1)</script>' }],
          snapshot: { schema: 'zenmode-debug/v1', site: 'youtube', pathname: '/' },
        },
        {
          sessionKey: 'firefox:free-user',
          browser: 'firefox',
          profile: 'free-user',
          routeId: 'home',
          presetId: 'baseline',
          status: 'fail',
          screenshotRelPath: 'screenshots/firefox__free-user__home__baseline.png',
          checks: [{ id: 'sidebar_other_sections_preserved', status: 'fail', detail: '0 visible' }],
          snapshot: { schema: 'zenmode-debug/v1', site: 'youtube', pathname: '/' },
        },
      ],
      diffs: [
        {
          routeId: 'home',
          presetId: 'baseline',
          differences: [
            { field: 'sidebarLayout', values: { 'chrome:guest': 'classic', 'firefox:free-user': 'unified-collapsible' } },
          ],
        },
      ],
    });

    assert.ok(fs.existsSync(out.htmlPath));
    assert.ok(fs.existsSync(out.jsonPath));
    assert.equal(fs.realpathSync(path.join(tmpReportRoot, 'latest')), fs.realpathSync(runDir));

    const html = fs.readFileSync(out.htmlPath, 'utf8');
    assert.match(html, /chrome:guest/);
    assert.match(html, /firefox:free-user/);
    assert.match(html, /unified-collapsible/);
    assert.doesNotMatch(html, /<script>alert\(1\)<\/script>/);
    assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  });
});

describe('browser driver helpers', () => {
  it('builds a temporary test extension copy with bridge script without modifying repo manifest', () => {
    const repoRoot = path.resolve('.');
    const originalManifest = fs.readFileSync(path.join(repoRoot, 'manifest.json'), 'utf8');
    const built = buildTestExtensionDir({ repoRoot, token: 'tok123' });

    try {
      assert.notEqual(built.extDir, repoRoot);
      assert.ok(fs.existsSync(path.join(built.extDir, 'zm-test-bridge.js')));
      const patchedManifest = JSON.parse(
        fs.readFileSync(path.join(built.extDir, 'manifest.json'), 'utf8')
      );
      for (const cs of patchedManifest.content_scripts) {
        assert.equal(cs.js.at(-1), 'zm-test-bridge.js');
      }
      assert.equal(fs.readFileSync(path.join(repoRoot, 'manifest.json'), 'utf8'), originalManifest);
    } finally {
      built.cleanup();
    }
    assert.equal(fs.existsSync(built.extDir), false);
  });

  it('resolves explicit override binaries without requiring host-installed browsers', () => {
    const tmpBinDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zm-bin-test-'));
    try {
      const fakeChrome = path.join(tmpBinDir, 'fake-chrome');
      const fakeFirefox = path.join(tmpBinDir, 'fake-firefox');
      fs.writeFileSync(fakeChrome, '');
      fs.writeFileSync(fakeFirefox, '');
      assert.equal(
        resolveBrowserExecutable({ browser: 'chrome', overrideBin: fakeChrome }),
        fakeChrome
      );
      assert.equal(
        resolveBrowserExecutable({ browser: 'firefox', overrideBin: fakeFirefox }),
        fakeFirefox
      );
    } finally {
      fs.rmSync(tmpBinDir, { recursive: true, force: true });
    }
  });

  it('runs async tasks with bounded concurrency and preserves order', async () => {
    let active = 0;
    let maxActive = 0;
    const results = await runWithConcurrency([1, 2, 3, 4, 5], 2, async (n) => {
      active += 1;
      maxActive = Math.max(maxActive, active);
      await new Promise((r) => setTimeout(r, 15));
      active -= 1;
      return n * 10;
    });
    assert.equal(maxActive, 2);
    assert.deepEqual(results, [10, 20, 30, 40, 50]);
  });

  it('auto-detects Wayland and X11 display env vars when omitted by terminal runner', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zm-gui-env-'));
    const runtimeDir = path.join(tmpDir, 'runtime');
    const x11Dir = path.join(tmpDir, 'x11');
    fs.mkdirSync(runtimeDir, { recursive: true });
    fs.mkdirSync(x11Dir, { recursive: true });
    fs.writeFileSync(path.join(runtimeDir, 'wayland-1'), '');
    fs.writeFileSync(path.join(runtimeDir, 'wayland-1.lock'), '');
    fs.writeFileSync(path.join(x11Dir, 'X0'), '');
    fs.writeFileSync(path.join(x11Dir, 'X0_'), '');

    try {
      const detected = resolveGuiEnv({
        baseEnv: { PATH: '/usr/bin' },
        runtimeDir,
        x11Dir,
      });
      assert.equal(detected.XDG_RUNTIME_DIR, runtimeDir);
      assert.equal(detected.WAYLAND_DISPLAY, 'wayland-1');
      assert.equal(detected.DISPLAY, ':0');
      assert.equal(detected.MOZ_ENABLE_WAYLAND, '1');

      const preserved = resolveGuiEnv({
        baseEnv: { DISPLAY: ':99', WAYLAND_DISPLAY: 'wayland-9', XDG_RUNTIME_DIR: '/custom' },
        runtimeDir,
        x11Dir,
      });
      assert.equal(preserved.DISPLAY, ':99');
      assert.equal(preserved.WAYLAND_DISPLAY, 'wayland-9');
      assert.equal(preserved.XDG_RUNTIME_DIR, '/custom');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('builds Chromium and Firefox login launch args for single or multiple start URLs', () => {
    const chromeSingle = buildLoginBrowserArgs({
      browser: 'chromium',
      profileDir: '/tmp/prof-chrome',
      startUrl: 'https://www.twitch.tv/',
    });
    assert.deepEqual(chromeSingle, [
      '--user-data-dir=/tmp/prof-chrome',
      '--password-store=basic',
      '--ozone-platform-hint=auto',
      '--no-first-run',
      '--no-default-browser-check',
      'https://www.twitch.tv/',
    ]);

    const chromeMulti = buildLoginBrowserArgs({
      browser: 'chrome',
      profileDir: '/tmp/prof-chrome',
      startUrls: ['https://www.twitch.tv/', 'https://www.bilibili.com/'],
    });
    assert.deepEqual(chromeMulti.slice(-2), [
      'https://www.twitch.tv/',
      'https://www.bilibili.com/',
    ]);

    const firefoxMulti = buildLoginBrowserArgs({
      browser: 'firefox',
      profileDir: '/tmp/prof-ff',
      startUrls: ['https://www.twitch.tv/', 'https://www.bilibili.com/'],
    });
    assert.deepEqual(firefoxMulti, [
      '-profile',
      '/tmp/prof-ff',
      '-no-remote',
      'https://www.twitch.tv/',
      'https://www.bilibili.com/',
    ]);
  });
});

describe('waitForYouTubeHydration openGuide race handling', () => {
  function createGuideSim(opts = {}) {
    const {
      drawerExists = true,
      drawerOpened = false,
      sections = 0,
      openOnGuideClick = false,
      autoOpenAfterMs = null,
    } = opts;
    const state = { drawerOpened, sections };
    const sim = {
      clicks: 0,
      state,
      openOnGuideClick,
      document() {
        const drawer = drawerExists
          ? { hasAttribute: (name) => name === 'opened' && state.drawerOpened }
          : null;
        return {
          documentElement: {
            getAttribute: (name) => (name === 'data-zm-site' ? 'youtube' : null),
          },
          querySelector: (sel) => {
            if (sel === 'tp-yt-app-drawer#guide') return drawer;
            if (sel.includes('#guide-button')) return { click() {} };
            if (sel === 'ytd-browse[page-subtype="home"]:not([hidden])') return {};
            if (sel === 'ytd-guide-renderer #sections > *') {
              return state.sections > 0 ? {} : null;
            }
            return null;
          },
          querySelectorAll: (sel) => {
            if (sel === 'ytd-guide-renderer #sections > *') {
              return Array.from({ length: state.sections }, () => ({}));
            }
            return [];
          },
        };
      },
    };
    if (autoOpenAfterMs !== null) {
      const timer = setTimeout(() => {
        state.drawerOpened = true;
        state.sections = Math.max(state.sections, 5);
      }, autoOpenAfterMs);
      timer.unref?.();
      sim.stop = () => clearTimeout(timer);
    }
    return sim;
  }

  function createMockPage(sim) {
    return {
      async waitForFunction(fn, opts = {}, ...args) {
        const deadline = Date.now() + (opts.timeout ?? 1000);
        for (;;) {
          globalThis.document = sim.document();
          let ok = false;
          try {
            ok = Boolean(fn(...args));
          } catch {
            ok = false;
          }
          if (ok) return;
          if (Date.now() >= deadline) throw new Error('waitForFunction timed out');
          await new Promise((resolve) => setTimeout(resolve, 10));
        }
      },
      async waitForSelector() {},
      async evaluate(fn, ...args) {
        if (String(fn).includes('requestAnimationFrame')) return undefined;
        globalThis.document = sim.document();
        return fn(...args);
      },
      async $(sel) {
        if (sel.includes('guide-button')) {
          return {
            click: async () => {
              sim.clicks += 1;
              if (sim.openOnGuideClick) {
                sim.state.drawerOpened = true;
                sim.state.sections = Math.max(sim.state.sections, 5);
              }
            },
          };
        }
        return null;
      },
    };
  }

  const homeRoute = {
    id: 'home',
    url: 'https://www.youtube.com/',
    readySelector: 'ytd-app',
    openGuide: true,
  };
  const fastOpts = { guideWaitMs: 60, guideRetryWaitMs: 60 };

  afterEach(() => {
    delete globalThis.document;
  });

  it('does not click the guide button when the persistent drawer is already opened', async () => {
    const sim = createGuideSim({ drawerOpened: true, sections: 3 });
    const page = createMockPage(sim);
    await waitForYouTubeHydration(page, homeRoute, fastOpts);
    assert.equal(sim.clicks, 0);
  });

  it('waits for sections to populate and skips the click when YouTube auto-opens the drawer late', async () => {
    const sim = createGuideSim({
      drawerOpened: false,
      sections: 0,
      autoOpenAfterMs: 30,
    });
    const page = createMockPage(sim);
    try {
      await waitForYouTubeHydration(page, homeRoute, fastOpts);
    } finally {
      sim.stop?.();
    }
    assert.equal(sim.clicks, 0);
    assert.equal(sim.state.drawerOpened, true);
  });

  it('clicks once when the drawer exists closed and opens after the click', async () => {
    const sim = createGuideSim({
      drawerOpened: false,
      sections: 0,
      openOnGuideClick: true,
    });
    const page = createMockPage(sim);
    await waitForYouTubeHydration(page, homeRoute, fastOpts);
    assert.equal(sim.clicks, 1);
    assert.equal(sim.state.drawerOpened, true);
  });

  it('caps retries at two extra clicks when the drawer never opens', async () => {
    const sim = createGuideSim({
      drawerOpened: false,
      sections: 0,
      openOnGuideClick: false,
    });
    const page = createMockPage(sim);
    await waitForYouTubeHydration(page, homeRoute, fastOpts);
    assert.equal(sim.clicks, 3);
  });

  it('breaks immediately when no guide drawer element exists', async () => {
    const sim = createGuideSim({ drawerExists: false, sections: 0 });
    const page = createMockPage(sim);
    await waitForYouTubeHydration(page, homeRoute, fastOpts);
    assert.equal(sim.clicks, 0);
  });
});

describe('live-matrix CLI argument parsing', () => {
  it('parses run options including comma-separated lists and boolean flags', () => {
    const parsed = parseCliArgs([
      'run',
      '--browser',
      'chrome,firefox',
      '--profile',
      'guest,acc1',
      '--route',
      'home,watch',
      '--concurrency',
      '6',
      '--headed',
      '--no-screenshots',
    ]);
    assert.equal(parsed.command, 'run');
    assert.deepEqual(parsed.browsers, ['chrome', 'firefox']);
    assert.deepEqual(parsed.profiles, ['guest', 'acc1']);
    assert.deepEqual(parsed.routes, ['home', 'watch']);
    assert.equal(parsed.concurrency, 6);
    assert.equal(parsed.headed, true);
    assert.equal(parsed.screenshots, false);
  });

  it('parses login command arguments and normalizes chromium alias', () => {
    const parsed = parseCliArgs([
      'login',
      '--browser',
      'chromium',
      '--profile',
      'premium',
      '--chromium-bin',
      '/usr/bin/chromium',
    ]);
    assert.equal(parsed.command, 'login');
    assert.deepEqual(parsed.browsers, ['chrome']);
    assert.deepEqual(parsed.profiles, ['premium']);
    assert.equal(parsed.chromeBin, '/usr/bin/chromium');
    assert.equal(parsed.url, 'https://www.youtube.com/');
    assert.deepEqual(parsed.urls, ['https://www.youtube.com/']);
  });

  it('resolves --site presets (single, comma-separated, and all) and repeatable --url for login', () => {
    const twitch = parseCliArgs([
      'login',
      '--browser',
      'chromium',
      '--profile',
      'acc1',
      '--site',
      'twitch',
    ]);
    assert.equal(twitch.url, 'https://www.twitch.tv/');
    assert.deepEqual(twitch.urls, ['https://www.twitch.tv/']);

    const both = parseCliArgs([
      'login',
      '--browser',
      'firefox',
      '--profile',
      'acc1',
      '--site',
      'twitch,bilibili',
    ]);
    assert.equal(both.url, 'https://www.twitch.tv/');
    assert.deepEqual(both.urls, ['https://www.twitch.tv/', 'https://www.bilibili.com/']);

    const all = parseCliArgs([
      'login',
      '--browser',
      'chromium',
      '--profile',
      'acc1',
      '--site',
      'all',
    ]);
    assert.deepEqual(all.urls, [
      'https://www.youtube.com/',
      'https://www.twitch.tv/',
      'https://www.bilibili.com/',
    ]);

    const multiUrl = parseCliArgs([
      'login',
      '--browser',
      'chromium',
      '--profile',
      'acc1',
      '--url',
      'https://www.twitch.tv/',
      '--url',
      'https://www.bilibili.com/',
    ]);
    assert.equal(multiUrl.url, 'https://www.twitch.tv/');
    assert.deepEqual(multiUrl.urls, ['https://www.twitch.tv/', 'https://www.bilibili.com/']);

    assert.throws(
      () => parseCliArgs(['login', '--browser', 'chromium', '--profile', 'acc1', '--site', 'vimeo']),
      /Unsupported login site/i
    );
  });
});






function makeBridgeRepoFixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zm-bridge-fixture-'));
  for (const item of ['core', 'sites', 'popup', 'icons']) {
    fs.mkdirSync(path.join(dir, item));
  }
  fs.writeFileSync(path.join(dir, 'core', 'content.js'), '// content\n');
  const manifest = {
    manifest_version: 3,
    name: 'ZenMode',
    version: '2.0',
    content_scripts: [{ js: ['core/content.js'], matches: ['*://*.youtube.com/*'] }],
  };
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2));
  return dir;
}

// Load the real generated bridge source from buildTestExtensionDir, then run it
// inside a vm with a minimal window/chrome/MessageChannel harness so the
// handshake + private-port protocol can be exercised without a browser.
function loadBridgeSource(token, allowedOrigins = null) {
  const repoRoot = makeBridgeRepoFixture();
  let built;
  try {
    built = buildTestExtensionDir({ repoRoot, token, allowedOrigins });
    return fs.readFileSync(path.join(built.extDir, 'zm-test-bridge.js'), 'utf8');
  } finally {
    if (built) built.cleanup();
    fs.rmSync(repoRoot, { recursive: true, force: true });
  }
}

function createBridgeSandbox(source, { origin = 'https://www.youtube.com' } = {}) {
  const listeners = [];
  const windowPostMessages = [];
  const fakeWindow = {
    location: { origin },
    postMessage(...args) {
      windowPostMessages.push(args);
    },
    addEventListener(type, fn, capture) {
      listeners.push({ type, fn, capture: Boolean(capture) });
    },
    removeEventListener(type, fn, capture) {
      const idx = listeners.findIndex(
        (l) => l.type === type && l.fn === fn && l.capture === Boolean(capture)
      );
      if (idx !== -1) listeners.splice(idx, 1);
    },
  };
  const storedSettings = [];
  const chrome = {
    storage: {
      local: {
        async set(value) {
          storedSettings.push(structuredClone(value));
        },
      },
    },
  };
  fakeWindow.ZenEngine = {
    siteKey: 'youtube',
    collectDebugSnapshot: async () => ({ schema: 'zenmode-debug/v1', site: 'youtube', count: 42 }),
  };

  const context = vm.createContext({
    window: fakeWindow,
    chrome,
    MessageChannel,
    URL,
    console,
  });
  vm.runInContext(source, context);

  return {
    fakeWindow,
    storedSettings,
    windowPostMessages,
    listenerCount: () => listeners.filter((l) => l.type === 'message').length,
    captureListenerCount: () => listeners.filter((l) => l.type === 'message' && l.capture).length,
    dispatch(event) {
      for (const listener of listeners.slice()) {
        if (listener.type === 'message') listener.fn(event);
      }
    },
  };
}

function collectPortMessages(port, ms = 30) {
  const messages = [];
  return new Promise((resolve) => {
    const handler = (event) => messages.push(event.data);
    port.addEventListener('message', handler);
    if (typeof port.start === 'function') port.start();
    setTimeout(() => {
      port.removeEventListener('message', handler);
      resolve(messages);
    }, ms);
  });
}

function waitForPortMessage(port, predicate, timeoutMs = 200) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      port.removeEventListener('message', onMsg);
      reject(new Error('Timed out waiting for MessagePort reply'));
    }, timeoutMs);
    function onMsg(event) {
      if (!predicate(event.data)) return;
      clearTimeout(timer);
      port.removeEventListener('message', onMsg);
      resolve(event.data);
    }
    port.addEventListener('message', onMsg);
    if (typeof port.start === 'function') port.start();
  });
}

function closeChannel(channel) {
  channel.port1.close();
  channel.port2.close();
}

describe('buildTestExtensionDir bridge guardrails', () => {
  it('rejects empty or missing tokens and invalid allowedOrigins', () => {
    const repoRoot = makeBridgeRepoFixture();
    try {
      assert.throws(() => buildTestExtensionDir({ repoRoot, token: '' }), /token/i);
      assert.throws(() => buildTestExtensionDir({ repoRoot, token: '   ' }), /token/i);
      assert.throws(() => buildTestExtensionDir({ repoRoot }), /token/i);
      assert.throws(() => buildTestExtensionDir({ repoRoot, token: 42 }), /token/i);
      assert.throws(
        () => buildTestExtensionDir({ repoRoot, token: 'tok', allowedOrigins: 'https://a.test' }),
        /allowedOrigins/i
      );
      assert.throws(
        () => buildTestExtensionDir({ repoRoot, token: 'tok', allowedOrigins: [''] }),
        /allowedOrigins/i
      );
    } finally {
      fs.rmSync(repoRoot, { recursive: true, force: true });
    }
  });

  it('refuses when zm-test-bridge.js already exists in the repo', () => {
    const repoRoot = makeBridgeRepoFixture();
    try {
      fs.writeFileSync(path.join(repoRoot, 'zm-test-bridge.js'), '// stray\n');
      assert.throws(
        () => buildTestExtensionDir({ repoRoot, token: 'tok' }),
        /ephemeral|zm-test-bridge/i
      );
    } finally {
      fs.rmSync(repoRoot, { recursive: true, force: true });
    }
  });

  it('refuses when the tracked manifest references zm-test-bridge.js', () => {
    const repoRoot = makeBridgeRepoFixture();
    try {
      const manifestPath = path.join(repoRoot, 'manifest.json');
      const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      manifest.content_scripts[0].js.push('zm-test-bridge.js');
      fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
      assert.throws(
        () => buildTestExtensionDir({ repoRoot, token: 'tok' }),
        /ephemeral|manifest/i
      );
    } finally {
      fs.rmSync(repoRoot, { recursive: true, force: true });
    }
  });
});

describe('generated bridge sandbox behavior', () => {
  it('ignores a handshake with the wrong token', async () => {
    const source = loadBridgeSource('correct-token');
    const sandbox = createBridgeSandbox(source);
    const channel = new MessageChannel();
    try {
      let stopped = false;
      const received = collectPortMessages(channel.port1);

      assert.equal(sandbox.captureListenerCount(), 1);
      sandbox.dispatch({
        source: sandbox.fakeWindow,
        origin: 'https://www.youtube.com',
        data: { __zmBridgeInit: 'wrong-token' },
        ports: [channel.port2],
        stopImmediatePropagation: () => {
          stopped = true;
        },
      });

      assert.equal(stopped, false);
      assert.equal(sandbox.listenerCount(), 1, 'handshake listener must stay registered');
      assert.deepEqual(await received, []);
    } finally {
      closeChannel(channel);
    }
  });

  it('ignores disallowed or non-HTTPS origins even with a valid token', async () => {
    const source = loadBridgeSource('valid-token');
    for (const badOrigin of ['https://evil.example.com', 'http://www.youtube.com']) {
      const sandbox = createBridgeSandbox(source, { origin: badOrigin });
      const channel = new MessageChannel();
      try {
        let stopped = false;
        const received = collectPortMessages(channel.port1);
        sandbox.dispatch({
          source: sandbox.fakeWindow,
          origin: badOrigin,
          data: { __zmBridgeInit: 'valid-token' },
          ports: [channel.port2],
          stopImmediatePropagation: () => {
            stopped = true;
          },
        });
        assert.equal(stopped, false, `${badOrigin} must not stop propagation`);
        assert.equal(sandbox.listenerCount(), 1, `${badOrigin} must not bind bridge`);
        assert.deepEqual(await received, []);
      } finally {
        closeChannel(channel);
      }
    }
  });

  it('accepts the default allowed origin and posts ready on the private port', async () => {
    const source = loadBridgeSource('tok');
    const sandbox = createBridgeSandbox(source);
    const channel = new MessageChannel();
    try {
      let stopped = false;
      const readyPromise = waitForPortMessage(channel.port1, (d) => d && d.__zmBridgeReady === true);

      sandbox.dispatch({
        source: sandbox.fakeWindow,
        origin: 'https://www.youtube.com',
        data: { __zmBridgeInit: 'tok' },
        ports: [channel.port2],
        stopImmediatePropagation: () => {
          stopped = true;
        },
      });

      assert.equal(stopped, true);
      assert.equal(sandbox.listenerCount(), 0, 'handshake listener removed after binding');
      assert.deepEqual(await readyPromise, { __zmBridgeReady: true });
      assert.equal(sandbox.windowPostMessages.length, 0);
    } finally {
      closeChannel(channel);
    }
  });

  it('honors a custom allowedOrigins allow-list', async () => {
    const source = loadBridgeSource('tok', ['http://127.0.0.1:4321']);
    const defaultSandbox = createBridgeSandbox(source, { origin: 'https://www.youtube.com' });
    const defaultChannel = new MessageChannel();
    const customSandbox = createBridgeSandbox(source, { origin: 'http://127.0.0.1:4321' });
    const customChannel = new MessageChannel();
    try {
      // Default suffix origin must be rejected when an explicit allow-list is set.
      const defaultReceived = collectPortMessages(defaultChannel.port1);
      defaultSandbox.dispatch({
        source: defaultSandbox.fakeWindow,
        origin: 'https://www.youtube.com',
        data: { __zmBridgeInit: 'tok' },
        ports: [defaultChannel.port2],
        stopImmediatePropagation: () => {},
      });
      assert.deepEqual(await defaultReceived, []);
      assert.equal(defaultSandbox.listenerCount(), 1);

      const readyPromise = waitForPortMessage(
        customChannel.port1,
        (d) => d && d.__zmBridgeReady === true
      );
      customSandbox.dispatch({
        source: customSandbox.fakeWindow,
        origin: 'http://127.0.0.1:4321',
        data: { __zmBridgeInit: 'tok' },
        ports: [customChannel.port2],
        stopImmediatePropagation: () => {},
      });
      assert.deepEqual(await readyPromise, { __zmBridgeReady: true });
      assert.equal(customSandbox.listenerCount(), 0);
    } finally {
      closeChannel(defaultChannel);
      closeChannel(customChannel);
    }
  });

  it('ignores a second handshake after binding', async () => {
    const source = loadBridgeSource('tok');
    const sandbox = createBridgeSandbox(source);
    const first = new MessageChannel();
    const second = new MessageChannel();
    try {
      const firstReady = waitForPortMessage(first.port1, (d) => d && d.__zmBridgeReady === true);
      sandbox.dispatch({
        source: sandbox.fakeWindow,
        origin: 'https://www.youtube.com',
        data: { __zmBridgeInit: 'tok' },
        ports: [first.port2],
        stopImmediatePropagation: () => {},
      });
      assert.deepEqual(await firstReady, { __zmBridgeReady: true });

      // A second handshake must be ignored entirely.
      let secondStopped = false;
      const secondReceived = collectPortMessages(second.port1);
      sandbox.dispatch({
        source: sandbox.fakeWindow,
        origin: 'https://www.youtube.com',
        data: { __zmBridgeInit: 'tok' },
        ports: [second.port2],
        stopImmediatePropagation: () => {
          secondStopped = true;
        },
      });
      assert.equal(secondStopped, false);
      assert.equal(sandbox.listenerCount(), 0);
      assert.deepEqual(await secondReceived, []);
    } finally {
      closeChannel(first);
      closeChannel(second);
    }
  });

  it('serves PING, SET_SETTINGS and GET_SNAPSHOT over the private port without calling window.postMessage', async () => {
    const source = loadBridgeSource('tok');
    const sandbox = createBridgeSandbox(source);
    const channel = new MessageChannel();
    try {
      const ready = waitForPortMessage(channel.port1, (d) => d && d.__zmBridgeReady === true);
      sandbox.dispatch({
        source: sandbox.fakeWindow,
        origin: 'https://www.youtube.com',
        data: { __zmBridgeInit: 'tok' },
        ports: [channel.port2],
        stopImmediatePropagation: () => {},
      });
      await ready;

      const pingReplyPromise = waitForPortMessage(channel.port1, (d) => d && d.id === 'p1');
      channel.port1.postMessage({ id: 'p1', action: 'PING', payload: {} });
      const pingReply = await pingReplyPromise;
      assert.equal(pingReply.ok, true);
      assert.deepEqual(pingReply.result, { ok: true, site: 'youtube' });

      const setReplyPromise = waitForPortMessage(channel.port1, (d) => d && d.id === 's1');
      channel.port1.postMessage({
        id: 's1',
        action: 'SET_SETTINGS',
        payload: { site: 'youtube', settings: { yt_home_hideShorts: true } },
      });
      const setReply = await setReplyPromise;
      assert.equal(setReply.ok, true);
      assert.deepEqual(sandbox.storedSettings.at(-1), {
        zm_settings_youtube: { yt_home_hideShorts: true },
      });

      const snapReplyPromise = waitForPortMessage(channel.port1, (d) => d && d.id === 's2');
      channel.port1.postMessage({ id: 's2', action: 'GET_SNAPSHOT', payload: {} });
      const snapReply = await snapReplyPromise;
      assert.equal(snapReply.ok, true);
      assert.deepEqual(snapReply.result, {
        schema: 'zenmode-debug/v1',
        site: 'youtube',
        count: 42,
      });

      assert.equal(
        sandbox.windowPostMessages.length,
        0,
        'bridge must never reply over window.postMessage'
      );
    } finally {
      closeChannel(channel);
    }
  });

  it('returns ok:false for unknown actions and malformed SET_SETTINGS', async () => {
    const source = loadBridgeSource('tok');
    const sandbox = createBridgeSandbox(source);
    const channel = new MessageChannel();
    try {
      const ready = waitForPortMessage(channel.port1, (d) => d && d.__zmBridgeReady === true);
      sandbox.dispatch({
        source: sandbox.fakeWindow,
        origin: 'https://www.youtube.com',
        data: { __zmBridgeInit: 'tok' },
        ports: [channel.port2],
        stopImmediatePropagation: () => {},
      });
      await ready;

      const badActionPromise = waitForPortMessage(channel.port1, (d) => d && d.id === 'u1');
      channel.port1.postMessage({ id: 'u1', action: 'NOPE', payload: {} });
      const badAction = await badActionPromise;
      assert.equal(badAction.ok, false);
      assert.match(badAction.error, /unsupported/i);

      for (const [id, payload] of [
        ['u2', 'not-an-object'],
        ['u3', { site: '', settings: {} }],
        ['u4', { site: 'youtube', settings: [] }],
      ]) {
        const replyPromise = waitForPortMessage(channel.port1, (d) => d && d.id === id);
        channel.port1.postMessage({ id, action: 'SET_SETTINGS', payload });
        const reply = await replyPromise;
        assert.equal(reply.ok, false);
        assert.match(reply.error, /payload/i);
      }
    } finally {
      closeChannel(channel);
    }
  });
});

describe('connectBridge / callBridge puppeteer harness', () => {
  afterEach(() => {
    delete globalThis.window;
  });

  it('connectBridge resolves a private port on a successful handshake', async () => {
    let transferredPort = null;
    globalThis.window = {
      location: { origin: 'https://www.youtube.com' },
      postMessage(data, targetOrigin, ports) {
        if (data && data.__zmBridgeInit && Array.isArray(ports) && ports[0]) {
          transferredPort = ports[0];
          queueMicrotask(() => {
            try {
              transferredPort.postMessage({ __zmBridgeReady: true });
            } catch {
              // ignore
            }
          });
        }
      },
    };
    const page = {
      evaluateHandle: async (fn, ...args) => fn(...args),
    };
    const port = await connectBridge(page, 'tok', { timeoutMs: 200 });
    try {
      assert.ok(port);
      assert.equal(typeof port.postMessage, 'function');
    } finally {
      port.close();
      transferredPort?.close();
    }
  });

  it('connectBridge rejects with a timeout when no bridge responds', async () => {
    let transferredPort = null;
    globalThis.window = {
      location: { origin: 'https://www.youtube.com' },
      postMessage(_data, _origin, ports) {
        transferredPort = ports?.[0] || null;
      },
    };
    const page = {
      evaluateHandle: async (fn, ...args) => fn(...args),
    };
    try {
      await assert.rejects(
        () => connectBridge(page, 'tok', { timeoutMs: 30 }),
        /Bridge handshake timeout/i
      );
    } finally {
      transferredPort?.close();
    }
  });

  it('callBridge round-trips a request by id over the private port', async () => {
    const channel = new MessageChannel();
    try {
      channel.port2.addEventListener('message', (event) => {
        const { id, action } = event.data;
        // Send an unrelated reply id first to verify id correlation.
        channel.port2.postMessage({ __zmBridgeReply: true, id: 'stale-id', ok: true, result: { stale: true } });
        if (action === 'PING') {
          channel.port2.postMessage({ __zmBridgeReply: true, id, ok: true, result: { ok: true } });
        }
      });
      if (typeof channel.port2.start === 'function') channel.port2.start();

      const page = {
        evaluate: async (fn, ...args) => fn(...args),
      };
      const result = await callBridge(page, channel.port1, 'PING', {}, { timeoutMs: 200 });
      assert.deepEqual(result, { ok: true });
    } finally {
      closeChannel(channel);
    }
  });

  it('callBridge surfaces bridge-reported errors', async () => {
    const channel = new MessageChannel();
    try {
      channel.port2.addEventListener('message', (event) => {
        channel.port2.postMessage({
          __zmBridgeReply: true,
          id: event.data.id,
          ok: false,
          error: 'snapshot exploded',
        });
      });
      if (typeof channel.port2.start === 'function') channel.port2.start();

      const page = {
        evaluate: async (fn, ...args) => fn(...args),
      };
      await assert.rejects(() => callBridge(page, channel.port1, 'GET_SNAPSHOT'), /snapshot exploded/);
    } finally {
      closeChannel(channel);
    }
  });
});

describe('twitch matrix planning, assertions, and fingerprint', () => {
  function makeTwitchSnapshot(overrides = {}) {
    return {
      schema: 'zenmode-debug/v1',
      version: '2.0',
      site: 'twitch',
      pathname: '/',
      htmlAttributes: ['data-zm-site=twitch'],
      activeSettings: {},
      dom: {
        pageType: 'home',
        header: {
          present: true,
          display: 'flex',
          logoDisplay: 'flex',
          searchDisplay: 'flex',
          lunaDisplay: 'flex',
          bitsDisplay: 'flex',
          turboDisplay: 'flex',
          accountDisplay: 'flex',
          loginButtonsDisplay: 'flex',
          notificationsDisplay: 'flex',
          whispersDisplay: 'flex',
        },
        sidebar: {
          present: true,
          display: 'block',
          sectionCount: 3,
          liveSectionDisplay: 'block',
          viewerCountEls: 5,
        },
        home: {
          carouselDisplay: 'block',
          mainContentDisplay: 'block',
          tagCount: 10,
          signupBannerDisplay: 'block',
        },
        browse: {
          bannerAdDisplay: 'block',
          tabsDisplay: 'flex',
          filterBarDisplay: 'flex',
          cardCount: 12,
        },
        stream: {
          playerDisplay: 'block',
          titleDisplay: 'block',
          viewerCountDisplay: 'block',
          clipBtnDisplay: 'flex',
          theatreBtnDisplay: 'flex',
          aboutPanelDisplay: 'block',
          goalsAndDropsCount: 2,
        },
        chat: {
          leaderboardCount: 1,
          highlightCount: 1,
          channelPointsDisplay: 'flex',
          inputDisplay: 'block',
          privateCalloutDisplay: 'block',
        },
      },
      ...overrides,
    };
  }

  it('defines Twitch routes and uses only valid Twitch option keys from popup.js', () => {
    const popupJs = fs.readFileSync(path.resolve('popup/popup.js'), 'utf8');
    const twStart = popupJs.indexOf('siteKey: "twitch"');
    const biStart = popupJs.indexOf('siteKey: "bilibili"');
    const twBlock = popupJs.slice(twStart, biStart);
    const catRe = /name:\s*"([^"]+)",\s*options:\s*\[([\s\S]*?)\]/g;
    const optRe = /id:\s*"([^"]+)"/g;
    const validKeys = new Set();
    let cm;
    while ((cm = catRe.exec(twBlock))) {
      const cat = cm[1].toLowerCase();
      let om;
      while ((om = optRe.exec(cm[2]))) {
        validKeys.add(`tw_${cat}_${om[1]}`);
      }
    }

    for (const [presetId, preset] of Object.entries(TWITCH_PRESETS)) {
      for (const key of Object.keys(preset.settings)) {
        assert.ok(validKeys.has(key), `Twitch preset "${presetId}" uses unknown key "${key}"`);
      }
    }

    assert.deepEqual(
      TWITCH_ROUTES.map((r) => r.id),
      ['home', 'browse', 'channel']
    );
    assert.ok(TWITCH_ROUTES.every((r) => r.site === 'twitch'));
    assert.equal(TWITCH_ROUTES.find((r) => r.id === 'channel').url, 'auto');

    const plan = buildTwitchRunPlan({
      browsers: ['chrome'],
      profilesByBrowser: { chrome: ['guest', 'acc1'] },
      routeFilter: ['channel'],
      presetFilter: ['promos-zen'],
      channelUrl: 'https://www.twitch.tv/examplechannel',
    });
    assert.equal(plan.sessions.length, 2);
    assert.equal(plan.routes.length, 1);
    assert.equal(plan.routes[0].url, 'https://www.twitch.tv/examplechannel');
    assert.deepEqual(
      plan.routes[0].presets.map((p) => p.id),
      ['baseline', 'promos-zen']
    );
  });

  it('catches Turbo heuristic false positive hiding non-promo right-nav controls or buttons', () => {
    const baseline = makeTwitchSnapshot();
    const brokenHeader = makeTwitchSnapshot({
      htmlAttributes: ['data-zm-site=twitch', 'data-zm-tw_global_hideallpromos=true'],
      dom: {
        ...baseline.dom,
        header: {
          ...baseline.dom.header,
          turboDisplay: 'none',
          accountDisplay: 'none',
          notificationsDisplay: 'none',
        },
        home: {
          ...baseline.dom.home,
          signupBannerDisplay: 'none',
        },
      },
    });

    const res = evaluateTwitchCase({
      routeId: 'home',
      presetId: 'promos-zen',
      settings: TWITCH_PRESETS['promos-zen'].settings,
      baselineSnapshot: baseline,
      activeSnapshot: brokenHeader,
      baselineDomMetrics: { visibleNonPromoRightNavButtons: 4, stickyFooterNonPromoVisible: true },
      domMetrics: { visibleNonPromoRightNavButtons: 2, stickyFooterNonPromoVisible: true },
    });

    assert.equal(res.status, 'fail');
    assert.equal(res.checks.find((c) => c.id === 'header_non_promo_controls_preserved')?.status, 'fail');
    assert.equal(
      res.checks.find((c) => c.id === 'header_non_promo_right_nav_buttons_preserved')?.status,
      'fail'
    );
  });

  it('catches sticky footer false positive when consent/alert footer is hidden under promos-zen', () => {
    const baseline = makeTwitchSnapshot();
    const active = makeTwitchSnapshot({
      htmlAttributes: ['data-zm-site=twitch', 'data-zm-tw_global_hideallpromos=true'],
      dom: {
        ...baseline.dom,
        header: { ...baseline.dom.header, turboDisplay: 'none' },
        home: { ...baseline.dom.home, signupBannerDisplay: 'none' },
      },
    });

    const res = evaluateTwitchCase({
      routeId: 'home',
      presetId: 'promos-zen',
      settings: TWITCH_PRESETS['promos-zen'].settings,
      baselineSnapshot: baseline,
      activeSnapshot: active,
      baselineDomMetrics: { stickyFooterNonPromoVisible: true, visibleNonPromoRightNavButtons: 4 },
      domMetrics: { stickyFooterNonPromoVisible: false, visibleNonPromoRightNavButtons: 4 },
    });

    assert.equal(res.status, 'fail');
    assert.equal(res.checks.find((c) => c.id === 'promos_sticky_footer_non_promo_preserved')?.status, 'fail');
  });

  it('catches chat private callout false positive and chat input hide under promos-zen on channel', () => {
    const baseline = makeTwitchSnapshot({
      pathname: '/somechannel',
      dom: { ...makeTwitchSnapshot().dom, pageType: 'channel' },
    });
    const active = makeTwitchSnapshot({
      pathname: '/somechannel',
      htmlAttributes: ['data-zm-site=twitch', 'data-zm-tw_global_hideallpromos=true'],
      dom: {
        ...baseline.dom,
        pageType: 'channel',
        header: { ...baseline.dom.header, turboDisplay: 'none' },
        chat: {
          ...baseline.dom.chat,
          privateCalloutDisplay: 'none',
          inputDisplay: 'none',
        },
      },
    });

    const res = evaluateTwitchCase({
      routeId: 'channel',
      presetId: 'promos-zen',
      settings: TWITCH_PRESETS['promos-zen'].settings,
      baselineSnapshot: baseline,
      activeSnapshot: active,
      baselineDomMetrics: { chatCalloutNonPromoVisible: true },
      domMetrics: { chatCalloutNonPromoVisible: false },
    });

    assert.equal(res.status, 'fail');
    assert.equal(res.checks.find((c) => c.id === 'chat_private_callout_hidden')?.status, 'pass');
    assert.equal(res.checks.find((c) => c.id === 'chat_callout_non_promo_preserved')?.status, 'fail');
    assert.equal(res.checks.find((c) => c.id === 'chat_input_preserved')?.status, 'fail');
  });

  it('catches about-section non-goal region false positive and about panel hide under stream-zen', () => {
    const baseline = makeTwitchSnapshot({
      pathname: '/somechannel',
      dom: { ...makeTwitchSnapshot().dom, pageType: 'channel' },
    });
    const active = makeTwitchSnapshot({
      pathname: '/somechannel',
      htmlAttributes: [
        'data-zm-site=twitch',
        'data-zm-tw_stream_hidestreamtitle=true',
        'data-zm-tw_stream_hideviewercount=true',
        'data-zm-tw_stream_hidegoalsanddrops=true',
        'data-zm-tw_stream_hideclipbutton=true',
        'data-zm-tw_stream_hidetheatrebutton=true',
      ],
      dom: {
        ...baseline.dom,
        pageType: 'channel',
        stream: {
          ...baseline.dom.stream,
          titleDisplay: 'none',
          viewerCountDisplay: 'none',
          clipBtnDisplay: 'none',
          theatreBtnDisplay: 'none',
          aboutPanelDisplay: 'none',
        },
      },
    });

    const res = evaluateTwitchCase({
      routeId: 'channel',
      presetId: 'stream-zen',
      settings: TWITCH_PRESETS['stream-zen'].settings,
      baselineSnapshot: baseline,
      activeSnapshot: active,
      baselineDomMetrics: {
        playerVisible: true,
        visibleAboutGoalCards: 2,
        visibleNonGoalAboutRegions: 3,
      },
      domMetrics: {
        playerVisible: true,
        visibleAboutGoalCards: 0,
        visibleNonGoalAboutRegions: 1,
      },
    });

    assert.equal(res.status, 'fail');
    assert.equal(res.checks.find((c) => c.id === 'stream_goals_and_drops_hidden')?.status, 'pass');
    assert.equal(res.checks.find((c) => c.id === 'stream_about_panel_preserved')?.status, 'fail');
    assert.equal(res.checks.find((c) => c.id === 'stream_non_goal_about_regions_preserved')?.status, 'fail');
  });

  it('passes valid Twitch header-zen, sidebar-home-zen, browse-zen, stream-zen, and chat-zen cases', () => {
    const base = makeTwitchSnapshot();
    const headerRes = evaluateTwitchCase({
      routeId: 'home',
      presetId: 'header-zen',
      settings: TWITCH_PRESETS['header-zen'].settings,
      baselineSnapshot: base,
      activeSnapshot: makeTwitchSnapshot({
        htmlAttributes: [
          'data-zm-site=twitch',
          'data-zm-tw_header_hidetwitchlogo=true',
          'data-zm-tw_header_hidesearchbar=true',
          'data-zm-tw_header_hidelunaicon=true',
          'data-zm-tw_header_hidebitsicon=true',
          'data-zm-tw_header_hideturboicon=true',
        ],
        dom: {
          ...base.dom,
          header: {
            ...base.dom.header,
            logoDisplay: 'none',
            searchDisplay: 'none',
            lunaDisplay: 'none',
            bitsDisplay: 'none',
            turboDisplay: 'none',
          },
        },
      }),
      baselineDomMetrics: { visibleNonPromoRightNavButtons: 3 },
      domMetrics: { visibleNonPromoRightNavButtons: 3 },
    });
    assert.equal(headerRes.status, 'pass');

    const streamRes = evaluateTwitchCase({
      routeId: 'channel',
      presetId: 'stream-zen',
      settings: TWITCH_PRESETS['stream-zen'].settings,
      baselineSnapshot: base,
      activeSnapshot: makeTwitchSnapshot({
        htmlAttributes: [
          'data-zm-site=twitch',
          'data-zm-tw_stream_hidestreamtitle=true',
          'data-zm-tw_stream_hideviewercount=true',
          'data-zm-tw_stream_hidegoalsanddrops=true',
          'data-zm-tw_stream_hideclipbutton=true',
          'data-zm-tw_stream_hidetheatrebutton=true',
        ],
        dom: {
          ...base.dom,
          stream: {
            ...base.dom.stream,
            titleDisplay: 'none',
            viewerCountDisplay: 'none',
            clipBtnDisplay: 'none',
            theatreBtnDisplay: 'none',
          },
        },
      }),
      baselineDomMetrics: { playerVisible: true, visibleAboutGoalCards: 2, visibleNonGoalAboutRegions: 2 },
      domMetrics: { playerVisible: true, visibleAboutGoalCards: 0, visibleNonGoalAboutRegions: 2 },
    });
    assert.equal(streamRes.status, 'pass');

    const fp = summarizeTwitchLayoutFingerprint(base);
    assert.deepEqual(fp, {
      pageType: 'home',
      headerPresent: true,
      hasAccount: true,
      hasLoginButtons: true,
      hasTurboPromo: true,
      hasSignupBanner: true,
      sidebarSections: 3,
      streamGoalsCount: 2,
      chatHasLeaderboard: true,
      chatHasPrivateCallout: true,
    });
  });
});

describe('bilibili matrix planning, assertions, and fingerprint', () => {
  function makeBilibiliSnapshot(overrides = {}) {
    return {
      schema: 'zenmode-debug/v1',
      version: '2.0',
      site: 'bilibili',
      pathname: '/',
      htmlAttributes: ['data-zm-site=bilibili'],
      activeSettings: {},
      dom: {
        subdomain: 'www',
        pageType: 'home',
        localeVariant: 'mainland',
        header: {
          layout: 'mainland',
          leftItemCount: 8,
          rightItemCount: 7,
          bannerDisplay: 'block',
          searchBarDisplay: 'flex',
          loginPopoverDisplay: 'block',
        },
        home: {
          carouselDisplay: 'block',
          feedContainerDisplay: 'grid',
          gridTemplateColumns: '200px 200px 200px 200px 200px',
          floatingToolbarDisplay: 'block',
          footerDisplay: 'block',
          feedCardCount: 15,
          adCount: 1,
        },
        search: {
          tabsDisplay: 'flex',
          conditionsDisplay: 'flex',
          adCount: 1,
          videoCardCount: 20,
          cardStatsDisplay: 'flex',
        },
        video: {
          danmuOverlayDisplay: 'block',
          sendingAreaDisplay: 'flex',
          statsDisplay: 'flex',
          activityBannerDisplay: 'block',
          commentsDisplay: 'block',
          sidebarAdsDisplay: 'block',
          recommendedCount: 10,
        },
        live: null,
        space: null,
        dynamic: null,
      },
      ...overrides,
    };
  }

  it('defines Bilibili routes and uses only valid Bilibili option keys from popup.js', () => {
    const popupJs = fs.readFileSync(path.resolve('popup/popup.js'), 'utf8');
    const biStart = popupJs.indexOf('siteKey: "bilibili"');
    const biEnd = popupJs.indexOf('const sitePresets', biStart);
    const biBlock = popupJs.slice(biStart, biEnd);
    const catRe = /name:\s*"([^"]+)",\s*options:\s*\[([\s\S]*?)\]/g;
    const optRe = /id:\s*"([^"]+)"/g;
    const validKeys = new Set();
    let cm;
    while ((cm = catRe.exec(biBlock))) {
      const cat = cm[1].toLowerCase();
      let om;
      while ((om = optRe.exec(cm[2]))) {
        validKeys.add(`bi_${cat}_${om[1]}`);
      }
    }

    for (const [presetId, preset] of Object.entries(BILIBILI_PRESETS)) {
      for (const key of Object.keys(preset.settings)) {
        assert.ok(validKeys.has(key), `Bilibili preset "${presetId}" uses unknown key "${key}"`);
      }
    }

    assert.deepEqual(
      BILIBILI_ROUTES.map((r) => r.id),
      ['home', 'search', 'video']
    );
    assert.ok(BILIBILI_ROUTES.every((r) => r.site === 'bilibili'));
    assert.equal(BILIBILI_ROUTES.find((r) => r.id === 'video').url, 'auto');

    const plan = buildBilibiliRunPlan({
      browsers: ['chrome'],
      profilesByBrowser: { chrome: ['guest', 'acc1'] },
      routeFilter: ['video'],
      presetFilter: ['video-zen'],
      videoUrl: 'https://www.bilibili.com/video/BV1xx411c7mD/',
    });
    assert.equal(plan.sessions.length, 2);
    assert.equal(plan.routes.length, 1);
    assert.equal(plan.routes[0].url, 'https://www.bilibili.com/video/BV1xx411c7mD/');
    assert.deepEqual(
      plan.routes[0].presets.map((p) => p.id),
      ['baseline', 'video-zen']
    );
  });

  it('passes valid home-zen (including 4-col grid), search-zen, and video-zen cases', () => {
    const base = makeBilibiliSnapshot();

    const homeRes = evaluateBilibiliCase({
      routeId: 'home',
      presetId: 'home-zen',
      settings: BILIBILI_PRESETS['home-zen'].settings,
      baselineSnapshot: base,
      activeSnapshot: makeBilibiliSnapshot({
        htmlAttributes: [
          'data-zm-site=bilibili',
          'data-zm-bi_home_hidecarousel=true',
          'data-zm-bi_home_hideads=true',
          'data-zm-bi_home_hidefloatingtoolbar=true',
          'data-zm-bi_home_hidefooter=true',
          'data-zm-bi_home_videosperrow=4',
        ],
        dom: {
          ...base.dom,
          home: {
            ...base.dom.home,
            carouselDisplay: 'none',
            gridTemplateColumns: '250px 250px 250px 250px',
            floatingToolbarDisplay: 'none',
            footerDisplay: 'none',
          },
        },
      }),
      baselineDomMetrics: { visibleHomeFeedCards: 15, visibleHomeAds: 1 },
      domMetrics: { visibleHomeFeedCards: 14, visibleHomeAds: 0 },
    });
    assert.equal(homeRes.status, 'pass');
    assert.equal(homeRes.checks.find((c) => c.id === 'home_grid_columns')?.status, 'pass');

    const searchRes = evaluateBilibiliCase({
      routeId: 'search',
      presetId: 'search-zen',
      settings: BILIBILI_PRESETS['search-zen'].settings,
      baselineSnapshot: base,
      activeSnapshot: makeBilibiliSnapshot({
        htmlAttributes: [
          'data-zm-site=bilibili',
          'data-zm-bi_search_hidetabs=true',
          'data-zm-bi_search_hideconditions=true',
          'data-zm-bi_search_hideads=true',
          'data-zm-bi_search_hidecardstats=true',
        ],
        dom: {
          ...base.dom,
          search: {
            ...base.dom.search,
            tabsDisplay: 'none',
            conditionsDisplay: 'none',
            cardStatsDisplay: 'none',
          },
        },
      }),
      baselineDomMetrics: { visibleSearchVideoCards: 20, visibleSearchAds: 1 },
      domMetrics: { visibleSearchVideoCards: 19, visibleSearchAds: 0 },
    });
    assert.equal(searchRes.status, 'pass');

    const videoRes = evaluateBilibiliCase({
      routeId: 'video',
      presetId: 'video-zen',
      settings: BILIBILI_PRESETS['video-zen'].settings,
      baselineSnapshot: base,
      activeSnapshot: makeBilibiliSnapshot({
        htmlAttributes: [
          'data-zm-site=bilibili',
          'data-zm-bi_video_hidedanmuoverlay=true',
          'data-zm-bi_video_hidesendingarea=true',
          'data-zm-bi_video_hidevideostats=true',
          'data-zm-bi_video_hideactivitybanner=true',
          'data-zm-bi_video_hidecomments=true',
          'data-zm-bi_video_hidesidebarads=true',
          'data-zm-bi_video_hiderecommendedvideos=true',
        ],
        dom: {
          ...base.dom,
          video: {
            ...base.dom.video,
            danmuOverlayDisplay: 'none',
            sendingAreaDisplay: 'none',
            statsDisplay: 'none',
            activityBannerDisplay: 'none',
            commentsDisplay: 'none',
            sidebarAdsDisplay: 'none',
          },
        },
      }),
      baselineDomMetrics: { playerVisible: true, visibleRecommendedVideos: 10 },
      domMetrics: { playerVisible: true, visibleRecommendedVideos: 0 },
    });
    assert.equal(videoRes.status, 'pass');

    const fp = summarizeBilibiliLayoutFingerprint(base);
    assert.deepEqual(fp, {
      subdomain: 'www',
      pageType: 'home',
      localeVariant: 'mainland',
      headerLayout: 'mainland',
      headerLeftItemCount: 8,
      headerRightItemCount: 7,
      homeFeedCards: 15,
      searchVideoCards: 20,
      videoRecommendedCount: 10,
    });
  });

  it('fails when Bilibili core feed or player disappears or grid columns stay wrong', () => {
    const base = makeBilibiliSnapshot();
    const res = evaluateBilibiliCase({
      routeId: 'home',
      presetId: 'home-zen',
      settings: BILIBILI_PRESETS['home-zen'].settings,
      baselineSnapshot: base,
      activeSnapshot: makeBilibiliSnapshot({
        htmlAttributes: [
          'data-zm-site=bilibili',
          'data-zm-bi_home_hidecarousel=true',
          'data-zm-bi_home_hideads=true',
          'data-zm-bi_home_hidefloatingtoolbar=true',
          'data-zm-bi_home_hidefooter=true',
          'data-zm-bi_home_videosperrow=4',
        ],
        dom: {
          ...base.dom,
          home: {
            ...base.dom.home,
            feedContainerDisplay: 'none',
            gridTemplateColumns: '200px 200px 200px 200px 200px',
          },
        },
      }),
      baselineDomMetrics: { visibleHomeFeedCards: 15, visibleHomeAds: 1 },
      domMetrics: { visibleHomeFeedCards: 0, visibleHomeAds: 0 },
    });
    assert.equal(res.status, 'fail');
    assert.equal(res.checks.find((c) => c.id === 'home_feed_preserved')?.status, 'fail');
    assert.equal(res.checks.find((c) => c.id === 'home_feed_cards_preserved')?.status, 'fail');
    assert.equal(res.checks.find((c) => c.id === 'home_grid_columns')?.status, 'fail');
  });
});

describe('multi-site CLI planning, diffing, and HTML reporting', () => {
  it('parses --site, --channel-url, and --video-url on run while defaulting to null (youtube)', () => {
    const def = parseCliArgs(['run', '--browser', 'chromium']);
    assert.equal(def.sites, null);
    assert.equal(def.channelUrl, null);
    assert.equal(def.videoUrl, null);

    const multi = parseCliArgs([
      'run',
      '--browser',
      'chromium',
      '--site',
      'twitch,bilibili',
      '--channel-url',
      'https://www.twitch.tv/testchan',
      '--video-url',
      'https://www.bilibili.com/video/BV1test/',
    ]);
    assert.deepEqual(multi.sites, ['twitch', 'bilibili']);
    assert.equal(multi.channelUrl, 'https://www.twitch.tv/testchan');
    assert.equal(multi.videoUrl, 'https://www.bilibili.com/video/BV1test/');
  });

  it('builds multi-site run plans with site-prefixed route/preset filters', () => {
    const allPlan = buildMultiSiteRunPlan({
      sites: ['youtube', 'twitch', 'bilibili'],
      browsers: ['chrome'],
      profilesByBrowser: { chrome: ['guest', 'acc1'] },
      channelUrl: 'https://www.twitch.tv/chan1',
      videoUrl: 'https://www.bilibili.com/video/BV1abc/',
    });
    assert.equal(allPlan.sessions.length, 2);
    assert.equal(allPlan.routes.length, 5 + 3 + 3);
    assert.equal(
      allPlan.routes.find((r) => r.site === 'twitch' && r.id === 'channel').url,
      'https://www.twitch.tv/chan1'
    );
    assert.equal(
      allPlan.routes.find((r) => r.site === 'bilibili' && r.id === 'video').url,
      'https://www.bilibili.com/video/BV1abc/'
    );

    const scoped = buildMultiSiteRunPlan({
      sites: ['twitch', 'bilibili'],
      browsers: ['chrome'],
      profilesByBrowser: { chrome: ['guest'] },
      routeFilter: ['twitch:home', 'search'],
      presetFilter: ['promos-zen', 'search-zen'],
    });
    assert.deepEqual(
      scoped.routes.map((r) => `${r.site}:${r.id}`),
      ['twitch:home', 'bilibili:search']
    );
    assert.deepEqual(
      scoped.routes[0].presets.map((p) => p.id),
      ['baseline', 'promos-zen']
    );
    assert.deepEqual(
      scoped.routes[1].presets.map((p) => p.id),
      ['baseline', 'search-zen']
    );

    assert.throws(
      () =>
        buildMultiSiteRunPlan({
          sites: ['twitch'],
          browsers: ['chrome'],
          profilesByBrowser: { chrome: ['guest'] },
          routeFilter: ['does-not-exist'],
        }),
      /Unknown route/
    );
  });

  it('diffs Twitch and Bilibili snapshots separately by site without colliding with YouTube home', () => {
    const diffs = diffSessionSnapshots([
      {
        site: 'twitch',
        sessionKey: 'chrome:guest',
        routeId: 'home',
        presetId: 'baseline',
        snapshot: {
          site: 'twitch',
          dom: { header: { present: true, loginButtonsDisplay: 'flex', accountDisplay: null }, home: { signupBannerDisplay: 'flex' } },
        },
      },
      {
        site: 'twitch',
        sessionKey: 'chrome:acc1',
        routeId: 'home',
        presetId: 'baseline',
        snapshot: {
          site: 'twitch',
          dom: { header: { present: true, loginButtonsDisplay: null, accountDisplay: 'flex' }, home: { signupBannerDisplay: null } },
        },
      },
      {
        site: 'bilibili',
        sessionKey: 'chrome:guest',
        routeId: 'home',
        presetId: 'baseline',
        snapshot: {
          site: 'bilibili',
          dom: { subdomain: 'www', pageType: 'home', localeVariant: 'mainland', header: { layout: 'mainland', leftItemCount: 8, rightItemCount: 7 }, home: { feedCardCount: 10 } },
        },
      },
      {
        site: 'bilibili',
        sessionKey: 'chrome:acc1',
        routeId: 'home',
        presetId: 'baseline',
        snapshot: {
          site: 'bilibili',
          dom: { subdomain: 'www', pageType: 'home', localeVariant: 'en', header: { layout: 'overseas', leftItemCount: 6, rightItemCount: 5 }, home: { feedCardCount: 12 } },
        },
      },
    ]);

    assert.equal(diffs.length, 2);
    const twDiff = diffs.find((d) => d.site === 'twitch');
    const biDiff = diffs.find((d) => d.site === 'bilibili');
    assert.ok(twDiff);
    assert.ok(biDiff);
    assert.ok(twDiff.differences.some((d) => d.field === 'hasAccount'));
    assert.ok(twDiff.differences.some((d) => d.field === 'hasSignupBanner'));
    assert.ok(biDiff.differences.some((d) => d.field === 'headerLayout'));
    assert.ok(biDiff.differences.some((d) => d.field === 'localeVariant'));
  });

  it('renders site-aware labels and heading in multi-site HTML report', () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'zm-multi-report-'));
    try {
      const runDir = path.join(tmpRoot, 'run1');
      const out = writeMatrixReport({
        reportsRoot: tmpRoot,
        runDir,
        startedAt: '2027-01-02T00:00:00.000Z',
        sessions: [{ browser: 'chrome', profile: 'guest' }],
        cases: [
          {
            site: 'twitch',
            sessionKey: 'chrome:guest',
            browser: 'chrome',
            profile: 'guest',
            routeId: 'home',
            presetId: 'baseline',
            status: 'pass',
            checks: [],
            snapshot: { schema: 'zenmode-debug/v1', site: 'twitch' },
          },
          {
            site: 'bilibili',
            sessionKey: 'chrome:guest',
            browser: 'chrome',
            profile: 'guest',
            routeId: 'home',
            presetId: 'baseline',
            status: 'pass',
            checks: [],
            snapshot: { schema: 'zenmode-debug/v1', site: 'bilibili' },
          },
        ],
        diffs: [
          {
            site: 'twitch',
            routeId: 'home',
            presetId: 'baseline',
            differences: [{ field: 'hasAccount', values: { 'chrome:guest': false, 'chrome:acc1': true } }],
          },
        ],
      });
      const html = fs.readFileSync(out.htmlPath, 'utf8');
      assert.match(html, /twitch/);
      assert.match(html, /bilibili/);
      assert.match(html, /twitch \/ home \/ baseline/);
      assert.doesNotMatch(html, /<h1>ZenMode Multi-Session YouTube Matrix<\/h1>/);
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });
});
