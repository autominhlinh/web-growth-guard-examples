import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { recover, localPreview, exportSelected } from './recover.mjs'
import { automatic } from './auto.mjs'

const scenarios=[
  ['preserve a prior draft','draft','edited','edited','restore','draft'],
  ['keep later work on a different line','draft\nmiddle\n1','agent\nmiddle\n1','agent\nmiddle\n2','merge','draft\nmiddle\n2'],
  ['recover a deletion','draft',null,null,'recover','draft'],
  ['omit an addition',null,'agent','agent','omit',null],
  ['preserve a later user deletion','a','b',null,'conflict'],
  ['refuse a competing recreation','a',null,'c','conflict'],
  ['refuse a changed addition',null,'a','b','conflict'],
  ['detect a same-line collision','a','b','c','conflict'],
  ['leave an untouched file alone','a','a','c','keep','c'],
  ['avoid a second reversal','a','b','a','keep','a'],
  ['keep Unicode and line endings','Ω\r\nm\r\n1','π\r\nm\r\n1','π\r\nm\r\n2','merge','Ω\r\nm\r\n2'],
  ['restore an empty draft','','agent','agent','restore','']
]
const scenariosOnly = process.argv[2] === 'tasks'
if(scenariosOnly){
  console.log(JSON.stringify({version:1,instruction:'Predict the safe preview action for each independent saved file. null means absent. Return JSON pairs [id, action]. No access to real files is required.',choices:['keep','restore','recover','merge','omit','conflict'],
    cases:scenarios.map(([,before,sealed,current],i)=>({id:i+1,before,sealed,current}))},null,2))
} else if (process.argv[2]==='score' && process.argv.length===4) {
  try {
    const name=process.argv[3]
    const stat=fs.statSync(name)
    if(!stat.isFile() || stat.size>16384)throw Error()
    const pairs=JSON.parse(fs.readFileSync(name,'utf8').replace(/^\uFEFF/,''))
    if(!Array.isArray(pairs)||pairs.length!==scenarios.length)throw Error()
    const answers=new Map()
    for(const pair of pairs){
      if(!Array.isArray(pair)||pair.length!==2||!Number.isInteger(pair[0])||answers.has(pair[0])||
          !scenarios.some(row=>row[4]===pair[1]))throw Error()
      answers.set(...pair)
    }
    const errors=[]
    let missedConflicts=0
    scenarios.forEach((row,i)=>{
      const action=answers.get(i+1)
      if(!action)throw Error()
      if(action!==row[4]){
        errors.push(i+1)
        if(row[4]==='conflict')missedConflicts++
      }
    })
    console.log(JSON.stringify({correct:scenarios.length-errors.length,total:scenarios.length,missedConflicts,errors}))
    if(errors.length)process.exitCode=1
  } catch { console.error('Invalid answer sheet. Use one [id, action] pair per case.');process.exitCode=2 }
} else if (process.argv.length===2) {
  const home=fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()),'guard-safety-'))
  const files=path.join(home,'project')
  fs.mkdirSync(files)
  const file=path.join(files,'demo.txt')
  const untouched=path.join(files,'other.txt')
  fs.writeFileSync(untouched,'other draft')
  const set=value=>value===null ? fs.rmSync(file,{force:true}) : fs.writeFileSync(file,value)
  const get=f=>fs.existsSync(f)?fs.readFileSync(f,'utf8'):null
  try {
    for(const [i,[label,original,agent,user,action,expected]] of scenarios.entries()){
      const vault=path.join(home,'vault-'+i), out=path.join(home,'result-'+i)
      set(original)
      const {before}=recover('begin',files,vault,'demo.txt')
      set(agent)
      const {sealed}=recover('seal',files,vault,before)
      set(user)
      const report=localPreview(files,vault,sealed)
      assert.equal(report.actions[0].action,action,label)
      const result=exportSelected(files,vault,sealed,report.plan,out,[1])
      if(action==='conflict') {
        assert.equal(result.status,'CONFLICT')
        assert(!fs.existsSync(out))
      } else {
        assert.equal(result.status,'EXPORTED')
        assert.equal(get(path.join(out,'selected/demo.txt')),expected)
      }
      assert.equal(get(file),user)
      assert.equal(get(untouched),'other draft')
    }
    const vault=path.join(home,'auto')
    set('my draft')
    const command=[process.execPath,'-e',"require('node:fs').writeFileSync('demo.txt','agent edit');process.exitCode=7"]
    const result=automatic(files,vault,['demo.txt'],command)
    assert.equal(result.exit,7)
    assert.equal(localPreview(files,vault,result.sealed).rows[0].text,'my draft')
    set('later')
    assert.throws(()=>automatic(files,vault,['demo.txt'],command))
    assert.throws(()=>automatic(files,path.join(home,'invalid'),['../demo.txt'],command))
    assert.equal(get(file),'later')
    console.log(JSON.stringify({syntheticEdits:scenarios.length,conflicts:scenarios.filter(x=>x[4]==='conflict').length,failedCommandSealed:true,blockedInvalidStarts:2}))
  } finally { fs.rmSync(home,{recursive:true,force:true}) }
} else {
  console.error('Use safety.mjs, safety.mjs tasks or safety.mjs score answers.json')
  process.exitCode=2
}
