import fs from 'node:fs'
import path from 'node:path'
import {pathToFileURL} from 'node:url'

export function history(parent,days=30,now=Date.now()) {
  if(!Number.isInteger(days)||days<1||days>3650)throw Error()
  const dir=path.resolve(parent)
  if(!fs.lstatSync(dir).isDirectory()||path.relative(dir,fs.realpathSync(dir)))throw Error()
  const names=fs.readdirSync(dir)
  if(names.length>2000)throw Error()
  const rows=[]
  for(const name of names) {
    const folder=path.join(dir,name)
    if(!fs.lstatSync(folder).isDirectory())continue
    const stats=[]
    for(const key of ['before.json','sealed.json','receipt.json','reservation.json']) {
      const info=fs.lstatSync(path.join(folder,key),{throwIfNoEntry:false})
      if(info && (!info.isFile()||info.nlink!==1))throw Error()
      stats.push(info)
    }
    if(!stats[0])continue
    const saved=Math.max(...stats.filter(Boolean).map(s=>s.mtimeMs))
    const age=Math.floor((now-saved)/86400000)
    const state=stats[1]?'Sealed':'Open'
    rows.push({state,saved:new Date(saved).toISOString(),age,bytes:stats.reduce((n,s)=>n+(s?.size||0),0),
      advice:age<0?'Check clock':state==='Open'?'Inspect manually':age>=days?'Review retention':'Keep'})
  }
  rows.sort((a,b)=>b.saved.localeCompare(a.saved))
  return {days,bytes:rows.reduce((n,r)=>n+r.bytes,0),due:rows.filter(r=>r.advice==='Review retention').length,rows}
}

export function dashboard(report){
  const {rows,days,bytes,due}=report
  const size=n=>n<1024?n+' B':(n/1024).toFixed(1)+' KiB'
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'">
<title>Checkpoint history</title><style>
body{margin:5vw auto;width:min(92%,950px);font:16px/1.5 system-ui;background:#f2f6ff;color:#112448}h1{letter-spacing:-.045em;font-size:clamp(30px,5vw,50px);margin:0}
header{background:#12284c;color:white;padding:22px 28px;border-radius:16px 16px 0 0}header p{color:#c2efff;margin:8px 0}
section{background:white;overflow:auto}table{border-collapse:collapse;width:100%;font-variant-numeric:tabular-nums;text-align:left}
td,th{padding:15px;border-bottom:1px solid #d6dfec;white-space:nowrap}th{color:#345983}.due{background:#ffedc7}footer{font-size:14px;color:#465c74}
</style></head><body><header><h1>Checkpoint history</h1><p>${rows.length} sessions · ${size(bytes)} · ${due} due for review</p></header>
<section><table><thead><tr><th>Last write (UTC)</th><th>State</th><th>Age (days)</th><th>Storage</th><th>Next step</th></tr></thead>
<tbody>${rows.map(r=>`<tr class="${r.advice==='Review retention'?'due':''}"><td>${r.saved.slice(0,19).replace('T',' ')}</td><td>${r.state}</td><td>${r.age}</td><td>${size(r.bytes)}</td><td>${r.advice}</td></tr>`).join('') || '<tr><td colspan="5">No checkpoints in this folder.</td></tr>'}</tbody></table></section>
<footer><p>Review sealed sessions after ${days} days. Nothing is deleted automatically. Check independent backups and active work before retiring any copy.</p>
<p>Local snapshot of direct child vaults. Sizes cover checkpoint records only. State is inferred from file presence. This report does not check integrity or include file contents.</p></footer></body></html>`
}
if(typeof WGG_SERVER==='undefined' && process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
  try {
    const [, , parent,output,days='30',...extra]=process.argv
    if(extra.length||!output.endsWith('.html'))throw Error()
    const report=history(parent,Number(days))
    const target=path.resolve(output)
    if(path.relative(path.dirname(target),fs.realpathSync(path.dirname(target))))throw Error()
    const rel=path.relative(path.resolve(parent),target)
    if(!path.isAbsolute(rel)&&!rel.startsWith('..'+path.sep))throw Error()
    fs.writeFileSync(target,dashboard(report),{flag:'wx',mode:0o600})
    console.log(JSON.stringify({sessions:report.rows.length,bytes:report.bytes,due:report.due}))
  } catch {console.error('Choose a trusted vault parent, a new private HTML file outside it and 1–3650 days.');process.exitCode=2}
}
