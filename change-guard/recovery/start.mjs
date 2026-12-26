import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import assert from 'node:assert/strict'
import { recover } from './recover.mjs'

const box = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()),'guard-tour-'))
try {
  const root = path.join(box,'work')
  const vault = path.join(box,'private-session')
  const output = path.join(box,'preview')
  const file = path.join(root,'card.js')
  const write = text => fs.writeFileSync(file,text)
  fs.mkdirSync(root)
  write("const title = 'Draft'\nconst gap = 8\nconst count = 1\n")
  const {before} = recover('begin',root,vault,'card.js')
  console.log('1. Captured your unfinished title in an isolated example.')
  write("const title = 'Agent edit'\nconst gap = 8\nconst count = 1\n")
  const {sealed} = recover('seal',root,vault,before)
  console.log('2. Marked the end of the agent edit. You changed the count later.')
  write("const title = 'Agent edit'\nconst gap = 8\nconst count = 2\n")
  const live = fs.readFileSync(file,'utf8')
  const {plan} = recover('plan',root,vault,sealed)
  const result = recover('export',root,vault,sealed,plan,output)
  assert.equal(result.status,'EXPORTED')
  assert.equal(fs.readFileSync(path.join(output,'selected/card.js'),'utf8'),live.replace('Agent edit','Draft'))
  assert.equal(fs.readFileSync(file,'utf8'),live)
  console.log('3. Recovered Draft and kept count = 2 in a new copy. Source unchanged.')
  write(live.replace('Agent edit','Your later title'))
  assert.equal(recover('plan',root,vault,sealed).status,'CONFLICT')
  console.log('4. A competing title edit stopped recovery. No files overwritten.')
  console.log('Ready. See change-guard/recovery/README.md to select your own files.')
} finally {
  fs.rmSync(box,{recursive:true,force:true})
}
