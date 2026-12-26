import {join} from "node:path";
import {id,exported,json,keys,save} from "./storage.mjs";
import {doctor,impact,privacy} from "./analysis.mjs";
import {report,scan,pack} from "../core.mjs";
import {ensure} from "../input.mjs";

export const actions={
  doctor:"Detect framework, lockfile, build and test hints without running project commands.",
  scan:"Check the configured current static export and return grouped launch findings.",
  verify:"Compare current with the configured baseline. Missing pages block verification.",
  fixes:"Prepare a Markdown fix list from the current export without source text.",
  impact:"List affected pages from changes, rules and two export inventories.",
  privacy:"Check the separate sharing folder for sensitive content or incomplete inspection.",
  handoff:"Produce a fresh structured handoff with status, evidence and next steps.",
  resume:"Compare saved checkpoint fingerprints with current evidence and flag stale results."
};
export const failure=error=>({gate:"ERROR",reason:/^[A-Z_]{3,40}$/.test(error?.message)?error.message:"INPUT_ERROR"});
const finite=(value,choices)=>ensure(choices.includes(value),"BAD_CONTEXT");
async function context(p){
  if(!p.context)return {phase:0,completed:[],checks:[],blocker:"none",next:"review",permissions:[]};
  const data=await json(p.context);
  keys(data,["phase","completed","checks","blocker","next","permissions"]);
  ensure(Number.isInteger(data.phase) && data.phase>=0 && data.phase<=10000,"BAD_CONTEXT");
  for(const key of ["completed","checks","permissions"])ensure(Array.isArray(data[key]) && data[key].length<=32,"BAD_CONTEXT");
  const stages=["inspect","build","repair","test","review","verify","privacy","request_approval","handoff","done"];
  for(const stage of [...data.completed,data.next])finite(stage,stages);
  finite(data.blocker,["none","build","tests","coverage","privacy","auth","approval","cost","input"]);
  for(const test of data.checks){
    keys(test,["kind","status","commit"]);
    finite(test.kind,["unit","integration","ci","browser","manual","build"]);
    finite(test.status,["passed","failed","pending","skipped"]);
    ensure(typeof test.commit==="string" && /^[0-9a-f]{40}$/.test(test.commit),"BAD_CONTEXT");
  }
  for(const permission of data.permissions){
    keys(permission,["operation","status"]);
    finite(permission.operation,["local_edit","local_test","public_pr","merge","publish","deploy","paid_service","shared_mcp"]);
    finite(permission.status,["reported_approved","forbidden","pending"]);
  }
  return data;
}

async function checkpoint(p,local){
  const c=await context(p);
  const info=await doctor(p);
  const current=await exported(p.current,true), before=p.before?await exported(p.before,true):null;
  const review=report(await scan(current),before?await scan(before):null);
  const changes=before?impact(p,current,before,local):null;
  const guard=p.share?await privacy(p,false):null;
  const gates=[review.gate,info.gate,changes?.gate,guard?.gate??"REVIEW"];
  if(current.skipped?.length)gates.push("REVIEW");
  if(c.checks.some(t=>t.status==="failed"))gates.push("BLOCK");
  if(c.blocker!=="none" || c.checks.some(t=>t.status==="pending"))gates.push("REVIEW");
  const gate=gates.includes("BLOCK")?"BLOCK":gates.includes("REVIEW")?"REVIEW":"CLEAR";
  const digest=files=>id(JSON.stringify([files.archive,files.skipped,[...(files.assets??[])],[...files].sort(([a],[b])=>a<b?-1:a>b?1:0)]));
  const evidence={current:digest(current),before:before?digest(before):null,
    policy:id(JSON.stringify([p.root,p.current,p.before,p.share,p.rules,p.changes])),
    context:id(JSON.stringify(c)),doctor:id(JSON.stringify(info)),share:guard?.digest??null};
  const tasks=[];
  if(!guard)tasks.push("Configure a sharing folder before any publication review.");
  if(guard?.gate==="BLOCK")tasks.push("Withhold the proposed share and review flagged files locally.");
  if(review.verification?.missingPages)tasks.push("Restore missing coverage before verifying the repair.");
  if(review.findings.length)tasks.push("Review current findings and rerun the configured checks.");
  if(changes?.limited || current.skipped?.length){tasks.push("Review unmeasured asset contents.");}
  if(changes?.unmapped.length)tasks.push("Trace unmapped changes before narrowing tests.");
  if(c.checks.some(t=>t.status==="failed" || t.status==="pending"))tasks.push("Resolve or rerun outstanding checks on the current revision.");
  if(c.blocker!=="none")tasks.push("Resolve the reported blocker with the operator.");
  if(!tasks.length)tasks.push("Confirm the intended scope and review the next step with the operator.");
  return {format:"wgg-handoff/v1",project:p.alias,gate,evidence,observedAt:new Date().toISOString(),
    declaredChanges:p.changes.map(name=>local?name:id(name).slice(0,16)),
    reported:c,authority:"Historical context only. Verify authorization and revision separately before acting.",
    doctor:info,review,impact:changes,privacy:guard,tasks};
}

export async function run(p,action,local=false,token){
  ensure(Object.hasOwn(actions,action),"UNKNOWN_TOOL");
  if(action==="doctor")return doctor(p);
  if(action==="privacy")return privacy(p,local);
  if(action==="handoff")return checkpoint(p,local);
  if(action==="resume"){
    ensure(typeof token==="string" && /^[a-f0-9]{24}$/.test(token),"BAD_CHECKPOINT");
    const file=join(p.base,".wgg-handoffs",p.alias+"-"+token+".json");
    const saved=await json(file);
    ensure(saved.project===p.alias && saved.format==="wgg-handoff/v1" && id(JSON.stringify(saved)).slice(0,24)===token,"BAD_CHECKPOINT");
    ensure(["BLOCK","CLEAR","REVIEW"].includes(saved.gate) && new Date(saved.observedAt).toISOString()===saved.observedAt,"BAD_CHECKPOINT");
    const fresh=await checkpoint(p,false);
    const drift=Object.keys(fresh.evidence).filter(k=>fresh.evidence[k]!==saved.evidence[k]);
    return {gate:drift.length?"BLOCK":fresh.gate,status:drift.length?"STALE":"CURRENT",
      drift,previous:{gate:saved.gate,observedAt:saved.observedAt},fresh};
  }
  const current=await exported(p.current,action==="impact");
  if(action==="impact")return impact(p,current,await exported(p.before,true),local);
  const result=report(await scan(current),action==="verify"?await scan(await exported(p.before)):null,local && action!=="fixes");
  return action==="fixes"?{gate:result.gate,markdown:pack(result)}:result;
}

export async function persist(p){
  const record=await checkpoint(p,false);
  const token=id(JSON.stringify(record)).slice(0,24);
  ensure(Buffer.byteLength(JSON.stringify(record,null,2)+"\n")<=262144,"CHECKPOINT_LIMIT");
  await save(p,record);
  return {gate:record.gate,project:p.alias,token,observedAt:record.observedAt};
}
