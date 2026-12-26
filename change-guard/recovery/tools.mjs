import { reserve, finish } from './coordinate.mjs'
import path from 'node:path'
import { recover } from './recover.mjs'

const descriptions = {
  checkpoint_begin:'Reserve the selection first. Stop on BUSY without editing. Capture the operator-selected text files once, before editing. Writes plaintext to the private vault. Never call after work has started.',
  checkpoint_seal:'Record the end of this agent edit once, after saving and before any other writer starts. Writes a private local receipt.',
  recovery_plan:'Check the sealed selection against current files. Returns aggregate actions only. A conflict stops all recovery. Never applies edits.'
}
export function recoveryTools(root, vault, files) {
  if (!path.isAbsolute(vault) || !files.length || files.length > 64) throw Error()
  const tools = Object.entries(descriptions).map(([name,description])=>({
    name,description,inputSchema:{type:'object',properties:{},additionalProperties:false},
    annotations:{readOnlyHint:name==='recovery_plan',destructiveHint:false,openWorldHint:false}
  }))
  let before, sealed
  function call(name) {
    if (name === 'checkpoint_begin' && !before) {
      let report
      try {report=reserve(root,vault,files)}
      catch(e) {
        if(e.reason==='BUSY')return {gate:'ERROR',status:'BUSY',reason:'BUSY'}
        throw e
      }
      before = report.before
      return {status:report.status,files:report.files}
    }
    if (name === 'checkpoint_seal' && before && !sealed) {
      const report = finish(root,vault,files,before)
      sealed = report.sealed
      return {status:'SEALED'}
    }
    if (name === 'recovery_plan' && sealed) {
      const result = recover('plan',root,vault,sealed)
      const counts = {}
      for (const {action} of result.actions) counts[action] = (counts[action] || 0) + 1
      return {status:result.status,counts}
    }
    return {gate:'ERROR',reason:'SEQUENCE'}
  }
  return {tools,call}
}
