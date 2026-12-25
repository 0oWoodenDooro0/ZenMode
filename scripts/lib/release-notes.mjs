import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const SITE_LABELS = {
  youtube: 'YouTube',
  twitch: 'Twitch',
  bilibili: 'Bilibili',
};

const SCOPE_LABELS = {
  ...SITE_LABELS,
  packaging: 'Packaging',
  ci: 'CI',
  popup: 'Popup',
  core: 'Core',
  debug: 'Debug',
  docs: 'Docs',
};

export function parseGitHubRepoUrl(remoteUrl) {
  const raw = String(remoteUrl || '').trim();
  if (!raw) return null;

  const sshMatch = raw.match(/^git@github\.com:([^/]+\/[^/]+?)(?:\.git)?$/);
  if (sshMatch) {
    return `https://github.com/${sshMatch[1]}`;
  }

  const httpsMatch = raw.match(/^https?:\/\/github\.com\/([^/]+\/[^/]+?)(?:\.git)?\/?$/);
  if (httpsMatch) {
    return `https://github.com/${httpsMatch[1]}`;
  }

  return null;
}

function parseVersionTag(tag) {
  const match = String(tag || '').trim().match(/^v?(\d+(?:\.\d+)*)$/);
  if (!match) return null;
  return match[1].split('.').map((n) => Number.parseInt(n, 10));
}

function compareVersionParts(a, b) {
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i += 1) {
    const av = a[i] || 0;
    const bv = b[i] || 0;
    if (av !== bv) return av - bv;
  }
  return 0;
}

export function resolvePreviousTag(tags, targetVersion) {
  const targetParts = parseVersionTag(targetVersion);
  if (!targetParts) return null;

  const candidates = [];
  for (const tag of tags || []) {
    const parts = parseVersionTag(tag);
    if (!parts) continue;
    if (compareVersionParts(parts, targetParts) < 0) {
      candidates.push({ tag: String(tag).trim(), parts });
    }
  }

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => compareVersionParts(b.parts, a.parts));
  return candidates[0].tag;
}

export function extractSiteOptions(popupJsSource) {
  const source = String(popupJsSource || '');
  const startMatch = source.match(/\bconst\s+siteConfig\s*=\s*\[/);
  if (!startMatch) return [];

  // Extract balanced [...] block for siteConfig without executing code
  let depth = 0;
  let inQuote = null;
  let escaped = false;
  let endIndex = -1;
  const arrayStart = startMatch.index + startMatch[0].length - 1;
  for (let i = arrayStart; i < source.length; i += 1) {
    const ch = source[i];
    if (inQuote) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === inQuote) {
        inQuote = null;
      }
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      inQuote = ch;
    } else if (ch === '[') {
      depth += 1;
    } else if (ch === ']') {
      depth -= 1;
      if (depth === 0) {
        endIndex = i + 1;
        break;
      }
    }
  }
  const block = endIndex > arrayStart ? source.slice(arrayStart, endIndex) : source.slice(arrayStart);

  const results = [];
  let currentSiteKey = null;
  let currentCategory = null;
  let pendingId = null;

  // Tokenize structural markers across single-line or multi-line formatting
  const tokenRegex =
    /\b(siteKey|name|id|label)\s*:\s*(?:"([^"]*)"|'([^']*)')/g;
  let match;
  while ((match = tokenRegex.exec(block)) !== null) {
    const key = match[1];
    const value = match[2] ?? match[3] ?? '';
    if (key === 'siteKey') {
      currentSiteKey = value;
      currentCategory = null;
      pendingId = null;
    } else if (key === 'name') {
      currentCategory = value;
      pendingId = null;
    } else if (key === 'id') {
      pendingId = value;
    } else if (key === 'label' && pendingId && currentSiteKey && currentCategory) {
      results.push({
        siteKey: currentSiteKey,
        category: currentCategory,
        id: pendingId,
        label: value,
      });
      pendingId = null;
    }
  }

  return results;
}

function capitalizeFirst(str) {
  if (!str) return str;
  return str.charAt(0).toUpperCase() + str.slice(1);
}

function parseConventionalSubject(subject) {
  const trimmed = String(subject || '').trim();
  const match = trimmed.match(/^([a-z]+)(?:\(([^)]+)\))?!?:\s*(.+)$/i);
  if (!match) {
    return { type: 'other', scope: null, description: trimmed };
  }
  return {
    type: match[1].toLowerCase(),
    scope: match[2] ? match[2].trim() : null,
    description: match[3].trim(),
  };
}

function formatCommitBullet(commit) {
  const parsed = parseConventionalSubject(commit.subject);
  const desc = capitalizeFirst(parsed.description);
  if (parsed.scope) {
    const scopeLabel = SCOPE_LABELS[parsed.scope.toLowerCase()] || parsed.scope;
    return `- **${scopeLabel}**: ${desc}`;
  }
  return `- ${desc}`;
}

export function formatReleaseNotes({
  version,
  fromRef = null,
  toRef = null,
  commits = [],
  addedOptions = [],
  repoUrl = null,
} = {}) {
  const normalizedVersion = String(version || '').replace(/^v/, '');
  const versionTag = `v${normalizedVersion}`;
  const effectiveToRef = toRef || versionTag;

  const sections = {
    features: [],
    fixes: [],
    improvements: [],
    maintenance: [],
  };

  for (const commit of commits) {
    const parsed = parseConventionalSubject(commit.subject);
    if (parsed.type === 'feat') {
      sections.features.push(commit);
    } else if (parsed.type === 'fix') {
      sections.fixes.push(commit);
    } else if (parsed.type === 'perf' || parsed.type === 'refactor') {
      sections.improvements.push(commit);
    } else {
      sections.maintenance.push(commit);
    }
  }

  const lines = [`# ZenMode ${versionTag}`];
  if (fromRef) {
    lines.push('', `Release notes for \`${fromRef}\` → \`${versionTag}\`.`);
  }

  if (sections.features.length > 0 || addedOptions.length > 0) {
    lines.push('', '## 🎉 New Features', '');
    for (const commit of sections.features) {
      lines.push(formatCommitBullet(commit));
    }

    if (addedOptions.length > 0) {
      if (sections.features.length > 0) lines.push('');
      lines.push(`### New UI Options (+${addedOptions.length})`, '');
      const grouped = new Map();
      for (const opt of addedOptions) {
        const siteLabel = SITE_LABELS[opt.siteKey] || capitalizeFirst(opt.siteKey);
        const key = `${siteLabel} — ${opt.category}`;
        if (!grouped.has(key)) grouped.set(key, []);
        grouped.get(key).push(opt.label);
      }
      for (const [group, labels] of grouped.entries()) {
        lines.push(`- **${group}**: ${labels.join(', ')}`);
      }
    }
  }

  if (sections.fixes.length > 0) {
    lines.push('', '## 🐛 Bug Fixes', '');
    for (const commit of sections.fixes) {
      lines.push(formatCommitBullet(commit));
    }
  }

  if (sections.improvements.length > 0) {
    lines.push('', '## ✨ Improvements', '');
    for (const commit of sections.improvements) {
      lines.push(formatCommitBullet(commit));
    }
  }

  if (sections.maintenance.length > 0) {
    lines.push('', '## 🔧 Maintenance & Tooling', '');
    for (const commit of sections.maintenance) {
      lines.push(formatCommitBullet(commit));
    }
  }

  if (
    sections.features.length === 0 &&
    sections.fixes.length === 0 &&
    sections.improvements.length === 0 &&
    sections.maintenance.length === 0 &&
    addedOptions.length === 0
  ) {
    lines.push('', '_No user-facing changes recorded in this range._');
  }

  if (repoUrl && fromRef) {
    lines.push('', `**Full Changelog**: ${repoUrl}/compare/${fromRef}...${effectiveToRef}`);
  }

  return lines.join('\n') + '\n';
}

function runGit(repoRoot, args, { allowFail = false } = {}) {
  try {
    return execFileSync('git', args, {
      cwd: repoRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
  } catch (err) {
    if (allowFail) return null;
    const stderr = err.stderr ? String(err.stderr).trim() : err.message;
    throw new Error(`git ${args.join(' ')} failed: ${stderr}`);
  }
}

export function isGitRepo(repoRoot) {
  if (!repoRoot || !fs.existsSync(repoRoot)) return false;
  return runGit(repoRoot, ['rev-parse', '--is-inside-work-tree'], { allowFail: true }) === 'true';
}

function readPopupSourceAtRef(repoRoot, ref) {
  if (!ref) return '';
  const fromGit = runGit(repoRoot, ['show', `${ref}:popup/popup.js`], { allowFail: true });
  if (fromGit !== null) return fromGit;
  if (ref === 'HEAD') {
    const localPath = path.join(repoRoot, 'popup', 'popup.js');
    if (fs.existsSync(localPath)) {
      return fs.readFileSync(localPath, 'utf8');
    }
  }
  return '';
}

function getNetChangedFiles(repoRoot, fromRef, toRef) {
  if (!fromRef) return null;
  const raw = runGit(repoRoot, ['diff', '--name-only', `${fromRef}..${toRef}`], { allowFail: true });
  if (raw === null) return null;
  return new Set(raw.split(/\r?\n/).filter(Boolean));
}

function listCommits(repoRoot, fromRef, toRef) {
  const revSpec = fromRef ? `${fromRef}..${toRef}` : toRef;
  const raw = runGit(repoRoot, [
    'log',
    '--first-parent',
    '--name-only',
    '--format=%x1e%H%x1f%s',
    revSpec,
  ]);
  if (!raw) return [];

  const netChangedFiles = getNetChangedFiles(repoRoot, fromRef, toRef);
  const commits = [];

  for (const record of raw.split('\x1e')) {
    const trimmed = record.trim();
    if (!trimmed) continue;
    const lines = trimmed.split(/\r?\n/);
    const header = lines[0] || '';
    const [hash, subject] = header.split('\x1f');
    if (!hash || !subject) continue;

    if (netChangedFiles !== null) {
      const files = lines
        .slice(1)
        .map((f) => f.trim())
        .filter(Boolean);
      if (files.length > 0 && !files.some((f) => netChangedFiles.has(f))) {
        continue;
      }
    }

    commits.push({ hash, subject });
  }

  return commits;
}

export function generateReleaseNotes({
  repoRoot,
  outDir = null,
  outFile = null,
  from = null,
  to = null,
  version = null,
  writeFile = true,
} = {}) {
  if (!repoRoot) {
    throw new Error('repoRoot is required');
  }
  if (!isGitRepo(repoRoot)) {
    throw new Error(`Not a git repository: ${repoRoot}`);
  }

  let resolvedVersion = version ? String(version).trim().replace(/^v/, '') : null;
  if (!resolvedVersion) {
    const manifestPath = path.join(repoRoot, 'manifest.json');
    if (!fs.existsSync(manifestPath)) {
      throw new Error(`manifest.json not found at ${manifestPath}`);
    }
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    resolvedVersion = String(manifest.version || '').trim().replace(/^v/, '');
  }
  if (!resolvedVersion) {
    throw new Error('Unable to determine release version');
  }

  const tagsRaw = runGit(repoRoot, ['tag', '--list'], { allowFail: true }) || '';
  const tags = tagsRaw.split(/\r?\n/).filter(Boolean);
  const tagSet = new Set(tags);

  const fromRef = from ? String(from).trim() : resolvePreviousTag(tags, resolvedVersion);
  const versionTag = `v${resolvedVersion}`;
  const toRef = to ? String(to).trim() : tagSet.has(versionTag) ? versionTag : 'HEAD';
  const compareToRef = to && to !== 'HEAD' ? String(to).trim() : versionTag;

  const commits = listCommits(repoRoot, fromRef, toRef);

  const prevOptions = fromRef ? extractSiteOptions(readPopupSourceAtRef(repoRoot, fromRef)) : [];
  const nextOptions = extractSiteOptions(readPopupSourceAtRef(repoRoot, toRef));
  const prevKeySet = new Set(prevOptions.map((o) => `${o.siteKey}:${o.category}:${o.id}`));
  const addedOptions = nextOptions.filter(
    (o) => !prevKeySet.has(`${o.siteKey}:${o.category}:${o.id}`)
  );

  const remoteUrl = runGit(repoRoot, ['remote', 'get-url', 'origin'], { allowFail: true });
  const repoUrl = parseGitHubRepoUrl(remoteUrl);

  const markdown = formatReleaseNotes({
    version: resolvedVersion,
    fromRef,
    toRef: compareToRef,
    commits,
    addedOptions,
    repoUrl,
  });

  let writtenPath = null;
  if (writeFile) {
    const targetDir = outDir ? path.resolve(outDir) : path.join(repoRoot, 'dist');
    writtenPath = outFile
      ? path.resolve(outFile)
      : path.join(targetDir, `release-notes-v${resolvedVersion}.md`);
    fs.mkdirSync(path.dirname(writtenPath), { recursive: true });
    fs.writeFileSync(writtenPath, markdown, 'utf8');
  }

  return {
    version: resolvedVersion,
    fromRef,
    toRef,
    filePath: writtenPath,
    markdown,
    commitCount: commits.length,
    addedOptionCount: addedOptions.length,
  };
}
