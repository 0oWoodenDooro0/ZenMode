// Standalone unit tests for core/selector-parser.js (no browser needed).
// The parser ships as a classic IIFE script for the popup, but also exports
// via CommonJS so it can be exercised directly with node:test.
import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const require = createRequire(import.meta.url);

const YT_CSS = fs.readFileSync(path.join(REPO_ROOT, 'sites/youtube/styles.css'), 'utf8');
const TW_CSS = fs.readFileSync(path.join(REPO_ROOT, 'sites/twitch/styles.css'), 'utf8');
const BI_CSS = fs.readFileSync(path.join(REPO_ROOT, 'sites/bilibili/styles.css'), 'utf8');

const { parseSelectorsByOption, loadSiteSelectors, clearCache } =
  require(path.join(REPO_ROOT, 'core/selector-parser.js'));

describe('selector-parser module surface', () => {
  it('exports parseSelectorsByOption, loadSiteSelectors and clearCache', () => {
    assert.equal(typeof parseSelectorsByOption, 'function');
    assert.equal(typeof loadSiteSelectors, 'function');
    assert.equal(typeof clearCache, 'function');
    assert.ok(globalThis.ZenSelectorParser, 'must also attach to globalThis for the popup');
    assert.equal(globalThis.ZenSelectorParser.parseSelectorsByOption, parseSelectorsByOption);
  });
});

describe('parseSelectorsByOption against real site stylesheets', () => {
  it('youtube: maps the visual options, excludes redirect + helpers, keeps grid rules', () => {
    const map = parseSelectorsByOption(YT_CSS);
    const keys = Object.keys(map);

    // 142 popup options minus the pure-JS redirect option => 141 visual keys.
    assert.equal(keys.length, 141, `expected 141 visual keys, got ${keys.length}`);
    assert.equal(map['yt_shorts_redirectToWatch'], undefined,
      'redirect option (visibility-based, not display:none) must not appear');

    for (const key of keys) {
      const sels = map[key];
      assert.ok(Array.isArray(sels) && sels.length >= 1, `${key} must map to >=1 selector`);
      assert.ok(sels.every((s) => typeof s === 'string' && s.trim().length > 0), `${key} has empty selector`);
    }

    // Helper rules must not leak in as targets.
    const allSelectors = Object.values(map).flat();
    assert.ok(!allSelectors.some((s) => s.includes('#frosted-glass')),
      'frosted-glass helper rule must be excluded');
    assert.ok(!map['yt_header_hideSidebar'].includes('ytd-app'),
      'ytd-app persistent-guide-width helper must be excluded');

    // Grid rules per page subtype survive.
    assert.ok(map['yt_home_videosPerRowAuto'].some((s) =>
      s === 'ytd-browse[page-subtype="home"] ytd-rich-grid-renderer'), 'home auto grid target');
    assert.ok(map['yt_subscriptions_videosPerRowAuto'].some((s) =>
      s.includes('ytd-browse[page-subtype="subscriptions"] ytd-rich-grid-renderer')), 'subscriptions auto grid target');
    assert.ok(map['yt_channel_videosPerRowAuto'].some((s) =>
      s.includes('ytd-browse[page-subtype="channels"] ytd-rich-grid-renderer')), 'channel auto grid target');
    assert.ok(map['yt_home_hideShorts'].some((s) =>
      s.includes('ytd-rich-item-renderer:has(a[href*="/shorts/"])')), 'hideShorts target chain intact');
  });

  it('twitch: maps all 69 camelCase options', () => {
    const map = parseSelectorsByOption(TW_CSS);
    const keys = Object.keys(map);
    assert.equal(keys.length, 69, `expected 69 twitch option keys, got ${keys.length}`);
    assert.ok(keys.includes('tw_home_hideAllStream'), 'tw_home_hideAllStream mapped with exact camelCase');
    assert.ok(keys.includes('tw_header_hideTwitchLogo'), 'tw_header_hideTwitchLogo mapped with exact camelCase');
    assert.ok(keys.includes('tw_header_hideSearchSuggestions'), 'tw_header_hideSearchSuggestions mapped with exact camelCase');
    assert.ok(keys.includes('tw_header_hideLoginButtons'), 'tw_header_hideLoginButtons mapped with exact camelCase');
    assert.ok(keys.includes('tw_sidebar_hideSidebar'), 'tw_sidebar_hideSidebar mapped with exact camelCase');
    assert.ok(keys.includes('tw_sidebar_hideOfflineChannels'), 'tw_sidebar_hideOfflineChannels mapped with exact camelCase');
    assert.ok(!keys.includes('tw_home_hideallstream'), 'lowercase key must not appear');
    assert.ok(!keys.includes('tw_header_hidetwitchlogo'), 'lowercase key must not appear');
    assert.equal(map['tw_chat_hideChat'], undefined, 'removed tw_chat_hideChat must not appear');

    for (const key of keys) {
      const sels = map[key];
      assert.ok(Array.isArray(sels) && sels.length >= 1, `${key} must map to >=1 selector`);
      assert.ok(sels.every((s) => typeof s === 'string' && s.trim().length > 0), `${key} has empty selector`);
    }

    const allSelectors = Object.values(map).flat();
    assert.ok(allSelectors.some((s) => s.includes('[data-a-target="front-page-main-content"]')),
      'hideAllStream front-page target rule present');
    assert.ok(!allSelectors.some((s) => /^main\.twilight-main$/i.test(s.trim())),
      'hideAllStream must not target unscoped main.twilight-main');
    assert.ok(allSelectors.some((s) => s.includes('a[data-a-target="home-link"]')),
      'hideTwitchLogo target rule present');
  });

  it('bilibili: produces an exact-case map covering all 96 options', () => {
    const map = parseSelectorsByOption(BI_CSS);
    const keys = Object.keys(map);
    assert.equal(keys.length, 96, `expected 96 bilibili option keys, got ${keys.length}`);
    // Every parsed key must carry at least one non-empty target selector.
    for (const key of keys) {
      const sels = map[key];
      assert.ok(Array.isArray(sels) && sels.length >= 1, `${key} must map to >=1 selector`);
      assert.ok(sels.every((s) => typeof s === 'string' && s.trim().length > 0), `${key} has empty selector`);
    }
    assert.ok(map['bi_header_hideBiliBiliHome']?.some((s) => s.includes('.home-page-entry')),
      'overseas Home entry selector present with exact case');
    assert.deepEqual(map['bi_header_hideSearchPlaceholder'], ['.nav-search-input'],
      'placeholder-hiding rule must map to .nav-search-input');
    assert.ok(map['bi_header_hideAccountAvatar']?.some((s) => s.includes('.header-avatar-unlogin-wrap')),
      'overseas unlogin avatar selector present with exact case');
    assert.ok(map['bi_home_hideCarousel']?.some((s) => s.includes('.recommended-swipe')),
      'home carousel selector present with exact case');
    assert.ok(map['bi_home_hideCustomerService']?.some((s) => s.includes('.fixed-sidenav-storage')),
      'fixed-sidenav-storage customer service selector present with exact case');
    assert.ok(map['bi_home_videosPerRow']?.includes('.feed2 .container'),
      'home videosPerRow grid selector present with exact case');
    assert.ok(map['bi_home_videosPerRow']?.includes('.recommended-container_overseas'),
      'home overseas videosPerRow grid selector present with exact case');
    assert.ok(map['bi_video_hidechargebutton']?.some((s) => s.includes('.charge-btn')),
      'modern charge-btn selector present');
    assert.ok(map['bi_search_hideTabs']?.includes('.search-page-wrapper .search-tabs'),
      'search tabs selector present with exact case');
    assert.ok(map['bi_live_hideGiftBar']?.some((s) => s.includes('#gift-control-vm')),
      'live gift bar selector present with exact case');
    assert.ok(map['bi_space_hideBanner']?.some((s) => s.includes('.header-toutu')),
      'space banner selector present with exact case');
    assert.ok(map['bi_dynamic_hideComposer']?.some((s) => s.includes('.bili-dyn-publishing')),
      'dynamic composer selector present with exact case');
    assert.ok(map['bi_global_hideAllAds']?.some((s) => s.includes('#slide_ad')),
      'global hideAllAds selector present with exact case');
  });
});

describe('parseSelectorsByOption synthetic edge cases', () => {
  const syntheticCss = [
    '/* comment with { braces } and html[data-zm-fake] inside */',
    'html[data-zm-test_a] foo::before { display: none !important; }',
    '@media (min-width: 100px) {',
    '  html:not([data-zm-paused]):not([data-zm-test_b]) bar { --ytd-rich-grid-items-per-row: var(--zm-test_b, 3) !important; }',
    '}',
    'html[data-zm-test_c][data-zm-test_d] a:has([title="x,y"], b[k="z,w"]), sibling { display: none; }',
    'html[data-zm-helper] ytd-app { height: 56px !important; }',
    'html[data-zm-visrule] player { visibility: hidden !important; }',
    'html[data-zm-plain] div { display: block; }',
    'no-html-prefix rule { display: none; }',
    '@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }',
    '@supports (display: grid) { html[data-zm-sup_a] x { display: none; } }',
  ].join('\n');

  it('handles @media/@supports, keyframes skip, comments, quoted commas, :not prefixes, pseudo-elements, dual attrs', () => {
    const map = parseSelectorsByOption(syntheticCss);
    assert.deepEqual(Object.keys(map).sort(), ['sup_a', 'test_a', 'test_b', 'test_c', 'test_d']);
    // pseudo-element stripped from target
    assert.deepEqual(map.test_a, ['foo']);
    // :not(...) attrs are NOT positive; body var(--zm-...) maps the key; target intact
    assert.deepEqual(map.test_b, ['bar']);
    // dual positive attrs each map the target; comma split respects quotes/brackets;
    // un-gated parts (no html[...] prefix) are dropped
    assert.deepEqual(map.test_c, ['a:has([title="x,y"], b[k="z,w"])']);
    assert.deepEqual(map.test_d, ['a:has([title="x,y"], b[k="z,w"])']);
    // @supports recursed into
    assert.deepEqual(map.sup_a, ['x']);
    // deduplication: same target listed once even if repeated
    const dupMap = parseSelectorsByOption(
      'html[data-zm-dup] a { display: none; } html[data-zm-dup] a { display: none; }'
    );
    assert.deepEqual(dupMap.dup, ['a']);
  });

  it('dedupes repeated targets across comma groups', () => {
    const map = parseSelectorsByOption(
      'html[data-zm-g] a, a { display: none; }'
    );
    assert.deepEqual(map.g, ['a']);
  });

  it('includes placeholder-hiding rules (color: transparent / opacity: 0) and ignores non-hide placeholder rules', () => {
    const css = [
      'html[data-zm-ph_transparent] .nav-search-input::placeholder { color: transparent !important; }',
      'html[data-zm-ph_opacity] .search-box::placeholder { opacity: 0 !important; }',
      'html[data-zm-ph_webkit] .old-input::-webkit-input-placeholder { color: transparent; opacity: 0; }',
      'html[data-zm-ph_opacity_plain] .plain-input::placeholder { opacity: 0; }',
      'html[data-zm-ph_italic] .styled-input::placeholder { font-style: italic; color: #999; }',
      'html[data-zm-ph_partial_opacity] .dim-input::placeholder { opacity: 0.5; }',
      'html[data-zm-ph_bg_transparent] .bg-input::placeholder { background-color: transparent; }',
      'html[data-zm-ph_fill_opacity] .svg-input::placeholder { fill-opacity: 0; }',
      'html[data-zm-ph_not_placeholder] .other-el { opacity: 0 !important; color: transparent !important; }',
    ].join('\n');

    const map = parseSelectorsByOption(css);
    assert.deepEqual(map.ph_transparent, ['.nav-search-input']);
    assert.deepEqual(map.ph_opacity, ['.search-box']);
    assert.deepEqual(map.ph_webkit, ['.old-input']);
    assert.deepEqual(map.ph_opacity_plain, ['.plain-input']);
    assert.equal(map.ph_italic, undefined, 'non-hide placeholder styling must be ignored');
    assert.equal(map.ph_partial_opacity, undefined, 'opacity: 0.5 must not be treated as hidden');
    assert.equal(map.ph_bg_transparent, undefined, 'background-color: transparent must not match color: transparent');
    assert.equal(map.ph_fill_opacity, undefined, 'fill-opacity: 0 must not match opacity: 0');
    assert.equal(map.ph_not_placeholder, undefined, 'opacity: 0 on non-placeholder rules must remain excluded');
  });

  it('includes CSS grid-template-columns override rules and ignores unrelated grid/custom properties', () => {
    const css = [
      'html[data-zm-grid_direct] .feed2 .container { grid-template-columns: repeat(var(--zm-grid_direct, 5), minmax(0, 1fr)) !important; }',
      'html[data-zm-grid_multiline] .overseas {\n  gap: 16px;\n  grid-template-columns: repeat(4, 1fr);\n}',
      'html[data-zm-grid_auto_cols] .other { grid-auto-columns: minmax(0, 1fr); }',
      'html[data-zm-grid_custom_prop] .other { --my-grid-template-columns: repeat(3, 1fr); }',
    ].join('\n');

    const map = parseSelectorsByOption(css);
    assert.deepEqual(map.grid_direct, ['.feed2 .container']);
    assert.deepEqual(map.grid_multiline, ['.overseas']);
    assert.equal(map.grid_auto_cols, undefined, 'grid-auto-columns must not be treated as a grid-template-columns override');
    assert.equal(map.grid_custom_prop, undefined, 'custom property ending with grid-template-columns must not match');
  });

  it('returns an empty map for empty, nullish or invalid input', () => {
    assert.deepEqual(Object.keys(parseSelectorsByOption('')), []);
    assert.deepEqual(Object.keys(parseSelectorsByOption('   \n ')), []);
    assert.deepEqual(Object.keys(parseSelectorsByOption(null)), []);
    assert.deepEqual(Object.keys(parseSelectorsByOption(undefined)), []);
    assert.deepEqual(Object.keys(parseSelectorsByOption(42)), []);
    assert.deepEqual(Object.keys(parseSelectorsByOption('no rules here')), []);
  });
});

describe('loadSiteSelectors', () => {
  const savedFetch = globalThis.fetch;
  const savedChrome = globalThis.chrome;
  const savedWindow = globalThis.window;

  function stubChrome(getURLImpl) {
    globalThis.chrome = { runtime: { getURL: getURLImpl || ((p) => `chrome-extension://abc/${p}`) } };
  }

  after(() => {
    globalThis.fetch = savedFetch;
    if (savedChrome === undefined) delete globalThis.chrome; else globalThis.chrome = savedChrome;
    if (savedWindow === undefined) delete globalThis.window; else globalThis.window = savedWindow;
    clearCache();
  });

  it('fetches once per siteKey and dedupes concurrent calls', async () => {
    clearCache();
    stubChrome();
    let calls = 0;
    globalThis.fetch = async (url) => {
      calls += 1;
      assert.equal(url, 'chrome-extension://abc/sites/cachetest/styles.css');
      return { ok: true, text: async () => 'html[data-zm-cachetest_a] x { display: none; }' };
    };

    const [a, b] = await Promise.all([loadSiteSelectors('cachetest'), loadSiteSelectors('cachetest')]);
    assert.equal(calls, 1, 'fetch must happen exactly once per siteKey');
    assert.deepEqual(a, b);
    assert.deepEqual(Object.keys(a), ['cachetest_a']);

    const c = await loadSiteSelectors('cachetest');
    assert.equal(calls, 1, 'subsequent calls reuse the cached promise');
    assert.equal(c, a, 'cached value identity preserved');
  });

  it('clearCache() forces a refetch', async () => {
    clearCache();
    stubChrome();
    let calls = 0;
    globalThis.fetch = async () => {
      calls += 1;
      return { ok: true, text: async () => 'html[data-zm-reset_a] x { display: none; }' };
    };
    await loadSiteSelectors('resettest');
    assert.equal(calls, 1);
    clearCache();
    await loadSiteSelectors('resettest');
    assert.equal(calls, 2, 'clearCache must reset the cache');
  });

  it('prefers window.__zmStylesCss when present (no fetch)', async () => {
    clearCache();
    stubChrome();
    let calls = 0;
    globalThis.fetch = async () => { calls += 1; return { ok: true, text: async () => '' }; };
    globalThis.window = { __zmStylesCss: 'html[data-zm-inline] y { display: none; }' };
    try {
      const map = await loadSiteSelectors('inlinetest');
      assert.equal(calls, 0, 'inline CSS must bypass fetch entirely');
      assert.deepEqual(Object.keys(map), ['inline']);
    } finally {
      delete globalThis.window;
    }
  });

  it('resolves {} on fetch failure, non-ok response, or missing chrome runtime', async () => {
    clearCache();
    stubChrome();
    globalThis.fetch = async () => { throw new Error('boom'); };
    assert.deepEqual(await loadSiteSelectors('failthrow'), {});

    clearCache();
    globalThis.fetch = async () => ({ ok: false, status: 404 });
    assert.deepEqual(await loadSiteSelectors('failnotok'), {});

    clearCache();
    globalThis.fetch = async () => null;
    assert.deepEqual(await loadSiteSelectors('failnull'), {});

    clearCache();
    delete globalThis.chrome;
    globalThis.fetch = async () => { throw new Error('should not be called'); };
    assert.deepEqual(await loadSiteSelectors('nochrome'), {});

    clearCache();
    globalThis.chrome = {};
    assert.deepEqual(await loadSiteSelectors('noruntime'), {});
  });
});
