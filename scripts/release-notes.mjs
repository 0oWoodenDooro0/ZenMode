#!/usr/bin/env node
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { generateReleaseNotes } from './lib/release-notes.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_REPO_ROOT = path.resolve(__dirname, '..');

export function parseCliArgs(argv) {
  const args = [...argv];
  const parsed = {
    repoRoot: DEFAULT_REPO_ROOT,
    outDir: null,
    outFile: null,
    from: null,
    to: null,
    version: null,
    stdout: false,
    writeFile: true,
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
      case '--from':
        parsed.from = next();
        break;
      case '--to':
        parsed.to = next();
        break;
      case '--version':
      case '-v':
        parsed.version = next();
        break;
      case '--out-dir':
      case '-o':
        parsed.outDir = path.resolve(next());
        break;
      case '--out':
        parsed.outFile = path.resolve(next());
        break;
      case '--repo-root':
        parsed.repoRoot = path.resolve(next());
        break;
      case '--stdout':
        parsed.stdout = true;
        break;
      case '--no-write':
        parsed.writeFile = false;
        break;
      case '--help':
      case '-h':
        parsed.help = true;
        break;
      default:
        throw new Error(`Unknown option: ${flag}`);
    }
  }

  if (!parsed.outDir && !parsed.outFile) {
    parsed.outDir = path.join(parsed.repoRoot, 'dist');
  }

  return parsed;
}

function formatHelp() {
  return `ZenMode Release Notes Generator

Usage:
  node scripts/release-notes.mjs [options]

Options:
  --from <ref>          Base git tag/ref (default: latest tag older than target version)
  --to <ref>            Target git ref (default: v<version> tag if present, else HEAD)
  --version, -v <ver>   Release version label (default: manifest.json version)
  --out-dir, -o <dir>   Output directory for release-notes-v<ver>.md (default: ./dist)
  --out <file>          Explicit output Markdown file path
  --stdout              Print only the generated Markdown to stdout
  --no-write            Do not write a file to disk
  --help, -h            Show this help message

Examples:
  node scripts/release-notes.mjs
  node scripts/release-notes.mjs --from v2.0 --version 2.1
  node scripts/release-notes.mjs --stdout --no-write
`;
}

export function main(argv = process.argv.slice(2)) {
  const options = parseCliArgs(argv);
  if (options.help) {
    process.stdout.write(formatHelp());
    return 0;
  }

  const result = generateReleaseNotes({
    repoRoot: options.repoRoot,
    outDir: options.outDir,
    outFile: options.outFile,
    from: options.from,
    to: options.to,
    version: options.version,
    writeFile: options.writeFile,
  });

  if (options.stdout) {
    process.stdout.write(result.markdown);
    return 0;
  }

  const rangeLabel = result.fromRef ? `${result.fromRef}..v${result.version}` : `v${result.version}`;
  if (result.filePath) {
    const relPath = path.relative(process.cwd(), result.filePath) || result.filePath;
    console.log(
      `Release notes generated: ${relPath} (${rangeLabel}, ${result.commitCount} commits, +${result.addedOptionCount} UI options)\n`
    );
  }
  process.stdout.write(result.markdown);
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
