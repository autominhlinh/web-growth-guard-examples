import fs from 'node:fs'
import path from 'node:path'
import { createHash, randomUUID } from 'node:crypto'
import { recover, sealSelection, directory, safeList, disjoint } from './recover.mjs'

const key = value => createHash('sha256').update(value.normalize('NFC').toLowerCase()).digest('hex')
const fail = reason => { throw Object.assign(Error(reason), { reason }) }
const put = (p,data) => fs.writeFileSync(p,JSON.stringify(data),{flag:'wx',mode:0o600})
const record = p => {
  const st=fs.lstatSync(p)
  if(!st.isFile() || st.nlink!==1 || st.size>8192)fail('INVALID_RECORD')
  return JSON.parse(fs.readFileSync(p,'utf8'))
}

// Cooperative reservations. All writers must use the same trusted local parent.
// Never steal a claim on timeout. A stopped writer may still have live children.
function claims(folder,vault,files) {
  const root=directory(folder)
  const parent=directory(path.dirname(path.resolve(vault)))
  disjoint(root,path.resolve(vault))
  const rel=path.relative(root,parent)
  if(!path.isAbsolute(rel) && rel!=='..' && !rel.startsWith('..'+path.sep))fail('OVERLAP')
  safeList(files)
  return files.map(name=>path.join(parent,'.guard-'+key(path.join(root,name)))).sort()
}
function verify(paths,owner) {
  if(!paths.every(p=>record(p).owner===owner))fail('LOST_RESERVATION')
}
function release(paths,owner) {
  verify(paths,owner)
  for(const p of paths) fs.unlinkSync(p)
}

export function reserve(root,vault,files) {
  const paths=claims(root,vault,files)
  const held=[],owner=randomUUID()
  try {
    for(const p of paths) {
      try {put(p,{owner})}
      catch(e) { if(e.code==='EEXIST')fail('BUSY');throw e }
      held.push(p)
    }
    const r=recover('begin',root,vault,...files)
    put(path.join(vault,'reservation.json'),{owner,before:r.before})
    return r
  } catch(e) {
    release(held,owner)
    throw e
  }
}
export function finish(root,vault,files,before) {
  const paths=claims(root,vault,files)
  directory(vault)
  const {owner,before:expected}=record(path.join(vault,'reservation.json'))
  if(!/^[a-f0-9]{64}$/.test(before) || before!==expected || typeof owner!=='string')fail('WRONG_SESSION')
  verify(paths,owner)
  const r=sealSelection(root,vault,before,files)
  put(path.join(vault,'receipt.json'),{sealed:r.sealed,id:owner})
  release(paths,owner)
  return r
}
