import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';

const here=fileURLToPath(new URL('.',import.meta.url));
const sdk=createRequire(path.resolve(here,'../launch-checker/agent-tools/package.json'));
const {Client}=await import(pathToFileURL(sdk.resolve('@modelcontextprotocol/sdk/client/index.js')));
const {StdioClientTransport}=await import(pathToFileURL(sdk.resolve('@modelcontextprotocol/sdk/client/stdio.js')));
const release=process.env.GUARD_PACKAGE||here;
const cli=path.join(release,'ai-change-guard/scripts/guard.mjs');
const server=path.join(release,process.env.GUARD_PACKAGE?'':'dist','server.cjs');
function box(t){
  const dir=fs.mkdtempSync(path.join(tmpdir(),'guard test '));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const work=path.join(dir,'site'), state=path.join(dir,'session'), rules=path.join(dir,'policy.json');
  const write=(p,text)=>fs.writeFileSync(path.join(work,p),text);
  const policy=(over={})=>fs.writeFileSync(rules,JSON.stringify({allow:['card.js'],checks:[],...over}));
  fs.mkdirSync(work);
  policy();
  write('card.js','original');
  const invoke=(code,...args)=>{
    const result=spawnSync(process.execPath,[cli,...args],{encoding:'utf8'});
    assert.equal(result.status,code,result.stdout+result.stderr);
    assert.equal(result.stderr,'');
    return JSON.parse(result.stdout);
  };
  const start=(...rest)=>invoke(0,'start',work,state,rules,...rest);
  const review=(code,...rest)=>invoke(code,'review',work,state,...rest);
  const prove=(code,js)=>invoke(code,'prove',work,state,'unit','--',process.execPath,'-e',js);
  return {dir,work,state,rules,write,policy,invoke,start,review,prove};
}
test('cannot overwrite baseline, switch projects or nest state',t=>{
  const b=box(t);
  b.start();
  b.invoke(2,'start',b.work,b.state,b.rules);
  b.invoke(2,'start',b.work,path.join(b.work,'state'),b.rules);
  const second=path.join(b.dir,'second');
  fs.mkdirSync(second);
  b.invoke(2,'review',second,b.state);
  assert.equal(b.review(0).gate,'UNCHANGED');
});
test('prior modifications, additions and deletions stay protected',t=>{
  const b=box(t);
  const clean=path.join(b.dir,'clean');
  fs.mkdirSync(clean);
  fs.writeFileSync(path.join(clean,'card.js'),'before');
  fs.writeFileSync(path.join(clean,'gone'),'lost');
  b.write('draft','hello');
  assert.equal(b.start(clean).protectedEdits,3);
  b.review(0);
  b.write('card.js','before'); b.write('gone','lost'); b.write('draft','bye');
  assert.equal(b.review(1).findings.find(f=>f.code==='PREEXISTING_EDIT').count,3);
});
test('proof lifecycle, failed recheck, writes during test and stale evidence',t=>{
  const b=box(t);
  b.policy({checks:['unit']}); b.start(); b.write('card.js','changed');
  const check=(code,status)=>assert.equal(b.review(code).evidence[0].status,status);
  check(1,'MISSING');
  b.prove(0,"console.log('private')"); check(0,'PASSED');
  b.prove(1,'process.exit(7)'); check(1,'FAILED');
  assert.equal(b.prove(1,"require('fs').writeFileSync('card.js','changed again')").stable,false);
  check(1,'STALE');
  b.prove(0,'process.exit(0)'); check(0,'PASSED');
  b.write('card.js','again'); check(1,'STALE');
});
test('private paths appear only on explicit local request',t=>{
  const b=box(t);
  b.start(); b.write('hidden.json','not-for-output');
  const report=JSON.stringify(b.review(1));
  assert.ok(!report.includes('hidden') && !report.includes('not-for-output'));
  assert.equal(b.review(1,'--paths').changes[0].path,'hidden.json');
});
test('unsafe or incomplete scope rules fail closed',t=>{
  const b=box(t);
  for (const spec of [{allow:['../']},{allow:['*']},{allow:[]},{checks:null},{cheks:[]},{allow:['src\\']},{maxChanges:0}]){
    b.policy(spec);
    assert.equal(b.invoke(2,'start',b.work,b.state,b.rules).reason,'POLICY');
  }
});
test('hardlinks, linked directories and oversized files stop review',t=>{
  const b=box(t);
  b.start();
  fs.linkSync(b.rules,path.join(b.work,'linked'));
  b.review(2);
  fs.unlinkSync(path.join(b.work,'linked'));
  const link=path.join(b.work,'linked-dir');
  fs.symlinkSync(b.state,link,process.platform==='win32'?'junction':'dir');
  b.review(2);
  fs.unlinkSync(link);
  b.write('big','x');
  fs.truncateSync(path.join(b.work,'big'),17*1024**2);
  b.review(2);
});
test('CI uses trusted policy, refuses overlapping inputs, distinct review exit',t=>{
  const b=box(t), after=path.join(b.dir,'next');
  fs.cpSync(b.work,after,{recursive:true});
  fs.writeFileSync(path.join(after,'card.js'),'two');
  const ci=(status)=>b.invoke(status,'ci',b.work,after,b.rules);
  assert.equal(ci(0).gate,'PASS');
  fs.writeFileSync(path.join(after,'page.html'),'two');
  b.policy({allow:['page.html','card.js']});
  assert.equal(ci(3).gate,'REVIEW');
  b.policy({checks:['unit']});
  assert.equal(ci(1).gate,'BLOCK');
  b.invoke(2,'ci',b.work,b.work,b.rules);
});
test('MCP SDK uses fixed root, refuses injected paths and never runs checks',async t=>{
  const b=box(t);
  b.start(); b.write('card.js','safe');
  const client=new Client({name:'test',version:'1.0.0'});
  await client.connect(new StdioClientTransport({command:process.execPath,args:[server,b.work,b.state]}));
  try{
    assert.deepEqual((await client.listTools()).tools.map(t=>t.name),['review_change']);
    const review=async(args={})=>(await client.callTool({name:'review_change',arguments:args})).structuredContent;
    assert.equal((await review()).gate,'PASS');
    assert.equal((await review({root:b.dir})).gate,'ERROR');
    assert.equal((await review({command:'ignored'})).gate,'ERROR');
    b.write('confidential.txt','sensitive');
    const r=await review();
    assert.equal(r.gate,'BLOCK');
    assert.ok(!JSON.stringify(r).includes('confidential'));
    assert.deepEqual(fs.readdirSync(b.state),['baseline.json']);
  } finally {await client.close();}
});

test('per-project installer refuses replacement or link traversal',async t=>{
  const b=box(t);
  const {install}=await import(pathToFileURL(path.join(release,'install.mjs')));
  assert.throws(()=>install('other',b.work));
  for(const [client,folder] of [['codex','.agents'],['claude','.claude'],['cursor','.cursor']]){
    install(client,b.work);
    const local=path.join(b.work,folder,'skills/ai-change-guard/scripts/guard.mjs');
    assert.deepEqual(fs.readFileSync(local),fs.readFileSync(cli));
    assert.throws(()=>install(client,b.work));
  }
  const alt=path.join(b.dir,'alt');
  fs.mkdirSync(alt);
  fs.symlinkSync(b.work,path.join(alt,'.agents'),process.platform==='win32'?'junction':'dir');
  assert.throws(()=>install('codex',alt));
});

test('recovery checks only an independent matching baseline copy',t=>{
  const b=box(t);
  const backup=path.join(b.dir,'backup');
  fs.cpSync(b.work,backup,{recursive:true});
  b.start(); b.write('card.js','new');
  const check=code=>b.invoke(code,'recovery',b.work,b.state,backup);
  assert.equal(check(0).gate,'MATCH');
  b.invoke(2,'recovery',b.work,b.state,b.work);
  fs.writeFileSync(path.join(backup,'extra'),'extra');
  assert.equal(check(1).differences,1);
  assert.equal(fs.readFileSync(path.join(b.work,'card.js'),'utf8'),'new');
});
