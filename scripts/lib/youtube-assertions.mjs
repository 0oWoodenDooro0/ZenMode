import { summarizeTwitchLayoutFingerprint } from './twitch-matrix.mjs';
import { summarizeBilibiliLayoutFingerprint } from './bilibili-matrix.mjs';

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


// ---------------------------------------------------------------------------
// Reusable assertion helpers
// ---------------------------------------------------------------------------

/**
 * O(N) keyed multiset matcher over `activeItems`. Each call consumes the next
 * unconsumed active item whose key equals the base item's key, so duplicate
 * keys pair up in arrival order and are never double-consumed. Returns
 * `undefined` once a key's group is exhausted or the key is absent.
 */
export function createKeyedMatcher(activeItems, keyFn) {
  const groups = new Map();
  for (const item of activeItems || []) {
    const key = keyFn(item);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  const cursors = new Map();
  return function matchItem(baseItem) {
    const key = keyFn(baseItem);
    const group = groups.get(key);
    if (!group) return undefined;
    const index = cursors.get(key) || 0;
    if (index >= group.length) return undefined;
    cursors.set(key, index + 1);
    return group[index];
  };
}

/** Consume keyed matches for every base item, in order. */
function matchKeyedGroup(baseItems, activeItems, keyFn) {
  const match = createKeyedMatcher(activeItems, keyFn);
  return baseItems.map((item) => match(item));
}

/**
 * Single display value: visible in baseline, must be hidden in active.
 * `activePresent` models snapshots where a missing container means "not
 * hidden" rather than "hidden"; `enabled` gates the whole check.
 */
function checkDisplayHidden(checks, id, {
  getBase,
  getActive,
  label,
  skipDetail,
  enabled = true,
  activePresent = () => true,
}) {
  if (!enabled || !isVisible(getBase())) {
    addCheck(checks, id, 'skip', skipDetail);
    return;
  }
  const hidden = activePresent() && !isVisible(getActive());
  addCheck(
    checks,
    id,
    hidden ? 'pass' : 'fail',
    `${label}: ${getBase()} -> ${getActive()}`
  );
}

/** watchedProgressVisible must flip from exactly `true` (baseline) to exactly `false` (active). */
function checkWatchedProgressHidden(checks, id, {
  baseSection,
  activeSection,
  enabled = true,
  skipDetail,
}) {
  checkBooleanHidden(checks, id, {
    getBase: () => baseSection?.watchedProgressVisible,
    getActive: () => activeSection?.watchedProgressVisible,
    label: 'watchedProgressVisible',
    enabled,
    strict: true,
    skipDetail,
  });
}

/** Visible search video renderers must be present in the active snapshot. */
function checkSearchResultsPreserved(checks, domMetrics) {
  if (typeof domMetrics.searchResultCount === 'number') {
    addCheck(
      checks,
      'search_results_preserved',
      domMetrics.searchResultCount > 0 ? 'pass' : 'fail',
      `Visible search video renderers: ${domMetrics.searchResultCount}`
    );
  }
}

/**
 * Boolean flag must flip from truthy (baseline) to hidden (active). With
 * `strict`, baseline must be exactly `true` and active exactly `false`;
 * otherwise plain truthiness decides both sides.
 */
function checkBooleanHidden(checks, id, {
  getBase,
  getActive,
  label,
  skipDetail,
  enabled = true,
  strict = false,
}) {
  const baseValue = getBase();
  const gated = strict ? baseValue === true : Boolean(baseValue);
  if (!enabled || !gated) {
    addCheck(checks, id, 'skip', skipDetail);
    return;
  }
  const activeValue = getActive();
  const hidden = strict ? activeValue === false : !activeValue;
  addCheck(
    checks,
    id,
    hidden ? 'pass' : 'fail',
    `${label}: ${baseValue} -> ${activeValue}`
  );
}

/** Boolean flag visible in baseline must stay exactly `true` in active. */
function checkBooleanPreserved(checks, id, {
  getBase,
  getActive,
  label,
  skipDetail,
  enabled = true,
}) {
  if (!enabled || !getBase()) {
    addCheck(checks, id, 'skip', skipDetail);
    return;
  }
  const preserved = getActive() === true;
  addCheck(
    checks,
    id,
    preserved ? 'pass' : 'fail',
    `${label}: ${getBase()} -> ${getActive()}`
  );
}

/**
 * Baseline collection (already filtered) must empty out in active. When
 * `listFailPrefix` is set, failures list the surviving items instead of
 * counts.
 */
function checkCollectionHidden(checks, id, {
  baseItems,
  activeItems,
  label,
  skipDetail,
  listFailPrefix = null,
  listItem = (item) => item,
}) {
  if (baseItems.length === 0) {
    addCheck(checks, id, 'skip', skipDetail);
    return;
  }
  if (activeItems.length === 0) {
    addCheck(checks, id, 'pass', `${label}: ${baseItems.length} -> 0`);
    return;
  }
  const detail = listFailPrefix
    ? `${listFailPrefix}: ${activeItems.map(listItem).join(', ')}`
    : `${label}: ${baseItems.length} -> ${activeItems.length}`;
  addCheck(checks, id, 'fail', detail);
}

/** Baseline collection (already filtered) must stay non-empty in active. */
function checkCollectionPreserved(checks, id, {
  baseItems,
  activeItems,
  label,
  skipDetail,
}) {
  if (baseItems.length === 0) {
    addCheck(checks, id, 'skip', skipDetail);
    return;
  }
  addCheck(
    checks,
    id,
    activeItems.length > 0 ? 'pass' : 'fail',
    `${label}: ${baseItems.length} -> ${activeItems.length}`
  );
}

/**
 * Responsive `videosPerRowAuto` column count by viewport width, matching the
 * breakpoints in `sites/youtube/styles.css`. Returns null for invalid widths.
 */
export function expectedAutoVideosPerRow(viewportWidth) {
  if (typeof viewportWidth !== 'number' || !Number.isFinite(viewportWidth) || viewportWidth <= 0) {
    return null;
  }
  if (viewportWidth >= 2000) return 6;
  if (viewportWidth >= 1650) return 5;
  if (viewportWidth >= 1300) return 4;
  if (viewportWidth >= 950) return 3;
  if (viewportWidth >= 600) return 2;
  return 1;
}

/**
 * Grid column count driven by a per-row setting; skips when unset/empty.
 * `videosPerRowAuto` validates the responsive column count against the
 * active viewport width instead of a fixed setting.
 */
function checkGridColumns(checks, id, {
  feed,
  videosPerRow,
  videosPerRowAuto = false,
  viewportWidth = null,
  actualCols,
  skipDetail,
}) {
  if (!feed || !(feed.richItemCount > 0)) {
    addCheck(checks, id, 'skip', skipDetail);
    return;
  }
  if (videosPerRowAuto) {
    const expectedCols = expectedAutoVideosPerRow(viewportWidth);
    if (expectedCols === null) {
      addCheck(
        checks,
        id,
        'skip',
        'Viewport width unavailable for videosPerRowAuto check'
      );
      return;
    }
    addCheck(
      checks,
      id,
      actualCols === String(expectedCols) ? 'pass' : 'fail',
      `--ytd-rich-grid-items-per-row (auto): expected ${expectedCols}, got ${actualCols}`
    );
    return;
  }
  if (videosPerRow) {
    const expectedCols = String(videosPerRow);
    addCheck(
      checks,
      id,
      actualCols === expectedCols ? 'pass' : 'fail',
      `--ytd-rich-grid-items-per-row: expected ${expectedCols}, got ${actualCols}`
    );
    return;
  }
  addCheck(checks, id, 'skip', skipDetail);
}

/**
 * Group of baseline-visible targets (already filtered) must all hide. Each
 * target is `{ label, activeValue }`. Failures either list `label=value`
 * pairs (`failWithValues`) or bare labels under `failPrefix`.
 */
function checkDisplayGroupHidden(checks, id, {
  targets,
  unitLabel,
  skipDetail,
  failPrefix = null,
  failWithValues = false,
}) {
  if (targets.length === 0) {
    addCheck(checks, id, 'skip', skipDetail);
    return;
  }
  const stillVisible = targets.filter((t) => isVisible(t.activeValue));
  if (stillVisible.length === 0) {
    addCheck(checks, id, 'pass', `All ${targets.length} visible ${unitLabel} hidden`);
    return;
  }
  const detail = failWithValues
    ? `Still visible: ${stillVisible.map((t) => `${t.label}=${t.activeValue}`).join(', ')}`
    : `${failPrefix}: ${stillVisible.map((t) => t.label).join(', ')}`;
  addCheck(checks, id, 'fail', detail);
}

function evaluateHomeZen({ checks, settings, baseDom, activeDom, domMetrics, baselineDomMetrics, viewportWidth = null }) {
  const baseHome = baseDom.home;
  const activeHome = activeDom.home;

  checkDisplayHidden(checks, 'home_tabs_hidden', {
    getBase: () => baseHome?.chipBarDisplay,
    getActive: () => activeHome?.chipBarDisplay,
    activePresent: () => Boolean(activeHome),
    label: 'chipBarDisplay',
    skipDetail: 'Chip bar not present in baseline',
  });

  const isShortsSection = (s) =>
    (s.isShortsAttr || s.hasShortsLink) && isVisible(s.display);
  checkCollectionHidden(checks, 'home_shorts_hidden', {
    baseItems: (baseHome?.sections || []).filter(isShortsSection),
    activeItems: (activeHome?.sections || []).filter(isShortsSection),
    label: 'Visible Shorts sections',
    skipDetail: 'No Shorts section in baseline',
  });

  const isAdSection = (s) => s.hasAdSlot && isVisible(s.display);
  checkCollectionHidden(checks, 'home_ads_hidden', {
    baseItems: (baseHome?.sections || []).filter(isAdSection),
    activeItems: (activeHome?.sections || []).filter(isAdSection),
    label: 'Visible Ad sections',
    skipDetail: 'No Ad section in baseline',
  });

  checkGridColumns(checks, 'home_grid_columns', {
    feed: baseHome,
    videosPerRow: settings.yt_home_videosPerRow,
    videosPerRowAuto: Boolean(settings.yt_home_videosPerRowAuto),
    viewportWidth,
    actualCols: activeHome?.gridItemsPerRowVar,
    skipDetail: 'No rich items in baseline home feed',
  });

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

  checkWatchedProgressHidden(checks, 'home_watched_progress_hidden', {
    baseSection: baseHome,
    activeSection: activeHome,
    enabled: Boolean(settings.yt_home_hideWatchedProgress),
    skipDetail: 'No watched progress indicator in baseline',
  });

  const isFeedShelf = (s) =>
    Boolean(s.hasRichShelf) && !s.isShortsAttr && !s.hasShortsLink && !s.hasAdSlot;
  checkCollectionHidden(checks, 'home_feed_shelves_hidden', {
    baseItems: (baseHome?.sections || []).filter(
      (s) => isFeedShelf(s) && isVisible(s.display)
    ),
    activeItems: (activeHome?.sections || []).filter(
      (s) => isFeedShelf(s) && isVisible(s.display)
    ),
    label: 'Visible feed shelf sections',
    skipDetail: 'No feed shelf sections in baseline',
  });
}

function evaluateHeaderZen({ checks, settings, baseDom, activeDom, domMetrics, baselineDomMetrics }) {
  const baseHeader = baseDom.header;
  const activeHeader = activeDom.header;

  // header_core_hidden: guide button, logo, voice button, and visible search boxes must hide.
  const coreTargets = [];
  const pushCoreTarget = (label, value, activeValue) => {
    if (isVisible(value)) coreTargets.push({ label, activeValue });
  };
  pushCoreTarget('guideBtn', baseHeader?.guideBtn, activeHeader?.guideBtn);
  pushCoreTarget('logo', baseHeader?.logo, activeHeader?.logo);
  pushCoreTarget('voiceBtn', baseHeader?.voiceBtn, activeHeader?.voiceBtn);

  const searchBoxKey = (b) => `${b.tag}|${b.id || ''}`;
  // The narrow search button only counts when it is actually visible.
  const consideredBoxes = (baseHeader?.searchBoxes || []).filter(
    (b) => !(b.id === 'search-button-narrow' && !isVisible(b.display))
  );
  const boxMatches = matchKeyedGroup(consideredBoxes, activeHeader?.searchBoxes, searchBoxKey);
  consideredBoxes.forEach((b, idx) => {
    coreTargets.push({
      label: `searchBox(${b.id || b.tag || 'unknown'})`,
      activeValue: boxMatches[idx] ? boxMatches[idx].display : null,
    });
  });

  checkDisplayGroupHidden(checks, 'header_core_hidden', {
    targets: coreTargets,
    unitLabel: 'header core element(s)',
    skipDetail: 'No visible header core elements in baseline',
    failWithValues: true,
  });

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
    const activeMatches = matchKeyedGroup(signedInPresent, activeHeader?.buttons, headerButtonKey);
    const stillVisible = [];
    signedInPresent.forEach((b, idx) => {
      const activeMatch = activeMatches[idx];
      if (activeMatch && isVisible(activeMatch.display)) stillVisible.push(b);
    });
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
    const activeMatches = matchKeyedGroup(guestPresent, activeHeader?.buttons, headerButtonKey);
    const missing = [];
    guestPresent.forEach((b, idx) => {
      const activeMatch = activeMatches[idx];
      if (!activeMatch || !isVisible(activeMatch.display)) missing.push(b);
    });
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

function evaluateSidebarHomePanel({ checks, settings, baseDom, activeDom, domMetrics, baselineDomMetrics }) {
  const baseEntries = collectEffectiveSidebarEntries(baseDom.sidebar);
  const activeEntries = collectEffectiveSidebarEntries(activeDom.sidebar);

  const isHomeEntry = (e) => e.href === '/' && e.visible;
  checkCollectionHidden(checks, 'sidebar_home_hidden', {
    baseItems: baseEntries.filter(isHomeEntry),
    activeItems: activeEntries.filter(isHomeEntry),
    label: 'Visible Home entries',
    skipDetail: 'Sidebar Home entry not visible in baseline',
  });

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
  checkCollectionPreserved(checks, 'sidebar_miniguide_more_preserved', {
    baseItems: visibleMiniMoreEntries(baseDom.sidebar),
    activeItems: visibleMiniMoreEntries(activeDom.sidebar),
    label: 'Visible mini-guide More entries',
    skipDetail: 'Mini-guide More button not visible in baseline',
  });
}

function evaluateSidebarExploreFooter({ checks, settings, baseDom, activeDom, domMetrics, baselineDomMetrics }) {
  checkDisplayHidden(checks, 'sidebar_footer_hidden', {
    getBase: () => baseDom.sidebar?.footerDisplay,
    getActive: () => activeDom.sidebar?.footerDisplay,
    label: 'footerDisplay',
    skipDetail: 'Sidebar footer not visible in baseline',
  });

  const isExploreYoutubeEntry = (e) => isExploreOrYoutubeHref(e.href) && e.visible;
  checkCollectionHidden(checks, 'sidebar_explore_youtube_hidden', {
    baseItems: collectEffectiveSidebarEntries(baseDom.sidebar).filter(isExploreYoutubeEntry),
    activeItems: collectEffectiveSidebarEntries(activeDom.sidebar).filter(isExploreYoutubeEntry),
    label: 'Visible Explore/YouTube entries',
    listFailPrefix: 'Still visible Explore/YouTube entries',
    listItem: (e) => e.href,
    skipDetail: 'No Explore/YouTube sidebar entries visible in baseline',
  });

  const isHomeEntry = (e) => e.href === '/' && e.visible;
  checkCollectionPreserved(checks, 'sidebar_home_preserved', {
    baseItems: collectEffectiveSidebarEntries(baseDom.sidebar).filter(isHomeEntry),
    activeItems: collectEffectiveSidebarEntries(activeDom.sidebar).filter(isHomeEntry),
    label: 'Visible Home entries',
    skipDetail: 'Sidebar Home entry not visible in baseline',
  });

  // sidebar_miniguide_more_hidden: hideExplorePanel + hideYoutubePanel hide the mini-guide More button.
  checkCollectionHidden(checks, 'sidebar_miniguide_more_hidden', {
    baseItems: visibleMiniMoreEntries(baseDom.sidebar),
    activeItems: visibleMiniMoreEntries(activeDom.sidebar),
    label: 'Visible mini-guide More entries',
    skipDetail: 'Mini-guide More button not visible in baseline',
  });
}

function evaluateSidebarYouSubs({ checks, settings, baseDom, activeDom, domMetrics, baselineDomMetrics }) {
  // sidebar_your_videos_hidden: studio / Your-videos entries must disappear.
  const isYourVideosEntry = (e) => isYourVideosHref(e.href) && e.visible;
  checkCollectionHidden(checks, 'sidebar_your_videos_hidden', {
    baseItems: collectEffectiveSidebarEntries(baseDom.sidebar).filter(isYourVideosEntry),
    activeItems: collectEffectiveSidebarEntries(activeDom.sidebar).filter(isYourVideosEntry),
    label: 'Visible Your-videos entries',
    listFailPrefix: 'Still visible Your-videos entries',
    listItem: (e) => e.href,
    skipDetail: 'No Your-videos sidebar entry visible in baseline',
  });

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

function evaluateSearchZen({ checks, settings, baseDom, activeDom, domMetrics, baselineDomMetrics }) {
  const isShortsShelf = (s) => s.hasShortsLink && isVisible(s.display);
  checkCollectionHidden(checks, 'search_shorts_hidden', {
    baseItems: (baseDom.search?.gridShelves || []).filter(isShortsShelf),
    activeItems: (activeDom.search?.gridShelves || []).filter(isShortsShelf),
    label: 'Visible Shorts grid shelves',
    skipDetail: 'No Shorts grid shelf in baseline',
  });

  const isRefinementCard = (c) => isVisible(c.display);
  checkCollectionHidden(checks, 'search_refinement_hidden', {
    baseItems: (baseDom.search?.refinementCards || []).filter(isRefinementCard),
    activeItems: (activeDom.search?.refinementCards || []).filter(isRefinementCard),
    label: 'Visible refinement cards',
    skipDetail: 'No refinement cards in baseline',
  });

  checkBooleanHidden(checks, 'search_ai_summaries_hidden', {
    getBase: () => baseDom.search?.aiSummaryVisible,
    getActive: () => activeDom.search?.aiSummaryVisible,
    label: 'aiSummaryVisible',
    skipDetail: 'No AI summary visible in baseline',
  });

  checkBooleanPreserved(checks, 'search_chapters_preserved', {
    getBase: () => baseDom.search?.chaptersVisible,
    getActive: () => activeDom.search?.chaptersVisible,
    label: 'chaptersVisible',
    enabled: !settings.yt_search_hideChapters,
    skipDetail: 'No chapter expanders visible in baseline (or hideChapters enabled)',
  });

  checkWatchedProgressHidden(checks, 'search_watched_progress_hidden', {
    baseSection: baseDom.search,
    activeSection: activeDom.search,
    enabled: Boolean(settings.yt_search_hideWatchedProgress),
    skipDetail: 'No watched progress indicator in baseline search results',
  });

  checkSearchResultsPreserved(checks, domMetrics);
}

function evaluateSearchChapters({ checks, settings, baseDom, activeDom, domMetrics, baselineDomMetrics }) {
  checkBooleanHidden(checks, 'search_chapters_hidden', {
    getBase: () => baseDom.search?.chaptersVisible,
    getActive: () => activeDom.search?.chaptersVisible,
    label: 'chaptersVisible',
    skipDetail: 'No chapter expanders visible in baseline',
  });

  checkBooleanPreserved(checks, 'search_ai_summaries_preserved', {
    getBase: () => baseDom.search?.aiSummaryVisible,
    getActive: () => activeDom.search?.aiSummaryVisible,
    label: 'aiSummaryVisible',
    enabled: !settings.yt_search_hideAiSummaries,
    skipDetail: 'No AI summary visible in baseline (or hideAiSummaries enabled)',
  });

  checkSearchResultsPreserved(checks, domMetrics);
}

function evaluateWatchZen({ checks, settings, baseDom, activeDom, domMetrics, baselineDomMetrics }) {
  const baseWatch = baseDom.watch;
  const activeWatch = activeDom.watch;

  checkDisplayHidden(checks, 'watch_comments_hidden', {
    getBase: () => baseWatch?.commentsDisplay,
    getActive: () => activeWatch?.commentsDisplay,
    activePresent: () => Boolean(activeWatch),
    label: 'commentsDisplay',
    skipDetail: 'Comments not visible in baseline',
  });

  checkDisplayHidden(checks, 'watch_suggested_hidden', {
    getBase: () => baseWatch?.secondaryResultsDisplay,
    getActive: () => activeWatch?.secondaryResultsDisplay,
    activePresent: () => Boolean(activeWatch),
    label: 'secondaryResultsDisplay',
    skipDetail: 'Secondary results not visible in baseline',
  });

  checkDisplayHidden(checks, 'watch_join_hidden', {
    getBase: () => baseWatch?.sponsorDisplay,
    getActive: () => activeWatch?.sponsorDisplay,
    activePresent: () => Boolean(activeWatch),
    label: 'sponsorDisplay',
    skipDetail: 'Join button not visible in baseline',
  });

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
  checkDisplayGroupHidden(checks, 'watch_metadata_hidden', {
    targets: META_KEYS.filter((m) => baseWatch && isVisible(baseWatch[m.key])).map((m) => ({
      label: m.label,
      activeValue: activeWatch?.[m.key],
    })),
    unitLabel: 'metadata element(s)',
    skipDetail: 'No watch metadata visible in baseline',
    failPrefix: 'Still visible metadata',
  });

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
    const activeMatches = matchKeyedGroup(baseActionButtons, activeWatch?.actionButtons, actionKey);
    const stillVisible = [];
    baseActionButtons.forEach((b, idx) => {
      const activeMatch = activeMatches[idx];
      if (activeMatch && isVisible(activeMatch.display)) stillVisible.push(b);
    });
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
  const isChipVisible = (c) => isVisible(c.display);
  checkCollectionHidden(checks, 'watch_suggested_tabs_hidden', {
    baseItems: (baseWatch?.secondaryChips || []).filter(isChipVisible),
    activeItems: (activeWatch?.secondaryChips || []).filter(isChipVisible),
    label: 'Visible suggested tabs/chips',
    skipDetail: 'No suggested-video tabs/chips visible in baseline',
  });

  // watch_player_ui_hidden: player overlays and the comment input must hide.
  const PLAYER_UI_KEYS = [
    'cinematicsDisplay',
    'autoplayDisplay',
    'chaptersDisplay',
    'heatMapDisplay',
    'paidPromoDisplay',
    'commentInputDisplay',
  ];
  checkDisplayGroupHidden(checks, 'watch_player_ui_hidden', {
    targets: PLAYER_UI_KEYS.filter((k) =>
      isVisible(baseWatch?.playerUi?.[k])
    ).map((k) => ({ label: k, activeValue: activeWatch?.playerUi?.[k] })),
    unitLabel: 'player UI element(s)',
    skipDetail: 'No player UI elements visible in baseline',
    failPrefix: 'Still visible player UI',
  });

  // watch_shop_button_hidden: action-bar Shop button must hide when hideStore is enabled.
  checkDisplayHidden(checks, 'watch_shop_button_hidden', {
    getBase: () => baseWatch?.shopButtonDisplay,
    getActive: () => activeWatch?.shopButtonDisplay,
    label: 'shopButtonDisplay',
    enabled: Boolean(settings.yt_video_hideStore),
    skipDetail: 'No visible Shop action button in baseline',
  });

  // watch_watched_progress_hidden: suggested/watch thumbnail progress bars must hide.
  checkWatchedProgressHidden(checks, 'watch_watched_progress_hidden', {
    baseSection: baseWatch,
    activeSection: activeWatch,
    enabled: Boolean(settings.yt_video_hideWatchedProgress),
    skipDetail: 'No watched progress indicator in baseline watch page',
  });
}

function evaluateChannelHomeZen({ checks, settings, baseDom, activeDom, domMetrics, baselineDomMetrics }) {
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

  // Home-only toggles must not bleed into the channel page.
  checkBooleanPreserved(checks, 'channel_watched_progress_not_affected_by_home_rules', {
    getBase: () => baseDom.channel?.watchedProgressVisible === true,
    getActive: () => activeDom.channel?.watchedProgressVisible,
    label: 'channel.watchedProgressVisible',
    enabled: Boolean(settings.yt_home_hideWatchedProgress),
    skipDetail:
      'No watched progress indicator in baseline channel grid (or home hideWatchedProgress disabled)',
  });

  const baseChanGrid = baseDom.channel;
  const activeChanGrid = activeDom.channel;
  if (
    (settings.yt_home_videosPerRow || settings.yt_home_videosPerRowAuto) &&
    baseChanGrid?.richItemCount > 0 &&
    baseChanGrid?.gridItemsPerRowVar
  ) {
    addCheck(
      checks,
      'channel_grid_columns_not_affected_by_home_rules',
      activeChanGrid?.gridItemsPerRowVar === baseChanGrid.gridItemsPerRowVar ? 'pass' : 'fail',
      `channel gridItemsPerRowVar: ${baseChanGrid.gridItemsPerRowVar} -> ${activeChanGrid?.gridItemsPerRowVar}`
    );
  } else {
    addCheck(
      checks,
      'channel_grid_columns_not_affected_by_home_rules',
      'skip',
      'No baseline channel grid columns to compare (or home videosPerRow disabled)'
    );
  }
}

function evaluateChannelZen({ checks, settings, baseDom, activeDom, domMetrics, baselineDomMetrics, viewportWidth = null }) {
  const baseChan = baseDom.channel;
  const activeChan = activeDom.channel;

  checkWatchedProgressHidden(checks, 'channel_watched_progress_hidden', {
    baseSection: baseChan,
    activeSection: activeChan,
    enabled: Boolean(settings.yt_channel_hideWatchedProgress),
    skipDetail: 'No watched progress indicator in baseline channel grid',
  });

  checkGridColumns(checks, 'channel_grid_columns', {
    feed: baseChan,
    videosPerRow: settings.yt_channel_videosPerRow,
    videosPerRowAuto: Boolean(settings.yt_channel_videosPerRowAuto),
    viewportWidth,
    actualCols: activeChan?.gridItemsPerRowVar,
    skipDetail: 'No rich items in baseline channel grid',
  });
}

function evaluateSubscriptionsZen({ checks, settings, baseDom, activeDom, domMetrics, baselineDomMetrics, viewportWidth = null }) {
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
  checkWatchedProgressHidden(checks, 'subscriptions_watched_progress_hidden', {
    baseSection: baseSubs,
    activeSection: activeSubs,
    enabled: Boolean(settings.yt_subscriptions_hideWatchedProgress),
    skipDetail: 'No watched progress indicator in baseline subscriptions feed',
  });

  checkGridColumns(checks, 'subscriptions_grid_columns', {
    feed: baseSubs,
    videosPerRow: settings.yt_subscriptions_videosPerRow,
    videosPerRowAuto: Boolean(settings.yt_subscriptions_videosPerRowAuto),
    viewportWidth,
    actualCols: activeSubs?.gridItemsPerRowVar,
    skipDetail: 'No rich items in baseline subscriptions grid',
  });
}

const PRESET_EVALUATORS = new Map([
  ['home/home-zen', evaluateHomeZen],
  ['home/header-zen', evaluateHeaderZen],
  ['home/sidebar-home-panel', evaluateSidebarHomePanel],
  ['home/sidebar-explore-footer', evaluateSidebarExploreFooter],
  ['home/sidebar-you-subs', evaluateSidebarYouSubs],
  ['search/search-zen', evaluateSearchZen],
  ['search/search-chapters', evaluateSearchChapters],
  ['watch/watch-zen', evaluateWatchZen],
  ['channel/home-zen', evaluateChannelHomeZen],
  ['channel/channel-zen', evaluateChannelZen],
  ['subscriptions/subscriptions-zen', evaluateSubscriptionsZen],
]);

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

  const evaluate = PRESET_EVALUATORS.get(`${routeId}/${presetId}`);
  if (evaluate) {
    evaluate({
      checks,
      settings,
      baseDom,
      activeDom,
      domMetrics,
      baselineDomMetrics,
      viewportWidth: activeSnapshot?.viewport?.w ?? null,
    });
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
    const site = rec.site || rec.snapshot?.site || 'youtube';
    const key = `${site}::${rec.routeId}::${rec.presetId}`;
    if (!grouped.has(key)) {
      grouped.set(key, {
        site,
        routeId: rec.routeId,
        presetId: rec.presetId,
        entries: [],
      });
    }
    const fingerprint =
      site === 'twitch'
        ? summarizeTwitchLayoutFingerprint(rec.snapshot)
        : site === 'bilibili'
          ? summarizeBilibiliLayoutFingerprint(rec.snapshot)
          : summarizeLayoutFingerprint(rec.snapshot);
    grouped.get(key).entries.push({
      sessionKey: rec.sessionKey,
      fingerprint,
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
        ...(group.site !== 'youtube' ? { site: group.site } : {}),
        routeId: group.routeId,
        presetId: group.presetId,
        differences,
      });
    }
  }

  return diffs;
}
