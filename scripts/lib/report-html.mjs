import fs from 'node:fs';
import path from 'node:path';

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function writeMatrixReport({
  reportsRoot,
  runDir,
  startedAt,
  finishedAt = new Date().toISOString(),
  sessions = [],
  cases = [],
  diffs = [],
}) {
  fs.mkdirSync(runDir, { recursive: true });

  const passCount = cases.filter((c) => c.status === 'pass').length;
  const failCount = cases.filter((c) => c.status === 'fail').length;
  const summary = {
    startedAt,
    finishedAt,
    totalCases: cases.length,
    passCount,
    failCount,
    sessions,
    diffs,
    cases,
  };

  const jsonPath = path.join(runDir, 'results.json');
  fs.writeFileSync(jsonPath, JSON.stringify(summary, null, 2));

  const sites = Array.from(new Set(cases.map((c) => c.site || c.snapshot?.site || 'youtube')));
  const isMultiSite = sites.length > 1 || (sites.length === 1 && sites[0] !== 'youtube');
  const reportHeading = isMultiSite
    ? `ZenMode Multi-Session Matrix (${sites.join(', ')})`
    : 'ZenMode Multi-Session YouTube Matrix';

  const sessionKeys = sessions.map((s) => `${s.browser}:${s.profile}`);
  const rowOrder = [];
  const rowSeen = new Set();
  const cellMap = new Map();

  for (const item of cases) {
    const site = item.site || item.snapshot?.site || 'youtube';
    const rowKey = isMultiSite
      ? `${site}::${item.routeId}::${item.presetId}`
      : `${item.routeId}::${item.presetId}`;
    if (!rowSeen.has(rowKey)) {
      rowSeen.add(rowKey);
      rowOrder.push({ site, routeId: item.routeId, presetId: item.presetId, rowKey });
    }
    cellMap.set(`${rowKey}::${item.sessionKey}`, item);
  }

  const headerCells = sessionKeys
    .map((key) => `<th>${escapeHtml(key)}</th>`)
    .join('');

  const matrixRows = rowOrder
    .map(({ site, routeId, presetId, rowKey }) => {
      const hasFail = sessionKeys.some((sk) => cellMap.get(`${rowKey}::${sk}`)?.status === 'fail');
      const cells = sessionKeys
        .map((sk) => {
          const item = cellMap.get(`${rowKey}::${sk}`);
          if (!item) return '<td class="cell empty">-</td>';
          const badgeClass = item.status === 'pass' ? 'badge-pass' : 'badge-fail';
          const checksHtml = (item.checks || [])
            .map(
              (chk) =>
                `<li class="chk-${escapeHtml(chk.status)}"><strong>${escapeHtml(chk.id)}</strong> [${escapeHtml(chk.status)}]: ${escapeHtml(chk.detail)}</li>`
            )
            .join('');
          const shotHtml = item.screenshotRelPath
            ? `<a href="${escapeHtml(item.screenshotRelPath)}" target="_blank" rel="noopener"><img class="thumb" src="${escapeHtml(item.screenshotRelPath)}" alt="${escapeHtml(sk)} ${escapeHtml(routeId)} ${escapeHtml(presetId)}" loading="lazy" /></a>`
            : '';
          const errHtml = item.error
            ? `<div class="err-box">${escapeHtml(item.error)}</div>`
            : '';
          const snapHtml = item.snapshot
            ? `<details><summary>Debug Snapshot</summary><pre>${escapeHtml(JSON.stringify(item.snapshot, null, 2))}</pre></details>`
            : '';
          return `<td class="cell cell-${escapeHtml(item.status)}">
            <div class="cell-head"><span class="badge ${badgeClass}">${escapeHtml(item.status.toUpperCase())}</span></div>
            ${errHtml}
            ${shotHtml}
            <ul class="checks">${checksHtml}</ul>
            ${snapHtml}
          </td>`;
        })
        .join('');
      const siteTagHtml = isMultiSite
        ? `<div class="site-tag">${escapeHtml(site)}</div>`
        : '';
      return `<tr data-row-status="${hasFail ? 'fail' : 'pass'}">
        <th class="row-label">${siteTagHtml}<div class="route-name">${escapeHtml(routeId)}</div><div class="preset-name">${escapeHtml(presetId)}</div></th>
        ${cells}
      </tr>`;
    })
    .join('\n');

  const diffsHtml =
    diffs.length === 0
      ? '<p class="muted">No structural layout differences detected across sessions.</p>'
      : diffs
          .map((diff) => {
            const rows = diff.differences
              .map((d) => {
                const vals = Object.entries(d.values)
                  .map(([sk, v]) => `<code>${escapeHtml(sk)}</code>: <strong>${escapeHtml(JSON.stringify(v))}</strong>`)
                  .join(' &nbsp;|&nbsp; ');
                return `<li><code>${escapeHtml(d.field)}</code> — ${vals}</li>`;
              })
              .join('');
            const diffHeading =
              isMultiSite || diff.site
                ? `${diff.site || 'youtube'} / ${diff.routeId} / ${diff.presetId}`
                : `${diff.routeId} / ${diff.presetId}`;
            return `<div class="diff-card">
              <h3>${escapeHtml(diffHeading)}</h3>
              <ul>${rows}</ul>
            </div>`;
          })
          .join('\n');

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>ZenMode Multi-Session Browser Matrix Report</title>
  <style>
    :root { color-scheme: dark; --bg: #0f1117; --card: #171a22; --border: #2a3040; --text: #e6e9f2; --muted: #9aa3b2; --pass: #22c55e; --fail: #ef4444; --skip: #94a3b8; }
    * { box-sizing: border-box; }
    body { margin: 0; padding: 24px; font-family: system-ui, -apple-system, sans-serif; background: var(--bg); color: var(--text); }
    header { display: flex; flex-wrap: wrap; gap: 16px; align-items: center; justify-content: space-between; margin-bottom: 20px; }
    h1 { margin: 0; font-size: 20px; }
    .meta { color: var(--muted); font-size: 13px; }
    .stats { display: flex; gap: 12px; align-items: center; }
    .pill { padding: 4px 10px; border-radius: 999px; font-size: 13px; font-weight: 600; border: 1px solid var(--border); background: var(--card); }
    .pill-pass { color: var(--pass); border-color: rgba(34,197,94,.4); }
    .pill-fail { color: var(--fail); border-color: rgba(239,68,68,.4); }
    .controls { margin-bottom: 16px; display: flex; gap: 12px; align-items: center; }
    .controls label { font-size: 13px; color: var(--muted); cursor: pointer; }
    .table-wrap { overflow-x: auto; border: 1px solid var(--border); border-radius: 10px; background: var(--card); }
    table { width: 100%; border-collapse: collapse; min-width: 720px; }
    th, td { border: 1px solid var(--border); padding: 10px; vertical-align: top; text-align: left; }
    thead th { background: #1d2230; position: sticky; top: 0; z-index: 1; font-size: 13px; }
    .row-label { width: 170px; background: #151924; }
    .site-tag { display: inline-block; padding: 1px 6px; border-radius: 4px; font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; background: #262e42; color: #c7d2fe; margin-bottom: 4px; }
    .route-name { font-weight: 700; font-size: 14px; }
    .preset-name { color: var(--muted); font-size: 12px; margin-top: 2px; }
    .cell { min-width: 280px; }
    .cell-fail { background: rgba(239,68,68,.07); }
    .cell-head { margin-bottom: 8px; }
    .badge { display: inline-block; padding: 2px 8px; border-radius: 4px; font-size: 11px; font-weight: 700; }
    .badge-pass { background: rgba(34,197,94,.18); color: var(--pass); }
    .badge-fail { background: rgba(239,68,68,.2); color: var(--fail); }
    .thumb { width: 100%; max-height: 220px; object-fit: cover; border-radius: 6px; border: 1px solid var(--border); margin-bottom: 8px; display: block; }
    .checks { margin: 0; padding-left: 16px; font-size: 12px; line-height: 1.45; }
    .chk-pass { color: #bbf7d0; }
    .chk-fail { color: #fecaca; font-weight: 600; }
    .chk-skip { color: var(--skip); }
    .err-box { background: rgba(239,68,68,.15); color: #fecaca; padding: 6px 8px; border-radius: 6px; font-size: 12px; margin-bottom: 8px; white-space: pre-wrap; }
    details { margin-top: 8px; font-size: 12px; }
    details summary { cursor: pointer; color: var(--muted); }
    pre { max-height: 240px; overflow: auto; background: #0c0e14; padding: 8px; border-radius: 6px; font-size: 11px; }
    section.diffs { margin-top: 28px; }
    .diff-card { background: var(--card); border: 1px solid var(--border); border-radius: 8px; padding: 12px 16px; margin-bottom: 12px; }
    .diff-card h3 { margin: 0 0 8px 0; font-size: 14px; }
    .diff-card ul { margin: 0; padding-left: 18px; font-size: 13px; line-height: 1.6; }
    .muted { color: var(--muted); font-size: 13px; }
    body.only-failed tr[data-row-status="pass"] { display: none; }
  </style>
</head>
<body>
  <header>
    <div>
      <h1>${escapeHtml(reportHeading)}</h1>
      <div class="meta">Started: ${escapeHtml(startedAt)} &middot; Finished: ${escapeHtml(finishedAt)}</div>
    </div>
    <div class="stats">
      <span class="pill">Total: ${cases.length}</span>
      <span class="pill pill-pass">Pass: ${passCount}</span>
      <span class="pill pill-fail">Fail: ${failCount}</span>
    </div>
  </header>

  <div class="controls">
    <label><input type="checkbox" id="only-failed-toggle" /> Show failed rows only</label>
  </div>

  <div class="table-wrap">
    <table>
      <thead>
        <tr>
          <th>Route / Preset</th>
          ${headerCells}
        </tr>
      </thead>
      <tbody>
        ${matrixRows}
      </tbody>
    </table>
  </div>

  <section class="diffs">
    <h2>Cross-Session Layout Diffs (A/B &amp; Browser Differences)</h2>
    ${diffsHtml}
  </section>

  <script>
    document.getElementById('only-failed-toggle')?.addEventListener('change', (e) => {
      document.body.classList.toggle('only-failed', e.target.checked);
    });
  </script>
</body>
</html>
`;

  const htmlPath = path.join(runDir, 'index.html');
  fs.writeFileSync(htmlPath, html);

  if (reportsRoot) {
    const latestLink = path.join(reportsRoot, 'latest');
    try {
      fs.rmSync(latestLink, { recursive: true, force: true });
      fs.symlinkSync(path.relative(reportsRoot, runDir), latestLink, 'dir');
    } catch {
      // Non-fatal on filesystems without symlink support
    }
  }

  return { htmlPath, jsonPath, passCount, failCount };
}
