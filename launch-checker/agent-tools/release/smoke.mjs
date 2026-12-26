import {Client} from "@modelcontextprotocol/sdk/client/index.js";
import {StdioClientTransport} from "@modelcontextprotocol/sdk/client/stdio.js";
import {readFile,mkdtemp,rm,writeFile,realpath} from "node:fs/promises";
import {dirname,join,resolve} from "node:path";
import {tmpdir} from "node:os";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import assert from "node:assert/strict";
const folder=resolve(process.argv[2]??join(dirname(fileURLToPath(import.meta.url)),"../dist/portable"));
const root=await realpath(await mkdtemp(join(tmpdir(),"agent kit ")));
const call=(entry,args,status=0)=>{
  const r=spawnSync(process.execPath,[join(folder,entry),...args],{cwd:root,timeout:16000,encoding:"utf8"});
  assert.equal(r.status,status,r.stderr.slice(-500));
  return r.stdout.trim();
};
const demo=join(root,"two projects"), config=join(demo,"workspace.json"), opts=[config,"island"];
const cli=action=>JSON.parse(call("cli.mjs",[...opts,action])).results[0].result;
const client=new Client({name:"wgg-portable-test",version:"0.1.0"});
try{
  call("demo.mjs",[demo]);
  call("demo.mjs",[demo],1);
  const manifest=JSON.parse(await readFile(join(folder,"manifest.json"),"utf8"));
  const def=JSON.parse(call("configure.cjs",["stdio",...opts]));
  for(const target of ["claude","cursor"]){
    assert.deepEqual(JSON.parse(call("configure.cjs",[target,...opts])).mcpServers.wgg_review,def);
  }
  const toml=call("configure.cjs",["codex",...opts]);
  assert.ok(toml.startsWith('[mcp_servers.wgg_review]\ncommand = "node"\nargs = '));
  assert.deepEqual(JSON.parse(toml.split("args = ")[1]),def.args);
  call("configure.cjs",["stdio",config,"all"],1);
  assert.deepEqual(def.args,[join(folder,"server.cjs"),...opts]);
  const command=manifest.server.mcp_config;
  assert.equal(command.command,def.command);
  const args=command.args.map(x=>x.replace("$"+"{__dirname}",folder).replace("$"+"{user_config.workspace}",config).replace("$"+"{user_config.project}","island"));
  assert.equal(resolve(args[0]),def.args[0]);
  assert.deepEqual(args.slice(1),opts);
  assert.equal(cli("verify").verification.result,"VERIFIED");
  const {token}=cli("save");
  await client.connect(new StdioClientTransport({command:process.execPath,args,cwd:root,stderr:"pipe"}));
  const {tools}=await client.listTools();
  assert.equal(tools.length,8);
  assert.deepEqual(tools.map(t=>t.name).sort(),manifest.tools.map(t=>t.name).sort());
  const invoke=(name,extra={})=>client.callTool({name,arguments:{project:"island",...extra}});
  for(const {name} of tools){
    const result=await invoke(name,name==="wgg_resume"?{token}:{});
    assert.equal(result.isError,false);
    assert.equal(result.structuredContent.gate,"CLEAR");
    if(name==="wgg_resume")assert.equal(result.structuredContent.status,"CURRENT");
    assert.doesNotMatch(JSON.stringify(result.content),/garden|walks\/index\.html|example\.invalid/);
  }
  assert.equal((await invoke("wgg_scan",{project:"garden"})).isError,true);
  await writeFile(join(demo,"island","out","bay.svg"),"<svg/>");
  assert.equal((await invoke("wgg_resume",{token})).structuredContent.status,"STALE");
  console.log(JSON.stringify({tools:tools.length,configurations:4,scopeRefused:true,repair:"VERIFIED",resume:["CURRENT","STALE"]}));
}finally{
  await client.close();
  await rm(root,{recursive:true,force:true});
}
