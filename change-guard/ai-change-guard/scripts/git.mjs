import {spawnSync} from 'node:child_process';


function check(value,reason='INCOMPLETE') {
  if (!value) throw Object.assign(new Error(),{reason:'GIT_'+reason});
}

// Git status can use configured clean filters. Only use Git mode in trusted repos.
export function gitState(root) {
  const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>!/^GIT_/i.test(k)));
  Object.assign(env,{GIT_TERMINAL_PROMPT:'0',GIT_NO_LAZY_FETCH:'1',GIT_OPTIONAL_LOCKS:'0'});
  function git(...args) {
    const r=spawnSync('git',['--no-optional-locks','-c','core.fsmonitor=false',
      '-c','core.untrackedCache=false','-c','core.preloadindex=false', ...args],
      {cwd:root,env,timeout:10000,maxBuffer:12*1024**2,windowsHide:true});
    const op=args[0].replaceAll('-','_').toUpperCase();
    check(!r.error,op+'_SPAWN');
    check(r.status===0,op+'_EXIT');
    check(!r.stderr.length,op+'_WARNING');
    const text=r.stdout.toString();
    check(Buffer.from(text).equals(r.stdout),'ENCODING');
    return text;
  }
  check(git('rev-parse','--is-inside-work-tree').trim()==='true','WORKTREE');
  check(git('rev-parse','--show-prefix').replace(/[\r\n]+$/,'')==='','NOT_ROOT');
  const head=git('rev-parse','--verify','HEAD').trim();
  check(/^[0-9a-f]{40,64}$/.test(head));
  const index=git('ls-files','--stage','-z').split('\0').filter(Boolean).map(line=>{
    const match=/^(100644|100755) ([0-9a-f]+) 0\t([^\r\n]+)$/.exec(line);
    check(match,'INDEX_ENTRY');
    return [match[3],match[2],match[1]];
  });
  check(index.length<=20000);
  // Refuse assume-unchanged or sparse entries rather than accepting hidden work.
  check(git('ls-files','-v','-z').split('\0').every(row=>!row || row.startsWith('H ')),'HIDDEN');
  const rows=git('status','--porcelain=v1','-z','--no-renames','--untracked-files=all',
    '--ignore-submodules=none').split('\0').filter(Boolean);
  const staged=[], unstaged=[], untracked=[];
  check(rows.length<=40000);
  for(const row of rows){
    check(row[2]===' ' && row.length>3);
    const p=row.slice(3);
    if(row.startsWith('?? ')) untracked.push(p);
    else {
      check(/^[ MADT][ MADT] /.test(row),'STATUS_CODE');
      if(row[0]!==' ') staged.push(p);
      if(row[1]!==' ') unstaged.push(p);
    }
  }
  check(head===git('rev-parse','--verify','HEAD').trim());
  return {head,index,staged,unstaged,untracked};
}
export const gitCounts=state=>({
  staged:state.staged.length,unstaged:state.unstaged.length,untracked:state.untracked.length
});
