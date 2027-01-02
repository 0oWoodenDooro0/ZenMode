export const BILIBILI_PRESETS = {
  baseline: {
    id: 'baseline',
    label: 'Baseline (all off)',
    settings: {},
  },
  'header-zen': {
    id: 'header-zen',
    label: 'Header Zen (banner/search/big member/download client)',
    settings: {
      bi_header_hideHeaderBanner: true,
      bi_header_hideSearchBar: true,
      bi_header_hideBigMember: true,
      bi_header_hideDownloadClient: true,
    },
  },
  'home-zen': {
    id: 'home-zen',
    label: 'Home Zen (carousel/ads/floating toolbar/footer + 4 cols)',
    settings: {
      bi_home_hideCarousel: true,
      bi_home_hideAds: true,
      bi_home_hideFloatingToolbar: true,
      bi_home_hideFooter: true,
      bi_home_videosPerRow: '4',
    },
  },
  'global-promos-zen': {
    id: 'global-promos-zen',
    label: 'Global Promos Zen (all ads + login prompts)',
    settings: {
      bi_global_hideAllAds: true,
      bi_global_hideLoginPrompts: true,
    },
  },
  'search-zen': {
    id: 'search-zen',
    label: 'Search Zen (tabs/conditions/ads/card stats)',
    settings: {
      bi_search_hideTabs: true,
      bi_search_hideConditions: true,
      bi_search_hideAds: true,
      bi_search_hideCardStats: true,
    },
  },
  'video-zen': {
    id: 'video-zen',
    label: 'Video Zen (danmu/sending area/stats/banner/comments/ads/recommended)',
    settings: {
      bi_video_hideDanmuOverlay: true,
      bi_video_hideSendingArea: true,
      bi_video_hideVideoStats: true,
      bi_video_hideActivityBanner: true,
      bi_video_hidecomments: true,
      bi_video_hideSidebarAds: true,
      bi_video_hiderecommendedvideos: true,
    },
  },
};

export const BILIBILI_ROUTES = [
  {
    site: 'bilibili',
    id: 'home',
    label: 'Bilibili Home',
    url: 'https://www.bilibili.com/',
    readySelector: '.bili-header',
    presets: ['baseline', 'header-zen', 'home-zen', 'global-promos-zen'],
  },
  {
    site: 'bilibili',
    id: 'search',
    label: 'Bilibili Search',
    url: 'https://search.bilibili.com/all?keyword=lofi',
    readySelector: '.search-page-wrapper, .search-header, .search-layout',
    presets: ['baseline', 'search-zen'],
  },
  {
    site: 'bilibili',
    id: 'video',
    label: 'Bilibili Video',
    url: 'auto',
    readySelector: '.bpx-player-container, #viewbox_report',
    presets: ['baseline', 'video-zen', 'global-promos-zen'],
  },
];

function isVisible(display) {
  return Boolean(display && display !== 'none');
}

function isExtensionError(errText) {
  return /chrome-extension:\/\/|moz-extension:\/\/|ZenEngine|ZenBilibiliComments|zm-test-bridge/i.test(
    String(errText || '')
  );
}

function addCheck(checks, id, status, detail) {
  checks.push({ id, status, detail });
}

function checkDisplayHidden(checks, id, baseValue, activeValue, label, skipDetail) {
  if (!isVisible(baseValue)) {
    addCheck(checks, id, 'skip', skipDetail);
    return;
  }
  addCheck(
    checks,
    id,
    activeValue === 'none' ? 'pass' : 'fail',
    `${label}: ${baseValue} -> ${activeValue}`
  );
}

function checkDisplayPreserved(checks, id, baseValue, activeValue, label, skipDetail) {
  if (!isVisible(baseValue)) {
    addCheck(checks, id, 'skip', skipDetail);
    return;
  }
  addCheck(
    checks,
    id,
    isVisible(activeValue) ? 'pass' : 'fail',
    `${label}: ${baseValue} -> ${activeValue}`
  );
}

function checkMetricHidden(checks, id, baseVal, activeVal, label, skipDetail) {
  if (typeof baseVal !== 'number' || baseVal <= 0) {
    addCheck(checks, id, 'skip', skipDetail);
    return;
  }
  addCheck(
    checks,
    id,
    activeVal === 0 ? 'pass' : 'fail',
    `${label}: ${baseVal} -> ${activeVal}`
  );
}

function checkMetricPreserved(checks, id, baseVal, activeVal, label, skipDetail) {
  if (typeof baseVal !== 'number' || baseVal <= 0) {
    addCheck(checks, id, 'skip', skipDetail);
    return;
  }
  addCheck(
    checks,
    id,
    typeof activeVal === 'number' && activeVal > 0 ? 'pass' : 'fail',
    `${label}: ${baseVal} -> ${activeVal}`
  );
}

function countGridTracks(gridTemplateColumns) {
  const raw = String(gridTemplateColumns || '').trim();
  if (!raw || raw === 'none') return null;
  const repeatMatch = raw.match(/^repeat\(\s*(\d+)\s*,/i);
  if (repeatMatch) return Number.parseInt(repeatMatch[1], 10);
  // Split top-level whitespace-separated track sizes (ignoring spaces inside parentheses).
  const tracks = [];
  let depth = 0;
  let current = '';
  for (const ch of raw) {
    if (ch === '(') depth += 1;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    if (/\s/.test(ch) && depth === 0) {
      if (current) {
        tracks.push(current);
        current = '';
      }
    } else {
      current += ch;
    }
  }
  if (current) tracks.push(current);
  return tracks.length > 0 ? tracks.length : null;
}

export function buildBilibiliRunPlan({
  browsers,
  profilesByBrowser,
  routeFilter = null,
  presetFilter = null,
  videoUrl = null,
}) {
  const knownRoutes = new Map(BILIBILI_ROUTES.map((r) => [r.id, r]));
  const knownPresets = new Set(Object.keys(BILIBILI_PRESETS));

  if (routeFilter && routeFilter.length > 0) {
    for (const r of routeFilter) {
      if (!knownRoutes.has(r)) {
        throw new Error(
          `Unknown route "${r}". Available routes: ${BILIBILI_ROUTES.map((x) => x.id).join(', ')}`
        );
      }
    }
  }

  if (presetFilter && presetFilter.length > 0) {
    for (const p of presetFilter) {
      if (!knownPresets.has(p)) {
        throw new Error(
          `Unknown preset "${p}". Available presets: ${Array.from(knownPresets).join(', ')}`
        );
      }
    }
  }

  const sessions = [];
  for (const browser of browsers) {
    const profiles = profilesByBrowser[browser] || [];
    for (const profile of profiles) {
      sessions.push({ browser, profile });
    }
  }

  const selectedRoutes =
    routeFilter && routeFilter.length > 0
      ? routeFilter.map((id) => knownRoutes.get(id))
      : BILIBILI_ROUTES;

  const routes = [];
  for (const route of selectedRoutes) {
    const resolvedRoute =
      route.id === 'video' && videoUrl ? { ...route, url: videoUrl } : { ...route };

    let presetIds = route.presets;
    if (presetFilter && presetFilter.length > 0) {
      const requested = new Set(presetFilter);
      const matched = route.presets.filter((id) => id !== 'baseline' && requested.has(id));
      if (matched.length === 0 && !requested.has('baseline')) {
        continue;
      }
      presetIds = ['baseline', ...matched];
    }

    routes.push({
      ...resolvedRoute,
      presets: presetIds.map((id) => BILIBILI_PRESETS[id]),
    });
  }

  return { sessions, routes };
}

export function evaluateBilibiliCase({
  routeId,
  presetId,
  settings = {},
  baselineSnapshot,
  activeSnapshot,
  pageErrors = [],
  domMetrics = {},
  baselineDomMetrics = {},
}) {
  const checks = [];

  const extLoaded =
    activeSnapshot?.schema === 'zenmode-debug/v1' && activeSnapshot?.site === 'bilibili';
  addCheck(
    checks,
    'extension_loaded',
    extLoaded ? 'pass' : 'fail',
    extLoaded
      ? `ZenEngine v${activeSnapshot.version} active on ${activeSnapshot.pathname}`
      : 'Missing valid zenmode-debug/v1 snapshot for bilibili'
  );

  const attrSet = new Set(
    (activeSnapshot?.htmlAttributes || []).map((a) => String(a).toLowerCase())
  );
  const missingAttrs = [];
  for (const [key, value] of Object.entries(settings)) {
    if (value === false || value === undefined) continue;
    const expected = `data-zm-${key}=${String(value)}`.toLowerCase();
    if (!attrSet.has(expected)) {
      missingAttrs.push(expected);
    }
  }
  addCheck(
    checks,
    'attributes_synced',
    missingAttrs.length === 0 ? 'pass' : 'fail',
    missingAttrs.length === 0
      ? `Synced ${Object.keys(settings).length} setting(s)`
      : `Missing html attributes: ${missingAttrs.join(', ')}`
  );

  const extErrors = pageErrors.filter(isExtensionError);
  addCheck(
    checks,
    'no_extension_errors',
    extErrors.length === 0 ? 'pass' : 'fail',
    extErrors.length === 0 ? '0 extension errors' : extErrors.join(' | ')
  );

  const baseDom = baselineSnapshot?.dom || {};
  const activeDom = activeSnapshot?.dom || {};

  if (presetId === 'header-zen') {
    checkDisplayHidden(checks, 'header_banner_hidden', baseDom.header?.bannerDisplay, activeDom.header?.bannerDisplay, 'header.bannerDisplay', 'Header banner not visible in baseline');
    checkDisplayHidden(checks, 'header_search_hidden', baseDom.header?.searchBarDisplay, activeDom.header?.searchBarDisplay, 'header.searchBarDisplay', 'Search bar not visible in baseline');
    checkMetricHidden(checks, 'header_big_member_hidden', baselineDomMetrics?.visibleBigMember, domMetrics?.visibleBigMember, 'visibleBigMember', 'Big Member entry not visible in baseline');
    checkMetricHidden(checks, 'header_download_client_hidden', baselineDomMetrics?.visibleDownloadClient, domMetrics?.visibleDownloadClient, 'visibleDownloadClient', 'Download client entry not visible in baseline');
    checkDisplayPreserved(checks, 'home_feed_preserved', baseDom.home?.feedContainerDisplay, activeDom.home?.feedContainerDisplay, 'home.feedContainerDisplay', 'Home feed container not visible in baseline');
  } else if (presetId === 'home-zen') {
    checkDisplayHidden(checks, 'home_carousel_hidden', baseDom.home?.carouselDisplay, activeDom.home?.carouselDisplay, 'home.carouselDisplay', 'Home carousel not visible in baseline');
    checkMetricHidden(checks, 'home_ads_hidden', baselineDomMetrics?.visibleHomeAds, domMetrics?.visibleHomeAds, 'visibleHomeAds', 'No home ad cards visible in baseline');
    checkDisplayHidden(checks, 'home_floating_toolbar_hidden', baseDom.home?.floatingToolbarDisplay, activeDom.home?.floatingToolbarDisplay, 'home.floatingToolbarDisplay', 'Floating toolbar not visible in baseline');
    checkDisplayHidden(checks, 'home_footer_hidden', baseDom.home?.footerDisplay, activeDom.home?.footerDisplay, 'home.footerDisplay', 'Footer not visible in baseline');

    const expectedCols = settings.bi_home_videosPerRow
      ? Number.parseInt(settings.bi_home_videosPerRow, 10)
      : null;
    if (expectedCols && baseDom.home?.gridTemplateColumns && baseDom.home.gridTemplateColumns !== 'none') {
      const actualCols = countGridTracks(activeDom.home?.gridTemplateColumns);
      addCheck(
        checks,
        'home_grid_columns',
        actualCols === expectedCols ? 'pass' : 'fail',
        `gridTemplateColumns tracks: expected ${expectedCols}, got ${actualCols} (${activeDom.home?.gridTemplateColumns})`
      );
    } else {
      addCheck(checks, 'home_grid_columns', 'skip', 'No home grid template columns in baseline');
    }

    checkDisplayPreserved(checks, 'home_feed_preserved', baseDom.home?.feedContainerDisplay, activeDom.home?.feedContainerDisplay, 'home.feedContainerDisplay', 'Home feed container not visible in baseline');
    checkMetricPreserved(checks, 'home_feed_cards_preserved', baselineDomMetrics?.visibleHomeFeedCards, domMetrics?.visibleHomeFeedCards, 'visibleHomeFeedCards', 'No home feed cards visible in baseline');
  } else if (presetId === 'global-promos-zen') {
    checkDisplayHidden(checks, 'global_login_popover_hidden', baseDom.header?.loginPopoverDisplay, activeDom.header?.loginPopoverDisplay, 'header.loginPopoverDisplay', 'Login popover not visible in baseline');
    if (routeId === 'home') {
      checkMetricHidden(checks, 'home_ads_hidden', baselineDomMetrics?.visibleHomeAds, domMetrics?.visibleHomeAds, 'visibleHomeAds', 'No home ad cards visible in baseline');
      checkDisplayPreserved(checks, 'home_feed_preserved', baseDom.home?.feedContainerDisplay, activeDom.home?.feedContainerDisplay, 'home.feedContainerDisplay', 'Home feed container not visible in baseline');
      checkMetricPreserved(checks, 'home_feed_cards_preserved', baselineDomMetrics?.visibleHomeFeedCards, domMetrics?.visibleHomeFeedCards, 'visibleHomeFeedCards', 'No home feed cards visible in baseline');
    } else if (routeId === 'video') {
      checkDisplayHidden(checks, 'video_activity_banner_hidden', baseDom.video?.activityBannerDisplay, activeDom.video?.activityBannerDisplay, 'video.activityBannerDisplay', 'Activity banner not visible in baseline');
      checkDisplayHidden(checks, 'video_sidebar_ads_hidden', baseDom.video?.sidebarAdsDisplay, activeDom.video?.sidebarAdsDisplay, 'video.sidebarAdsDisplay', 'Sidebar ads not visible in baseline');
      if (baselineDomMetrics?.playerVisible === true) {
        addCheck(
          checks,
          'video_player_preserved',
          domMetrics?.playerVisible === true ? 'pass' : 'fail',
          `playerVisible: true -> ${domMetrics?.playerVisible}`
        );
      } else {
        addCheck(checks, 'video_player_preserved', 'skip', 'Player not visible in baseline');
      }
    }
  } else if (presetId === 'search-zen') {
    checkDisplayHidden(checks, 'search_tabs_hidden', baseDom.search?.tabsDisplay, activeDom.search?.tabsDisplay, 'search.tabsDisplay', 'Search tabs not visible in baseline');
    checkDisplayHidden(checks, 'search_conditions_hidden', baseDom.search?.conditionsDisplay, activeDom.search?.conditionsDisplay, 'search.conditionsDisplay', 'Search conditions not visible in baseline');
    checkMetricHidden(checks, 'search_ads_hidden', baselineDomMetrics?.visibleSearchAds, domMetrics?.visibleSearchAds, 'visibleSearchAds', 'No search ads visible in baseline');
    checkDisplayHidden(checks, 'search_card_stats_hidden', baseDom.search?.cardStatsDisplay, activeDom.search?.cardStatsDisplay, 'search.cardStatsDisplay', 'Search card stats not visible in baseline');
    checkMetricPreserved(checks, 'search_cards_preserved', baselineDomMetrics?.visibleSearchVideoCards, domMetrics?.visibleSearchVideoCards, 'visibleSearchVideoCards', 'No search video cards visible in baseline');
  } else if (presetId === 'video-zen') {
    checkDisplayHidden(checks, 'video_danmu_overlay_hidden', baseDom.video?.danmuOverlayDisplay, activeDom.video?.danmuOverlayDisplay, 'video.danmuOverlayDisplay', 'Danmu overlay not visible in baseline');
    checkDisplayHidden(checks, 'video_sending_area_hidden', baseDom.video?.sendingAreaDisplay, activeDom.video?.sendingAreaDisplay, 'video.sendingAreaDisplay', 'Danmu sending area not visible in baseline');
    checkDisplayHidden(checks, 'video_stats_hidden', baseDom.video?.statsDisplay, activeDom.video?.statsDisplay, 'video.statsDisplay', 'Video stats not visible in baseline');
    checkDisplayHidden(checks, 'video_activity_banner_hidden', baseDom.video?.activityBannerDisplay, activeDom.video?.activityBannerDisplay, 'video.activityBannerDisplay', 'Activity banner not visible in baseline');
    checkDisplayHidden(checks, 'video_comments_hidden', baseDom.video?.commentsDisplay, activeDom.video?.commentsDisplay, 'video.commentsDisplay', 'Comments not visible in baseline');
    checkDisplayHidden(checks, 'video_sidebar_ads_hidden', baseDom.video?.sidebarAdsDisplay, activeDom.video?.sidebarAdsDisplay, 'video.sidebarAdsDisplay', 'Sidebar ads not visible in baseline');
    checkMetricHidden(checks, 'video_recommended_hidden', baselineDomMetrics?.visibleRecommendedVideos, domMetrics?.visibleRecommendedVideos, 'visibleRecommendedVideos', 'No recommended videos visible in baseline');
    if (baselineDomMetrics?.playerVisible === true) {
      addCheck(
        checks,
        'video_player_preserved',
        domMetrics?.playerVisible === true ? 'pass' : 'fail',
        `playerVisible: true -> ${domMetrics?.playerVisible}`
      );
    } else {
      addCheck(checks, 'video_player_preserved', 'skip', 'Player not visible in baseline');
    }
  }

  const failed = checks.some((c) => c.status === 'fail');
  return {
    status: failed ? 'fail' : 'pass',
    checks,
  };
}

export function summarizeBilibiliLayoutFingerprint(snapshot) {
  const dom = snapshot?.dom || {};
  return {
    subdomain: dom.subdomain || null,
    pageType: dom.pageType || null,
    localeVariant: dom.localeVariant || null,
    headerLayout: dom.header?.layout || 'none',
    headerLeftItemCount: dom.header?.leftItemCount ?? 0,
    headerRightItemCount: dom.header?.rightItemCount ?? 0,
    homeFeedCards: dom.home?.feedCardCount ?? 0,
    searchVideoCards: dom.search?.videoCardCount ?? 0,
    videoRecommendedCount: dom.video?.recommendedCount ?? 0,
  };
}
