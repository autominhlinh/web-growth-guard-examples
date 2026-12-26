import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,readFile,writeFile,rm,symlink,link,rename,mkdir,readdir} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join,dirname} from "node:path";
import {fileURLToPath} from "node:url";
import {spawnSync} from "node:child_process";
import {Client} from "@modelcontextprotocol/sdk/client/index.js";
import {StdioClientTransport} from "@modelcontextprotocol/sdk/client/stdio.js";
import {workspace,plain,save} from "./storage.mjs";
import {run,persist,actions} from "./service.mjs";
import {create} from "./fixtures.mjs";
const here=dirname(fileURLToPath(import.meta.url));
async function setup(t){
  const tmp=await mkdtemp(join(tmpdir(),"wgg-tools-test-"));
  t.after(()=>rm(tmp,{recursive:true,force:true}));
  const root=join(tmp,"fixture");
  await create(root);
  const config=join(root,"workspace.json");
  const list=await workspace(config,"all");
  const island=list.get("island"),garden=list.get("garden");
  const write=async(path,body)=>writeFile(join(root,path),typeof body==="string"?body:JSON.stringify(body));
  const change=async callback=>{
    const data=JSON.parse(await readFile(config,"utf8"));
    callback(data.projects);
    await write("workspace.json",data);
    return workspace(config,"all");
  };
  return {tmp,root,config,island,garden,write,change};
}
test("select one alias, refuse unknown, duplicate or misleading aliases",async t=>{
  const {config,change}=await setup(t);
  assert.equal((await workspace(config,"garden")).size,1);
  await assert.rejects(workspace(config,"other"));
  await assert.rejects(change(rows=>rows[0].alias=rows[1].alias));
  await assert.rejects(change(rows=>rows[0].alias="all"));
});
for(const [name,edit] of [
  ["relative escape",rows=>rows[0].current="../garden"],
  ["nested projects",rows=>rows[1].root="island/out"],
  ["nested export",rows=>rows[0].before="out/old"],
  ["context in project",rows=>rows[0].context="island/package.json"],
  ["shared context",rows=>rows[0].context=rows[1].context],
  ["unknown setting",rows=>rows[0].command="echo sample"],
])test(name,async t=>{const {change}=await setup(t);await assert.rejects(change(edit));});

test("doctor reads marker names, never runs or returns script bodies",async t=>{
  const {write,island,garden}=await setup(t);
  const info=await run(island,"doctor");
  assert.deepEqual(info.frameworks,["nextjs"]);
  assert.deepEqual(info.suggested,["npm run build","npm run test"]);
  assert.deepEqual((await run(garden,"doctor")).frameworks,["astro"]);
  await write("island/package.json",{scripts:{build:"sensitive-sentinel"},dependencies:{next:"*",astro:"*"}});
  await write("island/pnpm-lock.yaml","");
  const amb=await run(island,"doctor");
  assert.equal(amb.gate,"REVIEW");
  assert.equal(amb.suggested.length,0);
  assert.doesNotMatch(JSON.stringify(amb),/sentinel/);
});
test("Laravel and WordPress markers",async t=>{
  const {write,island,garden}=await setup(t);
  for(const alias of ["garden","island"])await write(alias+"/package.json",{});
  await write("island/composer.json",{require:{"laravel/framework":"*"}});
  for(const dir of ["wp-content","wp-includes"])await mkdir(join(garden.root,dir));
  assert.deepEqual((await run(island,"doctor")).frameworks,["laravel"]);
  assert.deepEqual((await run(garden,"doctor")).frameworks,["wordpress"]);
});
test("privacy blocks credentials, restricted names, local paths and binary data without echoes",async t=>{
  const {write,island,garden}=await setup(t);
  assert.equal((await run(island,"privacy")).gate,"CLEAR");
  assert.equal((await run(garden,"privacy")).gate,"BLOCK");
  await write("island/share/.env","not for output");
  await write("island/share/notes.txt",["token","password = fictitious-value","ftp://writer:sample@example.invalid","https://127.0.0.1/","/home/fiction/work","demo@example.invalid"].join("\n"));
  await write("island/share/large","x".repeat(1024*1024+1));
  await write("island/share/opaque","\0");
  const report=await run(island,"privacy");
  const codes=report.findings.flatMap(f=>f.reasons);
  for(const s of ["credential","credential_url","email","local_path","local_endpoint","restricted_name","size_limit","unreadable_or_binary"])assert.ok(codes.includes(s),s);
  assert.doesNotMatch(JSON.stringify(report),/notes\.txt|\.env|fiction|example\.invalid|127\.0\.0\.1/);
  assert.equal(report.gate,"BLOCK");
  assert.ok((await run(island,"privacy",true)).findings.some(x=>x.file===".env"));
});
test("links to other project and hard links are refused",async t=>{
  const {island,garden}=await setup(t);
  await symlink(garden.current,join(island.current,"outside"),process.platform==="win32"?"junction":"dir");
  await assert.rejects(run(island,"scan"));
  await link(join(garden.root,"package.json"),join(island.share,"outside.txt"));
  await assert.rejects(run(island,"privacy"));
});
test("impact traces a declared layout and referenced asset without paths",async t=>{
  const {island}=await setup(t);
  const r=await run(island,"impact");
  assert.equal(r.affected.length,2);
  assert.ok(r.affected.every(x=>x.reasons.includes("source_rule")));
  assert.ok(r.affected.some(x=>x.reasons.includes("reference")));
  assert.doesNotMatch(JSON.stringify(r),/walks|index\.html/);
  island.changes.push("src/unmapped.ts");
  assert.equal((await run(island,"impact",true)).gate,"REVIEW");
});
test("removed pages block comparison and impact",async t=>{
  const {island}=await setup(t);
  await rename(join(island.current,"walks"),join(island.current,"changed"));
  assert.equal((await run(island,"impact")).gate,"BLOCK");
  assert.equal((await run(island,"verify")).verification.result,"INCOMPLETE");
});
test("checkpoint survives restart and detects edits to HTML and sharing files",async t=>{
  const {config,island,write}=await setup(t);
  const saved=await persist(island);
  const p=(await workspace(config,"island")).get("island");
  assert.equal((await run(p,"resume",false,saved.token)).status,"CURRENT");
  await write("island/share/review.txt","new review");
  await write("island/out/index.html","<title>edited</title>");
  const r=await run(p,"resume",false,saved.token);
  assert.equal(r.status,"STALE");
  assert.equal(r.gate,"BLOCK");
  assert.deepEqual(r.drift.sort(),["current","share"]);
  assert.equal(r.fresh.reported.permissions[0].status,"forbidden");
});
test("handoff carries no arbitrary notes, commands, raw paths or inherited authority",async t=>{
  const {root,island,write}=await setup(t);
  const data=await run(island,"handoff");
  assert.equal(data.review.verification.result,"VERIFIED");
  assert.doesNotMatch(JSON.stringify(data),/src\/layout|walks\/|\.tsx|example\.invalid|npm run.*echo/);
  assert.ok(!JSON.stringify(data).includes(root));
  assert.match(data.authority,/Verify authorization/);
  await write("island.json",{...data.reported,note:"secret"});
  await assert.rejects(run(island,"handoff"));
});
test("history cannot silently cross projects or be rewritten",async t=>{
  const {root,island,garden}=await setup(t);
  const saved=await persist(island);
  await assert.rejects(run(garden,"resume",false,saved.token));
  const state=join(root,".wgg-handoffs");
  const file=join(state,(await readdir(state))[0]);
  await plain(file);
  await writeFile(file,"{}");
  await assert.rejects(run(island,"resume",false,saved.token));
});
test("CLI aggregate gate and offline state",async t=>{
  const {config}=await setup(t);
  function cli(status,...args){
    const r=spawnSync(process.execPath,[join(here,"cli.mjs"),config,...args],{timeout:10000,encoding:"utf8"});
    assert.equal(r.status,status,r.stdout+r.stderr);
    return JSON.parse(r.stdout);
  }
  assert.equal(cli(2,"all","verify").results.length,2);
  assert.equal(cli(1,"all","save").gate,"ERROR");
  const token=cli(0,"island","save").results[0].result.token;
  assert.equal(cli(0,"island","resume",token).results[0].result.status,"CURRENT");
});
test("official MCP SDK client connects, invokes eight tools and refuses cross-project access",async t=>{
  const {root,island,config}=await setup(t);
  const {token}=await persist(island);
  const state=join(root,".wgg-handoffs");
  const original=await readdir(state);
  const client=new Client({name:"local-smoke-test",version:"1.0.0"});
  const transport=new StdioClientTransport({command:process.execPath,args:[join(here,"server.mjs"),config,"island"],stderr:"pipe"});
  try{
    await client.connect(transport);
    const {tools}=await client.listTools();
    assert.equal(tools.length,8);
    for(const tool of tools){
      assert.deepEqual(tool.inputSchema.properties.project.enum,["island"]);
      assert.equal(tool.annotations.readOnlyHint,true);
      const action=tool.name.slice(4);
      assert.ok(Object.hasOwn(actions,action));
      const args={project:"island",...(action==="resume"?{token}:{})};
      const result=await client.callTool({name:tool.name,arguments:args});
      assert.equal(result.isError,false,JSON.stringify(result.content));
      assert.equal(result.structuredContent.gate,"CLEAR");
      assert.doesNotMatch(JSON.stringify(result.content),/garden|walks\/index\.html|example\.invalid/);
      if(action==="verify")assert.equal(result.structuredContent.verification.result,"VERIFIED");
    }
    for(const args of [{project:"garden"},{project:"island",path:"../../"},{project:"island",local:true}]){
      assert.equal((await client.callTool({name:"wgg_scan",arguments:args})).isError,true);
    }
    assert.equal((await client.callTool({name:"wgg_save",arguments:{project:"island"}})).isError,true);
    assert.deepEqual(await readdir(state),original);
  }finally{await client.close();}
});

test("same-name asset edits affect linked pages and invalidate a handoff",async t=>{
  const {write,island}=await setup(t);
  island.changes=[];
  island.rules=[];
  await write("island/out/index.html",await readFile(join(island.current,"index.html"),"utf8"));
  const saved=await persist(island);
  await write("island/out/bay.svg","<svg/>");
  const r=await run(island,"impact",true);
  assert.ok(r.affected.some(item=>item.page==="walks/index.html" && item.reasons.includes("reference")));
  assert.equal((await run(island,"resume",false,saved.token)).status,"STALE");
});
test("oversize assets force explicit review",async t=>{
  const {write,island}=await setup(t);
  await write("island/out/bay.svg","x".repeat(1024*1024+1));
  assert.equal((await run(island,"handoff")).gate,"REVIEW");
  assert.equal((await run(island,"impact")).limited,true);
});
test("a sharing folder may not overlap an export",async t=>{
  const {change}=await setup(t);
  await assert.rejects(change(rows=>rows[0].share="out/files"));
});
test("a project cannot borrow evidence, and reported failures never pass",async t=>{
  const {write,island}=await setup(t);
  const report=await run(island,"handoff");
  await write("island.json",{...report.reported,checks:[{kind:"ci",status:"failed",commit:"a".repeat(40)}]});
  assert.equal((await run(island,"handoff")).gate,"BLOCK");
});
test("MCP clients can use an explicitly selected group without mixing responses",async t=>{
  const {config}=await setup(t);
  const client=new Client({name:"group-smoke-test",version:"1.0.0"});
  try{
    await client.connect(new StdioClientTransport({command:process.execPath,args:[join(here,"server.mjs"),config,"all"],stderr:"pipe"}));
    for(const [project,gate] of [["garden","BLOCK"],["island","CLEAR"]]){
      const {structuredContent:result}=await client.callTool({name:"wgg_privacy",arguments:{project}});
      assert.equal(result.project,project);
      assert.equal(result.gate,gate);
      assert.doesNotMatch(JSON.stringify(result),/example.invalid|review.txt/);
    }
  }finally{await client.close();}
});

test("ZIP pairs use the same scanner and disclose limited asset coverage",async t=>{
  const {island,write}=await setup(t);
  const {crc32}=await import("node:zlib");
  const contents=Buffer.from("<title>Demo</title>");
  const key=Buffer.from("index.html"), head=Buffer.alloc(30),central=Buffer.alloc(46),end=Buffer.alloc(22);
  head.writeUInt32LE(0x04034b50);
  head.writeUInt16LE(20,4);
  head.writeUInt32LE(crc32(contents),14);
  head.writeUInt32LE(contents.length,18);
  head.writeUInt32LE(contents.length,22);
  head.writeUInt16LE(key.length,26);
  central.writeUInt32LE(0x02014b50);
  head.copy(central,6,4);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(1,8);
  end.writeUInt16LE(1,10);
  end.writeUInt32LE(central.length+key.length,12);
  end.writeUInt32LE(head.length+key.length+contents.length,16);
  const data=Buffer.concat([head,key,contents,central,key,end]);
  island.current=join(island.root,"out.zip");
  island.before=join(island.root,"before.zip");
  await writeFile(island.current,data);
  await writeFile(island.before,data);
  assert.equal((await run(island,"verify")).pages,1);
  assert.equal((await run(island,"impact")).limited,true);
  const checkpoint=await persist(island);
  await write("island/out.zip","malformed");
  await assert.rejects(run(island,"resume",false,checkpoint.token));
});
test("configured approval changes mark the handoff stale, never executable",async t=>{
  const {island,write}=await setup(t);
  const original=await persist(island);
  const c=(await run(island,"handoff")).reported;
  c.permissions[0].status="reported_approved";
  await write("island.json",c);
  const result=await run(island,"resume",false,original.token);
  assert.deepEqual(result.drift,["context"]);
  assert.equal(result.gate,"BLOCK");
  assert.match(result.fresh.authority,/Historical/);
});

test("exclusive checkpoint creation never replaces a prior file",async t=>{
  const {island}=await setup(t);
  const record=await run(island,"handoff");
  const path=await save(island,record);
  const before=await readFile(path);
  assert.equal((await plain(path)).nlink,1);
  await assert.rejects(save(island,record),{code:"EEXIST"});
  assert.deepEqual(await readFile(path),before);
});
