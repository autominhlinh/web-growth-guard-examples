import {copyFileSync, mkdirSync, realpathSync, constants, lstatSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const here=fileURLToPath(new URL('./ai-change-guard/',import.meta.url));
export function install(client,project) {
  const parent=new Map([['codex','.agents'],['cursor','.cursor'],['claude','.claude']]).get(client);
  if(!parent) throw new Error('client');
  const root=realpathSync(project);
  let dir=root;
  for (const part of [parent,'skills']) {
    dir=join(dir,part);
    try {mkdirSync(dir);} catch(e) {if(e.code!=='EEXIST') throw e;}
    const st=lstatSync(dir);
    if(!st.isDirectory() || st.isSymbolicLink()) throw new Error('link');
  }
  const dest=join(dir,'ai-change-guard');
  mkdirSync(dest);
  for(const name of ['scripts','agents']) mkdirSync(join(dest,name));
  for(const file of ['scripts/guard.mjs','agents/openai.yaml','SKILL.md'])
    copyFileSync(join(here,file),join(dest,file),constants.COPYFILE_EXCL);
}
if(process.argv[1] && realpathSync(process.argv[1])===fileURLToPath(import.meta.url)){
  try {
    if(process.argv.length!==4) throw new Error('usage');
    install(process.argv[2],process.argv[3]);
    console.log('Installed ai-change-guard in the chosen project. Review these files before committing.');
  } catch {
    console.error('Install stopped. Check the client, project, existing skill and permissions. Inspect any partial files.');
    process.exitCode=2;
  }
}
