// Invert the selected edit against a later copy. Every offset is relative
// to the sealed post-agent text. Ambiguous alignments require human review.
function edits(base, target) {
  const width = target.length + 1
  const grid = new Uint16Array((base.length + 1) * width)
  const at = (i, j) => grid[i * width + j]
  for (let i = base.length - 1; i >= 0; --i) {
    for (let j = target.length - 1; j >= 0; --j) {
      grid[i * width + j] = base[i] === target[j]
        ? 1 + at(i + 1, j + 1) : Math.max(at(i + 1, j), at(i, j + 1))
    }
  }
  const result = []
  let i = 0, j = 0
  while (i < base.length || j < target.length) {
    const start = i, pos = j
    const length = at(i, j)
    if (!length) {
      result.push({start, end:base.length, lines:target.slice(pos)})
      break
    }
    // Find all possible first matching pairs for a longest common subsequence.
    let match
    for (let x = i; x < base.length && at(x, j) === length; x++) {
      for (let y = j; y < target.length && at(x, y) === length; y++) {
        if (base[x] === target[y] && at(x+1, y+1) === length-1) {
          if (match) return null
          match = [x, y]
        }
      }
    }
    if (!match) return null
    const [x, y] = match
    if (x !== start || y !== pos) result.push({start, end:x, lines:target.slice(pos, y)})
    i = x + 1
    j = y + 1
  }
  return result
}

export function inverse(before, sealed, current) {
  if (sealed === before || current === before) return {action:'keep', text:current}
  if (current === sealed) {
    if (before === null) return {action:'omit', text:null}
    return {action:sealed === null ? 'recover' : 'restore', text:before}
  }
  const conflict = {action:'conflict'}
  if ([before,sealed,current].includes(null)) return conflict
  const lines = [before,sealed,current].map(s => s.match(/[^\n]*\n|[^\n]+$/g) || [])
  if (lines.some(a => a.length > 1600)) return conflict
  const [original, base, now] = lines
  const undo = edits(base, original), later = edits(base, now)
  if (!undo || !later) return conflict
  const combined = [...later]
  for (const edit of undo) {
    if (later.some(e => e.start === edit.start && e.end === edit.end &&
        e.lines.join('') === edit.lines.join(''))) continue
    // Touching edits, even at an insertion boundary, may be related.
    if (later.some(e => !(e.end < edit.start || edit.end < e.start))) return conflict
    combined.push(edit)
  }
  for (const e of combined.sort((a,b) => b.start - a.start)) {
    base.splice(e.start, e.end - e.start, ...e.lines)
  }
  return {action:'merge', text:base.join('')}
}

// Number independent reversals in current-file coordinates. Derive them
// only after the full inverse has excluded all competing changes.
export function segments(current, proposed) {
  if (proposed.action === 'keep') return []
  const whole = [{whole:true, line:1}]
  if (current === null || proposed.text === null) return whole
  const [left,right] = [current,proposed.text].map(t=>t.match(/[^\n]*\n|[^\n]+$/g)||[])
  if (left.length > 1600 || right.length > 1600) return whole
  const changes = edits(left,right)
  if (!changes?.length) return whole
  return changes.map(e=>({...e,line:e.start+1,removed:e.end-e.start,inserted:e.lines.length}))
}

export function compose(row, indexes) {
  if (!Array.isArray(indexes) || !indexes.length || new Set(indexes).size!==indexes.length ||
      !indexes.every(i=>Number.isInteger(i) && i>0 && i<=row.parts.length)) throw Error('SELECTION')
  if (row.parts[0].whole) return row.text
  const lines=row.current.match(/[^\n]*\n|[^\n]+$/g)||[]
  for (const index of [...indexes].sort((a,b)=>b-a)) {
    const e=row.parts[index-1]
    lines.splice(e.start,e.end-e.start,...e.lines)
  }
  return lines.join('')
}
