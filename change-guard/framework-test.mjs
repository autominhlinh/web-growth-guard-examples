import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

const {compare,snapshot}=await import(pathToFileURL(resolve(process.env.GUARD_PACKAGE||'.','ai-change-guard/scripts/guard.mjs')));
const cases=[
  ['routes.php',"Route::get('/cart', [Cart::class,'show']);",'','ROUTE_REMOVED'],
  ['routes.php',"Route::get('/cart',[Cart::class,'show']);","Route::get('/cart',[Cart::class,'edit']);",'CONTROLLER_REMOVED'],
  ['routes.php',"Route::resource('orders',OrderController::class);",'','ROUTE_REMOVED'],
  ['routes.php',"Route::get('/x','Handler');","// Route::get('/x','Handler');",'ROUTE_REMOVED'],
  ['routes.php','',"Route::get($url,'Handler');",'DYNAMIC_ADDED'],
  ['app.php','class A{public function view(int $id){}}','class A{}','PHP_METHOD_REMOVED'],
  ['app.php','function preview($value){}','function preview($value,$k){}','PHP_FUNCTION_REMOVED'],
  ['app.php','function f(){return 1;}','function f(){return 2;}','PASS'],
  ['app.php','',"Schema::dropIfExists('drafts');",'DESTRUCTIVE_SCHEMA_ADDED'],
  ['app.php','',"$table->dropColumn('name');",'DESTRUCTIVE_SCHEMA_ADDED'],
  ['app.php','',"$table->string('name');",'COLUMN_ADDED'],
  ['app.php',"config('site.old');","config('site.new');",'CONFIG_KEY_REMOVED'],
  ['app.php','', 'if (', 'ANALYSIS_INCOMPLETE'],
  ['wp.php',"add_action('init','start');",'','WP_ACTION_REMOVED'],
  ['wp.php',"add_filter('the_content','render');",'','WP_FILTER_REMOVED'],
  ['wp.php',"add_shortcode('card','render');",'','SHORTCODE_REMOVED'],
  ['wp.php',"register_post_type('item',[]);",'','POST_TYPE_REMOVED'],
  ['wp.php',"register_taxonomy('color',[]);",'','TAXONOMY_REMOVED'],
  ['wp.php',"add_theme_support('logo');",'','THEME_SUPPORT_REMOVED'],
  ['wp.php',"register_nav_menu('footer','Footer');",'','MENU_REMOVED'],
  ['wp.php',"register_rest_route('my/v1','/card',[]);",'','WP_REST_REMOVED'],
  ['wp.php',"register_rest_route('my/v1','/card',['permission_callback'=>'can']);","register_rest_route('my/v1','/card',[]);",'WP_PERMISSION_REMOVED'],
  ['wp.php','',"delete_option('draft');",'WP_DELETE_ADDED'],
  ['wp.php','',"// delete_option('draft');",'PASS'],
  ['wp.php',"get_option('a');","get_option('b');",'WP_SETTING_REMOVED'],
  ['api.ts',"router.get('/private',view)",'','ROUTE_REMOVED'],
  ['api.ts','export function load(id:number){}','function load(id:number){}','EXPORT_REMOVED'],
  ['api.ts','export const load=(val:string)=>val','export const load=(val:number)=>val','FUNCTION_REMOVED'],
  ['api.ts','interface A {id?:number}','interface A {id:number}','TS_REQUIRED_ADDED'],
  ['api.ts','type Props={id:string}','type Props={}','TS_FIELD_REMOVED'],
  ['api.ts','interface A {id:string}','interface A {id:number}','TS_TYPE_REMOVED'],
  ['api.ts','export type T={id:string}','export type T = { id: string };','PASS'],
  ['app.tsx','const Card=({title}: Props)=><h2>{title}</h2>','const Card=({name}: Props)=><h2>{name}</h2>','PROP_REMOVED'],
  ['app.tsx','function Card(){return <a/>}','function Card(){return <b/>}','PASS'],
  ['app.tsx','function Card(){return <div/>}','','COMPONENT_REMOVED'],
  ['app.jsx','const view=<Route path="/private"/>','const view=null','ROUTE_REMOVED'],
  ['app.jsx','const link=<Link to="/private"/>','const link=null','LINK_REMOVED'],
  ['app.tsx','const view=<p/>','const view=<p>','ANALYSIS_INCOMPLETE']
];
const home=mkdtempSync(join(tmpdir(),'contract-cases-'));
try{
  for(const [i,[file,a,b,expected]] of cases.entries()){
    const folder=join(home,String(i));mkdirSync(folder);
    function tree(source){
      writeFileSync(join(folder,file),(file.endsWith('.php')?'<?php ':'')+source);
      return snapshot(folder);
    }
    const before=tree(a),after=tree(b);
    const r=compare(before,after,{allow:[file],checks:[]});
    assert.doesNotMatch(JSON.stringify([r,before,after]),/\/private|my\/v1|the_content/);
    assert.ok(expected==='PASS'?r.gate==='PASS':r.findings.some(f=>f.code===expected),
      JSON.stringify({i,expected,r}));
  }
  console.log(JSON.stringify({suite:'frameworks',passed:cases.length}));
}finally{rmSync(home,{recursive:true,force:true});}
