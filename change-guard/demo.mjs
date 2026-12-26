import fs from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';

const cli=fileURLToPath(new URL('./ai-change-guard/scripts/guard.mjs',import.meta.url));
const [report,...extra]=process.argv.slice(2);
if(extra.length || (report && !report.endsWith('.html')))throw new Error('Use node demo.mjs [new-report.html]');
const box=fs.mkdtempSync(path.join(tmpdir(),'change-guard-'));
const project=path.join(box,'project'), session=path.join(box,'state'), policy=path.join(box,'task.json');
function step(expected,op,...args) {
  const r=spawnSync(process.execPath,[cli,op,project,session,...args],{encoding:'utf8'});
  const report=JSON.parse(r.stdout);
  assert.equal(report.gate,expected);
  console.log(expected,report.findings?.map(f=>f.code).join(', ')||'');
}
try {
  fs.mkdirSync(project);
  fs.writeFileSync(policy,JSON.stringify({allow:['card.json'],checks:['card']}));
  const save=n=>fs.writeFileSync(path.join(project,'card.json'),JSON.stringify({columns:n}));
  save(1);
  step('CAPTURED','start',policy);
  save(2);
  step('BLOCK','review');
  step('RECORDED','prove','card','--',process.execPath,'-e',
    "if(require('./card.json').columns!==2)process.exit(1)");
  step('PASS','review');
  save(3);
  step('BLOCK','review');
  fs.writeFileSync(path.join(project,'billing.json'),'{}');
  step('BLOCK','review');
  if(report)step('BLOCK','report',path.resolve(report));
} finally {
  fs.rmSync(box,{recursive:true,force:true});
}
