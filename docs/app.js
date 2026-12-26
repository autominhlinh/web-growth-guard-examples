'use strict'
const $ = id => document.getElementById(id)
const picks = []
let cases, answers
const correct = () => picks.filter(([id, pick]) => answers[id].gate === pick).length

function download(name, value) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2)], {type:'application/json'}))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function statusBar() {
  $('pts').textContent = correct() + ' correct'
  $('track').replaceChildren(...cases.map(({id}, i) => {
    const bar = document.createElement('span')
    if (picks[i]) bar.className = picks[i][1] === answers[id].gate ? 'ok' : 'off'
    else if (i === picks.length) bar.className = 'active'
    return bar
  }))
}

function render(focus = true) {
  statusBar()
  const item = cases[picks.length]
  $('question').hidden = !item
  $('score').hidden = Boolean(item)
  if (!item) {
    $('count').textContent = 'Review complete'
    $('total').textContent = correct() + ' / ' + cases.length + ' correct'
    const missed = picks.filter(([id,p]) => answers[id].gate === 'BLOCK' && p !== 'BLOCK')
    $('detail').textContent = 'Missed blocks: ' + missed.length + '. Your call → Guard verdict'
    $('recap').replaceChildren(...picks.map(([id,p],i) => {
      const row = document.createElement('li')
      row.textContent = cases[i].topic + ' · ' + p + ' → ' + answers[id].gate
      return row
    }))
    $('total').focus()
    return
  }
  $('result').hidden = true
  $('choices').hidden = false
  $('count').textContent = item.id + ' / ' + cases.length + ' · ' + item.topic
  $('title').textContent = item.title
  $('scope').textContent = item.allow
  $('filename').textContent = item.file
  const left = item.before.split('\n')
  const right = item.after.split('\n')
  const top = [], bottom = []
  while (left.length && left[0] === right[0]) { top.push(left.shift()); right.shift() }
  while (left.length && left.at(-1) === right.at(-1)) { bottom.unshift(left.pop()); right.pop() }
  $('delta').textContent = '+' + right.length + '  −' + left.length
  $('diff').replaceChildren()
  for (const [lines, cls, mark] of [[top,'',' '],[left,'del','−'],[right,'add','+'],[bottom,'',' ']]) {
    for (const line of lines) {
      const el = document.createElement('span')
      el.className = cls
      el.dataset.mark = mark
      el.textContent = line || ' '
      $('diff').append(el)
    }
  }
  if (focus) $('title').focus()
}

for (const button of document.querySelectorAll('[data-gate]')) {
  button.onclick = () => {
    if ($('choices').hidden || !cases) return
    const {id} = cases[picks.length]
    const {gate,code,why} = answers[id]
    const pick = button.dataset.gate
    picks.push([id,pick])
    $('choices').hidden = true
    $('result').hidden = false
    $('decision').textContent = (pick === gate ? 'Correct · ' : 'You chose ' + pick + ' → ') + gate + (code ? ' · ' + code : '')
    $('reason').textContent = why
    $('next').textContent = picks.length === cases.length ? 'See results →' : 'Next case →'
    statusBar()
    $('next').focus()
  }
}
$('next').onclick = () => render()
$('again').onclick = () => { picks.length = 0; render() }
$('save').onclick = () => download('picks.json', picks)

Promise.all(['cases','answers'].map(async file => (await fetch(file + '.json')).json()))
.then(([tasks,key]) => {
  if (tasks.length !== 12 || tasks.some(c => !key[c.id])) throw Error()
  cases = tasks
  answers = key
  render(false)
  $('tasks').disabled = false
  $('tasks').onclick = () => download('tasks.json', {
    version: 1,
    instruction: 'Predict AI Change Guard 0.3.0 for each independent one-file edit. Only allow the exact path in allow. Protect .env, require no checks, maxChanges is 1. PASS means no finding, REVIEW means inspect, BLOCK means stop. Return only a JSON array of [id, verdict] pairs. Do not run the guard or consult the answer key.',
    choices: ['PASS','REVIEW','BLOCK'], cases
  })
}).catch(() => { $('count').textContent = 'Cases unavailable. Reload to try again.' })
