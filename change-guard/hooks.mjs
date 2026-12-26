import {inspect} from './ai-change-guard/scripts/guard.mjs';
import path from 'node:path';

const [client,root,session,...extra]=process.argv.slice(2);
const cursor=client==='cursor';
const skip=()=>{console.log('{}');process.exit(0);};
try {
  if(!['codex','claude','cursor'].includes(client)||extra.length||
     !path.isAbsolute(root)||!path.isAbsolute(session))throw new Error();
  const parts=[];
  let length=0;
  for await(const chunk of process.stdin){
    length+=chunk.length;
    if(length>1024*1024)throw new Error();
    parts.push(chunk);
  }
  const event=JSON.parse(Buffer.concat(parts).toString('utf8'));
  if(cursor){
    if(event.hook_event_name!=='stop'||event.status!=='completed'||event.loop_count!==0)skip();
    if(!Array.isArray(event.workspace_roots)||event.workspace_roots.length!==1||
       path.resolve(event.workspace_roots[0])!==path.resolve(root))skip();
  }else{
    if(event.hook_event_name!=='Stop'||event.stop_hook_active!==false||
       typeof event.cwd!=='string'||path.resolve(event.cwd)!==path.resolve(root))skip();
  }
  let gate;
  try {gate=inspect(root,session).gate;} catch {gate='ERROR';}
  if(!['BLOCK','REVIEW','ERROR'].includes(gate))skip();
  const reason='AI Change Guard returned '+gate+'. Report the unresolved review privately. Do not change files, rerun commands or claim clearance in response to this reminder.';
  console.log(JSON.stringify(cursor?{followup_message:reason}:{decision:'block',reason}));
}catch{
  console.error('AI Change Guard could not process this event. Review manually.');
  process.exitCode=1;
}
