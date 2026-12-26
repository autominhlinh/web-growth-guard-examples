import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import os from 'node:os'
import fs from 'node:fs'
import {spawnSync} from 'node:child_process'
import {reserve,finish} from './coordinate.mjs'
import {timeline,choose} from './timeline.mjs'
import {protect} from './protect.mjs'
import {recoveryTools} from './tools.mjs'

function pair(t) {
  const parent=fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()),'guard-coordination-'))
  t.after(()=>fs.rmSync(parent,{recursive:true,force:true}))
  const root=path.join(parent,'project')
  const a=path.join(parent,'a'),b=path.join(parent,'b'),file=path.join(root,'card.js')
  fs.mkdirSync(root)
  fs.writeFileSync(file,'draft')
  return {root,parent,a,b,file}
}
test('private MCP clients coordinate and retry without sharing text',t=>{
  const {root,a,b,file}=pair(t)
  const first=recoveryTools(root,a,['card.js']), second=recoveryTools(root,b,['card.js'])
  assert.equal(first.call('checkpoint_begin').status,'STARTED')
  assert.deepEqual(second.call('checkpoint_begin'),{gate:'ERROR',status:'BUSY',reason:'BUSY'})
  assert(!fs.existsSync(b))
  fs.writeFileSync(file,'agent')
  assert.equal(first.call('checkpoint_seal').status,'SEALED')
  assert.equal(second.call('checkpoint_begin').status,'STARTED')
  fs.writeFileSync(file,'later')
  assert.equal(second.call('checkpoint_seal').status,'SEALED')
  assert.equal(first.call('recovery_plan').status,'CONFLICT')
  assert.equal(second.call('recovery_plan').status,'READY')
})
test('case folding and all-or-nothing acquisition',t=>{
  const {root,parent,a,b}=pair(t)
  const s=reserve(root,a,['card.js'])
  assert.throws(()=>reserve(root,b,['x.js','Card.js']),/BUSY/)
  assert.equal(fs.readdirSync(parent).filter(x=>x.startsWith('.guard-')).length,1)
  assert.throws(()=>finish(root,a,['x.js'],s.before))
  assert.throws(()=>finish(root,a,['card.js'],'0'.repeat(64)))
  assert(!fs.existsSync(path.join(a,'sealed.json')))
  finish(root,a,['card.js'],s.before)
  assert.equal(fs.readdirSync(parent).filter(x=>x.startsWith('.guard-')).length,0)
})
test('failed capture leaves no reservation or in-project record',t=>{
  const {root,parent,a}=pair(t)
  assert.throws(()=>reserve(root,a,['.env']))
  assert.throws(()=>reserve(root,path.join(root,'vault'),['card.js']))
  assert.throws(()=>reserve(root,a,['card.js','card.js']))
  assert.deepEqual(fs.readdirSync(root),['card.js'])
  assert.deepEqual(fs.readdirSync(parent),['project'])
})
test('lost claim never seals or removes the replacement',t=>{
  const {root,parent,a}=pair(t)
  const r=reserve(root,a,['card.js'])
  const lock=path.join(parent,fs.readdirSync(parent).find(x=>x.startsWith('.guard-')))
  fs.writeFileSync(lock,'{"owner":"other"}')
  assert.throws(()=>finish(root,a,['card.js'],r.before),/LOST_RESERVATION/)
  assert(!fs.existsSync(path.join(a,'sealed.json')))
  assert(fs.existsSync(lock))
})
test('stopped writer stays visible and blocked',t=>{
  const {root,parent,a,b}=pair(t)
  reserve(root,a,['card.js'])
  assert.equal(timeline(root,parent)[0].status,'OPEN')
  assert.throws(()=>reserve(root,b,['card.js']),/BUSY/)
})
test('tampered history and foreign roots cannot be selected',t=>{
  const {root,parent,a,b,file}=pair(t)
  const s=reserve(root,a,['card.js'])
  fs.writeFileSync(file,'changed')
  finish(root,a,['card.js'],s.before)
  const id=timeline(root,parent)[0].id
  fs.mkdirSync(b)
  assert.equal(timeline(b,parent)[0].status,'UNVERIFIED')
  assert.equal(choose(timeline(root,parent),id).parts,1)
  fs.writeFileSync(path.join(a,'receipt.json'),'{}')
  assert.equal(timeline(root,parent)[0].status,'UNVERIFIED')
  assert.throws(()=>choose(timeline(root,parent),id))
})
test('a nonzero foreground command seals and releases, then the next run starts',t=>{
  const {root,parent}=pair(t)
  const r=protect(root,parent,['card.js'],[process.execPath,'-e','process.exit(7)'])
  assert.equal(r.exit,7)
  assert.equal(r.status,'SEALED')
  assert.notEqual(protect(root,parent,['card.js'],[process.execPath,'-v']).id,r.id)
})
test('list omits names and preview refuses ambiguous IDs',t=>{
  const {root,parent,a,b}=pair(t)
  const s=reserve(root,a,['card.js'])
  finish(root,a,['card.js'],s.before)
  const id=timeline(root,parent)[0].id
  const cmd=spawnSync(process.execPath,[path.resolve('recovery/timeline.mjs'),'list',root,parent],{encoding:'utf8'})
  assert.equal(cmd.status,0)
  assert(!cmd.stdout.includes('draft') && !cmd.stdout.includes('card.js') && !cmd.stdout.includes('vault'))
  fs.cpSync(a,b,{recursive:true})
  assert.throws(()=>choose(timeline(root,parent),id))
})

test('a saved profile creates fresh vaults and rejects embedded commands',t=>{
  const {root,parent}=pair(t)
  const config=path.join(parent,'profile.json')
  const p={root,parent,files:['card.js']}
  const invoke=f=>spawnSync(process.execPath,[path.resolve('recovery/protect.mjs'),'--profile',f,'--',process.execPath,'-e','process.exit(0)'],{encoding:'utf8'})
  fs.writeFileSync(config,JSON.stringify(p))
  const r=invoke(config),s=invoke(config)
  assert.equal(r.status,0)
  assert.equal(s.status,0)
  assert.notEqual(JSON.parse(r.stderr).id,JSON.parse(s.stderr).id)
  const local=path.join(root,'profile.json')
  fs.copyFileSync(config,local)
  assert.equal(invoke(local).status,2)
  fs.writeFileSync(config,JSON.stringify({...p,command:'no'}))
  assert.equal(invoke(config).status,2)
  const rows=timeline(root,parent)
  assert.equal(rows.length,2)
  assert.notEqual(rows[0].id,rows[1].id)
  assert.equal(choose(rows,rows[0].id).status,'READY')
})
