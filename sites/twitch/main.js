(function () {
  const DebugSnapshot = {
    displayOf(el) {
      return el ? getComputedStyle(el).display : null;
    },

    displayFirst(selector) {
      return this.displayOf(document.querySelector(selector));
    },

    count(selector) {
      return document.querySelectorAll(selector).length;
    },

    detectPageType(pathname) {
      const p = pathname || '/';
      if (p === '/' || p === '') return 'home';
      if (/^\/directory(\/|$)/i.test(p)) return 'directory';
      if (/^\/videos(\/|$)/i.test(p)) return 'videos';
      if (/^\/clips(\/|$)/i.test(p) || /^\/[^/]+\/clip(\/|$)/i.test(p)) return 'clips';
      const first = p.split('/').filter(Boolean)[0] || '';
      const staticRoots = window.ZenEngine && window.ZenEngine.TWITCH_STATIC_ROOTS;
      if (staticRoots && staticRoots.has(first.toLowerCase())) return 'other';
      return 'channel';
    },

    collect() {
      const nav = document.querySelector('nav.top-nav');
      const sideNav = document.querySelector('#side-nav');

      return {
        pageType: this.detectPageType(location.pathname),
        header: {
          present: Boolean(nav),
          display: this.displayOf(nav),
          logoDisplay: this.displayFirst('nav.top-nav a[data-a-target="home-link"]'),
          followingDisplay: this.displayFirst('nav.top-nav a[data-a-target="following-link"]'),
          browseDisplay: this.displayFirst('nav.top-nav a[data-a-target="browse-link"]'),
          moreOptionsDisplay: this.displayFirst('nav.top-nav button[data-a-target="ellipsis-button"]'),
          searchDisplay: this.displayFirst('nav.top-nav [data-a-target="nav-search-box"]'),
          searchSuggestionsDisplay: this.displayFirst('nav.top-nav .search-tray, nav.top-nav [data-a-target="nav-search-tray"], nav.top-nav [data-a-target="search-tray"], nav.top-nav #search-tray__container'),
          loginButtonsDisplay: this.displayFirst('nav.top-nav .anon-user, nav.top-nav [data-a-target="login-button"], nav.top-nav [data-a-target="signup-button"]'),
          primeBadgeDisplay: this.displayFirst('nav.top-nav .prime-offers__pill, nav.top-nav .top-nav__prime .tw-number-badge, nav.top-nav .prime-offers .tw-number-badge, nav.top-nav [data-test-selector="test_selector_prime_tracking_button_wrapper"] .tw-number-badge, nav.top-nav [data-a-target="prime-offers-icon"] .tw-number-badge'),
          notificationsBadgeDisplay: this.displayFirst('nav.top-nav .onsite-notifications .tw-number-badge, nav.top-nav .onsite-notifications .tw-number-badge__badge, nav.top-nav .onsite-notifications .onsite-notifications__badge, nav.top-nav .onsite-notifications [data-a-target="onsite-notifications-badge"], nav.top-nav .onsite-notifications [data-test-selector="onsite-notifications-badge"]'),
          lunaDisplay: this.displayFirst('nav.top-nav [data-a-target="prime-offers-icon"]'),
          notificationsDisplay: this.displayFirst('nav.top-nav [data-a-target="notifications-button"]'),
          whispersDisplay: this.displayFirst('nav.top-nav [data-a-target="whisper-box-button"]'),
          bitsDisplay: this.displayFirst('nav.top-nav [data-a-target="top-nav-get-bits-button"]'),
          turboDisplay: this.displayFirst('nav.top-nav a[href*="/turbo"], nav.top-nav .top-nav__menu > div:last-child > div:has(button:not([data-a-target]):not([data-test-selector]):not([aria-haspopup]) [data-a-target="tw-core-button-label-text"]):not(:has([data-a-target="login-button"], [data-a-target="signup-button"], [data-a-target="user-menu-toggle"], [data-a-target="prime-offers-icon"], [data-a-target="top-nav-get-bits-button"], [data-a-target="whisper-box-button"], .onsite-notifications))'),
          accountDisplay: this.displayFirst('nav.top-nav [data-a-target="user-menu-toggle"]'),
        },
        sidebar: {
          present: Boolean(sideNav),
          display: this.displayOf(sideNav),
          sectionCount: this.count('#side-nav .side-nav-section'),
          sidebarContainerDisplay: this.displayFirst('.side-nav, [data-test-selector="side-nav"], [data-a-target="side-nav-bar"], #side-nav'),
          storiesDisplay: this.displayFirst('#side-nav .storiesLeftNavSection, #side-nav [class*="storiesLeftNav"], #side-nav [data-a-target="stories-left-nav-section"], #side-nav [data-a-target="side-nav-stories"]'),
          similarSectionDisplay: this.displayFirst('#side-nav .side-nav-section:has([data-test-selector="similarity-channel"], a[data-a-id^="similarity-channel-"]), #side-nav .side-nav-section[aria-label*="Viewers Also Watch" i], #side-nav .side-nav-section[aria-label*="Similar Channels" i]'),
          gameNameCount: this.count('#side-nav [data-a-target="side-nav-game-title"], #side-nav .side-nav-card__metadata'),
          offlineCount: this.count('#side-nav .side-nav-card:has(.side-nav-card__link--offline, .side-nav-card__avatar--offline)'),
          followedSectionDisplay: this.displayFirst('#side-nav .side-nav-section[aria-label="Followed Channels"]'),
          liveSectionDisplay: this.displayFirst('#side-nav .side-nav-section[aria-label="Live Channels"], #side-nav .side-nav-section[aria-label="Recommended Channels"]'),
          categoriesSectionDisplay: this.displayFirst('#side-nav .side-nav-section[aria-label="Recommended Categories"]'),
          followedCount: this.count('#side-nav [data-test-selector="followed-channel"]'),
          recommendedCount: this.count('#side-nav [data-test-selector="recommended-channel"]'),
          viewerCountEls: this.count('#side-nav .side-nav-card__live-status, #side-nav [data-a-target="side-nav-live-status"]'),
        },
        home: {
          carouselDisplay: this.displayFirst('[data-a-target="front-page-carousel"], .front-page-carousel'),
          mainContentDisplay: this.displayFirst('[data-a-target="front-page-main-content"], #front-page-main-content'),
          shelfCount: this.count('#front-page-main-content .find-me, [data-a-target="front-page-main-content"] .find-me'),
          tagCount: this.count('#front-page-main-content .tw-tag, [data-a-target="front-page-main-content"] .tw-tag'),
          viewerStatCount: this.count('#front-page-main-content .tw-media-card-stat, [data-a-target="front-page-main-content"] .tw-media-card-stat'),
          signupBannerDisplay: this.displayFirst('#twilight-sticky-footer-root:has(.upsell-bottom-banner__coolcat, a[href*="annual-recap"], a[href*="/turbo"], a[href*="prime"], button[data-a-target="signup-button"]), #twilight-sticky-footer-root:has([class*="banner--"]):not(:has([role="alert"], [role="alertdialog"], [role="dialog"], [data-a-target*="consent" i], [data-test-selector*="consent" i], [class*="consent" i], [class*="cookie" i], a[href*="cookie"], a[href*="privacy"])), .anon-front-page-banner, [data-a-target="anon-front-page-banner"]'),
        },
        browse: {
          bannerAdDisplay: this.displayFirst('[data-a-target="browse-banner-ad-slot"]'),
          tabsDisplay: this.displayFirst('[data-a-target="browse-type-tab-list"], [data-test-selector="browse-header-tab-list"]'),
          filterBarDisplay: this.displayFirst('#browse-root-filter-sort-options, [data-a-target="tags-filter-dropdown"]'),
          cardCount: this.count('#browse-root-main-content [data-target="directory-page__card-container"]'),
          promotedCount: this.count('#browse-root-main-content [data-a-target="promoted-stream-card"], #browse-root-main-content [data-test-selector="promoted-stream-card"]'),
          categoryTagCount: this.count('#browse-root-main-content .game-card .tw-tag'),
        },
        stream: {
          playerDisplay: this.displayFirst('.video-player, #channel-player'),
          infoDisplay: this.displayFirst('#live-channel-stream-information'),
          titleDisplay: this.displayFirst('#live-channel-stream-information [data-a-target="stream-title"], [data-a-target="stream-title"]'),
          viewerCountDisplay: this.displayFirst('#live-channel-stream-information [data-a-target="animated-channel-viewers-count"], [data-test-selector="viewer-count"]'),
          uptimeDisplay: this.displayFirst('#live-channel-stream-information .live-time'),
          categoryDisplay: this.displayFirst('#live-channel-stream-information [data-a-target="stream-game-link"]'),
          tagCount: this.count('#live-channel-stream-information .tw-tag'),
          extensionsDisplay: this.displayFirst('.extensions-video-overlay-size-container, .extensions-dock__layout'),
          clipBtnDisplay: this.displayFirst('.video-player button[data-a-target="player-clip-button"], button[data-a-target="player-clip-button"], .video-player button[aria-label*="(alt+x)" i]'),
          theatreBtnDisplay: this.displayFirst('.video-player button[aria-label*="Theatre" i], .video-player button[aria-label*="Theater" i], .video-player button[aria-label*="(alt+t)" i], button[data-a-target="player-theatre-mode-button"]'),
          liveBadgeDisplay: this.displayFirst('.channel-root .tw-channel-status-text-indicator, #live-channel-stream-information .tw-channel-status-text-indicator'),
          followBtnDisplay: this.displayFirst('#live-channel-stream-information button[data-a-target="follow-button"]'),
          unfollowBtnDisplay: this.displayFirst('#live-channel-stream-information button[data-a-target="unfollow-button"]'),
          notifBtnDisplay: this.displayFirst('#live-channel-stream-information button[data-a-target="notifications-toggle-button"], #live-channel-stream-information div:has(button[data-a-target="unfollow-button"]):not(:has(button[data-a-target="subscribe-button"], button[data-a-target="gift-button"], button[data-a-target="share-button"], [data-a-target="stream-title"])) + div:has(button[aria-expanded]):not(:has(button[data-a-target="subscribe-button"], button[data-a-target="gift-button"], button[data-a-target="share-button"], button[data-a-target="report-button-more-button"], button[data-a-target="follow-button"], button[data-a-target="top-nav-get-bits-button"]))'),
          bitsBtnDisplay: this.displayFirst('#live-channel-stream-information button[data-a-target="top-nav-get-bits-button"], #live-channel-stream-information [data-test-selector="bits-button"]'),
          giftBtnDisplay: this.displayFirst('#live-channel-stream-information button[data-a-target="gift-button"]'),
          subBtnDisplay: this.displayFirst('#live-channel-stream-information button[data-a-target="subscribe-button"]'),
          shareBtnDisplay: this.displayFirst('#live-channel-stream-information button[data-a-target="share-button"]'),
          moreBtnDisplay: this.displayFirst('#live-channel-stream-information button[data-a-target="report-button-more-button"]'),
          aboutPanelDisplay: this.displayFirst('#live-channel-about-panel'),
          channelPanelsDisplay: this.displayFirst('.channel-panels-container'),
          offlineBannerDisplay: this.displayFirst('.channel-root__player--offline, .home-offline-hero, [data-a-target="channel-offline-banner"]'),
          channelTabsDisplay: this.displayFirst('.home-header-sticky ul[role="tablist"], .channel-info-content ul[role="tablist"]'),
          goalsAndDropsCount: this.count('#live-channel-stream-information [data-a-target*="goal"], #live-channel-stream-information [data-test-selector*="goal"], .about-section .about-section__actions > div:has([role="region"] [role="progressbar"]), .drops-campaign-callout, .goal-bar, .right-column [class*="dropsHighlight"]'),
        },
        chat: {
          chatColumnDisplay: this.displayFirst('.right-column, .channel-root__right-column'),
          privateCalloutDisplay: this.displayFirst('.chat-input [data-test-selector="chat-private-callout-queue__callout-container"]:not([role="alert"]):not([role="alertdialog"]):not(:has([role="alert"], [role="alertdialog"], [data-test-selector*="moderation" i], [data-test-selector*="timeout" i], [data-test-selector*="ban" i], [data-test-selector*="verify" i], [data-test-selector*="verification" i], [data-a-target*="verify" i], [data-a-target*="moderation" i], a[href*="/settings/security"], a[href*="community-guidelines"]))'),
          headerDisplay: this.displayFirst('.stream-chat-header, [data-a-target="chat-room-header-label"]'),
          whispersDrawerDisplay: this.displayFirst('.whispers-threads-box__container'),
          leaderboardCount: this.count('.channel-leaderboard, .hype-train-banner, .right-column [data-testid="leaderboard-top-three-entry"], .right-column [class*="bitsLeaderboard"], .right-column [class*="channelLeaderboard"]'),
          highlightCount: this.count('.community-highlight-stack__card, .sticky-community-highlight, .pinned-chat-message-card'),
          channelPointsDisplay: this.displayFirst('.community-points-summary, [data-test-selector="community-points-summary"]'),
          messageCount: this.count('.chat-line__message'),
          badgeCount: this.count('.chat-badge, [data-a-target="chat-badge"]'),
          emoteCount: this.count('.chat-line__message--emote-button, [data-a-target="emote-name"]'),
          timestampCount: this.count('.chat-line__timestamp'),
          welcomeDisplay: this.displayFirst('[data-a-target="chat-welcome-message"], .chat-rules'),
          inputDisplay: this.displayFirst('.chat-input'),
        },
      };
    },
  };

  function start() {
    if (window.ZenEngine) {
      window.ZenEngine.init('twitch');
      if (typeof window.ZenEngine.registerDebugCollector === 'function') {
        window.ZenEngine.registerDebugCollector(() => DebugSnapshot.collect());
      }
    } else {
      console.error("ZenMode not found!");
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();
