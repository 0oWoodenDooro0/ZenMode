import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import { writeZipFile } from './zip.mjs';

export const SUPPORTED_TARGETS = ['chrome', 'firefox'];
export const EXTENSION_ASSET_PATHS = ['core', 'sites', 'popup', 'icons', 'LICENSE'];
const IGNORED_BASENAMES = new Set(['.DS_Store', 'Thumbs.db', 'desktop.ini']);

// Files that are only ever allowed to exist inside the ephemeral test extension
// copy and must never be packaged into a production extension.
export const FORBIDDEN_PRODUCTION_BASENAMES = new Set(['zm-test-bridge.js']);

export function normalizeTarget(raw) {
  const value = String(raw || '')
    .trim()
    .toLowerCase();
  if (value === 'chrome' || value === 'chromium') return 'chrome';
  if (value === 'firefox' || value === 'gecko') return 'firefox';
  throw new Error(`Unsupported target "${raw}". Expected one of: chrome, firefox`);
}

export function validateVersion(rawVersion) {
  if (typeof rawVersion !== 'string' || rawVersion.trim() !== rawVersion || rawVersion.length === 0) {
    throw new Error(`Invalid extension version "${rawVersion}". Expected 1-4 dot-separated integers (e.g. 2.1 or 2.1.0).`);
  }
  const segments = rawVersion.split('.');
  if (segments.length < 1 || segments.length > 4) {
    throw new Error(`Invalid extension version "${rawVersion}". Chrome and Firefox require 1-4 dot-separated integers.`);
  }

  let hasNonZero = false;
  for (const segment of segments) {
    if (!/^(0|[1-9]\d*)$/.test(segment)) {
      throw new Error(`Invalid extension version "${rawVersion}". Segments must be integers without leading zeros.`);
    }
    const num = Number.parseInt(segment, 10);
    if (num > 65535) {
      throw new Error(`Invalid extension version "${rawVersion}". Each segment must be <= 65535.`);
    }
    if (num > 0) hasNonZero = true;
  }

  if (!hasNonZero) {
    throw new Error(`Invalid extension version "${rawVersion}". Version cannot be all zeros.`);
  }

  return rawVersion;
}

export function bumpVersion(currentVersion, kind) {
  validateVersion(currentVersion);
  const parts = currentVersion.split('.').map((p) => Number.parseInt(p, 10));
  const normalizedKind = String(kind || '')
    .trim()
    .toLowerCase();

  let nextParts;
  if (normalizedKind === 'major') {
    const len = Math.max(2, parts.length);
    nextParts = [parts[0] + 1, ...new Array(len - 1).fill(0)];
  } else if (normalizedKind === 'minor') {
    const major = parts[0] || 0;
    const minor = (parts[1] || 0) + 1;
    nextParts = parts.length >= 3 ? [major, minor, ...new Array(parts.length - 2).fill(0)] : [major, minor];
  } else if (normalizedKind === 'patch') {
    const major = parts[0] || 0;
    const minor = parts[1] || 0;
    const patch = (parts[2] || 0) + 1;
    nextParts = parts.length >= 4 ? [major, minor, patch, ...new Array(parts.length - 3).fill(0)] : [major, minor, patch];
  } else {
    throw new Error(`Invalid bump type "${kind}". Expected one of: major, minor, patch`);
  }

  return validateVersion(nextParts.join('.'));
}

export function buildTargetManifest(baseManifest, { target, version }) {
  const normalizedTarget = normalizeTarget(target);
  const validatedVersion = validateVersion(version);
  const manifest = structuredClone(baseManifest);
  manifest.version = validatedVersion;

  if (normalizedTarget === 'chrome') {
    delete manifest.browser_specific_settings;
  } else if (normalizedTarget === 'firefox') {
    const geckoId = manifest.browser_specific_settings?.gecko?.id;
    if (typeof geckoId !== 'string' || geckoId.trim().length === 0) {
      throw new Error('Firefox manifest requires browser_specific_settings.gecko.id');
    }
  }

  return manifest;
}

function collectFilesRecursive(rootDir, relPath, out) {
  const fullPath = path.join(rootDir, relPath);
  if (!fs.existsSync(fullPath)) return;

  const stat = fs.statSync(fullPath);
  if (stat.isFile()) {
    const baseName = path.basename(fullPath);
    if (IGNORED_BASENAMES.has(baseName) || baseName.endsWith('.swp') || baseName.endsWith('~')) {
      return;
    }
    const zipName = relPath.split(path.sep).join('/');
    out.push({
      name: zipName,
      data: fs.readFileSync(fullPath),
      mtime: stat.mtime,
    });
    return;
  }

  if (stat.isDirectory()) {
    const entries = fs.readdirSync(fullPath).sort();
    for (const entry of entries) {
      if (IGNORED_BASENAMES.has(entry) || entry.startsWith('.')) {
        continue;
      }
      collectFilesRecursive(rootDir, path.join(relPath, entry), out);
    }
  }
}

function getManifestReferencedPaths(manifest) {
  const refs = new Set();

  if (manifest.action?.default_popup) {
    refs.add(manifest.action.default_popup);
  }
  if (manifest.action?.default_icon) {
    const icon = manifest.action.default_icon;
    if (typeof icon === 'string') refs.add(icon);
    else if (typeof icon === 'object') {
      for (const p of Object.values(icon)) {
        if (typeof p === 'string') refs.add(p);
      }
    }
  }
  if (manifest.icons && typeof manifest.icons === 'object') {
    for (const p of Object.values(manifest.icons)) {
      if (typeof p === 'string') refs.add(p);
    }
  }
  if (manifest.background?.service_worker) {
    refs.add(manifest.background.service_worker);
  }
  for (const script of manifest.background?.scripts || []) {
    if (typeof script === 'string') refs.add(script);
  }
  for (const cs of manifest.content_scripts || []) {
    for (const p of [...(cs.js || []), ...(cs.css || [])]) {
      if (typeof p === 'string') refs.add(p);
    }
  }

  return Array.from(refs);
}

export function packageExtension({
  repoRoot,
  outDir = path.join(repoRoot, 'dist'),
  targets = SUPPORTED_TARGETS,
  version = null,
  bump = null,
  writeManifest = true,
  firefoxExt = 'zip',
} = {}) {
  if (!repoRoot) {
    throw new Error('repoRoot is required');
  }
  const hasVersion = version !== null && version !== undefined;
  const hasBump = bump !== null && bump !== undefined;
  if (hasVersion && hasBump) {
    throw new Error('Cannot use both --version and --bump at the same time.');
  }

  const normalizedFirefoxExt = String(firefoxExt || 'zip')
    .trim()
    .toLowerCase();
  if (normalizedFirefoxExt !== 'zip' && normalizedFirefoxExt !== 'xpi') {
    throw new Error(`Invalid firefoxExt "${firefoxExt}". Expected "zip" or "xpi".`);
  }

  const normalizedTargets = Array.from(new Set(targets.map(normalizeTarget)));
  if (normalizedTargets.length === 0) {
    throw new Error('At least one target (chrome or firefox) is required.');
  }

  const manifestPath = path.join(repoRoot, 'manifest.json');
  if (!fs.existsSync(manifestPath)) {
    throw new Error(`manifest.json not found at ${manifestPath}`);
  }

  const baseManifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

  // Guardrail: the ephemeral test bridge must never ship in a production package.
  for (const forbiddenBasename of FORBIDDEN_PRODUCTION_BASENAMES) {
    const forbiddenRootPath = path.join(repoRoot, forbiddenBasename);
    if (fs.existsSync(forbiddenRootPath)) {
      throw new Error(
        `Refusing to package: test-only file "${forbiddenBasename}" found at repo root (${forbiddenRootPath}). It must stay out of tracked repositories.`
      );
    }
  }
  for (const ref of getManifestReferencedPaths(baseManifest)) {
    const normalizedRef = ref.replaceAll('\\', '/');
    if (FORBIDDEN_PRODUCTION_BASENAMES.has(path.posix.basename(normalizedRef))) {
      throw new Error(
        `Refusing to package: manifest.json references forbidden production file "${normalizedRef}".`
      );
    }
  }
  const previousVersion = validateVersion(baseManifest.version);

  let nextVersion = previousVersion;
  if (hasVersion) {
    nextVersion = validateVersion(version);
  } else if (hasBump) {
    nextVersion = bumpVersion(previousVersion, bump);
  }

  // Collect shared asset files
  const assetEntries = [];
  for (const relPath of EXTENSION_ASSET_PATHS) {
    collectFilesRecursive(repoRoot, relPath, assetEntries);
  }
  for (const entry of assetEntries) {
    if (FORBIDDEN_PRODUCTION_BASENAMES.has(path.posix.basename(entry.name))) {
      throw new Error(
        `Refusing to package: forbidden test-only file "${entry.name}" would be included in the archive.`
      );
    }
  }
  const assetNames = new Set(assetEntries.map((entry) => entry.name));

  // Build and validate all target manifests before mutating disk state
  const targetPlans = normalizedTargets.map((target) => {
    const manifest = buildTargetManifest(baseManifest, { target, version: nextVersion });
    for (const ref of getManifestReferencedPaths(manifest)) {
      const normalizedRef = ref.replaceAll('\\', '/');
      if (!assetNames.has(normalizedRef)) {
        throw new Error(`Missing manifest-referenced file for ${target}: ${normalizedRef}`);
      }
    }
    const ext = target === 'firefox' ? normalizedFirefoxExt : 'zip';
    const fileName = `zenmode-${target}-v${nextVersion}.${ext}`;
    return {
      target,
      manifest,
      fileName,
      filePath: path.join(outDir, fileName),
    };
  });

  const artifacts = targetPlans.map((plan) => {
    const manifestBytes = Buffer.from(JSON.stringify(plan.manifest, null, 2) + '\n', 'utf8');
    const entries = [
      { name: 'manifest.json', data: manifestBytes },
      ...assetEntries,
    ];
    const zipBuffer = writeZipFile(plan.filePath, entries);
    const sha256 = crypto.createHash('sha256').update(zipBuffer).digest('hex');

    return {
      target: plan.target,
      version: nextVersion,
      fileName: plan.fileName,
      filePath: plan.filePath,
      fileCount: entries.length,
      sizeBytes: zipBuffer.length,
      sha256,
    };
  });

  // Update repo manifest.json only after all archives are written successfully
  let manifestUpdated = false;
  if (writeManifest && nextVersion !== previousVersion) {
    const updatedSourceManifest = structuredClone(baseManifest);
    updatedSourceManifest.version = nextVersion;
    fs.writeFileSync(manifestPath, JSON.stringify(updatedSourceManifest, null, 2) + '\n', 'utf8');
    manifestUpdated = true;
  }

  return {
    previousVersion,
    version: nextVersion,
    manifestUpdated,
    artifacts,
  };
}
