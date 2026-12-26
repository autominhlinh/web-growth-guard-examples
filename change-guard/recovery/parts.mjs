import { localPreview, exportParts } from './recover.mjs'
import { pathToFileURL } from 'node:url'

export function runParts([mode,root,vault,sealed,proof,output,...ids]) {
  if (mode==='list' && !proof && !output && !ids.length) {
    const r=localPreview(root,vault,sealed)
    if(r.status!=='READY') return r
    return {status:r.status, plan:r.plan, parts:r.rows.flatMap(row=>
      row.parts.map(({line,removed,inserted,whole},i)=>({
        id:row.number+'.'+(i+1), action:row.action, line, removed, inserted, whole
      })))}
  }
  if (mode!=='export' || !proof || !output || !ids.length) throw Error()
  const files=new Map()
  for (const id of ids) {
    if (!/^[1-9]\d?\.[1-9]\d{0,3}$/.test(id)) throw Error()
    const [number,part]=id.split('.').map(Number)
    if(!files.has(number))files.set(number,[])
    files.get(number).push(part)
  }
  const result=exportParts(root,vault,sealed,proof,output,Array.from(files,([number,indexes])=>({number,indexes})))
  if(result.status==='EXPORTED') return {status:result.status,selected:ids}
  return result
}
if(typeof WGG_SERVER==='undefined' && process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url){
  try {
    const report=runParts(process.argv.slice(2))
    console.log(JSON.stringify(report))
    if(report.status==='CONFLICT')process.exitCode=1
  } catch(e) {
    console.error(JSON.stringify({status:'ERROR',reason:e.reason||'INVALID_SELECTION'}))
    process.exitCode=2
  }
}
