import {build} from "esbuild";
import {mkdir,readFile,writeFile,copyFile} from "node:fs/promises";
await mkdir("dist",{recursive:true});
await build({entryPoints:["app.mjs"],bundle:true,minify:true,outfile:"dist/checker.js",target:"es2022",legalComments:"none"});
for(const file of ["index.html","style.css"]) await copyFile(file,"dist/"+file);
const credits=[];
for(const lib of ["parse5","entities"]) credits.push(lib+"\n"+await readFile("node_modules/"+lib+"/LICENSE","utf8"));
await writeFile("dist/NOTICE.txt",credits.join("\n\n"));

await build({entryPoints:["cli.mjs"],bundle:true,platform:"node",format:"esm",outfile:"dist/cli.mjs",
  target:"node22",legalComments:"none"});
