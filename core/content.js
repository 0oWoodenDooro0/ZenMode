window.ZenEngine = {
  siteKey: null,
  debugCollector: null,

  init: async function (siteKey) {
    this.siteKey = siteKey;
    document.documentElement.setAttribute('data-zm-site', siteKey);

    await this.applySettings();

    this.setupListeners();
  },

  registerDebugCollector: function (fn) {
    this.debugCollector = fn;
  },

  sanitizePathname: function (pathname) {
    if (!pathname) return '/';
    return pathname
      .replace(/^\/@[^/]+/, '/@<handle>')
      .replace(/^\/channel\/[^/]+/, '/channel/<id>')
      .replace(/^\/c\/[^/]+/, '/c/<name>')
      .replace(/^\/user\/[^/]+/, '/user/<name>')
      .replace(/^\/shorts\/[^/]+/, '/shorts/<id>');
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
      pathname: this.sanitizePathname(location.pathname),
      viewport: { w: window.innerWidth, h: window.innerHeight },
      userAgent: navigator.userAgent,
      activeSettings,
      htmlAttributes,
      dom: typeof this.debugCollector === 'function' ? this.debugCollector() : null
    };
  },

  applySettings: async function () {
    if (!this.siteKey) return;

    const storageKey = `zm_settings_${this.siteKey}`;
    const result = await chrome.storage.local.get(storageKey);
    const settings = result[storageKey] || {};

    Object.keys(settings).forEach(key => {
      this.updateAttribute(key, settings[key]);
    });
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
        Object.keys(message.settings).forEach(key => {
          this.updateAttribute(key, message.settings[key]);
        });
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
        const newSettings = changes[storageKey].newValue || {};
        Object.keys(newSettings).forEach(key => {
          this.updateAttribute(key, newSettings[key]);
        });

        if (changes[storageKey].oldValue) {
          const oldKeys = Object.keys(changes[storageKey].oldValue);
          const newKeys = Object.keys(newSettings);
          oldKeys.forEach(oldKey => {
            if (!newKeys.includes(oldKey)) {
              this.updateAttribute(oldKey, false);
            }
          });
        }
      }
    });
  }
};
