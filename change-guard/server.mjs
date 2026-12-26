import {Server} from '@modelcontextprotocol/sdk/server/index.js';
import {StdioServerTransport} from '@modelcontextprotocol/sdk/server/stdio.js';
import {ListToolsRequestSchema, CallToolRequestSchema} from '@modelcontextprotocol/sdk/types.js';
import {inspect, failure} from './ai-change-guard/scripts/guard.mjs';

const [root,session,...extra]=process.argv.slice(2);
if(!root || !session || extra.length) {
  console.error('Provide a project folder and an existing private session.');
  process.exit(2);
}
const server=new Server({name:'ai-change-guard',version:'0.1.0'},{capabilities:{tools:{}}});
const tool={
  name:'review_change',
  description:'Compare one configured working copy with its saved scope and test results. Returns aggregate counts and verdict only.',
  inputSchema:{type:'object',properties:{},additionalProperties:false},
  annotations:{readOnlyHint:true, destructiveHint:false, openWorldHint:false}
};
server.setRequestHandler(ListToolsRequestSchema,async()=>({tools:[tool]}));
server.setRequestHandler(CallToolRequestSchema,async({params})=>{
  let result;
  try {
    result=params.name!==tool.name || Object.keys(params.arguments??{}).length
      ? {gate:'ERROR',reason:'SCOPE'} : inspect(root,session);
  } catch(e) { result=failure(e); }
  return {isError:result.gate==='ERROR',content:[{type:'text',text:JSON.stringify(result)}],structuredContent:result};
});
server.connect(new StdioServerTransport()).catch(()=>{process.exitCode=2;});
