// Reproducible, offline contention benchmark. No agent credentials required.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { once } from 'node:events'
import { spawn, spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { timeline } from './timeline.mjs'
import { runParts } from './parts.mjs'

const dir=fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()),'guard-race-'))
const root=path.join(dir,'work'),store=path.join(dir,'sessions')
const cli=fileURLToPath(new URL('./protect.mjs',import.meta.url))
const command=(file,script)=>[cli,root,store,file,'--',process.execPath,'-e',script]
const put=(file,value)=>fs.writeFileSync(path.join(root,file),value)
const sample="let link='pay'\n// gap\nlet label='Buy'\n// tail\n"
const changed=sample.replace('pay','wrong').replace('Buy','Buy now')
const trial=(file,script)=>spawnSync(process.execPath,command(file,script),{encoding:'utf8',timeout:15000})
const started=Date.now()
let worker
try {
  fs.mkdirSync(root)
  fs.mkdirSync(store)
  put('page.js',sample)
  put('style.css','body{}')
  // Hold the first process until the contenders finish. Never time a race by sleeping.
  worker=spawn(process.execPath,command('page.js',
    "const fs=require('node:fs');console.log('ready');process.stdin.once('data',()=>{fs.writeFileSync('page.js',"+JSON.stringify(changed)+");process.exit(0)});setTimeout(()=>process.exit(9),45000)"),
    {stdio:['pipe','pipe','pipe']})
  const done=once(worker,'close')
  const ready=await Promise.race([once(worker.stdout,'data'),done])
  assert.equal(String(ready[0]).trim(),'ready')
  const same=trial('page.js',"require('node:fs').writeFileSync('leak.txt','unexpected')")
  assert.equal(same.status,3)
  assert.equal(JSON.parse(same.stderr).status,'BUSY')
  assert(!fs.existsSync(path.join(root,'leak.txt')))
  const independent=trial('style.css',"require('node:fs').writeFileSync('style.css','body{margin:0}')")
  assert.equal(independent.status,0)
  assert.equal(fs.readFileSync(path.join(root,'style.css'),'utf8'),'body{margin:0}')
  worker.stdin.end('finish\n')
  assert.equal((await done)[0],0)
  const later=changed+'// later work\n'
  put('page.js',later)
  const rows=timeline(root,store)
  assert.equal(rows.length,2)
  const row=rows.find(x=>x.parts===2)
  assert(row)
  const preview=runParts(['list',root,row.vault,row.sealed])
  const dest=path.join(dir,'copy')
  assert.equal(runParts(['export',root,row.vault,row.sealed,preview.plan,dest,'1.1']).status,'EXPORTED')
  assert.equal(fs.readFileSync(path.join(dest,'selected/page.js'),'utf8'),later.replace('wrong','pay'))
  assert.equal(fs.readFileSync(path.join(root,'page.js'),'utf8'),later)
  put('page.js',later.replace('wrong','manual'))
  assert.equal(runParts(['list',root,row.vault,row.sealed]).status,'CONFLICT')
  assert.equal(trial('page.js','process.exit(0)').status,0)
  console.log(JSON.stringify({schema:1,sameFile:'BUSY',secondWriterStarted:false,independentFile:'SEALED',
    preservedLaterWork:true,selectedParts:1,overlap:'CONFLICT',released:true,elapsedMs:Date.now()-started}))
} finally {
  worker?.stdin.end()
  fs.rmSync(dir,{recursive:true,force:true})
}
