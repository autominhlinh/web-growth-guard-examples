const assert=require('node:assert/strict');
const test=require('node:test');
const path=require('node:path');
const fs=require('node:fs');
const os=require('node:os');
const vm=require('node:vm');

test('editor session, trust, dirty files, diagnostics, stale state and detachment',async t=>{
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),'guard-editor-'));
  t.after(()=>fs.rmSync(folder,{recursive:true,force:true}));
  const root=path.join(folder,'work'), policy=path.join(folder,'rules.json');
  fs.mkdirSync(root);
  fs.writeFileSync(policy,JSON.stringify({allow:['Card.tsx'],checks:[]}));
  const file=path.join(root,'Card.tsx');
  fs.writeFileSync(file,'export const Card = () => <span/>');
  const commands={}, warnings=[], state=new Map(), problems=new Map();
  const uri=file=>({scheme:'file',fsPath:file});
  const panel={clear(){},show(){},appendLine(){}},badge={hide(){},show(){}};
  let stale;
  let provider,manifest,diff,interfere=false;
  const vscode={
    env:{},EventEmitter:class{fire(){}},

    workspace:{registerTextDocumentContentProvider:(_,p)=>provider=p,workspaceFolders:[{uri:uri(root)}],isTrusted:false,textDocuments:[],onDidChangeTextDocument:fn=>stale=fn},
    commands:{executeCommand:async(cmd,left,right)=>{
      assert.equal(cmd,'vscode.diff');
      diff=[left,right].map(x=>provider.provideTextDocumentContent(x));
    },registerCommand:(id,fn)=>commands[id.split('.')[1]]=fn},
    window:{createStatusBarItem:()=>badge,createOutputChannel:()=>panel,showWarningMessage:x=>warnings.push(x),
      showInformationMessage(){},showQuickPick:async a=>a[0],showOpenDialog:async()=>[uri(policy)]},
    Uri:{file:uri,parse:x=>({toString:()=>x})},languages:{createDiagnosticCollection:()=>problems},StatusBarAlignment:{Left:0},
    Range:class{},Diagnostic:class{constructor(_,message,severity){Object.assign(this,{message,severity});}},
    DiagnosticSeverity:{Error:0,Warning:1}
  };
  const module={exports:{}};
  const content=fs.readFileSync(path.join(__dirname,'extension.cjs'),'utf8');
  vm.runInThisContext('(function(require,module,exports){'+content+'\n})')(
    id=>id==='vscode'?vscode:require(id),module,module.exports);
  module.exports.activate({globalStorageUri:uri(path.join(folder,'store')),subscriptions:[],
    workspaceState:{get:k=>state.get(k),update:async(k,v)=>state.set(k,v)}});
  await commands.start();assert.match(warnings.pop(),/trusted/);
  vscode.workspace.isTrusted=true;await commands.start();
  assert.equal(await commands.review(),'UNCHANGED');
  fs.writeFileSync(file,'const Card = () => <span/>');
  assert.equal(await commands.review(),'BLOCK');
  assert.equal(problems.size,1);
  assert.ok([...problems.values()][0].some(x=>x.message.includes('EXPORT_REMOVED')&&x.severity===0));
  stale();assert.equal(problems.size,0);assert.match(badge.text,/Recheck/);
  vscode.workspace.textDocuments=[{isDirty:true}];
  await commands.review();assert.match(warnings.pop(),/Save/);
  vscode.workspace.textDocuments=[];
  await commands.end();await commands.review();assert.match(warnings.pop(),/Start/);
  const other=path.join(root,'Other.tsx');
  fs.writeFileSync(file,'my draft\nseparator\nfooter'); fs.writeFileSync(other,'second file');
  vscode.window.showOpenDialog=async()=>[uri(file),uri(other)];
  vscode.window.showQuickPick=async rows=>[rows[0]];
  vscode.window.showWarningMessage=async (text,options,confirm)=>{warnings.push(text);return confirm;};
  vscode.window.showInformationMessage=async (text,confirm)=>{
    if(interfere && confirm)fs.writeFileSync(other,'second file');
    return confirm;
  };
  vscode.window.showTextDocument=async u=>manifest=u.fsPath;
  const alias=path.join(folder,'alias');
  fs.symlinkSync(root,alias,'junction');
  vscode.workspace.workspaceFolders=[{uri:uri(alias)}];
  vscode.window.showOpenDialog=async()=>[uri(path.join(alias,'Card.tsx')),uri(path.join(alias,'Other.tsx'))];
  await commands.checkpoint();
  assert.ok(state.get('recoverySession04')?.before);
  fs.writeFileSync(file,'agent\nseparator\nnew footer');fs.writeFileSync(other,'changed');
  await commands.seal();assert.ok(state.get('recoverySession04')?.sealed);
  vscode.workspace.textDocuments=[{isDirty:true}];
  await commands.preview();assert.match(warnings.pop(),/Save/);
  vscode.workspace.textDocuments=[];
  interfere=true;await commands.preview();assert.equal(manifest,undefined);assert.match(warnings.pop(),/changed/);
  interfere=false;fs.writeFileSync(other,'changed');
  assert.equal(await commands.preview(),'EXPORTED');
  assert.deepEqual(diff,['agent\nseparator\nnew footer','my draft\nseparator\nnew footer']);
  assert.equal(JSON.parse(fs.readFileSync(manifest)).entries.length,1);
  assert.equal(fs.readFileSync(path.join(path.dirname(manifest),'selected/Card.tsx'),'utf8'),'my draft\nseparator\nnew footer');
  assert(!fs.existsSync(path.join(path.dirname(manifest),'selected/Other.tsx')));
  assert.equal(fs.readFileSync(file,'utf8'),'agent\nseparator\nnew footer');
  await commands.detach();await commands.preview();assert.match(warnings.pop(),/Capture/);
  vscode.window.showQuickPick=async (rows,opts)=>opts.canPickMany?[rows[0]]:rows.find(r=>r.id);
  assert.equal(await commands.browse(),'EXPORTED');
  assert.equal(fs.readFileSync(file,'utf8'),'agent\nseparator\nnew footer');
  await commands.checkpoint();
  await commands.detach();assert.match(warnings.pop(),/Seal/);
  await commands.seal();await commands.detach();
});
