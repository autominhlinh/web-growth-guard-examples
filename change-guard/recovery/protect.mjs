import path from 'node:path'
import fs from 'node:fs'
import { randomUUID } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import { automatic } from './auto.mjs'
import { directory } from './recover.mjs'

export function protect(root,parent,files,command) {
  const id='run-'+randomUUID()
  const vault=path.join(directory(parent),id)
  return {id,...automatic(root,vault,files,command)}
}
export function profile(filename) {
  if(!path.isAbsolute(filename) || path.relative(filename,fs.realpathSync(filename)))throw Error()
  const st=fs.lstatSync(filename)
  if(!st.isFile() || st.nlink!==1 || st.size>32768)throw Error()
  const p=JSON.parse(fs.readFileSync(filename,'utf8'))
  if(Object.keys(p).sort().join(',')!=='files,parent,root' ||
    !path.isAbsolute(p.root) || !path.isAbsolute(p.parent))throw Error()
  const rel=path.relative(directory(p.root),filename)
  if(!path.isAbsolute(rel) && rel!=='..' && !rel.startsWith('..'+path.sep))throw Error()
  return p
}
if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url){
  const [root,parent,...args]=process.argv.slice(2)
  try {
    const split=args.indexOf('--')
    const preset=root==='--profile'
    if(preset ? split!==0 : split<1)throw Error()
    const p=preset ? profile(parent) : {root,parent,files:args.slice(0,split)}
    const result=protect(p.root,p.parent,p.files,args.slice(split+1))
    console.error(JSON.stringify(result))
    process.exitCode=result.status==='SEALED'?result.exit:2
  } catch(e) {
    const busy=e.reason==='BUSY'
    console.error(JSON.stringify({status:busy?'BUSY':'ERROR',hint:busy?
      'A selected file is reserved. Do not edit. Wait for its owner or inspect the private parent.':
      'Inspect the saved files and private parent before retrying.'}))
    process.exitCode=busy?3:2
  }
}
