#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  getProfilesRoot,
  listProfiles,
  normalizeBrowser,
} from './lib/profiles.mjs';
import { buildRunPlan, YOUTUBE_PRESETS, YOUTUBE_ROUTES } from './lib/youtube-matrix.mjs';
import { buildTwitchRunPlan, TWITCH_PRESETS, TWITCH_ROUTES } from './lib/twitch-matrix.mjs';
import { buildBilibiliRunPlan, BILIBILI_PRESETS, BILIBILI_ROUTES } from './lib/bilibili-matrix.mjs';
import { diffSessionSnapshots } from './lib/youtube-assertions.mjs';
import {
  launchLoginBrowser,
  resolveBrowserExecutable,
  runSessionRoutes,
  runWithConcurrency,
} from './lib/browser-driver.mjs';
import { writeMatrixReport } from './lib/report-html.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');

export const LOGIN_SITE_URLS = Object.freeze({
  youtube: 'https://www.youtube.com/',
  twitch: 'https://www.twitch.tv/',
  bilibili: 'https://www.bilibili.com/',
});

function splitCsv(raw) {
  return String(raw || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

function expandLoginSites(raw) {
  const sites = [];
  for (const token of splitCsv(raw)) {
    const key = token.toLowerCase();
    if (key === 'all') {
      sites.push(...Object.keys(LOGIN_SITE_URLS));
    } else if (Object.hasOwn(LOGIN_SITE_URLS, key)) {
      sites.push(key);
    } else {
      throw new Error(
        `Unsupported login site "${token}". Expected one of: ${Object.keys(LOGIN_SITE_URLS).join(', ')}, all`
      );
    }
  }
  return sites;
}

export function parseCliArgs(argv) {
  const args = [...argv];
  const command = args[0] && !args[0].startsWith('-') ? args.shift() : 'help';

  const explicitUrls = [];
  const requestedSites = [];

  const parsed = {
    command,
    browsers: null,
    profiles: null,
    routes: null,
    presets: null,
    sites: null,
    concurrency: 4,
    headed: false,
    screenshots: true,
    profilesDir: null,
    chromeBin: null,
    firefoxBin: null,
    url: LOGIN_SITE_URLS.youtube,
    urls: [LOGIN_SITE_URLS.youtube],
    watchUrl: null,
    channelUrl: null,
    videoUrl: null,
    reportsDir: path.join(REPO_ROOT, 'reports'),
  };

  for (let i = 0; i < args.length; i += 1) {
    const flag = args[i];
    const next = () => {
      if (i + 1 >= args.length) {
        throw new Error(`Missing value for ${flag}`);
      }
      i += 1;
      return args[i];
    };

    switch (flag) {
      case '--browser':
      case '--browsers':
        parsed.browsers = Array.from(new Set(splitCsv(next()).map(normalizeBrowser)));
        break;
      case '--profile':
      case '--profiles':
        parsed.profiles = splitCsv(next());
        break;
      case '--route':
      case '--routes':
        parsed.routes = splitCsv(next());
        break;
      case '--preset':
      case '--presets':
        parsed.presets = splitCsv(next());
        break;
      case '--site':
      case '--sites':
        requestedSites.push(...expandLoginSites(next()));
        break;
      case '--concurrency':
        parsed.concurrency = Math.max(1, Number.parseInt(next(), 10) || 1);
        break;
      case '--headed':
        parsed.headed = true;
        break;
      case '--headless':
        parsed.headed = false;
        break;
      case '--no-screenshots':
        parsed.screenshots = false;
        break;
      case '--profiles-dir':
        parsed.profilesDir = path.resolve(next());
        break;
      case '--chrome-bin':
      case '--chromium-bin':
        parsed.chromeBin = path.resolve(next());
        break;
      case '--firefox-bin':
        parsed.firefoxBin = path.resolve(next());
        break;
      case '--url':
        explicitUrls.push(next());
        break;
      case '--watch-url':
        parsed.watchUrl = next();
        break;
      case '--channel-url':
        parsed.channelUrl = next();
        break;
      case '--video-url':
        parsed.videoUrl = next();
        break;
      case '--reports-dir':
        parsed.reportsDir = path.resolve(next());
        break;
      case '-h':
      case '--help':
        parsed.command = 'help';
        break;
      default:
        throw new Error(`Unknown argument: ${flag}`);
    }
  }

  const dedupedSites = Array.from(new Set(requestedSites));
  if (dedupedSites.length > 0) {
    parsed.sites = dedupedSites;
  }

  const resolvedUrls = Array.from(
    new Set([...dedupedSites.map((site) => LOGIN_SITE_URLS[site]), ...explicitUrls])
  );
  if (resolvedUrls.length > 0) {
    parsed.urls = resolvedUrls;
    parsed.url = resolvedUrls[0];
  }

  return parsed;
}

function splitScopedFilters(rawFilters, targetSite) {
  if (!rawFilters || rawFilters.length === 0) return null;
  const matched = [];
  for (const token of rawFilters) {
    const colonIdx = token.indexOf(':');
    if (colonIdx !== -1) {
      const prefix = token.slice(0, colonIdx).toLowerCase();
      const value = token.slice(colonIdx + 1);
      if (prefix === targetSite && value) matched.push(value);
    } else {
      matched.push(token);
    }
  }
  return matched;
}

export function buildMultiSiteRunPlan({
  sites = ['youtube'],
  browsers,
  profilesByBrowser,
  routeFilter = null,
  presetFilter = null,
  watchUrl = null,
  channelUrl = null,
  videoUrl = null,
}) {
  const selectedSites = sites && sites.length > 0 ? Array.from(new Set(sites)) : ['youtube'];

  if (selectedSites.length === 1 && selectedSites[0] === 'youtube') {
    const ytRoutes = splitScopedFilters(routeFilter, 'youtube');
    const ytPresets = splitScopedFilters(presetFilter, 'youtube');
    return buildRunPlan({
      browsers,
      profilesByBrowser,
      routeFilter: ytRoutes && ytRoutes.length > 0 ? ytRoutes : routeFilter ? ['__none__'] : null,
      presetFilter: ytPresets && ytPresets.length > 0 ? ytPresets : presetFilter ? ['__none__'] : null,
      watchUrl,
    });
  }

  const sessions = [];
  for (const browser of browsers) {
    const profiles = profilesByBrowser[browser] || [];
    for (const profile of profiles) {
      sessions.push({ browser, profile });
    }
  }

  const siteSpecs = {
    youtube: {
      routes: YOUTUBE_ROUTES,
      presets: YOUTUBE_PRESETS,
      build: (rf, pf) => buildRunPlan({ browsers, profilesByBrowser, routeFilter: rf, presetFilter: pf, watchUrl }),
    },
    twitch: {
      routes: TWITCH_ROUTES,
      presets: TWITCH_PRESETS,
      build: (rf, pf) => buildTwitchRunPlan({ browsers, profilesByBrowser, routeFilter: rf, presetFilter: pf, channelUrl }),
    },
    bilibili: {
      routes: BILIBILI_ROUTES,
      presets: BILIBILI_PRESETS,
      build: (rf, pf) => buildBilibiliRunPlan({ browsers, profilesByBrowser, routeFilter: rf, presetFilter: pf, videoUrl }),
    },
  };

  for (const site of selectedSites) {
    if (!Object.hasOwn(siteSpecs, site)) {
      throw new Error(
        `Unsupported site "${site}". Expected one of: ${Object.keys(siteSpecs).join(', ')}`
      );
    }
  }

  if (routeFilter && routeFilter.length > 0) {
    for (const token of routeFilter) {
      const colonIdx = token.indexOf(':');
      const matched = selectedSites.some((site) => {
        const known = new Set(siteSpecs[site].routes.map((r) => r.id));
        if (colonIdx !== -1) {
          return token.slice(0, colonIdx).toLowerCase() === site && known.has(token.slice(colonIdx + 1));
        }
        return known.has(token);
      });
      if (!matched) {
        const available = selectedSites.flatMap((site) =>
          siteSpecs[site].routes.map((r) => `${site}:${r.id}`)
        );
        throw new Error(`Unknown route "${token}". Available routes: ${available.join(', ')}`);
      }
    }
  }

  if (presetFilter && presetFilter.length > 0) {
    for (const token of presetFilter) {
      const colonIdx = token.indexOf(':');
      const matched = selectedSites.some((site) => {
        const known = new Set(Object.keys(siteSpecs[site].presets));
        if (colonIdx !== -1) {
          return token.slice(0, colonIdx).toLowerCase() === site && known.has(token.slice(colonIdx + 1));
        }
        return known.has(token);
      });
      if (!matched) {
        const available = selectedSites.flatMap((site) =>
          Object.keys(siteSpecs[site].presets).map((p) => `${site}:${p}`)
        );
        throw new Error(`Unknown preset "${token}". Available presets: ${available.join(', ')}`);
      }
    }
  }

  const routes = [];
  for (const site of selectedSites) {
    const spec = siteSpecs[site];
    const knownRoutes = new Set(spec.routes.map((r) => r.id));
    const knownPresets = new Set(Object.keys(spec.presets));

    const scopedRoutes = splitScopedFilters(routeFilter, site);
    const matchingRoutes = scopedRoutes ? scopedRoutes.filter((r) => knownRoutes.has(r)) : null;
    if (routeFilter && routeFilter.length > 0 && (!matchingRoutes || matchingRoutes.length === 0)) {
      continue;
    }

    const scopedPresets = splitScopedFilters(presetFilter, site);
    const matchingPresets = scopedPresets ? scopedPresets.filter((p) => knownPresets.has(p)) : null;
    if (presetFilter && presetFilter.length > 0 && (!matchingPresets || matchingPresets.length === 0)) {
      continue;
    }

    const subPlan = spec.build(matchingRoutes, matchingPresets);
    for (const route of subPlan.routes) {
      routes.push({ ...route, site: route.site || site });
    }
  }

  return { sessions, routes };
}

function printHelp() {
  console.log(`ZenMode Multi-Session Browser Matrix

Usage:
  node scripts/live-matrix.mjs profiles [--profiles-dir <dir>]
  node scripts/live-matrix.mjs login --browser <chromium|firefox> --profile <name> [--site <youtube|twitch|bilibili|all>] [--url <url> ...]
  node scripts/live-matrix.mjs run [options]

Login options:
  --site <list>          Comma-separated: youtube,twitch,bilibili,all (default: youtube)
  --url <url>            Start URL to open (repeatable; overrides default YouTube URL)

Run options:
  --site <list>          Comma-separated: youtube,twitch,bilibili,all (default: youtube)
  --browser <list>       Comma-separated: chromium,firefox (chrome alias supported; default: chrome,firefox)
  --profile <list>       Comma-separated profile names (default: all saved profiles + guest)
  --route <list>         Route IDs (supports site:route prefix for multi-site; YouTube: ${YOUTUBE_ROUTES.map((r) => r.id).join(',')}; Twitch: ${TWITCH_ROUTES.map((r) => r.id).join(',')}; Bilibili: ${BILIBILI_ROUTES.map((r) => r.id).join(',')})
  --preset <list>        Preset IDs (supports site:preset prefix; YouTube: ${Object.keys(YOUTUBE_PRESETS).join(',')})
  --watch-url <url>      Override the default YouTube watch route URL
  --channel-url <url>    Override the auto-discovered Twitch live channel URL
  --video-url <url>      Override the auto-discovered Bilibili video URL
  --concurrency <n>      Max parallel browser sessions (default: 4)
  --headed               Show browser windows during test run (default: headless)
  --no-screenshots       Disable screenshot capture for faster runs
  --profiles-dir <dir>   Override profile storage root (default: ~/.cache/zenmode-test-profiles)
  --chromium-bin <path>  Override Chromium / Chrome for Testing executable (alias: --chrome-bin)
  --firefox-bin <path>   Override Firefox Developer Edition executable
  --reports-dir <dir>    Override report output root (default: ./reports)
`);
}

async function cmdProfiles(opts) {
  const root = getProfilesRoot(opts.profilesDir);
  console.log(`Profiles root: ${root}`);
  for (const browser of ['chrome', 'firefox']) {
    let binText = '(not found)';
    try {
      binText = resolveBrowserExecutable({
        browser,
        overrideBin: browser === 'chrome' ? opts.chromeBin : opts.firefoxBin,
      });
    } catch (err) {
      binText = `(unavailable: ${err.message})`;
    }
    const profiles = listProfiles({ rootDir: opts.profilesDir, browser });
    console.log(`\n[${browser}]`);
    console.log(`  binary:   ${binText}`);
    console.log(`  profiles: ${profiles.join(', ')}`);
  }
}

async function cmdLogin(opts) {
  const browser = opts.browsers?.[0];
  const profile = opts.profiles?.[0];
  if (!browser || !profile) {
    throw new Error(
      'login requires both --browser <chromium|firefox> and --profile <name>.\n' +
        'Example: node scripts/live-matrix.mjs login --browser chromium --profile free-user --site twitch'
    );
  }
  const normalizedBrowser = normalizeBrowser(browser);
  const startUrls = opts.urls && opts.urls.length > 0 ? opts.urls : [opts.url];
  console.log(`Launching clean ${normalizedBrowser} window for profile "${profile}"...`);
  console.log(`Opening: ${startUrls.join(', ')}`);
  console.log('Sign in manually, then close the browser window to save the session.');
  const res = await launchLoginBrowser({
    browser: normalizedBrowser,
    profile,
    rootDir: opts.profilesDir,
    startUrl: startUrls[0],
    startUrls,
    overrideBin: normalizedBrowser === 'chrome' ? opts.chromeBin : opts.firefoxBin,
  });
  if (res.exitCode !== 0) {
    throw new Error(
      `${normalizedBrowser} exited with code ${res.exitCode}. ` +
        `If running from a detached terminal, verify WAYLAND_DISPLAY / DISPLAY is available.`
    );
  }
  console.log(`Saved profile at ${res.profileDir}.`);
}

async function cmdRun(opts) {
  const browsers = opts.browsers && opts.browsers.length > 0 ? opts.browsers : ['chrome', 'firefox'];
  for (const b of browsers) normalizeBrowser(b);

  const profilesByBrowser = {};
  for (const b of browsers) {
    profilesByBrowser[b] =
      opts.profiles && opts.profiles.length > 0
        ? opts.profiles
        : listProfiles({ rootDir: opts.profilesDir, browser: b });
  }

  const sites = opts.sites && opts.sites.length > 0 ? opts.sites : ['youtube'];
  const plan = buildMultiSiteRunPlan({
    sites,
    browsers,
    profilesByBrowser,
    routeFilter: opts.routes,
    presetFilter: opts.presets,
    watchUrl: opts.watchUrl,
    channelUrl: opts.channelUrl,
    videoUrl: opts.videoUrl,
  });

  if (plan.sessions.length === 0) {
    throw new Error('No browser/profile sessions selected.');
  }
  if (plan.routes.length === 0) {
    throw new Error('No routes matched the given route/preset filters.');
  }

  const startedAt = new Date().toISOString();
  const stamp = startedAt.replace(/[:.]/g, '-');
  const runDir = path.join(opts.reportsDir, stamp);
  const screenshotsDir = opts.screenshots ? path.join(runDir, 'screenshots') : null;
  fs.mkdirSync(runDir, { recursive: true });

  console.log(
    `Running ${plan.sessions.length} session(s) across [${sites.join(', ')}] in parallel (concurrency=${opts.concurrency}): ` +
      plan.sessions.map((s) => `${s.browser}:${s.profile}`).join(', ')
  );
  console.log(
    `Routes: ${plan.routes.map((r) => `${r.site ? `${r.site}:` : ''}${r.id}[${r.presets.map((p) => p.id).join(',')}]`).join(' | ')}`
  );

  const sessionOutputs = await runWithConcurrency(
    plan.sessions,
    opts.concurrency,
    async (session) => {
      const overrideBin = session.browser === 'chrome' ? opts.chromeBin : opts.firefoxBin;
      try {
        return await runSessionRoutes({
          repoRoot: REPO_ROOT,
          browser: session.browser,
          profile: session.profile,
          routes: plan.routes,
          rootDir: opts.profilesDir,
          screenshotsDir,
          headless: !opts.headed,
          overrideBin,
          onProgress: ({ sessionKey, site, routeId, presetId }) => {
            const label = site && site !== 'youtube' ? `${site}:${routeId}` : routeId;
            console.log(`  [${sessionKey}] ${label} -> ${presetId}`);
          },
        });
      } catch (err) {
        return plan.routes.flatMap((route) =>
          route.presets.map((preset) => ({
            site: route.site || 'youtube',
            sessionKey: `${session.browser}:${session.profile}`,
            browser: session.browser,
            profile: session.profile,
            routeId: route.id,
            presetId: preset.id,
            status: 'fail',
            error: `Session startup failed: ${String(err?.stack || err)}`,
            checks: [],
            snapshot: null,
            screenshotRelPath: null,
          }))
        );
      }
    }
  );

  const cases = sessionOutputs.flat();
  const diffs = diffSessionSnapshots(cases);
  const report = writeMatrixReport({
    reportsRoot: opts.reportsDir,
    runDir,
    startedAt,
    sessions: plan.sessions,
    cases,
    diffs,
  });

  console.log('');
  console.log(`Summary: ${report.passCount}/${cases.length} passed, ${report.failCount} failed`);
  console.log(`Cross-session layout diffs: ${diffs.length}`);
  console.log(`HTML Report: ${report.htmlPath}`);
  console.log(`JSON Data:   ${report.jsonPath}`);

  if (report.failCount > 0) {
    process.exitCode = 1;
  }
}

async function main() {
  const opts = parseCliArgs(process.argv.slice(2));
  if (opts.command === 'help') {
    printHelp();
    return;
  }
  if (opts.command === 'profiles') {
    await cmdProfiles(opts);
    return;
  }
  if (opts.command === 'login') {
    await cmdLogin(opts);
    return;
  }
  if (opts.command === 'run') {
    await cmdRun(opts);
    return;
  }
  throw new Error(`Unknown command "${opts.command}". Run with --help for usage.`);
}

const isMain =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  main().catch((err) => {
    console.error(err?.message || err);
    process.exit(1);
  });
}
