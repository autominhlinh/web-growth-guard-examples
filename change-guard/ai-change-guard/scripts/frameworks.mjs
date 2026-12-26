import {createRequire} from 'node:module';
const php = typeof WGG_BUNDLE==='undefined' ? createRequire(import.meta.url)('php-parser') : require('php-parser');
const babel = typeof WGG_BUNDLE==='undefined' ? createRequire(import.meta.url)('@babel/parser') : require('@babel/parser');

const verbs=new Set(['get','post','put','patch','delete','options','any','resource','apiresource','view','redirect']);
const wp=new Map([
  ['add_action','WP_ACTION'],['add_filter','WP_FILTER'],['add_shortcode','SHORTCODE'],
  ['register_post_type','POST_TYPE'],['register_taxonomy','TAXONOMY'],
  ['add_theme_support','THEME_SUPPORT'],['register_nav_menu','MENU'],
  ['register_block_type','BLOCK_TYPE'],['register_sidebar','SIDEBAR']
]);
const literal=n=>n?.kind==='string'?n.value:null;
const property=(n,k)=>n?.items?.find(i=>literal(i?.key)===k)?.value;
const signature=n=>[n.name?.name,n.visibility,n.isStatic,n.arguments.map(p=>
  [p.type?.name,p.nullable,p.variadic,p.byref,p.value!=null]),n.type?.name,n.nullable];

export function phpContracts(text,add) {
  const program=new php.Engine({parser:{version:'8.3',suppressErrors:false}}).parseCode(text);
  function visit(n,owner=''){
    if(!n || typeof n!=='object')return;
    if(n.kind==='class') owner=n.name?.name||'anonymous';
    if(n.kind==='method' && n.visibility!=='private')add('PHP_METHOD',[owner,...signature(n)]);
    if(n.kind==='function')add('PHP_FUNCTION',signature(n));
    if(n.kind==='call'){
      const target=n.what, args=n.arguments, first=literal(args[0]);
      const fn=target.kind==='name'?target.name.split('\\').pop().toLowerCase():'';
      const name=target.what?.name?.split?.('\\').pop();
      const method=target.offset?.name?.toLowerCase?.();
      if(target.kind==='staticlookup' && name==='Route' && verbs.has(method)){
        if(first===null)add('DYNAMIC',method);
        else {
          add('ROUTE',[method,first]);
          const [cls,handler]=args[1]?.items||[];
          const action=literal(args[1])??literal(handler?.value);
          if(action)add('CONTROLLER',[method,first,cls?.value?.what?.name,action]);
        }
      }
      if(target.kind==='staticlookup' && name==='Schema'){
        add(['drop','dropifexists','rename'].includes(method)?'DESTRUCTIVE_SCHEMA':'SCHEMA',[method,first,literal(args[1])]);
      }
      if(target.kind==='propertylookup' && name==='table' && method){
        add(/^(drop|rename|change)/.test(method)?'DESTRUCTIVE_SCHEMA':'COLUMN',[method,first,literal(args[1])]);
      }
      if(wp.has(fn)){
        const id=fn==='register_sidebar'?literal(property(args[0],'id')):first;
        if(id===null)add('DYNAMIC',fn);
        else {
          add(wp.get(fn),id);
          if(['add_action','add_filter','add_shortcode'].includes(fn) && literal(args[1]))
            add('CALLBACK',[fn,id,literal(args[1]),args[2]?.value,args[3]?.value]);
        }
      }
      if(fn==='register_rest_route'){
        const route=literal(args[1]);
        if(first===null||route===null)add('DYNAMIC',fn);
        else {
          const options=args[2], methods=literal(property(options,'methods'));
          add('WP_REST',[first,route,methods]);
          if(property(options,'permission_callback')) add('WP_PERMISSION',[first,route]);
        }
      }
      if(['delete_option','delete_post_meta','wp_delete_post','delete_user_meta','delete_site_option'].includes(fn))
        add('WP_DELETE',[fn,first,literal(args[1])]);
      if(['update_option','add_option','get_option','set_theme_mod','get_theme_mod','register_setting'].includes(fn))
        add('WP_SETTING',[fn,fn==='register_setting'?literal(args[1]):first]);
      if(fn==='config' || fn==='env')add('CONFIG_KEY',[fn,first]);
    }
    for(const value of Object.values(n))if(value && typeof value==='object')visit(value,owner);
  }
  visit(program);
}

// Keep syntax, omit source locations, formatting, and comments.
function normalized(node){
  return JSON.stringify(node,(k,v)=>['start','end','loc','extra','leadingComments','trailingComments','innerComments'].includes(k)?undefined:v);
}
export function typedContracts(file,text,add){
  const plugins=[];
  if(/\.[cm]?tsx?$/i.test(file))plugins.push('typescript');
  if(/x$/i.test(file))plugins.push('jsx');
  const {program}=babel.parse(text,{sourceType:'unambiguous',plugins,attachComment:false});
  function visit(n,scope=''){
    if(!n || typeof n!=='object')return;
    if(n.type==='ExportNamedDeclaration'){
      if(n.declaration?.id)add('EXPORT',n.declaration.id.name);
      for(const d of n.declaration?.declarations||[])if(d.id.name)add('EXPORT',d.id.name);
      for(const s of n.specifiers)add('EXPORT',s.exported.name??s.exported.value);
    }
    if(n.type==='ExportDefaultDeclaration')add('EXPORT','default');
    if(['TSInterfaceDeclaration','TSTypeAliasDeclaration'].includes(n.type))scope=n.id.name;
    if(n.type==='TSPropertySignature'){
      const field=n.key.name??n.key.value;
      add('TS_FIELD',[scope,field]);
      if(!n.optional)add('TS_REQUIRED',[scope,field]);
      add('TS_TYPE',[scope,field,normalized(n.typeAnnotation)]);
    }
    if(['FunctionDeclaration','TSDeclareFunction','VariableDeclarator'].includes(n.type)){
      const fn=n.type==='VariableDeclarator'?n.init:n;
      if(n.id?.name && fn?.params){
        const name=n.id.name;
        add('FUNCTION',[name,fn.async,fn.params.map(p=>[p.type,p.optional,normalized(p.typeAnnotation)]),normalized(fn.returnType)]);
        if(/^[A-Z]/.test(name)){
          add('COMPONENT',name);
          for(const p of fn.params[0]?.properties||[])if(p.key?.name)add('PROP',[name,p.key.name]);
        }
      }
    }
    if(n.type==='JSXOpeningElement' && ['Route','Link'].includes(n.name.name)){
      const attr=n.attributes.find(a=>a.name?.name===(n.name.name==='Route'?'path':'to'));
      if(attr?.value?.type==='StringLiteral')add(n.name.name==='Route'?'ROUTE':'LINK',attr.value.value);
      else if(attr)add('DYNAMIC',n.name.name);
    }
    if(n.type==='CallExpression' && ['app','router','server'].includes(n.callee.object?.name) && verbs.has(n.callee.property?.name)){
      const arg=n.arguments[0], verb=n.callee.property.name;
      if(arg?.type==='StringLiteral')add('ROUTE',[verb,arg.value]);
      else add('DYNAMIC',verb);
    }
    for(const v of Object.values(n))if(v && typeof v==='object')visit(v,scope);
  }
  visit(program);
}
