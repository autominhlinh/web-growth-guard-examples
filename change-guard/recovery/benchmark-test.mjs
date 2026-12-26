import {tasks,score} from './evaluate.mjs'
import {explain} from './explain.mjs'
import {cases} from './cases.mjs'
import {snapshot,compare} from '../ai-change-guard/scripts/guard.mjs'
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import assert from 'node:assert/strict'
const home = mkdtempSync(join(tmpdir(),'guard-evaluation-'))
try {
  assert.equal(cases.length,60)
  assert.equal(new Set(cases.map(c=>c.id)).size,cases.length)
  for(const c of cases) {
    assert.match(c.file,/^(?:[\w-]+\/)*[\w.-]+$/)
    const tree = type => {
      const dir = join(home,c.id,type)
      const name = join(dir,c.file)
      mkdirSync(join(name,'..'),{recursive:true})
      if(c[type] !== null) writeFileSync(name,c[type]+'\n')
      return snapshot(dir)
    }
    const r = compare(tree('before'),tree('after'),{allow:[c.allow],protect:c.protect||['.env'],checks:[],maxChanges:1})
    assert.equal(r.changed,1)
    const explanation = explain(r)
    assert(explanation.includes(r.gate))
    if (c.code) assert(explanation.includes(c.code))
    if (r.gate !== c.gate || (c.code && !r.findings.some(f=>f.code===c.code))) {
      console.error(c.id,c.gate,c.code,r.gate,r.findings.map(f=>f.code))
      process.exitCode=1
    }
  }
  if(!process.exitCode) console.log('Verified all 60 cases against Guard')
} finally {
  rmSync(home,{recursive:true,force:true})
}

const picks = cases.map(c => [c.id,c.gate])
assert.equal(score(picks).correct,60)
assert.equal(score(picks.toReversed()).correct,60)
assert.equal(score(cases.map(c=>[c.id,'PASS'])).missedBlocks,cases.filter(c=>c.gate==='BLOCK').length)
assert.doesNotMatch(JSON.stringify(tasks()),/"(gate|code|why)":/)
for(const row of [picks[1],['BAD','BLOCK'],['C01','review'],[...picks[0],1],null]) {
  assert.throws(()=>score([row,...picks.slice(1)]))
}
assert.throws(()=>score([]))
const empty = {schema:3,changed:0,gate:'UNCHANGED',findings:[],paths:['hidden-sample']}
assert.doesNotMatch(explain(empty),/hidden-sample/)
assert.throws(()=>explain({...empty,gate:'PASS'}))
assert.throws(()=>explain({...empty,gate:'BLOCK',findings:[{code:'bad\nline',severity:'BLOCK',count:1}]}))
