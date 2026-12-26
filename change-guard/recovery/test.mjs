import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { spawnSync } from 'node:child_process'
import { inverse } from './merge.mjs'
import { recover } from './recover.mjs'

const cases = [
  ['unrelated', 'x','x','y','keep','y'],
  ['addition', null,'y','y','omit',null],
  ['new user work', null,'y','z','conflict'],
  ['recovered deletion','x',null,null,'recover','x'],
  ['recreated by owner','x',null,'y','conflict'],
  ['user deleted','x','y',null,'conflict'],
  ['empty file','','x','x','restore',''],
  ['partial undo','a\nb\nc\n','d\nb\nz\n','a\nb\nz\n','merge','a\nb\nc\n'],
  ['unicode CRLF','é\r\nb\r\nc','x\r\nb\r\nc','x\r\nb\r\n界','merge','é\r\nb\r\n界'],
  ['overlap','x','y','z','conflict'],
  ['adjacent','a\nb\n','d\nb\n','d\nc\n','conflict'],
  ['ambiguous duplicate','a\nb\nc\n','a\na\nb\nc\n','a\na\nb\nd\n','conflict'],
  ['already restored','a','b','a','keep','a'],
  ['owner addition','a\nb\nc\n','a\nc\n','a\nc\nd\n','merge','a\nb\nc\nd\n'],
  ['too many lines','a\n'.repeat(1601),'b','c','conflict']
]
for (const [label,a,b,c,action,text] of cases) test(label, () => {
  const row = inverse(a,b,c)
  assert.equal(row.action,action)
  assert.equal(row.text,text)
})

function setup(t) {
  const dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()),'review-'))
  t.after(() => fs.rmSync(dir,{recursive:true,force:true}))
  const root = path.join(dir,'work')
  fs.mkdirSync(root)
  const vault = path.join(dir,'vault'), dest = path.join(dir,'export')
  const file = path.join(root,'draft.txt')
  const write = s => fs.writeFileSync(file,s)
  write('draft')
  const exec = (mode,...args) => recover(mode,root,vault,...args)
  const begin = () => exec('begin','draft.txt').before
  function sealed() {
    const token = begin()
    write('agent')
    return exec('seal',token).sealed
  }
  return {dir,root,vault,dest,file,write,exec,begin,sealed}
}

test('staged, unstaged and untracked work survive selective recovery', t => {
  const {root,exec,vault,dest,file,write} = setup(t)
  const git = (...args) => {
    const p = spawnSync('git',args,{cwd:root,encoding:'utf8'})
    assert.equal(p.status,0)
    return p.stdout
  }
  git('init','--quiet')
  git('add','draft.txt')
  write('unfinished')
  const gone = path.join(root,'old.js')
  fs.writeFileSync(gone,'untracked')
  const list = ['draft.txt','old.js','new.js']
  const before = exec('begin',...list).before
  write('agent')
  fs.unlinkSync(gone)
  fs.writeFileSync(path.join(root,'new.js'),'added')
  const token = exec('seal',before).sealed
  const index = fs.readFileSync(path.join(root,'.git/index'))
  const plan = exec('plan',token)
  assert.deepEqual(plan.actions.map(a=>a.action),['restore','recover','omit'])
  assert(!JSON.stringify(plan).includes('draft.txt'))
  assert.equal(exec('export',token,plan.plan,dest).status,'EXPORTED')
  assert.equal(fs.readFileSync(path.join(dest,'selected/draft.txt'),'utf8'),'unfinished')
  assert.equal(fs.readFileSync(path.join(dest,'selected/old.js'),'utf8'),'untracked')
  assert(!fs.existsSync(path.join(dest,'selected/new.js')))
  assert.deepEqual(fs.readFileSync(path.join(root,'.git/index')),index)
  assert.equal(fs.readFileSync(file,'utf8'),'agent')
  assert(!fs.existsSync(gone))
  assert(fs.existsSync(path.join(vault,'before.json')))
  assert.throws(()=>exec('export',token,plan.plan,dest))
})

test('stale plan and conflict cannot create an output tree', t => {
  const {exec,write,dest,sealed} = setup(t)
  const token = sealed(), plan = exec('plan',token).plan
  write('draft')
  assert.throws(()=>exec('export',token,plan,dest),/STALE_PLAN/)
  write('user')
  assert.equal(exec('export',token,plan,dest).status,'CONFLICT')
  assert(!fs.existsSync(dest))
})

test('reject modified checkpoints and seal reuse', t => {
  const {exec,vault,begin,write} = setup(t)
  const start = begin()
  write('agent')
  const {sealed} = exec('seal',start)
  assert.throws(()=>exec('seal',start))
  const f = path.join(vault,'before.json')
  fs.writeFileSync(f,fs.readFileSync(f,'utf8').replace('draft"','other"'))
  assert.throws(()=>exec('plan',sealed),/MISMATCH/)
  assert.throws(()=>exec('plan','wrong'),/MISMATCH/)
})

test('reject aliases, directories, unsafe filenames, binary and large inputs', t => {
  const {root,exec,begin,write} = setup(t)
  for (const file of ['../draft.txt','/draft.txt','dir\\f.js','.env','vendor/a.js','wp-config.php','file.md:foo.txt','private/data.txt','aux.txt','.git/a.txt']) {
    assert.throws(()=>exec('begin',file))
  }
  assert.throws(()=>exec('begin','draft.txt','Draft.txt'))
  assert.throws(()=>recover('begin',root,path.join(root,'vault'),'draft.txt'))
  for (const data of [Buffer.from([255]),'x\0y','a'.repeat(524289)]) {
    write(data)
    assert.throws(begin)
  }
})

test('reject hard links and linked parents', t => {
  const {root,exec,file,begin,dir} = setup(t)
  fs.linkSync(file,path.join(root,'other.txt'))
  assert.throws(begin,/UNSAFE_FILE/)
  fs.symlinkSync(dir,path.join(root,'linked'),'junction')
  assert.throws(()=>exec('begin','linked/x.js'),/UNSAFE_PARENT/)
})

test('in-place or overlapping output is forbidden', t => {
  const {root,exec,vault,sealed} = setup(t)
  const token = sealed(), plan = exec('plan',token).plan
  for (const output of [root,vault,path.join(root,'child'),path.join(vault,'child')]) {
    assert.throws(()=>exec('export',token,plan,output))
  }
})

test('disjoint edits preserve line content at every nonadjacent pair', () => {
  const base = Array.from({length:16},(_,i)=>'line '+i+'\n')
  for (let i=0;i<base.length;i++) for (let j=0;j<base.length;j++) {
    if (Math.abs(i-j)<2) continue
    const undo = base.with(i,'original\n'), later = base.with(j,'later\n')
    const result = inverse(undo.join(''),base.join(''),later.join(''))
    assert.equal(result.text,undo.with(j,'later\n').join(''))
  }
})

test('reject mixed directory spellings, symlink leaves and wrong workspace', t => {
  const {root,dir,exec,file,vault,begin} = setup(t)
  assert.throws(()=>exec('begin','UI/a.js','ui/b.js'),/PATH_ALIAS/)
  const other = path.join(dir,'other')
  fs.mkdirSync(other)
  const token = begin()
  assert.throws(()=>recover('seal',other,vault,token),/WRONG_ROOT/)
  fs.symlinkSync(other,path.join(root,'link.js'),'junction')
  assert.throws(()=>recover('begin',root,path.join(dir,'extra'),'link.js'),/UNSAFE_FILE/)
})

test('one collision stops the whole selection', t => {
  const {root,exec,write,dest} = setup(t)
  const second = path.join(root,'two.md')
  fs.writeFileSync(second,'initial')
  const {before} = exec('begin','draft.txt','two.md')
  write('agent')
  fs.writeFileSync(second,'agent')
  const {sealed} = exec('seal',before)
  const {plan} = exec('plan',sealed)
  fs.writeFileSync(second,'late edit')
  assert.equal(exec('export',sealed,plan,dest).status,'CONFLICT')
  assert(!fs.existsSync(dest))
})
