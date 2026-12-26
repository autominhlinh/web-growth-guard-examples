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
  const vscode={
    workspace:{workspaceFolders:[{uri:uri(root)}],isTrusted:false,textDocuments:[],onDidChangeTextDocument:fn=>stale=fn},
    commands:{registerCommand:(id,fn)=>commands[id.split('.')[1]]=fn},
    window:{createStatusBarItem:()=>badge,createOutputChannel:()=>panel,showWarningMessage:x=>warnings.push(x),
      showInformationMessage(){},showQuickPick:async a=>a[0],showOpenDialog:async()=>[uri(policy)]},
    Uri:{file:uri},languages:{createDiagnosticCollection:()=>problems},StatusBarAlignment:{Left:0},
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
});
