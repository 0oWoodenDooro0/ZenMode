export const YOUTUBE_PRESETS = {
  baseline: {
    id: 'baseline',
    label: 'Baseline (all off)',
    settings: {},
  },
  'header-zen': {
    id: 'header-zen',
    label: 'Header Zen (sidebar/logo/search/voice/create/notifications/account)',
    settings: {
      yt_header_hideSidebar: true,
      yt_header_hideYoutubeLogo: true,
      yt_header_hideSearchBar: true,
      yt_header_hideMircophoneSearchIcon: true,
      yt_header_hideCreateIcon: true,
      yt_header_hideNotificationsIcon: true,
      yt_header_hideAccountIcon: true,
    },
  },
  'home-zen': {
    id: 'home-zen',
    label: 'Home Zen (tabs/shorts/ads/progress/shelves + 5 cols)',
    settings: {
      yt_home_hideTabs: true,
      yt_home_hideShorts: true,
      yt_home_hideAds: true,
      yt_home_hideWatchedProgress: true,
      yt_home_hideFeedShelves: true,
      yt_home_videosPerRowAuto: false,
      yt_home_videosPerRow: '5',
    },
  },
  'sidebar-home-panel': {
    id: 'sidebar-home-panel',
    label: 'Sidebar Hide Home Panel (A/B safety)',
    settings: {
      yt_sidebar_hideHomePanel: true,
    },
  },
  'sidebar-you-subs': {
    id: 'sidebar-you-subs',
    label: 'Sidebar Hide Your videos/channel + sign-in promo + YouTube panel',
    settings: {
      yt_sidebar_hideYourVideosButton: true,
      yt_sidebar_hideYourChannelButton: true,
      yt_sidebar_hideSignInPromo: true,
      yt_sidebar_hideYoutubePanel: true,
    },
  },
  'sidebar-explore-footer': {
    id: 'sidebar-explore-footer',
    label: 'Sidebar Hide Explore / YouTube / Footer',
    settings: {
      yt_sidebar_hideExplorePanel: true,
      yt_sidebar_hideYoutubePanel: true,
      yt_sidebar_hideFooter: true,
    },
  },
  'search-zen': {
    id: 'search-zen',
    label: 'Search Zen (shorts + people also search + AI summaries + watch progress)',
    settings: {
      yt_search_hideShorts: true,
      yt_search_hidePeopleAlsoSearchFor: true,
      yt_search_hideAiSummaries: true,
      yt_search_hideWatchedProgress: true,
    },
  },
  'search-chapters': {
    id: 'search-chapters',
    label: 'Search Hide Chapters (preserves AI summaries)',
    settings: {
      yt_search_hideChapters: true,
    },
  },
  'watch-zen': {
    id: 'watch-zen',
    label: 'Watch Zen (metadata/actions/store/comments/suggested/player UI/progress)',
    settings: {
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
  },
  'subscriptions-zen': {
    id: 'subscriptions-zen',
    label: 'Subscriptions Zen (hide shorts + most relevant + progress + 5 cols)',
    settings: {
      yt_subscriptions_hideShorts: true,
      yt_subscriptions_hideMostRelevant: true,
      yt_subscriptions_hideWatchedProgress: true,
      yt_subscriptions_videosPerRowAuto: false,
      yt_subscriptions_videosPerRow: '5',
    },
  },
  'channel-zen': {
    id: 'channel-zen',
    label: 'Channel Zen (hide watched progress + 5 cols)',
    settings: {
      yt_channel_hideWatchedProgress: true,
      yt_channel_videosPerRowAuto: false,
      yt_channel_videosPerRow: '5',
    },
  },
};

export const YOUTUBE_ROUTES = [
  {
    id: 'home',
    label: 'Home',
    url: 'https://www.youtube.com/',
    readySelector: 'ytd-app',
    openGuide: true,
    presets: [
      'baseline',
      'header-zen',
      'home-zen',
      'sidebar-home-panel',
      'sidebar-you-subs',
      'sidebar-explore-footer',
    ],
  },
  {
    id: 'search',
    label: 'Search',
    url: 'https://www.youtube.com/results?search_query=lofi+hip+hop',
    readySelector: 'ytd-search',
    openGuide: false,
    presets: ['baseline', 'search-zen', 'search-chapters'],
  },
  {
    id: 'watch',
    label: 'Watch',
    url: 'https://www.youtube.com/watch?v=jNQXAC9IVRw',
    readySelector: 'ytd-watch-flexy',
    openGuide: false,
    presets: ['baseline', 'watch-zen'],
  },
  {
    id: 'subscriptions',
    label: 'Subscriptions',
    url: 'https://www.youtube.com/feed/subscriptions',
    readySelector: 'ytd-app',
    openGuide: false,
    presets: ['baseline', 'subscriptions-zen'],
  },
  {
    id: 'channel',
    label: 'Channel (bleed check + channel zen)',
    url: 'https://www.youtube.com/@YouTube/videos',
    readySelector: 'ytd-browse',
    openGuide: false,
    presets: ['baseline', 'home-zen', 'channel-zen'],
  },
];

export function buildRunPlan({
  browsers,
  profilesByBrowser,
  routeFilter = null,
  presetFilter = null,
  watchUrl = null,
}) {
  const knownRoutes = new Map(YOUTUBE_ROUTES.map((r) => [r.id, r]));
  const knownPresets = new Set(Object.keys(YOUTUBE_PRESETS));

  if (routeFilter && routeFilter.length > 0) {
    for (const r of routeFilter) {
      if (!knownRoutes.has(r)) {
        throw new Error(
          `Unknown route "${r}". Available routes: ${YOUTUBE_ROUTES.map((x) => x.id).join(', ')}`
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
      : YOUTUBE_ROUTES;

  const routes = [];
  for (const route of selectedRoutes) {
    const resolvedRoute =
      route.id === 'watch' && watchUrl ? { ...route, url: watchUrl } : { ...route };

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
      presets: presetIds.map((id) => YOUTUBE_PRESETS[id]),
    });
  }

  return { sessions, routes };
}