export const TWITCH_PRESETS = {
  baseline: {
    id: 'baseline',
    label: 'Baseline (all off)',
    settings: {},
  },
  'header-zen': {
    id: 'header-zen',
    label: 'Header Zen (logo/search/luna/bits/turbo)',
    settings: {
      tw_header_hideTwitchLogo: true,
      tw_header_hideSearchBar: true,
      tw_header_hideLunaIcon: true,
      tw_header_hideBitsIcon: true,
      tw_header_hideTurboIcon: true,
    },
  },
  'promos-zen': {
    id: 'promos-zen',
    label: 'Global Promos Zen (turbo/luna/bits/banners/callouts)',
    settings: {
      tw_global_hideAllPromos: true,
    },
  },
  'sidebar-home-zen': {
    id: 'sidebar-home-zen',
    label: 'Sidebar & Home Zen (live channels/viewer counts/carousel/card tags)',
    settings: {
      tw_sidebar_hideLiveChannels: true,
      tw_sidebar_hideViewerCounts: true,
      tw_home_hideCarousel: true,
      tw_home_hideCardTags: true,
    },
  },
  'browse-zen': {
    id: 'browse-zen',
    label: 'Browse Zen (banner ad/tabs/tag filter)',
    settings: {
      tw_browse_hideBannerAd: true,
      tw_browse_hideTabs: true,
      tw_browse_hideTagFilter: true,
    },
  },
  'stream-zen': {
    id: 'stream-zen',
    label: 'Stream Zen (title/viewers/goals & drops/clip/theatre)',
    settings: {
      tw_stream_hideStreamTitle: true,
      tw_stream_hideViewerCount: true,
      tw_stream_hideGoalsAndDrops: true,
      tw_stream_hideClipButton: true,
      tw_stream_hideTheatreButton: true,
    },
  },
  'chat-zen': {
    id: 'chat-zen',
    label: 'Chat Zen (leaderboard/pinned/points/input)',
    settings: {
      tw_chat_hideLeaderboard: true,
      tw_chat_hidePinnedAndHighlights: true,
      tw_chat_hideChannelPoints: true,
      tw_chat_hideChatInput: true,
    },
  },
};

export const TWITCH_ROUTES = [
  {
    site: 'twitch',
    id: 'home',
    label: 'Twitch Home',
    url: 'https://www.twitch.tv/',
    readySelector: 'nav.top-nav',
    presets: ['baseline', 'header-zen', 'promos-zen', 'sidebar-home-zen'],
  },
  {
    site: 'twitch',
    id: 'browse',
    label: 'Twitch Browse',
    url: 'https://www.twitch.tv/directory/all',
    readySelector: 'nav.top-nav',
    presets: ['baseline', 'browse-zen'],
  },
  {
    site: 'twitch',
    id: 'channel',
    label: 'Twitch Channel',
    url: 'auto',
    readySelector: '#live-channel-stream-information',
    presets: ['baseline', 'stream-zen', 'promos-zen', 'chat-zen'],
  },
];

function isVisible(display) {
  return Boolean(display && display !== 'none');
}

function isExtensionError(errText) {
  return /chrome-extension:\/\/|moz-extension:\/\/|ZenEngine|zm-test-bridge/i.test(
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

function checkNonPromoHeaderPreserved(checks, baseHeader, activeHeader, baselineDomMetrics, domMetrics) {
  const nonPromoKeys = [
    'accountDisplay',
    'loginButtonsDisplay',
    'notificationsDisplay',
    'whispersDisplay',
  ];
  const visibleAtBase = nonPromoKeys.filter((k) => isVisible(baseHeader?.[k]));
  if (visibleAtBase.length === 0) {
    addCheck(
      checks,
      'header_non_promo_controls_preserved',
      'skip',
      'No non-promo right-nav controls visible in baseline'
    );
  } else {
    const lost = visibleAtBase.filter((k) => !isVisible(activeHeader?.[k]));
    addCheck(
      checks,
      'header_non_promo_controls_preserved',
      lost.length === 0 ? 'pass' : 'fail',
      lost.length === 0
        ? `All ${visibleAtBase.length} non-promo right-nav control(s) preserved`
        : `Hidden non-promo right-nav control(s): ${lost.join(', ')}`
    );
  }

  const baseCount = baselineDomMetrics?.visibleNonPromoRightNavButtons;
  const activeCount = domMetrics?.visibleNonPromoRightNavButtons;
  if (typeof baseCount === 'number' && baseCount > 0 && typeof activeCount === 'number') {
    addCheck(
      checks,
      'header_non_promo_right_nav_buttons_preserved',
      activeCount >= baseCount ? 'pass' : 'fail',
      `visibleNonPromoRightNavButtons: ${baseCount} -> ${activeCount}`
    );
  } else {
    addCheck(
      checks,
      'header_non_promo_right_nav_buttons_preserved',
      'skip',
      'visibleNonPromoRightNavButtons metric unavailable or 0 in baseline'
    );
  }
}

export function buildTwitchRunPlan({
  browsers,
  profilesByBrowser,
  routeFilter = null,
  presetFilter = null,
  channelUrl = null,
}) {
  const knownRoutes = new Map(TWITCH_ROUTES.map((r) => [r.id, r]));
  const knownPresets = new Set(Object.keys(TWITCH_PRESETS));

  if (routeFilter && routeFilter.length > 0) {
    for (const r of routeFilter) {
      if (!knownRoutes.has(r)) {
        throw new Error(
          `Unknown route "${r}". Available routes: ${TWITCH_ROUTES.map((x) => x.id).join(', ')}`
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
      : TWITCH_ROUTES;

  const routes = [];
  for (const route of selectedRoutes) {
    const resolvedRoute =
      route.id === 'channel' && channelUrl ? { ...route, url: channelUrl } : { ...route };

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
      presets: presetIds.map((id) => TWITCH_PRESETS[id]),
    });
  }

  return { sessions, routes };
}

export function evaluateTwitchCase({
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
    activeSnapshot?.schema === 'zenmode-debug/v1' && activeSnapshot?.site === 'twitch';
  addCheck(
    checks,
    'extension_loaded',
    extLoaded ? 'pass' : 'fail',
    extLoaded
      ? `ZenEngine v${activeSnapshot.version} active on ${activeSnapshot.pathname}`
      : 'Missing valid zenmode-debug/v1 snapshot for twitch'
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
    checkDisplayHidden(checks, 'header_logo_hidden', baseDom.header?.logoDisplay, activeDom.header?.logoDisplay, 'header.logoDisplay', 'Logo not visible in baseline');
    checkDisplayHidden(checks, 'header_search_hidden', baseDom.header?.searchDisplay, activeDom.header?.searchDisplay, 'header.searchDisplay', 'Search bar not visible in baseline');
    checkDisplayHidden(checks, 'header_luna_hidden', baseDom.header?.lunaDisplay, activeDom.header?.lunaDisplay, 'header.lunaDisplay', 'Luna icon not visible in baseline');
    checkDisplayHidden(checks, 'header_bits_hidden', baseDom.header?.bitsDisplay, activeDom.header?.bitsDisplay, 'header.bitsDisplay', 'Bits icon not visible in baseline');
    checkDisplayHidden(checks, 'header_turbo_hidden', baseDom.header?.turboDisplay, activeDom.header?.turboDisplay, 'header.turboDisplay', 'Turbo promo not visible in baseline');
    checkNonPromoHeaderPreserved(checks, baseDom.header, activeDom.header, baselineDomMetrics, domMetrics);
  } else if (presetId === 'promos-zen') {
    checkDisplayHidden(checks, 'promos_turbo_hidden', baseDom.header?.turboDisplay, activeDom.header?.turboDisplay, 'header.turboDisplay', 'Turbo promo not visible in baseline');
    checkNonPromoHeaderPreserved(checks, baseDom.header, activeDom.header, baselineDomMetrics, domMetrics);

    checkDisplayHidden(checks, 'home_signup_banner_hidden', baseDom.home?.signupBannerDisplay, activeDom.home?.signupBannerDisplay, 'home.signupBannerDisplay', 'Signup banner not visible in baseline');
    if (baselineDomMetrics?.stickyFooterNonPromoVisible === true) {
      addCheck(
        checks,
        'promos_sticky_footer_non_promo_preserved',
        domMetrics?.stickyFooterNonPromoVisible === true ? 'pass' : 'fail',
        `stickyFooterNonPromoVisible: true -> ${domMetrics?.stickyFooterNonPromoVisible}`
      );
    } else {
      addCheck(
        checks,
        'promos_sticky_footer_non_promo_preserved',
        'skip',
        'No non-promo sticky footer visible in baseline'
      );
    }

    if (routeId === 'channel') {
      checkDisplayHidden(
        checks,
        'chat_private_callout_hidden',
        baseDom.chat?.privateCalloutDisplay,
        activeDom.chat?.privateCalloutDisplay,
        'chat.privateCalloutDisplay',
        'Chat private callout not visible in baseline'
      );
      if (baselineDomMetrics?.chatCalloutNonPromoVisible === true) {
        addCheck(
          checks,
          'chat_callout_non_promo_preserved',
          domMetrics?.chatCalloutNonPromoVisible === true ? 'pass' : 'fail',
          `chatCalloutNonPromoVisible: true -> ${domMetrics?.chatCalloutNonPromoVisible}`
        );
      } else {
        addCheck(
          checks,
          'chat_callout_non_promo_preserved',
          'skip',
          'No non-promo chat callout visible in baseline'
        );
      }
      checkDisplayPreserved(
        checks,
        'chat_input_preserved',
        baseDom.chat?.inputDisplay,
        activeDom.chat?.inputDisplay,
        'chat.inputDisplay',
        'Chat input not visible in baseline'
      );
    }
  } else if (presetId === 'sidebar-home-zen') {
    checkDisplayHidden(checks, 'sidebar_live_channels_hidden', baseDom.sidebar?.liveSectionDisplay, activeDom.sidebar?.liveSectionDisplay, 'sidebar.liveSectionDisplay', 'Live channels section not visible in baseline');
    checkMetricHidden(checks, 'sidebar_viewer_counts_hidden', baselineDomMetrics?.visibleSidebarViewerCounts, domMetrics?.visibleSidebarViewerCounts, 'visibleSidebarViewerCounts', 'No sidebar viewer counts visible in baseline');
    checkDisplayHidden(checks, 'home_carousel_hidden', baseDom.home?.carouselDisplay, activeDom.home?.carouselDisplay, 'home.carouselDisplay', 'Home carousel not visible in baseline');
    checkMetricHidden(checks, 'home_card_tags_hidden', baselineDomMetrics?.visibleHomeCardTags, domMetrics?.visibleHomeCardTags, 'visibleHomeCardTags', 'No home card tags visible in baseline');
    checkDisplayPreserved(checks, 'home_main_content_preserved', baseDom.home?.mainContentDisplay, activeDom.home?.mainContentDisplay, 'home.mainContentDisplay', 'Home main content not visible in baseline');
  } else if (presetId === 'browse-zen') {
    checkDisplayHidden(checks, 'browse_banner_ad_hidden', baseDom.browse?.bannerAdDisplay, activeDom.browse?.bannerAdDisplay, 'browse.bannerAdDisplay', 'Browse banner ad not visible in baseline');
    checkDisplayHidden(checks, 'browse_tabs_hidden', baseDom.browse?.tabsDisplay, activeDom.browse?.tabsDisplay, 'browse.tabsDisplay', 'Browse tabs not visible in baseline');
    checkDisplayHidden(checks, 'browse_filter_bar_hidden', baseDom.browse?.filterBarDisplay, activeDom.browse?.filterBarDisplay, 'browse.filterBarDisplay', 'Browse filter bar not visible in baseline');
    if (typeof baselineDomMetrics?.browseVisibleCards === 'number' && baselineDomMetrics.browseVisibleCards > 0) {
      addCheck(
        checks,
        'browse_cards_preserved',
        typeof domMetrics?.browseVisibleCards === 'number' && domMetrics.browseVisibleCards > 0 ? 'pass' : 'fail',
        `browseVisibleCards: ${baselineDomMetrics.browseVisibleCards} -> ${domMetrics?.browseVisibleCards}`
      );
    } else {
      addCheck(checks, 'browse_cards_preserved', 'skip', 'No browse cards visible in baseline');
    }
  } else if (presetId === 'stream-zen') {
    checkDisplayHidden(checks, 'stream_title_hidden', baseDom.stream?.titleDisplay, activeDom.stream?.titleDisplay, 'stream.titleDisplay', 'Stream title not visible in baseline');
    checkDisplayHidden(checks, 'stream_viewer_count_hidden', baseDom.stream?.viewerCountDisplay, activeDom.stream?.viewerCountDisplay, 'stream.viewerCountDisplay', 'Viewer count not visible in baseline');
    checkDisplayHidden(checks, 'stream_clip_btn_hidden', baseDom.stream?.clipBtnDisplay, activeDom.stream?.clipBtnDisplay, 'stream.clipBtnDisplay', 'Clip button not visible in baseline');
    checkDisplayHidden(checks, 'stream_theatre_btn_hidden', baseDom.stream?.theatreBtnDisplay, activeDom.stream?.theatreBtnDisplay, 'stream.theatreBtnDisplay', 'Theatre button not visible in baseline');

    const hasGoalBaseline =
      (baseDom.stream?.goalsAndDropsCount || 0) > 0 ||
      (baselineDomMetrics?.visibleAboutGoalCards || 0) > 0;
    if (hasGoalBaseline) {
      addCheck(
        checks,
        'stream_goals_and_drops_hidden',
        domMetrics?.visibleAboutGoalCards === 0 ? 'pass' : 'fail',
        `visibleAboutGoalCards: ${baselineDomMetrics?.visibleAboutGoalCards ?? 'n/a'} (snapshot goalsAndDropsCount=${baseDom.stream?.goalsAndDropsCount ?? 0}) -> ${domMetrics?.visibleAboutGoalCards}`
      );
    } else {
      addCheck(checks, 'stream_goals_and_drops_hidden', 'skip', 'No goals or drops visible in baseline');
    }

    checkDisplayPreserved(checks, 'stream_about_panel_preserved', baseDom.stream?.aboutPanelDisplay, activeDom.stream?.aboutPanelDisplay, 'stream.aboutPanelDisplay', 'About panel not visible in baseline');
    if (baselineDomMetrics?.playerVisible === true) {
      addCheck(
        checks,
        'stream_player_preserved',
        domMetrics?.playerVisible !== false ? 'pass' : 'fail',
        `playerVisible: true -> ${domMetrics?.playerVisible}`
      );
    } else {
      addCheck(checks, 'stream_player_preserved', 'skip', 'Player not visible in baseline');
    }
    if (typeof baselineDomMetrics?.visibleNonGoalAboutRegions === 'number' && baselineDomMetrics.visibleNonGoalAboutRegions > 0) {
      addCheck(
        checks,
        'stream_non_goal_about_regions_preserved',
        domMetrics?.visibleNonGoalAboutRegions === baselineDomMetrics.visibleNonGoalAboutRegions ? 'pass' : 'fail',
        `visibleNonGoalAboutRegions: ${baselineDomMetrics.visibleNonGoalAboutRegions} -> ${domMetrics?.visibleNonGoalAboutRegions}`
      );
    } else {
      addCheck(
        checks,
        'stream_non_goal_about_regions_preserved',
        'skip',
        'No non-goal about regions visible in baseline'
      );
    }
  } else if (presetId === 'chat-zen') {
    checkMetricHidden(checks, 'chat_leaderboard_hidden', baselineDomMetrics?.visibleLeaderboards, domMetrics?.visibleLeaderboards, 'visibleLeaderboards', 'No chat leaderboard visible in baseline');
    checkMetricHidden(checks, 'chat_highlights_hidden', baselineDomMetrics?.visibleHighlights, domMetrics?.visibleHighlights, 'visibleHighlights', 'No pinned/highlight cards visible in baseline');
    checkDisplayHidden(checks, 'chat_channel_points_hidden', baseDom.chat?.channelPointsDisplay, activeDom.chat?.channelPointsDisplay, 'chat.channelPointsDisplay', 'Channel points summary not visible in baseline');
    checkDisplayHidden(checks, 'chat_input_hidden', baseDom.chat?.inputDisplay, activeDom.chat?.inputDisplay, 'chat.inputDisplay', 'Chat input not visible in baseline');
    if (baselineDomMetrics?.playerVisible === true) {
      addCheck(
        checks,
        'stream_player_preserved',
        domMetrics?.playerVisible !== false ? 'pass' : 'fail',
        `playerVisible: true -> ${domMetrics?.playerVisible}`
      );
    } else {
      addCheck(checks, 'stream_player_preserved', 'skip', 'Player not visible in baseline');
    }
  }

  const failed = checks.some((c) => c.status === 'fail');
  return {
    status: failed ? 'fail' : 'pass',
    checks,
  };
}

export function summarizeTwitchLayoutFingerprint(snapshot) {
  const dom = snapshot?.dom || {};
  return {
    pageType: dom.pageType || null,
    headerPresent: Boolean(dom.header?.present),
    hasAccount: isVisible(dom.header?.accountDisplay),
    hasLoginButtons: isVisible(dom.header?.loginButtonsDisplay),
    hasTurboPromo: isVisible(dom.header?.turboDisplay),
    hasSignupBanner: isVisible(dom.home?.signupBannerDisplay),
    sidebarSections: dom.sidebar?.sectionCount ?? 0,
    streamGoalsCount: dom.stream?.goalsAndDropsCount ?? 0,
    chatHasLeaderboard: (dom.chat?.leaderboardCount || 0) > 0,
    chatHasPrivateCallout: isVisible(dom.chat?.privateCalloutDisplay),
  };
}
