import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {resolve,join} from 'node:path';
import {copyFileSync,mkdirSync, readFileSync, writeFileSync, readdirSync} from 'node:fs';

const here=fileURLToPath(new URL('.',import.meta.url));
const lab=resolve(here,'../launch-checker');
const {build}=createRequire(join(lab,'package.json'))('esbuild');
const out=join(here,'dist');
mkdirSync(out,{recursive:true});
await build({
  absWorkingDir:here,entryPoints:['ai-change-guard/scripts/guard.mjs'],outfile:join(out,'guard.mjs'),
  bundle:true,platform:'node',define:{WGG_BUNDLE:'true'},format:'esm',target:'node22',
  legalComments:'none',charset:'utf8'
});
const result=await build({
  absWorkingDir:here,entryPoints:['server.mjs'],outfile:join(out,'server.cjs'),
  nodePaths:[join(lab,'agent-tools/node_modules')],bundle:true,platform:'node',
  define:{WGG_SERVER:'true',WGG_BUNDLE:'true'},format:'cjs',target:'node22',metafile:true,minify:true,legalComments:'none'
});
const notices=new Map();
for(const input of Object.keys(result.metafile.inputs)){
  if(!input.includes('node_modules/'))continue;
  const parts=input.split('node_modules/').at(-1).split('/');
  const name=parts.slice(0,parts[0].startsWith('@')?2:1).join('/');
  const folder=resolve(here,input.slice(0,input.lastIndexOf('node_modules/')),'node_modules',name);
  const pkg=JSON.parse(readFileSync(join(folder,'package.json')));
  const label=name+'@'+pkg.version;
  if(notices.has(label))continue;
  const files=readdirSync(folder).filter(p=>/^(license|notice|copying)(\.\w+)?$/i.test(p)).sort();
  if(!files.length)throw new Error('No notice for '+label);
  notices.set(label,label+' ('+pkg.license+')\n'+files.map(f=>readFileSync(join(folder,f),'utf8')).join('\n'));
}
if(!notices.has('acorn@8.19.2'))throw new Error('Missing parser license');
writeFileSync(join(out,'NOTICE.txt'),[...notices.keys()].sort().map(k=>notices.get(k)).join('\n\n'));
console.log('Bundled MCP stdio server with',notices.size,'dependency notices.');

await build({
  absWorkingDir:here,entryPoints:['editor/extension.mjs'],outfile:join(here,'editor/extension.cjs'),
  bundle:true,platform:'node',external:['vscode'],target:'node20',format:'cjs',minify:true,
  define:{WGG_SERVER:'true',WGG_BUNDLE:'true'},legalComments:'none',charset:'utf8'
});
copyFileSync(join(here,'../LICENSE'),join(here,'editor/LICENSE.txt'));
copyFileSync(join(out,'NOTICE.txt'),join(here,'editor/NOTICE.txt'));
