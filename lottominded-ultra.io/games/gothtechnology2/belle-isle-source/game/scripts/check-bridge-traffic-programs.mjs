// Native D3D11 diagnostic. The original 90-second driver owns gameplay acceptance.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createCoopStaticServer} from './coop-static-server.mjs';
if(process.argv.length!==4)throw Error('Usage: node scripts/check-bridge-traffic-programs.mjs <dist> <report.json>');
const dist=resolve(process.argv[2]),output=resolve(process.argv[3]);
const {chromium}=createRequire(resolve(import.meta.dirname,'../../../package.json'))('@playwright/test');
function observe(){
 // This callback runs in the page. The production shader selector is deliberately independent.
 function category(mesh,material){
  if(/^Propeller_.+ spin-up$/.test(mesh.name)&&material.transparent)return 'jetson-spin';
  if(/^Chrysler .+ exterior$/.test(mesh.name)&&mesh.geometry.hasAttribute('role'))return 'chrysler';
  if(mesh.isInstancedMesh&&mesh.name==='Jetson_Rotor_Blur')return 'jetson-rotor-blur';
  if(mesh.name==='JetsonCanopyGlass')return 'jetson-glass';
  if(mesh.name==='Dash_Dynamic_Surface')return 'jetson-dash';
  if(mesh.name==='DS_Hoodie_Woman_01_Hoodie_Surface_0')return 'hoodie';
  if(material.name==='Whitewall and tread')return 'cadillac-tire';
  if(material.name==='06 | Ivory seat upholstery')return 'jetson-ivory';
  if(/Carbon fiber 2x2 twill/i.test(material.name))return 'jetson-carbon';
  if(/Industrial_Paint/i.test(material.name))return 'jetson-paint';
  if(/Pilot_Armor/i.test(material.name))return 'jetson-pilot';
  return null;
 }
 const visits=[],events=window.__THREE_DEVTOOLS__??=new EventTarget();
 window.readTargetShaderProof=()=>visits.map(f=>f());
 events.addEventListener('observe',event=>{
  const renderer=event.detail;
  if(renderer?.domElement?.id!=='game'||typeof renderer.compile!=='function'||renderer.__targetProbe)return;
  renderer.__targetProbe=true;
  const compile=renderer.compile,gl=renderer.getContext();
  renderer.compile=function(root,camera,scene){
   const result=compile.call(this,root,camera,scene);
   if(root.name!=='Bridge traffic shader preparation')return result;
   let lights=0;scene.traverseVisible(o=>{if(o.isSpotLight&&o.layers.test(camera.layers))lights++;});
   const rows=[];
   root.traverse(mesh=>{
    for(const material of [].concat(mesh.material??[])){
     const key=category(mesh,material);
     if(!key)continue;
     const programs=renderer.properties.get(material).programs;
     for(const wrapper of programs?.values()??[])rows.push({key,mesh:mesh.name,handle:wrapper.program});
    }
   });
   visits.push(()=>{
    const categories={};
    for(const {key,mesh,handle} of rows){
     const sources=(gl.getAttachedShaders(handle)??[]).map(shader=>gl.getShaderSource(shader));
     const spots=sources.map(source=>source?.match(/uniform\s+SpotLight\s+spotLights\s*\[\s*(\d+)/)?.[1]).find(v=>v!==undefined);
     // The dashboard and rotor blur use unlit programs in both layouts.
     const unlit=(key==='jetson-dash'||key==='jetson-rotor-blur')&&spots===undefined;
     if(!unlit&&Number(spots)!==lights)continue;
     const linked=gl.getProgramParameter(handle,gl.LINK_STATUS);
     const item=categories[key]??={meshes:new Set(),programs:new Set(),faces:new Set(),linked:true};
     if(key==='jetson-spin'){
      const vertex=sources.find(source=>source?.includes('gl_Position'));
      if(vertex){
       const face=/^#define FLIP_SIDED\b/m.test(vertex)?'back':/^#define DOUBLE_SIDED\b/m.test(vertex)?'double':'front';
       item.faces.add(face);
      }
     }
     item.meshes.add(mesh);item.programs.add(handle);item.linked&&=!!linked;
    }
    return {lights,categories:Object.fromEntries(Object.entries(categories).map(([key,v])=>[key,{meshNames:[...v.meshes],linkedPrograms:v.programs.size,linked:v.linked,...(v.faces.size?{faces:[...v.faces].sort()}:{})}]))};
   });
   return result;
  };
 });
}
const server=createCoopStaticServer(dist);await new Promise(r=>server.listen(0,'127.0.0.1',r));
let browser;
try{
 browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--use-gl=angle','--use-angle=d3d11']});
 const page=await browser.newPage({viewport:{width:1440,height:900}});page.setDefaultTimeout(180000);
 const errors=[];page.on('pageerror',e=>errors.push(String(e.stack)));
 await page.addInitScript(observe);
 await page.goto('http://127.0.0.1:'+server.address().port+'/?profile=1&locationPerf=1',{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>['ready','error'].includes(document.querySelector('#welcome')?.dataset.state));
 assert.equal(await page.locator('#welcome').getAttribute('data-state'),'ready');
 await page.locator('.cinema-ride-picker > summary').click();
 await page.locator('.ride-options label').filter({hasText:'One wheel'}).click();
 await page.getByRole('button',{name:'Use this ride',exact:true}).click();
 await page.locator('#start').click();
 await page.waitForFunction(()=>!document.body.classList.contains('at-start')||document.querySelector('#welcome')?.dataset.state==='error');
 const proof=await page.evaluate(()=>{
  const gl=document.querySelector('#game').getContext('webgl2'),ext=gl.getExtension('WEBGL_debug_renderer_info');
  return {renderer:gl.getParameter(ext?.UNMASKED_RENDERER_WEBGL??gl.RENDERER),started:!document.body.classList.contains('at-start'),views:window.readTargetShaderProof()};
 });
 proof.errors=errors;
 await writeFile(output,JSON.stringify(proof,null,2)+'\n');
 console.log(JSON.stringify({renderer:proof.renderer,layouts:proof.views.map(v=>v.lights)}));assert(proof.started);assert.match(proof.renderer,/Direct3D11/i);assert.doesNotMatch(proof.renderer,/SwiftShader|Basic Render Driver|\bWARP\b/i);assert.equal(errors.length,0);
 for(const lights of [1,5]){
  const row=proof.views.find(v=>v.lights===lights);assert(row,'Missing '+lights+'-spotlight group');
  for(const key of ['chrysler','jetson-spin','jetson-rotor-blur','jetson-carbon','jetson-ivory','jetson-glass','jetson-dash','jetson-paint','jetson-pilot','cadillac-tire','hoodie'])assert(row.categories[key]?.linked&&row.categories[key].linkedPrograms>0,key+' missing at '+lights+' lights');
  assert.deepEqual(row.categories['jetson-spin'].faces,['back','front'],'spin-up faces at '+lights+' lights');
 }
}finally{await browser?.close();server.closeAllConnections();await new Promise(ok=>server.close(ok));}
