import {resolve} from "node:path";
import {create} from "./fixtures.mjs";
if(process.argv.length!==3){
  console.error("Pass a new directory outside your checkout.");
  process.exitCode=1;
}else{
  try{await create(resolve(process.argv[2]));console.log("Created two fictional projects and workspace.json.");}
  catch{console.error("Choose a new writable directory. Existing directories are refused.");process.exitCode=1;}
}
