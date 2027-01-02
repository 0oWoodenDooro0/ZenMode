# ZenMode

Manifest V3 browser extension providing customizable UI toggles for YouTube, Twitch, and Bilibili.

## Architecture

- `manifest.json` — MV3 manifest injecting `core/content.js`, `sites/<site>/main.js`, and `sites/<site>/styles.css` at `document_start`.
- `core/content.js` — `window.ZenEngine`: reads `zm_settings_<site>` from `chrome.storage.local`, syncs `data-zm-<key>` attributes and `--zm-<key>` CSS variables on `document.documentElement`, handles `UPDATE_SETTINGS` / `GET_DEBUG_SNAPSHOT` messages and `chrome.storage.onChanged`.
- `core/inspector.js` — `window.ZenInspector`: lazily-mounted Shadow DOM highlight overlay & pick-on-page element inspector.
- `core/selector-parser.js` — `window.ZenSelectorParser`: shared site `styles.css` selector parser (`parseSelectorsByOption`, `loadSiteSelectors`) reusable across popup/sites.
- `popup/{popup.html,popup.css,popup.js,inspector-client.js}` — Extension popup UI (`siteConfig` option IDs must match `sites/<site>/styles.css` 1-to-1), `Copy Debug` exporter (`zenmode-debug/v1`), and popup-side inspector RPC client (`window.ZenPopupInspector`).
- `sites/youtube/{main.js,styles.css}` — YouTube CSS rules, `GridFixer` (`is-in-first-column` alignment for rich grids), and `DebugSnapshot` collector.
- `tests/youtube-zen.test.mjs` — Zero-dependency Chromium CDP regression suite (`node:test`).
- `scripts/live-matrix.mjs` + `scripts/lib/*` — Multi-session Chromium (`/usr/bin/chromium` preferred, Chrome for Testing fallback) + Firefox (WebDriver BiDi) live YouTube test matrix with Copy-on-Run profiles, deterministic assertions, cross-session A/B snapshot diff, and HTML report generator.
- `tests/live-matrix.test.mjs` — Unit tests for profile management, matrix planning, assertions/diffing, driver helpers, and HTML report generation.

## Commands

- Run YouTube browser regression tests (uses local Chrome/Chromium via CDP):
  ```bash
  node --test tests/youtube-zen.test.mjs
  ```
- Run live-matrix unit tests:
  ```bash
  node --test tests/live-matrix.test.mjs
  ```
- Create/sign in a persistent test profile (clean non-automated browser window; `--site` supports `youtube`, `twitch`, `bilibili`, `all`):
  ```bash
  node scripts/live-matrix.mjs login --browser chromium --profile free-user
  node scripts/live-matrix.mjs login --browser firefox --profile free-user
  node scripts/live-matrix.mjs login --browser chromium --profile acc1 --site twitch
  node scripts/live-matrix.mjs login --browser chromium --profile acc1 --site bilibili
  ```
- Run the parallel multi-session Chromium + Firefox matrix (`--site` defaults to `youtube`; supports `youtube`, `twitch`, `bilibili`, `all`):
  ```bash
  node scripts/live-matrix.mjs run --browser chromium,firefox --concurrency 4
  node scripts/live-matrix.mjs run --site twitch --browser chromium --concurrency 2
  node scripts/live-matrix.mjs run --site bilibili --browser chromium --concurrency 2
  node scripts/live-matrix.mjs run --site all --browser chromium,firefox --concurrency 4
  ```

## Guardrails

- **No nested `:has()`**: CSS Selectors Level 4 forbids `:has(...:has(...))` (Chromium drops the entire rule block). Use descendant combinators inside a single `:has()` instead (verified by `tests/youtube-zen.test.mjs`).
- **Lowercase HTML attributes in `MutationObserver`**: `document.documentElement.setAttribute('data-zm-fooBar', ...)` reports `mutation.attributeName === 'data-zm-foobar'`. Always compare `attributeName.toLowerCase()`.
- **Null-guard SPA elements & prefer visible `ytd-browse`**: Content scripts persist across YouTube SPA navigations (`/`, `/results`, `/watch`). Always guard `querySelector('ytd-rich-grid-renderer')` and prefer `ytd-browse:not([hidden])` over stale hidden browse containers.
- **Scope page-specific rules**: Home rules must scope to `ytd-browse[page-subtype="home"]`, Subscriptions rules to `ytd-browse[page-subtype="subscriptions"]`, and Search rules to `ytd-search`, so toggles never bleed into Channel or other pages.
- **Guard sidebar section rules against YouTube A/B unified layouts**: Never match `ytd-guide-section-renderer:has(a[href="/"])` unconditionally for `hideHomePanel` (YouTube A/B folds the entire sidebar into Section 0 via `ytd-guide-collapsible-section-entry-renderer`), and never match `ytd-guide-section-renderer:has(...)` for Explore/YouTube/Subscriptions/Settings without excluding `:not(:has(a[href="/"]))`.
- **Privacy in debug snapshots**: `DebugSnapshot` must never include video titles, comments, account names/emails, private `/@` handles, private `/channel/` IDs, or query strings/tokens.
- **Before/After report for extension changes**: Whenever extension files (`manifest.json`, `core/`, `popup/`, `sites/`) change, always deliver a Before vs After comparison report (rendered inline via `html_preview` + `html_render` in T3 Code) with **real screenshots**: actual rendered popup UI before vs after, and real target-site screenshots captured in Chromium with the extension loaded against the live site (e.g., `https://www.youtube.com/` using Copy-on-Run `guest` and available persistent profiles via `scripts/lib/profiles.mjs` + `scripts/lib/browser-driver.mjs`), plus an option/selector/test delta table. Never substitute synthetic DOM mockups for live-site screenshots unless live capture is blocked/offline (in which case explicitly label them as fixtures).
