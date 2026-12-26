import {gitState,gitCounts} from './git.mjs';
import {contracts,contractChanges} from './contracts.mjs';
import {render} from './report.mjs';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const hash = value => createHash('sha256').update(value).digest('hex');
const digest = value => hash(JSON.stringify(value));
const child = (parent, target) => {
  const rel = path.relative(parent,target);
  return !rel || (!path.isAbsolute(rel) && rel !== '..' && !rel.startsWith('..'+path.sep));
};
function requireThat(ok, code) {
  if (!ok) throw Object.assign(new Error(code), {reason:code});
}
function folder(p) {
  const actual = fs.realpathSync(p);
  requireThat(fs.statSync(actual).isDirectory(), 'NOT_DIRECTORY');
  return actual;
}
function separate(a,b) {
  requireThat(!child(a,b) && !child(b,a), 'OVERLAP');
}
function load(file) {
  const stat = fs.lstatSync(file);
  requireThat(stat.isFile() && stat.size <= 8*1024**2, 'INVALID_INPUT');
  return JSON.parse(fs.readFileSync(file,'utf8'));
}
const validPath = p => typeof p === 'string' && p.length <= 512 &&
  !/[\\:*?"<>|\x00-\x1f\x7f]/u.test(p) &&
  p.split('/').every(s=>s && !/[. ]$/.test(s) && !/^(\.git|node_modules)$/i.test(s));
const matches = (rules,p) => rules.some(r=>r.endsWith('/') ? p.startsWith(r) : r===p);
function policy(obj) {
  requireThat(obj && Object.getPrototypeOf(obj)===Object.prototype &&
    Object.keys(obj).every(k=>['allow','protect','checks','maxChanges'].includes(k)), 'POLICY');
  const {allow,protect=[],checks,maxChanges=25} = obj;
  const unique = a=>Array.isArray(a) && a.length<=500 && new Set(a).size===a.length;
  requireThat(unique(allow) && allow.length && unique(protect) &&
    [...allow,...protect].every(p=>typeof p==='string' && validPath(p.replace(/\/$/,''))) &&
    unique(checks) && checks.every(k=>typeof k==='string' && /^[a-z][a-z0-9-]{0,39}$/.test(k)) &&
    Number.isSafeInteger(maxChanges) && maxChanges>0 && maxChanges<=20000,'POLICY');
  return {allow,protect,checks,maxChanges};
}

// Only regular files. Reject incomplete scans instead of issuing a partial verdict.
export function snapshot(root) {
  let total=0, count=0;
  const tree=[];
  function walk(dir, prefix, depth) {
    requireThat(depth<=48,'LIMIT');
    for (const name of fs.readdirSync(dir,{encoding:'buffer'})) {
      const leaf=name.toString();
      requireThat(Buffer.from(leaf).equals(name),'PATH');
      if (/^(\.git|node_modules)$/i.test(leaf)) continue;
      const key=prefix+leaf, file=path.join(dir,leaf);
      requireThat(++count<=20000 && validPath(key),'LIMIT_OR_PATH');
      const st=fs.lstatSync(file);
      requireThat(!st.isSymbolicLink(),'LINK');
      if (st.isDirectory()) { walk(file,key+'/',depth+1); continue; }
      requireThat(st.isFile() && st.nlink===1,'SPECIAL_FILE');
      total+=st.size;
      requireThat(st.size<=16*1024**2 && total<=256*1024**2,'LIMIT');
      const data=fs.readFileSync(file);
      const end=fs.lstatSync(file);
      requireThat(end.size===data.length && end.ctimeMs===st.ctimeMs && end.ino===st.ino,'UNSTABLE');
      const shape=contracts(key,data);
      tree.push([key,hash(data),st.mode & 0o111,...(shape?[shape]:[])]);
    }
  }
  walk(root,'',0);
  return tree.sort(([a],[b])=>a<b?-1:a>b?1:0);
}
const index = tree=>new Map(tree.map(([p,h,m])=>[p,h+':'+m]));
function delta(before,after) {
  const a=index(before), b=index(after);
  return [...new Set([...a.keys(),...b.keys()])].sort().filter(p=>a.get(p)!==b.get(p))
    .map(p=>({path:p,kind:!b.has(p)?'delete':!a.has(p)?'add':'edit'}));
}
export function compare(before,after,spec,protectedEdits=[],proofs=[],show=false,git=null) {
  const rules=policy(spec), changes=delta(before,after), prior=new Set(protectedEdits);
  const priorKeys=new Set([...prior].map(p=>p.normalize('NFC').toLowerCase()));
  const blocked=rules.protect.map(p=>p.normalize('NFC').toLowerCase());
  const flags=new Map();
  const flag=(code,severity)=>flags.set(code,{code,severity,count:1+(flags.get(code)?.count||0)});
  const shapes=tree=>new Map(tree.map(([p,,,surface])=>[p,surface]));
  const old=shapes(before), current=shapes(after);
  const staged=new Set();
  if(git){
    if(git.start.head!==git.now.head) flag('HEAD_CHANGED','BLOCK');
    const byPath=new Map(changes.map(change=>[change.path,change]));
    for(const entry of delta(git.start.index,git.now.index)){
      staged.add(entry.path);
      if(!byPath.has(entry.path))changes.push(entry);
    }
  }
  if (changes.length>rules.maxChanges) flag('CHANGE_BUDGET','BLOCK');
  for(const item of changes) {
    const {path:p,kind}=item;
    const codes=[];
    function issue(code,severity='BLOCK') { codes.push(code); flag(code,severity); }
    if(staged.has(p)) issue('INDEX_CHANGED');
    for(const [code,severity] of contractChanges(old.get(p),current.get(p)))issue(code,severity);
    if (!matches(rules.allow,p)) issue('OUT_OF_SCOPE');
    if (matches(blocked,p.normalize('NFC').toLowerCase())) issue('PROTECTED');
    if (/(^|\/)(wp-config\.php|\.env\.production)$/i.test(p))issue('SITE_CONFIG');
    if (/(^|\/)(wp-content\/(plugins|themes)\/|app\/Http\/Controllers\/)|(^|\/)(functions|web|api)\.php$/i.test(p))issue('FRAMEWORK_SURFACE','REVIEW');
    if (prior.has(p) || priorKeys.has(p.normalize('NFC').toLowerCase())) issue('PREEXISTING_EDIT');
    if (/(^|\/)(\.env($|\.)|[^/]*\.(pem|key|pfx)$|\.npmrc$|\.netrc$|credentials\.json$)/i.test(p)) issue('CREDENTIAL_PATH');
    if (/(^|\/)(migrations?|data|backups?|uploads?)\/|\.(sql|sqlite3?|db|dump)$/i.test(p)) issue('DATA');
    if (/(^|\/)(\.github|\.gitlab|\.claude|\.agents|\.cursor|\.vscode|\.codex)\/|(^|\/)(AGENTS|CLAUDE)\.md$/i.test(p)) issue('AUTOMATION');
    if (/(^|\/)(package(-lock)?\.json|(?:yarn|poetry|cargo|composer|uv)\.lock|pnpm-lock\.yaml|pyproject\.toml|requirements[^/]*\.txt|go\.(mod|sum)|Cargo\.toml|composer\.json)$/i.test(p)) issue('DEPENDENCY','REVIEW');
    if (/(^|\/)(config(s)?\/|[^/]*\.config\.|Dockerfile|\.htaccess|tsconfig\.json|\.gitignore)/i.test(p)) issue('CONFIG','REVIEW');
    if (/(^|\/)(routes?|pages?|app)\//i.test(p) || /\.html?$/i.test(p)) issue('ROUTE_SURFACE','REVIEW');
    if (kind==='delete') issue('DELETION');
    if (/(^|\/)(__tests__|tests?|spec)\//i.test(p) || /\.(spec|test)\./i.test(p)) issue('TEST_CHANGED','REVIEW');
    item.codes=codes;
  }
  const state=fingerprint(after,git?.now);
  const evidence=rules.checks.map(label=>{
    const proof=proofs.findLast(e=>e.label===label);
    const status=!proof?'MISSING':proof.state!==state?'STALE':proof.passed===true?'PASSED':'FAILED';
    if(status!=='PASSED') flag('CHECK_'+status,'BLOCK');
    return show?{label,status}:{status};
  });
  const findings=[...flags.values()];
  const gate=findings.some(f=>f.severity==='BLOCK')?'BLOCK':findings.length?'REVIEW':changes.length?'PASS':'UNCHANGED';
  return {schema:3,gate,...(git?{git:gitCounts(git.now)}:{}),changed:changes.length,protectedEdits:prior.size,findings,evidence,
    ...(show?{changes}:{} )};
}

const fingerprint=(tree,state)=>state?digest([tree,state.head,state.index]):digest(tree);
export function start(dir,target,config,clean,useGit=false) {
  const root=folder(dir), base=path.join(folder(path.dirname(path.resolve(target))),path.basename(path.resolve(target)));
  separate(root,base);
  const rules=policy(load(config)), before=snapshot(root);
  let prior=[];
  if(clean){
    const ref=folder(clean);
    separate(root,ref); separate(base,ref);
    prior=delta(snapshot(ref),before).map(x=>x.path);
  }
  const git=useGit?gitState(root):null;
  if(git)prior=[...new Set([...git.staged,...git.unstaged,...git.untracked])];
  const record={schema:3,project:hash(root),before,rules,prior,git};
  requireThat(Buffer.byteLength(JSON.stringify(record))<=8*1024**2,'LIMIT');
  fs.mkdirSync(base,{mode:0o700});
  fs.writeFileSync(path.join(base,'baseline.json'),JSON.stringify(record),{flag:'wx',mode:0o600});
  return {gate:'CAPTURED',files:before.length,protectedEdits:prior.length,reference:Boolean(clean),...(git?{git:gitCounts(git)}:{})};
}
function session(dir,target) {
  const root=folder(dir), base=folder(target);
  separate(root,base);
  const record=load(path.join(base,'baseline.json'));
  requireThat(record.schema===3 && record.project===hash(root),'WRONG_PROJECT');
  const id=digest(record), rules=policy(record.rules);
  const files=fs.readdirSync(base).filter(s=>/^proof-\d{6}\.json$/.test(s)).sort();
  requireThat(files.length<=1000,'LIMIT');
  const proofs=files.map(file=>{
    const proof=load(path.join(base,file));
    requireThat(proof.session===id,'WRONG_PROOF');
    return proof;
  });
  return {base,root,id,record,rules,proofs};
}
export function inspect(dir,target,show=false) {
  const {root,record,rules,proofs}=session(dir,target);
  const git=record.git?{start:record.git,now:gitState(root)}:null;
  return compare(record.before,snapshot(root),rules,record.prior,proofs,show,git);
}
function recovery(dir,target,backup) {
  const {root,base,record}=session(dir,target);
  const copy=folder(backup);
  separate(root,copy); separate(base,copy);
  const differences=delta(record.before,snapshot(copy)).length;
  return {gate:differences?'BLOCK':'MATCH',differences};
}
function prove(dir,target,label,sep,exe,...args) {
  const {base,root,id,rules,proofs,record}=session(dir,target);
  requireThat(rules.checks.includes(label) && sep==='--' && exe,'CHECK_ARGUMENTS');
  requireThat(proofs.length<1000,'LIMIT');
  const readState=()=>fingerprint(snapshot(root),record.git?gitState(root):null);
  const state=readState();
  const result=spawnSync(exe,args,{cwd:root,stdio:'ignore',shell:false});
  const stable=state===readState();
  const passed=stable && result.status===0 && !result.error;
  const entry={label,state,session:id,passed,exit:result.status,stable,commandHash:digest([exe,...args])};
  fs.writeFileSync(path.join(base,'proof-'+String(proofs.length).padStart(6,'0')+'.json'),
    JSON.stringify(entry),{flag:'wx',mode:0o600});
  return {gate:passed?'RECORDED':'BLOCK',stable,exit:result.status};
}
function main([op,...args]) {
  if(op==='git-start' && args.length===3)return start(...args,null,true);
  if(op==='report' && args.length===3){
    const [root,base,file]=args;
    const parent=folder(path.dirname(path.resolve(file)));
    const output=path.join(parent,path.basename(file));
    separate(folder(root),output); separate(folder(base),output);
    requireThat(/\.html$/i.test(output),'OUTPUT');
    const report=inspect(root,base);
    fs.writeFileSync(output,render(report),{flag:'wx',mode:0o600});
    return report;
  }
  if(op==='start' && [3,4].includes(args.length)) return start(...args);
  if(op==='review' && (args.length===2 || (args.length===3 && args[2]==='--paths')))
    return inspect(args[0],args[1],args.length===3);
  if(op==='prove' && args.length>=5) return prove(...args);
  if(op==='recovery' && args.length===3) return recovery(...args);
  if(op==='ci' && args.length===3) {
    const [a,b,c]=args;
    separate(folder(a),folder(b));
    return compare(snapshot(folder(a)),snapshot(folder(b)),load(c));
  }
  throw Object.assign(new Error(),{reason:'USAGE'});
}
export function failure(e) {
  return {gate:'ERROR',reason:/^[A-Z_]+$/.test(e?.reason||'')?e.reason:'INVALID_INPUT'};
}
if(typeof WGG_SERVER === "undefined" && process.argv[1] && fs.realpathSync(process.argv[1])===fileURLToPath(import.meta.url)) {
  let report;
  try { report=main(process.argv.slice(2)); } catch(e) { report=failure(e); }
  console.log(JSON.stringify(report));
  process.exitCode=({BLOCK:1,ERROR:2,REVIEW:3})[report.gate]??0;
}
