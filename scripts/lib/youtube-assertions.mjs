const HOME_PANEL_HREFS = new Set(['/', '/shorts', '/feed/subscriptions']);

function isYoutubePanelOnlyHref(href) {
  if (!href) return false;
  return (
    href.includes('music.youtube.com') ||
    href.includes('youtubekids.com') ||
    href === '/premium' ||
    href === '/labs' ||
    href === '/channel_memberships'
  );
}

const MINIGUIDE_MORE_SVG = 'M6 10a2 2 0 100 4';

function isExploreOnlyHref(href) {
  if (!href) return false;
  return (
    href.startsWith('/feed/storefront') ||
    href.startsWith('/feed/trending') ||
    href.startsWith('/feed/hype') ||
    href.startsWith('/feed/charts') ||
    href === '/gaming' ||
    href === '/podcasts' ||
    href === '/playables' ||
    href.includes('UC-9-kyTW8ZkZNDHQJ6FgpwQ') ||
    href.includes('UC4R8DWoMoI7CAwX8_LjQHig') ||
    href.includes('UCEgdi0XIXXZ-qJOFPf4JSKw') ||
    href.includes('UCYfdidRxbB8Qhf0Nx7ioOYw') ||
    href.includes('UCrpQ4p1Ql_hG8rKXIKM1MOQ') ||
    href.includes('UCkYQyvc_i9hXEo4xic9Hh2g')
  );
}

function isExploreOrYoutubeHref(href) {
  return isYoutubePanelOnlyHref(href) || isExploreOnlyHref(href);
}

function isYourVideosHref(href) {
  if (!href) return false;
  return href.includes('studio.youtube.com') || href === '/feed/my_videos';
}

function sectionItemHrefs(section) {
  const hrefs = [];
  for (const item of section?.items || []) {
    if (item.href) hrefs.push(item.href);
    if (item.tag === 'collapsible') {
      for (const sub of item.entries || []) {
        if (sub.href) hrefs.push(sub.href);
      }
    }
  }
  return hrefs;
}

function collectSectionHandles(sidebar, { you = false, subs = false } = {}) {
  const out = [];
  for (const section of sidebar?.sections || []) {
    if (!isVisible(section.display)) continue;
    const markers = sectionItemHrefs(section);
    const isUnifiedHomeSection = markers.includes('/');

    if (isUnifiedHomeSection) {
      // Unified A/B Section 0 folds Home, You, and Subscriptions collapsibles together;
      // classify each collapsible entry individually.
      for (const item of section.items || []) {
        if (item.tag !== 'collapsible' || !isVisible(item.display)) continue;
        const subHrefs = (item.entries || []).map((e) => e.href).filter(Boolean);
        const itemIsYou = subHrefs.includes('/feed/you');
        const itemIsSubs =
          (subHrefs.includes('/feed/subscriptions') || subHrefs.includes('/feed/channels')) &&
          !itemIsYou;
        if (you && !itemIsYou) continue;
        if (subs && !itemIsSubs) continue;
        for (const sub of item.entries || []) {
          if (String(sub.href || '').startsWith('/@') && isVisible(sub.display)) {
            out.push(sub);
          }
        }
      }
      continue;
    }

    const isYou = markers.includes('/feed/you');
    const isSubs =
      (markers.includes('/feed/subscriptions') || markers.includes('/feed/channels')) && !isYou;
    if (you && !isYou) continue;
    if (subs && !isSubs) continue;
    for (const item of section.items || []) {
      const itemHidden = !isVisible(item.display);
      if (item.tag === 'collapsible') {
        for (const sub of item.entries || []) {
          if (
            String(sub.href || '').startsWith('/@') &&
            !itemHidden &&
            isVisible(sub.display)
          ) {
            out.push(sub);
          }
        }
      } else if (String(item.href || '').startsWith('/@') && !itemHidden) {
        out.push(item);
      }
    }
  }
  return out;
}

function isVisible(display) {
  return Boolean(display && display !== 'none');
}

const HEADER_CREATE_SVG = 'M12 3a1 1';
const HEADER_SETTINGS_SVG = 'M12 4a2 2';

function isCreateButton(btn) {
  return Boolean(
    btn &&
      !btn.hasAvatar &&
      btn.href !== 'ServiceLogin' &&
      String(btn.svg || '').startsWith(HEADER_CREATE_SVG)
  );
}

function isNotificationsButton(btn) {
  return Boolean(btn && btn.tag === 'ytd-notification-topbar-button-renderer');
}

function isAccountButton(btn) {
  return Boolean(btn && btn.hasAvatar === true);
}

function isSignInButton(btn) {
  return Boolean(btn && btn.href === 'ServiceLogin');
}

function isSettingsMenuButton(btn) {
  return Boolean(
    btn &&
      btn.tag === 'ytd-topbar-menu-button-renderer' &&
      !btn.hasAvatar &&
      String(btn.svg || '').startsWith(HEADER_SETTINGS_SVG)
  );
}

function headerButtonKey(btn) {
  return `${btn.tag}|${btn.id || ''}|${btn.hasAvatar ? 1 : 0}|${btn.href || ''}|${btn.svg || ''}`;
}

function findActiveHeaderButton(baseBtn, activeButtons, consumedIndexes) {
  const key = headerButtonKey(baseBtn);
  for (let i = 0; i < (activeButtons || []).length; i += 1) {
    if (consumedIndexes.has(i)) continue;
    if (headerButtonKey(activeButtons[i]) === key) {
      consumedIndexes.add(i);
      return activeButtons[i];
    }
  }
  return null;
}

function visibleMiniMoreEntries(sidebar) {
  return (sidebar?.miniEntries || []).filter(
    (e) => String(e.svg || '').startsWith(MINIGUIDE_MORE_SVG) && isVisible(e.display)
  );
}

function collectEffectiveSidebarEntries(sidebar) {
  if (!sidebar || !Array.isArray(sidebar.sections)) return [];
  const entries = [];
  for (const section of sidebar.sections) {
    const sectionHidden = !isVisible(section.display);
    for (const item of section.items || []) {
      const itemHidden = sectionHidden || !isVisible(item.display);
      if (item.tag === 'collapsible') {
        for (const sub of item.entries || []) {
          entries.push({
            href: sub.href || null,
            visible: !itemHidden && isVisible(sub.display),
            inCollapsible: true,
          });
        }
      } else {
        entries.push({
          href: item.href || null,
          visible: !itemHidden,
          inCollapsible: false,
        });
      }
    }
  }
  return entries;
}

function detectSidebarLayout(sidebar) {
  if (!sidebar || !Array.isArray(sidebar.sections) || sidebar.sections.length === 0) {
    return 'none';
  }
  const hasCollapsibleInHomeSection = sidebar.sections.some((sec) => {
    const items = sec.items || [];
    const hasHomeLink = items.some((i) => i.href === '/');
    const hasCollapsible = items.some((i) => i.tag === 'collapsible');
    return hasHomeLink && hasCollapsible;
  });
  return hasCollapsibleInHomeSection ? 'unified-collapsible' : 'classic';
}

function isExtensionError(errText) {
  return /chrome-extension:\/\/|moz-extension:\/\/|ZenEngine|GridFixer|zm-test-bridge/i.test(
    String(errText || '')
  );
}

function addCheck(checks, id, status, detail) {
  checks.push({ id, status, detail });
}

export function evaluateYouTubeCase({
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
    activeSnapshot?.schema === 'zenmode-debug/v1' && activeSnapshot?.site === 'youtube';
  addCheck(
    checks,
    'extension_loaded',
    extLoaded ? 'pass' : 'fail',
    extLoaded
      ? `ZenEngine v${activeSnapshot.version} active on ${activeSnapshot.pathname}`
      : 'Missing valid zenmode-debug/v1 snapshot for youtube'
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

  if (routeId === 'home' && presetId === 'home-zen') {
    const baseHome = baseDom.home;
    const activeHome = activeDom.home;

    if (baseHome && isVisible(baseHome.chipBarDisplay)) {
      const hidden = activeHome && !isVisible(activeHome.chipBarDisplay);
      addCheck(
        checks,
        'home_tabs_hidden',
        hidden ? 'pass' : 'fail',
        `chipBarDisplay: ${baseHome.chipBarDisplay} -> ${activeHome?.chipBarDisplay}`
      );
    } else {
      addCheck(checks, 'home_tabs_hidden', 'skip', 'Chip bar not present in baseline');
    }

    const baseShorts = (baseHome?.sections || []).filter((s) => (s.isShortsAttr || s.hasShortsLink) && isVisible(s.display));
    if (baseShorts.length > 0) {
      const activeShortsVisible = (activeHome?.sections || []).filter(
        (s) => (s.isShortsAttr || s.hasShortsLink) && isVisible(s.display)
      );
      addCheck(
        checks,
        'home_shorts_hidden',
        activeShortsVisible.length === 0 ? 'pass' : 'fail',
        `Visible Shorts sections: ${baseShorts.length} -> ${activeShortsVisible.length}`
      );
    } else {
      addCheck(checks, 'home_shorts_hidden', 'skip', 'No Shorts section in baseline');
    }

    const baseAds = (baseHome?.sections || []).filter((s) => s.hasAdSlot && isVisible(s.display));
    if (baseAds.length > 0) {
      const activeAdsVisible = (activeHome?.sections || []).filter(
        (s) => s.hasAdSlot && isVisible(s.display)
      );
      addCheck(
        checks,
        'home_ads_hidden',
        activeAdsVisible.length === 0 ? 'pass' : 'fail',
        `Visible Ad sections: ${baseAds.length} -> ${activeAdsVisible.length}`
      );
    } else {
      addCheck(checks, 'home_ads_hidden', 'skip', 'No Ad section in baseline');
    }

    if (baseHome && baseHome.richItemCount > 0 && settings.yt_home_videosPerRow) {
      const expectedCols = String(settings.yt_home_videosPerRow);
      const actualCols = activeHome?.gridItemsPerRowVar;
      addCheck(
        checks,
        'home_grid_columns',
        actualCols === expectedCols ? 'pass' : 'fail',
        `--ytd-rich-grid-items-per-row: expected ${expectedCols}, got ${actualCols}`
      );
    } else {
      addCheck(checks, 'home_grid_columns', 'skip', 'No rich items in baseline home feed');
    }

    if (baseHome && isVisible(baseHome.contentsDisplay)) {
      const preserved = activeHome && isVisible(activeHome.contentsDisplay);
      addCheck(
        checks,
        'home_main_feed_preserved',
        preserved ? 'pass' : 'fail',
        `contentsDisplay: ${activeHome?.contentsDisplay}`
      );
    } else {
      addCheck(checks, 'home_main_feed_preserved', 'skip', 'No home contents in baseline');
    }

    if (baseHome?.watchedProgressVisible === true) {
      const hidden = activeHome?.watchedProgressVisible === false;
      addCheck(
        checks,
        'home_watched_progress_hidden',
        hidden ? 'pass' : 'fail',
        `watchedProgressVisible: ${baseHome.watchedProgressVisible} -> ${activeHome?.watchedProgressVisible}`
      );
    } else {
      addCheck(
        checks,
        'home_watched_progress_hidden',
        'skip',
        'No watched progress indicator in baseline'
      );
    }

    const isFeedShelf = (s) =>
      Boolean(s.hasRichShelf) && !s.isShortsAttr && !s.hasShortsLink && !s.hasAdSlot;
    const baseFeedShelves = (baseHome?.sections || []).filter(
      (s) => isFeedShelf(s) && isVisible(s.display)
    );
    if (baseFeedShelves.length > 0) {
      const activeFeedShelves = (activeHome?.sections || []).filter(
        (s) => isFeedShelf(s) && isVisible(s.display)
      );
      addCheck(
        checks,
        'home_feed_shelves_hidden',
        activeFeedShelves.length === 0 ? 'pass' : 'fail',
        `Visible feed shelf sections: ${baseFeedShelves.length} -> ${activeFeedShelves.length}`
      );
    } else {
      addCheck(checks, 'home_feed_shelves_hidden', 'skip', 'No feed shelf sections in baseline');
    }
  }

  if (routeId === 'home' && presetId === 'header-zen') {
    const baseHeader = baseDom.header;
    const activeHeader = activeDom.header;

    // header_core_hidden: guide button, logo, voice button, and visible search boxes must hide.
    const coreTargets = [];
    if (isVisible(baseHeader?.guideBtn)) {
      coreTargets.push({ label: 'guideBtn', active: activeHeader?.guideBtn });
    }
    if (isVisible(baseHeader?.logo)) {
      coreTargets.push({ label: 'logo', active: activeHeader?.logo });
    }
    if (isVisible(baseHeader?.voiceBtn)) {
      coreTargets.push({ label: 'voiceBtn', active: activeHeader?.voiceBtn });
    }

    const searchBoxKey = (b) => `${b.tag}|${b.id || ''}`;
    const activeBoxesByKey = new Map();
    for (const b of activeHeader?.searchBoxes || []) {
      const k = searchBoxKey(b);
      if (!activeBoxesByKey.has(k)) activeBoxesByKey.set(k, []);
      activeBoxesByKey.get(k).push(b);
    }
    const consumedBoxCounts = new Map();
    for (const b of baseHeader?.searchBoxes || []) {
      // The narrow search button only counts when it is actually visible.
      if (b.id === 'search-button-narrow' && !isVisible(b.display)) continue;
      const k = searchBoxKey(b);
      const candidates = activeBoxesByKey.get(k) || [];
      const used = consumedBoxCounts.get(k) || 0;
      const activeMatch = candidates[used];
      if (activeMatch) consumedBoxCounts.set(k, used + 1);
      coreTargets.push({
        label: `searchBox(${b.id || b.tag || 'unknown'})`,
        active: activeMatch ? activeMatch.display : null,
      });
    }

    if (coreTargets.length === 0) {
      addCheck(checks, 'header_core_hidden', 'skip', 'No visible header core elements in baseline');
    } else {
      const stillVisible = coreTargets.filter((t) => isVisible(t.active));
      addCheck(
        checks,
        'header_core_hidden',
        stillVisible.length === 0 ? 'pass' : 'fail',
        stillVisible.length === 0
          ? `All ${coreTargets.length} visible header core element(s) hidden`
          : `Still visible: ${stillVisible
              .map((t) => `${t.label}=${t.active}`)
              .join(', ')}`
      );
    }

    const baseButtons = (baseHeader?.buttons || []).filter((b) => isVisible(b.display));

    // header_signedin_buttons_hidden: Create / Notifications / Account must hide.
    const signedInPresent = baseButtons.filter(
      (b) => isCreateButton(b) || isNotificationsButton(b) || isAccountButton(b)
    );
    if (signedInPresent.length === 0) {
      addCheck(
        checks,
        'header_signedin_buttons_hidden',
        'skip',
        'No Create/Notifications/Account buttons visible in baseline'
      );
    } else {
      const consumed = new Set();
      const stillVisible = [];
      for (const b of signedInPresent) {
        const activeMatch = findActiveHeaderButton(b, activeHeader?.buttons, consumed);
        if (activeMatch && isVisible(activeMatch.display)) stillVisible.push(b);
      }
      addCheck(
        checks,
        'header_signedin_buttons_hidden',
        stillVisible.length === 0 ? 'pass' : 'fail',
        stillVisible.length === 0
          ? `All ${signedInPresent.length} signed-in header button(s) hidden`
          : `Still visible signed-in buttons: ${stillVisible
              .map((b) => b.tag)
              .join(', ')}`
      );
    }

    // header_guest_controls_preserved: Sign-In and the settings menu must stay visible.
    const guestPresent = baseButtons.filter(
      (b) => isSignInButton(b) || isSettingsMenuButton(b)
    );
    if (guestPresent.length === 0) {
      addCheck(
        checks,
        'header_guest_controls_preserved',
        'skip',
        'No Sign-In or settings menu buttons visible in baseline'
      );
    } else {
      const consumed = new Set();
      const missing = [];
      for (const b of guestPresent) {
        const activeMatch = findActiveHeaderButton(b, activeHeader?.buttons, consumed);
        if (!activeMatch || !isVisible(activeMatch.display)) missing.push(b);
      }
      addCheck(
        checks,
        'header_guest_controls_preserved',
        missing.length === 0 ? 'pass' : 'fail',
        missing.length === 0
          ? `All ${guestPresent.length} guest header control(s) preserved`
          : `Missing guest header controls: ${missing
              .map((b) => (isSignInButton(b) ? 'SignIn' : 'SettingsMenu'))
              .join(', ')}`
      );
    }
  }

  if (routeId === 'home' && presetId === 'sidebar-home-panel') {
    const baseEntries = collectEffectiveSidebarEntries(baseDom.sidebar);
    const activeEntries = collectEffectiveSidebarEntries(activeDom.sidebar);

    const baseHomeEntries = baseEntries.filter((e) => e.href === '/' && e.visible);
    if (baseHomeEntries.length > 0) {
      const activeHomeVisible = activeEntries.filter((e) => e.href === '/' && e.visible);
      addCheck(
        checks,
        'sidebar_home_hidden',
        activeHomeVisible.length === 0 ? 'pass' : 'fail',
        `Visible Home entries: ${baseHomeEntries.length} -> ${activeHomeVisible.length}`
      );
    } else {
      addCheck(checks, 'sidebar_home_hidden', 'skip', 'Sidebar Home entry not visible in baseline');
    }

    const baseOtherEntries = baseEntries.filter((e) => !HOME_PANEL_HREFS.has(e.href) && e.visible);
    if (baseOtherEntries.length > 0) {
      const activeOtherVisible = activeEntries.filter(
        (e) => !HOME_PANEL_HREFS.has(e.href) && e.visible
      );
      const drawerOk = isVisible(activeDom.sidebar?.drawerDisplay);
      const passed = drawerOk && activeOtherVisible.length > 0;
      addCheck(
        checks,
        'sidebar_other_sections_preserved',
        passed ? 'pass' : 'fail',
        `Non-home visible sidebar entries: ${baseOtherEntries.length} -> ${activeOtherVisible.length} (drawer=${activeDom.sidebar?.drawerDisplay})`
      );
    } else {
      addCheck(
        checks,
        'sidebar_other_sections_preserved',
        'skip',
        'No non-home sidebar entries visible in baseline'
      );
    }

    // sidebar_miniguide_more_preserved: hideHomePanel must not collapse the mini-guide More button.
    const baseMiniMore = visibleMiniMoreEntries(baseDom.sidebar);
    if (baseMiniMore.length === 0) {
      addCheck(
        checks,
        'sidebar_miniguide_more_preserved',
        'skip',
        'Mini-guide More button not visible in baseline'
      );
    } else {
      const activeMiniMore = visibleMiniMoreEntries(activeDom.sidebar);
      addCheck(
        checks,
        'sidebar_miniguide_more_preserved',
        activeMiniMore.length > 0 ? 'pass' : 'fail',
        `Visible mini-guide More entries: ${baseMiniMore.length} -> ${activeMiniMore.length}`
      );
    }
  }

  if (routeId === 'home' && presetId === 'sidebar-explore-footer') {
    if (isVisible(baseDom.sidebar?.footerDisplay)) {
      const hidden = !isVisible(activeDom.sidebar?.footerDisplay);
      addCheck(
        checks,
        'sidebar_footer_hidden',
        hidden ? 'pass' : 'fail',
        `footerDisplay: ${baseDom.sidebar.footerDisplay} -> ${activeDom.sidebar?.footerDisplay}`
      );
    } else {
      addCheck(checks, 'sidebar_footer_hidden', 'skip', 'Sidebar footer not visible in baseline');
    }

    const baseExploreYoutube = collectEffectiveSidebarEntries(baseDom.sidebar).filter(
      (e) => isExploreOrYoutubeHref(e.href) && e.visible
    );
    if (baseExploreYoutube.length > 0) {
      const activeExploreYoutube = collectEffectiveSidebarEntries(activeDom.sidebar).filter(
        (e) => isExploreOrYoutubeHref(e.href) && e.visible
      );
      addCheck(
        checks,
        'sidebar_explore_youtube_hidden',
        activeExploreYoutube.length === 0 ? 'pass' : 'fail',
        activeExploreYoutube.length === 0
          ? `Visible Explore/YouTube entries: ${baseExploreYoutube.length} -> 0`
          : `Still visible Explore/YouTube entries: ${activeExploreYoutube.map((e) => e.href).join(', ')}`
      );
    } else {
      addCheck(
        checks,
        'sidebar_explore_youtube_hidden',
        'skip',
        'No Explore/YouTube sidebar entries visible in baseline'
      );
    }

    const baseHomeEntries = collectEffectiveSidebarEntries(baseDom.sidebar).filter(
      (e) => e.href === '/' && e.visible
    );
    if (baseHomeEntries.length > 0) {
      const activeHomeEntries = collectEffectiveSidebarEntries(activeDom.sidebar).filter(
        (e) => e.href === '/' && e.visible
      );
      addCheck(
        checks,
        'sidebar_home_preserved',
        activeHomeEntries.length > 0 ? 'pass' : 'fail',
        `Visible Home entries: ${baseHomeEntries.length} -> ${activeHomeEntries.length}`
      );
    } else {
      addCheck(checks, 'sidebar_home_preserved', 'skip', 'Sidebar Home entry not visible in baseline');
    }

    // sidebar_miniguide_more_hidden: hideExplorePanel + hideYoutubePanel hide the mini-guide More button.
    const baseMiniMore = visibleMiniMoreEntries(baseDom.sidebar);
    if (baseMiniMore.length === 0) {
      addCheck(
        checks,
        'sidebar_miniguide_more_hidden',
        'skip',
        'Mini-guide More button not visible in baseline'
      );
    } else {
      const activeMiniMore = visibleMiniMoreEntries(activeDom.sidebar);
      addCheck(
        checks,
        'sidebar_miniguide_more_hidden',
        activeMiniMore.length === 0 ? 'pass' : 'fail',
        `Visible mini-guide More entries: ${baseMiniMore.length} -> ${activeMiniMore.length}`
      );
    }
  }

  if (routeId === 'home' && presetId === 'sidebar-you-subs') {
    // sidebar_your_videos_hidden: studio / Your-videos entries must disappear.
    const baseYourVideos = collectEffectiveSidebarEntries(baseDom.sidebar).filter(
      (e) => isYourVideosHref(e.href) && e.visible
    );
    if (baseYourVideos.length === 0) {
      addCheck(
        checks,
        'sidebar_your_videos_hidden',
        'skip',
        'No Your-videos sidebar entry visible in baseline'
      );
    } else {
      const activeYourVideos = collectEffectiveSidebarEntries(activeDom.sidebar).filter(
        (e) => isYourVideosHref(e.href) && e.visible
      );
      addCheck(
        checks,
        'sidebar_your_videos_hidden',
        activeYourVideos.length === 0 ? 'pass' : 'fail',
        activeYourVideos.length === 0
          ? `Visible Your-videos entries: ${baseYourVideos.length} -> 0`
          : `Still visible Your-videos entries: ${activeYourVideos
              .map((e) => e.href)
              .join(', ')}`
      );
    }

    // sidebar_your_channel_hidden: You-section /@handle entries must disappear
    // while Subscriptions-section /@handle entries stay visible.
    const baseYouHandles = collectSectionHandles(baseDom.sidebar, { you: true });
    const baseSubHandles = collectSectionHandles(baseDom.sidebar, { subs: true });
    if (baseYouHandles.length === 0 && baseSubHandles.length === 0) {
      addCheck(
        checks,
        'sidebar_your_channel_hidden',
        'skip',
        'No You-section or Subscriptions /@handle entries visible in baseline'
      );
    } else {
      const activeYouHandles = collectSectionHandles(activeDom.sidebar, { you: true });
      const activeSubHrefs = new Set(
        collectSectionHandles(activeDom.sidebar, { subs: true }).map((e) => e.href)
      );
      const lostSubs = baseSubHandles.filter((e) => !activeSubHrefs.has(e.href));
      const passed = activeYouHandles.length === 0 && lostSubs.length === 0;
      addCheck(
        checks,
        'sidebar_your_channel_hidden',
        passed ? 'pass' : 'fail',
        `You-section handles: ${baseYouHandles.length} -> ${activeYouHandles.length}; ` +
          `Subscriptions handles preserved: ${baseSubHandles.length - lostSubs.length}/${baseSubHandles.length}`
      );
    }

    // sidebar_signin_promo_hidden: the sign-in promo renderer must disappear.
    const basePromo = (baseDom.sidebar?.sections || []).find(
      (s) => s.tag === 'ytd-guide-signin-promo-renderer' && isVisible(s.display)
    );
    if (!basePromo) {
      addCheck(
        checks,
        'sidebar_signin_promo_hidden',
        'skip',
        'Sign-in promo not visible in baseline'
      );
    } else {
      const activePromo = (activeDom.sidebar?.sections || []).find(
        (s) => s.tag === 'ytd-guide-signin-promo-renderer'
      );
      const hidden = Boolean(activePromo) && !isVisible(activePromo.display);
      addCheck(
        checks,
        'sidebar_signin_promo_hidden',
        hidden ? 'pass' : 'fail',
        `Sign-in promo display: ${basePromo.display} -> ${activePromo?.display ?? 'absent'}`
      );
    }

    // sidebar_youtube_panel_without_explore: hideYoutubePanel must hide More-from-YouTube
    // entries while keeping Explore entries visible.
    const baseEntriesAll = collectEffectiveSidebarEntries(baseDom.sidebar);
    const activeEntriesAll = collectEffectiveSidebarEntries(activeDom.sidebar);
    const baseExplore = baseEntriesAll.filter((e) => isExploreOnlyHref(e.href) && e.visible);
    const baseYoutube = baseEntriesAll.filter((e) => isYoutubePanelOnlyHref(e.href) && e.visible);
    if (baseExplore.length === 0 && baseYoutube.length === 0) {
      addCheck(
        checks,
        'sidebar_youtube_panel_without_explore',
        'skip',
        'No Explore or More-from-YouTube sidebar entries visible in baseline'
      );
    } else {
      const activeVisibleHrefs = new Set(
        activeEntriesAll.filter((e) => e.visible).map((e) => e.href)
      );
      const lostExplore = baseExplore.filter((e) => !activeVisibleHrefs.has(e.href));
      const leakedYoutube = activeEntriesAll.filter(
        (e) => isYoutubePanelOnlyHref(e.href) && e.visible
      );
      const passed = lostExplore.length === 0 && leakedYoutube.length === 0;
      addCheck(
        checks,
        'sidebar_youtube_panel_without_explore',
        passed ? 'pass' : 'fail',
        passed
          ? `YouTube entries: ${baseYoutube.length} -> 0; Explore entries preserved: ${baseExplore.length}/${baseExplore.length}`
          : [
              leakedYoutube.length > 0
                ? `Still visible YouTube entries: ${leakedYoutube.map((e) => e.href).join(', ')}`
                : null,
              lostExplore.length > 0
                ? `Lost Explore entries: ${lostExplore.map((e) => e.href).join(', ')}`
                : null,
            ]
              .filter(Boolean)
              .join('; ')
      );
    }
  }

  if (routeId === 'search' && presetId === 'search-zen') {
    const baseShorts = (baseDom.search?.gridShelves || []).filter(
      (s) => s.hasShortsLink && isVisible(s.display)
    );
    if (baseShorts.length > 0) {
      const activeShorts = (activeDom.search?.gridShelves || []).filter(
        (s) => s.hasShortsLink && isVisible(s.display)
      );
      addCheck(
        checks,
        'search_shorts_hidden',
        activeShorts.length === 0 ? 'pass' : 'fail',
        `Visible Shorts grid shelves: ${baseShorts.length} -> ${activeShorts.length}`
      );
    } else {
      addCheck(checks, 'search_shorts_hidden', 'skip', 'No Shorts grid shelf in baseline');
    }

    const baseRefinements = (baseDom.search?.refinementCards || []).filter((c) =>
      isVisible(c.display)
    );
    if (baseRefinements.length > 0) {
      const activeRefinements = (activeDom.search?.refinementCards || []).filter((c) =>
        isVisible(c.display)
      );
      addCheck(
        checks,
        'search_refinement_hidden',
        activeRefinements.length === 0 ? 'pass' : 'fail',
        `Visible refinement cards: ${baseRefinements.length} -> ${activeRefinements.length}`
      );
    } else {
      addCheck(checks, 'search_refinement_hidden', 'skip', 'No refinement cards in baseline');
    }

    if (baseDom.search?.aiSummaryVisible) {
      const hidden = !activeDom.search?.aiSummaryVisible;
      addCheck(
        checks,
        'search_ai_summaries_hidden',
        hidden ? 'pass' : 'fail',
        `aiSummaryVisible: ${baseDom.search.aiSummaryVisible} -> ${activeDom.search?.aiSummaryVisible}`
      );
    } else {
      addCheck(
        checks,
        'search_ai_summaries_hidden',
        'skip',
        'No AI summary visible in baseline'
      );
    }

    if (baseDom.search?.chaptersVisible && !settings.yt_search_hideChapters) {
      const preserved = activeDom.search?.chaptersVisible === true;
      addCheck(
        checks,
        'search_chapters_preserved',
        preserved ? 'pass' : 'fail',
        `chaptersVisible: ${baseDom.search.chaptersVisible} -> ${activeDom.search?.chaptersVisible}`
      );
    } else {
      addCheck(
        checks,
        'search_chapters_preserved',
        'skip',
        'No chapter expanders visible in baseline (or hideChapters enabled)'
      );
    }

    if (baseDom.search?.watchedProgressVisible === true && settings.yt_search_hideWatchedProgress) {
      const hidden = activeDom.search?.watchedProgressVisible === false;
      addCheck(
        checks,
        'search_watched_progress_hidden',
        hidden ? 'pass' : 'fail',
        `watchedProgressVisible: ${baseDom.search.watchedProgressVisible} -> ${activeDom.search?.watchedProgressVisible}`
      );
    } else {
      addCheck(
        checks,
        'search_watched_progress_hidden',
        'skip',
        'No watched progress indicator in baseline search results'
      );
    }

    if (typeof domMetrics.searchResultCount === 'number') {
      addCheck(
        checks,
        'search_results_preserved',
        domMetrics.searchResultCount > 0 ? 'pass' : 'fail',
        `Visible search video renderers: ${domMetrics.searchResultCount}`
      );
    }
  }

  if (routeId === 'search' && presetId === 'search-chapters') {
    if (baseDom.search?.chaptersVisible) {
      const hidden = !activeDom.search?.chaptersVisible;
      addCheck(
        checks,
        'search_chapters_hidden',
        hidden ? 'pass' : 'fail',
        `chaptersVisible: ${baseDom.search.chaptersVisible} -> ${activeDom.search?.chaptersVisible}`
      );
    } else {
      addCheck(checks, 'search_chapters_hidden', 'skip', 'No chapter expanders visible in baseline');
    }

    if (baseDom.search?.aiSummaryVisible && !settings.yt_search_hideAiSummaries) {
      const preserved = activeDom.search?.aiSummaryVisible === true;
      addCheck(
        checks,
        'search_ai_summaries_preserved',
        preserved ? 'pass' : 'fail',
        `aiSummaryVisible: ${baseDom.search.aiSummaryVisible} -> ${activeDom.search?.aiSummaryVisible}`
      );
    } else {
      addCheck(
        checks,
        'search_ai_summaries_preserved',
        'skip',
        'No AI summary visible in baseline (or hideAiSummaries enabled)'
      );
    }

    if (typeof domMetrics.searchResultCount === 'number') {
      addCheck(
        checks,
        'search_results_preserved',
        domMetrics.searchResultCount > 0 ? 'pass' : 'fail',
        `Visible search video renderers: ${domMetrics.searchResultCount}`
      );
    }
  }

  if (routeId === 'watch' && presetId === 'watch-zen') {
    const baseWatch = baseDom.watch;
    const activeWatch = activeDom.watch;

    if (baseWatch && isVisible(baseWatch.commentsDisplay)) {
      const hidden = activeWatch && !isVisible(activeWatch.commentsDisplay);
      addCheck(
        checks,
        'watch_comments_hidden',
        hidden ? 'pass' : 'fail',
        `commentsDisplay: ${baseWatch.commentsDisplay} -> ${activeWatch?.commentsDisplay}`
      );
    } else {
      addCheck(checks, 'watch_comments_hidden', 'skip', 'Comments not visible in baseline');
    }

    if (baseWatch && isVisible(baseWatch.secondaryResultsDisplay)) {
      const hidden = activeWatch && !isVisible(activeWatch.secondaryResultsDisplay);
      addCheck(
        checks,
        'watch_suggested_hidden',
        hidden ? 'pass' : 'fail',
        `secondaryResultsDisplay: ${baseWatch.secondaryResultsDisplay} -> ${activeWatch?.secondaryResultsDisplay}`
      );
    } else {
      addCheck(
        checks,
        'watch_suggested_hidden',
        'skip',
        'Secondary results not visible in baseline'
      );
    }

    if (baseWatch && isVisible(baseWatch.sponsorDisplay)) {
      const hidden = activeWatch && !isVisible(activeWatch.sponsorDisplay);
      addCheck(
        checks,
        'watch_join_hidden',
        hidden ? 'pass' : 'fail',
        `sponsorDisplay: ${baseWatch.sponsorDisplay} -> ${activeWatch?.sponsorDisplay}`
      );
    } else {
      addCheck(checks, 'watch_join_hidden', 'skip', 'Join button not visible in baseline');
    }

    if (typeof domMetrics.playerVisible === 'boolean') {
      addCheck(
        checks,
        'watch_player_preserved',
        domMetrics.playerVisible ? 'pass' : 'fail',
        `playerVisible=${domMetrics.playerVisible}`
      );
    }

    // watch_metadata_hidden: title, subscriber count, subscribe button, like/dislike, and description must hide.
    const META_KEYS = [
      { key: 'titleDisplay', label: 'title' },
      { key: 'subCountDisplay', label: 'subCount' },
      { key: 'subBtnDisplay', label: 'subscribeButton' },
      { key: 'likeDislikeDisplay', label: 'likeDislike' },
      { key: 'descDisplay', label: 'description' },
    ];
    const baseMetaVisible = META_KEYS.filter((m) => baseWatch && isVisible(baseWatch[m.key]));
    if (baseMetaVisible.length === 0) {
      addCheck(checks, 'watch_metadata_hidden', 'skip', 'No watch metadata visible in baseline');
    } else {
      const stillVisible = baseMetaVisible.filter((m) =>
        isVisible(activeWatch?.[m.key])
      );
      addCheck(
        checks,
        'watch_metadata_hidden',
        stillVisible.length === 0 ? 'pass' : 'fail',
        stillVisible.length === 0
          ? `All ${baseMetaVisible.length} visible metadata element(s) hidden`
          : `Still visible metadata: ${stillVisible.map((m) => m.label).join(', ')}`
      );
    }

    // watch_action_buttons_hidden: only buttons targeted by enabled watch-zen toggles must hide.
    const isTargetedWatchAction = (b) => {
      if (b.parent === 'ytd-menu-renderer') {
        return Boolean(settings.yt_video_hideCollaspedButton);
      }
      const svg = b.svg || '';
      if (b.tag?.includes('segmented-like-dislike')) {
        return Boolean(settings.yt_video_hideLikesDislikesButton);
      }
      if (svg.startsWith('M10 3.158') || svg.startsWith('M15 5.63')) {
        return Boolean(settings.yt_video_hideShareButton);
      }
      if (svg.startsWith('M480-80q0-83')) {
        return Boolean(settings.yt_video_hideAskButton);
      }
      if (svg.startsWith('M19 2H5a2 2')) {
        return Boolean(settings.yt_video_hideSaveButton);
      }
      if (b.tag === 'ytd-download-button-renderer' || svg.startsWith('M12 2a1 1')) {
        return Boolean(settings.yt_video_hideDownloadButton);
      }
      return false;
    };

    const baseActionButtons = (baseWatch?.actionButtons || []).filter(
      (b) => isVisible(b.display) && isTargetedWatchAction(b)
    );
    if (baseActionButtons.length === 0) {
      addCheck(
        checks,
        'watch_action_buttons_hidden',
        'skip',
        'No targeted action buttons visible in baseline'
      );
    } else {
      const actionKey = (b) => `${b.parent}|${b.tag}|${b.id || ''}|${b.svg || ''}`;
      const activeByKey = new Map();
      for (const b of activeWatch?.actionButtons || []) {
        const k = actionKey(b);
        if (!activeByKey.has(k)) activeByKey.set(k, []);
        activeByKey.get(k).push(b);
      }
      const consumed = new Map();
      const stillVisible = [];
      for (const b of baseActionButtons) {
        const k = actionKey(b);
        const candidates = activeByKey.get(k) || [];
        const used = consumed.get(k) || 0;
        const activeMatch = candidates[used];
        if (activeMatch) consumed.set(k, used + 1);
        if (activeMatch && isVisible(activeMatch.display)) stillVisible.push(b);
      }
      addCheck(
        checks,
        'watch_action_buttons_hidden',
        stillVisible.length === 0 ? 'pass' : 'fail',
        stillVisible.length === 0
          ? `All ${baseActionButtons.length} targeted action button(s) hidden`
          : `Still visible action buttons: ${stillVisible
              .map((b) => b.parent || b.tag)
              .join(', ')}`
      );
    }

    // watch_suggested_tabs_hidden: related-video chip bars/tabs must hide.
    const baseChips = (baseWatch?.secondaryChips || []).filter((c) => isVisible(c.display));
    if (baseChips.length === 0) {
      addCheck(
        checks,
        'watch_suggested_tabs_hidden',
        'skip',
        'No suggested-video tabs/chips visible in baseline'
      );
    } else {
      const activeChips = (activeWatch?.secondaryChips || []).filter((c) =>
        isVisible(c.display)
      );
      addCheck(
        checks,
        'watch_suggested_tabs_hidden',
        activeChips.length === 0 ? 'pass' : 'fail',
        `Visible suggested tabs/chips: ${baseChips.length} -> ${activeChips.length}`
      );
    }

    // watch_player_ui_hidden: player overlays and the comment input must hide.
    const PLAYER_UI_KEYS = [
      'cinematicsDisplay',
      'autoplayDisplay',
      'chaptersDisplay',
      'heatMapDisplay',
      'paidPromoDisplay',
      'commentInputDisplay',
    ];
    const baseUiVisible = PLAYER_UI_KEYS.filter((k) =>
      isVisible(baseWatch?.playerUi?.[k])
    );
    if (baseUiVisible.length === 0) {
      addCheck(
        checks,
        'watch_player_ui_hidden',
        'skip',
        'No player UI elements visible in baseline'
      );
    } else {
      const stillVisible = baseUiVisible.filter((k) =>
        isVisible(activeWatch?.playerUi?.[k])
      );
      addCheck(
        checks,
        'watch_player_ui_hidden',
        stillVisible.length === 0 ? 'pass' : 'fail',
        stillVisible.length === 0
          ? `All ${baseUiVisible.length} visible player UI element(s) hidden`
          : `Still visible player UI: ${stillVisible.join(', ')}`
      );
    }

    // watch_shop_button_hidden: action-bar Shop button must hide when hideStore is enabled.
    if (isVisible(baseWatch?.shopButtonDisplay) && settings.yt_video_hideStore) {
      const hidden = !isVisible(activeWatch?.shopButtonDisplay);
      addCheck(
        checks,
        'watch_shop_button_hidden',
        hidden ? 'pass' : 'fail',
        `shopButtonDisplay: ${baseWatch.shopButtonDisplay} -> ${activeWatch?.shopButtonDisplay}`
      );
    } else {
      addCheck(
        checks,
        'watch_shop_button_hidden',
        'skip',
        'No visible Shop action button in baseline'
      );
    }

    // watch_watched_progress_hidden: suggested/watch thumbnail progress bars must hide.
    if (baseWatch?.watchedProgressVisible === true && settings.yt_video_hideWatchedProgress) {
      const hidden = activeWatch?.watchedProgressVisible === false;
      addCheck(
        checks,
        'watch_watched_progress_hidden',
        hidden ? 'pass' : 'fail',
        `watchedProgressVisible: ${baseWatch.watchedProgressVisible} -> ${activeWatch?.watchedProgressVisible}`
      );
    } else {
      addCheck(
        checks,
        'watch_watched_progress_hidden',
        'skip',
        'No watched progress indicator in baseline watch page'
      );
    }
  }

  if (routeId === 'channel' && presetId === 'home-zen') {
    if (typeof domMetrics.channelContentsVisible === 'boolean') {
      addCheck(
        checks,
        'channel_not_affected_by_home_rules',
        domMetrics.channelContentsVisible ? 'pass' : 'fail',
        `channelContentsVisible=${domMetrics.channelContentsVisible}`
      );
    } else {
      addCheck(
        checks,
        'channel_not_affected_by_home_rules',
        'skip',
        'channelContentsVisible metric unavailable'
      );
    }
  }

  if (routeId === 'channel' && presetId === 'channel-zen') {
    const baseChan = baseDom.channel;
    const activeChan = activeDom.channel;

    if (baseChan?.watchedProgressVisible === true && settings.yt_channel_hideWatchedProgress) {
      const hidden = activeChan?.watchedProgressVisible === false;
      addCheck(
        checks,
        'channel_watched_progress_hidden',
        hidden ? 'pass' : 'fail',
        `watchedProgressVisible: ${baseChan.watchedProgressVisible} -> ${activeChan?.watchedProgressVisible}`
      );
    } else {
      addCheck(
        checks,
        'channel_watched_progress_hidden',
        'skip',
        'No watched progress indicator in baseline channel grid'
      );
    }

    if (baseChan && baseChan.richItemCount > 0 && settings.yt_channel_videosPerRow) {
      const expectedCols = String(settings.yt_channel_videosPerRow);
      const actualCols = activeChan?.gridItemsPerRowVar;
      addCheck(
        checks,
        'channel_grid_columns',
        actualCols === expectedCols ? 'pass' : 'fail',
        `--ytd-rich-grid-items-per-row: expected ${expectedCols}, got ${actualCols}`
      );
    } else {
      addCheck(checks, 'channel_grid_columns', 'skip', 'No rich items in baseline channel grid');
    }
  }

  if (routeId === 'subscriptions' && presetId === 'subscriptions-zen') {
    const baseShorts = baselineDomMetrics?.subscriptionsVisibleShortsShelves;
    const activeShorts = domMetrics?.subscriptionsVisibleShortsShelves;
    if (typeof baseShorts === 'number' && baseShorts > 0) {
      addCheck(
        checks,
        'subscriptions_shorts_hidden',
        activeShorts === 0 ? 'pass' : 'fail',
        `Visible Subscriptions Shorts shelves: ${baseShorts} -> ${activeShorts}`
      );
    } else {
      addCheck(
        checks,
        'subscriptions_shorts_hidden',
        'skip',
        'No Shorts shelf present in baseline subscriptions feed'
      );
    }

    // subscriptions_most_relevant_hidden: non-Shorts rich shelves must hide while
    // non-rich-shelf sections (plain headers/ads) stay visible.
    const isMostRelevantSection = (s) =>
      Boolean(s.hasRichShelf) && !s.isShortsAttr && !s.hasShortsLink;
    const baseSubSections = baseDom.subscriptions?.sections || [];
    const activeSubSections = activeDom.subscriptions?.sections || [];
    const baseMostRelevant = baseSubSections.filter(
      (s) => isMostRelevantSection(s) && isVisible(s.display)
    );
    const basePlainSections = baseSubSections.filter(
      (s) => !s.hasRichShelf && isVisible(s.display)
    );

    if (baseMostRelevant.length === 0 && basePlainSections.length === 0) {
      addCheck(
        checks,
        'subscriptions_most_relevant_hidden',
        'skip',
        'No most-relevant or plain sections visible in baseline'
      );
    } else {
      const activeMostRelevant = activeSubSections.filter(
        (s) => isMostRelevantSection(s) && isVisible(s.display)
      );
      const plainLost = [];
      baseSubSections.forEach((s, idx) => {
        if (!s.hasRichShelf && isVisible(s.display)) {
          const activeSec = activeSubSections[idx];
          if (!activeSec || !isVisible(activeSec.display)) plainLost.push(idx);
        }
      });
      const passed = activeMostRelevant.length === 0 && plainLost.length === 0;
      addCheck(
        checks,
        'subscriptions_most_relevant_hidden',
        passed ? 'pass' : 'fail',
        `Visible most-relevant shelves: ${baseMostRelevant.length} -> ${activeMostRelevant.length}; plain sections lost: ${plainLost.length}`
      );
    }

    const baseSubs = baseDom.subscriptions;
    const activeSubs = activeDom.subscriptions;
    if (baseSubs?.watchedProgressVisible === true && settings.yt_subscriptions_hideWatchedProgress) {
      const hidden = activeSubs?.watchedProgressVisible === false;
      addCheck(
        checks,
        'subscriptions_watched_progress_hidden',
        hidden ? 'pass' : 'fail',
        `watchedProgressVisible: ${baseSubs.watchedProgressVisible} -> ${activeSubs?.watchedProgressVisible}`
      );
    } else {
      addCheck(
        checks,
        'subscriptions_watched_progress_hidden',
        'skip',
        'No watched progress indicator in baseline subscriptions feed'
      );
    }

    if (baseSubs && baseSubs.richItemCount > 0 && settings.yt_subscriptions_videosPerRow) {
      const expectedCols = String(settings.yt_subscriptions_videosPerRow);
      const actualCols = activeSubs?.gridItemsPerRowVar;
      addCheck(
        checks,
        'subscriptions_grid_columns',
        actualCols === expectedCols ? 'pass' : 'fail',
        `--ytd-rich-grid-items-per-row: expected ${expectedCols}, got ${actualCols}`
      );
    } else {
      addCheck(checks, 'subscriptions_grid_columns', 'skip', 'No rich items in baseline subscriptions grid');
    }
  }

  const failed = checks.some((c) => c.status === 'fail');
  return {
    status: failed ? 'fail' : 'pass',
    checks,
  };
}

export function summarizeLayoutFingerprint(snapshot) {
  const dom = snapshot?.dom || {};
  return {
    sidebarLayout: detectSidebarLayout(dom.sidebar),
    sidebarSections: dom.sidebar?.sections?.length ?? 0,
    sidebarFooterVisible: isVisible(dom.sidebar?.footerDisplay),
    homePresent: Boolean(dom.home),
    homeHasChips: isVisible(dom.home?.chipBarDisplay),
    homeHasVideos: (dom.home?.richItemCount || 0) > 0,
    homeGridCols: dom.home?.gridItemsPerRowVar || null,
    searchPresent: Boolean(dom.search),
    watchPresent: Boolean(dom.watch),
    watchCommentsVisible: isVisible(dom.watch?.commentsDisplay),
    watchSuggestedVisible: isVisible(dom.watch?.secondaryResultsDisplay),
  };
}

export function diffSessionSnapshots(records) {
  const grouped = new Map();
  for (const rec of records) {
    if (!rec.snapshot) continue;
    const key = `${rec.routeId}::${rec.presetId}`;
    if (!grouped.has(key)) {
      grouped.set(key, { routeId: rec.routeId, presetId: rec.presetId, entries: [] });
    }
    grouped.get(key).entries.push({
      sessionKey: rec.sessionKey,
      fingerprint: summarizeLayoutFingerprint(rec.snapshot),
    });
  }

  const diffs = [];
  for (const group of grouped.values()) {
    if (group.entries.length < 2) continue;
    const fields = Object.keys(group.entries[0].fingerprint);
    const differences = [];
    for (const field of fields) {
      const bySession = {};
      const distinct = new Set();
      for (const entry of group.entries) {
        const val = entry.fingerprint[field];
        bySession[entry.sessionKey] = val;
        distinct.add(JSON.stringify(val));
      }
      if (distinct.size > 1) {
        differences.push({ field, values: bySession });
      }
    }
    if (differences.length > 0) {
      diffs.push({
        routeId: group.routeId,
        presetId: group.presetId,
        differences,
      });
    }
  }

  return diffs;
}
