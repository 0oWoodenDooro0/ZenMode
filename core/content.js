window.ZenEngine = {
  siteKey: null,
  debugCollector: null,

  TWITCH_STATIC_ROOTS: new Set([
    'directory', 'downloads', 'drops', 'following', 'inventory', 'jobs', 'p',
    'prime', 'products', 'search', 'settings', 'subscriptions', 'team', 'turbo',
    'u', 'videos', 'wallet', 'popout', 'moderator', 'embed', 'clips', 'browse',
    'activity', 'messages', 'friends', 'payments', 'bits', 'login', 'signup',
    'logout', 'annual-recap'
  ]),

  init: async function (siteKey) {
    this.siteKey = siteKey;
    document.documentElement.setAttribute('data-zm-site', siteKey);

    await this.applySettings();

    this.setupListeners();
  },

  registerDebugCollector: function (fn) {
    this.debugCollector = fn;
  },

  sanitizePathname: function (pathname, siteKey = this.siteKey) {
    if (!pathname) return '/';
    let sanitized = pathname
      .replace(/^\/@[^/]+/, '/@<handle>')
      .replace(/^\/channel\/[^/]+/, '/channel/<id>')
      .replace(/^\/c\/[^/]+/, '/c/<name>')
      .replace(/^\/user\/[^/]+/, '/user/<name>')
      .replace(/^\/shorts\/[^/]+/, '/shorts/<id>')
      .replace(/^\/videos\/[^/]+/i, '/videos/<id>');

    if (siteKey === 'twitch') {
      sanitized = sanitized
        .replace(/^\/popout\/[^/]+/i, '/popout/<channel>')
        .replace(/^\/moderator\/[^/]+/i, '/moderator/<channel>')
        .replace(/^\/embed\/[^/]+/i, '/embed/<channel>')
        .replace(/^\/u\/[^/]+/i, '/u/<user>')
        .replace(/^\/team\/[^/]+/i, '/team/<name>')
        .replace(/^\/clips\/[^/]+/i, '/clips/<id>');

      const m = sanitized.match(/^\/([^/]+)(\/.*)?$/);
      if (m && !this.TWITCH_STATIC_ROOTS.has(m[1].toLowerCase())) {
        const rest = (m[2] || '')
          .replace(/^\/clip\/[^/]+/i, '/clip/<id>')
          .replace(/^\/video\/[^/]+/i, '/video/<id>');
        sanitized = `/<channel>${rest}`;
      }
    } else {
      sanitized = sanitized
        .replace(/^((?:\/(?:en|zh-Hans|zh-Hant))?)\/video\/[^/]+/, '$1/video/<id>')
        .replace(/^((?:\/(?:en|zh-Hans|zh-Hant))?)\/space\/[^/]+/, '$1/space/<id>')
        .replace(/^((?:\/(?:en|zh-Hans|zh-Hant))?)\/opus\/[^/]+/, '$1/opus/<id>')
        .replace(/^((?:\/(?:en|zh-Hans|zh-Hant))?)\/\d+(?=\/|$)/, '$1/<id>');
    }

    return sanitized;
  },

  collectDebugSnapshot: async function () {
    const storageKey = this.siteKey ? `zm_settings_${this.siteKey}` : null;
    let settings = {};
    if (storageKey) {
      const result = await chrome.storage.local.get(storageKey);
      settings = result[storageKey] || {};
    }

    const activeSettings = {};
    Object.keys(settings).forEach(key => {
      if (key.startsWith('__')) return;
      if (settings[key] !== false && settings[key] !== undefined) {
        activeSettings[key] = settings[key];
      }
    });

    const htmlAttributes = Array.from(document.documentElement.attributes)
      .filter(attr => attr.name.startsWith('data-zm-'))
      .map(attr => `${attr.name}=${attr.value}`);

    let version = 'unknown';
    try {
      version = chrome.runtime?.getManifest?.().version || 'unknown';
    } catch (err) {
    }

    return {
      schema: 'zenmode-debug/v1',
      version,
      site: this.siteKey,
      paused: settings.__paused === true,
      pathname: this.sanitizePathname(location.pathname),
      viewport: { w: window.innerWidth, h: window.innerHeight },
      userAgent: navigator.userAgent,
      activeSettings,
      htmlAttributes,
      dom: typeof this.debugCollector === 'function' ? this.debugCollector() : null
    };
  },

  pruneOptionAttributes: function (keepAttrs = null, keepVars = null) {
    const root = document.documentElement;
    Array.from(root.attributes).forEach((attr) => {
      if (!attr.name.startsWith('data-zm-')) return;
      if (attr.name === 'data-zm-site' || attr.name === 'data-zm-paused') return;
      if (keepAttrs && keepAttrs.has(attr.name)) return;
      root.removeAttribute(attr.name);
    });
    const names = [];
    for (let i = 0; i < root.style.length; i++) names.push(root.style.item(i));
    names.forEach((name) => {
      if (!name.startsWith('--zm-')) return;
      if (keepVars && keepVars.has(name.toLowerCase())) return;
      root.style.removeProperty(name);
    });
  },

  clearActiveOptionAttributes: function () {
    this.pruneOptionAttributes();
  },

  applySettingsObject: function (settings, { clearMissing = false } = {}) {
    const root = document.documentElement;

    if (settings && settings.__paused === true) {
      root.setAttribute('data-zm-paused', 'true');
      this.clearActiveOptionAttributes();
      return;
    }

    const isCurrentlyPaused = root.getAttribute('data-zm-paused') === 'true';
    const shouldUnpause = clearMissing || (settings && settings.__paused === false);
    if (isCurrentlyPaused && !shouldUnpause) {
      return;
    }
    if (shouldUnpause) {
      root.removeAttribute('data-zm-paused');
    }

    if (clearMissing) {
      const activeAttrs = new Set();
      const activeVars = new Set();
      Object.keys(settings || {}).forEach((key) => {
        if (key.startsWith('__')) return;
        if (settings[key] === false || settings[key] === undefined) return;
        activeAttrs.add(`data-zm-${key.toLowerCase()}`);
        activeVars.add(`--zm-${key.toLowerCase()}`);
      });
      this.pruneOptionAttributes(activeAttrs, activeVars);
    }

    Object.keys(settings || {}).forEach((key) => {
      if (key.startsWith('__')) return;
      if (settings[key] === undefined) return;
      this.updateAttribute(key, settings[key]);
    });
  },

  applySettings: async function () {
    if (!this.siteKey) return;

    const storageKey = `zm_settings_${this.siteKey}`;
    const result = await chrome.storage.local.get(storageKey);
    const settings = result[storageKey] || {};

    this.applySettingsObject(settings, { clearMissing: true });
  },

  updateAttribute: function (key, value) {
    const attrName = `data-zm-${key}`;
    const varName = `--zm-${key}`;

    if (value === false) {
      document.documentElement.removeAttribute(attrName);
      document.documentElement.style.removeProperty(varName);
    } else if (value === true) {
      document.documentElement.setAttribute(attrName, "true");
    } else {
      document.documentElement.setAttribute(attrName, value);
      document.documentElement.style.setProperty(varName, value);
    }
  },

  setupListeners: function () {
    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
      if (message.type === "UPDATE_SETTINGS" && message.settings) {
        this.applySettingsObject(message.settings, { clearMissing: Boolean(message.replace) });
      } else if (message.type === "GET_DEBUG_SNAPSHOT") {
        this.collectDebugSnapshot()
          .then(snapshot => sendResponse({ ok: true, snapshot }))
          .catch(err => sendResponse({ ok: false, error: String(err) }));
        return true;
      }
    });

    chrome.storage.onChanged.addListener((changes, namespace) => {
      const storageKey = `zm_settings_${this.siteKey}`;

      if (changes[storageKey]) {
        this.applySettingsObject(changes[storageKey].newValue || {}, { clearMissing: true });
      }
    });
  }
};
