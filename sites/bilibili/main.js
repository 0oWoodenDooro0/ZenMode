(function () {
  function start() {
    if (window.ZenEngine) {
      window.ZenEngine.init('bilibili');
      if (typeof window.ZenEngine.registerDebugCollector === 'function') {
        window.ZenEngine.registerDebugCollector(() => DebugSnapshot.collect());
      }
    } else {
      console.error("ZenMode not found!");
    }

    CommentShadowSync.init();
  }

  const DebugSnapshot = {
    displayOf(el) {
      return el ? getComputedStyle(el).display : null;
    },

    detectSubdomain(hostname = location.hostname) {
      const h = String(hostname || '').toLowerCase();
      if (h === 'live.bilibili.com') return 'live';
      if (h === 'space.bilibili.com') return 'space';
      if (h === 'search.bilibili.com') return 'search';
      if (h === 't.bilibili.com') return 't';
      if (h === 'www.bilibili.com' || h === 'bilibili.com') return 'www';
      return 'other';
    },

    detectPageType(subdomain, pathname = location.pathname) {
      const p = String(pathname || '/');
      if (subdomain === 'live') return 'live';
      if (subdomain === 'space') return 'space';
      if (subdomain === 'search') return 'search';
      if (subdomain === 't') return 'dynamic';
      if (/^(?:\/(?:en|zh-Hans|zh-Hant))?\/video\//.test(p)) return 'video';
      if (/^(?:\/(?:en|zh-Hans|zh-Hant))?\/space\//.test(p)) return 'space';
      if (/^(?:\/(?:en|zh-Hans|zh-Hant))?\/?$/.test(p) && subdomain === 'www') return 'home';
      if (document.querySelector('#viewbox_report, .bpx-player-container')) return 'video';
      if (document.querySelector('#head-info-vm, #aside-area-vm')) return 'live';
      if (document.querySelector('.space-header, .space-navbar, .space-home')) return 'space';
      if (document.querySelector('.bili-dyn-home--member')) return 'dynamic';
      if (document.querySelector('.search-page-wrapper')) return 'search';
      if (document.querySelector('main.bili-feed4-layout')) return 'home';
      return 'other';
    },

    detectLocaleVariant(pathname = location.pathname) {
      const p = String(pathname || '/');
      if (/^\/en(?:\/|$)/.test(p)) return 'en';
      if (/^\/zh-Hans(?:\/|$)/.test(p)) return 'zh-Hans';
      if (/^\/zh-Hant(?:\/|$)/.test(p)) return 'zh-Hant';
      if (document.querySelector('.bili-header__menu.is-zh, .left-entry.is-zh')) return 'zh-Hans';
      if (document.querySelector('.overseas-vip-entry')) return 'en';
      return 'mainland';
    },

    collect() {
      const subdomain = this.detectSubdomain();
      const pageType = this.detectPageType(subdomain);
      const localeVariant = this.detectLocaleVariant();

      const hasOverseasHeader = Boolean(document.querySelector('.bili-header__menu, .overseas-vip-entry, .left-entry-main'));
      const headerLayout = hasOverseasHeader ? 'overseas' : (document.querySelector('.bili-header') ? 'mainland' : 'none');
      const leftItems = document.querySelectorAll('.left-entry-main .left-entry__item').length
        || document.querySelectorAll('.left-entry > li, .left-entry .left-entry__item').length;
      const rightItems = document.querySelectorAll('.right-entry__main > .right-entry__item').length
        || document.querySelectorAll('.right-entry > li, .right-entry .right-entry__item').length;

      const header = {
        layout: headerLayout,
        leftItemCount: leftItems,
        rightItemCount: rightItems,
        searchBarDisplay: this.displayOf(document.querySelector('.center-search-container')),
        bannerDisplay: this.displayOf(document.querySelector('.bili-header .bili-header__banner, .bili-header__banner')),
        searchSuggestionsDisplay: this.displayOf(document.querySelector('.search-panel, .nav-search-panel, .search-panel-popover, .center-search-container .trending')),
        loginPopoverDisplay: this.displayOf(document.querySelector('.login-panel-popover, .login-tip, .login-tip-content, .vip-login-tip, .unlogin-popover, .bili-mini-mask, .bili-mini-login-wrapper')),
        unreadBadgeCount: document.querySelectorAll('.right-entry .red-num, .right-entry .red-num--message, .right-entry .red-num--dynamic, .right-entry .red-point, .right-entry .red-dot, .right-entry .message-entry .message-inner-list__item--num').length,
      };

      const hasVideo = pageType === 'video' || Boolean(document.querySelector('.bpx-player-container, #viewbox_report, #arc_toolbar_report'));
      const video = hasVideo ? {
        danmuOverlayDisplay: this.displayOf(document.querySelector('.bpx-player-dm-wrap, .bpx-player-row-dm-wrap')),
        interactiveDanmuDisplay: this.displayOf(document.querySelector('.bpx-player-cmd-dm-wrap')),
        highEnergyBarDisplay: this.displayOf(document.querySelector('.bpx-player-pbp')),
        endingScreenDisplay: this.displayOf(document.querySelector('.bpx-player-ending-wrap')),
        sendingAreaDisplay: this.displayOf(document.querySelector('.bpx-player-sending-area')),
        aiAssistantDisplay: this.displayOf(document.querySelector('.video-ai-assistant, [class*="ai-assistant"]')),
        statsDisplay: this.displayOf(document.querySelector('#viewbox_report .video-info-detail, #viewbox_report .video-info-meta, #viewbox_report .video-info-detail-list')),
        activityBannerDisplay: this.displayOf(document.querySelector('#activity_vote, .video-ad-creative-card, .left-container .ad-report, .left-container .video-resource-list')),
        commentsDisplay: this.displayOf(document.querySelector('#commentapp')),
        upInfoDisplay: this.displayOf(document.querySelector('.right-container .up-panel-container, .up-info-container')),
        danmuListDisplay: this.displayOf(document.querySelector('.right-container #danmukuBox')),
        sidebarAdsDisplay: this.displayOf(document.querySelector('#slide_ad, .right-container .ad-report, .video-card-ad-small')),
        liveRecommendDisplay: this.displayOf(document.querySelector('.right-container .pop-live-small-mode')),
        autoplayNextDisplay: this.displayOf(document.querySelector('.right-container .next-play')),
        playlistDisplay: this.displayOf(document.querySelector('.right-container .video-pod, #multi_page')),
        recommendedCount: document.querySelectorAll('.right-container .recommend-list-v1 .video-page-card-small').length,
      } : null;

      const hasLive = pageType === 'live' || Boolean(document.querySelector('#head-info-vm, #aside-area-vm, #gift-control-vm'));
      const live = hasLive ? {
        navbarDisplay: this.displayOf(document.querySelector('.link-navbar, #link-navbar-vm')),
        roomBackgroundDisplay: this.displayOf(document.querySelector('#room-background-vm, .room-bg-wrapper')),
        roomHeaderDisplay: this.displayOf(document.querySelector('#head-info-vm')),
        bottomSectionsDisplay: this.displayOf(document.querySelector('#sections-vm')),
        floatingSidebarDisplay: this.displayOf(document.querySelector('#sidebar-vm')),
        giftBarDisplay: this.displayOf(document.querySelector('#gift-control-vm, .gift-control-panel, #gift-menu-vm, #gift-screen-animation-vm')),
        pkDisplay: this.displayOf(document.querySelector('#pk-vm, #universal-pk-vm, #awesome-pk-vm, #anchor-team-pk-vm')),
        loginGuideDisplay: this.displayOf(document.querySelector('#switch-login-guide-vm')),
        chatPanelDisplay: this.displayOf(document.querySelector('#aside-area-vm')),
        rankListDisplay: this.displayOf(document.querySelector('#rank-list-vm, #LiveRoomHotrankEntries')),
        chatInputDisplay: this.displayOf(document.querySelector('#chat-control-panel-vm')),
      } : null;

      const hasSpace = pageType === 'space' || Boolean(document.querySelector('.space-header, .space-navbar, .space-home, .n .n-statistics'));
      const space = hasSpace ? {
        bannerDisplay: this.displayOf(document.querySelector('.space-header .header-toutu, .space-header .toutu, .header-toutu')),
        statsDisplay: this.displayOf(document.querySelector('.space-navbar .nav-statistics, .space-header .nav-statistics, .n .n-statistics')),
        tabsDisplay: this.displayOf(document.querySelector('.space-navbar .nav-bar__main-left, .n .n-tab-links')),
        masterpieceDisplay: this.displayOf(document.querySelector('.space-home .masterpiece-block, .masterpiece-block, .space-home .masterpiece-block__card')),
      } : null;

      const hasDynamic = pageType === 'dynamic' || Boolean(document.querySelector('.bili-dyn-home--member, .bili-dyn-publishing, .bili-dyn-list__item'));
      const dynamicItems = hasDynamic ? document.querySelectorAll('.bili-dyn-list__item') : [];
      const goodsOrAdCount = hasDynamic ? document.querySelectorAll([
        '.bili-dyn-list__item:has(.bili-dyn-card-goods)',
        '.bili-dyn-list__item:has(.dyn-goods)',
        '.bili-dyn-list__item:has(.bili-dyn-item__ad)',
        '.bili-dyn-list__item:has([class*="goods-card"])',
        '.bili-dyn-list__item:has(a[href*="mall.bilibili.com"])',
        '.bili-dyn-list__item:has(a[href*="cm.bilibili.com"])',
      ].join(',')).length : 0;
      const dynamic = hasDynamic ? {
        leftSidebarDisplay: this.displayOf(document.querySelector('.bili-dyn-home--member aside.left')),
        rightSidebarDisplay: this.displayOf(document.querySelector('.bili-dyn-home--member aside.right, .bili-dyn-topic-box')),
        composerDisplay: this.displayOf(document.querySelector('.bili-dyn-publishing')),
        itemCount: dynamicItems.length,
        goodsOrAdCount,
      } : null;

      const hasSearch = pageType === 'search' || Boolean(document.querySelector('.search-page-wrapper, .search-header, .search-layout'));
      const search = hasSearch ? {
        tabsDisplay: this.displayOf(document.querySelector('.search-header .search-tabs, .search-layout .search-tabs, .search-page-wrapper .search-tabs')),
        conditionsDisplay: this.displayOf(document.querySelector('.search-header .search-conditions, .search-layout .search-conditions, .search-page-wrapper .search-conditions')),
        adCount: document.querySelectorAll([
          '.search-page-wrapper .activity-banner',
          '.search-page-wrapper .search-activity',
          '.search-page-wrapper .brand-ad-list',
          '.search-page-wrapper .activity-game-list',
          '.search-page-wrapper .bili-video-card:has(.bili-video-card__info--ad)',
          '.search-page-wrapper .bili-video-card:has(.bili-video-card__info--creative-ad)',
          '.search-page-wrapper .bili-video-card:has(.bili-video-card__stats--ad)',
          '.search-page-wrapper .bili-video-card:has(a[href*="cm.bilibili.com"])',
        ].join(',')).length,
        nonVideoCardCount: document.querySelectorAll([
          '.search-page-wrapper .search-page-all .live-room-card',
          '.search-page-wrapper .search-page-all .bili-live-card',
          '.search-page-wrapper .search-page-all .bili-video-card:has(a[href*="//live.bilibili.com/"])',
          '.search-page-wrapper .search-page-all .bili-video-card:has(.v-inline-live-player)',
          '.search-page-wrapper .search-page-all .media-card',
          '.search-page-wrapper .search-page-all .user-card',
          '.search-page-wrapper .search-page-all .b-user-video-card',
        ].join(',')).length,
        videoCardCount: document.querySelectorAll('.search-page-wrapper .bili-video-card').length,
        cardStatsDisplay: this.displayOf(document.querySelector('.search-page-wrapper .bili-video-card .bili-video-card__stats--left, .search-page-wrapper .bili-video-card .bili-video-card__stats--item')),
      } : null;

      const hasHome = pageType === 'home' || Boolean(document.querySelector('.feed2, .bili-feed4-layout, .recommended-container_overseas'));
      const homeScope = ':is(.feed2, .bili-feed4-layout, .recommended-container_overseas)';
      const homeGridEl = hasHome
        ? (document.querySelector('.feed2 .container, .bili-feed4-layout .container, .recommended-container_floor-aside .container, .recommended-container_overseas .container')
          || document.querySelector('.recommended-container_overseas'))
        : null;
      const homeAdMarkers = [
        '.bili-video-card__info--ad',
        '.bili-video-card__info--creative-ad',
        '.ad-report',
        'a[href*="cm.bilibili.com"]',
      ];
      const home = hasHome ? {
        carouselDisplay: this.displayOf(document.querySelector(`${homeScope} .recommended-swipe, ${homeScope} .carousel-area`)),
        feedContainerDisplay: this.displayOf(homeGridEl),
        gridTemplateColumns: homeGridEl ? getComputedStyle(homeGridEl).gridTemplateColumns : null,
        floatingToolbarDisplay: this.displayOf(document.querySelector('.palette-button-wrap, .fixed-sidenav-storage')),
        footerDisplay: this.displayOf(document.querySelector('.bili-footer, .international-footer')),
        feedCardCount: document.querySelectorAll(`${homeScope} .bili-feed-card, ${homeScope} .feed-card:not(:has(.bili-feed-card))`).length,
        adCount: document.querySelectorAll([
          ...homeAdMarkers.map((m) => `${homeScope} .bili-feed-card:has(${m})`),
          ...homeAdMarkers.map((m) => `${homeScope} .feed-card:not(:has(.bili-feed-card)):has(${m})`),
        ].join(',')).length,
        liveCardCount: document.querySelectorAll(`${homeScope} .bili-live-card`).length,
        floorCardCount: document.querySelectorAll(`${homeScope} .floor-single-card`).length,
      } : null;

      return { subdomain, pageType, localeVariant, header, home, video, search, live, space, dynamic };
    },
  };

  const COMMENT_HOST_TAGS = [
    'bili-comments',
    'bili-comments-header-renderer',
    'bili-comment-thread-renderer',
    'bili-comment-renderer',
    'bili-comment-replies-renderer',
    'bili-comment-reply-renderer',
    'bili-comment-box',
  ];

  const CommentShadowSync = {
    STYLE_ATTR: 'data-zm-comments-style',
    WATCHED_ATTRS: new Set([
      'data-zm-bi_video_hidecommentinput',
      'data-zm-bi_video_hidecommentreplies',
      'data-zm-bi_video_hidecommentavatars',
      'data-zm-paused',
    ]),
    HOST_TAGS: new Set(COMMENT_HOST_TAGS),
    HOST_SELECTOR: COMMENT_HOST_TAGS.join(','),

    shadowObservers: new Set(),
    observedHosts: new WeakSet(),
    syncScheduled: false,
    initialized: false,

    getFlags() {
      const root = document.documentElement;
      if (!root || root.getAttribute('data-zm-paused') === 'true') {
        return { input: false, replies: false, avatars: false };
      }
      return {
        input: root.getAttribute('data-zm-bi_video_hideCommentInput') === 'true',
        replies: root.getAttribute('data-zm-bi_video_hideCommentReplies') === 'true',
        avatars: root.getAttribute('data-zm-bi_video_hideCommentAvatars') === 'true',
      };
    },

    buildCss(tagName, flags) {
      const selectors = [];
      if (tagName === 'bili-comments') {
        if (flags.input) selectors.push('#reply-commentbox', 'bili-comment-box');
      } else if (tagName === 'bili-comments-header-renderer') {
        if (flags.input) selectors.push('#commentbox', '#disabled-commentbox', 'bili-comment-box');
        if (flags.avatars) selectors.push('#user-avatar', 'bili-avatar');
      } else if (tagName === 'bili-comment-thread-renderer') {
        if (flags.input) selectors.push('#reply-container', 'bili-comment-box');
        if (flags.replies) selectors.push('#replies', 'bili-comment-replies-renderer');
      } else if (
        tagName === 'bili-comment-renderer' ||
        tagName === 'bili-comment-reply-renderer' ||
        tagName === 'bili-comment-box'
      ) {
        if (flags.avatars) selectors.push('#user-avatar', 'bili-avatar');
      }
      if (selectors.length === 0) return '';
      return `${selectors.join(', ')} { display: none !important; }`;
    },

    pruneDetachedObservers() {
      for (const entry of this.shadowObservers) {
        if (!entry.host.isConnected) {
          entry.observer.disconnect();
          this.shadowObservers.delete(entry);
          this.observedHosts.delete(entry.host);
        }
      }
    },

    isOwnStyleNode(node) {
      return Boolean(node && node.nodeType === 1 && node.tagName === 'STYLE' && node.getAttribute(this.STYLE_ATTR) === 'true');
    },

    observeShadowRoot(host, shadowRoot) {
      if (this.observedHosts.has(host)) return;
      const observer = new MutationObserver((mutations) => {
        for (const m of mutations) {
          const changed = [...m.addedNodes, ...m.removedNodes];
          if (changed.some((n) => !this.isOwnStyleNode(n))) {
            this.scheduleSync();
            return;
          }
        }
      });
      observer.observe(shadowRoot, { childList: true, subtree: true });
      this.observedHosts.add(host);
      this.shadowObservers.add({ host, observer });
    },

    syncStyleInRoot(shadowRoot, css) {
      const existing = shadowRoot.querySelector(`style[${this.STYLE_ATTR}="true"]`);
      if (!css) {
        if (existing) existing.remove();
        return;
      }
      if (existing) {
        if (existing.textContent !== css) existing.textContent = css;
        return;
      }
      const style = document.createElement('style');
      style.setAttribute(this.STYLE_ATTR, 'true');
      style.textContent = css;
      shadowRoot.appendChild(style);
    },

    walkRoot(root, flags) {
      if (!root || typeof root.querySelectorAll !== 'function') return;
      const hosts = root.querySelectorAll(this.HOST_SELECTOR);
      for (const host of hosts) {
        const sr = host.shadowRoot;
        if (!sr) continue;
        this.observeShadowRoot(host, sr);
        const tag = host.tagName.toLowerCase();
        const css = this.buildCss(tag, flags);
        this.syncStyleInRoot(sr, css);
        this.walkRoot(sr, flags);
      }
    },

    sync() {
      this.pruneDetachedObservers();
      const flags = this.getFlags();
      this.walkRoot(document, flags);
    },

    scheduleSync() {
      if (this.syncScheduled) return;
      this.syncScheduled = true;
      queueMicrotask(() => {
        this.syncScheduled = false;
        this.sync();
      });
    },

    nodeMayContainComments(node) {
      if (!node || node.nodeType !== 1) return false;
      const tag = node.tagName ? node.tagName.toLowerCase() : '';
      if (tag === 'commentapp' || node.id === 'commentapp' || this.HOST_TAGS.has(tag)) return true;
      return typeof node.querySelector === 'function' && Boolean(node.querySelector(this.HOST_SELECTOR));
    },

    init() {
      if (this.initialized) return;
      this.initialized = true;

      new MutationObserver((mutations) => {
        for (const m of mutations) {
          const attr = m.attributeName ? m.attributeName.toLowerCase() : '';
          if (this.WATCHED_ATTRS.has(attr)) {
            this.scheduleSync();
            break;
          }
        }
      }).observe(document.documentElement, { attributes: true });

      new MutationObserver((mutations) => {
        for (const m of mutations) {
          if (m.removedNodes && m.removedNodes.length > 0 && this.shadowObservers.size > 0) {
            for (const entry of this.shadowObservers) {
              if (!entry.host.isConnected) {
                this.scheduleSync();
                return;
              }
            }
          }
          for (const node of m.addedNodes) {
            if (this.nodeMayContainComments(node)) {
              this.scheduleSync();
              return;
            }
          }
        }
      }).observe(document.documentElement, { childList: true, subtree: true });

      const onNav = () => this.scheduleSync();
      window.addEventListener('popstate', onNav);
      window.addEventListener('hashchange', onNav);

      window.ZenBilibiliComments = {
        sync: () => this.sync(),
        getObserverCount: () => this.shadowObservers.size,
      };

      this.sync();
    },
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();
