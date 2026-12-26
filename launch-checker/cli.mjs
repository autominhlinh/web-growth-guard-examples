import {lstat, readdir, readFile} from "node:fs/promises";
import {join} from "node:path";
import {ensure,collect,zip,skip,LIMIT,MAX} from "./input.mjs";
import {scan,report,pack} from "./core.mjs";

async function open(input){
  const stat=await lstat(input);
  ensure(!stat.isSymbolicLink(),"SYMLINK");
  if(stat.isFile()){
    ensure(input.toLowerCase().endsWith(".zip") && stat.size<=MAX,"ZIP_LIMIT");
    return scan(await zip(await readFile(input)));
  }
  ensure(stat.isDirectory());
  const entries=[];
  let count=0;
  async function walk(dir,prefix){
    for(const entry of await readdir(dir,{withFileTypes:true})){
      const name=prefix+entry.name;
      ensure(++count<=LIMIT && name.length<=480,"TOO_MANY_FILES");
      if(skip(name)) continue;
      ensure(!entry.isSymbolicLink(),"SYMLINK");
      const path=join(dir,entry.name);
      if(entry.isDirectory()) await walk(path,name+"/");
      else {
        ensure(entry.isFile(),"SPECIAL_FILE");
        entries.push({name,size:(await lstat(path)).size,bytes:()=>readFile(path)});
      }
    }
  }
  await walk(input,"");
  return scan(await collect(entries));
}
const args=process.argv.slice(2);
try{
  if(args[0]==="--help") console.log("node cli.mjs EXPORT [--before ORIGINAL] [--show-paths | --fix-pack]");
  else {
    const current=args.shift();
    ensure(current && !current.startsWith("--"),"USAGE");
    let before,paths=false,markdown=false;
    while(args.length){
      const flag=args.shift();
      if(flag==="--before" && args.length && !before) before=args.shift();
      else if(flag==="--show-paths") paths=true;
      else if(flag==="--fix-pack") markdown=true;
      else throw new Error("USAGE");
    }
    ensure(!(paths && markdown),"USAGE");
    const r=report(await open(current),before?await open(before):null,paths);
    process.stdout.write(markdown?pack(r):JSON.stringify(r,null,2)+"\n");
    process.exitCode={CLEAR:0,REVIEW:3,BLOCK:2}[r.gate];
  }
} catch(error){
  const reason=/^[A-Z_]+$/.test(error.message)?error.message:"INPUT_ERROR";
  console.log(JSON.stringify({format:"wgg-launch/v1",decision:"ERROR",gate:"ERROR",reason}));
  process.exitCode=1;
}
