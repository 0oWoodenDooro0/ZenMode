(function () {
  function start() {
    if (window.ZenEngine) {
      window.ZenEngine.init('youtube');
      if (typeof window.ZenEngine.registerDebugCollector === 'function') {
        window.ZenEngine.registerDebugCollector(() => DebugSnapshot.collect());
      }
    } else {
      console.error("ZenMode not found!");
    }

    GridFixer.init();
    ShortsRedirect.init();
    ChannelTrailerStopper.init();
  }

  const ShortsRedirect = {
    lastRedirectedHref: null,
    lastPathname: null,

    isEnabled() {
      return document.documentElement.getAttribute('data-zm-yt_shorts_redirectToWatch') === 'true';
    },

    buildWatchUrl(loc = window.location) {
      const match = loc.pathname.match(/^\/shorts\/([^/?#]+)\/?$/);
      if (!match) return null;
      const params = new URLSearchParams(loc.search || '');
      params.set('v', match[1]);
      return `/watch?${params.toString()}${loc.hash || ''}`;
    },

    checkAndRedirect() {
      if (!this.isEnabled()) {
        this.lastRedirectedHref = null;
        return false;
      }
      const target = this.buildWatchUrl(window.location);
      if (!target) {
        this.lastRedirectedHref = null;
        return false;
      }
      if (this.lastRedirectedHref === window.location.href) return false;
      this.lastRedirectedHref = window.location.href;
      // location.replace (never assign/push) so browser Back skips the Shorts URL.
      window.location.replace(target);
      return true;
    },

    init() {
      this.lastPathname = window.location.pathname;

      const onNavigate = () => this.checkAndRedirect();
      window.addEventListener('yt-navigate-start', onNavigate);
      window.addEventListener('yt-navigate-finish', onNavigate);
      window.addEventListener('popstate', onNavigate);

      // Toggle flipped ON while already sitting on a /shorts/<id> page.
      new MutationObserver((mutations) => {
        for (const m of mutations) {
          if (m.attributeName?.toLowerCase() === 'data-zm-yt_shorts_redirecttowatch') {
            this.checkAndRedirect();
            break;
          }
        }
      }).observe(document.documentElement, { attributes: true });

      // Catch Polymer history.replaceState/pushState transitions that fire no custom event.
      new MutationObserver(() => {
        if (window.location.pathname !== this.lastPathname) {
          this.lastPathname = window.location.pathname;
          this.checkAndRedirect();
        }
      }).observe(document.head || document.documentElement, { childList: true, subtree: true });

      this.checkAndRedirect();
    },
  };

  const ChannelTrailerStopper = {
    TRAILER_SELECTOR: 'ytd-browse[page-subtype="channels"] ytd-channel-video-player-renderer, ytd-browse[page-subtype="channels"] ytd-channel-featured-content-renderer',

    isEnabled() {
      return document.documentElement.getAttribute('data-zm-yt_channel_hideTrailer') === 'true';
    },

    pauseVideo(video) {
      try {
        if (video && typeof video.pause === 'function' && !video.paused) video.pause();
      } catch (_) {}
    },

    stopTrailerVideos() {
      if (!this.isEnabled()) return;
      document.querySelectorAll(this.TRAILER_SELECTOR).forEach((container) => {
        container.querySelectorAll('video').forEach((video) => this.pauseVideo(video));
      });
    },

    init() {
      // Pause any trailer video that starts playing while the toggle is ON.
      document.addEventListener('play', (e) => {
        if (!this.isEnabled()) return;
        const target = e.target;
        if (target && target.tagName === 'VIDEO' && target.closest(this.TRAILER_SELECTOR)) {
          this.pauseVideo(target);
        }
      }, true);

      // Toggling hideTrailer ON stops trailers that are already playing.
      new MutationObserver((mutations) => {
        for (const m of mutations) {
          if (m.attributeName?.toLowerCase() === 'data-zm-yt_channel_hidetrailer') {
            this.stopTrailerVideos();
            return;
          }
        }
      }).observe(document.documentElement, { attributes: true });

      window.addEventListener('yt-navigate-finish', () => this.stopTrailerVideos());

      this.stopTrailerVideos();
    },
  };

  const DebugSnapshot = {
    SYSTEM_CHANNELS: new Set([
      '/channel/UC-9-kyTW8ZkZNDHQJ6FgpwQ',
      '/channel/UC4R8DWoMoI7CAwX8_LjQHig',
      '/channel/UCEgdi0XIXXZ-qJOFPf4JSKw',
      '/channel/UCYfdidRxbB8Qhf0Nx7ioOYw',
      '/channel/UCrpQ4p1Ql_hG8rKXIKM1MOQ',
      '/channel/UCkYQyvc_i9hXEo4xic9Hh2g'
    ]),

    displayOf(el) {
      return el ? getComputedStyle(el).display : null;
    },

    isElementVisible(el) {
      if (!el) return false;
      let node = el;
      while (node && node.nodeType === 1) {
        if (getComputedStyle(node).display === 'none') return false;
        node = node.parentElement;
      }
      return true;
    },

    svgPrefix(el) {
      const d = el?.querySelector('svg path')?.getAttribute('d');
      return d ? d.slice(0, 24) : null;
    },

    sanitizePath(pathname) {
      if (!pathname) return '/';
      if (this.SYSTEM_CHANNELS.has(pathname)) return pathname;
      return pathname
        .replace(/^\/@[^/]+/, '/@<handle>')
        .replace(/^\/channel\/[^/]+/, '/channel/<id>')
        .replace(/^\/c\/[^/]+/, '/c/<name>')
        .replace(/^\/user\/[^/]+/, '/user/<name>')
        .replace(/^\/shorts\/[^/]+/, '/shorts/<id>');
    },

    sanitizeHref(rawHref) {
      if (!rawHref || !rawHref.trim()) return null;
      const trimmed = rawHref.trim();
      if (trimmed.startsWith('#')) return null;
      if (/^javascript:/i.test(trimmed)) return null;
      try {
        const url = new URL(trimmed, 'https://www.youtube.com');
        if (url.hostname === 'accounts.google.com' || url.pathname.includes('ServiceLogin')) {
          return 'ServiceLogin';
        }
        const safePath = this.sanitizePath(url.pathname);
        if (url.hostname === 'www.youtube.com' || url.hostname === 'youtube.com') {
          if (safePath === '/playlist') {
            const list = url.searchParams.get('list');
            if (list === 'WL' || list === 'LL') return `/playlist?list=${list}`;
            return '/playlist?list=<id>';
          }
          if (safePath === '/watch') return '/watch';
          return safePath;
        }
        if (url.hostname.endsWith('.youtube.com')) {
          return `${url.hostname}${safePath === '/' ? '' : safePath}`;
        }
        return url.hostname;
      } catch (err) {
        return '<invalid-href>';
      }
    },

    summarizeEntry(el, extra = {}) {
      return {
        ...extra,
        display: this.displayOf(el),
        lineEnd: el.getAttribute('line-end-style') || null,
        href: this.sanitizeHref(el.querySelector('a')?.getAttribute('href')),
        svg: this.svgPrefix(el)
      };
    },

    collect() {
      const browsePages = Array.from(document.querySelectorAll('ytd-browse')).map(b => ({
        subtype: b.getAttribute('page-subtype'),
        hidden: b.hasAttribute('hidden'),
        display: this.displayOf(b)
      }));

      const header = {
        guideBtn: this.displayOf(document.querySelector('yt-icon-button#guide-button')),
        logo: this.displayOf(document.querySelector('ytd-topbar-logo-renderer#logo')),
        searchBoxes: Array.from(document.querySelectorAll('ytd-masthead yt-searchbox, ytd-masthead ytd-searchbox, ytd-masthead #search-button-narrow')).map(el => ({
          tag: el.tagName.toLowerCase(),
          id: el.id || null,
          display: this.displayOf(el)
        })),
        voiceBtn: this.displayOf(document.querySelector('#voice-search-button')),
        buttons: Array.from(document.querySelectorAll('ytd-masthead #buttons > *')).map(el => ({
          tag: el.tagName.toLowerCase(),
          id: el.id || null,
          display: this.displayOf(el),
          hasAvatar: !!el.querySelector('#avatar-btn, yt-img-shadow#avatar'),
          href: this.sanitizeHref(el.querySelector('a')?.getAttribute('href')),
          svg: this.svgPrefix(el)
        }))
      };

      const guideSections = Array.from(document.querySelectorAll('ytd-guide-renderer #sections > *')).map(sec => {
        const tag = sec.tagName.toLowerCase();
        const itemsRoot = sec.querySelector(':scope > #items');
        const items = itemsRoot ? Array.from(itemsRoot.children).map(child => {
          const cTag = child.tagName.toLowerCase();
          if (cTag === 'ytd-guide-collapsible-section-entry-renderer') {
            const subEntries = Array.from(child.querySelectorAll('ytd-guide-entry-renderer'));
            const seen = new Set();
            const sampleEntries = [];
            for (const sub of subEntries) {
              const entry = this.summarizeEntry(sub, { inHeader: !!sub.closest('#header') });
              const key = `${entry.inHeader}|${entry.display}|${entry.lineEnd}|${entry.href}|${entry.svg}`;
              if (!seen.has(key) && sampleEntries.length < 20) {
                seen.add(key);
                sampleEntries.push(entry);
              }
            }
            return {
              tag: 'collapsible',
              display: this.displayOf(child),
              entryCount: subEntries.length,
              entries: sampleEntries
            };
          }
          return this.summarizeEntry(child, { tag: cTag });
        }) : [];
        return { tag, display: this.displayOf(sec), items };
      });

      const sidebar = {
        drawerOpened: document.querySelector('tp-yt-app-drawer#guide')?.hasAttribute('opened') || false,
        drawerDisplay: this.displayOf(document.querySelector('tp-yt-app-drawer#guide')),
        miniGuideDisplay: this.displayOf(document.querySelector('ytd-mini-guide-renderer')),
        sections: guideSections,
        miniEntries: Array.from(document.querySelectorAll('ytd-mini-guide-renderer ytd-mini-guide-entry-renderer')).map(el => ({
          display: this.displayOf(el),
          href: this.sanitizeHref(el.querySelector('a')?.getAttribute('href')),
          svg: this.svgPrefix(el)
        })),
        footerDisplay: this.displayOf(document.querySelector('#footer:has(#guide-links-primary)'))
      };

      const homeBrowse = document.querySelector('ytd-browse[page-subtype="home"]:not([hidden])');
      const homeGrid = homeBrowse?.querySelector('ytd-rich-grid-renderer');
      const home = homeBrowse ? {
        gridItemsPerRowVar: homeGrid ? getComputedStyle(homeGrid).getPropertyValue('--ytd-rich-grid-items-per-row').trim() : null,
        chipBarDisplay: this.displayOf(homeBrowse.querySelector('ytd-feed-filter-chip-bar-renderer, chip-bar-view-model')),
        contentsDisplay: this.displayOf(homeBrowse.querySelector('#primary #contents.ytd-rich-grid-renderer')),
        richItemCount: homeBrowse.querySelectorAll('ytd-rich-item-renderer').length,
        watchedProgressVisible: Array.from(homeBrowse.querySelectorAll('yt-thumbnail-overlay-progress-bar-view-model, ytd-thumbnail-overlay-resume-playback-renderer')).some((el) => getComputedStyle(el).display !== 'none'),
        sections: Array.from(homeBrowse.querySelectorAll('ytd-rich-section-renderer')).slice(0, 10).map(sec => ({
          display: this.displayOf(sec),
          childTags: Array.from(sec.querySelectorAll(':scope > * > *, :scope > *')).slice(0, 6).map(c => c.tagName.toLowerCase()),
          hasRichShelf: !!sec.querySelector('ytd-rich-shelf-renderer, grid-shelf-view-model'),
          isShortsAttr: !!sec.querySelector('ytd-rich-shelf-renderer[is-shorts]'),
          hasShortsLink: !!sec.querySelector('a[href*="/shorts"]'),
          hasAdSlot: !!sec.querySelector('ytd-ad-slot-renderer')
        }))
      } : null;

      const searchPage = document.querySelector('ytd-search:not([hidden])');
      const searchAiSummarySelector = 'ytd-expandable-metadata-renderer[has-video-summary], ytd-expandable-metadata-renderer[is-ai-summary], ytd-expandable-metadata-renderer:has(video-summary-content-view-model), yt-expandable-metadata-view-model:not(:has(ytd-macro-markers-list-item-renderer)):not(:has(ytd-horizontal-card-list-renderer))';
      const searchChaptersSelector = 'ytd-expandable-metadata-renderer:not([has-video-summary]):not([is-ai-summary]):not(:has(video-summary-content-view-model)):has(ytd-macro-markers-list-item-renderer), ytd-expandable-metadata-renderer:not([has-video-summary]):not([is-ai-summary]):not(:has(video-summary-content-view-model)):has(ytd-horizontal-card-list-renderer), yt-expandable-metadata-view-model:not(:has(video-summary-content-view-model)):has(ytd-macro-markers-list-item-renderer), yt-expandable-metadata-view-model:not(:has(video-summary-content-view-model)):has(ytd-horizontal-card-list-renderer)';
      const search = searchPage ? {
        gridShelves: Array.from(searchPage.querySelectorAll('grid-shelf-view-model')).slice(0, 10).map(el => ({
          display: this.displayOf(el),
          hasShortsLink: !!el.querySelector('a[href*="/shorts"]')
        })),
        reelShelfCount: searchPage.querySelectorAll('ytd-reel-shelf-renderer').length,
        refinementCards: Array.from(searchPage.querySelectorAll('ytd-horizontal-card-list-renderer:has(ytd-search-refinement-card-renderer)')).map(el => ({
          display: this.displayOf(el)
        })),
        aiSummaryCount: searchPage.querySelectorAll(searchAiSummarySelector).length,
        aiSummaryVisible: Array.from(searchPage.querySelectorAll(searchAiSummarySelector)).some((el) => getComputedStyle(el).display !== 'none'),
        chaptersCount: searchPage.querySelectorAll(searchChaptersSelector).length,
        chaptersVisible: Array.from(searchPage.querySelectorAll(searchChaptersSelector)).some((el) => getComputedStyle(el).display !== 'none'),
        watchedProgressVisible: Array.from(searchPage.querySelectorAll('yt-thumbnail-overlay-progress-bar-view-model, ytd-thumbnail-overlay-resume-playback-renderer')).some((el) => getComputedStyle(el).display !== 'none')
      } : null;

      const watchPage = document.querySelector('ytd-watch-flexy:not([hidden])');
      const watch = watchPage ? {
        titleDisplay: this.displayOf(watchPage.querySelector('#above-the-fold #title.ytd-watch-metadata, ytd-watch-metadata #title')),
        subCountDisplay: this.displayOf(watchPage.querySelector('#owner-sub-count')),
        sponsorDisplay: this.displayOf(watchPage.querySelector('#sponsor-button')),
        subBtnDisplay: this.displayOf(watchPage.querySelector('ytd-subscribe-button-renderer, subscribe-button-view-model')),
        likeDislikeDisplay: this.displayOf(watchPage.querySelector('segmented-like-dislike-button-view-model, ytd-segmented-like-dislike-button-renderer')),
        descDisplay: this.displayOf(watchPage.querySelector('#above-the-fold #description, ytd-watch-metadata #description')),
        commentsDisplay: this.displayOf(watchPage.querySelector('#comments')),
        secondaryResultsDisplay: this.displayOf(watchPage.querySelector('ytd-watch-next-secondary-results-renderer')),
        shopButtonDisplay: this.displayOf(watchPage.querySelector(
          '#flexible-item-buttons yt-button-view-model:has(button[aria-label~="Shop" i], button[aria-label="購物"], button[aria-label="商店"]), #top-level-buttons-computed yt-button-view-model:has(button[aria-label~="Shop" i], button[aria-label="購物"], button[aria-label="商店"])'
        )),
        watchedProgressVisible: Array.from(watchPage.querySelectorAll('yt-thumbnail-overlay-progress-bar-view-model, ytd-thumbnail-overlay-resume-playback-renderer')).some((el) => getComputedStyle(el).display !== 'none'),
        watchAndPlayVisible: [watchPage.querySelector('#secondary'), watchPage.querySelector('ytd-watch-next-secondary-results-renderer')]
          .filter(Boolean)
          .some((scope) => Array.from(scope.querySelectorAll(
            'ytd-mini-game-card-view-model, mini-game-card-view-model, dismissed-mini-game-card-view-model, ytd-horizontal-card-list-renderer[has-portrait-mini-app], ytd-horizontal-card-list-renderer[has-square-mini-app], ytd-horizontal-card-list-renderer[has-skinny-width-portrait-mini-app], a[href^="/playables"], a[href*="youtube.com/playables"]'
          )).some((el) => this.isElementVisible(el))),
        actionButtons: Array.from(watchPage.querySelectorAll('ytd-watch-metadata #top-level-buttons-computed > *, ytd-watch-metadata #flexible-item-buttons > *, ytd-watch-metadata #actions ytd-menu-renderer > yt-button-shape')).map(el => ({
          parent: el.parentElement?.id || el.parentElement?.tagName.toLowerCase(),
          tag: el.tagName.toLowerCase(),
          id: el.id || null,
          display: this.displayOf(el),
          svg: this.svgPrefix(el)
        })),
        engagementPanels: Array.from(watchPage.querySelectorAll('ytd-engagement-panel-section-list-renderer')).map(p => ({
          targetId: p.getAttribute('target-id'),
          visibility: p.getAttribute('visibility'),
          display: this.displayOf(p)
        })),
        secondaryAds: Array.from(watchPage.querySelectorAll('#secondary #player-ads, #secondary ytd-ad-slot-renderer, #secondary ytd-companion-slot-renderer, #secondary ytd-engagement-panel-section-list-renderer[target-id="engagement-panel-ads"]')).map(el => ({
          tag: el.tagName.toLowerCase(),
          id: el.id || null,
          targetId: el.getAttribute('target-id'),
          display: this.displayOf(el),
          h: Math.round(el.getBoundingClientRect().height)
        })),
        secondaryChips: Array.from(watchPage.querySelectorAll('ytd-watch-next-secondary-results-renderer yt-related-chip-cloud-renderer, ytd-watch-next-secondary-results-renderer ytd-feed-filter-chip-bar-renderer, ytd-watch-next-secondary-results-renderer chip-bar-view-model')).map(el => ({
          tag: el.tagName.toLowerCase(),
          display: this.displayOf(el)
        })),
        playerUi: {
          cinematicsDisplay: this.displayOf(watchPage.querySelector('#cinematics')),
          autoplayDisplay: this.displayOf(
            watchPage.querySelector('.ytp-autonav-toggle') ||
            watchPage.querySelector('.ytp-autonav-toggle-button')
          ),
          chaptersDisplay: this.displayOf(watchPage.querySelector('.ytp-chapter-container')),
          heatMapDisplay: this.displayOf(watchPage.querySelector('.ytp-heat-map, .ytp-heat-map-container')),
          paidPromoDisplay: this.displayOf(watchPage.querySelector('.ytp-paid-content-overlay')),
          commentInputDisplay: this.displayOf(watchPage.querySelector('#comments ytd-comment-simplebox-renderer'))
        }
      } : null;

      const subsBrowse = document.querySelector('ytd-browse[page-subtype="subscriptions"]:not([hidden])');
      const subsGrid = subsBrowse?.querySelector('ytd-rich-grid-renderer');
      const subscriptions = subsBrowse ? {
        gridItemsPerRowVar: subsGrid ? getComputedStyle(subsGrid).getPropertyValue('--ytd-rich-grid-items-per-row').trim() : null,
        richItemCount: subsBrowse.querySelectorAll('ytd-rich-item-renderer').length,
        watchedProgressVisible: Array.from(subsBrowse.querySelectorAll('yt-thumbnail-overlay-progress-bar-view-model, ytd-thumbnail-overlay-resume-playback-renderer')).some((el) => getComputedStyle(el).display !== 'none'),
        sections: Array.from(subsBrowse.querySelectorAll('ytd-rich-section-renderer')).slice(0, 10).map(sec => ({
          display: this.displayOf(sec),
          hasRichShelf: !!sec.querySelector('ytd-rich-shelf-renderer'),
          isShortsAttr: !!sec.querySelector('ytd-rich-shelf-renderer[is-shorts]'),
          hasShortsLink: !!sec.querySelector('a[href*="/shorts"]'),
          hasAdSlot: !!sec.querySelector('ytd-ad-slot-renderer')
        }))
      } : null;

      const chanBrowse = document.querySelector('ytd-browse[page-subtype="channels"]:not([hidden])');
      const chanGrid = chanBrowse?.querySelector('ytd-rich-grid-renderer');
      const channel = chanBrowse ? {
        gridItemsPerRowVar: chanGrid ? getComputedStyle(chanGrid).getPropertyValue('--ytd-rich-grid-items-per-row').trim() : null,
        richItemCount: chanBrowse.querySelectorAll('ytd-rich-item-renderer').length,
        watchedProgressVisible: Array.from(chanBrowse.querySelectorAll('yt-thumbnail-overlay-progress-bar-view-model, ytd-thumbnail-overlay-resume-playback-renderer')).some((el) => getComputedStyle(el).display !== 'none'),
        bannerDisplay: this.displayOf(chanBrowse.querySelector('#page-header-banner, yt-image-banner-view-model, #channel-header-container #banner, ytd-c4-tabbed-header-renderer #banner, .yt-page-header-view-model__page-header-banner')),
        trailerDisplay: this.displayOf(chanBrowse.querySelector('ytd-channel-video-player-renderer, ytd-channel-featured-content-renderer')),
        shortsTabDisplay: this.displayOf(chanBrowse.querySelector('yt-tab-shape[tab-title="Shorts" i], tp-yt-paper-tab[aria-label="Shorts" i]')),
        postsTabDisplay: this.displayOf(chanBrowse.querySelector('yt-tab-shape[tab-title="Posts" i], yt-tab-shape[tab-title="Community" i], yt-tab-shape[tab-title="貼文"], yt-tab-shape[tab-title="社群"], yt-tab-shape[tab-title="帖子"], yt-tab-shape[tab-title="社区"], tp-yt-paper-tab[aria-label="Posts" i], tp-yt-paper-tab[aria-label="Community" i], tp-yt-paper-tab[aria-label="貼文"], tp-yt-paper-tab[aria-label="社群"], tp-yt-paper-tab[aria-label="帖子"], tp-yt-paper-tab[aria-label="社区"]')),
        storeTabDisplay: this.displayOf(chanBrowse.querySelector('yt-tab-shape[tab-title="Store" i], yt-tab-shape[tab-title="Shop" i], yt-tab-shape[tab-title="商店"], yt-tab-shape[tab-title="購物"], yt-tab-shape[tab-title="购物"], tp-yt-paper-tab[aria-label="Store" i], tp-yt-paper-tab[aria-label="Shop" i], tp-yt-paper-tab[aria-label="商店"], tp-yt-paper-tab[aria-label="購物"], tp-yt-paper-tab[aria-label="购物"]')),
        shortsShelfVisible: Array.from(chanBrowse.querySelectorAll('ytd-reel-shelf-renderer, grid-shelf-view-model:has(a[href*="/shorts"]), ytd-rich-shelf-renderer[is-shorts], ytd-item-section-renderer:has(ytm-shorts-lockup-view-model, ytm-shorts-lockup-view-model-v2)')).some((el) => getComputedStyle(el).display !== 'none'),
        postsShelfVisible: Array.from(chanBrowse.querySelectorAll('ytd-post-renderer, ytd-backstage-post-thread-renderer, ytd-backstage-post-renderer, ytd-shared-post-renderer, ytd-shelf-renderer:has(a[href*="/posts"], a[href*="/post/"], a[href*="/community"])')).some((el) => getComputedStyle(el).display !== 'none'),
        storeShelfVisible: Array.from(chanBrowse.querySelectorAll('ytd-merch-shelf-renderer, yt-shopping-shelf-view-model, ytd-product-details-section-renderer, ytd-shelf-renderer:has(ytd-product-item-renderer, yt-product-item-view-model, a[href*="/store"])')).some((el) => getComputedStyle(el).display !== 'none')
      } : null;

      const shortsPage = document.querySelector('ytd-shorts:not([hidden])');
      const shorts = shortsPage ? {
        navUpDisplay: this.displayOf(shortsPage.querySelector('#navigation-button-up')),
        navDownDisplay: this.displayOf(shortsPage.querySelector('#navigation-button-down')),
        navContainerDisplay: this.displayOf(shortsPage.querySelector('.navigation-container')),
        actionBarDisplay: this.displayOf(shortsPage.querySelector('reel-action-bar-view-model, .ytReelPlayerOverlayViewModelActionsContainer, ytd-reel-player-overlay-renderer #actions')),
        overlayInfoDisplay: this.displayOf(shortsPage.querySelector('yt-reel-metapanel-view-model, .ytReelPlayerOverlayViewModelMetadataContainer, ytd-reel-player-overlay-renderer .metadata-container, ytd-reel-player-overlay-renderer #metapanel')),
        suggestedActionDisplay: this.displayOf(shortsPage.querySelector('yt-shorts-suggested-action-view-model')),
        playerControlsDisplay: this.displayOf(shortsPage.querySelector('ytd-shorts-player-controls'))
      } : null;

      return { browsePages, header, sidebar, home, search, watch, subscriptions, channel, shorts };
    }
  };

  const GridFixer = {
    updateTimeout: null,

    init() {
      const target = document.querySelector('ytd-app') || document.body || document.documentElement;

      const observer = new MutationObserver((mutations) => {
        let shouldUpdate = false;
        for (const m of mutations) {
          if (m.addedNodes.length > 0) {
            shouldUpdate = true;
            break;
          }
        }
        if (shouldUpdate) this.scheduleUpdate();
      });

      if (target) {
        observer.observe(target, { childList: true, subtree: true });
      }

      window.addEventListener('resize', () => this.scheduleUpdate());

      const attrObserver = new MutationObserver((mutations) => {
        for (const m of mutations) {
          const attr = m.attributeName ? m.attributeName.toLowerCase() : '';
          if (
            attr.startsWith('data-zm-yt_home_videosperrow') ||
            attr.startsWith('data-zm-yt_subscriptions_videosperrow') ||
            attr.startsWith('data-zm-yt_channel_videosperrow') ||
            attr === 'data-zm-yt_channel_hideshorts' ||
            attr === 'data-zm-yt_home_hideads' ||
            attr === 'data-zm-yt_home_hideshorts' ||
            attr === 'data-zm-yt_home_hidefeedshelves' ||
            attr === 'data-zm-yt_home_hidemixes' ||
            attr === 'data-zm-yt_home_hidelivevideos' ||
            attr === 'data-zm-yt_home_hidefeednudge' ||
            attr === 'data-zm-yt_subscriptions_hideshorts' ||
            attr === 'data-zm-yt_subscriptions_hidemostrelevant' ||
            attr === 'data-zm-yt_subscriptions_hidewatchedvideos' ||
            attr === 'data-zm-yt_subscriptions_hidelivevideos' ||
            attr === 'data-zm-yt_subscriptions_hidemembersonly' ||
            attr === 'data-zm-yt_subscriptions_hideheadercontrols' ||
            attr === 'data-zm-yt_global_hideallshorts' ||
            attr === 'data-zm-yt_global_hideallads' ||
            attr === 'data-zm-paused'
          ) {
            this.scheduleUpdate();
            break;
          }
        }
      });
      attrObserver.observe(document.documentElement, { attributes: true });

      setTimeout(() => this.update(), 500);
      setTimeout(() => this.update(), 1500);
    },

    scheduleUpdate() {
      if (this.updateTimeout) clearTimeout(this.updateTimeout);
      this.updateTimeout = setTimeout(() => this.update(), 50);
    },

    getActiveGrid() {
      return (
        document.querySelector('ytd-browse[page-subtype="home"]:not([hidden]) ytd-rich-grid-renderer') ||
        document.querySelector('ytd-browse:not([hidden]) ytd-rich-grid-renderer') ||
        document.querySelector('ytd-rich-grid-renderer')
      );
    },

    getItemsPerRow(grid) {
      if (!grid) return 5;

      const style = getComputedStyle(grid);
      const val = style.getPropertyValue('--ytd-rich-grid-items-per-row').trim();
      const parsed = parseInt(val, 10);

      return Number.isFinite(parsed) && parsed > 0 ? parsed : 5;
    },

    update() {
      const grid = this.getActiveGrid();
      if (!grid) return;

      const n = this.getItemsPerRow(grid);

      const contents = grid.querySelector('#contents');
      const directChildren = contents ? Array.from(contents.children) : [];
      const hasDirectRichItems = directChildren.some(child => child.tagName === 'YTD-RICH-ITEM-RENDERER');

      if (hasDirectRichItems) {
        // Batch style reads before DOM mutations to avoid interleaved style recalculations
        const visibility = directChildren.map(child => getComputedStyle(child).display !== 'none');
        let col = 0;
        directChildren.forEach((child, i) => {
          if (!visibility[i]) {
            if (child.tagName === 'YTD-RICH-ITEM-RENDERER') {
              child.removeAttribute('is-in-first-column');
            }
            return;
          }
          if (child.tagName === 'YTD-RICH-ITEM-RENDERER') {
            if (col % n === 0) {
              child.setAttribute('is-in-first-column', '');
            } else {
              child.removeAttribute('is-in-first-column');
            }
            col++;
          } else if (child.tagName === 'YTD-RICH-SECTION-RENDERER') {
            col = 0;
          }
        });
        return;
      }

      const allItems = Array.from(grid.querySelectorAll('ytd-rich-item-renderer'));
      const nonSectionItems = allItems.filter(item => !item.closest('ytd-rich-section-renderer'));
      const visibility = nonSectionItems.map(item => getComputedStyle(item).display !== 'none');
      let col = 0;
      nonSectionItems.forEach((item, i) => {
        if (!visibility[i]) {
          item.removeAttribute('is-in-first-column');
          return;
        }
        if (col % n === 0) {
          item.setAttribute('is-in-first-column', '');
        } else {
          item.removeAttribute('is-in-first-column');
        }
        col++;
      });
    }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }

})();
