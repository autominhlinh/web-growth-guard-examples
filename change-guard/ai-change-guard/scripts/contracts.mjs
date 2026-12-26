import {phpContracts,typedContracts} from './frameworks.mjs';
import {createRequire} from 'node:module';
const parse = typeof WGG_BUNDLE==='undefined'
  ? createRequire(import.meta.url)('acorn').parse
  : require('acorn').parse;
import {createHash} from 'node:crypto';

const key=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const verbs=new Set(['get','post','put','patch','delete','head','options','all']);
function javascript(source,add){
  let program;
  try { program=parse(source,{ecmaVersion:'latest',sourceType:'module'}); }
  catch { program=parse(source,{ecmaVersion:'latest',sourceType:'script'}); }
  function visit(node) {
    if(!node || typeof node!=='object')return;
    if(node.type==='FunctionDeclaration' && node.id){
      add('FUNCTION',[node.id.name,node.async,node.generator,node.params.map(p=>p.type)]);
    }
    if(node.type==='VariableDeclarator' && node.id.type==='Identifier' &&
       ['ArrowFunctionExpression','FunctionExpression'].includes(node.init?.type)){
      add('FUNCTION',[node.id.name,node.init.async,node.init.generator,node.init.params.map(p=>p.type)]);
    }
    if(node.type==='ExportNamedDeclaration'){
      if(node.declaration?.id) add('EXPORT',node.declaration.id.name);
      for(const decl of node.declaration?.declarations||[]) if(decl.id.name)add('EXPORT',decl.id.name);
      for(const s of node.specifiers) add('EXPORT',s.exported.name??s.exported.value);
    }
    if(node.type==='ExportDefaultDeclaration') add('EXPORT','default');
    if(node.type==='CallExpression' && node.callee.type==='MemberExpression'){
      const method=node.callee.property.name;
      if(['app','router','server'].includes(node.callee.object.name) && verbs.has(method)){
        const arg=node.arguments[0];
        if(typeof arg?.value==='string') add('ROUTE',[method,arg.value]);
        else add('DYNAMIC',method);
      }
    }
    for(const value of Object.values(node)) if(value && typeof value==='object')visit(value);
  }
  visit(program);
}
function jsonContracts(source,add){
  const doc=JSON.parse(source);
  if(!doc || typeof doc!=='object')return;
  if(doc.openapi || doc.swagger){
    for(const [url,methods] of Object.entries(doc.paths??{}))
      for(const method of Object.keys(methods))
        if(verbs.has(method)) add('API',[method,url]);
  }
  function schema(shape,at){
    for(const [field,value] of Object.entries(shape.properties??{})){
      add('FIELD',[at,field,value.type??value.$ref??null]);
      if(shape.required?.includes(field)) add('REQUIRED',[at,field]);
      if(value.properties) schema(value,[...at,field]);
    }
  }
  if(doc.$schema || doc.type==='object') schema(doc,[]);
  for(const [name,shape] of Object.entries(doc.components?.schemas??doc.definitions??{}))schema(shape,[name]);
}

// Only type labels and one-way identifiers go in a private session.
export function contracts(file,data){
  if(!/\.(c?js|mjs|json|php|[cm]?ts|tsx|jsx)$/i.test(file))return null;
  if(data.length>512*1024) return {incomplete:true};
  const result=[];
  const add=(kind,value)=>result.push(kind+' '+key(value));
  try {
    const text=new TextDecoder('utf8',{fatal:true}).decode(data);
    if(/\.json$/i.test(file))jsonContracts(text,add);
    else if(/\.php$/i.test(file))phpContracts(text,add);
    else if(/\.([cm]?ts|tsx|jsx)$/i.test(file))typedContracts(file,text,add);
    else javascript(text,add);
    if(result.length>2000)return {incomplete:true};
    return result.sort();
  } catch {return {incomplete:true};}
}

export function contractChanges(before=[],after=[]){
  if(before.incomplete || after.incomplete)return [['ANALYSIS_INCOMPLETE','REVIEW']];
  const balance=new Map(), flags=new Map();
  for(const id of before)balance.set(id,(balance.get(id)||0)-1);
  for(const id of after)balance.set(id,(balance.get(id)||0)+1);
  for(const [id,n] of balance){
    if(!n)continue;
    const type=id.split(' ')[0];
    const breaking=n<0
      ? ['ROUTE','API','FIELD','EXPORT','PHP_METHOD','PHP_FUNCTION','SHORTCODE','WP_REST',
        'WP_PERMISSION','BLOCK_TYPE','POST_TYPE','TAXONOMY','COMPONENT','TS_FIELD'].includes(type)
      : ['REQUIRED','TS_REQUIRED','DESTRUCTIVE_SCHEMA','WP_DELETE'].includes(type);
    flags.set(type+(n<0?'_REMOVED':'_ADDED'),breaking?'BLOCK':'REVIEW');
  }
  return [...flags];
}
