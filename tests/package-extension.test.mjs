import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';

import { createZipBuffer, writeZipFile } from '../scripts/lib/zip.mjs';
import {
  buildTargetManifest,
  bumpVersion,
  packageExtension,
  validateVersion,
} from '../scripts/lib/package-extension.mjs';
import { parseCliArgs } from '../scripts/package.mjs';

function makeTempDir(prefix = 'zenmode-pkg-test-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

describe('zip archive builder', () => {
  it('writes a valid ZIP archive verified by unzip with exact text and binary round-trip', () => {
    const tmpDir = makeTempDir();
    try {
      const zipPath = path.join(tmpDir, 'sample.zip');
      const pngBytes = fs.readFileSync(path.resolve('icons/icon512.png'));
      const manifestText = JSON.stringify({ name: 'ZenMode', version: '2.1' }, null, 2) + '\n';

      writeZipFile(zipPath, [
        { name: 'manifest.json', data: Buffer.from(manifestText, 'utf8') },
        { name: 'icons/icon512.png', data: pngBytes },
        { name: 'empty.txt', data: Buffer.alloc(0) },
      ]);

      // Verify ZIP structural & CRC integrity using system unzip
      const testOut = execFileSync('unzip', ['-t', zipPath], { encoding: 'utf8' });
      assert.match(testOut, /No errors detected/);

      // Verify exact contents round-trip
      const extractedManifest = execFileSync('unzip', ['-p', zipPath, 'manifest.json'], {
        encoding: 'utf8',
      });
      assert.equal(extractedManifest, manifestText);

      const extractedPng = execFileSync('unzip', ['-p', zipPath, 'icons/icon512.png']);
      assert.equal(Buffer.compare(extractedPng, pngBytes), 0);

      const extractedEmpty = execFileSync('unzip', ['-p', zipPath, 'empty.txt']);
      assert.equal(extractedEmpty.length, 0);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('rejects unsafe or duplicate entry paths', () => {
    assert.throws(
      () => createZipBuffer([{ name: '../escape.txt', data: Buffer.from('x') }]),
      /invalid|unsafe/i
    );
    assert.throws(
      () =>
        createZipBuffer([
          { name: 'a.txt', data: Buffer.from('1') },
          { name: 'a.txt', data: Buffer.from('2') },
        ]),
      /duplicate/i
    );
  });
});

describe('version validation and bumping', () => {
  it('accepts valid Chrome & Firefox MV3 versions and rejects invalid ones', () => {
    for (const valid of ['1', '2.0', '2.1', '2.1.0', '2.1.0.1', '0.1', '65535.0']) {
      assert.equal(validateVersion(valid), valid);
    }

    for (const invalid of ['', '0', '0.0', '0.0.0', '2.01', '2.1.0-beta.1', '1.2.3.4.5', '2.65536', 'v2.1']) {
      assert.throws(() => validateVersion(invalid), /version/i, `expected ${invalid} to fail`);
    }
  });

  it('bumps major, minor, and patch versions cleanly while preserving 2-part vs 3-part format', () => {
    assert.equal(bumpVersion('2.0', 'minor'), '2.1');
    assert.equal(bumpVersion('2.0', 'major'), '3.0');
    assert.equal(bumpVersion('2.0', 'patch'), '2.0.1');

    assert.equal(bumpVersion('2.1.3', 'patch'), '2.1.4');
    assert.equal(bumpVersion('2.1.3', 'minor'), '2.2.0');
    assert.equal(bumpVersion('2.1.3', 'major'), '3.0.0');

    assert.throws(() => bumpVersion('2.0', 'nightly'), /bump/i);
  });
});

describe('target manifest adaptation', () => {
  const sampleManifest = {
    manifest_version: 3,
    name: 'ZenMode',
    version: '2.0',
    permissions: ['storage', 'activeTab'],
    browser_specific_settings: {
      gecko: {
        id: 'zenmode@woodendoor.website',
        strict_min_version: '142.0',
      },
    },
    action: { default_popup: 'popup/popup.html' },
  };

  it('strips browser_specific_settings for Chrome without mutating the source manifest', () => {
    const chromeManifest = buildTargetManifest(sampleManifest, {
      target: 'chrome',
      version: '2.1',
    });
    assert.equal(chromeManifest.version, '2.1');
    assert.equal('browser_specific_settings' in chromeManifest, false);
    assert.equal(sampleManifest.version, '2.0');
    assert.equal(sampleManifest.browser_specific_settings.gecko.id, 'zenmode@woodendoor.website');
  });

  it('keeps browser_specific_settings.gecko for Firefox and rejects missing gecko id', () => {
    const firefoxManifest = buildTargetManifest(sampleManifest, {
      target: 'firefox',
      version: '2.1',
    });
    assert.equal(firefoxManifest.version, '2.1');
    assert.equal(firefoxManifest.browser_specific_settings.gecko.id, 'zenmode@woodendoor.website');

    const withoutGecko = { manifest_version: 3, name: 'ZenMode', version: '2.0' };
    assert.throws(
      () => buildTargetManifest(withoutGecko, { target: 'firefox', version: '2.1' }),
      /gecko\.id/i
    );
  });
});

function copyRepoFixture(destDir) {
  const repoRoot = path.resolve('.');
  for (const item of ['manifest.json', 'core', 'sites', 'popup', 'icons', 'LICENSE', 'package.json', 'AGENTS.md']) {
    const src = path.join(repoRoot, item);
    if (fs.existsSync(src)) {
      fs.cpSync(src, path.join(destDir, item), { recursive: true });
    }
  }
  // Add dev/junk files that must never end up in packaged archives
  fs.mkdirSync(path.join(destDir, 'tests'), { recursive: true });
  fs.writeFileSync(path.join(destDir, 'tests', 'dummy.test.mjs'), '// dev only\n');
  fs.writeFileSync(path.join(destDir, 'core', '.DS_Store'), 'junk');
  // Pin fixture manifest to 2.0 so tests stay independent of repo version
  const manifestPath = path.join(destDir, 'manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  manifest.version = '2.0';
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
}

function listZipEntries(zipPath) {
  const out = execFileSync('unzip', ['-Z1', zipPath], { encoding: 'utf8' });
  return out.trim().split('\n').filter(Boolean);
}

describe('packageExtension end-to-end', () => {
  it('bumps manifest version, creates valid Chrome & Firefox ZIPs, and excludes non-extension files', () => {
    const tmpDir = makeTempDir();
    try {
      copyRepoFixture(tmpDir);
      const outDir = path.join(tmpDir, 'dist');

      const result = packageExtension({
        repoRoot: tmpDir,
        outDir,
        targets: ['chrome', 'firefox'],
        bump: 'minor',
      });

      assert.equal(result.previousVersion, '2.0');
      assert.equal(result.version, '2.1');
      assert.equal(result.manifestUpdated, true);
      assert.equal(result.artifacts.length, 2);

      // Repo manifest.json updated in place while retaining gecko settings
      const updatedManifest = JSON.parse(fs.readFileSync(path.join(tmpDir, 'manifest.json'), 'utf8'));
      assert.equal(updatedManifest.version, '2.1');
      assert.equal(updatedManifest.browser_specific_settings.gecko.id, 'zenmode@woodendoor.website');

      const chromeArtifact = result.artifacts.find((a) => a.target === 'chrome');
      const firefoxArtifact = result.artifacts.find((a) => a.target === 'firefox');
      assert.equal(chromeArtifact.fileName, 'zenmode-chrome-v2.1.zip');
      assert.equal(firefoxArtifact.fileName, 'zenmode-firefox-v2.1.zip');

      for (const artifact of [chromeArtifact, firefoxArtifact]) {
        assert.ok(fs.existsSync(artifact.filePath));
        assert.match(artifact.sha256, /^[a-f0-9]{64}$/);
        const verifyOut = execFileSync('unzip', ['-t', artifact.filePath], { encoding: 'utf8' });
        assert.match(verifyOut, /No errors detected/);

        const entries = listZipEntries(artifact.filePath);
        assert.ok(entries.includes('manifest.json'));
        assert.ok(entries.includes('core/content.js'));
        assert.ok(entries.includes('core/selector-parser.js'));
        assert.ok(entries.includes('popup/popup.html'));
        assert.ok(entries.includes('popup/inspector-client.js'));
        assert.ok(entries.includes('icons/icon512.png'));
        assert.ok(entries.includes('sites/youtube/styles.css'));
        assert.ok(entries.includes('sites/twitch/main.js'));
        assert.ok(entries.includes('sites/bilibili/main.js'));
        assert.ok(entries.includes('LICENSE'));

        // Excluded files
        assert.ok(!entries.some((e) => e.startsWith('tests/')));
        assert.ok(!entries.includes('package.json'));
        assert.ok(!entries.includes('AGENTS.md'));
        assert.ok(!entries.some((e) => e.endsWith('.DS_Store')));
      }

      const chromeManifest = JSON.parse(
        execFileSync('unzip', ['-p', chromeArtifact.filePath, 'manifest.json'], { encoding: 'utf8' })
      );
      assert.equal(chromeManifest.version, '2.1');
      assert.equal('browser_specific_settings' in chromeManifest, false);

      const firefoxManifest = JSON.parse(
        execFileSync('unzip', ['-p', firefoxArtifact.filePath, 'manifest.json'], { encoding: 'utf8' })
      );
      assert.equal(firefoxManifest.version, '2.1');
      assert.equal(firefoxManifest.browser_specific_settings.gecko.id, 'zenmode@woodendoor.website');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('respects writeManifest=false and firefoxExt=xpi without touching repo manifest.json', () => {
    const tmpDir = makeTempDir();
    try {
      copyRepoFixture(tmpDir);
      const result = packageExtension({
        repoRoot: tmpDir,
        targets: ['firefox'],
        version: '2.5.0',
        writeManifest: false,
        firefoxExt: 'xpi',
      });

      assert.equal(result.version, '2.5.0');
      assert.equal(result.manifestUpdated, false);
      assert.equal(result.artifacts[0].fileName, 'zenmode-firefox-v2.5.0.xpi');

      const repoManifest = JSON.parse(fs.readFileSync(path.join(tmpDir, 'manifest.json'), 'utf8'));
      assert.equal(repoManifest.version, '2.0');

      const packedManifest = JSON.parse(
        execFileSync('unzip', ['-p', result.artifacts[0].filePath, 'manifest.json'], { encoding: 'utf8' })
      );
      assert.equal(packedManifest.version, '2.5.0');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('rejects conflicting version+bump options and missing manifest-referenced files', () => {
    const tmpDir = makeTempDir();
    try {
      copyRepoFixture(tmpDir);
      assert.throws(
        () => packageExtension({ repoRoot: tmpDir, version: '2.1', bump: 'minor' }),
        /cannot use both/i
      );
      assert.throws(
        () => packageExtension({ repoRoot: tmpDir, version: '' }),
        /invalid extension version/i
      );
      assert.throws(
        () => packageExtension({ repoRoot: tmpDir, bump: '' }),
        /invalid bump type/i
      );

      fs.rmSync(path.join(tmpDir, 'popup', 'popup.html'));
      assert.throws(
        () => packageExtension({ repoRoot: tmpDir, targets: ['chrome'] }),
        /missing.*popup\/popup\.html/i
      );
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe('package CLI', () => {
  it('parses CLI flags accurately', () => {
    const defaults = parseCliArgs([]);
    assert.deepEqual(defaults.targets, ['chrome', 'firefox']);
    assert.equal(defaults.version, null);
    assert.equal(defaults.bump, null);
    assert.equal(defaults.writeManifest, true);
    assert.equal(defaults.firefoxExt, 'zip');
    assert.equal(defaults.help, false);

    const parsed = parseCliArgs([
      '--target',
      'chromium,firefox',
      '--bump',
      'patch',
      '--no-write-manifest',
      '--firefox-ext',
      'xpi',
      '--out-dir',
      '/tmp/zen-out',
    ]);
    assert.deepEqual(parsed.targets, ['chrome', 'firefox']);
    assert.equal(parsed.bump, 'patch');
    assert.equal(parsed.writeManifest, false);
    assert.equal(parsed.firefoxExt, 'xpi');
    assert.equal(parsed.outDir, '/tmp/zen-out');

    assert.throws(() => parseCliArgs(['--unknown-flag']), /unknown/i);
  });

  it('runs end-to-end via node scripts/package.mjs', () => {
    const tmpDir = makeTempDir();
    try {
      copyRepoFixture(tmpDir);
      const outDir = path.join(tmpDir, 'out');
      const stdout = execFileSync(
        process.execPath,
        [path.resolve('scripts/package.mjs'), '--repo-root', tmpDir, '--out-dir', outDir, '--version', '2.2'],
        { encoding: 'utf8' }
      );

      assert.match(stdout, /2\.0 -> 2\.2/);
      assert.match(stdout, /zenmode-chrome-v2\.2\.zip/);
      assert.match(stdout, /zenmode-firefox-v2\.2\.zip/);
      assert.ok(fs.existsSync(path.join(outDir, 'zenmode-chrome-v2.2.zip')));
      assert.ok(fs.existsSync(path.join(outDir, 'zenmode-firefox-v2.2.zip')));
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe('packageExtension test-bridge exclusion guardrail', () => {
  it('never ships zm-test-bridge.js in packaged Chrome or Firefox archives or manifests', () => {
    const tmpDir = makeTempDir();
    try {
      copyRepoFixture(tmpDir);
      const result = packageExtension({ repoRoot: tmpDir, bump: 'minor' });
      for (const artifact of result.artifacts) {
        const entries = listZipEntries(artifact.filePath);
        assert.ok(
          !entries.includes('zm-test-bridge.js'),
          `${artifact.fileName} must not contain zm-test-bridge.js`
        );
        assert.ok(
          !entries.some((entry) => path.posix.basename(entry) === 'zm-test-bridge.js'),
          `${artifact.fileName} must not include zm-test-bridge.js by basename`
        );
        const packedManifest = execFileSync('unzip', ['-p', artifact.filePath, 'manifest.json'], {
          encoding: 'utf8',
        });
        assert.doesNotMatch(packedManifest, /zm-test-bridge\.js/);
      }
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('throws when zm-test-bridge.js exists at the repo root or inside an extension asset directory', () => {
    const tmpDir = makeTempDir();
    try {
      copyRepoFixture(tmpDir);
      fs.writeFileSync(path.join(tmpDir, 'zm-test-bridge.js'), '// stray bridge\n');
      assert.throws(
        () => packageExtension({ repoRoot: tmpDir, targets: ['chrome'] }),
        /zm-test-bridge\.js/i
      );
      fs.rmSync(path.join(tmpDir, 'zm-test-bridge.js'));

      fs.writeFileSync(path.join(tmpDir, 'core', 'zm-test-bridge.js'), '// nested stray bridge\n');
      assert.throws(
        () => packageExtension({ repoRoot: tmpDir, targets: ['chrome'] }),
        /forbidden test-only file/i
      );
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('throws when the tracked manifest references zm-test-bridge.js', () => {
    const tmpDir = makeTempDir();
    try {
      copyRepoFixture(tmpDir);
      const manifestPath = path.join(tmpDir, 'manifest.json');
      const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      const cs = manifest.content_scripts[0];
      cs.js = [...(cs.js || []), 'zm-test-bridge.js'];
      fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
      assert.throws(
        () => packageExtension({ repoRoot: tmpDir, targets: ['chrome'] }),
        /forbidden production file/i
      );
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
