// ---------------------------------------------------------------------------
// Popup-side inspector RPC: hover preview + element picker
// (extracted from popup/popup.js — Issue #57)
// ---------------------------------------------------------------------------
// Loaded as <script src="inspector-client.js"> before popup.js. Exposes
// globalThis.ZenPopupInspector; popup.js calls it via optional chaining so
// this file stays safe to omit (e.g. standalone popup.js evaluation in tests).

(function () {
  if (globalThis.ZenPopupInspector) return;

  let activeInspectorTabId = null;
  let activeInspectorSiteKey = null;
  let activePreviewPort = null;
  let hoverPreviewItem = null;
  const hoverPreviewTokens = new WeakMap();

  function loadSelectorsFor(siteKey) {
    const parser = globalThis.ZenSelectorParser;
    if (parser && typeof parser.loadSiteSelectors === 'function') {
      return parser.loadSiteSelectors(siteKey);
    }
    return Promise.resolve({});
  }

  function openInspectorPort(tabId) {
    if (tabId == null) return;
    try {
      if (typeof chrome === 'undefined' || typeof chrome.tabs?.connect !== 'function') return;
      if (activePreviewPort && typeof activePreviewPort.disconnect === 'function') {
        try { activePreviewPort.disconnect(); } catch (err) { /* ignore */ }
      }
      const port = chrome.tabs.connect(tabId, { name: 'zenmode-preview' });
      activePreviewPort = port;
      // Consume runtime.lastError on disconnect so MV3 never logs unchecked errors on stale tabs.
      if (port && port.onDisconnect && typeof port.onDisconnect.addListener === 'function') {
        port.onDisconnect.addListener(() => {
          void chrome.runtime?.lastError;
          if (activePreviewPort === port) activePreviewPort = null;
        });
      }
    } catch (err) {
      // Port unavailable (e.g. unsupported context) — hover previews simply skip.
    }
  }

  function sendClearHighlight() {
    try {
      if (activeInspectorTabId == null || typeof chrome?.tabs?.sendMessage !== 'function') return;
      Promise.resolve(
        chrome.tabs.sendMessage(activeInspectorTabId, { type: 'CLEAR_HIGHLIGHT' })
      ).catch(() => {});
    } catch (err) {
      // Best-effort cleanup only.
    }
  }

  function hidePreviewHint(item) {
    const hint = item.querySelector(':scope > .option-meta > .option-preview-hint');
    if (!hint) return;
    hint.hidden = true;
    hint.textContent = '';
    hint.classList.remove('is-visible', 'is-hidden', 'is-muted');
  }

  function applyPreviewHint(item, response) {
    const hint = item.querySelector(':scope > .option-meta > .option-preview-hint');
    if (!hint) return;

    let text;
    let cls = 'is-muted';
    switch (response && response.status) {
      case 'visible':
        text = response.count > 1 ? `${response.count} on page` : 'Highlighted';
        cls = 'is-visible';
        break;
      case 'hidden':
        text = 'Hidden';
        cls = 'is-hidden';
        break;
      case 'offscreen':
        text = 'Off-screen';
        break;
      case 'not-found':
        text = 'Not on page';
        break;
      case 'action':
        text = 'Action';
        break;
      default:
        hint.hidden = true;
        return;
    }

    hint.textContent = text;
    hint.classList.remove('is-visible', 'is-hidden', 'is-muted');
    hint.classList.add(cls);
    hint.hidden = false;
  }

  async function requestHoverPreview(item) {
    if (!item || !item.isConnected) return;
    const fullId = item.dataset.fullId;
    if (!fullId) return;

    const section = item.closest('.category-section');
    const category = section ? (section.querySelector('.category-title')?.textContent || '') : '';
    const labelEl = item.querySelector('.option-label');
    const label = labelEl ? labelEl.textContent : fullId;

    const seq = (hoverPreviewTokens.get(item) || 0) + 1;
    hoverPreviewTokens.set(item, seq);

    let selectors = [];
    try {
      selectors = await loadSelectorsFor(activeInspectorSiteKey);
      selectors = selectors[fullId] || [];
    } catch (err) {
      selectors = [];
    }

    // Drop this request if the pointer moved on while selectors were loading.
    if (hoverPreviewTokens.get(item) !== seq || hoverPreviewItem !== item) return;

    const message = {
      type: 'HIGHLIGHT_OPTION',
      fullId,
      label,
      category,
      selectors,
      isAction: selectors.length === 0,
    };

    try {
      const response = await chrome.tabs.sendMessage(activeInspectorTabId, message);
      if (hoverPreviewTokens.get(item) !== seq || hoverPreviewItem !== item) return;
      applyPreviewHint(item, response);
    } catch (err) {
      // Tab unreachable: leave the hint hidden rather than guessing a status.
    }
  }

  function setupHoverPreview(container) {
    if (!container) return;
    if (container.dataset.hoverPreviewBound === 'true') return;
    container.dataset.hoverPreviewBound = 'true';

    container.addEventListener('mouseover', (e) => {
      const item = e.target.closest('.option-item');
      if (!item || !container.contains(item)) return;
      if (hoverPreviewItem === item) return;
      if (hoverPreviewItem && hoverPreviewItem !== item) {
        hidePreviewHint(hoverPreviewItem);
        sendClearHighlight();
      }
      hoverPreviewItem = item;
      requestHoverPreview(item);
    });

    container.addEventListener('mouseout', (e) => {
      const item = e.target.closest('.option-item');
      if (!item) return;
      const related = e.relatedTarget;
      if (related && item.contains(related)) return;
      if (hoverPreviewItem !== item) return;
      hoverPreviewItem = null;
      hidePreviewHint(item);
      sendClearHighlight();
    });
  }

  function init({ tabId, siteKey, container }) {
    activeInspectorTabId = tabId ?? null;
    activeInspectorSiteKey = siteKey || null;
    openInspectorPort(activeInspectorTabId);
    setupHoverPreview(container);
  }

  function refreshHoverPreview(item) {
    if (item && hoverPreviewItem === item) {
      requestHoverPreview(item);
    }
  }

  async function startElementPicker(config, { onError } = {}) {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || tab.id == null) {
      onError?.('Reload the tab to pick elements.');
      return false;
    }

    let selectorsByKey = {};
    try {
      selectorsByKey = await loadSelectorsFor(config.siteKey);
    } catch (err) {
      selectorsByKey = {};
    }

    const options = [];
    let order = 0;
    config.categories.forEach(category => {
      category.options.forEach(opt => {
        const fullId = `${config.prefix}_${category.name.toLowerCase()}_${opt.id}`;
        const inputType = opt.type || 'checkbox';
        const hideable = inputType === 'checkbox'
          && opt.id !== 'videosPerRowAuto'
          && opt.id !== 'redirectToWatch';
        if (!hideable) return;
        options.push({
          fullId,
          label: opt.label,
          category: category.name,
          id: opt.id,
          indent: opt.indent === true,
          order: order++,
        });
      });
    });

    try {
      const response = await chrome.tabs.sendMessage(tab.id, {
        type: 'START_ELEMENT_PICKER',
        siteKey: config.siteKey,
        options,
        selectorsByKey,
      });
      if (!response || response.ok !== true) throw new Error('picker did not start');
      try { window.close(); } catch (err) { /* window.close may be blocked */ }
      return true;
    } catch (err) {
      onError?.('Reload the tab to pick elements.');
      return false;
    }
  }

  function clearHighlight() {
    sendClearHighlight();
  }

  function resetState() {
    if (activePreviewPort && typeof activePreviewPort.disconnect === 'function') {
      try { activePreviewPort.disconnect(); } catch (err) { /* ignore */ }
    }
    activeInspectorTabId = null;
    activeInspectorSiteKey = null;
    activePreviewPort = null;
    hoverPreviewItem = null;
  }

  globalThis.ZenPopupInspector = {
    init,
    refreshHoverPreview,
    startElementPicker,
    clearHighlight,
    resetState,
  };
})();
