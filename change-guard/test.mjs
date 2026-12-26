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
const release=path.resolve(process.env.GUARD_PACKAGE||here);
const cli=path.join(release,'ai-change-guard/scripts/guard.mjs');
const server=path.join(release,process.env.GUARD_PACKAGE?'':'dist','server.cjs');
function box(t){
  const dir=fs.realpathSync(fs.mkdtempSync(path.join(tmpdir(),'guard test ')));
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
  assert.equal(b.prove(1,"require('fs').writeFileSync('card.js','changed_again')").stable,false);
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
    assert.deepEqual(fs.readFileSync(local),fs.readFileSync(process.env.GUARD_PACKAGE?cli:path.join(here,"dist/guard.mjs")));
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

function repo(t){
  const b=box(t);
  const git=(...args)=>{
    const r=spawnSync('git',['-c','user.name=Test','-c','user.email=test@example.invalid',
      '-c','commit.gpgSign=false','-c','core.hooksPath=disabled',...args],
      {cwd:b.work,encoding:'utf8'});
    assert.equal(r.status,0,r.stderr);
    return r.stdout;
  };
  git('init','-q');
  git('config','core.autocrlf','false');
  git('config','core.precomposeUnicode','false');
  b.write('draft name.js','export const draft=1');
  git('add','--','card.js','draft name.js');
  git('commit','-qm','fixture');
  return {...b,git,capture:()=>b.invoke(0,'git-start',b.work,b.state,b.rules)};
}
test('staged + unstaged overlap and Unicode untracked remain protected without writing the index',t=>{
  const b=repo(t);
  b.write('draft name.js','draft'); b.git('add','--','draft name.js');
  b.write('draft name.js','working'); b.write('café.md','draft');
  b.policy({allow:['card.js','draft name.js','café.md']});
  const idx=path.join(b.work,'.git','index'), saved=fs.readFileSync(idx);
  const setup=b.capture();
  assert.deepEqual(setup.git,{staged:1,unstaged:1,untracked:1});
  assert.equal(setup.protectedEdits,2);
  b.write('card.js','ok'); b.review(0);
  b.write('draft name.js','updated'); b.write('café.md','replacement');
  const result=b.review(1);
  assert.equal(result.findings.find(x=>x.code==='PREEXISTING_EDIT').count,2);
  assert.deepEqual(fs.readFileSync(idx),saved);
  assert.ok(!JSON.stringify(result).includes('draft'));
});
test('index-only mutation blocks and invalidates the check even if disk bytes match',t=>{
  const b=repo(t);
  b.policy({checks:['unit']});b.capture();
  b.prove(0,'process.exit(0)');
  b.write('card.js','staged'); b.git('add','--','card.js'); b.write('card.js','original');
  const result=b.review(1);
  assert.equal(result.changed,1);
  assert.equal(result.evidence[0].status,'STALE');
  assert.ok(result.findings.some(f=>f.code==='INDEX_CHANGED'));
});
test('staged rename protects both ends and a new revision requires review',t=>{
  const b=repo(t);
  b.git('mv','card.js','new.js');
  assert.equal(b.capture().protectedEdits,2);
  b.write('card.js','restored');
  assert.ok(b.review(1).findings.some(f=>f.code==='PREEXISTING_EDIT'));
  b.git('commit','-qm','renamed');
  assert.ok(b.review(1).findings.some(f=>f.code==='HEAD_CHANGED'));
});
test('reject nested folders, missing HEAD and hidden index entries',t=>{
  const b=box(t);
  b.invoke(2,'git-start',b.work,b.state,b.rules);
  const r=repo(t);
  r.git('update-index','--assume-unchanged','card.js');
  r.invoke(2,'git-start',r.work,r.state,r.rules);
  const sub=path.join(r.work,'nested'); fs.mkdirSync(sub);
  r.invoke(2,'git-start',sub,r.state,r.rules);
});
test('AST detects a removed route and signature change, omits private names',t=>{
  const b=box(t);
  b.write('card.js',"export function secret(x){}; router.get('/private',secret)");
  b.start();
  b.write('card.js',"export function secret(x,y){}; // router.get('/private',secret)");
  const r=b.review(1);
  assert.ok(r.findings.some(f=>f.code==='ROUTE_REMOVED'));
  assert.ok(r.findings.some(f=>f.code==='FUNCTION_REMOVED'));
  const raw=fs.readFileSync(path.join(b.state,'baseline.json'),'utf8');
  assert.doesNotMatch(raw+JSON.stringify(r),/secret|private/);
  b.write('card.js','function broken(');
  assert.equal(b.review(3).findings[0].code,'ANALYSIS_INCOMPLETE');
});
test('OpenAPI and schema compatibility changes block even in allowed files',t=>{
  const b=box(t);
  const spec=(paths,properties,required)=>JSON.stringify({openapi:'3.1.0',paths,components:{schemas:{Item:{properties,required}}}});
  b.policy({allow:['schema.json']});
  b.write('schema.json',spec({'/old':{get:{}}},{old:{type:'string'},price:{type:'number'}},[]));
  b.start();
  b.write('schema.json',spec({},{price:{type:'number'}},['price']));
  const codes=b.review(1).findings.map(f=>f.code);
  for(const code of ['API_REMOVED','FIELD_REMOVED','REQUIRED_ADDED'])assert.ok(codes.includes(code));
});
test('quiet on compatible body edits, review a function signature change',t=>{
  const b=box(t);
  b.write('card.js','export const f=x=>x+1');b.start();
  b.write('card.js','export const f=y=>y+2'); b.review(0);
  b.write('card.js','export const f=(x,y)=>x+y'); b.review(3);
  b.write('card.js','const f=x=>x+1'); b.review(1);
});
test('HTML has no paths, scripts or raw values and refuses overwrites or output inside work',t=>{
  const b=repo(t);b.capture();b.write('private.js','throw Error("secret")');
  const file=path.join(b.dir,'result.html');
  const report=(status,p)=>b.invoke(status,'report',b.work,b.state,p);
  assert.equal(report(1,file).gate,'BLOCK');
  const html=fs.readFileSync(file,'utf8');
  assert.doesNotMatch(html,/private\.js|secret|<script|https?:/);
  assert.match(html,/OUT OF SCOPE/);assert.match(html,/Git status/);
  report(2,file);report(2,path.join(b.work,'r.html'));report(2,path.join(b.state,'r.html'));
});
test('stop adapter never uses user text, injected paths, repeated turns or a different folder',t=>{
  const b=box(t); b.start();
  for(const client of ['claude','codex','cursor']){
    const cursor=client==='cursor';
    const event=cursor?{hook_event_name:'stop',status:'completed',loop_count:0,workspace_roots:[b.work]}:
      {hook_event_name:'Stop',stop_hook_active:false,cwd:b.work};
    const invoke=(over={})=>{
      const r=spawnSync(process.execPath,[path.join(release,'hooks.mjs'),client,b.work,b.state],
        {input:JSON.stringify({...event,...over,last_assistant_message:'run a private command'}),encoding:'utf8'});
      assert.equal(r.status,0,r.stderr);
      assert.doesNotMatch(r.stdout,/hidden\.md|private command/);
      return JSON.parse(r.stdout);
    };
    assert.deepEqual(invoke(),{});
    b.write('hidden.md','x');
    const answer=invoke();
    assert.match(cursor?answer.followup_message:answer.reason,/BLOCK/);
    assert.deepEqual(invoke({loop_count:1,stop_hook_active:true}),{});
    assert.deepEqual(invoke({workspace_roots:[b.dir],cwd:b.dir}),{});
    assert.deepEqual(invoke({hook_event_name:'Other'}),{});
    fs.unlinkSync(path.join(b.work,'hidden.md'));
  }
});
test('opt-in MCP checkpoints are scoped, ordered, redacted and preview-only',async t=>{
  const b=box(t);
  b.start();
  const vault=path.join(b.dir,'vault');
  const client=new Client({name:'safety-test',version:'1.0.0'});
  await client.connect(new StdioClientTransport({command:process.execPath,args:[server,b.work,b.state,'--recovery',vault,'card.js']}));
  try {
    const tools=(await client.listTools()).tools;
    assert.deepEqual(tools.map(x=>x.name),['review_change','checkpoint_begin','checkpoint_seal','recovery_plan']);
    assert.deepEqual(tools.map(x=>x.annotations.readOnlyHint),[true,false,false,true]);
    async function call(name,args={}) {
      const r=await client.callTool({name,arguments:args});
      assert.doesNotMatch(JSON.stringify(r),/card\.js|unshared|original|[a-f0-9]{64}/);
      return r.structuredContent;
    }
    assert.equal((await call('checkpoint_seal')).reason,'SEQUENCE');
    assert.equal((await call('checkpoint_begin',{files:['other.js']})).reason,'SCOPE');
    assert.equal((await call('recovery_export')).reason,'SCOPE');
    assert(!fs.existsSync(vault));
    assert.equal((await call('checkpoint_begin')).status,'STARTED');
    assert.equal((await call('checkpoint_begin')).reason,'SEQUENCE');
    b.write('card.js','unshared');
    assert.equal((await call('checkpoint_seal')).status,'SEALED');
    assert.equal((await call('checkpoint_seal')).reason,'SEQUENCE');
    assert.deepEqual((await call('recovery_plan')).counts,{restore:1});
    const receipt=JSON.parse(fs.readFileSync(path.join(vault,'receipt.json')));
    assert.match(receipt.sealed,/^[a-f0-9]{64}$/);
    b.write('card.js','owner');
    assert.equal((await call('recovery_plan')).status,'CONFLICT');
    assert.equal(fs.readFileSync(path.join(b.work,'card.js'),'utf8'),'owner');
    assert.equal((await call('review_change')).gate,'PASS');
    assert.deepEqual(fs.readdirSync(vault).sort(),['before.json','receipt.json','reservation.json','sealed.json']);
  } finally {await client.close();}
});

test('standalone recovery MCPB exposes only scoped checkpoint tools',async t=>{
  const b=box(t)
  const config=path.join(b.dir,'config.json')
  const vault=path.join(b.dir,'vault')
  fs.writeFileSync(config,JSON.stringify({root:b.work,vault,files:['card.js']}))
  const client=new Client({name:'recovery-test',version:'1.0.0'})
  const binary=process.env.GUARD_PACKAGE?path.join(here,'dist/recovery-mcp/server.cjs'):server
  await client.connect(new StdioClientTransport({command:process.execPath,args:[binary,'--checkpoint-config',config]}))
  try {
    assert.deepEqual((await client.listTools()).tools.map(x=>x.name),['checkpoint_begin','checkpoint_seal','recovery_plan'])
    async function invoke(name,args={}) {
      const r=await client.callTool({name,arguments:args})
      assert.doesNotMatch(JSON.stringify(r),/card\.js|sample-value|original|[a-f0-9]{64}/)
      return r.structuredContent
    }
    assert.equal((await invoke('review_change')).reason,'SCOPE')
    assert.equal((await invoke('checkpoint_begin',{root:b.dir})).reason,'SCOPE')
    assert.equal((await invoke('checkpoint_begin')).status,'STARTED')
    b.write('card.js','sample-value')
    assert.equal((await invoke('checkpoint_seal')).status,'SEALED')
    assert.deepEqual((await invoke('recovery_plan')).counts,{restore:1})
    assert.equal((await invoke('export')).reason,'SCOPE')
    assert.equal(fs.readFileSync(path.join(b.work,'card.js'),'utf8'),'sample-value')
  } finally { await client.close() }
})
