import {recoveryTools} from './recovery/tools.mjs';
import {Server} from '@modelcontextprotocol/sdk/server/index.js';
import {StdioServerTransport} from '@modelcontextprotocol/sdk/server/stdio.js';
import {ListToolsRequestSchema, CallToolRequestSchema} from '@modelcontextprotocol/sdk/types.js';
import {inspect, failure} from './ai-change-guard/scripts/guard.mjs';

import fs from 'node:fs';
import path from 'node:path';
let [root,session,...extra]=process.argv.slice(2);
const standalone=root==='--checkpoint-config';
let recovery;
try {
  if(standalone){
    if(extra.length || !path.isAbsolute(session))throw Error();
    const st=fs.lstatSync(session);
    if(!st.isFile() || st.nlink!==1 || st.size>32768 || path.relative(session,fs.realpathSync(session)))throw Error();
    const config=JSON.parse(fs.readFileSync(session,'utf8'));
    if(Object.keys(config).sort().join(',')!=='files,root,vault' || !Array.isArray(config.files) ||
       !path.isAbsolute(config.root) || !path.isAbsolute(config.vault))throw Error();
    root=config.root;
    const rel=path.relative(fs.realpathSync(root),session);
    if(!path.isAbsolute(rel) && rel!=='..' && !rel.startsWith('..'+path.sep))throw Error();
    recovery=recoveryTools(root,config.vault,config.files);
  } else if(extra.length){
    if(extra[0]!=='--recovery' || extra.length<3) throw Error();
    recovery=recoveryTools(root,extra[1],extra.slice(2));
  }
} catch { console.error('Invalid recovery configuration.');process.exit(2); }
if(!root || !session) {
  console.error('Provide a project folder and an existing private session.');
  process.exit(2);
}
const server=new Server({name:standalone?'ai-change-guard-recovery':'ai-change-guard',version:'0.5.0'},{capabilities:{tools:{}}});
const tool={
  name:'review_change',
  description:'Compare one configured working copy with its saved scope and test results. Returns aggregate counts and verdict only.',
  inputSchema:{type:'object',properties:{},additionalProperties:false},
  annotations:{readOnlyHint:true, destructiveHint:false, openWorldHint:false}
};
server.setRequestHandler(ListToolsRequestSchema,async()=>({tools:[...(standalone?[]:[tool]),...(recovery?.tools??[])]}));
server.setRequestHandler(CallToolRequestSchema,async({params})=>{
  let result;
  try {
    result={gate:'ERROR',reason:'SCOPE'};
    if(!Object.keys(params.arguments??{}).length){
      if(!standalone && params.name===tool.name)result=inspect(root,session);
      else if(recovery?.tools.some(t=>t.name===params.name))result=recovery.call(params.name);
    }
  } catch(e) { result=failure(e); }
  return {isError:result.gate==='ERROR',content:[{type:'text',text:JSON.stringify(result)}],structuredContent:result};
});
server.connect(new StdioServerTransport()).catch(()=>{process.exitCode=2;});
