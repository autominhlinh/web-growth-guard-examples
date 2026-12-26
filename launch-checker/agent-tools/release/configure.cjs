// Print one configuration snippet. Never write client settings.
const {realpathSync,statSync}=require("node:fs");
const {join,resolve}=require("node:path");
const [client,path,alias,...extra]=process.argv.slice(2);
try{
  if(extra.length || !["codex","claude","cursor","stdio"].includes(client) ||
      !path || !alias || alias==="all" || !/^[a-z][a-z0-9-]{0,31}$/.test(alias))throw Error();
  const config=realpathSync(resolve(path));
  const server=join(__dirname,"server.cjs");
  const args=[server,config,alias];
  if(!statSync(config).isFile() || !statSync(server).isFile() || args.some(s=>/[\x00-\x1f\x7f]/.test(s)))throw Error();
  const definition={command:"node",args};
  if(client==="codex"){
    console.log("[mcp_servers.wgg_review]\ncommand = \"node\"\nargs = "+JSON.stringify(args));
  }else{
    console.log(JSON.stringify(client==="stdio"?definition:{mcpServers:{wgg_review:definition}},null,2));
  }
}catch{
  console.error("Usage: node configure.cjs codex|claude|cursor|stdio WORKSPACE_JSON SINGLE_ALIAS");
  process.exitCode=1;
}
