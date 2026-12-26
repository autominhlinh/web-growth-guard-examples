import {collect,zip,skip,ensure,MAX,LIMIT} from "./input.mjs";
import {scan,report,pack} from "./core.mjs";
import {demo} from "./demo.mjs";

const el=id=>document.getElementById(id);
const msg=s=>el("message").textContent=s;
function add(root,tag,content,cls){
  const n=document.createElement(tag);
  if(cls) n.className=cls;
  n.textContent=content;
  root.append(n);
  return n;
}
let baseline,current,practice,busy=false,step=0;
const repairs=[
  ["Crawlers cannot reach the site.", "robots.txt", "Disallow: /", "Allow: /", "Allow the public site", "Keep all crawlers out"],
  ["The homepage asks search engines to hide it.", "index.html", "noindex", "index", "Allow indexing", "Only rename the page"],
  ["The homepage links to a missing route.", "index.html", 'href="/trails/"', 'href="/walks/"', "Link to /walks/", "Keep /trails/"],
  ["The map on the walks page lacks a description.", "walks/index.html", 'src="/bay.svg"', 'src="/bay.svg" alt="Bay trail map"', "Add descriptive alt text", "Change the filename only"],
  ["The label points to the wrong search field.", "walks/index.html", 'for="query"', 'for="q"', "Match the input ID q", "Hide the label"],
  ["The walks page has no search description.", "walks/index.html", 'name="other"', 'name="description"', "Set the description metadata", "Add another title"]
];
function draw(){
  const r=report(current,current===baseline?null:baseline);
  const v=r.verification;
  el("name").textContent=practice?"Island Notes challenge":"Launch review";
  el("start").hidden=true;
  el("results").hidden=false;
  el("quiz").hidden=!practice;
  el("pick").hidden=true;
  el("compare").hidden=!!practice;
  el("pack").hidden=r.decision==="CLEAR" && !v?.missingPages;
  const summary=el("summary");
  summary.replaceChildren();
  const heading={BLOCK:"Fix before publishing",REVIEW:"Review these items",CLEAR:"Static checks clear"};
  const states={VERIFIED:"Repairs verified",INCOMPLETE:"Coverage incomplete",REGRESSION:"New or increased issues",UNRESOLVED:"Issues remain",NO_PRIOR_FINDINGS:"Both scans are clear"};
  summary.className=r.decision!=="CLEAR" || v?.missingPages ? "block":"";
  add(summary,"h2",v?states[v.result]:heading[r.decision]);
  const blocks=r.findings.filter(x=>x.severity==="block").length;
  add(summary,"p",r.pages+" HTML pages · "+blocks+" blocking groups · "+(r.findings.length-blocks)+" to review · "+r.internal+" local references · "+r.externalSkipped+" external references skipped");
  if(v){
    add(summary,"p",v.resolved.length+" resolved · "+v.remaining.length+" remaining · "+v.introduced.length+" new · "+v.unverified.length+" unverified · "+v.missingPages+" missing pages · "+v.addedPages+" added pages");
    if(v.missingPages) add(summary,"p","Missing from this scan: "+baseline.pages.filter(p=>!current.pages.includes(p)).slice(0,5).join(", "));
  }
  const root=el("findings");
  root.replaceChildren();
  add(root,"h2","Pre-launch checklist");
  for(const category of ["Launch","Search","Links","Accessibility"]){
    const list=current.findings.filter(x=>x.category===category);
    const details=add(root,"details","");
    details.open=!!list.length;
    add(details,"summary",category+" · "+(list.length?list.length+" to check":"No issues found"));
    if(!list.length) add(details,"p","No findings within the static checks for this group.");
    for(const item of list){
      const row=add(details,"div","","finding");
      add(row,"span",item.severity==="block"?"Block":"Review",item.severity);
      const body=add(row,"div","");
      add(body,"h3",item.title+(item.count>1?" × "+item.count:""));
      add(body,"p",item.action);
      const label=v?(v.introduced.includes(item.id)?"New · ":"Remaining · "):"";
      add(body,"small",label+(item.file||"Site root")+(item.lines.length?" · Line "+item.lines.join(", "):"")+" · "+item.code+" · "+item.id.slice(0,8));
    }
  }
  if(v?.resolved.length){
    const details=add(root,"details","");
    add(details,"summary","Resolved · "+v.resolved.length);
    for(const item of baseline.findings.filter(f=>v.resolved.includes(f.id))) add(details,"p",item.title+" · "+(item.file||"Site root"));
  }
  if(practice){
    const box=el("choices");
    box.replaceChildren();
    const task=repairs[step];
    el("quiz").querySelector("h2").textContent=task?"Repair "+(step+1)+" of 6":"Challenge complete";
    el("quiz").querySelector("p").textContent=task?task[0]:"All six finding groups were resolved. Download the comparison or check your own export.";
    if(task){
      const [question,file,from,to,right,wrong]=task;
      for(const answer of step%2?[wrong,right]:[right,wrong]){
        add(box,"button",answer,"secondary").onclick=()=>run(async()=>{
          if(answer!==right){
            el("quiz").querySelector("p").textContent=question+" That choice leaves the issue in place. Try the other repair.";
            return;
          }
          practice.set(file,practice.get(file).replace(from,to));
          current=await scan(practice);
          step++;
          draw();
        });
      }
    }
  }
  summary.focus({preventScroll:true});
  if(!practice || !step || step===repairs.length) el("results").scrollIntoView({block:"start"});
  else el("choices").querySelector("button")?.focus();
}
const errors={NO_EXPORT:"No rendered HTML found. Build the project first, then select dist, out or build.",
  TOO_MANY_FILES:"Select a smaller export with at most 2,000 entries.",ZIP_LIMIT:"Choose a valid ZIP up to 24 MiB.",
  TEXT_LIMIT:"This export exceeds the page, text or complexity limits. See How it works.",
  ENCODING:"Select UTF-8 text files.",UNSAFE_PATH:"Choose an export with ordinary relative paths.",
  DUPLICATE_FILE:"Duplicate file paths found. Choose a single export.",
  UNSUPPORTED_ZIP:"Use a standard unencrypted ZIP without links, or choose the extracted folder.",
  WRONG_DROP:"Drop one folder or one ZIP, or use the file buttons."};
async function run(fn){
  if(busy) return;
  busy=true;
  msg("Checking locally…");
  try{await fn();msg("");}
  catch(e){msg(errors[e.message] || "Could not read this export. Check the ZIP or try an extracted folder. No new result was saved."); el("message").scrollIntoView({block:"center"});}
  finally{busy=false;}
}
function entry(file,name){
  return {name,size:file.size,bytes:async()=>new Uint8Array(await file.arrayBuffer())};
}
async function readZip(f){
  ensure(f && /\.zip$/i.test(f.name),"WRONG_DROP");
  ensure(f.size<=MAX,"ZIP_LIMIT");
  return zip(new Uint8Array(await f.arrayBuffer()));
}
async function accept(files){
  const scanned=await scan(files);
  if(!baseline) baseline=scanned;
  current=scanned;
  draw();
}
for(const [id,kind] of [["folder","dirInput"],["zip","zipInput"],["againDir","dirInput"],["againZip","zipInput"]]){
  el(id).onclick=()=>{if(!busy) el(kind).click();};
}
for(const id of ["dirInput","zipInput"]) el(id).onchange=()=>run(async()=>{
  const input=el(id), list=Array.from(input.files);
  input.value="";
  if(!list.length)return;
  if(id==="zipInput") return accept(await readZip(list[0]));
  ensure(list.length<=LIMIT,"TOO_MANY_FILES");
  await accept(await collect(list.map(f=>entry(f,f.webkitRelativePath.split("/").slice(1).join("/")))));
});
async function dropped(root){
  async function* children(dir){
    if(dir.kind==="directory"){
      yield* dir.values();
      return;
    }
    const reader=dir.createReader();
    for(;;){
      const batch=await new Promise((res,rej)=>reader.readEntries(res,rej));
      if(!batch.length) return;
      yield* batch;
    }
  }
  const entries=[];
  let count=0;
  async function walk(dir,prefix){
    for await(const f of children(dir)){
      const name=prefix+f.name;
      ensure(++count<=LIMIT && name.length<=480,"TOO_MANY_FILES");
      if(skip(name))continue;
      if(f.kind==="directory" || f.isDirectory) await walk(f,name+"/");
      else {
        const file=f.kind==="file" ? await f.getFile() : await new Promise((res,rej)=>f.file(res,rej));
        entries.push(entry(file,name));
      }
    }
  }
  await walk(root,"");
  return collect(entries);
}
const drop=el("drop");
for(const event of ["dragover","drop"]) window.addEventListener(event,e=>e.preventDefault());
drop.ondragover=()=>drop.classList.add("active");
drop.ondragleave=()=>drop.classList.remove("active");
drop.ondrop=e=>{
  drop.classList.remove("active");
  const items=e.dataTransfer.items, dir=items[0]?.webkitGetAsEntry?.(), file=e.dataTransfer.files[0];
  run(async()=>{
    ensure(items.length===1,"WRONG_DROP");
    // Request the dropped handle during the event. Legacy readers can fail on file URLs.
    const handle=dir?.isDirectory ? await items[0].getAsFileSystemHandle?.().catch(()=>null) : null;
    await accept(dir?.isDirectory?await dropped(handle || dir):await readZip(file));
  });
};
el("challenge").onclick=()=>run(async()=>{practice=demo(); baseline=current=await scan(practice);draw();});
el("compare").onclick=()=>{el("pick").hidden=false; el("againDir").focus();};
el("cancel").onclick=()=>{el("pick").hidden=true;msg("");};
el("clear").onclick=()=>{
  if(busy)return;
  baseline=current=practice=null;
  step=0;
  msg("");
  for(const key of ["choices","findings","summary"]) el(key).replaceChildren();
  el("results").hidden=true;
  el("start").hidden=false;
  el("folder").focus();
};
function download(markdown){
  const r=report(current,current===baseline?null:baseline);
  const body=markdown?pack(r):JSON.stringify(r,null,2);
  const a=document.createElement("a");
  a.href=URL.createObjectURL(new Blob([body],{type:markdown?"text/markdown":"application/json"}));
  a.download=markdown?"launch-fixes.md":"launch-report.json";
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}
el("json").onclick=()=>download(false);
el("pack").onclick=()=>download(true);
