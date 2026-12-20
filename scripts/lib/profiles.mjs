import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const SUPPORTED_BROWSERS = new Set(['chrome', 'firefox']);

const BROWSER_ALIASES = new Map([
  ['chrome', 'chrome'],
  ['chromium', 'chrome'],
  ['firefox', 'firefox'],
]);

export function normalizeBrowser(browser) {
  const key = String(browser || '').trim().toLowerCase();
  const normalized = BROWSER_ALIASES.get(key);
  if (!normalized) {
    throw new Error(
      `Unsupported browser "${browser}". Expected one of: chrome, chromium, firefox`
    );
  }
  return normalized;
}

const PROFILE_NAME_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/;

const EXCLUDED_ENTRY_NAMES = new Set([
  'SingletonLock',
  'SingletonCookie',
  'SingletonSocket',
  'parent.lock',
  '.parentlock',
  'lock',
  'Cache',
  'Code Cache',
  'GPUCache',
  'ShaderCache',
  'GrShaderCache',
  'GraphiteDawnCache',
  'DawnGraphiteCache',
  'DawnWebGPUCache',
  'Crashpad',
  'Crash Reports',
  'BrowserMetrics',
  'cache2',
  'startupCache',
  'jumpListCache',
  'minidumps',
  'crashes',
]);

export function getProfilesRoot(overrideDir) {
  if (overrideDir) return path.resolve(overrideDir);
  if (process.env.ZENMODE_PROFILES_DIR) {
    return path.resolve(process.env.ZENMODE_PROFILES_DIR);
  }
  return path.join(os.homedir(), '.cache', 'zenmode-test-profiles');
}

export function assertValidBrowser(browser) {
  return normalizeBrowser(browser);
}

export function assertValidProfileName(profile) {
  if (!PROFILE_NAME_RE.test(String(profile || ''))) {
    throw new Error(
      `Invalid profile name "${profile}". Use 1-64 characters matching [a-zA-Z0-9._-].`
    );
  }
}

export function getProfileDir({ rootDir, browser, profile }) {
  const normalizedBrowser = normalizeBrowser(browser);
  assertValidProfileName(profile);
  return path.join(getProfilesRoot(rootDir), normalizedBrowser, profile);
}

export function listProfiles({ rootDir, browser }) {
  const normalizedBrowser = normalizeBrowser(browser);
  const browserDir = path.join(getProfilesRoot(rootDir), normalizedBrowser);
  const names = ['guest'];
  if (!fs.existsSync(browserDir)) return names;

  const entries = fs
    .readdirSync(browserDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name !== 'guest' && PROFILE_NAME_RE.test(entry.name))
    .map((entry) => entry.name)
    .sort();

  return [...names, ...entries];
}

function copyProfileTree(srcDir, destDir) {
  fs.mkdirSync(destDir, { recursive: true });
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    if (EXCLUDED_ENTRY_NAMES.has(entry.name)) continue;
    const srcPath = path.join(srcDir, entry.name);
    const destPath = path.join(destDir, entry.name);

    // Skip sockets/FIFOs/dangling symlinks that browser profiles sometimes leave behind
    let stat;
    try {
      stat = fs.lstatSync(srcPath);
    } catch {
      continue;
    }

    if (stat.isSymbolicLink() || stat.isSocket() || stat.isFIFO()) {
      continue;
    }
    if (stat.isDirectory()) {
      copyProfileTree(srcPath, destPath);
    } else if (stat.isFile()) {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

export async function prepareRunProfile({ rootDir, browser, profile }) {
  const normalizedBrowser = normalizeBrowser(browser);
  assertValidProfileName(profile);

  const runDir = fs.mkdtempSync(path.join(os.tmpdir(), `zm-${normalizedBrowser}-${profile}-`));
  const cleanup = async () => {
    fs.rmSync(runDir, { recursive: true, force: true });
  };

  if (profile === 'guest') {
    return {
      browser: normalizedBrowser,
      profile,
      isGuest: true,
      sourceDir: null,
      runDir,
      cleanup,
    };
  }

  const sourceDir = getProfileDir({ rootDir, browser: normalizedBrowser, profile });
  if (!fs.existsSync(sourceDir)) {
    await cleanup();
    throw new Error(
      `Profile "${profile}" for "${normalizedBrowser}" does not exist at ${sourceDir}. ` +
        `Create it first with: node scripts/live-matrix.mjs login --browser ${normalizedBrowser === 'chrome' ? 'chromium' : normalizedBrowser} --profile ${profile}`
    );
  }

  try {
    copyProfileTree(sourceDir, runDir);
  } catch (err) {
    await cleanup();
    throw err;
  }

  return {
    browser: normalizedBrowser,
    profile,
    isGuest: false,
    sourceDir,
    runDir,
    cleanup,
  };
}
