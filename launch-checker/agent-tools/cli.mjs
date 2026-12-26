import {actions,run,persist,failure} from "./service.mjs";
import {workspace} from "./storage.mjs";
import {ensure} from "../input.mjs";

const usage="node agent-tools/cli.mjs CONFIG ALIAS|all "+[...Object.keys(actions),"save"].join("|")+" [--local | TOKEN]";
const [file,selection,action,option,...rest]=process.argv.slice(2);
if(file==="--help"){
  console.log(usage);
}else{
  try{
    ensure(!rest.length && (Object.hasOwn(actions,action)||action==="save"),"USAGE");
    if(action==="resume")ensure(selection!=="all" && option,"USAGE");
    else ensure(!option || (option==="--local" && ["scan","verify","privacy","impact","handoff"].includes(action)),"USAGE");
    if(action==="save")ensure(selection!=="all","USAGE");
    const projects=await workspace(file,selection);
    const results=[];
    for(const p of projects.values()){
      let result;
      try{
        result=action==="save"?await persist(p):await run(p,action,option==="--local",option);
        ensure(Buffer.byteLength(JSON.stringify(result))<=512000,"RESULT_LIMIT");
      }catch(e){result=failure(e);}
      results.push({project:p.alias,result});
    }
    const gate=["ERROR","BLOCK","REVIEW","CLEAR"].find(x=>results.some(r=>r.result.gate===x));
    console.log(JSON.stringify({format:"wgg-tools/v1",action,gate,results},null,2));
    process.exitCode={ERROR:1,BLOCK:2,REVIEW:3,CLEAR:0}[gate];
  }catch(e){
    console.log(JSON.stringify(failure(e)));
    process.exitCode=1;
  }
}
