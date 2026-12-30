'use strict'
const $ = id => document.getElementById(id)
const languages = ['English','Español','Français']
const lessons = [
  {
    title:'Did the translation break SEO?',
    brief:'Your AI assistant translated a field guide. All three pages look right. Which links would you change before publishing?',
    names:['Lantern','Linterna','Lanterne'], route:'light', art:'lamp',
    fields:[
      ['Spanish preferred page', 'The canonical link tells search engines which URL you prefer for this Spanish translation.', ['/en/light/','/es/light/','/fr/light/'], 0, 1,
        'Choose /es/light/. The current choice points away from the Spanish translation.'],
      ['French link back to English', 'English lists French as a translation. Which English page does the French version list in return?', ['No link','/fr/light/','/en/light/'], 0, 2,
        'Add /en/light/ to the French page as its English alternate. This completes the pair.']
    ],
    done:'The Spanish page now points to itself. The French page links back to the English original.',
    request:'Check /en/light/, /es/light/ and /fr/light/ in my local export. Confirm that the Spanish canonical points to /es/light/ and that the French page links back to /en/light/ with hreflang="en". Show the smallest source change and retest both conditions. Preserve the translated text. Do not deploy.'
  },
  {
    title:'Should this page be in the sitemap?',
    brief:'All three pages exist. The French article is an English fallback that the editor wants to keep out of search until translation is finished. The Spanish article is ready.',
    names:['Map','Mapa','Map'], route:'map', art:'map',
    fields:[
      ['Spanish page in sitemap', 'The Spanish translation is approved and should appear in the list of published URLs.', ['Included','Missing'], 1, 0,
        'Restore /es/map/ to the sitemap. Existing HTML alone does not guarantee a sitemap entry.'],
      ['French fallback', 'Keep the editorial rule until the French text arrives.', ['Index and list','Noindex and omit'], 1, 1,
        'The editor asked to keep this draft out of search. Keep its noindex directive and leave it out of the sitemap.']
    ],
    done:'The sitemap includes the finished article and leaves the draft out. Withholding the URL alone would not prevent indexing.',
    request:'Read the reviewed language policy first. Check /es/map/ is present in the local sitemap. Keep the unfinished /fr/map/ out of the sitemap with noindex. Report missing evidence instead of guessing. Show the retest without publishing.'
  },
  {
    title:'A new headline, the same address',
    brief:'The editor changed only the French title. All translations are complete. Decide whether anything in the page settings needs to change.',
    names:['Compass','Brújula','Boussole'], route:'north', art:'compass',
    fields:[
      ['French preferred page', 'The editor kept the existing French URL.', ['/es/north/','/fr/north/','/en/north/'], 1, 1,
        'The headline changed. The approved French address is still /fr/north/.'],
      ['English link to French', 'The French page still links back to the English guide.', ['/fr/north/','No link','/en/north/'], 0, 0,
        'Keep the link to /fr/north/. It still has a return link.']
    ],
    done:'No edit was needed here. Changing a headline did not change either address. You reviewed all three examples.',
    request:'Compare the page title, preferred address and reciprocal language links on the English and French /north/ pages. Leave a valid translation unchanged. Show evidence from the built HTML and flag any uncertainty. Do not deploy.'
  }
]
const lineArt = {
  lamp:'M31 28V19a11 11 0 0122 0v9M22 32h40l-8-9H30zM26 34l5 35h22l5-35M26 70h32l4 7H22zM42 42q-14 16 0 21q12-5 0-21M9 42l7 3m51 0 7-3M12 60l6-3m49 0 6 3',
  map:'M8 20l23-9 23 8 22-9v54L54 74l-23-9-23 9zM31 11v54m23-46v55M14 51l10-12 16 10 18-18 11 7',
  compass:'M42 7a35 35 0 1 0 .01 0M42 8v8m0 52v8M8 42h8m52 0h8M26 60l11-23 21-12-11 22zM37 37l10 10'
}
let step = 0
function node(tag, text, className) {
  const el = document.createElement(tag)
  if (text !== undefined) el.textContent = text
  if (className) el.className = className
  return el
}
function invalidate(){
  $('feedback').hidden = true
  $('feedback').replaceChildren()
  $('next').hidden = true
  $('check').hidden = false
}
function render(moveFocus) {
  const lesson = lessons[step]
  invalidate()
  $('agent').open = false
  $('copied').textContent = ''
  $('prompt').value = lesson.request
  $('title').textContent = lesson.title
  $('brief').textContent = lesson.brief
  $('file').textContent = '3 pages built'
  $('stage').textContent = 'Case ' + (step + 1) + ' of 3'
  $('pages').replaceChildren()
  $('questions').replaceChildren()
  lesson.names.forEach((name,i) => {
    const item = node('div', undefined, 'page')
    const path = '/' + ['en','es','fr'][i] + '/' + lesson.route + '/'
    const art = document.createElementNS('http://www.w3.org/2000/svg','svg')
    art.setAttribute('aria-hidden','true')
    art.setAttribute('viewBox','0 0 84 84')
    const drawing = document.createElementNS(art.namespaceURI,'path')
    drawing.setAttribute('d',lineArt[lesson.art])
    drawing.setAttribute('stroke','currentColor')
    drawing.setAttribute('stroke-width','2')
    drawing.setAttribute('fill','none')
    art.append(drawing)
    const heading = node('strong',name)
    heading.lang = step === 1 && i === 2 ? 'en' : ['en','es','fr'][i]
    item.append(node('small',languages[i]),heading,node('span',path),art)
    $('pages').append(item)
  })
  lesson.fields.forEach(([name,hint,options,start],i) => {
    const row = node('div', undefined, 'field')
    const label = node('label',name)
    label.htmlFor = 'option'+i
    label.append(node('small',hint))
    const before = node('small', '')
    before.setAttribute('aria-live','polite')
    label.append(before)
    const select = node('select')
    select.id = label.htmlFor
    options.forEach(value => select.add(new Option(value,value)))
    select.selectedIndex = start
    select.addEventListener('change',() => {
      invalidate()
      before.textContent = select.selectedIndex === start ? '' : 'Originally ' + options[start]
      select.classList.toggle('edited',select.selectedIndex !== start)
    })
    row.append(label,select)
    $('questions').append(row)
  })
  $('quiz').hidden = false
  if (moveFocus) $('title').focus()
}
$('quiz').addEventListener('submit',event => {
  event.preventDefault()
  const lesson = lessons[step]
  const box = $('feedback')
  const errors = lesson.fields.filter((field,i) => $('option'+i).selectedIndex !== field[4])
  const ok = errors.length === 0
  box.className = ok ? 'ok' : ''
  box.replaceChildren(node('strong',ok ? 'Checks passed' : errors.length === 1 ? 'One change left' : 'Two changes left'))
  if (ok) box.append(node('p',lesson.done))
  else errors.forEach(field => box.append(node('p',field[5])))
  box.hidden = false
  $('next').hidden = !ok || step === lessons.length - 1
  $('check').hidden = ok && !$('next').hidden
  if (ok && !$('next').hidden) $('next').focus()
  else box.focus()
})
$('next').onclick = () => {
  if (!$('next').hidden && step < lessons.length - 1) { step++; render(true) }
}
$('undo').onclick = () => render(true)
$('reset').onclick = () => { step = 0; render(true) }
$('copy').onclick = async () => {
  const original = step
  try {
    await navigator.clipboard.writeText($('prompt').value)
    if (step === original) $('copied').textContent = 'Copied'
  } catch {
    if (step !== original) return
    $('prompt').focus()
    $('prompt').select()
    $('copied').textContent = 'Select Copy in your browser.'
  }
}
render(false)
