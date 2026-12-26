import {test} from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,writeFile,mkdir,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {spawnSync} from "node:child_process";
import {deflateRawSync,crc32} from "node:zlib";
import {collect,zip,MAX} from "./input.mjs";
import {scan,compare,report,pack} from "./core.mjs";
import {demo} from "./demo.mjs";

const good=await scan(demo(true)), bad=await scan(demo());
const codes=x=>x.findings.map(f=>f.code).sort();
function edit(change){
  const f=demo(true);
  f.set("index.html",change(f.get("index.html")));
  return f;
}
function archive(files,method=8){
  let offset=0;
  const parts=[], directory=[];
  for(const [name,body] of files){
    const data=Buffer.from(body), value=method?deflateRawSync(data):data, key=Buffer.from(name);
    const local=Buffer.alloc(30), central=Buffer.alloc(46);
    local.writeUInt32LE(0x04034b50);
    local.writeUInt16LE(20,4);
    local.writeUInt16LE(method,8);
    local.writeUInt32LE(crc32(data),14);
    local.writeUInt32LE(value.length,18);
    local.writeUInt32LE(data.length,22);
    local.writeUInt16LE(key.length,26);
    central.writeUInt32LE(0x02014b50);
    local.copy(central,6,4,30);
    central.writeUInt32LE(offset,42);
    parts.push(local,key,value);
    directory.push(central,key);
    offset+=local.length+key.length+value.length;
  }
  const end=Buffer.alloc(22), cd=Buffer.concat(directory);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(directory.length/2,8);
  end.writeUInt16LE(directory.length/2,10);
  end.writeUInt32LE(cd.length,12);
  end.writeUInt32LE(offset,16);
  return Buffer.concat([...parts,cd,end]);
}
test("challenge labels",()=>{
  assert.deepEqual(codes(bad),["ALT","DESCRIPTION","LABEL","LINK","NOINDEX","ROBOTS"]);
  assert.equal(bad.decision,"BLOCK");
  assert.equal(good.decision,"CLEAR");
});
test("actual repair resolves the exact IDs",()=>{
  const v=compare(bad,good);
  assert.equal(v.result,"VERIFIED");
  assert.deepEqual(v.resolved,bad.findings.map(x=>x.id));
  assert.equal(compare(good,good).result,"NO_PRIOR_FINDINGS");
  assert.equal(compare(bad,bad).result,"UNRESOLVED");
  assert.equal(compare(good,bad).result,"REGRESSION");
});
test("missing coverage cannot prove a repair",async()=>{
  const files=edit(s=>s.replace("/walks/","/"));
  files.delete("walks/index.html");
  const v=compare(bad,await scan(files));
  assert.equal(v.result,"INCOMPLETE");
  assert.equal(v.resolved.length,0);
  assert.equal(v.unverified.length,6);
});
test("increased occurrences are a regression",async()=>{
  const f=demo();
  f.set("index.html",f.get("index.html")+'<a href="/missing/">Missing</a>');
  assert.equal(compare(bad,await scan(f)).result,"REGRESSION");
});
test("inert template and script",async()=>{
  assert.deepEqual(codes(await scan(edit(s=>s.replace("</head>",'<template><img src="bad"></template><script>throw Error("never run")</script></head>')))),[]);
});
for(const [code,from,to] of [
  ["TITLE","<title>Island notes</title>",""],
  ["DUPLICATE_TITLE","Island notes","Day walks"],
  ["CANONICAL",'rel="canonical"','rel="other"'],
  ["LANGUAGE",'lang="en"','lang=""'],
  ["VIEWPORT","device-width","1024"],
  ["H1","<h1>Island notes</h1>",""],
  ["BASE","</head>",'<base href="/other/"></head>'],
  ["FRAGMENT","/walks/","/walks/#lost"],
  ["ASSET","</body>",'<script src="/missing.js"></script></body>'],
  ["LOCAL","/walks/","http://127.0.0.1:3000/"],
  ["NOINDEX","</head>",'<meta name="googlebot" content="none"></head>'],
]){
  test(code,async()=>assert.ok(codes(await scan(edit(s=>s.replace(from,to)))).includes(code)));
}
test("ignore remote, mail and query, resolve nested anchor",async()=>{
  const data=await scan(edit(s=>s.replace("/walks/","walks/?lang=en#q")+'<a href="mailto:demo@example.invalid">Write</a><img alt="" src="https://example.invalid/photo">'));
  assert.equal(data.externalSkipped,2);
  assert.deepEqual(codes(data),[]);
});
test("site files and generated error pages",async()=>{
  const f=demo(true);
  f.delete("robots.txt");f.delete("sitemap.xml");
  f.set("404.html",f.get("index.html"));
  assert.deepEqual(codes(await scan(f)),["ERROR_PAGE","MAP","ROBOTS_FILE"]);
  f.set("404.html",f.get("404.html").replace("</head>",'<meta name="robots" content="noindex"></head>'));
  assert.deepEqual(codes(await scan(f)),["MAP","ROBOTS_FILE"]);
});
test("default output never echoes captured text or file names",async()=>{
  const f=demo(true);
  f.set("private-sentinel.html","<h1>Do not repeat this sentence</h1>");
  const data=await scan(f), r=report(data,bad);
  assert.doesNotMatch(JSON.stringify(r)+pack(r),/private-sentinel|Do not repeat|example\.invalid|index\.html.*private/);
  assert.match(JSON.stringify(report(data,bad,true)),/private-sentinel/);
});
for(const method of [0,8]) test("archive parity "+method,async()=>{
  assert.deepEqual(await scan(await zip(archive([...demo()].map(([p,s])=>["out/"+p,s]),method))),bad);
});
test("broken ZIP, path traversal, encryption and CRC mismatches",async()=>{
  const corrupt=archive(demo(),0); corrupt[42]^=1;
  const encrypted=archive(demo()); encrypted[6]=1;
  for(const f of [corrupt,encrypted,archive([["../index.html","hello"]]),Buffer.alloc(25),Buffer.alloc(MAX+1)])
    await assert.rejects(zip(f));
});
test("unsupported inputs fail closed",async()=>{
  await assert.rejects(scan(new Map()),/NO_EXPORT/);
  await assert.rejects(collect([{name:"index.html",size:1200000}]),/TEXT_LIMIT/);
  await assert.rejects(collect([{name:"index.html",size:1,bytes:()=>new Uint8Array([255])}]),/ENCODING/);
  await assert.rejects(collect([{name:"a"},{name:"a"}]),/DUPLICATE_FILE/);
  await assert.rejects(scan(new Map(Array.from({length:101},(_,i)=>[i+".html",""]))),/TEXT_LIMIT/);
});
test("excluded data is never read",async()=>{
  const dead=()=>assert.fail("read an unrelated file");
  await collect([".env",".git/secret.html","node_modules/x.html","notes.txt","vendor/a.html"].map(name=>({name,bytes:dead})));
});
test("CLI folder and ZIP parity, exit codes and before report",async t=>{
  const root=await mkdtemp(join(tmpdir(),"wgg-launch-"));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const folder=join(root,"out");
  await mkdir(join(folder,"walks"),{recursive:true});
  for(const [p,body] of demo()) await writeFile(join(folder,p),body);
  const path=join(root,"fixed.zip");
  await writeFile(path,archive(demo(true)));
  const run=(status,...args)=>{
    const r=spawnSync(process.execPath,["cli.mjs",...args],{encoding:"utf8",timeout:8000});
    assert.equal(r.status,status,r.stderr+r.stdout);
    return r.stdout;
  };
  assert.deepEqual(JSON.parse(run(2,folder)),report(bad));
  assert.deepEqual(JSON.parse(run(0,path,"--before",folder)),report(good,bad));
  assert.equal(run(2,folder,"--fix-pack"),pack(report(bad)));
  assert.equal(JSON.parse(run(1,join(root,"absent"))).decision,"ERROR");
  await writeFile(path,archive(edit(s=>s.replace("lang=","other="))));
  assert.equal(JSON.parse(run(3,path)).decision,"REVIEW");
});

test("agent gate blocks disappearing pages even when the remaining pages are clear",async()=>{
  const remaining=edit(s=>s.replace("/walks/","/"));
  remaining.delete("walks/index.html");
  const r=report(await scan(remaining),bad);
  assert.equal(r.decision,"CLEAR");
  assert.equal(r.gate,"BLOCK");
  assert.match(pack(r),/Restore missing pages/);
});
test("a new warning blocks comparison until reviewed",async()=>{
  const changed=await scan(edit(s=>s.replace('lang="en"', 'lang=""')));
  assert.equal(report(changed).gate,"REVIEW");
  assert.equal(report(changed,good).gate,"BLOCK");
});
