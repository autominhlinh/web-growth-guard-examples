import {reserve,finish} from '../recovery/coordinate.mjs'
import {timeline,choose} from '../recovery/timeline.mjs'
import {history,dashboard} from '../recovery/history.mjs'
import {compose} from '../recovery/merge.mjs'
import * as vscode from 'vscode'
import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { recover, localPreview, exportParts } from '../recovery/recover.mjs'

export function recoveryCommands(ctx,target) {
  const key = 'recoverySession04'
  const state = () => ctx.workspaceState.get(key)
  const cache = new Map()
  const change = new vscode.EventEmitter()
  const scheme = 'ai-change-guard-preview'
  function clear() {
    const uris = [...cache.keys()]
    cache.clear()
    for (const uri of uris) change.fire(vscode.Uri.parse(uri))
  }
  const provider = {onDidChange:change.event, provideTextDocumentContent(uri) {
    return cache.get(uri.toString()) ?? 'Preview expired. Run Preview Recovery again.'
  }}
  ctx.subscriptions.push(change,vscode.workspace.registerTextDocumentContentProvider(scheme,provider))
  function clean(root) {
    if(target()!==root || ctx.globalStorageUri.scheme!=='file' || vscode.env.remoteName) throw Error('WORKSPACE')
    if(vscode.workspace.textDocuments.some(doc=>doc.isDirty))throw Error('UNSAVED')
  }
  function current(sealed) {
    const s=state()
    if(!s || Boolean(s.sealed)!==sealed)throw Error('ORDER')
    clean(s.root)
    return s
  }
  function storage(root) {
    const store=ctx.globalStorageUri.fsPath
    const rel=path.relative(root,store)
    if(!path.isAbsolute(rel) && rel!=='..' && !rel.startsWith('..'+path.sep))throw Error('WORKSPACE')
    fs.mkdirSync(store,{recursive:true,mode:0o700})
    return fs.realpathSync(store)
  }
  async function checkpoint() {
    if(state())throw Error('ACTIVE_RECOVERY')
    const root=target()
    clean(root)
    const selection=await vscode.window.showOpenDialog({
      title:'Select saved files for a private recovery checkpoint',
      defaultUri:vscode.Uri.file(root),canSelectFiles:true,canSelectFolders:false,canSelectMany:true
    })
    if(!selection?.length)return
    if(selection.some(u=>u.scheme!=='file'))throw Error('WORKSPACE')
    clean(root)
    // macOS can give the picker /var/... and the workspace /private/var/...
    // Normalize only the workspace boundary, never resolve selected links.
    const opened=vscode.workspace.workspaceFolders[0].uri.fsPath
    const names=selection.map(u=>{
      const relative=path.relative(opened,u.fsPath)
      const inside=!path.isAbsolute(relative) && relative!=='..' && !relative.startsWith('..'+path.sep)
      return (inside ? relative : path.relative(root,u.fsPath)).split(path.sep).join('/')
    })
    const confirm=await vscode.window.showWarningMessage(
      'Save '+names.length+' files as plaintext in local extension storage? Exclude secrets and keep a separate backup.',
      {modal:true},'Capture files')
    if(confirm!=='Capture files')return
    clean(root)
    const vault=path.join(storage(root),'session-'+randomUUID())
    const {before}=reserve(root,vault,names)
    await ctx.workspaceState.update(key,{root,vault,before,names})
    vscode.window.showInformationMessage('Checkpoint captured. Seal Agent Edit immediately after the agent saves its changes.')
  }
  async function seal() {
    const s=current(false)
    if(await vscode.window.showWarningMessage('Treat all selected file changes since capture as the agent edit? Save first and pause other writers.',{modal:true},'Seal edit')!=='Seal edit')return
    clean(s.root)
    const {sealed}=s.names ? finish(s.root,s.vault,s.names,s.before) : recover('seal',s.root,s.vault,s.before)
    await ctx.workspaceState.update(key,{...s,sealed})
    vscode.window.showInformationMessage('Edit sealed. Preview Recovery compares later changes with this checkpoint.')
  }
  function previewUri(text) {
    const uri=vscode.Uri.parse(scheme+':/'+randomUUID())
    cache.set(uri.toString(),text??'')
    return uri
  }
  async function browse() {
    const root=target()
    clean(root)
    const rows=timeline(root,storage(root))
    const selected=await vscode.window.showQuickPick(rows.map((r,index)=>({
      label:r.started+' · '+r.status,
      description:r.status==='READY'?r.parts+' parts available':'Manual review required',
      id:r.id,index
    })),{title:'Recovery timeline · select a ready checkpoint'})
    if(!selected)return
    const row=choose(rows,selected.id)
    clean(root)
    return compare({root,vault:row.vault,sealed:row.sealed},true)
  }
  async function preview() {return compare(current(true),false)}
  async function compare(s,historical) {
    clear()
    const report=localPreview(s.root,s.vault,s.sealed)
    if(report.status==='CONFLICT')throw Error('CONFLICT')
    const choices=report.rows.flatMap(r=>r.parts.map((part,index)=>({
      label:r.file, number:r.number, index:index+1,
      description:part.whole ? r.action+' · whole file' :
        'Line '+part.line+' · replace '+part.removed+' with '+part.inserted+' lines',
      detail:part.whole ? 'Single safe unit' : 'Part '+(index+1)+' of '+r.parts.length
    })))
    if(!choices.length)return vscode.window.showInformationMessage('No recovery needed.')
    const selected=await vscode.window.showQuickPick(choices,{
      canPickMany:true,title:'Select changes to compare and export as a separate review copy',
      placeHolder:'Omit leaves an agent-created file out of the copy'
    })
    if(!selected?.length)return
    clean(s.root)
    const choicesByFile=new Map()
    for(const item of selected){
      if(!choicesByFile.has(item.number))choicesByFile.set(item.number,[])
      choicesByFile.get(item.number).push(item.index)
    }
    const selection=Array.from(choicesByFile,([number,indexes])=>({number,indexes}))
    for(const {number,indexes} of selection) {
      const row=report.rows[number-1]
      await vscode.commands.executeCommand('vscode.diff',previewUri(row.current),previewUri(compose(row,indexes)),
        row.file+' · Current ↔ Proposed ('+row.action+')',{preview:false})
    }
    const answer=await vscode.window.showInformationMessage(
      'Review the read-only diffs. Export these '+selected.length+' proposals to a new private folder? Your source stays unchanged.',
      'Export selected','Keep previews')
    if(answer!=='Export selected')return
    clean(s.root)
    if(!historical && state()?.sealed!==s.sealed)throw Error('ORDER')
    const dest=path.join(storage(s.root),'preview-'+randomUUID())
    const result=exportParts(s.root,s.vault,s.sealed,report.plan,dest,selection)
    if(result.status!=='EXPORTED')throw Error('CONFLICT')
    const manifest=vscode.Uri.file(path.join(dest,'manifest.json'))
    await vscode.window.showTextDocument(manifest,{preview:false})
    return 'EXPORTED'
  }
  async function detach() {
    if(state()?.names && !state()?.sealed)throw Error('UNSEALED')
    clear()
    await ctx.workspaceState.update(key,undefined)
    vscode.window.showInformationMessage('Recovery detached. Private checkpoint and export files remain in local extension storage.')
  }
  async function checkpoints(){
    const root=target()
    clean(root)
    const value=await vscode.window.showInputBox({title:'Review sealed checkpoints after how many days?',value:'30',validateInput:s=>/^[1-9]\d{0,3}$/.test(s)&&Number(s)<=3650?undefined:'Enter 1–3650 days'})
    if(!value)return
    clean(root)
    const report=history(storage(root),Number(value))
    const panel=vscode.window.createWebviewPanel('aiChangeGuard.history','Checkpoint history',vscode.ViewColumn.One,{enableScripts:false,localResourceRoots:[]})
    panel.webview.html=dashboard(report)
  }
  return {checkpoint,seal,preview,detach,checkpoints,browse}
}
