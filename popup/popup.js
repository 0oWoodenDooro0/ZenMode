const siteConfig = [
  {
    regex: /youtube\.com$/,
    siteKey: "youtube",
    prefix: "yt",
    inspector: true,
    categories: [
      {
        name: "Global",
        options: [
          { id: "hideAllShorts", label: "Hide All Shorts", default: false },
          { id: "hideAllAds", label: "Hide All Ads & Promos", default: false },
        ]
      },
      {
        name: "Header",
        options: [
          { id: "hideSidebar", label: "Hide Sidebar", default: false, subgroup: "Left" },
          { id: "hideYoutubeLogo", label: "Hide YouTube Logo", default: false, subgroup: "Left" },
          { id: "hideCountryCode", label: "Hide Country Code", default: false, subgroup: "Left" },
          { id: "hideLogoDoodle", label: "Hide Logo Doodle", default: false, subgroup: "Left" },
          { id: "hideSearchBar", label: "Hide Search Bar", default: false, subgroup: "Search" },
          { id: "hideSearchSuggestions", label: "Hide Search Suggestions", default: false, subgroup: "Search" },
          { id: "hideMircophoneSearchIcon", label: "Hide Microphone Search Icon", default: false, subgroup: "Search" },
          { id: "hideCreateIcon", label: "Hide Create Icon", default: false, subgroup: "Right" },
          { id: "hideNotificationsIcon", label: "Hide Notifications Icon", default: false, subgroup: "Right" },
          { id: "hideNotificationsBadge", label: "Hide Notifications Badge", default: false, subgroup: "Right", indent: true },
          { id: "hideAccountIcon", label: "Hide Account Icon", default: false, subgroup: "Right" },
          { id: "hideSignInButton", label: "Hide Sign In Button", default: false, subgroup: "Right" },
        ]
      },
      {
        name: "Sidebar",
        options: [
          { id: "hideHomePanel", label: "Hide Home Panel", default: false, subgroup: "Home" },
          { id: "hideHomeButton", label: "Hide Home Button", default: false, subgroup: "Home", indent: true },
          { id: "hideShortsButton", label: "Hide Shorts Button", default: false, subgroup: "Home", indent: true },
          { id: "hideSubscriptionsButton", label: "Hide Subscriptions Button", default: false, subgroup: "Home", indent: true },
          { id: "hideSubscriptionsPanel", label: "Hide Subscriptions Panel", default: false, subgroup: "Subscriptions" },
          { id: "hideAllSubscriptionsButton", label: "Hide All Subscriptions Button", default: false, subgroup: "Subscriptions", indent: true },
          { id: "hideSubscriptionsBadges", label: "Hide Subscriptions Badges", default: false, subgroup: "Subscriptions", indent: true },
          { id: "hideYouPanel", label: "Hide You Panel", default: false, subgroup: "You" },
          { id: "hideYouButton", label: "Hide You Button", default: false, subgroup: "You", indent: true },
          { id: "hideYourChannelButton", label: "Hide Your Channel Button", default: false, subgroup: "You", indent: true },
          { id: "hideHistoryButton", label: "Hide History Button", default: false, subgroup: "You", indent: true },
          { id: "hidePlaylistsButton", label: "Hide Playlists Button", default: false, subgroup: "You", indent: true },
          { id: "hideWatchLaterButton", label: "Hide Watch Later Button", default: false, subgroup: "You", indent: true },
          { id: "hideLikedVideosButton", label: "Hide Liked Videos Button", default: false, subgroup: "You", indent: true },
          { id: "hideYourVideosButton", label: "Hide Your Videos Button", default: false, subgroup: "You", indent: true },
          { id: "hideDownloadsButton", label: "Hide Downloads Button", default: false, subgroup: "You", indent: true },
          { id: "hideClipsButton", label: "Hide Clips Button", default: false, subgroup: "You", indent: true },
          { id: "hideCoursesButton", label: "Hide Courses Button", default: false, subgroup: "You", indent: true },
          { id: "hideExplorePanel", label: "Hide Explore Panel", default: false, subgroup: "Explore" },
          { id: "hideMusicButton", label: "Hide Music Button", default: false, subgroup: "Explore", indent: true },
          { id: "hideMoviesButton", label: "Hide Movies Button", default: false, subgroup: "Explore", indent: true },
          { id: "hideLiveButton", label: "Hide Live Button", default: false, subgroup: "Explore", indent: true },
          { id: "hideGamingButton", label: "Hide Gaming Button", default: false, subgroup: "Explore", indent: true },
          { id: "hidePodcastsButton", label: "Hide Podcasts Button", default: false, subgroup: "Explore", indent: true },
          { id: "hidePlayablesButton", label: "Hide Playables Button", default: false, subgroup: "Explore", indent: true },
          { id: "hideYoutubePanel", label: "Hide YouTube Panel", default: false, subgroup: "More from YouTube" },
          { id: "hideYoutubePremiumButton", label: "Hide YouTube Premium Button", default: false, subgroup: "More from YouTube", indent: true },
          { id: "hideYoutubeMusicButton", label: "Hide YouTube Music Button", default: false, subgroup: "More from YouTube", indent: true },
          { id: "hideYoutubeKidsButton", label: "Hide YouTube Kids Button", default: false, subgroup: "More from YouTube", indent: true },
          { id: "hideYoutubeLabsButton", label: "Hide YouTube Labs Button", default: false, subgroup: "More from YouTube", indent: true },
          { id: "hideMembershipsButton", label: "Hide Memberships Button", default: false, subgroup: "More from YouTube", indent: true },
          { id: "hideSettingsPanel", label: "Hide Settings Panel", default: false, subgroup: "Settings & Footer" },
          { id: "hideSettingsButton", label: "Hide Settings Button", default: false, subgroup: "Settings & Footer", indent: true },
          { id: "hideReportHistoryButton", label: "Hide Report History Button", default: false, subgroup: "Settings & Footer", indent: true },
          { id: "hideHelpButton", label: "Hide Help Button", default: false, subgroup: "Settings & Footer", indent: true },
          { id: "hideFeedbackButton", label: "Hide Feedback Button", default: false, subgroup: "Settings & Footer", indent: true },
          { id: "hideSignInPromo", label: "Hide Sign In Promo", default: false, subgroup: "Settings & Footer" },
          { id: "hideFooter", label: "Hide Footer", default: false, subgroup: "Settings & Footer" },
        ]
      },
      {
        name: "Home",
        options: [
          { id: "hideTabs", label: "Hide Tabs", default: false, subgroup: "Top & Feed" },
          { id: "hideFeedNudge", label: "Hide Feed Nudge", default: false, subgroup: "Top & Feed" },
          { id: "hideAllVideos", label: "Hide All Videos", default: false, subgroup: "Top & Feed" },
          { id: "hideShorts", label: "Hide Shorts", default: false, subgroup: "Top & Feed" },
          { id: "hideAds", label: "Hide Ads", default: false, subgroup: "Top & Feed" },
          { id: "hideFeedShelves", label: "Hide Feed Shelves", default: false, subgroup: "Top & Feed" },
          { id: "hideMixes", label: "Hide Mixes", default: false, subgroup: "Top & Feed" },
          { id: "hideLiveVideos", label: "Hide Live Videos", default: false, subgroup: "Top & Feed" },
          { id: "hideWatchedProgress", label: "Hide Watch Progress", default: false, subgroup: "Video Cards" },
          { id: "hideVideoBadges", label: "Hide Video Badges", default: false, subgroup: "Video Cards" },
          { id: "hideThumbnailPreview", label: "Hide Hover Preview", default: false, subgroup: "Video Cards" },
          { id: "videosPerRowAuto", label: "Videos Per Row Auto", type: "checkbox", default: false, subgroup: "Layout" },
          { id: "videosPerRow", label: "Videos Per Row", type: "range", min: 3, max: 8, default: 3, subgroup: "Layout" },
        ]
      },
      {
        name: "Video",
        options: [
          { id: "hideAmbientMode", label: "Hide Ambient Mode", default: false, subgroup: "Player & Controls" },
          { id: "hidePaidPromotion", label: "Hide Paid Promotion", default: false, subgroup: "Player & Controls" },
          { id: "hideWatermark", label: "Hide Watermark", default: false, subgroup: "Player & Controls" },
          { id: "hideInfoCards", label: "Hide Info Cards", default: false, subgroup: "Player & Controls" },
          { id: "hideEndscreenCards", label: "Hide Endscreen Cards", default: false, subgroup: "Player & Controls" },
          { id: "hideFullscreenGrid", label: "Hide Fullscreen Grid", default: false, subgroup: "Player & Controls" },
          { id: "hideMostReplayed", label: "Hide Most Replayed", default: false, subgroup: "Player & Controls" },
          { id: "hideNextButton", label: "Hide Next Button", default: false, subgroup: "Player & Controls" },
          { id: "hideAutoplayToggle", label: "Hide Autoplay Toggle", default: false, subgroup: "Player & Controls" },
          { id: "hideMiniplayerButton", label: "Hide Miniplayer Button", default: false, subgroup: "Player & Controls" },
          { id: "hideTheaterButton", label: "Hide Theater Button", default: false, subgroup: "Player & Controls" },
          { id: "hideCastButton", label: "Hide Cast Button", default: false, subgroup: "Player & Controls" },
          { id: "hideTitle", label: "Hide Title", default: false, subgroup: "Below Video & Actions" },
          { id: "hideChannelInfo", label: "Hide Channel Info", default: false, subgroup: "Below Video & Actions" },
          { id: "hideSubscribersCount", label: "Hide Subscribers Count", default: false, subgroup: "Below Video & Actions" },
          { id: "hideJoinButton", label: "Hide Join Button", default: false, subgroup: "Below Video & Actions" },
          { id: "hideSubscribeButton", label: "Hide Subscribe Button", default: false, subgroup: "Below Video & Actions" },
          { id: "hideSubscribedButton", label: "Hide Subscribed Button", default: false, subgroup: "Below Video & Actions" },
          { id: "hideLikesDislikesButton", label: "Hide Likes/Dislikes Button", default: false, subgroup: "Below Video & Actions" },
          { id: "hideShareButton", label: "Hide Share Button", default: false, subgroup: "Below Video & Actions" },
          { id: "hideAskButton", label: "Hide Ask Button", default: false, subgroup: "Below Video & Actions" },
          { id: "hideHypeButton", label: "Hide Hype Button", default: false, subgroup: "Below Video & Actions" },
          { id: "hideShopButton", label: "Hide Shop Button", default: false, subgroup: "Below Video & Actions" },
          { id: "hideSaveButton", label: "Hide Save Button", default: false, subgroup: "Below Video & Actions" },
          { id: "hideThanksButton", label: "Hide Thanks Button", default: false, subgroup: "Below Video & Actions" },
          { id: "hideDownloadButton", label: "Hide Download Button", default: false, subgroup: "Below Video & Actions" },
          { id: "hideClipButton", label: "Hide Clip Button", default: false, subgroup: "Below Video & Actions" },
          { id: "hideReportButton", label: "Hide Report Button", default: false, subgroup: "Below Video & Actions" },
          { id: "hideCollaspedButton", label: "Hide Collapsed Button", default: false, subgroup: "Below Video & Actions" },
          { id: "hideDescription", label: "Hide Description", default: false, subgroup: "Description & Panels" },
          { id: "hideChapters", label: "Hide Chapters", default: false, subgroup: "Description & Panels" },
          { id: "hideGameAndCategory", label: "Hide Game And Category", default: false, subgroup: "Description & Panels" },
          { id: "hideStore", label: "Hide Store", default: false, subgroup: "Description & Panels" },
          { id: "hideComments", label: "Hide Comments", default: false, subgroup: "Comments" },
          { id: "hideCommentInput", label: "Hide Comment Input", default: false, subgroup: "Comments" },
          { id: "hideCommentsAvatars", label: "Hide Comments Avatars", default: false, subgroup: "Comments" },
          { id: "hideCommentBadges", label: "Hide Comment Badges", default: false, subgroup: "Comments" },
          { id: "hideCommentsReplies", label: "Hide Comments Replies", default: false, subgroup: "Comments" },
          { id: "hideLivePremiumChat", label: "Hide Live/Premium Chat", default: false, subgroup: "Right Sidebar" },
          { id: "hideAdPanel", label: "Hide Ad Panel", default: false, subgroup: "Right Sidebar" },
          { id: "hideSuggestedVideos", label: "Hide Suggested Videos", default: false, subgroup: "Right Sidebar" },
          { id: "hideSuggestedVideosTabs", label: "Hide Suggested Videos Tabs", default: false, subgroup: "Right Sidebar" },
          { id: "hideSuggestedShorts", label: "Hide Suggested Shorts", default: false, subgroup: "Right Sidebar" },
          { id: "hideSuggestedMixes", label: "Hide Suggested Mixes", default: false, subgroup: "Right Sidebar" },
          { id: "hideSuggestedLive", label: "Hide Suggested Live", default: false, subgroup: "Right Sidebar" },
          { id: "hideWatchAndPlay", label: "Hide Watch and Play", default: false, subgroup: "Right Sidebar" },
          { id: "hideWatchedProgress", label: "Hide Watch Progress", default: false, subgroup: "Right Sidebar" },
        ]
      },
      {
        name: "Search",
        options: [
          { id: "hideSearchChips", label: "Hide Filter Chips", default: false },
          { id: "hideAds", label: "Hide Ads", default: false },
          { id: "hideShorts", label: "Hide Shorts", default: false },
          { id: "hideAiSummaries", label: "Hide AI Summaries", default: false },
          { id: "hideOfficialCards", label: "Hide Official Cards", default: false },
          { id: "hidePeopleAlsoSearchFor", label: "Hide People Also Search For", default: false },
          { id: "hideSearchShelves", label: "Hide Search Shelves", default: false },
          { id: "hideChapters", label: "Hide Chapters", default: false },
          { id: "hideWatchedProgress", label: "Hide Watch Progress", default: false },
        ]
      },
      {
        name: "Subscriptions",
        options: [
          { id: "hideHeaderControls", label: "Hide Header Controls", default: false, subgroup: "Feed" },
          { id: "hideMostRelevant", label: "Hide Most Relevant", default: false, subgroup: "Feed" },
          { id: "hideShorts", label: "Hide Shorts", default: false, subgroup: "Feed" },
          { id: "hideLiveVideos", label: "Hide Live & Upcoming", default: false, subgroup: "Feed" },
          { id: "hideMembersOnly", label: "Hide Members-Only Videos", default: false, subgroup: "Feed" },
          { id: "hideWatchedVideos", label: "Hide Watched Videos", default: false, subgroup: "Feed" },
          { id: "hideWatchedProgress", label: "Hide Watch Progress", default: false, subgroup: "Feed" },
          { id: "videosPerRowAuto", label: "Videos Per Row Auto", type: "checkbox", default: false, subgroup: "Layout" },
          { id: "videosPerRow", label: "Videos Per Row", type: "range", min: 3, max: 8, default: 3, clearOnReset: true, subgroup: "Layout" },
        ]
      },
      {
        name: "Channel",
        options: [
          { id: "hideBanner", label: "Hide Banner", default: false, subgroup: "Header & Content" },
          { id: "hideTrailer", label: "Hide Autoplay Trailer", default: false, subgroup: "Header & Content" },
          { id: "hideShorts", label: "Hide Shorts", default: false, subgroup: "Header & Content" },
          { id: "hidePosts", label: "Hide Posts", default: false, subgroup: "Header & Content" },
          { id: "hideStore", label: "Hide Store", default: false, subgroup: "Header & Content" },
          { id: "hideWatchedProgress", label: "Hide Watch Progress", default: false, subgroup: "Header & Content" },
          { id: "videosPerRowAuto", label: "Videos Per Row Auto", type: "checkbox", default: false, subgroup: "Layout" },
          { id: "videosPerRow", label: "Videos Per Row", type: "range", min: 3, max: 8, default: 3, clearOnReset: true, subgroup: "Layout" },
        ]
      },
      {
        name: "Shorts",
        options: [
          { id: "redirectToWatch", label: "Redirect to Watch", default: false },
          { id: "hideNavArrows", label: "Hide Navigation Arrows", default: false },
          { id: "hideActionButtons", label: "Hide Action Buttons", default: false },
          { id: "hideOverlayInfo", label: "Hide Overlay Info", default: false },
        ]
      },
    ]
  },
  {
    regex: /twitch\.tv$/,
    siteKey: "twitch",
    prefix: "tw",
    inspector: true,
    categories: [
      {
        name: "Global",
        options: [
          { id: "hideAllPromos", label: "Hide All Promos", default: false },
          { id: "hideAllViewerCounts", label: "Hide All Viewer Counts", default: false },
        ]
      },
      {
        name: "Header",
        options: [
          { id: "hideTwitchLogo", label: "Hide Twitch Logo", default: false, subgroup: "Left" },
          { id: "hideFollowing", label: "Hide Following", default: false, subgroup: "Left" },
          { id: "hideBrowse", label: "Hide Browse", default: false, subgroup: "Left" },
          { id: "hideMoreOptions", label: "Hide More Options", default: false, subgroup: "Left" },
          { id: "hideSearchBar", label: "Hide Search Bar", default: false, subgroup: "Search" },
          { id: "hideSearchSuggestions", label: "Hide Search Suggestions", default: false, subgroup: "Search", indent: true },
          { id: "hideLunaIcon", label: "Hide Luna Icon", default: false, subgroup: "Right" },
          { id: "hidePrimeBadge", label: "Hide Prime / Drops Badge", default: false, subgroup: "Right", indent: true },
          { id: "hideNotificationsIcon", label: "Hide Notifications Icon", default: false, subgroup: "Right" },
          { id: "hideNotificationsBadge", label: "Hide Notification Badge Only", default: false, subgroup: "Right", indent: true },
          { id: "hideWhispersIcon", label: "Hide Whispers Icon", default: false, subgroup: "Right" },
          { id: "hideBitsIcon", label: "Hide Bits Icon", default: false, subgroup: "Right" },
          { id: "hideTurboIcon", label: "Hide Turbo Icon", default: false, subgroup: "Right" },
          { id: "hideAccountIcon", label: "Hide Account Icon", default: false, subgroup: "Right" },
          { id: "hideLoginButtons", label: "Hide Log In / Sign Up Buttons", default: false, subgroup: "Right" },
        ]
      },
      {
        name: "Sidebar",
        options: [
          { id: "hideSidebar", label: "Hide Entire Sidebar", default: false, subgroup: "Layout" },
          { id: "hideStories", label: "Hide Stories", default: false, subgroup: "Sections" },
          { id: "hideFollowedChannels", label: "Hide Followed Channels", default: false, subgroup: "Sections" },
          { id: "hideOfflineChannels", label: "Hide Offline Channels", default: false, subgroup: "Sections", indent: true },
          { id: "hideLiveChannels", label: "Hide Live Channels", default: false, subgroup: "Sections" },
          { id: "hideRecommendedCategories", label: "Hide Recommended Categories", default: false, subgroup: "Sections" },
          { id: "hideSimilarChannels", label: "Hide Viewers Also Watch", default: false, subgroup: "Sections" },
          { id: "hideViewerCounts", label: "Hide Live Viewer Counts", default: false, subgroup: "Channel Cards" },
          { id: "hideGameName", label: "Hide Game / Category Subtitle", default: false, subgroup: "Channel Cards" },
        ]
      },
      {
        name: "Home",
        options: [
          { id: "hideAllStream", label: "Hide All Stream", default: false, subgroup: "Feed & Banners" },
          { id: "hideCarousel", label: "Hide Carousel", default: false, subgroup: "Feed & Banners" },
          { id: "hideShelves", label: "Hide Recommended Shelves", default: false, subgroup: "Feed & Banners" },
          { id: "hideSignupBanner", label: "Hide Logged-Out Signup Banner", default: false, subgroup: "Feed & Banners" },
          { id: "hideClipsAndStories", label: "Hide Clips & Stories Shelves", default: false, subgroup: "Feed & Banners" },
          { id: "hideCardTags", label: "Hide Card Tags", default: false, subgroup: "Stream Cards" },
          { id: "hideCardViewerCounts", label: "Hide Card Viewer Counts & LIVE Badges", default: false, subgroup: "Stream Cards" },
        ]
      },
      {
        name: "Browse",
        options: [
          { id: "hideBannerAd", label: "Hide Browse Banner Ad Slot", default: false },
          { id: "hideTabs", label: "Hide Browse Tabs", default: false },
          { id: "hideTagFilter", label: "Hide Tag Filter & Sort Bar", default: false },
          { id: "hidePromotedStreams", label: "Hide Promoted / Sponsored Streams", default: false },
          { id: "hideCategoryTags", label: "Hide Category Tags", default: false },
        ]
      },
      {
        name: "Stream",
        options: [
          { id: "hideExtensionsOverlay", label: "Hide Player Extensions Overlay & Dock", default: false, subgroup: "Player & Overlays" },
          { id: "hideClipButton", label: "Hide Clip Button in Player", default: false, subgroup: "Player & Overlays" },
          { id: "hideTheatreButton", label: "Hide Theatre Mode Button", default: false, subgroup: "Player & Overlays" },
          { id: "hideLiveBadge", label: "Hide Live Badge Overlay", default: false, subgroup: "Player & Overlays" },
          { id: "hideStreamTitle", label: "Hide Stream Title", default: false, subgroup: "Stream Metadata & Info" },
          { id: "hideViewerCount", label: "Hide Viewer Count", default: false, subgroup: "Stream Metadata & Info" },
          { id: "hideUptime", label: "Hide Stream Uptime", default: false, subgroup: "Stream Metadata & Info" },
          { id: "hideCategoryAndTags", label: "Hide Game Category & Stream Tags", default: false, subgroup: "Stream Metadata & Info" },
          { id: "hideGoalsAndDrops", label: "Hide Creator Goals & Drops Callouts", default: false, subgroup: "Stream Metadata & Info" },
          { id: "hideFollowButton", label: "Hide Follow Button", default: false, subgroup: "Action Buttons" },
          { id: "hideFollowedButton", label: "Hide Followed Button", default: false, subgroup: "Action Buttons" },
          { id: "hideNotificationButton", label: "Hide Notification Button", default: false, subgroup: "Action Buttons" },
          { id: "hideBitsButton", label: "Hide Bits Button", default: false, subgroup: "Action Buttons" },
          { id: "hideGiftButton", label: "Hide Gift Button", default: false, subgroup: "Action Buttons" },
          { id: "hideSubscribeButton", label: "Hide Subscribe Button", default: false, subgroup: "Action Buttons" },
          { id: "hideShareButton", label: "Hide Share Button", default: false, subgroup: "Action Buttons" },
          { id: "hideMoreOptionsButton", label: "Hide More Options Button", default: false, subgroup: "Action Buttons" },
          { id: "hideAboutPanel", label: "Hide About Panel", default: false, subgroup: "Offline Channel & Panels" },
          { id: "hideChannelPanels", label: "Hide Channel Panels", default: false, subgroup: "Offline Channel & Panels" },
          { id: "hideOfflineBanner", label: "Hide Offline Channel Banner / Trailer", default: false, subgroup: "Offline Channel & Panels" },
          { id: "hideChannelTabs", label: "Hide Channel Navigation Tabs", default: false, subgroup: "Offline Channel & Panels" },
        ]
      },
      {
        name: "Chat",
        options: [
          { id: "hideChatHeader", label: "Hide Chat Header", default: false, subgroup: "Header & Whispers" },
          { id: "hideWhispersDrawer", label: "Hide Whispers Floating Drawer", default: false, subgroup: "Header & Whispers" },
          { id: "hideLeaderboard", label: "Hide Leaderboard & Hype Train", default: false, subgroup: "Highlights & Monetization" },
          { id: "hidePinnedAndHighlights", label: "Hide Pinned Messages, Polls & Predictions", default: false, subgroup: "Highlights & Monetization" },
          { id: "hideChannelPoints", label: "Hide Channel Points & Bits/Cheer Prompts", default: false, subgroup: "Highlights & Monetization" },
          { id: "hideChatBadges", label: "Hide Chat Badges", default: false, subgroup: "Messages" },
          { id: "hideEmotes", label: "Hide Emotes", default: false, subgroup: "Messages" },
          { id: "hideTimestamps", label: "Hide Timestamps", default: false, subgroup: "Messages" },
          { id: "hideWelcomeMessage", label: "Hide Welcome Message & Chat Rules", default: false, subgroup: "Messages" },
          { id: "hideChatInput", label: "Hide Chat Input Box", default: false, subgroup: "Input" },
        ]
      },
    ]
  },
  {
    regex: /bilibili\.com$/,
    siteKey: "bilibili",
    prefix: "bi",
    inspector: true,
    categories: [
      {
        name: "Global",
        options: [
          { id: "hideAllAds", label: "Hide All Ads & Promos", default: false },
          { id: "hideLoginPrompts", label: "Hide Login Prompts", default: false },
          { id: "hideAllDanmu", label: "Hide All Danmu", default: false },
        ]
      },
      {
        name: "Home",
        options: [
          { id: "hideHeaderChannels", label: "Hide Header Channels", default: false, subgroup: "Top & Feed" },
          { id: "hideCarousel", label: "Hide Featured Carousel", default: false, subgroup: "Top & Feed" },
          { id: "hideAllVideos", label: "Hide All Home Videos", default: false, subgroup: "Top & Feed" },
          { id: "hideAds", label: "Hide Feed Ads & Promoted Cards", default: false, subgroup: "Top & Feed" },
          { id: "hideLiveCards", label: "Hide Live Stream Cards", default: false, subgroup: "Top & Feed" },
          { id: "hideFloorCards", label: "Hide Category / Bangumi Floor Cards", default: false, subgroup: "Top & Feed" },
          { id: "hideHoverPreview", label: "Hide Thumbnail Hover Preview", default: false, subgroup: "Video Cards & Chrome" },
          { id: "hideFloatingToolbar", label: "Hide Floating Side Toolbar", default: false, subgroup: "Video Cards & Chrome" },
          { id: "hideCustomerService", label: "Hide Customer Service", default: false, subgroup: "Video Cards & Chrome", indent: true },
          { id: "hideFooter", label: "Hide Page Footer", default: false, subgroup: "Video Cards & Chrome" },
          { id: "videosPerRow", label: "Videos Per Row", type: "range", min: 3, max: 6, default: 5, clearOnReset: true, subgroup: "Layout" },
        ]
      },
      {
        name: "Header",
        options: [
          { id: "hideHeaderBanner", label: "Hide Header Banner Artwork", default: false, subgroup: "Banner" },
          { id: "hideBiliBiliHome", label: "Hide BiliBili Home", default: false, subgroup: "Left" },
          { id: "hideAnime", label: "Hide Anime", default: false, subgroup: "Left" },
          { id: "hideLive", label: "Hide Live", default: false, subgroup: "Left" },
          { id: "hideGame", label: "Hide Game", default: false, subgroup: "Left" },
          { id: "hideShop", label: "Hide Shop", default: false, subgroup: "Left" },
          { id: "hideManga", label: "Hide Manga", default: false, subgroup: "Left" },
          { id: "hideEsports", label: "Hide Esports", default: false, subgroup: "Left" },
          { id: "hideDownloadClient", label: "Hide Download Client", default: false, subgroup: "Left" },
          { id: "hideSearchBar", label: "Hide Search Bar", default: false, subgroup: "Search" },
          { id: "hideSearchPlaceholder", label: "Hide Search Trending Placeholder", default: false, subgroup: "Search", indent: true },
          { id: "hideSearchSuggestions", label: "Hide Search Suggestions & Hot Search Panel", default: false, subgroup: "Search", indent: true },
          { id: "hideAccountAvatar", label: "Hide Account Avatar", default: false, subgroup: "Right" },
          { id: "hideBigMember", label: "Hide Big Member", default: false, subgroup: "Right" },
          { id: "hideMessage", label: "Hide Message", default: false, subgroup: "Right" },
          { id: "hideDynamic", label: "Hide Dynamic", default: false, subgroup: "Right" },
          { id: "hideFavorite", label: "Hide Favorite", default: false, subgroup: "Right" },
          { id: "hideHistory", label: "Hide History", default: false, subgroup: "Right" },
          { id: "hideCreatorCenter", label: "Hide Creator Center", default: false, subgroup: "Right" },
          { id: "hideUpload", label: "Hide Upload", default: false, subgroup: "Right" },
          { id: "hideLoginPopover", label: "Hide Login Popovers & Prompts", default: false, subgroup: "Right" },
          { id: "hideUnreadBadges", label: "Hide Unread Red Badges", default: false, subgroup: "Right" },
        ]
      },
      {
        name: "Video",
        options: [
          { id: "hideDanmuOverlay", label: "Hide Danmu Overlay", default: false, subgroup: "Player & Danmu" },
          { id: "hideInteractiveDanmu", label: "Hide Interactive Danmu", default: false, subgroup: "Player & Danmu" },
          { id: "hideHighEnergyBar", label: "Hide High-Energy Bar", default: false, subgroup: "Player & Danmu" },
          { id: "hideEndingScreen", label: "Hide Ending Screen", default: false, subgroup: "Player & Danmu" },
          { id: "hideSendingArea", label: "Hide Sending Area Bar", default: false, subgroup: "Player & Danmu" },
          { id: "hidedanmuinput", label: "Hide Danmu Input", default: false, subgroup: "Player & Danmu", indent: true },
          { id: "hideAiAssistant", label: "Hide AI Assistant", default: false, subgroup: "Player & Danmu" },
          { id: "hidePlayerUpsells", label: "Hide Player Upsells", default: false, subgroup: "Player & Danmu" },
          { id: "hideMiniPlayer", label: "Hide Floating Mini-Player", default: false, subgroup: "Player & Danmu" },
          { id: "hideVideoStats", label: "Hide Video Stats", default: false, subgroup: "Below Video & Actions" },
          { id: "hidelikebutton", label: "Hide Like Button", default: false, subgroup: "Below Video & Actions" },
          { id: "hidecoinbutton", label: "Hide Coin Button", default: false, subgroup: "Below Video & Actions" },
          { id: "hidefavoritebutton", label: "Hide Favorite Button", default: false, subgroup: "Below Video & Actions" },
          { id: "hidesharebutton", label: "Hide Share Button", default: false, subgroup: "Below Video & Actions" },
          { id: "hidecomplaintbutton", label: "Hide Complaint Button", default: false, subgroup: "Below Video & Actions" },
          { id: "hidenotebutton", label: "Hide Note Button", default: false, subgroup: "Below Video & Actions" },
          { id: "hidemorebutton", label: "Hide More Button", default: false, subgroup: "Below Video & Actions" },
          { id: "hideActivityBanner", label: "Hide Activity / Ad Banner", default: false, subgroup: "Below Video & Actions" },
          { id: "hidedescription", label: "Hide Description", default: false, subgroup: "Description & Tags" },
          { id: "hidetags", label: "Hide Tags", default: false, subgroup: "Description & Tags" },
          { id: "hidecomments", label: "Hide Comments", default: false, subgroup: "Comments" },
          { id: "hideCommentInput", label: "Hide Comment Input", default: false, subgroup: "Comments", indent: true },
          { id: "hideCommentReplies", label: "Hide Comment Replies", default: false, subgroup: "Comments", indent: true },
          { id: "hideCommentAvatars", label: "Hide Comment Avatars", default: false, subgroup: "Comments", indent: true },
          { id: "hideUpInfo", label: "Hide UP Creator Card", default: false, subgroup: "Right Sidebar" },
          { id: "hidesendmessage", label: "Hide Send Message", default: false, subgroup: "Right Sidebar", indent: true },
          { id: "hidechargebutton", label: "Hide Charge Button", default: false, subgroup: "Right Sidebar", indent: true },
          { id: "hidefollowbutton", label: "Hide Follow Button", default: false, subgroup: "Right Sidebar", indent: true },
          { id: "hidefollowedbutton", label: "Hide Followed Button", default: false, subgroup: "Right Sidebar", indent: true },
          { id: "hidedanmulist", label: "Hide Danmu List", default: false, subgroup: "Right Sidebar" },
          { id: "hideSidebarAds", label: "Hide Sidebar Ads & Promos", default: false, subgroup: "Right Sidebar" },
          { id: "hideLiveRecommend", label: "Hide Live Recommendation", default: false, subgroup: "Right Sidebar" },
          { id: "hideAutoplayNext", label: "Hide Autoplay Next", default: false, subgroup: "Right Sidebar" },
          { id: "hidePlaylist", label: "Hide Playlist / Episodes", default: false, subgroup: "Right Sidebar" },
          { id: "hiderecommendedvideos", label: "Hide Recommended Videos", default: false, subgroup: "Right Sidebar" },
        ]
      },
      {
        name: "Search",
        options: [
          { id: "hideTabs", label: "Hide Search Category Tabs", default: false, subgroup: "Controls" },
          { id: "hideConditions", label: "Hide Filter Conditions Bar", default: false, subgroup: "Controls" },
          { id: "hideAds", label: "Hide Search Ads & Activity Banners", default: false, subgroup: "Results" },
          { id: "hideNonVideoCards", label: "Hide Live, Bangumi & User Cards in All Results", default: false, subgroup: "Results" },
          { id: "hideCardStats", label: "Hide Video Card Stats", default: false, subgroup: "Results" },
        ]
      },
      {
        name: "Live",
        options: [
          { id: "hideNavbar", label: "Hide Live Top Navbar", default: false, subgroup: "Room Layout & Chrome" },
          { id: "hideRoomBackground", label: "Hide Room Background", default: false, subgroup: "Room Layout & Chrome" },
          { id: "hideRoomHeader", label: "Hide Room Header Info", default: false, subgroup: "Room Layout & Chrome" },
          { id: "hideBottomSections", label: "Hide Below-Player Sections", default: false, subgroup: "Room Layout & Chrome" },
          { id: "hideFloatingSidebar", label: "Hide Floating Sidebar", default: false, subgroup: "Room Layout & Chrome" },
          { id: "hideGiftBar", label: "Hide Gift Control Bar", default: false, subgroup: "Player Overlays" },
          { id: "hidePkAndActivities", label: "Hide PK & Activities", default: false, subgroup: "Player Overlays" },
          { id: "hideLoginGuide", label: "Hide Live Login Guide", default: false, subgroup: "Player Overlays" },
          { id: "hideChatPanel", label: "Hide Chat Sidebar", default: false, subgroup: "Chat & Danmu Sidebar" },
          { id: "hideRankList", label: "Hide Rank List", default: false, subgroup: "Chat & Danmu Sidebar", indent: true },
          { id: "hideChatMedals", label: "Hide Fan Medals & Prompts", default: false, subgroup: "Chat & Danmu Sidebar", indent: true },
          { id: "hideChatInput", label: "Hide Chat Input", default: false, subgroup: "Chat & Danmu Sidebar", indent: true },
        ]
      },
      {
        name: "Space",
        options: [
          { id: "hideBanner", label: "Hide Space Banner", default: false },
          { id: "hideStats", label: "Hide Follower & View Stats", default: false },
          { id: "hideTabs", label: "Hide Space Navigation Tabs", default: false },
          { id: "hideMasterpiece", label: "Hide Pinned / Masterpiece Video", default: false },
        ]
      },
      {
        name: "Dynamic",
        options: [
          { id: "hideLeftSidebar", label: "Hide Left Sidebar", default: false },
          { id: "hideRightSidebar", label: "Hide Right Sidebar & Topics", default: false },
          { id: "hideComposer", label: "Hide Publish Composer", default: false },
          { id: "hideAdsAndGoods", label: "Hide Promoted & Shopping Cards", default: false },
        ]
      }
    ]
  }
];

// Preset bundles (defined outside siteConfig so option-id extraction stays intact).
// Settings keys use the same `${prefix}_${category}_${id}` shape as storage keys.
const sitePresets = {
  youtube: [
    {
      id: "noShorts",
      label: "No Shorts",
      settings: {
        yt_global_hideAllShorts: true,
        yt_shorts_redirectToWatch: true,
      },
    },
    {
      id: "cleanWatch",
      label: "Clean Watch",
      settings: {
        yt_global_hideAllAds: true,
        yt_video_hideSuggestedVideos: true,
        yt_video_hideComments: true,
        yt_video_hideLivePremiumChat: true,
        yt_video_hideAdPanel: true,
        yt_video_hideEndscreenCards: true,
        yt_video_hideInfoCards: true,
        yt_video_hideFullscreenGrid: true,
        yt_video_hideStore: true,
        yt_video_hideAmbientMode: true,
      },
    },
    {
      id: "minimalFocus",
      label: "Minimal Focus",
      settings: {
        yt_global_hideAllShorts: true,
        yt_global_hideAllAds: true,
        yt_shorts_redirectToWatch: true,
        yt_home_hideTabs: true,
        yt_home_hideAllVideos: true,
        yt_sidebar_hideExplorePanel: true,
        yt_sidebar_hideYoutubePanel: true,
        yt_sidebar_hideSignInPromo: true,
        yt_video_hideSuggestedVideos: true,
        yt_video_hideComments: true,
        yt_video_hideLivePremiumChat: true,
        yt_video_hideEndscreenCards: true,
        yt_video_hideInfoCards: true,
        yt_video_hideFullscreenGrid: true,
      },
    },
  ],
  twitch: [
    {
      id: "cleanStream",
      label: "Clean Stream",
      settings: {
        tw_stream_hideExtensionsOverlay: true,
        tw_stream_hideBitsButton: true,
        tw_stream_hideGiftButton: true,
        tw_stream_hideSubscribeButton: true,
        tw_stream_hideGoalsAndDrops: true,
        tw_stream_hideAboutPanel: true,
        tw_stream_hideChannelPanels: true,
        tw_global_hideAllPromos: true,
      },
    },
    {
      id: "noMonetization",
      label: "No Monetization",
      settings: {
        tw_global_hideAllPromos: true,
        tw_header_hideLunaIcon: true,
        tw_header_hideBitsIcon: true,
        tw_header_hideTurboIcon: true,
        tw_stream_hideBitsButton: true,
        tw_stream_hideGiftButton: true,
        tw_stream_hideSubscribeButton: true,
        tw_stream_hideGoalsAndDrops: true,
        tw_chat_hideLeaderboard: true,
        tw_chat_hideChannelPoints: true,
      },
    },
    {
      id: "minimalFocus",
      label: "Minimal Focus",
      settings: {
        tw_global_hideAllPromos: true,
        tw_home_hideCarousel: true,
        tw_home_hideShelves: true,
        tw_home_hideSignupBanner: true,
        tw_sidebar_hideLiveChannels: true,
        tw_sidebar_hideRecommendedCategories: true,
        tw_stream_hideExtensionsOverlay: true,
        tw_stream_hideChannelPanels: true,
      },
    },
  ],
  bilibili: [
    {
      id: "cleanWatch",
      label: "Clean Watch",
      settings: {
        bi_global_hideAllAds: true,
        bi_video_hiderecommendedvideos: true,
        bi_video_hidecomments: true,
        bi_video_hidedanmulist: true,
        bi_video_hideInteractiveDanmu: true,
        bi_video_hideEndingScreen: true,
        bi_video_hideAiAssistant: true,
      },
    },
    {
      id: "noDanmu",
      label: "No Danmu",
      settings: {
        bi_global_hideAllDanmu: true,
      },
    },
    {
      id: "cleanLive",
      label: "Clean Live",
      settings: {
        bi_live_hideGiftBar: true,
        bi_live_hidePkAndActivities: true,
        bi_live_hideRankList: true,
        bi_live_hideRoomBackground: true,
        bi_live_hideBottomSections: true,
      },
    },
    {
      id: "minimalFocus",
      label: "Minimal Focus",
      settings: {
        bi_global_hideAllAds: true,
        bi_global_hideLoginPrompts: true,
        bi_home_hideHeaderChannels: true,
        bi_home_hideCustomerService: true,
        bi_video_hiderecommendedvideos: true,
        bi_video_hidecomments: true,
        bi_video_hideEndingScreen: true,
        bi_video_hideAiAssistant: true,
        bi_video_hideAutoplayNext: true,
        bi_video_hideLiveRecommend: true,
        bi_dynamic_hideRightSidebar: true,
      },
    },
  ],
};

async function initPopup() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

  if (!tab || !tab.url) return;

  const url = new URL(tab.url);
  const hostname = url.hostname;

  const siteName = document.getElementById('site-name');
  const container = document.getElementById('options-container');
  const footer = document.querySelector('footer');
  const config = siteConfig.find(config => config.regex.test(hostname));

  const toolbar = document.getElementById('popup-toolbar');
  const masterWrap = document.getElementById('master-toggle-wrap');

  // Pick element toolbar button only makes sense for sites with inspector support.
  const pickBtn = document.getElementById('pick-element-btn');
  if (pickBtn) {
    pickBtn.hidden = !(config && config.inspector === true);
    if (config && config.inspector === true) {
      pickBtn.addEventListener('click', () => {
        window.ZenPopupInspector?.startElementPicker(config, {
          onError: (msg) => showStatusToast(msg, true),
        });
      });
    }
  }

  if (config && config.inspector === true) {
    window.ZenPopupInspector?.init({
      tabId: tab?.id ?? null,
      siteKey: config.siteKey,
      container,
    });
  }

  if (config) {
    siteName.textContent = config.siteKey;
    footer.style.display = 'flex';
    if (toolbar) toolbar.hidden = false;
    if (masterWrap) masterWrap.hidden = false;
    renderPresetsBar(config.siteKey, config);
    await renderOptions(config.siteKey, config, container);

    const stored = await getStoredSettings(config.siteKey);
    updatePausedUi(Boolean(stored.__paused));
  } else {
    siteName.textContent = "Unsupported Site";
    container.innerHTML = '<div class="empty-state">ZenMode is not available for this site yet.</div>';
    footer.style.display = 'none';
    if (toolbar) toolbar.hidden = true;
    if (masterWrap) masterWrap.hidden = true;
  }

  const copyDebugBtn = document.getElementById('copy-debug-btn');
  if (copyDebugBtn) {
    copyDebugBtn.addEventListener('click', () => {
      if (config) {
        copyDebugSnapshot(copyDebugBtn);
      }
    });
  }

  const resetBtn = document.getElementById('reset-btn');
  if (resetBtn) {
    resetBtn.addEventListener('click', () => {
      if (config) {
        resetSettings(config.siteKey, config);
      }
    });
  }

  const masterToggle = document.getElementById('master-toggle');
  if (masterToggle && config) {
    masterToggle.addEventListener('change', (e) => {
      togglePaused(config.siteKey, config, !e.target.checked);
    });
  }

  const searchInput = document.getElementById('option-search');
  const clearSearchBtn = document.getElementById('clear-search-btn');
  if (searchInput) {
    searchInput.addEventListener('input', (e) => {
      applySearchFilter(e.target.value);
    });
  }
  if (clearSearchBtn && searchInput) {
    clearSearchBtn.addEventListener('click', () => {
      searchInput.value = '';
      applySearchFilter('');
      searchInput.focus();
    });
  }

  const exportBtn = document.getElementById('export-btn');
  if (exportBtn && config) {
    exportBtn.addEventListener('click', () => {
      exportSettings(config.siteKey, config);
    });
  }

  const importBtn = document.getElementById('import-btn');
  const importFileInput = document.getElementById('import-file-input');
  if (importBtn && importFileInput && config) {
    importBtn.addEventListener('click', () => {
      importFileInput.click();
    });
    importFileInput.addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      try {
        const text = await file.text();
        await importSettingsFromText(text, config.siteKey, config);
      } catch (err) {
        showStatusToast('Could not read that file.', true);
      }
      importFileInput.value = '';
    });
  }
}

document.addEventListener('DOMContentLoaded', initPopup);

async function renderOptions(siteKey, config, container) {
  container.innerHTML = '';

  const storageKey = `zm_settings_${siteKey}`;
  const result = await chrome.storage.local.get(storageKey);
  const currentSettings = result[storageKey] || {};

  let prevSubgroup = null;

  config.categories.forEach(category => {
    prevSubgroup = null;
    const section = document.createElement('div');
    section.className = 'category-section';
    section.dataset.search = category.name.toLowerCase();

    const header = document.createElement('div');
    header.className = 'category-header';

    const titleSpan = document.createElement('span');
    titleSpan.className = 'category-title';
    titleSpan.textContent = category.name;

    const badgeSpan = document.createElement('span');
    badgeSpan.className = 'category-badge';
    badgeSpan.hidden = true;

    const arrowSpan = document.createElement('span');
    arrowSpan.className = 'arrow';
    arrowSpan.textContent = '▼';

    header.appendChild(titleSpan);
    header.appendChild(badgeSpan);
    header.appendChild(arrowSpan);

    const optionsGroup = document.createElement('div');
    optionsGroup.className = 'options-group';

    header.addEventListener('click', () => {
      const isHidden = getComputedStyle(optionsGroup).display === 'none';
      if (isHidden) {
        optionsGroup.style.display = 'block';
        header.classList.add('expanded');
      } else {
        optionsGroup.style.display = 'none';
        header.classList.remove('expanded');
      }
    });

    category.options.forEach(opt => {
      const fullId = `${config.prefix}_${category.name.toLowerCase()}_${opt.id}`;
      const inputType = opt.type || 'checkbox';
      const subgroup = opt.subgroup || '';

      if (subgroup && subgroup !== prevSubgroup) {
        const subgroupHeader = document.createElement('div');
        subgroupHeader.className = 'subgroup-header';
        subgroupHeader.dataset.subgroup = subgroup;
        subgroupHeader.textContent = subgroup;
        optionsGroup.appendChild(subgroupHeader);
      }
      prevSubgroup = subgroup;

      const itemDiv = document.createElement('div');
      itemDiv.className = 'option-item';
      if (opt.indent) itemDiv.classList.add('is-indented');
      itemDiv.dataset.fullId = fullId;
      itemDiv.dataset.type = inputType;
      itemDiv.dataset.default = String(opt.default);
      itemDiv.dataset.search = `${opt.label} ${opt.id} ${subgroup} ${fullId}`.toLowerCase();
      if (subgroup) itemDiv.dataset.subgroup = subgroup;

      const metaDiv = document.createElement('div');
      metaDiv.className = 'option-meta';

      const labelSpan = document.createElement('span');
      labelSpan.className = 'option-label';
      labelSpan.textContent = opt.label;

      // Reserved slot for Slice 2 hover-preview status pills (hidden until used).
      const previewHint = document.createElement('span');
      previewHint.className = 'option-preview-hint';
      previewHint.hidden = true;
      metaDiv.appendChild(labelSpan);
      metaDiv.appendChild(previewHint);

      let inputControl;

      if (inputType === 'checkbox') {
        const labelSwitch = document.createElement('label');
        labelSwitch.className = 'switch';

        const input = document.createElement('input');
        input.type = 'checkbox';
        input.id = fullId;

        if (currentSettings.hasOwnProperty(fullId)) {
          input.checked = currentSettings[fullId];
        } else {
          input.checked = opt.default;
        }

        input.addEventListener('change', async (e) => {
          updateUiState(siteKey, config);
          await saveSetting(siteKey, fullId, e.target.checked);
          // Keep an active hover preview in sync after UPDATE_SETTINGS completes.
          window.ZenPopupInspector?.refreshHoverPreview(itemDiv);
        });

        const slider = document.createElement('span');
        slider.className = 'slider';

        labelSwitch.appendChild(input);
        labelSwitch.appendChild(slider);
        inputControl = labelSwitch;

      } else if (inputType === 'range') {
        const rangeContainer = document.createElement('div');
        rangeContainer.className = 'option-range-control';

        const input = document.createElement('input');
        input.type = 'range';
        input.id = fullId;
        input.min = opt.min;
        input.max = opt.max;
        input.style.width = '100px';

        if (currentSettings.hasOwnProperty(fullId)) {
          input.value = currentSettings[fullId];
        } else {
          input.value = opt.default;
        }

        const valueDisplay = document.createElement('span');
        valueDisplay.textContent = input.value;
        valueDisplay.style.fontSize = '12px';
        valueDisplay.style.color = '#94a3b8';
        valueDisplay.style.minWidth = '12px';

        input.addEventListener('input', (e) => {
          valueDisplay.textContent = e.target.value;
          saveSetting(siteKey, fullId, e.target.value);
        });

        rangeContainer.appendChild(valueDisplay);
        rangeContainer.appendChild(input);
        inputControl = rangeContainer;
      }

      itemDiv.appendChild(metaDiv);
      itemDiv.appendChild(inputControl);

      optionsGroup.appendChild(itemDiv);
    });

    section.appendChild(header);
    section.appendChild(optionsGroup);
    container.appendChild(section);
  });

  delete container.dataset.searchActive;
  refreshCategoryBadges(container);
  updateUiState(siteKey, config);

  const searchInput = document.getElementById('option-search');
  if (searchInput && searchInput.value.trim()) {
    applySearchFilter(searchInput.value);
  }
}

function updateUiState(siteKey, config) {
  config.categories.forEach(category => {
    const catKey = category.name.toLowerCase();
    const autoCheckbox = document.getElementById(`${config.prefix}_${catKey}_videosPerRowAuto`);
    const sliderInput = document.getElementById(`${config.prefix}_${catKey}_videosPerRow`);

    if (autoCheckbox && sliderInput) {
      if (autoCheckbox.checked) {
        sliderInput.disabled = true;
        sliderInput.style.opacity = '0.5';
      } else {
        sliderInput.disabled = false;
        sliderInput.style.opacity = '1';
      }
    }
  });
}

async function saveSetting(siteKey, fullId, value) {
  const storageKey = `zm_settings_${siteKey}`;
  const result = await chrome.storage.local.get(storageKey);
  let settings = result[storageKey] || {};

  settings[fullId] = value;

  await chrome.storage.local.set({ [storageKey]: settings });

  const container = document.getElementById('options-container');
  if (container) refreshCategoryBadges(container);
  setActivePresetButton(null);

  await sendUpdateSettings(settings, { replace: false });
}

async function resetSettings(siteKey, config) {
  const storageKey = `zm_settings_${siteKey}`;
  const { defaultSettings, messageSettings } = buildDefaultState(config);
  messageSettings.__paused = false;

  await chrome.storage.local.set({ [storageKey]: defaultSettings });

  const container = document.getElementById('options-container');
  await renderOptions(siteKey, config, container);
  updatePausedUi(false);
  setActivePresetButton(null);

  await sendUpdateSettings(messageSettings, { replace: true });
}

async function copyTextToClipboard(text) {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (err) {
    }
  }
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  const ok = document.execCommand('copy');
  textarea.remove();
  return ok;
}

function showManualCopyFallback(payload) {
  let box = document.getElementById('debug-fallback');
  if (!box) {
    box = document.createElement('textarea');
    box.id = 'debug-fallback';
    box.readOnly = true;
    document.body.appendChild(box);
  }
  box.value = payload;
  box.focus();
  box.select();
}

async function copyDebugSnapshot(btn) {
  const defaultLabel = 'Copy Debug';
  btn.disabled = true;
  btn.textContent = 'Copying...';
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) throw new Error('No active tab');

    const response = await chrome.tabs.sendMessage(tab.id, { type: "GET_DEBUG_SNAPSHOT" });
    if (!response?.ok || !response.snapshot) {
      throw new Error(response?.error || 'No debug snapshot returned');
    }

    const payload = JSON.stringify(response.snapshot, null, 2);
    const copied = await copyTextToClipboard(payload);
    if (copied) {
      document.getElementById('debug-fallback')?.remove();
      btn.classList.add('copied');
      btn.textContent = 'Copied!';
    } else {
      showManualCopyFallback(payload);
      btn.textContent = 'Press Ctrl+C';
    }
  } catch (err) {
    btn.textContent = 'Reload Tab';
  } finally {
    setTimeout(() => {
      btn.classList.remove('copied');
      btn.textContent = defaultLabel;
      btn.disabled = false;
    }, 2000);
  }
}

// ---------------------------------------------------------------------------
// Shared helpers (storage, defaults, badges, pause)
// ---------------------------------------------------------------------------

async function getStoredSettings(siteKey) {
  const storageKey = `zm_settings_${siteKey}`;
  const result = await chrome.storage.local.get(storageKey);
  return result[storageKey] || {};
}

function sendUpdateSettings(messageSettings, { replace = true } = {}) {
  return chrome.tabs
    .query({ active: true, currentWindow: true })
    .then(([tab]) => {
      if (tab?.id) {
        chrome.tabs.sendMessage(tab.id, {
          type: "UPDATE_SETTINGS",
          settings: messageSettings,
          replace,
        });
      }
    })
    .catch(() => {});
}

// Map of every known option key -> option descriptor for a site config.
function buildOptionMap(config) {
  const map = Object.create(null);
  config.categories.forEach(cat => {
    cat.options.forEach(opt => {
      const fullId = `${config.prefix}_${cat.name.toLowerCase()}_${opt.id}`;
      map[fullId] = { ...opt, fullId };
    });
  });
  return map;
}

// Baseline state used by reset/preset flows.
// `defaultSettings` is what gets persisted (clearOnReset keys are omitted);
// `messageSettings` covers every known option so stale attributes clear.
function buildDefaultState(config) {
  const defaultSettings = {};
  const messageSettings = {};
  config.categories.forEach(cat => {
    cat.options.forEach(opt => {
      const fullId = `${config.prefix}_${cat.name.toLowerCase()}_${opt.id}`;
      if (opt.clearOnReset) {
        messageSettings[fullId] = false;
      } else {
        defaultSettings[fullId] = opt.default;
        messageSettings[fullId] = opt.default;
      }
    });
  });
  return { defaultSettings, messageSettings };
}

// Recompute per-category "active options" badges from the rendered controls.
function refreshCategoryBadges(container) {
  if (!container) return;
  container.querySelectorAll('.category-section').forEach(section => {
    const badge = section.querySelector('.category-badge');
    if (!badge) return;
    let count = 0;
    section.querySelectorAll('.option-item').forEach(item => {
      const input = item.querySelector('input');
      if (!input) return;
      if (item.dataset.type === 'range') {
        if (input.value !== item.dataset.default) count += 1;
      } else if (input.checked) {
        count += 1;
      }
    });
    badge.textContent = String(count);
    badge.hidden = count === 0;
  });
}

async function togglePaused(siteKey, config, isPaused) {
  const storageKey = `zm_settings_${siteKey}`;
  const settings = await getStoredSettings(siteKey);

  if (isPaused) {
    settings.__paused = true;
  } else {
    delete settings.__paused;
  }

  await chrome.storage.local.set({ [storageKey]: settings });

  const messageSettings = { ...settings, __paused: Boolean(isPaused) };
  await sendUpdateSettings(messageSettings, { replace: true });

  updatePausedUi(Boolean(isPaused));
}

function updatePausedUi(isPaused) {
  const toggle = document.getElementById('master-toggle');
  if (toggle) toggle.checked = !isPaused;

  const status = document.getElementById('master-status');
  if (status) status.textContent = isPaused ? 'Paused' : 'Active';

  document.body.classList.toggle('is-paused', Boolean(isPaused));

  const banner = document.getElementById('paused-banner');
  if (banner) banner.hidden = !isPaused;
}

// ---------------------------------------------------------------------------
// Option search / filter
// ---------------------------------------------------------------------------

function applySearchFilter(rawQuery) {
  const container = document.getElementById('options-container');
  if (!container) return;

  const query = String(rawQuery || '').trim().toLowerCase();
  const sections = Array.from(container.querySelectorAll('.category-section'));
  const clearBtn = document.getElementById('clear-search-btn');
  if (clearBtn) clearBtn.hidden = query === '';

  let emptyState = container.querySelector('.empty-state.search-empty');
  if (!emptyState) {
    emptyState = document.createElement('div');
    emptyState.className = 'empty-state search-empty';
    emptyState.textContent = 'No matching options.';
    emptyState.hidden = true;
    container.appendChild(emptyState);
  }

  // Snapshot expanded state once when transitioning from empty -> non-empty query.
  if (query && !container.dataset.searchActive) {
    container.dataset.searchActive = 'true';
    sections.forEach(section => {
      const header = section.querySelector('.category-header');
      section.dataset.prevExpanded = header && header.classList.contains('expanded') ? 'true' : 'false';
    });
  }

  if (!query) {
    delete container.dataset.searchActive;
    sections.forEach(section => {
      section.hidden = false;
      section.querySelectorAll('.option-item').forEach(item => {
        item.hidden = false;
        item.classList.remove('is-last-visible');
      });
      section.querySelectorAll('.subgroup-header').forEach(header => {
        header.hidden = false;
      });
      const header = section.querySelector('.category-header');
      const wasExpanded = section.dataset.prevExpanded === 'true';
      if (header) header.classList.toggle('expanded', wasExpanded);
      const group = section.querySelector('.options-group');
      if (group) group.style.display = wasExpanded ? 'block' : 'none';
      delete section.dataset.prevExpanded;
    });
    emptyState.hidden = true;
    return;
  }

  let anyVisible = false;
  sections.forEach(section => {
    const catMatches = (section.dataset.search || '').includes(query);
    const items = Array.from(section.querySelectorAll('.option-item'));

    items.forEach(item => {
      const match = catMatches || (item.dataset.search || '').includes(query);
      item.hidden = !match;
      item.classList.remove('is-last-visible');
    });

    // Walk the DOM in order: hide subgroup headers that lost every member and
    // drop bottom borders that would double-stack above the next visible
    // subgroup header (or the end of the section).
    const group = section.querySelector('.options-group');
    const nodes = group ? Array.from(group.children) : [];
    let pendingLastVisible = null;
    nodes.forEach(node => {
      if (node.classList.contains('subgroup-header')) {
        const subgroup = node.dataset.subgroup || '';
        const visibleCount = items.filter(item => !item.hidden && (item.dataset.subgroup || '') === subgroup).length;
        node.hidden = visibleCount === 0;
        if (!node.hidden && pendingLastVisible) {
          pendingLastVisible.classList.add('is-last-visible');
          pendingLastVisible = null;
        }
      } else if (node.classList.contains('option-item') && !node.hidden) {
        pendingLastVisible = node;
      }
    });
    if (pendingLastVisible) {
      pendingLastVisible.classList.add('is-last-visible');
    }

    const sectionHasMatch = items.some(item => !item.hidden);
    section.hidden = !sectionHasMatch;
    if (sectionHasMatch) {
      anyVisible = true;
      const header = section.querySelector('.category-header');
      const grp = section.querySelector('.options-group');
      if (header) header.classList.add('expanded');
      if (grp) grp.style.display = 'block';
    }
  });

  emptyState.hidden = anyVisible;
}

// ---------------------------------------------------------------------------
// Presets
// ---------------------------------------------------------------------------

function renderPresetsBar(siteKey, config) {
  const bar = document.getElementById('presets-bar');
  if (!bar) return;

  const presets = (sitePresets && sitePresets[siteKey]) || [];
  bar.innerHTML = '';
  if (!presets.length) {
    bar.hidden = true;
    return;
  }

  presets.forEach(preset => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'preset-btn';
    btn.textContent = preset.label;
    btn.dataset.presetId = preset.id;
    btn.addEventListener('click', () => {
      applyPreset(siteKey, config, preset);
    });
    bar.appendChild(btn);
  });
  bar.hidden = false;
}

function setActivePresetButton(presetId) {
  const bar = document.getElementById('presets-bar');
  if (!bar) return;
  bar.querySelectorAll('.preset-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.presetId === presetId);
  });
}

async function applyPreset(siteKey, config, preset) {
  const { defaultSettings, messageSettings } = buildDefaultState(config);

  Object.entries(preset.settings || {}).forEach(([key, value]) => {
    defaultSettings[key] = value;
    messageSettings[key] = value;
  });
  messageSettings.__paused = false;

  const storageKey = `zm_settings_${siteKey}`;
  await chrome.storage.local.set({ [storageKey]: defaultSettings });

  const container = document.getElementById('options-container');
  await renderOptions(siteKey, config, container);

  updatePausedUi(false);
  setActivePresetButton(preset.id);
  await sendUpdateSettings(messageSettings, { replace: true });
  showStatusToast(`Applied "${preset.label}" preset.`);
}

// ---------------------------------------------------------------------------
// Export / Import
// ---------------------------------------------------------------------------

function buildExportPayload(siteKey, config, settings) {
  const optionMap = buildOptionMap(config);
  const cleanSettings = {};

  Object.keys(optionMap).forEach(fullId => {
    if (Object.prototype.hasOwnProperty.call(settings, fullId)) {
      cleanSettings[fullId] = settings[fullId];
    }
  });
  if (settings.__paused === true) {
    cleanSettings.__paused = true;
  }

  return {
    schema: 'zenmode-settings/v1',
    site: siteKey,
    exportedAt: new Date().toISOString(),
    settings: cleanSettings,
  };
}

async function exportSettings(siteKey, config) {
  const settings = await getStoredSettings(siteKey);
  const payload = buildExportPayload(siteKey, config, settings);

  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `zenmode-${siteKey}-settings.json`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);

  showStatusToast('Exported settings.');
}

const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function validateImportPayload(rawText, siteKey, config) {
  let raw;
  try {
    raw = JSON.parse(rawText);
  } catch (err) {
    return { ok: false, error: 'That file is not valid JSON.' };
  }

  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Invalid settings file: expected a JSON object.' };
  }
  if (raw.schema !== 'zenmode-settings/v1') {
    return { ok: false, error: 'Unsupported or missing settings schema.' };
  }
  if (raw.site !== siteKey) {
    return { ok: false, error: `This file was exported for "${raw.site}", not "${siteKey}".` };
  }
  if (!raw.settings || typeof raw.settings !== 'object' || Array.isArray(raw.settings)) {
    return { ok: false, error: 'Invalid settings file: missing "settings" object.' };
  }

  const optionMap = buildOptionMap(config);
  const { messageSettings } = buildDefaultState(config);

  const settings = {};
  let ignoredCount = 0;

  for (const key of Object.keys(raw.settings)) {
    if (DANGEROUS_KEYS.has(key)) {
      ignoredCount += 1;
      continue;
    }
    if (key === '__paused') {
      if (typeof raw.settings.__paused !== 'boolean') {
        return { ok: false, error: 'Invalid "__paused" value: expected a boolean.' };
      }
      if (raw.settings.__paused === true) {
        settings.__paused = true;
      }
      continue;
    }

    const opt = optionMap[key];
    if (!opt) {
      ignoredCount += 1;
      continue;
    }

    const inputType = opt.type || 'checkbox';
    if (inputType === 'range') {
      const rawValue = raw.settings[key];
      const num = typeof rawValue === 'string' && rawValue.trim() !== '' ? Number(rawValue) : rawValue;
      if (typeof num !== 'number' || !Number.isFinite(num)) {
        return { ok: false, error: `Invalid value for "${key}": expected a number.` };
      }
      if (num < opt.min || num > opt.max) {
        return { ok: false, error: `Value for "${key}" is out of range (${opt.min}-${opt.max}).` };
      }
      const clamped = String(Math.round(num));
      settings[key] = clamped;
      messageSettings[key] = clamped;
    } else {
      if (typeof raw.settings[key] !== 'boolean') {
        return { ok: false, error: `Invalid value for "${key}": expected a boolean.` };
      }
      settings[key] = raw.settings[key];
      messageSettings[key] = raw.settings[key];
    }
  }

  return { ok: true, settings, messageSettings, ignoredCount };
}

async function importSettingsFromText(rawText, siteKey, config) {
  const result = validateImportPayload(rawText, siteKey, config);

  if (!result.ok) {
    showStatusToast(result.error, true);
    return result;
  }

  const storageKey = `zm_settings_${siteKey}`;
  await chrome.storage.local.set({ [storageKey]: result.settings });

  const messageSettings = { ...result.messageSettings };
  messageSettings.__paused = result.settings.__paused === true;

  const container = document.getElementById('options-container');
  await renderOptions(siteKey, config, container);
  updatePausedUi(messageSettings.__paused);
  setActivePresetButton(null);
  await sendUpdateSettings(messageSettings, { replace: true });

  const applied = Object.keys(result.settings).filter(k => k !== '__paused').length;
  const ignoredNote = result.ignoredCount ? ` (${result.ignoredCount} unknown key${result.ignoredCount === 1 ? '' : 's'} ignored)` : '';
  showStatusToast(`Imported ${applied} setting${applied === 1 ? '' : 's'}${ignoredNote}.`);

  return { ...result, appliedCount: applied };
}

// ---------------------------------------------------------------------------
// Status toast
// ---------------------------------------------------------------------------

let statusToastTimer = null;

function showStatusToast(message, isError = false) {
  const toast = document.getElementById('status-toast');
  if (!toast) return;

  toast.textContent = message;
  toast.classList.toggle('is-error', Boolean(isError));
  toast.hidden = false;

  if (statusToastTimer) clearTimeout(statusToastTimer);
  statusToastTimer = setTimeout(() => {
    toast.hidden = true;
    statusToastTimer = null;
  }, 3000);
}
