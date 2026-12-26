import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import { inverse, segments, compose } from './merge.mjs'

const fail = reason => { throw Object.assign(new Error(reason), {reason}) }
const check = (condition, code) => { if (!condition) fail(code) }
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex')
const fold = s => s.normalize('NFC').toLowerCase()
const stat = f => fs.lstatSync(f, {throwIfNoEntry:false})
const nested = (a,b) => {
  const rel = path.relative(a,b)
  return rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel)
}
export function directory(input) {
  const absolute = path.resolve(input)
  const actual = fs.realpathSync(absolute)
  check(fs.lstatSync(absolute).isDirectory() && path.relative(absolute,actual) === '', 'UNSAFE_FOLDER')
  return actual
}
function fresh(input) {
  const abs = path.resolve(input)
  const parent = directory(path.dirname(abs))
  const leaf = path.basename(abs)
  check(!/^(?:con|prn|aux|nul|com\d|lpt\d)$/i.test(leaf) && /^[a-zA-Z0-9_-]{1,80}$/.test(leaf) && !stat(abs), 'NEW_DIRECTORY_REQUIRED')
  return path.join(parent,leaf)
}
export function disjoint(...paths) {
  for (const a of paths) for (const b of paths) {
    if (a !== b) check(!nested(a,b), 'OVERLAP')
  }
  check(new Set(paths.map(fold)).size === paths.length, 'OVERLAP')
}

const limit = 512 * 1024
export function safeList(files) {
  check(Array.isArray(files) && files.length > 0 && files.length <= 64, 'SELECTION')
  const spelling = new Map()
  const names = new Set()
  for (const file of files) {
    check(typeof file === 'string' && file.length <= 300 && file === file.normalize('NFC'), 'SELECTION')
    check(/\.(?:[cm]?[jt]sx?|php|css|scss|html?|md|py|go|rs|vue|svelte|xml|txt)$/i.test(file), 'UNSUPPORTED_FILE')
    const parts = file.split('/')
    check(parts.length <= 24 && parts.every(p =>
      /^[\p{L}\p{N}_-][\p{L}\p{N}_. -]*$/u.test(p) && !/[. ]$/.test(p) &&
      !/^(?:con|prn|aux|nul|com\d|lpt\d|node_modules|wp-config|credentials|secrets?|private|uploads?|backups?|data|vendor|agents|claude)(?:\.|$)/i.test(p)
    ), 'UNSAFE_PATH')
    for (let n = 1; n <= parts.length; n++) {
      const prefix = parts.slice(0,n).join('/')
      const key = fold(prefix)
      check(!spelling.has(key) || spelling.get(key) === prefix, 'PATH_ALIAS')
      spelling.set(key,prefix)
    }
    check(!names.has(fold(file)), 'DUPLICATE')
    names.add(fold(file))
  }
  for (const name of names) for (const other of names) {
    check(!name.startsWith(other + '/'), 'UNSAFE_PATH')
  }
}
function read(file, max) {
  const a = stat(file)
  check(a?.isFile() && a.nlink === 1 && a.size <= max, 'UNSAFE_FILE')
  const bytes = fs.readFileSync(file)
  const b = stat(file)
  check(b && a.ino === b.ino && a.size === bytes.length && a.mtimeMs === b.mtimeMs &&
    a.ctimeMs === b.ctimeMs && b.nlink === 1, 'FILE_MOVED')
  const text = bytes.toString('utf8')
  check(!text.includes('\0') && Buffer.from(text).equals(bytes), 'NOT_TEXT')
  return text
}
function capture(root, files) {
  let bytes = 0
  return files.map(file => {
    let dir = root
    const parts = file.split('/')
    for (const [i,leaf] of parts.entries()) {
      const target = path.join(dir,leaf)
      const entry = stat(target)
      if (!entry) return null
      check(fs.readdirSync(dir).includes(leaf), 'PATH_ALIAS')
      if (i < parts.length-1) check(entry.isDirectory(), 'UNSAFE_PARENT')
      dir = target
    }
    const text = read(dir,limit)
    bytes += Buffer.byteLength(text)
    check(bytes <= 4 * 1024 * 1024, 'LIMIT')
    return text
  })
}
const put = (file,text) => fs.writeFileSync(file,text,{flag:'wx',mode:0o600})
const mkdir = dir => fs.mkdirSync(dir,{mode:0o700})
function load(file, expected) {
  const value = JSON.parse(read(file,32 * 1024 * 1024))
  check(expected && digest(value) === expected, 'CHECKPOINT_MISMATCH')
  return value
}

export function recover(mode, folder, vault, token, ...args) {
  return operate(null, mode, folder, vault, token, ...args)
}

// Only the local editor can inspect a proposal in memory. No text is
// included in CLI output, plan receipts or MCP responses.
export function localPreview(folder, vault, token) {
  return operate({}, 'plan', folder, vault, token)
}
export function exportSelected(folder, vault, token, proof, destination, numbers) {
  check(Array.isArray(numbers) && numbers.length && new Set(numbers).size === numbers.length, 'SELECTION')
  return operate({numbers}, 'export', folder, vault, token, proof, destination)
}
export function exportParts(folder,vault,token,proof,destination,selection) {
  check(Array.isArray(selection) && selection.length>0,'SELECTION')
  const numbers=selection.map(row=>row.number)
  check(new Set(numbers).size===numbers.length,'SELECTION')
  return operate({numbers,selection},'export',folder,vault,token,proof,destination)
}
export function sealSelection(root,vault,before,selection) {
  return operate({expected:selection},'seal',root,vault,before)
}
function operate(local, mode, folder, vault, token, ...args) {
  check(['begin','seal','plan','export'].includes(mode) && folder && vault && token, 'USAGE')
  const root = directory(folder)
  const store = mode === 'begin' ? fresh(vault) : directory(vault)
  disjoint(root,store)
  const origin = digest(root)
  const start = path.join(store,'before.json')
  const end = path.join(store,'sealed.json')
  if (mode === 'begin') {
    const files = [token,...args]
    safeList(files)
    const data = {version:1, origin, files, values:capture(root,files)}
    mkdir(store)
    put(start,JSON.stringify(data))
    return {status:'STARTED', files:files.length, before:digest(data)}
  }
  check(args.length === (mode === 'export' ? 2 : 0), 'USAGE')
  const seal = mode === 'seal' ? null : load(end,token)
  const before = load(start,seal ? seal.before : token)
  check(before.version === 1 && before.origin === origin, 'WRONG_ROOT')
  const { files, values } = before
  safeList(files)
  if(local?.expected)check(digest(files)===digest(local.expected),'WRONG_SELECTION')
  const current = capture(root,files)
  if (!seal) {
    const data = {before:token, values:current}
    put(end,JSON.stringify(data))
    return {status:'SEALED', sealed:digest(data)}
  }
  const proposed = current.map((text,i) => inverse(values[i],seal.values[i],text))
  const actions = proposed.map(({action},i) => ({number:i+1, action}))
  const proof = digest([token,current,proposed])
  if (actions.some(row => row.action === 'conflict')) {
    return {status:'CONFLICT',actions}
  }
  if (mode === 'plan') {
    const result = {status:'READY',actions,plan:proof}
    if (local) result.rows = proposed.map((p,i) => ({...p, file:files[i], current:current[i], number:i+1, parts:segments(current[i],p)}))
    return result
  }
  if (local) check(local.numbers.every(n=>Number.isInteger(n) && n>=1 && n<=files.length),'SELECTION')
  check(args[0] === proof, 'STALE_PLAN')
  const chosen=new Map()
  if(local?.selection) for(const {number,indexes} of local.selection) {
    const i=number-1, row=proposed[i]
    const parts=segments(current[i],row)
    const text=compose({...row,current:current[i],parts},indexes)
    chosen.set(number,{indexes,text})
  }
  const dest = fresh(args[1])
  disjoint(root,store,dest)
  mkdir(dest)
  const tree = path.join(dest,'selected')
  mkdir(tree)
  const entries = proposed.map(({action,text},i) => {
    if (local && !local.numbers.includes(i+1)) return null
    const selection=chosen.get(i+1)
    if (selection) text=selection.text
    if (text !== null) {
      const output = path.join(tree,files[i])
      fs.mkdirSync(path.dirname(output),{recursive:true,mode:0o700})
      put(output,text)
      check(read(output,limit*2) === text,'VERIFY_OUTPUT')
    }
    return {path:files[i],action,present:text!==null,...(selection?{parts:selection.indexes}:{})}
  })
  check(digest(capture(root,files)) === digest(current),'STALE_PLAN')
  // Only a completed export has a manifest. Never write through to the source.
  put(path.join(dest,'manifest.json'),JSON.stringify({version:1,plan:proof,entries:entries.filter(Boolean)},null,2))
  return {status:'EXPORTED',actions}
}
if (typeof WGG_SERVER === 'undefined' && process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    const report = recover(...process.argv.slice(2))
    console.log(JSON.stringify(report))
    process.exitCode = report.status === 'CONFLICT' ? 1 : 0
  } catch (error) {
    console.error(JSON.stringify({status:'ERROR',reason:error.reason || 'INVALID_OR_UNAVAILABLE'}))
    process.exitCode = 2
  }
}
