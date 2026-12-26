import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import { recover } from './recover.mjs'

// The operator supplies the executable and arguments directly, never via MCP.
export function automatic(root, vault, files, command) {
  if (!Array.isArray(files) || !files.length || !command.length ||
      !path.isAbsolute(command[0]) || !fs.statSync(command[0]).isFile()) throw Error()
  const {before} = recover('begin',root,vault,...files)
  const child = spawnSync(command[0],command.slice(1),{
    cwd:root, shell:false, stdio:'inherit', timeout:30*60*1000, windowsHide:true
  })
  if (child.error || child.signal || child.status === null) {
    return {status:'INCOMPLETE',before}
  }
  const {sealed} = recover('seal',root,vault,before)
  return {status:'SEALED',exit:child.status,sealed}
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const [root,vault,...args] = process.argv.slice(2)
  const split = args.indexOf('--')
  try {
    if (split < 1) throw Error()
    const result = automatic(root,vault,args.slice(0,split),args.slice(split+1))
    console.error(JSON.stringify(result))
    process.exitCode = result.status === 'SEALED' ? result.exit : 2
  } catch {
    console.error('Checkpoint unavailable. Inspect your working copy and private vault before retrying.')
    process.exitCode = 2
  }
}
