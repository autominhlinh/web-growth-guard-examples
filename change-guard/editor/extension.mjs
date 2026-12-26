import {recoveryCommands} from './recovery.mjs';
import * as vscode from 'vscode';
import {mkdirSync,mkdtempSync,realpathSync} from 'node:fs';
import {join,relative,isAbsolute,sep} from 'node:path';
import {start,inspect} from '../ai-change-guard/scripts/guard.mjs';

export function activate(ctx){
  const panel=vscode.window.createOutputChannel('AI Change Guard');
  const diagnostics=vscode.languages.createDiagnosticCollection('ai-change-guard');
  const badge=vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left,45);
  badge.command='aiChangeGuard.review';
  badge.tooltip='Review the saved working files';
  ctx.subscriptions.push(panel,diagnostics,badge);
  const key='privateSessionV3';
  const reset=()=>{ diagnostics.clear();panel.clear();badge.hide(); };
  function target(){
    const folders=vscode.workspace.workspaceFolders;
    if(!vscode.workspace.isTrusted || folders?.length!==1 || folders[0].uri.scheme!=='file')
      throw Error('WORKSPACE');
    return realpathSync(folders[0].uri.fsPath);
  }
  async function begin(){
    const root=target();
    if(ctx.workspaceState.get(key))throw Error('ACTIVE');
    const policy=await vscode.window.showOpenDialog({
      title:'Select a trusted AI Change Guard policy',canSelectMany:false,filters:{Policy:['json']}
    });
    if(!policy?.length)return;
    const choice=await vscode.window.showQuickPick(['Folder snapshot','Git worktree (trusted Git settings only)'],
      {title:'Capture a starting point before editing'});
    if(!choice)return;
    if(target()!==root || policy[0].scheme!=='file')throw Error('WORKSPACE');
    if(vscode.workspace.textDocuments.some(doc=>doc.isDirty))throw Error('UNSAVED');
    const store=ctx.globalStorageUri.fsPath;
    mkdirSync(store,{recursive:true,mode:0o700});
    const rel=relative(root,realpathSync(store));
    if(!isAbsolute(rel) && rel!=='..' && !rel.startsWith('..'+sep))throw Error('WORKSPACE');
    const session=join(mkdtempSync(join(store,'review-')),'state');
    const result=start(root,session,policy[0].fsPath,null,choice.startsWith('Git'));
    await ctx.workspaceState.update(key,session);
    reset();
    badge.text='$(shield) Guard · Captured';badge.show();
    panel.appendLine('Private session for local CLI checks (do not share)');
    panel.appendLine(session);
    panel.appendLine('Protected edits: '+result.protectedEdits);
    if(!result.git)panel.appendLine('Folder mode cannot distinguish earlier edits.');
    panel.show(true);
  }
  function review(){
    const root=target(), session=ctx.workspaceState.get(key);
    if(!session)throw Error('MISSING');
    if(vscode.workspace.textDocuments.some(doc=>doc.isDirty))throw Error('UNSAVED');
    reset();
    const r=inspect(root,session,true);
    badge.text='$(shield) Guard · '+r.gate;badge.show();
    panel.appendLine(r.gate+' · '+r.changed+' changed paths');
    for(const f of r.findings)panel.appendLine(f.severity+' · '+f.code+' × '+f.count);
    for(const item of r.changes){
      panel.appendLine(JSON.stringify(item.path)+' · '+item.codes.join(', '));
      if(!item.codes.length || item.kind==='delete')continue;
      const uri=vscode.Uri.file(join(root,item.path));
      const problems=item.codes.map(code=>{
        const block=r.findings.some(f=>f.code===code&&f.severity==='BLOCK');
        const d=new vscode.Diagnostic(new vscode.Range(0,0,0,0),'File review · '+code,
          block?vscode.DiagnosticSeverity.Error:vscode.DiagnosticSeverity.Warning);
        d.source='AI Change Guard';return d;
      });
      diagnostics.set(uri,problems);
    }
    panel.appendLine('Private CLI session: '+session);
    panel.show(true);
    return r.gate;
  }
  async function end(){
    await ctx.workspaceState.update(key,undefined);
    reset();
    vscode.window.showInformationMessage('Review detached. Private session files were retained.');
  }
  let busy=false;
  for(const [cmd,fn] of Object.entries({start:begin,review,end,...recoveryCommands(ctx,target)})){
    ctx.subscriptions.push(vscode.commands.registerCommand('aiChangeGuard.'+cmd,async()=>{
      if(busy)return;
      busy=true;
      try{return await fn();}
      catch(e){
        reset();
        const messages=new Map([
          ['WORKSPACE','Open one trusted local folder.'],
          ['UNSEALED','Seal the captured edit before detaching. Keep other writers paused.'],
          ['BUSY','A selected file is reserved by another session. Do not edit until it is released.'],
          ['ORDER','Capture files first, then seal the agent edit once before previewing.'],
          ['ACTIVE_RECOVERY','Detach the recovery checkpoint before starting a new one.'],
          ['STALE_PLAN','Files changed. Review the recovery plan again.'],
          ['CONFLICT','Conflicting edits detected. No export was created. Compare manually.'],
          ['UNSUPPORTED_FILE','Select supported source or document files only.'],
          ['ACTIVE','End the active review before starting another.'],
          ['MISSING','Start a local review before editing.'],
          ['UNSAVED','Save your work before running the review.']
        ]);
        vscode.window.showWarningMessage(messages.get(e.message)||'Review unavailable. Check the policy, folder, session version and Git settings.');
      } finally {busy=false;}
    }));
  }
  const stale=()=>{
    if(ctx.workspaceState.get(key)){
      diagnostics.clear();badge.text='$(shield) Guard · Recheck';badge.show();
    }
  };
  ctx.subscriptions.push(vscode.workspace.onDidChangeTextDocument(stale));
  if(ctx.workspaceState.get(key))stale();
}
