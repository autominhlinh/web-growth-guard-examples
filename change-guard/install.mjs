import {existsSync,copyFileSync, mkdirSync, realpathSync, constants, lstatSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const here=fileURLToPath(new URL('./ai-change-guard/',import.meta.url));
export function install(client,project) {
  const parent=new Map([['codex','.agents'],['cursor','.cursor'],['claude','.claude']]).get(client);
  if(!parent) throw new Error('client');
  const bundled=existsSync(join(here,'scripts/git.mjs'));
  const guard=bundled?join(here,'../dist/guard.mjs'):join(here,'scripts/guard.mjs');
  const notice=bundled?join(here,'../dist/NOTICE.txt'):join(here,'../NOTICE.txt');
  if(!existsSync(guard)||!existsSync(notice))throw new Error('Build first');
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
  for(const name of ['recover.mjs','merge.mjs','auto.mjs','parts.mjs','history.mjs','coordinate.mjs','protect.mjs','timeline.mjs']) {
    const from=bundled?join(here,'../recovery',name):join(here,'scripts',name);
    copyFileSync(from,join(dest,'scripts',name),constants.COPYFILE_EXCL);
  }
  copyFileSync(guard,join(dest,'scripts/guard.mjs'),constants.COPYFILE_EXCL);
  copyFileSync(notice,join(dest,'NOTICE.txt'),constants.COPYFILE_EXCL);
  for(const file of ['agents/openai.yaml','SKILL.md'])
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
