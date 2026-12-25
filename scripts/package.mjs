#!/usr/bin/env node
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  normalizeTarget,
  packageExtension,
  SUPPORTED_TARGETS,
} from './lib/package-extension.mjs';
import { generateReleaseNotes, isGitRepo } from './lib/release-notes.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_REPO_ROOT = path.resolve(__dirname, '..');

function splitCsv(raw) {
  return String(raw || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export function parseCliArgs(argv) {
  const args = [...argv];
  const parsed = {
    repoRoot: DEFAULT_REPO_ROOT,
    outDir: null,
    targets: [...SUPPORTED_TARGETS],
    version: null,
    bump: null,
    writeManifest: true,
    firefoxExt: 'zip',
    releaseNotes: true,
    from: null,
    help: false,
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
      case '--target':
      case '--targets':
      case '--browser':
      case '--browsers':
        parsed.targets = Array.from(new Set(splitCsv(next()).map(normalizeTarget)));
        break;
      case '--version':
      case '-v':
        parsed.version = next();
        break;
      case '--bump':
        parsed.bump = next();
        break;
      case '--no-write-manifest':
        parsed.writeManifest = false;
        break;
      case '--out-dir':
      case '-o':
        parsed.outDir = path.resolve(next());
        break;
      case '--repo-root':
        parsed.repoRoot = path.resolve(next());
        break;
      case '--firefox-ext':
        parsed.firefoxExt = next().toLowerCase();
        break;
      case '--from':
        parsed.from = next();
        break;
      case '--no-release-notes':
        parsed.releaseNotes = false;
        break;
      case '--help':
      case '-h':
        parsed.help = true;
        break;
      default:
        throw new Error(`Unknown option: ${flag}`);
    }
  }

  if (!parsed.outDir) {
    parsed.outDir = path.join(parsed.repoRoot, 'dist');
  }

  return parsed;
}

function formatHelp() {
  return `ZenMode Extension Packager (Chrome & Firefox)

Usage:
  node scripts/package.mjs [options]

Options:
  --target, --browser <list>  Comma-separated targets: chrome, firefox (default: chrome,firefox)
  --version, -v <ver>         Set explicit version (e.g. 2.1 or 2.1.0) and update manifest.json
  --bump <major|minor|patch>  Increment version from manifest.json and update manifest.json
  --no-write-manifest         Use --version/--bump in packages without modifying manifest.json
  --firefox-ext <zip|xpi>     Output extension for Firefox package (default: zip)
  --from <ref>                Base git tag/ref for release notes (default: auto-detect previous tag)
  --no-release-notes          Skip generating dist/release-notes-v<ver>.md
  --out-dir, -o <dir>         Output directory (default: ./dist)
  --help, -h                  Show this help message

Examples:
  node scripts/package.mjs                       # Package current manifest version + release notes
  node scripts/package.mjs --bump minor          # Bump 2.0 -> 2.1 in manifest.json and package both
  node scripts/package.mjs --version 2.1         # Set version 2.1 in manifest.json and package both
  node scripts/package.mjs --target firefox --firefox-ext xpi
`;
}

function formatKb(bytes) {
  return `${(bytes / 1024).toFixed(1)} KB`;
}

export function main(argv = process.argv.slice(2)) {
  const options = parseCliArgs(argv);
  if (options.help) {
    process.stdout.write(formatHelp());
    return 0;
  }

  const result = packageExtension({
    repoRoot: options.repoRoot,
    outDir: options.outDir,
    targets: options.targets,
    version: options.version,
    bump: options.bump,
    writeManifest: options.writeManifest,
    firefoxExt: options.firefoxExt,
  });

  const versionLine =
    result.previousVersion === result.version
      ? `Version: ${result.version}`
      : `Version: ${result.previousVersion} -> ${result.version}${result.manifestUpdated ? ' (manifest.json updated)' : ' (manifest.json unchanged)'}`;

  console.log(`ZenMode packaged successfully`);
  console.log(versionLine);
  for (const artifact of result.artifacts) {
    const relPath = path.relative(process.cwd(), artifact.filePath) || artifact.filePath;
    console.log(
      `  [${artifact.target}] ${relPath} (${artifact.fileCount} files, ${formatKb(artifact.sizeBytes)}, sha256:${artifact.sha256.slice(0, 12)})`
    );
  }

  if (options.releaseNotes && isGitRepo(options.repoRoot)) {
    const notes = generateReleaseNotes({
      repoRoot: options.repoRoot,
      outDir: options.outDir,
      from: options.from,
      version: result.version,
      writeFile: true,
    });
    const relNotesPath = path.relative(process.cwd(), notes.filePath) || notes.filePath;
    const rangeLabel = notes.fromRef ? `${notes.fromRef}..v${notes.version}` : `v${notes.version}`;
    console.log(
      `  [notes] ${relNotesPath} (${rangeLabel}, ${notes.commitCount} commits, +${notes.addedOptionCount} UI options)`
    );
  }

  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  try {
    process.exitCode = main();
  } catch (err) {
    console.error(`Error: ${err.message}`);
    process.exitCode = 1;
  }
}
