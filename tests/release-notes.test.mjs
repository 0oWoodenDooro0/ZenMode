import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';

import {
  extractSiteOptions,
  formatReleaseNotes,
  generateReleaseNotes,
  parseGitHubRepoUrl,
  resolvePreviousTag,
} from '../scripts/lib/release-notes.mjs';
import { parseCliArgs as parseReleaseNotesArgs } from '../scripts/release-notes.mjs';
import { parseCliArgs as parsePackageArgs } from '../scripts/package.mjs';

describe('release-notes helpers', () => {
  it('normalizes GitHub remote URLs to HTTPS web URLs', () => {
    assert.equal(
      parseGitHubRepoUrl('git@github.com:0oWoodenDooro0/ZenMode.git'),
      'https://github.com/0oWoodenDooro0/ZenMode'
    );
    assert.equal(
      parseGitHubRepoUrl('https://github.com/0oWoodenDooro0/ZenMode.git'),
      'https://github.com/0oWoodenDooro0/ZenMode'
    );
    assert.equal(
      parseGitHubRepoUrl('https://github.com/0oWoodenDooro0/ZenMode'),
      'https://github.com/0oWoodenDooro0/ZenMode'
    );
    assert.equal(parseGitHubRepoUrl('https://example.com/foo/bar.git'), null);
    assert.equal(parseGitHubRepoUrl(''), null);
  });

  it('selects the highest version tag strictly older than the target version', () => {
    assert.equal(resolvePreviousTag(['v2.0', 'v1.3', 'v1.2'], '2.1'), 'v2.0');
    assert.equal(resolvePreviousTag(['v2.1', 'v2.0', 'v1.3', 'v1.2'], '2.1'), 'v2.0');
    assert.equal(resolvePreviousTag(['v1.2', 'v2.0', 'v1.10', 'v1.3'], '2.0'), 'v1.10');
    assert.equal(resolvePreviousTag(['v2.1', 'notes-tag', 'v2.0'], '2.1'), 'v2.0');
    assert.equal(resolvePreviousTag(['v1.2'], '1.2'), null);
    assert.equal(resolvePreviousTag([], '2.1'), null);
  });

  it('extracts site options grouped by siteKey and category from popup.js source', () => {
    const sample = `
const siteConfig = [
  {
    regex: /youtube\\.com$/,
    siteKey: "youtube",
    prefix: "yt",
    categories: [
      {
        name: "Home",
        options: [
          { id: "hideTabs", label: "Hide Tabs", default: false },
          { id: "hideFeedShelves", label: "Hide Feed Shelves", default: false },
        ]
      },
      {
        name: "Video",
        options: [
          {
            id: "hideChapters",
            label: "Hide Chapters",
            default: false,
          },
        ]
      }
    ]
  },
  {
    regex: /twitch\\.tv$/,
    siteKey: "twitch",
    prefix: "tw",
    categories: [
      {
        name: "Home",
        options: [
          { id: "hideAllStream", label: "Hide All Stream", default: false },
        ]
      }
    ]
  }
];
`;
    assert.deepEqual(extractSiteOptions(sample), [
      { siteKey: 'youtube', category: 'Home', id: 'hideTabs', label: 'Hide Tabs' },
      { siteKey: 'youtube', category: 'Home', id: 'hideFeedShelves', label: 'Hide Feed Shelves' },
      { siteKey: 'youtube', category: 'Video', id: 'hideChapters', label: 'Hide Chapters' },
      { siteKey: 'twitch', category: 'Home', id: 'hideAllStream', label: 'Hide All Stream' },
    ]);
  });

  it('formats categorized markdown release notes with added UI options and compare link', () => {
    const markdown = formatReleaseNotes({
      version: '2.1',
      fromRef: 'v2.0',
      toRef: 'v2.1',
      repoUrl: 'https://github.com/0oWoodenDooro0/ZenMode',
      commits: [
        { hash: 'b66e597', subject: 'feat(youtube): adapt all hide options for old & new YouTube UI (#23)' },
        { hash: '98f327b', subject: 'feat(packaging): add extension build and packaging script (#25)' },
        { hash: 'a7f3782', subject: 'fix(youtube): fix hideHomePanel in unified A/B sidebar (#21)' },
        { hash: 'e340761', subject: 'chore(ci): add GitHub Actions test workflow (#24)' },
      ],
      addedOptions: [
        { siteKey: 'youtube', category: 'Home', id: 'hideFeedShelves', label: 'Hide Feed Shelves' },
        { siteKey: 'youtube', category: 'Video', id: 'hideChapters', label: 'Hide Chapters' },
      ],
    });

    assert.match(markdown, /^# ZenMode v2\.1\b/m);
    assert.match(markdown, /## 🎉 New Features/);
    assert.match(markdown, /\*\*youtube\*\*: Adapt all hide options for old & new YouTube UI \(#23\)/i);
    assert.match(markdown, /### New UI Options/);
    assert.match(markdown, /YouTube — Home.*Hide Feed Shelves/);
    assert.match(markdown, /YouTube — Video.*Hide Chapters/);
    assert.match(markdown, /## 🐛 Bug Fixes/);
    assert.match(markdown, /\*\*youtube\*\*: Fix hideHomePanel in unified A\/B sidebar \(#21\)/i);
    assert.match(markdown, /## 🔧 Maintenance & Tooling/);
    assert.match(
      markdown,
      /\*\*Full Changelog\*\*: https:\/\/github\.com\/0oWoodenDooro0\/ZenMode\/compare\/v2\.0\.\.\.v2\.1/
    );
  });
});

function git(cwd, args) {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: 'Test',
      GIT_AUTHOR_EMAIL: 'test@example.com',
      GIT_COMMITTER_NAME: 'Test',
      GIT_COMMITTER_EMAIL: 'test@example.com',
    },
  }).trim();
}

function makeTempGitRepo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zenmode-rn-test-'));
  git(dir, ['init', '-b', 'main']);
  git(dir, ['remote', 'add', 'origin', 'git@github.com:0oWoodenDooro0/ZenMode.git']);

  fs.mkdirSync(path.join(dir, 'popup'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'docs'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify({ version: '2.0' }, null, 2));
  fs.writeFileSync(path.join(dir, 'docs/CNAME'), 'zenmode.example.com\n');
  fs.writeFileSync(
    path.join(dir, 'popup/popup.js'),
    `const siteConfig = [
  {
    siteKey: "youtube",
    categories: [
      {
        name: "Home",
        options: [
          { id: "hideTabs", label: "Hide Tabs", default: false },
        ]
      }
    ]
  }
];
`
  );
  git(dir, ['add', '.']);
  git(dir, ['commit', '-m', 'release: v2.0']);
  git(dir, ['tag', 'v2.0']);

  // Net-zero churn commits (like Delete CNAME + Create CNAME)
  fs.rmSync(path.join(dir, 'docs/CNAME'));
  git(dir, ['add', '-A']);
  git(dir, ['commit', '-m', 'Delete CNAME']);

  fs.writeFileSync(path.join(dir, 'docs/CNAME'), 'zenmode.example.com\n');
  git(dir, ['add', '-A']);
  git(dir, ['commit', '-m', 'Create CNAME']);

  // Real feature + new popup option + version bump
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify({ version: '2.1' }, null, 2));
  fs.writeFileSync(
    path.join(dir, 'popup/popup.js'),
    `const siteConfig = [
  {
    siteKey: "youtube",
    categories: [
      {
        name: "Home",
        options: [
          { id: "hideTabs", label: "Hide Tabs", default: false },
          { id: "hideFeedShelves", label: "Hide Feed Shelves", default: false },
        ]
      }
    ]
  }
];
`
  );
  git(dir, ['add', '.']);
  git(dir, ['commit', '-m', 'feat(youtube): add feed shelves toggle (#23)']);

  // Real fix commit
  fs.writeFileSync(path.join(dir, 'docs/notes.txt'), 'fix\n');
  git(dir, ['add', '.']);
  git(dir, ['commit', '-m', 'fix(youtube): fix sidebar toggle (#21)']);

  return dir;
}

describe('generateReleaseNotes (git integration)', () => {
  it('auto-detects previous tag, diffs popup options, excludes net-zero churn commits, and writes dist markdown', () => {
    const repoDir = makeTempGitRepo();
    try {
      const outDir = path.join(repoDir, 'dist');
      const result = generateReleaseNotes({ repoRoot: repoDir, outDir });

      assert.equal(result.version, '2.1');
      assert.equal(result.fromRef, 'v2.0');
      assert.equal(result.toRef, 'HEAD');
      assert.equal(result.filePath, path.join(outDir, 'release-notes-v2.1.md'));
      assert.equal(fs.existsSync(result.filePath), true);

      const content = fs.readFileSync(result.filePath, 'utf8');
      assert.equal(content, result.markdown);
      assert.match(content, /# ZenMode v2\.1/);
      assert.match(content, /Add feed shelves toggle \(#23\)/);
      assert.match(content, /Fix sidebar toggle \(#21\)/);
      assert.match(content, /YouTube — Home.*Hide Feed Shelves/);
      assert.doesNotMatch(content, /Delete CNAME/);
      assert.doesNotMatch(content, /Create CNAME/);
      assert.match(
        content,
        /https:\/\/github\.com\/0oWoodenDooro0\/ZenMode\/compare\/v2\.0\.\.\.v2\.1/
      );
    } finally {
      fs.rmSync(repoDir, { recursive: true, force: true });
    }
  });

  it('supports explicit --from / --to / --version overrides without writing when writeFile is false', () => {
    const repoDir = makeTempGitRepo();
    try {
      const result = generateReleaseNotes({
        repoRoot: repoDir,
        from: 'v2.0',
        to: 'HEAD',
        version: '2.2',
        writeFile: false,
      });

      assert.equal(result.version, '2.2');
      assert.equal(result.filePath, null);
      assert.match(result.markdown, /# ZenMode v2\.2/);
      assert.match(
        result.markdown,
        /https:\/\/github\.com\/0oWoodenDooro0\/ZenMode\/compare\/v2\.0\.\.\.v2\.2/
      );
    } finally {
      fs.rmSync(repoDir, { recursive: true, force: true });
    }
  });
});

describe('CLI integration (release-notes.mjs and package.mjs)', () => {
  it('parses release-notes CLI options cleanly', () => {
    const parsed = parseReleaseNotesArgs([
      '--from',
      'v2.0',
      '--to',
      'HEAD',
      '--version',
      '2.1',
      '--stdout',
      '--no-write',
    ]);
    assert.equal(parsed.from, 'v2.0');
    assert.equal(parsed.to, 'HEAD');
    assert.equal(parsed.version, '2.1');
    assert.equal(parsed.stdout, true);
    assert.equal(parsed.writeFile, false);
  });

  it('parses package CLI release-notes options cleanly', () => {
    const defaults = parsePackageArgs([]);
    assert.equal(defaults.releaseNotes, true);
    assert.equal(defaults.from, null);

    const custom = parsePackageArgs(['--from', 'v2.0', '--no-release-notes']);
    assert.equal(custom.releaseNotes, false);
    assert.equal(custom.from, 'v2.0');
  });

  it('runs scripts/release-notes.mjs end-to-end and writes release-notes-v2.1.md', () => {
    const repoDir = makeTempGitRepo();
    try {
      const outDir = path.join(repoDir, 'dist');
      const stdout = execFileSync(
        process.execPath,
        [path.resolve('scripts/release-notes.mjs'), '--repo-root', repoDir, '--out-dir', outDir],
        { encoding: 'utf8' }
      );
      const notesPath = path.join(outDir, 'release-notes-v2.1.md');
      assert.equal(fs.existsSync(notesPath), true);
      assert.match(stdout, /# ZenMode v2\.1/);
      assert.match(stdout, /Hide Feed Shelves/);
    } finally {
      fs.rmSync(repoDir, { recursive: true, force: true });
    }
  });

  it('runs scripts/package.mjs end-to-end and generates release notes alongside zip artifacts', () => {
    const repoDir = makeTempGitRepo();
    try {
      // Populate minimal extension assets referenced by manifest.json
      const minimalManifest = {
        manifest_version: 3,
        name: 'ZenMode',
        version: '2.1',
        browser_specific_settings: { gecko: { id: 'zenmode@test.example' } },
        action: { default_popup: 'popup/popup.html', default_icon: { '512': 'icons/icon512.png' } },
        icons: { '512': 'icons/icon512.png' },
        content_scripts: [
          {
            matches: ['*://*.youtube.com/*'],
            js: ['core/content.js'],
            css: ['sites/youtube/styles.css'],
          },
        ],
      };
      fs.mkdirSync(path.join(repoDir, 'core'), { recursive: true });
      fs.mkdirSync(path.join(repoDir, 'sites', 'youtube'), { recursive: true });
      fs.mkdirSync(path.join(repoDir, 'icons'), { recursive: true });
      fs.writeFileSync(path.join(repoDir, 'manifest.json'), JSON.stringify(minimalManifest, null, 2));
      fs.writeFileSync(path.join(repoDir, 'popup/popup.html'), '<html></html>');
      fs.writeFileSync(path.join(repoDir, 'core/content.js'), '// core');
      fs.writeFileSync(path.join(repoDir, 'sites/youtube/styles.css'), '/* yt */');
      fs.writeFileSync(path.join(repoDir, 'icons/icon512.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47]));
      fs.writeFileSync(path.join(repoDir, 'LICENSE'), 'MIT');

      const outDir = path.join(repoDir, 'dist');
      const stdout = execFileSync(
        process.execPath,
        [path.resolve('scripts/package.mjs'), '--repo-root', repoDir, '--out-dir', outDir],
        { encoding: 'utf8' }
      );

      assert.equal(fs.existsSync(path.join(outDir, 'zenmode-chrome-v2.1.zip')), true);
      assert.equal(fs.existsSync(path.join(outDir, 'zenmode-firefox-v2.1.zip')), true);
      assert.equal(fs.existsSync(path.join(outDir, 'release-notes-v2.1.md')), true);
      assert.match(stdout, /\[notes\].*release-notes-v2\.1\.md/);

      // Verify --no-release-notes skips writing release notes
      const outDirNoNotes = path.join(repoDir, 'dist-no-notes');
      execFileSync(
        process.execPath,
        [
          path.resolve('scripts/package.mjs'),
          '--repo-root',
          repoDir,
          '--out-dir',
          outDirNoNotes,
          '--no-release-notes',
        ],
        { encoding: 'utf8' }
      );
      assert.equal(fs.existsSync(path.join(outDirNoNotes, 'zenmode-chrome-v2.1.zip')), true);
      assert.equal(fs.existsSync(path.join(outDirNoNotes, 'release-notes-v2.1.md')), false);
    } finally {
      fs.rmSync(repoDir, { recursive: true, force: true });
    }
  });
});
