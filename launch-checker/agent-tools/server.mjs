import {Server} from "@modelcontextprotocol/sdk/server/index.js";
import {StdioServerTransport} from "@modelcontextprotocol/sdk/server/stdio.js";
import {ListToolsRequestSchema,CallToolRequestSchema} from "@modelcontextprotocol/sdk/types.js";
import {workspace,keys} from "./storage.mjs";
import {actions,failure,run} from "./service.mjs";
import {ensure} from "../input.mjs";

function response(value){
  const text=JSON.stringify(value);
  ensure(Buffer.byteLength(text)<=512000,"RESULT_LIMIT");
  return {content:[{type:"text",text}],structuredContent:value,isError:value.gate==="ERROR"};
}
async function serve(){
  const [config,selection,...rest]=process.argv.slice(2);
  ensure(config && selection && !rest.length,"USAGE");
  const projects=await workspace(config,selection);
  const aliases=[...projects.keys()];
  const server=new Server({name:"wgg-agent-tools",version:"0.1.0"},{capabilities:{tools:{}}});
  const tools=Object.entries(actions).map(([action,description])=>{
    const properties={project:{type:"string",enum:aliases}};
    if(action==="resume")properties.token={type:"string",pattern:"^[a-f0-9]{24}$"};
    return {name:"wgg_"+action,description,annotations:{readOnlyHint:true,destructiveHint:false,openWorldHint:false},
      inputSchema:{type:"object",properties,required:Object.keys(properties),additionalProperties:false}};
  });
  server.setRequestHandler(ListToolsRequestSchema,async()=>({tools}));
  let busy=false;
  server.setRequestHandler(CallToolRequestSchema,async request=>{
    if(busy)return response({gate:"ERROR",reason:"BUSY"});
    busy=true;
    try{
      const {name,arguments:args}=request.params;
      const tool=tools.find(t=>t.name===name);
      ensure(tool,"UNKNOWN_TOOL");
      keys(args,tool.inputSchema.required);
      ensure(projects.has(args.project),"UNKNOWN_PROJECT");
      const result=await run(projects.get(args.project),name.slice(4),false,args.token);
      return response({project:args.project,...result});
    }catch(e){return response(failure(e));}
    finally{busy=false;}
  });
  await server.connect(new StdioServerTransport());
}
serve().catch(()=>{console.error("Check the local project configuration and selected alias.");process.exitCode=1;});
