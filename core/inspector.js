// Core content-script inspector: hover highlight preview + pick-on-page mode.
//
// Completely idle (zero DOM footprint) until a HIGHLIGHT_OPTION message or a
// START_ELEMENT_PICKER message arrives. While active, all UI lives inside a
// lazily-mounted Shadow DOM host (#zenmode-inspector-root) that is fully
// removed when idle, so page collectors (debug snapshots) never see it.
(function () {
  if (window.ZenInspector) return;

  const HOST_ID = 'zenmode-inspector-root';
  const HIGHLIGHT_COLOR = '#10b981';
  const HIGHLIGHT_FILL = 'rgba(16, 185, 129, 0.14)';
  const MAX_BOXES = 20;
  const INDEX_DEBOUNCE_MS = 250;

  let host = null;
  let shadowRoot = null;
  let highlightLayer = null;
  let hudEl = null;
  let popoverEl = null;
  let picker = null;

  let indexTimer = null;
  let rafPending = false;
  let pendingPoint = null;
  let mouseMoveHandler = null;
  let clickHandler = null;
  let pointerSwallowHandler = null;
  let keyHandler = null;
  let pageHideHandler = null;
  let observer = null;
  let storageChangedHandler = null;

  const BASE_CSS = `
    .zm-layer { position: fixed; inset: 0; pointer-events: none; }
    .zm-highlight-pill {
      position: fixed; left: 0; top: 0;
      background: #0f172a; color: #e2e8f0;
      border: 1px solid ${HIGHLIGHT_COLOR};
      font: 600 11px/1.4 system-ui, -apple-system, sans-serif;
      padding: 3px 8px; border-radius: 999px;
      white-space: nowrap; pointer-events: none;
      box-shadow: 0 2px 8px rgba(0, 0, 0, 0.4);
    }
    .zm-hud {
      position: fixed; top: 12px; left: 50%; transform: translateX(-50%);
      display: flex; align-items: center; gap: 12px;
      background: #0f172a; color: #e2e8f0;
      border: 1px solid #334155; border-radius: 10px;
      padding: 8px 12px;
      font: 500 12px/1.4 system-ui, -apple-system, sans-serif;
      pointer-events: auto; z-index: 1;
      box-shadow: 0 4px 16px rgba(0, 0, 0, 0.45);
    }
    .zm-hud-title { font-weight: 700; }
    .zm-hud-hint { color: #94a3b8; }
    .zm-hud-paused { color: #fbbf24; font-weight: 600; }
    .zm-hud-btn {
      background: #1e293b; color: #e2e8f0;
      border: 1px solid #475569; border-radius: 6px;
      padding: 4px 10px; font: inherit; cursor: pointer;
    }
    .zm-hud-btn:hover { background: #334155; }
    .zm-popover {
      position: fixed;
      background: #0f172a; border: 1px solid #334155; border-radius: 10px;
      padding: 6px; min-width: 280px; max-width: 380px; max-height: 60vh;
      overflow: auto; pointer-events: auto; z-index: 2;
      font: 500 12px/1.4 system-ui, -apple-system, sans-serif;
      color: #e2e8f0;
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.5);
    }
    .zm-popover-row {
      display: flex; align-items: center; gap: 8px;
      padding: 6px 8px; border-radius: 6px; cursor: default;
    }
    .zm-popover-row:hover { background: #1e293b; }
    .zm-badge {
      background: #1e293b; border: 1px solid #475569; color: #94a3b8;
      border-radius: 999px; padding: 1px 7px;
      font-size: 10px; font-weight: 700; text-transform: uppercase;
      white-space: nowrap;
    }
    .zm-row-label { flex: 1; min-width: 0; }
    .zm-switch { position: relative; display: inline-block; width: 36px; height: 20px; flex-shrink: 0; }
    .zm-switch input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: pointer; }
    .zm-switch-track { position: absolute; inset: 0; background: #475569; border-radius: 999px; transition: background 0.15s; }
    .zm-switch-thumb {
      position: absolute; top: 2px; left: 2px; width: 16px; height: 16px;
      background: #e2e8f0; border-radius: 50%; transition: transform 0.15s;
    }
    .zm-switch input:checked ~ .zm-switch-track { background: ${HIGHLIGHT_COLOR}; }
    .zm-switch input:checked ~ .zm-switch-thumb { transform: translateX(16px); }
  `;

  function getStorage() {
    try {
      return (typeof chrome !== 'undefined' && chrome && chrome.storage) ? chrome.storage : null;
    } catch (err) {
      return null;
    }
  }

  function isVisibleElement(el) {
    if (!el || el.nodeType !== 1) return false;
    if (host && (el === host || host.contains(el))) return false;
    if (!el.isConnected) return false;
    if (typeof el.closest === 'function' && el.closest('[hidden]')) return false;
    const cs = window.getComputedStyle(el);
    if (cs.display === 'none') return false;
    if (cs.visibility !== 'visible') return false;
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  // --------------------------------------------------------------------------
  // Shadow host lifecycle
  // --------------------------------------------------------------------------

  function ensureHost() {
    if (host && host.isConnected) return host;
    host = document.createElement('div');
    host.id = HOST_ID;
    host.setAttribute('data-zm-ui', 'true');
    host.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483647;';
    shadowRoot = host.attachShadow({ mode: 'open' });

    const style = document.createElement('style');
    style.textContent = BASE_CSS;
    shadowRoot.appendChild(style);

    highlightLayer = document.createElement('div');
    highlightLayer.className = 'zm-layer';
    shadowRoot.appendChild(highlightLayer);

    const mountPoint = document.body || document.documentElement;
    mountPoint.appendChild(host);
    return host;
  }

  function unmountHostIfIdle() {
    if (picker) return; // pick mode keeps its HUD/popover mounted
    if (highlightLayer && highlightLayer.childNodes.length > 0) return;
    if (host) host.remove();
    host = null;
    shadowRoot = null;
    highlightLayer = null;
    hudEl = null;
    popoverEl = null;
  }

  function clearHighlight() {
    if (highlightLayer) highlightLayer.replaceChildren();
    unmountHostIfIdle();
  }

  function pillTextFor(opt) {
    const label = opt.label || opt.fullId || '';
    const category = opt.category || '';
    return category ? `${category} › ${label}` : label;
  }

  function renderHighlightBoxes(els, pillText) {
    ensureHost();
    highlightLayer.replaceChildren();
    const clipped = els.slice(0, MAX_BOXES);
    for (const el of clipped) {
      const r = el.getBoundingClientRect();
      const box = document.createElement('div');
      box.className = 'zm-highlight-box';
      box.style.cssText =
        'position:fixed;' +
        `left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;` +
        `border:2px solid ${HIGHLIGHT_COLOR};background:${HIGHLIGHT_FILL};` +
        'box-sizing:border-box;border-radius:4px;pointer-events:none;';
      highlightLayer.appendChild(box);
    }
    if (pillText && clipped.length > 0) {
      const pill = document.createElement('div');
      pill.className = 'zm-highlight-pill';
      pill.textContent = pillText;
      highlightLayer.appendChild(pill);
      // Place near the first box, clamped inside the viewport.
      const first = clipped[0].getBoundingClientRect();
      const pr = pill.getBoundingClientRect();
      let left = first.left;
      let top = first.top - pr.height - 6;
      if (top < 4) top = first.bottom + 6;
      left = Math.max(4, Math.min(left, window.innerWidth - pr.width - 4));
      top = Math.max(4, Math.min(top, window.innerHeight - pr.height - 4));
      pill.style.left = `${left}px`;
      pill.style.top = `${top}px`;
    }
  }

  // --------------------------------------------------------------------------
  // Hover highlight (popup -> HIGHLIGHT_OPTION)
  // --------------------------------------------------------------------------

  async function handleHighlightOption(msg) {
    const selectors = Array.isArray(msg.selectors) ? msg.selectors : [];
    if (msg.isAction || selectors.length === 0) {
      clearHighlight();
      return { ok: true, status: 'action', count: 0, total: 0 };
    }

    const matches = [];
    for (const sel of selectors) {
      let nodes;
      try {
        nodes = document.querySelectorAll(sel);
      } catch (err) {
        continue; // invalid selector: skip defensively
      }
      for (const el of nodes) {
        if (isVisibleElement(el)) matches.push(el);
      }
    }

    // Drop any match that has another match as an ancestor (keep the tightest).
    const visible = matches.filter((el) => !matches.some((other) => other !== el && other.contains(el)));

    if (visible.length === 0) {
      clearHighlight();
      const root = document.documentElement;
      const attrSet = msg.fullId ? root.getAttribute(`data-zm-${msg.fullId}`) === 'true' : false;
      const paused = root.getAttribute('data-zm-paused') === 'true';
      return { ok: true, status: attrSet && !paused ? 'hidden' : 'not-found', count: 0, total: 0 };
    }

    const inViewport = visible.filter((el) => {
      const r = el.getBoundingClientRect();
      return r.bottom > 0 && r.right > 0 && r.top < window.innerHeight && r.left < window.innerWidth;
    });

    if (inViewport.length === 0) {
      clearHighlight();
      return { ok: true, status: 'offscreen', count: 0, total: visible.length };
    }

    renderHighlightBoxes(inViewport, pillTextFor({ label: msg.label, category: msg.category, fullId: msg.fullId }));
    return { ok: true, status: 'visible', count: inViewport.length, total: visible.length };
  }

  // --------------------------------------------------------------------------
  // Pick-on-page mode
  // --------------------------------------------------------------------------

  function rebuildIndex() {
    if (!picker) return;
    const index = new Map();
    for (const opt of picker.options) {
      const sels = picker.selectorsByKey[opt.fullId] || [];
      for (const sel of sels) {
        let nodes;
        try {
          nodes = document.querySelectorAll(sel);
        } catch (err) {
          continue;
        }
        for (const el of nodes) {
          if (!isVisibleElement(el)) continue;
          let list = index.get(el);
          if (!list) {
            list = [];
            index.set(el, list);
          }
          if (!list.includes(opt)) list.push(opt);
        }
      }
    }
    picker.index = index;
  }

  function scheduleIndexRefresh() {
    if (!picker) return;
    if (indexTimer) clearTimeout(indexTimer);
    indexTimer = setTimeout(() => {
      indexTimer = null;
      rebuildIndex();
    }, INDEX_DEBOUNCE_MS);
  }

  function isBroadOption(opt) {
    const id = opt.id || opt.fullId || '';
    return /^hideall/i.test(id) || /panel$/i.test(id);
  }

  function rankMatches(candidates) {
    // Deduplicate per option, keeping the smallest (tightest) matched element.
    const bestByOption = new Map();
    for (const { opt, el } of candidates) {
      const prev = bestByOption.get(opt.fullId);
      if (!prev) {
        bestByOption.set(opt.fullId, { opt, el });
        continue;
      }
      const prevArea = prev.el.getBoundingClientRect().width * prev.el.getBoundingClientRect().height;
      const area = el.getBoundingClientRect().width * el.getBoundingClientRect().height;
      if (area < prevArea) bestByOption.set(opt.fullId, { opt, el });
    }

    const list = Array.from(bestByOption.values());
    list.sort((a, b) => {
      const aArea = a.el.getBoundingClientRect();
      const bArea = b.el.getBoundingClientRect();
      const aSize = aArea.width * aArea.height;
      const bSize = bArea.width * bArea.height;
      if (Math.abs(aSize - bSize) > 1) return aSize - bSize; // smallest first

      const aGlobal = a.opt.category === 'Global' ? 1 : 0;
      const bGlobal = b.opt.category === 'Global' ? 1 : 0;
      if (aGlobal !== bGlobal) return aGlobal - bGlobal; // specific before Global

      const aBroad = isBroadOption(a.opt) ? 1 : 0;
      const bBroad = isBroadOption(b.opt) ? 1 : 0;
      if (aBroad !== bBroad) return aBroad - bBroad; // child options before broad panels

      return (a.opt.order || 0) - (b.opt.order || 0); // popup order tiebreak
    });
    return list;
  }

  function collectCandidatesAt(x, y, target) {
    const out = [];
    if (!picker || !picker.index) return out;
    for (const [el, opts] of picker.index) {
      const r = el.getBoundingClientRect();
      if (x >= r.left && x < r.right && y >= r.top && y < r.bottom) {
        for (const opt of opts) out.push({ opt, el });
      }
    }
    if (out.length === 0 && target && target.nodeType === 1) {
      // Fall back to the ancestor chain of the hovered element.
      let node = target;
      while (node && node.nodeType === 1) {
        const list = picker.index.get(node);
        if (list) {
          for (const opt of list) out.push({ opt, el: node });
        }
        node = node.parentElement;
      }
    }
    return out;
  }

  function onMouseMove(e) {
    if (!picker || picker.popoverOpen) return;
    pendingPoint = { x: e.clientX, y: e.clientY, target: e.target };
    if (rafPending) return;
    rafPending = true;
    window.requestAnimationFrame(() => {
      rafPending = false;
      if (!picker || picker.popoverOpen || !pendingPoint) return;
      const { x, y, target } = pendingPoint;
      pendingPoint = null;
      const matches = rankMatches(collectCandidatesAt(x, y, target));
      if (matches.length === 0) {
        if (highlightLayer) highlightLayer.replaceChildren();
        return;
      }
      const more = matches.length > 1 ? ` (+${matches.length - 1} more)` : '';
      renderHighlightBoxes([matches[0].el], `${pillTextFor(matches[0].opt)}${more}`);
    });
  }

  function isHostEvent(e) {
    return Boolean(host && typeof e.composedPath === 'function' && e.composedPath().includes(host));
  }

  function onPointerSwallow(e) {
    if (!picker || isHostEvent(e)) return;
    e.preventDefault();
    e.stopPropagation();
    if (typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation();
  }

  function onClick(e) {
    if (!picker) return;
    // Interactions inside our own Shadow UI pass through untouched.
    if (isHostEvent(e)) return;

    // Otherwise swallow the page click so nothing navigates while picking.
    e.preventDefault();
    e.stopPropagation();
    if (typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation();

    if (picker.popoverOpen) {
      closePopover();
      return;
    }
    openPopoverAt(e.clientX, e.clientY, e.target);
  }

  function closePopover() {
    if (popoverEl) {
      popoverEl.remove();
      popoverEl = null;
    }
    if (picker) picker.popoverOpen = false;
  }

  async function loadPickerSettings() {
    if (!picker) return;
    const storage = getStorage();
    const key = picker.siteKey ? `zm_settings_${picker.siteKey}` : null;
    let settings = {};
    try {
      if (storage && storage.local && typeof storage.local.get === 'function' && key) {
        const res = await storage.local.get(key);
        settings = res[key] || {};
      }
    } catch (err) { /* storage unavailable */ }
    if (picker) picker.settings = settings;
  }

  async function applyToggle(fullId, checked) {
    if (!picker) return;
    const storage = getStorage();
    const key = picker.siteKey ? `zm_settings_${picker.siteKey}` : null;

    let latest = { ...(picker.settings || {}) };
    try {
      if (storage && storage.local && typeof storage.local.get === 'function' && key) {
        const res = await storage.local.get(key);
        latest = res && res[key] ? { ...res[key] } : {};
      }
    } catch (err) { /* fallback to cached settings */ }
    const merged = { ...latest, [fullId]: checked };
    if (picker) picker.settings = merged;

    try {
      if (storage && storage.local && typeof storage.local.set === 'function' && key) {
        await storage.local.set({ [key]: merged });
      }
    } catch (err) { /* storage unavailable */ }

    try {
      if (window.ZenEngine && typeof window.ZenEngine.applySettingsObject === 'function') {
        window.ZenEngine.applySettingsObject(merged, { clearMissing: false });
      }
    } catch (err) { /* engine unavailable in this context */ }

    if (checked && highlightLayer) {
      highlightLayer.replaceChildren();
    }

    scheduleIndexRefresh();
  }

  function openPopoverAt(x, y, target) {
    const matches = rankMatches(collectCandidatesAt(x, y, target));
    if (matches.length === 0) return;

    closePopover();
    ensureHost();

    const popover = document.createElement('div');
    popover.className = 'zm-popover';

    for (const m of matches) {
      const row = document.createElement('div');
      row.className = 'zm-popover-row';

      const badge = document.createElement('span');
      badge.className = 'zm-badge';
      badge.textContent = m.opt.category || '';

      const label = document.createElement('span');
      label.className = 'zm-row-label';
      label.textContent = m.opt.label || m.opt.fullId;

      const sw = document.createElement('label');
      sw.className = 'zm-switch';
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.checked = Boolean(picker.settings && picker.settings[m.opt.fullId]);
      const track = document.createElement('span');
      track.className = 'zm-switch-track';
      const thumb = document.createElement('span');
      thumb.className = 'zm-switch-thumb';
      input.addEventListener('change', () => {
        applyToggle(m.opt.fullId, input.checked);
      });
      sw.appendChild(input);
      sw.appendChild(track);
      sw.appendChild(thumb);

      row.appendChild(badge);
      row.appendChild(label);
      row.appendChild(sw);

      // Hovering a row previews that option's exact scope on the page.
      row.addEventListener('mouseenter', () => {
        if (!picker || !isVisibleElement(m.el)) return;
        renderHighlightBoxes([m.el], pillTextFor(m.opt));
      });
      row.addEventListener('mouseleave', () => {
        if (!picker || !isVisibleElement(matches[0].el)) return;
        renderHighlightBoxes([matches[0].el], pillTextFor(matches[0].opt));
      });

      popover.appendChild(row);
    }

    shadowRoot.appendChild(popover);
    popoverEl = popover;
    picker.popoverOpen = true;

    // Clamp inside the viewport near the click point.
    const pr = popover.getBoundingClientRect();
    let left = x + 12;
    let top = y + 12;
    if (left + pr.width > window.innerWidth - 8) left = Math.max(8, x - pr.width - 12);
    if (top + pr.height > window.innerHeight - 8) top = Math.max(8, y - pr.height - 12);
    popover.style.left = `${left}px`;
    popover.style.top = `${top}px`;

    renderHighlightBoxes([matches[0].el], pillTextFor(matches[0].opt));
  }

  function updateHudPaused() {
    if (!hudEl) return;
    const paused = document.documentElement.getAttribute('data-zm-paused') === 'true';
    const notice = hudEl.querySelector('.zm-hud-paused');
    const btn = hudEl.querySelector('.zm-hud-unpause');
    if (notice) notice.hidden = !paused;
    if (btn) btn.hidden = !paused;
  }

  async function handleUnpause() {
    if (!picker) return;
    const storage = getStorage();
    const key = picker.siteKey ? `zm_settings_${picker.siteKey}` : null;

    let settings = {};
    try {
      if (storage && storage.local && typeof storage.local.get === 'function' && key) {
        const res = await storage.local.get(key);
        settings = res && res[key] ? { ...res[key] } : {};
      }
    } catch (err) { /* storage unavailable */ }
    delete settings.__paused;
    if (picker) picker.settings = { ...settings };

    try {
      if (storage && storage.local && typeof storage.local.set === 'function' && key) {
        await storage.local.set({ [key]: settings });
      }
    } catch (err) { /* storage unavailable */ }

    try {
      if (window.ZenEngine && typeof window.ZenEngine.applySettingsObject === 'function') {
        window.ZenEngine.applySettingsObject({ ...settings, __paused: false }, { clearMissing: true });
      }
    } catch (err) { /* engine unavailable */ }

    document.documentElement.removeAttribute('data-zm-paused');
    updateHudPaused();
    scheduleIndexRefresh();
  }

  function mountHud() {
    ensureHost();
    hudEl = document.createElement('div');
    hudEl.className = 'zm-hud';

    const title = document.createElement('span');
    title.className = 'zm-hud-title';
    title.textContent = 'ZenMode Pick Mode';

    const hint = document.createElement('span');
    hint.className = 'zm-hud-hint';
    hint.textContent = 'Hover an element, click to reveal its toggles.';

    const notice = document.createElement('span');
    notice.className = 'zm-hud-paused';
    notice.textContent = 'Paused';

    const unpauseBtn = document.createElement('button');
    unpauseBtn.type = 'button';
    unpauseBtn.className = 'zm-hud-btn zm-hud-unpause';
    unpauseBtn.textContent = 'Unpause';
    unpauseBtn.addEventListener('click', () => { handleUnpause(); });

    const doneBtn = document.createElement('button');
    doneBtn.type = 'button';
    doneBtn.className = 'zm-hud-btn zm-hud-done';
    doneBtn.textContent = 'Done';
    doneBtn.addEventListener('click', () => { stopPicker(); });

    hudEl.appendChild(title);
    hudEl.appendChild(hint);
    hudEl.appendChild(notice);
    hudEl.appendChild(unpauseBtn);
    hudEl.appendChild(doneBtn);
    shadowRoot.appendChild(hudEl);
    updateHudPaused();
  }

  function attachPickerListeners() {
    mouseMoveHandler = (e) => onMouseMove(e);
    clickHandler = (e) => onClick(e);
    pointerSwallowHandler = (e) => onPointerSwallow(e);
    keyHandler = (e) => {
      if (e.key !== 'Escape') return;
      if (picker && picker.popoverOpen) closePopover();
      else stopPicker();
    };
    pageHideHandler = () => { stopPicker(); };

    document.addEventListener('mousemove', mouseMoveHandler, true);
    document.addEventListener('pointerdown', pointerSwallowHandler, true);
    document.addEventListener('mousedown', pointerSwallowHandler, true);
    document.addEventListener('auxclick', pointerSwallowHandler, true);
    document.addEventListener('click', clickHandler, true);
    document.addEventListener('keydown', keyHandler, true);
    window.addEventListener('pagehide', pageHideHandler);

    observer = new MutationObserver((mutations) => {
      const hasExternal = mutations.some((m) => !host || (m.target !== host && !host.contains(m.target)));
      if (!hasExternal) return;
      scheduleIndexRefresh();
    });
    const watchPoint = document.body || document.documentElement;
    observer.observe(watchPoint, { subtree: true, childList: true, attributes: true });

    const storage = getStorage();
    if (storage && storage.onChanged && typeof storage.onChanged.addListener === 'function') {
      storageChangedHandler = (changes) => {
        const key = picker && picker.siteKey ? `zm_settings_${picker.siteKey}` : null;
        if (picker && changes && key && changes[key]) {
          picker.settings = changes[key].newValue ? { ...changes[key].newValue } : {};
        }
        updateHudPaused();
        scheduleIndexRefresh();
      };
      try {
        storage.onChanged.addListener(storageChangedHandler);
      } catch (err) { /* listener unavailable */ }
    }
  }

  function detachPickerListeners() {
    if (mouseMoveHandler) document.removeEventListener('mousemove', mouseMoveHandler, true);
    if (pointerSwallowHandler) {
      document.removeEventListener('pointerdown', pointerSwallowHandler, true);
      document.removeEventListener('mousedown', pointerSwallowHandler, true);
      document.removeEventListener('auxclick', pointerSwallowHandler, true);
    }
    if (clickHandler) document.removeEventListener('click', clickHandler, true);
    if (keyHandler) document.removeEventListener('keydown', keyHandler, true);
    if (pageHideHandler) window.removeEventListener('pagehide', pageHideHandler);
    if (observer) {
      observer.disconnect();
      observer = null;
    }
    const storage = getStorage();
    if (storageChangedHandler && storage && storage.onChanged && typeof storage.onChanged.removeListener === 'function') {
      try {
        storage.onChanged.removeListener(storageChangedHandler);
      } catch (err) { /* listener unavailable */ }
    }
    storageChangedHandler = null;
    mouseMoveHandler = null;
    pointerSwallowHandler = null;
    clickHandler = null;
    keyHandler = null;
    pageHideHandler = null;
    if (indexTimer) {
      clearTimeout(indexTimer);
      indexTimer = null;
    }
  }

  function stopPicker() {
    closePopover();
    detachPickerListeners();
    picker = null;
    pendingPoint = null;
    if (highlightLayer) highlightLayer.replaceChildren();
    unmountHostIfIdle();
  }

  async function startPicker(msg) {
    stopPicker();

    const options = Array.isArray(msg.options) ? msg.options : [];
    const selectorsByKey = (msg.selectorsByKey && typeof msg.selectorsByKey === 'object') ? msg.selectorsByKey : {};

    picker = {
      siteKey: msg.siteKey || null,
      options,
      selectorsByKey,
      index: new Map(),
      settings: {},
      popoverOpen: false,
    };

    await loadPickerSettings();
    if (!picker) return { ok: false, error: 'stopped while starting' };

    ensureHost();
    mountHud();
    attachPickerListeners();
    rebuildIndex();
    return { ok: true };
  }

  // --------------------------------------------------------------------------
  // Message wiring
  // --------------------------------------------------------------------------

  function handleMessage(msg, sender, sendResponse) {
    if (!msg || typeof msg !== 'object') return;
    switch (msg.type) {
      case 'HIGHLIGHT_OPTION':
        handleHighlightOption(msg)
          .then((res) => sendResponse(res))
          .catch((err) => sendResponse({ ok: false, error: String(err) }));
        return true;
      case 'CLEAR_HIGHLIGHT':
        clearHighlight();
        sendResponse({ ok: true });
        break;
      case 'START_ELEMENT_PICKER':
        startPicker(msg)
          .then((res) => sendResponse(res))
          .catch((err) => sendResponse({ ok: false, error: String(err) }));
        return true;
      case 'STOP_ELEMENT_PICKER':
        stopPicker();
        sendResponse({ ok: true });
        break;
      default:
        break;
    }
  }

  try {
    if (typeof chrome !== 'undefined' && chrome.runtime && typeof chrome.runtime.onMessage?.addListener === 'function') {
      chrome.runtime.onMessage.addListener(handleMessage);
    }
    if (typeof chrome !== 'undefined' && chrome.runtime && typeof chrome.runtime.onConnect?.addListener === 'function') {
      chrome.runtime.onConnect.addListener((port) => {
        if (!port || port.name !== 'zenmode-preview') return;
        if (typeof port.onDisconnect?.addListener === 'function') {
          port.onDisconnect.addListener(() => {
            clearHighlight();
          });
        }
      });
    }
  } catch (err) {
    // Extension context torn down: stay inert.
  }

  window.ZenInspector = {
    highlightOption: handleHighlightOption,
    clearHighlight,
    startPicker,
    stopPicker,
    isPickerActive() {
      return Boolean(picker);
    },
  };
})();