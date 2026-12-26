import {build} from "esbuild";
import {readFile,writeFile,mkdir,copyFile,readdir} from "node:fs/promises";
import {join,resolve,dirname} from "node:path";
import {fileURLToPath} from "node:url";
import {actions} from "../service.mjs";

const here=dirname(fileURLToPath(import.meta.url));
const root=resolve(here,"..");
const out=join(root,"dist","portable");
const read=file=>readFile(file,"utf8");
await mkdir(out,{recursive:true});
const deps=new Map();
for(const entry of ["server","cli","demo"]){
  const result=await build({
    absWorkingDir:root,entryPoints:[entry+".mjs"],outfile:join(out,entry+(entry==="server"?".cjs":".mjs")),
    platform:"node",bundle:true,format:entry==="server"?"cjs":"esm",target:"node22",metafile:true,
    minify:true,legalComments:"none",charset:"utf8"
  });
  for(const input of Object.keys(result.metafile.inputs)){
    if(!input.includes("node_modules/"))continue;
    const parts=input.split("node_modules/").at(-1).split("/");
    const name=parts.slice(0,parts[0].startsWith("@")?2:1).join("/");
    const folder=resolve(root,input.slice(0,input.lastIndexOf("node_modules/")),"node_modules",name);
    const pkg=JSON.parse(await read(join(folder,"package.json")));
    const label=name+"@"+pkg.version;
    if(deps.has(label))continue;
    const files=(await readdir(folder)).filter(file=>/^(license|notice|copying)(\.\w+)?$/i.test(file)).sort();
    if(!files.length)throw new Error("Missing license for "+label);
    const notes=await Promise.all(files.map(file=>read(join(folder,file))));
    deps.set(label,label+" ("+pkg.license+")\n"+notes.join("\n"));
  }
}
await writeFile(join(out,"NOTICE.txt"),[...deps.keys()].sort().map(k=>deps.get(k)).join("\n\n"));
await copyFile(resolve(root,"../../LICENSE"),join(out,"LICENSE"));
for(const file of ["START.md","configure.cjs"])await copyFile(join(here,file),join(out,file));
const manifest=JSON.parse(await read(join(here,"manifest.json")));
const pkg=JSON.parse(await read(join(root,"package.json")));
if(pkg.version!==manifest.version)throw new Error("Version mismatch");
manifest.tools=Object.entries(actions).map(([name,description])=>({name:"wgg_"+name,description}));
await writeFile(join(out,"manifest.json"),JSON.stringify(manifest,null,2)+"\n");
console.log("Built portable tools and notices for",deps.size,"runtime dependencies.");
