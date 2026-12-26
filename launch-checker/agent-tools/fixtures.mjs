import {mkdir,writeFile} from "node:fs/promises";
import {resolve,join} from "node:path";
import {demo} from "../demo.mjs";
import {ensure} from "../input.mjs";

export async function create(root){
  await mkdir(root,{mode:0o700});
  const write=async(name,body)=>{
    const path=join(root,name);
    await mkdir(resolve(path,".."),{recursive:true});
    await writeFile(path,typeof body==="string"?body:JSON.stringify(body,null,2)+"\n",{flag:"wx",mode:0o600});
  };
  const projects=[];
  for(const alias of ["island","garden"]){
    const first=alias==="island";
    for(const stage of ["before","out"]){
      for(const [name,html] of demo(first && stage==="out"))await write(alias+"/"+stage+"/"+name,html);
    }
    await write(alias+"/package.json",{dependencies:{[first?"next":"astro"]:"*"},scripts:{build:"echo sample",test:"echo sample"}});
    await write(alias+"/package-lock.json",{});
    await write(alias+"/share/review.txt",first?"Synthetic launch checklist":"Sample contact: team@example.invalid");
    await write(alias+".json",{phase:1,completed:["inspect","build"],checks:[],
      permissions:[{operation:"deploy",status:"forbidden"}],blocker:"none",next:first?"verify":"repair"});
    projects.push({alias,root:alias,current:"out",before:"before",share:"share",context:alias+".json",
      changes:["src/layout.tsx","bay.svg"],rules:[{prefix:"src/layout.tsx",routes:["*"]}]});
  }
  await write("workspace.json",{projects});
}
