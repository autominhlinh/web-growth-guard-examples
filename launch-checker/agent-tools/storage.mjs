import {lstat,readFile,readdir,realpath,open,mkdir,unlink} from "node:fs/promises";
import {resolve,relative,dirname,isAbsolute,join,sep} from "node:path";
import {createHash} from "node:crypto";
import {collect,ensure,skip,LIMIT,MAX,zip,safe} from "../input.mjs";

export const id=value=>createHash("sha256").update(value).digest("hex");
export const alias=s=>typeof s==="string" && /^[a-z][a-z0-9-]{0,31}$/.test(s);
export const inside=(root,path)=>{
  const rel=relative(root,path);
  return !isAbsolute(rel) && rel!==".." && !rel.startsWith(".."+sep);
};
export const disjoint=(a,b)=>!inside(a,b) && !inside(b,a);
export function keys(object,allowed){
  ensure(object && Object.getPrototypeOf(object)===Object.prototype && Object.keys(object).every(k=>allowed.includes(k)),"BAD_FIELDS");
}
export async function plain(path,folder=false){
  const stat=await lstat(path);
  ensure(!stat.isSymbolicLink() && (folder?stat.isDirectory():stat.isFile() && stat.nlink===1),"UNSAFE_FILE");
  ensure(relative(path,await realpath(path))==="","UNSAFE_FILE");
  return stat;
}
export async function read(path,max=262144){
  const info=await plain(path);
  ensure(info.size<=max,"SIZE_LIMIT");
  const data=await readFile(path);
  ensure(data.length===info.size,"CHANGED");
  return data;
}
export const decode=bytes=>new TextDecoder("utf-8",{fatal:true}).decode(bytes);
export async function optional(path){
  try{return await lstat(path);}catch(e){if(e.code==="ENOENT")return null;throw e;}
}
export async function json(path){
  return JSON.parse(decode(await read(path)));
}
export function child(root,name){
  ensure(typeof name==="string" && !isAbsolute(name),"BAD_PATH");
  const path=resolve(root,...safe(name).split("/"));
  ensure(inside(root,path) && relative(root,path)!=="","BAD_PATH");
  return path;
}
export async function workspace(config,selection){
  const file=resolve(config);
  ensure(!inside(join(dirname(file),".wgg-handoffs"),file),"BAD_STATE");
  const data=await json(file);
  keys(data,["projects"]);
  ensure(Array.isArray(data.projects) && data.projects.length>0 && data.projects.length<=24,"BAD_CONFIG");
  const projects=new Map();
  for(const row of data.projects){
    keys(row,["alias","root","current","before","share","context","changes","rules"]);
    ensure(row.alias!=="all" && alias(row.alias) && !projects.has(row.alias) && typeof row.root==="string","BAD_PROJECT");
    const root=resolve(dirname(file),row.root);
    ensure(root!==dirname(root) && !inside(root,file),"CONFIG_INSIDE_PROJECT");
    if(selection==="all" || row.alias===selection)await plain(root,true);
    ensure(disjoint(root,join(dirname(file),".wgg-handoffs")),"BAD_STATE");
    for(const other of projects.values())ensure(disjoint(other.root,root),"OVERLAPPING_PROJECTS");
    const p={alias:row.alias,root,base:dirname(file)};
    for(const key of ["current","before","share"]){
      if(row[key]!==undefined)p[key]=child(root,row[key]);
    }
    ensure(!p.share || (p.current && disjoint(p.share,p.current) && (!p.before || disjoint(p.share,p.before))),"BAD_SHARE");
    ensure(p.current && (!p.before || disjoint(p.current,p.before)),"BAD_EXPORTS");
    if(row.context!==undefined){
      p.context=child(p.base,row.context);
      ensure(p.context!==file && disjoint(p.context,join(p.base,".wgg-handoffs")),"BAD_CONTEXT");
    }
    p.changes=row.changes??[];
    p.rules=row.rules??[];
    ensure(Array.isArray(p.changes) && p.changes.length<=100 && Array.isArray(p.rules) && p.rules.length<=100,"BAD_RULES");
    for(const path of p.changes)child(root,path);
    for(const rule of p.rules){
      keys(rule,["prefix","routes"]);
      ensure(typeof rule.prefix==="string","BAD_RULES");
      child(root,rule.prefix.replace(/\/$/,""));
      ensure(Array.isArray(rule.routes) && rule.routes.length<=100,"BAD_RULES");
      for(const route of rule.routes)if(route!=="*")child(root,route);
    }
    projects.set(p.alias,p);
  }
  for(const p of projects.values())if(p.context){
    for(const other of projects.values()){
      ensure(!inside(other.root,p.context) && (p===other || !other.context || relative(p.context,other.context)!==""),"BAD_CONTEXT");
    }
  }
  ensure(selection==="all" || projects.has(selection),"UNKNOWN_PROJECT");
  return selection==="all"?projects:new Map([[selection,projects.get(selection)]]);
}
export async function entries(root,includeHidden=false){
  const result=[];
  let count=0;
  async function visit(dir,prefix){
    await plain(dir,true);
    for(const item of await readdir(dir,{withFileTypes:true})){
      ensure(++count<=LIMIT,"TOO_MANY_FILES");
      const name=safe(prefix+item.name);
      if(!includeHidden && skip(name))continue;
      const path=child(root,name);
      if(item.isDirectory())await visit(path,name+"/");
      else{
        const info=await plain(path);
        result.push({name,size:info.size,bytes:()=>read(path,1024*1024)});
      }
    }
  }
  await visit(root,"");
  return result.sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0);
}
export async function exported(path,inventory=false){
  ensure(path,"NO_BASELINE");
  if(/\.zip$/i.test(path)){
    const bytes=await read(path,MAX);
    const result=await zip(bytes);
    result.archive=id(bytes);
    return result;
  }
  const list=await entries(path);
  const result=await collect(list);
  if(inventory){
    let budget=16*1024*1024;
    result.assets=new Map();
    result.skipped=[];
    for(const f of list){
      if(!/\.(?:css|m?js|svg|png|webp|gif|jpe?g|woff2?|ico|avif)$/i.test(f.name))continue;
      if(f.size>Math.min(1024*1024,budget)){
        result.skipped.push(f.name);
        continue;
      }
      budget-=f.size;
      result.assets.set(f.name,id(await f.bytes()));
    }
  }
  return result;
}
export async function save(p,record){
  // The state directory is a sibling of the operator's config, outside project roots.
  const state=join(p.base,".wgg-handoffs");
  if(!await optional(state))await mkdir(state,{mode:0o700});
  await plain(state,true);
  const final=join(state,p.alias+"-"+id(JSON.stringify(record)).slice(0,24)+".json");
  // A new name is opened exclusively even on filesystems without hard links.
  // Readers validate the complete JSON and token before trusting a checkpoint.
  const handle=await open(final,"wx",0o600);
  try{
    try{await handle.writeFile(JSON.stringify(record,null,2)+"\n");await handle.sync();}
    finally{await handle.close();}
  }catch(error){
    await unlink(final).catch(()=>{});
    throw error;
  }
  return final;
}
