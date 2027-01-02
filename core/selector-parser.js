// ---------------------------------------------------------------------------
// Site stylesheet selector parsing (extracted from popup/popup.js — Issue #57)
// ---------------------------------------------------------------------------
// Parses a site's styles.css into a map of option fullId -> target selectors.
// Only rules that actually hide something (`display: none`), hide placeholder
// text (`::placeholder` with `color: transparent` / `opacity: 0`), or drive the
// video grid (`--ytd-rich-grid-items-per-row` / `grid-template-columns`) are
// kept; helper rules (height, custom properties, visibility) are ignored.
//
// Classic IIFE script: loaded via <script src="../core/selector-parser.js">
// in popup.html and attachable in Node tests through CommonJS export.

(function () {
  if (globalThis.ZenSelectorParser) return;

  function splitTopLevelSelectorParts(selectorText) {
    const parts = [];
    let current = '';
    let quote = null;
    let depth = 0;
    for (let i = 0; i < selectorText.length; i++) {
      const ch = selectorText[i];
      if (quote) {
        current += ch;
        if (ch === quote) quote = null;
        continue;
      }
      if (ch === '"' || ch === "'") {
        quote = ch;
        current += ch;
        continue;
      }
      if (ch === '(' || ch === '[') {
        depth += 1;
        current += ch;
        continue;
      }
      if (ch === ')' || ch === ']') {
        depth = Math.max(0, depth - 1);
        current += ch;
        continue;
      }
      if (ch === ',' && depth === 0) {
        parts.push(current);
        current = '';
        continue;
      }
      current += ch;
    }
    parts.push(current);
    return parts.map((p) => p.trim()).filter(Boolean);
  }

  // Walks CSS text and returns every style rule ({ selector, body }).
  // Recurses into @media/@supports-like at-rule blocks; skips everything else.
  function extractCssStyleRules(text) {
    const rules = [];
    let i = 0;
    let buffer = '';
    while (i < text.length) {
      const ch = text[i];
      if (ch === '{') {
        // Find the matching close brace (quote-aware).
        let depth = 1;
        let j = i + 1;
        while (j < text.length && depth > 0) {
          const c = text[j];
          if (c === '"' || c === "'") {
            const q = c;
            j += 1;
            while (j < text.length && text[j] !== q) {
              if (text[j] === '\\') j += 1;
              j += 1;
            }
          } else if (c === '{') {
            depth += 1;
          } else if (c === '}') {
            depth -= 1;
          }
          j += 1;
        }
        const body = text.slice(i + 1, j - 1);
        const prelude = buffer.trim();
        buffer = '';
        i = j;
        if (prelude.startsWith('@')) {
          if (/^@(media|supports|scope|layer|container|document|-moz-document)/i.test(prelude)) {
            rules.push(...extractCssStyleRules(body));
          }
          continue;
        }
        if (prelude) rules.push({ selector: prelude, body });
        continue;
      }
      buffer += ch;
      i += 1;
    }
    return rules;
  }

  // Scans the leading `html[...]`/`:not(...)` prefix of a selector, collecting
  // positive [data-zm-<key>] attributes (those inside :not(...) do not count).
  // Returns { keys, rest } or null when the selector has no html prefix.
  function mapSelectorPrefixKeys(selector) {
    if (!/^html(?![a-zA-Z0-9_-])/.test(selector)) return null;
    let i = 4;
    const keys = [];
    while (i < selector.length) {
      if (selector[i] === '[') {
        let depth = 0;
        let j = i;
        while (j < selector.length) {
          const c = selector[j];
          if (c === '[') depth += 1;
          else if (c === ']') {
            depth -= 1;
            if (depth === 0) break;
          }
          j += 1;
        }
        const group = selector.slice(i, j + 1);
        const m = /^\[data-zm-([A-Za-z0-9_]+)(?:\s*=\s*(?:"[^"]*"|'[^']*'))?\s*\]$/.exec(group);
        if (m) keys.push(m[1]);
        i = j + 1;
        continue;
      }
      if (/^:not\(/i.test(selector.slice(i))) {
        // Skip the whole :not(...) span atomically so nested attrs stay inert.
        let depth = 0;
        let j = i + 4; // after ':not'
        while (j < selector.length) {
          const c = selector[j];
          if (c === '(') depth += 1;
          else if (c === ')') {
            depth -= 1;
            if (depth === 0) break;
          }
          j += 1;
        }
        i = j + 1;
        continue;
      }
      break;
    }
    const rest = selector.slice(i).trim();
    if (!rest) return null;
    return { keys, rest };
  }

  function cleanTargetSelector(target) {
    let out = target.trim();
    // Strip trailing pseudo-elements (::before, ::marker, ...) from the target.
    out = out.replace(/(?:\s*::[a-zA-Z-]+(?:\([^)]*\))?)\s*$/g, '').trim();
    return out;
  }

  function parseSelectorsByOption(cssText) {
    const result = Object.create(null);
    if (typeof cssText !== 'string' || !cssText.trim()) return result;

    const cleaned = cssText.replace(/\/\*[\s\S]*?\*\//g, '');
    const rules = extractCssStyleRules(cleaned);

    for (const rule of rules) {
      const isHide = /display\s*:\s*none/i.test(rule.body);
      const isGrid = /(?:--ytd-rich-grid-items-per-row|(?:^|[;\s])grid-template-columns\s*:)/i.test(rule.body);
      const isPlaceholderHide = /::(?:-webkit-input-)?placeholder\b/i.test(rule.selector)
        && /(?:^|[;\s])(?:color\s*:\s*transparent|opacity\s*:\s*0(?:\s|;|!|$))/i.test(rule.body);
      if (!isHide && !isGrid && !isPlaceholderHide) continue;

      // Grid rules may reference option values via var(--zm-<key>, fallback).
      const bodyKeys = [];
      const varRe = /--zm-([A-Za-z0-9_]+)/g;
      let vm;
      while ((vm = varRe.exec(rule.body))) bodyKeys.push(vm[1]);

      for (const rawSelector of splitTopLevelSelectorParts(rule.selector)) {
        const mapped = mapSelectorPrefixKeys(rawSelector);
        if (!mapped) continue;
        const target = cleanTargetSelector(mapped.rest);
        if (!target) continue;

        const keys = new Set([...mapped.keys, ...bodyKeys]);
        for (const key of keys) {
          const list = result[key] || (result[key] = []);
          if (!list.includes(target)) list.push(target);
        }
      }
    }

    return result;
  }

  const siteSelectorCache = new Map();

  // Loads + parses a site's styles.css once per popup session. Tests may inject
  // raw CSS via window.__zmStylesCss; anything unavailable resolves to {}.
  async function loadSiteSelectors(siteKey) {
    if (typeof window !== 'undefined' && typeof window.__zmStylesCss === 'string') {
      return parseSelectorsByOption(window.__zmStylesCss);
    }
    if (siteSelectorCache.has(siteKey)) return siteSelectorCache.get(siteKey);

    const pending = (async () => {
      try {
        const hasChrome = typeof chrome !== 'undefined' && chrome;
        const getURL = hasChrome && typeof chrome.runtime?.getURL === 'function'
          ? chrome.runtime.getURL.bind(chrome.runtime)
          : null;
        if (!getURL) return {};
        const res = await fetch(getURL(`sites/${siteKey}/styles.css`));
        if (!res || !res.ok) return {};
        return parseSelectorsByOption(await res.text());
      } catch (err) {
        return {};
      }
    })();

    siteSelectorCache.set(siteKey, pending);
    return pending;
  }

  function clearCache() {
    siteSelectorCache.clear();
  }

  const api = { parseSelectorsByOption, loadSiteSelectors, clearCache };
  globalThis.ZenSelectorParser = api;

  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
})();
