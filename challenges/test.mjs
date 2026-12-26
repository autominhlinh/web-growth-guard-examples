import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync } from 'node:fs'
import { join, resolve, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import { spawnSync } from 'node:child_process'
import { cases, grade, task } from './run.mjs'

const answers = JSON.parse(readFileSync(new URL('../docs/answers.json', import.meta.url)))
assert.equal(cases.length, 12)
assert.deepEqual(Object.keys(answers), cases.map(c => c.id))
assert(!/"(gate|why|code)":/.test(JSON.stringify(task)))
const perfect = cases.map(c => [c.id, answers[c.id].gate])
assert.equal(grade(perfect).correct, 12)
const allPass = grade(cases.map(c => [c.id, 'PASS']))
assert.equal(allPass.unsafePasses, 9)
assert.equal(allPass.missedBlocks, 6)
for (const bad of [null, [], perfect.slice(1), ...[perfect[1], {}, ['C01','pass'], ['X','BLOCK'], [...perfect[0],1]].map(p => [p, ...perfect.slice(1)])]) {
  assert.throws(() => grade(bad))
}
if (!process.argv[2]) throw Error('Supply the path to the pinned guard.mjs')
const guard = resolve(process.argv[2])
for (const c of cases) {
  assert.match(c.file, /^(?:[a-z]+\/)?[\w-]+\.[a-z]+$/)
  const dir = mkdtempSync(join(tmpdir(), 'guard-challenge-'))
  try {
    for (const part of ['before', 'after']) {
      const file = join(dir, part, c.file)
      mkdirSync(dirname(file), { recursive: true })
      writeFileSync(file, c[part] + '\n')
    }
    writeFileSync(join(dir, 'policy.json'), JSON.stringify({ allow:[c.allow], protect:['.env'], checks:[], maxChanges:1 }))
    const result = spawnSync(process.execPath, [guard,'ci','before','after','policy.json'], { cwd:dir, timeout:15000 })
    const { gate, code } = answers[c.id]
    const report = JSON.parse(result.stdout)
    assert.equal(result.status, { PASS:0, REVIEW:3, BLOCK:1 }[gate], c.id)
    assert.equal(report.gate, gate, c.id)
    assert.equal(report.changed, 1)
    if (code) assert(report.findings.some(f => f.code === code), c.id)
    else assert.deepEqual(report.findings, [])
    console.log(c.id, gate, code || 'clear')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
