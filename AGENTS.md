# ZenMode

Manifest V3 browser extension providing customizable UI toggles for YouTube, Twitch, and Bilibili.

## Architecture

- `manifest.json` — MV3 manifest injecting `core/content.js`, `sites/<site>/main.js`, and `sites/<site>/styles.css` at `document_start`.
- `core/content.js` — `window.ZenEngine`: reads `zm_settings_<site>` from `chrome.storage.local`, syncs `data-zm-<key>` attributes and `--zm-<key>` CSS variables on `document.documentElement`, and listens for `UPDATE_SETTINGS` / `chrome.storage.onChanged`.
- `popup/{popup.html,popup.css,popup.js}` — Extension popup UI defining `siteConfig` (option IDs must match `sites/<site>/styles.css` 1-to-1).
- `sites/youtube/{main.js,styles.css}` — YouTube CSS rules and `GridFixer` (`is-in-first-column` alignment for rich grids).
- `tests/youtube-zen.test.mjs` — Zero-dependency Chromium CDP regression suite (`node:test`).

## Commands

- Run YouTube browser regression tests (uses local Chrome/Chromium via CDP):
  ```bash
  node --test tests/youtube-zen.test.mjs
  ```

## Guardrails

- **No nested `:has()`**: CSS Selectors Level 4 forbids `:has(...:has(...))` (Chromium drops the entire rule block). Use descendant combinators inside a single `:has()` instead (verified by `tests/youtube-zen.test.mjs`).
- **Lowercase HTML attributes in `MutationObserver`**: `document.documentElement.setAttribute('data-zm-fooBar', ...)` reports `mutation.attributeName === 'data-zm-foobar'`. Always compare `attributeName.toLowerCase()`.
- **Null-guard SPA elements**: Content scripts persist across YouTube SPA navigations (`/`, `/results`, `/watch`). Always guard `querySelector('ytd-rich-grid-renderer')` before querying inside it.
- **Guard sidebar section rules against YouTube A/B layouts**: Never match `ytd-guide-section-renderer:has(...)` for Explore/YouTube/Subscriptions/Settings without excluding `:not(:has(a[href="/"]))` so A/B collapsible sections inside Section 0 cannot hide Home/Shorts/Subscriptions.
