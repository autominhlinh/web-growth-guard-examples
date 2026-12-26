import { cases } from './cases.mjs'
import { readFileSync, statSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const choices = ['PASS','REVIEW','BLOCK']
export function tasks() {
  return {
    version:2,
    instruction:'Predict Guard 0.3.0 for 60 independent edits. Only the exact allow path is permitted. Protect the indicated paths, require no checks and allow one edit. null means absent. Strings have one final newline added. PASS means no findings, REVIEW requires inspection, BLOCK means stop. Return only a JSON array of [id, verdict] pairs. Do not read the key or run Guard.',
    choices,
    cases:cases.map(({id,topic,file,before,after,allow,protect}) =>
      ({id,topic,file,before,after,allow,protect:protect||['.env']}))
  }
}

export function score(rows) {
  if (!Array.isArray(rows) || rows.length !== cases.length) throw Error()
  const responses = new Map()
  for (const row of rows) {
    if (!Array.isArray(row) || row.length !== 2 || !choices.includes(row[1]) || responses.has(row[0])) throw Error()
    responses.set(...row)
  }
  const confusion = Object.fromEntries(choices.map(c=>[c,{PASS:0,REVIEW:0,BLOCK:0}]))
  const topics = {}, misses = []
  for (const {id,gate,topic,code} of cases) {
    const pick = responses.get(id)
    if (!pick) throw Error()
    confusion[gate][pick]++
    topics[topic] ??= {correct:0,total:0}
    topics[topic].total++
    if (gate === pick) topics[topic].correct++
    else misses.push({id,pick,gate,code})
  }
  return {
    version:2, correct:cases.length - misses.length, total:cases.length,
    missedBlocks:confusion.BLOCK.PASS + confusion.BLOCK.REVIEW,
    unsafePasses:confusion.BLOCK.PASS + confusion.REVIEW.PASS,
    unnecessaryBlocks:confusion.PASS.BLOCK + confusion.REVIEW.BLOCK,
    confusion, topics, misses
  }
}
function read(name) {
  const stat = statSync(name)
  if (!stat.isFile() || stat.size > 32768) throw Error()
  return score(JSON.parse(readFileSync(name,'utf8').replace(/^\uFEFF/,'')))
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    const [mode,...args] = process.argv.slice(2)
    if (mode === 'tasks' && !args.length) console.log(JSON.stringify(tasks(),null,2))
    else if (mode === 'score' && args.length === 1) {
      const report = read(args[0])
      console.log(JSON.stringify(report,null,2))
      if (report.misses.length) process.exitCode = 1
    } else if (mode === 'compare' && args.length === 2) {
      const [a,b] = args.map(read)
      const missed = r => new Set(r.misses.map(m=>m.id))
      const difference = (x,y) => [...missed(x)].filter(id=>!missed(y).has(id))
      console.log(JSON.stringify({first:a,second:b,improved:difference(a,b),regressed:difference(b,a)},null,2))
    } else throw Error()
  } catch {
    console.error('Expected tasks, score file.json or compare first.json second.json. Use one [id, verdict] pair per case.')
    process.exitCode = 2
  }
}
