'use strict'
const byId = id => document.getElementById(id)
const route = byId('route'), copy = byId('copy'), collision = byId('collision')
const save = byId('save')
function sample(link, text) {
  return "const url = '/" + link + "';\nconst currency = 'USD';\nconst label = '" + text + "';\n\n// Keep the receipt for your records.\n"
}
function render() {
  const count = Number(route.checked) + Number(copy.checked)
  const blocked = collision.checked
  byId('current').textContent = sample(blocked ? 'express' : 'pay', 'Pay securely')
  byId('proposal').textContent = blocked ? 'Preview stopped. Review the link manually.' :
    sample(route.checked ? 'checkout' : 'pay', copy.checked ? 'Pay' : 'Pay securely')
  byId('state').textContent = blocked ? 'Conflict' : count + ' of 2 selected'
  byId('state').classList.toggle('warn', blocked)
  byId('message').textContent = blocked ? 'A later edit overlaps the agent edit. Export is blocked.' :
    count ? 'Your later note stays in the copy.' : 'Choose at least one edit to undo.'
  save.disabled = blocked || !count
}
for (const control of [route, copy, collision]) control.addEventListener('change', render)
byId('reset').onclick = () => {
  route.checked = true
  copy.checked = collision.checked = false
  render()
}
save.onclick = () => {
  render()
  if (save.disabled) return
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([byId('proposal').textContent], {type:'text/plain'}))
  link.download = 'checkout-proposal.txt'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}
render()
