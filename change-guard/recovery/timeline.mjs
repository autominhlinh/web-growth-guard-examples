import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { runParts } from './parts.mjs'
import { directory, localPreview } from './recover.mjs'

const load = (vault,name) => {
  const p=path.join(vault,name+'.json'),s=fs.lstatSync(p)
  if(!s.isFile() || s.nlink!==1 || s.size>512)throw Error()
  return JSON.parse(fs.readFileSync(p,'utf8'))
}
export function timeline(folder,parent) {
  const root=directory(folder),store=directory(parent)
  const names=fs.readdirSync(store)
  if(names.length>2000)throw Error()
  const rows=[]
  for(const name of names) {
    const vault=path.join(store,name)
    if(!fs.lstatSync(vault).isDirectory())continue
    const st=fs.lstatSync(path.join(vault,'before.json'),{throwIfNoEntry:false})
    if(!st)continue
    const row={started:new Date(st.mtimeMs).toISOString(),status:'UNVERIFIED'}
    try {
      directory(vault)
      if(!st.isFile() || st.nlink!==1)throw Error()
      const sealedFile=fs.lstatSync(path.join(vault,'sealed.json'),{throwIfNoEntry:false})
      if(!sealedFile)row.status='OPEN'
      else {
        const {sealed,id}=load(vault,'receipt')
        if(!/^[a-f0-9]{64}$/.test(sealed))throw Error()
        const preview=localPreview(root,vault,sealed)
        if(id!==undefined && (typeof id!=='string'||!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(id)))throw Error()
        row.ended=new Date(sealedFile.mtimeMs).toISOString()
        row.status=preview.status
        if(preview.status==='READY') {
          row.parts=preview.rows.reduce((sum,x)=>sum+x.parts.length,0)
          row.id=id??sealed
          row.sealed=sealed
          row.vault=vault
        }
      }
    } catch {row.status='UNVERIFIED'}
    rows.push(row)
    if(rows.length>100)throw Error()
  }
  return rows.sort((a,b)=>b.started.localeCompare(a.started))
}
export function choose(rows,id) {
  if(typeof id!=='string' || !id)throw Error()
  const matches=rows.filter(x=>x.status==='READY' && x.id===id)
  if(matches.length!==1)throw Error()
  return matches[0]
}
if(typeof WGG_SERVER==='undefined' && process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url){
  try {
    const [mode,root,parent,id,...args]=process.argv.slice(2)
    const rows=timeline(root,parent)
    if(mode==='list' && !id) {
      console.log(JSON.stringify(rows.map(({vault,sealed,...row})=>row)))
    } else {
      const row=choose(rows,id)
      const result=runParts([mode==='preview'?'list':mode,root,row.vault,row.sealed,...args])
      console.log(JSON.stringify(result))
      if(result.status==='CONFLICT')process.exitCode=1
    }
  } catch {console.error('Select one verified checkpoint ID in a trusted parent. Check for conflicts or stale plans.');process.exitCode=2}
}
