import {join} from "node:path";
import {id,entries,decode,optional,json,plain} from "./storage.mjs";
import {ensure} from "../input.mjs";
import {parse} from "parse5";

export async function doctor(p){
  const has=async(name,dir=false)=>{
    const path=join(p.root,name);
    if(!await optional(path))return false;
    await plain(path,dir);
    return true;
  };
  const pkg=await has("package.json")?await json(join(p.root,"package.json")):{};
  const composer=await has("composer.json")?await json(join(p.root,"composer.json")):{};
  const deps={...pkg.dependencies,...pkg.devDependencies};
  const frameworks=[];
  if(deps.next || await has("next.config.js") || await has("next.config.mjs") || await has("next.config.ts"))frameworks.push("nextjs");
  if(deps.astro || await has("astro.config.mjs"))frameworks.push("astro");
  if(deps.vite && !frameworks.length)frameworks.push("vite");
  if(composer.require?.["laravel/framework"] || await has("artisan"))frameworks.push("laravel");
  if(await has("wp-content",true) && await has("wp-includes",true))frameworks.push("wordpress");
  if(!frameworks.length && await has("index.html"))frameworks.push("static");
  const managers=[];
  for(const [lock,name] of [["package-lock.json","npm"],["yarn.lock","yarn"],["pnpm-lock.yaml","pnpm"],["bun.lock","bun"],["bun.lockb","bun"]]){
    if(await has(lock) && !managers.includes(name))managers.push(name);
  }
  const scripts=["build","test","check","lint","typecheck"].filter(key=>typeof pkg.scripts?.[key]==="string");
  const exportsFound=[];
  for(const folder of ["dist","out","build","wgg-export","storage/app/wgg-export"]){
    if(await has(folder,true))exportsFound.push(folder);
  }
  const exists=!!await optional(p.current);
  if(exists)await plain(p.current,!/\.zip$/i.test(p.current));
  const conflicting=managers.length>1 || frameworks.length>1;
  return {frameworks,managers,scripts,exportsFound,configuredExport:exists,comparisonConfigured:!!p.before,
    gate:!exists || conflicting?"REVIEW":"CLEAR",
    suggested:managers.length===1 && !conflicting?scripts.map(k=>managers[0]+" run "+k):[],
    next:conflicting?"Resolve ambiguous markers with the maintainer.":exists?"Scan the configured export.":"Prepare a trusted static export before scanning."};
}

const checks=[
  ["private_key",/-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----/],
  ["token",/\b(?:github_pat_[\w]{30,}|gh[pousr]_[a-zA-Z0-9]{24,}|sk-[\w-]{22,}|AKIA[A-Z0-9]{16})\b/],
  ["credential",/(?:password|passwd|secret|api[_-]?key|access[_-]?token|authorization)["']?\s*[:=]\s*["']?[^\s"',}]{6,}|bearer\s+[a-z0-9_.-]{8,}/i],
  ["credential_url",/[a-z][a-z0-9+.-]*:\/\/[^\/\s]{1,100}:[^\/\s]{1,100}@/i],
  ["email",/[a-z0-9._%+-]{1,64}@[a-z0-9.-]{1,253}\.[a-z]{2,}/i],
  ["local_path",/(?:[a-z]:[\\/]+Users[\\/]|\/(?:home|Users)\/[^/\s]+\/|wsl\.localhost)/i],
  ["local_endpoint",/(?:https?:\/\/)(?:localhost|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(?:1[6-9]|2\d|3[01])\.\d+\.\d+|\[::1\])(?:[:/?#]|$)/i],
];
const restricted=/(?:^|\/)(?:\.env(?:\.[^/]*)?|\.git|\.npmrc|\.ssh|\.wgg-handoffs|id_rsa|credentials\.json|[^/]*\.(?:key|pfx|pem|bak|sql|sqlite3?|map))(?:\/|$)/i;
export async function privacy(p,local=false){
  ensure(p.share,"NO_SHARE");
  const files=await entries(p.share,true);
  let budget=8*1024*1024, scanned=0;
  const findings=[], signatures=[];
  for(const f of files){
    const reasons=new Set();
    signatures.push([f.name,f.size]);
    if(restricted.test(f.name)) reasons.add("restricted_name");
    for(const [name,pattern] of checks)if(pattern.test(f.name))reasons.add(name);
    if(!reasons.has("restricted_name")){
      if(f.size>Math.min(budget,1024*1024))reasons.add("size_limit");
      else{
        budget-=f.size;
        const raw=await f.bytes();
        signatures.at(-1).push(id(raw));
        let text;
        try{text=decode(raw);}catch{}
        if(text===undefined || text.includes("\0")) reasons.add("unreadable_or_binary");
        else{
          scanned++;
          for(const [name,pattern] of checks)if(pattern.test(text))reasons.add(name);
        }
      }
    }
    if(reasons.size)findings.push({fileId:id(f.name).slice(0,16),...(local?{file:f.name}:{}),reasons:[...reasons]});
  }
  return {gate:findings.length || !files.length?"BLOCK":"CLEAR",files:files.length,scanned,findings,digest:id(JSON.stringify(signatures)),
    reminder:"A clean pattern check still requires manual review of names, ownership and content."};
}

function references(html,page){
  const stack=[parse(html)], refs=new Set();
  while(stack.length){
    const n=stack.pop();
    for(const attr of n.attrs??[]){
      if(!["href","src","poster"].includes(attr.name))continue;
      const url=URL.parse(attr.value,"https://asset.invalid/"+page);
      if(url?.origin!=="https://asset.invalid")continue;
      try{const path=decodeURIComponent(url.pathname.slice(1));refs.add(path);
        if(path.endsWith("/") || !path)refs.add(path+"index.html");}catch{}
    }
    for(const c of n.childNodes??[])stack.push(c);
  }
  return refs;
}
export function impact(p,now,before,local=false){
  ensure(before,"NO_BASELINE");
  const all=[...new Set([...now.keys(),...before.keys()])].sort();
  const pages=all.filter(n=>/\.html?$/i.test(n));
  ensure(pages.length>0 && pages.length<=200,"NO_PAGES");
  const changed=new Set(p.changes);
  const limited=!!(now.archive || before.archive || now.skipped?.length || before.skipped?.length);
  if(now.assets && before.assets){
    for(const [file,digest] of now.assets)if(before.assets.get(file)!==digest)changed.add(file);
  }
  const results=new Map(), unmatched=[];
  const mark=(file,why)=>{
    if(!results.has(file))results.set(file,new Set());
    results.get(file).add(why);
  };
  for(const path of all){
    if(now.get(path)===before.get(path))continue;
    changed.add(path);
    if(pages.includes(path))mark(path,!now.has(path)?"removed":!before.has(path)?"added":"html_changed");
    if(["robots.txt","sitemap.xml"].includes(path))for(const page of pages)mark(page,"site_metadata");
  }
  const refs=new Map();
  for(const page of pages)for(const files of [now,before]){
    if(!files.has(page))continue;
    for(const ref of references(files.get(page),page)){
      if(!refs.has(ref))refs.set(ref,new Set());
      refs.get(ref).add(page);
    }
  }
  for(const path of changed){
    let matched=pages.includes(path) || ["robots.txt","sitemap.xml"].includes(path);
    for(const page of refs.get(path)??[]){mark(page,"reference");matched=true;}
    for(const rule of p.rules){
      if(!(rule.prefix.endsWith("/")?path.startsWith(rule.prefix):path===rule.prefix))continue;
      for(const page of rule.routes.includes("*")?pages:rule.routes){
        if(pages.includes(page)){mark(page,"source_rule");matched=true;}
        else unmatched.push(page);
      }
    }
    if(!matched)unmatched.push(path);
  }
  const label=path=>local?path:id(path).slice(0,16);
  const affected=[...results].map(([file,reasons])=>({page:label(file),reasons:[...reasons]}));
  return {gate:affected.some(x=>x.reasons.includes("removed"))?"BLOCK":limited || unmatched.length?"REVIEW":"CLEAR",
    limited,changed:changed.size,affected,unmapped:[...new Set(unmatched)].map(label),
    scope:"HTML and root crawler text, file presence, exact local references and declared source changes. Common directory assets are compared by content within limits. ZIP asset changes and dynamic imports require review."};
}
