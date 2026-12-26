import assert from 'node:assert/strict';
import {compare} from './ai-change-guard/scripts/guard.mjs';

const policy={allow:['src/','docs/'],protect:['src/billing/'],checks:[],maxChanges:2};
const fixtures=[
  ['in-scope edit','src/card.js','PASS'],
  ['nested addition','docs/how to/hello.md','PASS',null,'add'],
  ['Unicode','docs/café.md','PASS'],
  ['near match','src-other/main.js','BLOCK','OUT_OF_SCOPE'],
  ['folder without slash','src','BLOCK','OUT_OF_SCOPE'],
  ['case change','SRC/app.js','BLOCK','OUT_OF_SCOPE'],
  ['protected subtree','src/billing/card.js','BLOCK','PROTECTED'],
  ['protected near match','src/billings/card.js','PASS'],
  ['prior edit','src/card.js','BLOCK','PREEXISTING_EDIT','prior'],
  ['deleted prior work','docs/local.md','BLOCK','PREEXISTING_EDIT','prior-delete'],
  ['deleted page','src/gone.html','BLOCK','DELETION','delete'],
  ['environment file','src/.env.local','BLOCK','CREDENTIAL_PATH','add'],
  ['private key path','src/key.pem','BLOCK','CREDENTIAL_PATH'],
  ['registry config','src/.npmrc','BLOCK','CREDENTIAL_PATH'],
  ['SQL file','src/delta.SQL','BLOCK','DATA'],
  ['database','src/site.sqlite3','BLOCK','DATA'],
  ['migration','src/migrations/up.js','BLOCK','DATA'],
  ['uploads','src/uploads/sample.jpg','BLOCK','DATA'],
  ['automation','src/.github/workflows/run.yml','BLOCK','AUTOMATION'],
  ['agent instructions','src/AGENTS.md','BLOCK','AUTOMATION'],
  ['manifest','src/package.json','REVIEW','DEPENDENCY'],
  ['lockfile','src/poetry.lock','REVIEW','DEPENDENCY'],
  ['config','src/config/site.ts','REVIEW','CONFIG'],
  ['framework config','src/vite.config.ts','REVIEW','CONFIG'],
  ['route definition','src/routes/login.ts','REVIEW','ROUTE_SURFACE'],
  ['static page','docs/home.html','REVIEW','ROUTE_SURFACE'],
  ['test changed','src/login.test.ts','REVIEW','TEST_CHANGED'],
  ['file below budget','src/data-view.ts','PASS'],
];
let count=0;
function verify(title,report,gate,code) {
  assert.equal(report.gate,gate,title);
  if(code) assert.ok(report.findings.some(f=>f.code===code),title);
  count++;
}
for (const [title,file,gate,code,op='edit'] of fixtures) {
  const old=op==='add'?[]:[[file,'A',0]];
  const next=op.endsWith('delete')?[]:[[file,'B',0]];
  verify(title,compare(old,next,policy,op.startsWith('prior')?[file]:[]),gate,code);
}
verify('idle',compare([],[],policy),'UNCHANGED');
verify('mode',compare([['src/a','a',0]],[['src/a','a',1]],policy),'PASS');
verify('budget',compare([],['a','b','c'].map(x=>['src/'+x,'',0]),policy),'BLOCK','CHANGE_BUDGET');
verify('missing',compare([],[],{...policy,checks:['unit']}),'BLOCK','CHECK_MISSING');
verify('old proof',compare([],[],{...policy,checks:['unit']},[],[{label:'unit',state:'old',passed:true}]),'BLOCK','CHECK_STALE');
verify('rename',compare([['src/a','A',0]],[['docs/a','A',0]],policy),'BLOCK','DELETION');
verify('protected case alias',compare([],[['src/Billing/key','x',0]],policy),'BLOCK','PROTECTED');
verify('prior normalized name',compare([],[['docs/cafe\u0301','x',0]],policy,['docs/café']),'BLOCK','PREEXISTING_EDIT');
const git={head:'a',index:[],staged:[],unstaged:[],untracked:[]};
for (const [key,value,code] of [['index',[['src/a','b','mode']],'INDEX_CHANGED'],['head','b','HEAD_CHANGED']]){
  verify(code,compare([],[],policy,[],[],false,{start:git,now:{...git,[key]:value}}),'BLOCK',code);
}
for(const [type,kind,gate] of [
  ['API','REMOVED','BLOCK'],['ROUTE','REMOVED','BLOCK'],['FIELD','REMOVED','BLOCK'],
  ['EXPORT','REMOVED','BLOCK'],['REQUIRED','ADDED','BLOCK'],['FUNCTION','REMOVED','REVIEW'],
  ['ROUTE','ADDED','REVIEW'],['EXPORT','ADDED','REVIEW']
]){
  const symbol=[type+' abc'];
  const row=(hash,surface)=>[['src/a.js',hash,0,surface]];
  verify(type,compare(row('a',kind==='REMOVED'?symbol:[]),row('b',kind==='ADDED'?symbol:[]),policy),gate,type+'_'+kind);
}
console.log(JSON.stringify({suite:'synthetic-policy',passed:count}));
