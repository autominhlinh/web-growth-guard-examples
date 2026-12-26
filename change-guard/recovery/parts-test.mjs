import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {recover,localPreview,exportParts} from './recover.mjs'
import {runParts} from './parts.mjs'
import {history,dashboard} from './history.mjs'

function sample(t,before,agent,current=agent) {
  const dir=fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()),'guard-parts-'))
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
  const root=path.join(dir,'work'),vault=path.join(dir,'my-vault'),out=path.join(dir,'output')
  fs.mkdirSync(root)
  const file=path.join(root,'draft.txt')
  function put(text) {
    if(text===null)fs.rmSync(file,{force:true})
    else fs.writeFileSync(file,text)
  }
  put(before)
  const start=recover('begin',root,vault,'draft.txt')
  put(agent)
  const {sealed}=recover('seal',root,vault,start.before)
  put(current)
  const report=runParts(['list',root,vault,sealed])
  const select=(...ids)=>runParts(['export',root,vault,sealed,report.plan,out,...ids])
  return {root,dir,vault,out,sealed,select,report,put,result:()=>fs.readFileSync(path.join(out,'selected/draft.txt'),'utf8')}
}
for(const [indexes,expected] of [[['1.1'],'a\nb\nZ\nd\nlater'],[['1.2'],'X\nb\nc\nd\nlater'],[['1.2','1.1'],'a\nb\nc\nd\nlater']]){
  test('select '+indexes,t=>{
    const s=sample(t,'a\nb\nc\nd\ne','X\nb\nZ\nd\ne','X\nb\nZ\nd\nlater')
    assert.equal(s.report.parts.length,2)
    assert.doesNotMatch(JSON.stringify(s.report),/draft|later/)
    assert.equal(s.select(...indexes).status,'EXPORTED')
    assert.equal(s.result(),expected)
  })
}
test('insertion and deletion preserve CRLF',t=>{
  const s=sample(t,'α\r\nmiddle\r\nz','middle\r\nβ\r\nz')
  assert.equal(s.report.parts.length,2)
  s.select('1.1')
  assert.equal(s.result(),'α\r\nmiddle\r\nβ\r\nz')
})
test('invalid IDs and stale plans create no files',t=>{
  const s=sample(t,'a','b')
  for(const args of [[],['1.0'],['1.1','1.1'],['2.1'],['1.2'],['1.x']])assert.throws(()=>s.select(...args))
  s.put('a')
  assert.throws(()=>s.select('1.1'),/STALE_PLAN/)
  assert(!fs.existsSync(s.out))
})
test('overlap stops all parts',t=>{
  const s=sample(t,'a\nb\nc','x\nb\ny','z\nb\ny')
  assert.equal(s.report.status,'CONFLICT')
  assert.equal(exportParts(s.root,s.vault,s.sealed,'stale',s.out,[{number:1,indexes:[2]}]).status,'CONFLICT')
  assert(!fs.existsSync(s.out))
})
test('whole deletion stays atomic',t=>{
  const s=sample(t,'saved',null)
  assert(localPreview(s.root,s.vault,s.sealed).rows[0].parts[0].whole)
  s.select('1.1')
  assert.equal(s.result(),'saved')
})
test('history lists sizes without leaking vault names or contents',t=>{
  const s=sample(t,'sensitive','after')
  const report=history(s.dir,30,Date.now()+32*86400000)
  assert.equal(report.due,1)
  assert(report.bytes>0)
  assert.doesNotMatch(dashboard(report),/sensitive|draft.txt|my-vault|<script/)
  assert.throws(()=>history(s.dir,0))
  fs.unlinkSync(path.join(s.vault,'sealed.json'))
  assert.equal(history(s.dir,30,Date.now()+32*86400000).due,0)
  assert.equal(history(s.dir).rows[0].state,'Open')
})
