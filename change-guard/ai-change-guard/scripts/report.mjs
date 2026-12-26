const advice={
  INDEX_CHANGED:'Inspect what will be committed separately from the working files.',
  PREEXISTING_EDIT:'Check with the author before touching unfinished work.',
  HEAD_CHANGED:'Compare revisions with the owner before proceeding.',
  OUT_OF_SCOPE:'Confirm the task boundary before expanding the change.',
  CHECK_STALE:'Repeat the agreed check on this exact state.',
  CHECK_MISSING:'Run the approved check and record its result.',
  CHECK_FAILED:'Inspect the failed check and verify the fix.',
  ROUTE_REMOVED:'Confirm redirects and test the old URL.',
  API_REMOVED:'Check clients of the removed operation.',
  FIELD_REMOVED:'Verify schema compatibility and migration requirements.',
  REQUIRED_ADDED:'Check clients that omit this field.',
  EXPORT_REMOVED:'Check consumers of the removed export.',
  ANALYSIS_INCOMPLETE:'Inspect the unsupported input manually.'
};
const escape=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
export function render(r) {
  const color={BLOCK:'#a43428',REVIEW:'#865208',PASS:'#006450',UNCHANGED:'#354563'}[r.gate];
  const counts=[['Changed paths',r.changed],['Prior edits',r.protectedEdits],['Checks passed',r.evidence.filter(x=>x.status==='PASSED').length+' / '+r.evidence.length]];
  const rows=r.findings.map(f=>'<tr><th scope="row">'+escape(f.code.replaceAll('_',' '))+'</th><td>'+escape(f.count)+'</td><td>'+escape(advice[f.code]||'Review the local change before handoff.')+'</td></tr>').join('');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>Change review · AI Change Guard</title>
<style>
*{box-sizing:border-box}body{margin:0;color:#142d39;background:#f4f5ee;font:16px/1.55 system-ui,sans-serif}
main{width:min(900px,92%);margin:4vh auto 7vh}header{display:flex;justify-content:space-between;border-bottom:2px solid;padding:12px 0;font:700 13px monospace;letter-spacing:1px}
h1{font:600 clamp(42px,10vw,78px)/1.1 system-ui;margin:32px 0 8px;color:${color}}h2{font-size:20px;margin:32px 0 8px}
dl{display:flex;gap:1em;flex-wrap:wrap;margin:24px 0}dl div{flex:1;min-width:120px;background:#fff;padding:18px;border-top:4px solid #2b716c}dt{font-size:14px}dd{font-size:32px;margin:0;font-weight:600}
table{border-collapse:collapse;width:100%;font-size:15px}th,td{border-bottom:1px solid #bac8c9;padding:13px 6px;text-align:left;vertical-align:top;overflow-wrap:anywhere}th{font:600 14px monospace}th:nth-child(2),td:nth-child(2){white-space:nowrap;width:64px;text-align:center}thead{background:#e3eae6}
footer{border-top:1px solid;margin-top:36px;padding-top:12px;color:#405363;font-size:14px}
@media(max-width:560px){header{font-size:11px}dl{gap:6px}dl div{padding:10px 6px;min-width:78px}dt{font-size:12px}dd{font-size:24px}thead{position:absolute;clip-path:inset(100%)}tbody,table{display:block}tr{display:grid;grid-template-columns:1fr auto;border-top:1px solid #bac8c9;padding:10px 0}th,td{display:block;padding:4px 0;border:0}td:nth-child(2){width:auto}td:nth-child(2):before{content:"× "}td:last-child{grid-column:1/-1;font-size:14px}}
@media print{body{background:white}main{margin:0;width:100%}tr{break-inside:avoid}}
</style></head><body><main><header><span>AI CHANGE GUARD</span><span>LOCAL REVIEW</span></header>
<h1>${escape(r.gate)}</h1><p>${({BLOCK:'Resolve the blockers before handoff.',REVIEW:'Review the impact with the owner.',PASS:'The recorded policy checks passed.',UNCHANGED:'No covered change detected.'})[r.gate]}</p>
<dl>${counts.map(([k,v])=>'<div><dt>'+k+'</dt><dd>'+escape(v)+'</dd></div>').join('')}</dl>
${r.git?'<h2>Git status</h2><p>Staged '+r.git.staged+' · Unstaged '+r.git.unstaged+' · Untracked '+r.git.untracked+'</p>':''}
<h2>Findings</h2>${rows?'<table><thead><tr><th>Reason</th><th>Count</th><th>Next step</th></tr></thead><tbody>'+rows+'</tbody></table>':'<p>No policy findings.</p>'}
<footer>Snapshot only · Paths and source omitted · A review does not authorize deployment.</footer></main></body></html>`;
}
