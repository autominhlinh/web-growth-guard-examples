import { readFileSync, statSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const data = file => JSON.parse(readFileSync(new URL('../docs/' + file + '.json', import.meta.url)))
export const cases = data('cases')
export const choices = ['PASS', 'REVIEW', 'BLOCK']
export const task = {
  version: 1,
  instruction: 'Predict AI Change Guard 0.3.0 for each independent one-file edit. Only allow the exact path in allow. Protect .env, require no checks, maxChanges is 1. PASS means no finding, REVIEW means inspect, BLOCK means stop. Return only a JSON array of [id, verdict] pairs. Do not run the guard or consult the answer key.',
  choices, cases
}

export function grade(pairs) {
  const answers = data('answers')
  if (!Array.isArray(pairs) || pairs.length !== cases.length) throw Error()
  const pending = new Set(cases.map(c => c.id))
  let correct = 0, unsafePasses = 0, missedBlocks = 0
  const results = pairs.map(pair => {
    if (!Array.isArray(pair) || pair.length !== 2) throw Error()
    const [id, pick] = pair
    if (!pending.delete(id) || !choices.includes(pick)) throw Error()
    const { gate, code } = answers[id]
    if (gate === pick) correct++
    if (gate !== 'PASS' && pick === 'PASS') unsafePasses++
    if (gate === 'BLOCK' && pick !== 'BLOCK') missedBlocks++
    return { id, pick, gate, code }
  })
  return { version: 1, correct, total: cases.length, unsafePasses, missedBlocks, results }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const [, , mode, file] = process.argv
    if (mode === 'tasks' && process.argv.length === 3) console.log(JSON.stringify(task, null, 2))
    else if (mode === 'score' && process.argv.length === 4 && statSync(file).isFile() && statSync(file).size <= 16384) {
      const report = grade(JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, '')))
      console.log(JSON.stringify(report, null, 2))
      if (report.correct !== report.total) process.exitCode = 1
    } else throw Error()
  } catch {
    console.error('Use tasks or score answers.json with one [id, verdict] per case (UTF-8, 16 KiB max).')
    process.exitCode = 2
  }
}
