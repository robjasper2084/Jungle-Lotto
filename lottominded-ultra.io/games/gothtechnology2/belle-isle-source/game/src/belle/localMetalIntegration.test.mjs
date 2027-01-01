import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {fileURLToPath} from 'node:url';
import {installRenderSubmissionProbe} from './renderSubmissionDiagnostics.ts';
import {createNatureRenderProbe} from './renderDiagnostics.ts';
import {readFile} from 'node:fs/promises';

// Exercise the real boot guard and settings spread without executing the game.
const main=await readFile(new URL('./main.ts',import.meta.url),'utf8');
const setup=main.slice(main.indexOf(' const profileQuery=new URLSearchParams(location.search);'),main.indexOf(' const submissionProbe=renderProbe?'));
const worldStart=main.indexOf('...(localMetalDurations?');
const receipt=main.slice(worldStart,main.indexOf('jetsonBridgeWarmup,',worldStart));
assert.match(setup,/await import\('\.\/localMetal\.ts'\)/);
assert.match(receipt,/localMetalDurations/);
const bundle=await build({stdin:{contents:'export async function configure(renderer,scene,camera,renderProbe,desktopMetal,aaDevice,ipad,world){'+
 setup+'return ()=>({'+receipt+'});}',loader:'ts',resolveDir:fileURLToPath(new URL('.',import.meta.url))},bundle:true,write:false,platform:'node',format:'esm'});
const {configure}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
const originals=['document','location','innerWidth','innerHeight','devicePixelRatio'].map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]);
test.afterEach(()=>{
 for(const [key,descriptor] of originals){
  if(descriptor)Object.defineProperty(globalThis,key,descriptor);
  else Reflect.deleteProperty(globalThis,key);
 }
});
const loopback='http://127.0.0.1:5555/?profile=1&locationPerf=1&renderTrace=1';
const b=await build({entryPoints:[fileURLToPath(new URL('./rideProfile.ts',import.meta.url))],bundle:true,write:false,platform:'node',format:'esm'});
const {RideProfile}=await import('data:text/javascript;base64,'+Buffer.from(b.outputFiles[0].contents).toString('base64'));
class Element{
 style={};children=[];append(c){this.children.push(c);}setAttribute(){}
}
async function run(withTimer,supported=true){
 const settings=new Element();
 globalThis.document={hidden:false,createElement:()=>new Element(),getElementById:()=>settings,addEventListener(){}};
 Object.assign(globalThis,{location:new URL(loopback),innerWidth:1440,innerHeight:900,devicePixelRatio:1});
 const ext={TIME_ELAPSED_EXT:1,QUERY_COUNTER_BITS_EXT:2,GPU_DISJOINT_EXT:3};
 let queryCount=0,elapsed=false,drawCount=0;
 const gl=new Proxy({
  getExtension:()=>supported?ext:null,getParameter:()=>false,isContextLost:()=>false,
  QUERY_RESULT_AVAILABLE:4,QUERY_RESULT:5,CURRENT_QUERY:6,
  getQuery(k,p){return p===2?64:null;},
  getQueryParameter(q,p){return p===4?true:40000000;},
  beginQuery(){assert.equal(elapsed,false);elapsed=true;queryCount++;},endQuery(){assert.equal(elapsed,true);elapsed=false;},
  createQuery(){return {};},deleteQuery(){},drawElements(){drawCount++;}
 },{get:(o,k)=>k in o?o[k]:(()=>{})});
 const renderer={domElement:new EventTarget(),info:{render:{calls:1,triangles:2}},getRenderTarget:()=>null,getContext:()=>gl,
 xr:{isPresenting:false},getScissorTest:()=>false,renderBufferDirect(){gl.drawElements();},
 render(s,c){s.updateMatrixWorld();this.renderBufferDirect(c,s,{id:1},{id:2,name:'mat'}, {id:3,name:'demo'});}};
 const scene={updateMatrixWorld(){}},camera={position:{x:1,z:2}};
 const gate=createNatureRenderProbe(location.search,()=>0,true);
 const original=renderer.render;
 const world={stats:Object.freeze({performanceDiagnostic:false})};
 const settingsReader=await configure(renderer,scene,camera,withTimer?gate:undefined,true,{coarsePointer:false},false,world);
 const sub=installRenderSubmissionProbe(renderer,scene,()=>1);
 const profile=new RideProfile(settingsReader,{submissionCoverage:()=>sub.coverage()});
 profile.start();
 for(let i=0;i<100;i++){
  camera.position.x=i;gate.beginFrame(true);sub.beginFrame(true);
  renderer.render(scene,camera);
  profile.sample(.07,[1,2,3,4,5],1,2,3,4,i,2,4,'fixture',true,gate.finishFrame(),sub.finishFrame());
 }
 profile.finish('manual');
 const report=JSON.parse(settings.children[0].children[2].value);
 sub.dispose();renderer.domElement.dispatchEvent(new Event('webglcontextlost'));
 assert.equal(renderer.render,original);
 assert.equal(drawCount,100);assert.equal(elapsed,false);
 assert.equal(report.submissionInstrumentation.atFinish.status,'complete');
 return {report,queryCount};
}
test('profile snapshots keep timings separate from world settings, existing counts and submission hooks',async()=>{
 const {report:a}=await run(false);
 assert(!('localMetalDurations' in a.settings)&&!('localMetalDurations' in a.settingsAtStart));
 for(const ext of [true,false]){
  const {report:b,queryCount}=await run(true,ext);
  assert.deepEqual(b.settings.world,a.settings.world);assert.deepEqual(b.settingsAtStart.world,a.settingsAtStart.world);
  for(const row of b.settings.localMetalDurations.rows){
   assert(row.beginMs<=row.endMs&&row.endMs<=row.firstAvailablePollMs);
   assert.equal(row.lastPendingPollMs,null);
   assert.equal(row.elapsedNs,40000000);
  }
  assert.equal(b.settingsAtStart.localMetalDurations.rows.length,0);
  assert.equal(b.settings.localMetalDurations.status,ext?'observing':'unsupported');
  assert.equal(queryCount,ext?10:0);
  assert.equal(b.settings.localMetalDurations.rows.length,ext?9:0);
  assert.equal(b.settings.localMetalDurations.outstanding,ext?1:0);
  for(const key of ['frames','metrics','over50ms','over100ms','over250ms','slowFrames','renderDiagnostics','submissionDiagnostics','submissionInstrumentation'])
   assert.deepEqual(a[key],b[key]);
 }
});

test('main boot admits only the three singleton flags on loopback desktop Metal, including a separate iPad veto',async()=>{
 const accepted=['127.0.0.1','localhost','[::1]'].map(host=>'http://'+host+'/?renderTrace=1&profile=1&locationPerf=1');
 const refused=[{ipad:true},{desktopMetal:false},{coarse:true},{url:loopback.replace('127.0.0.1','example.com')},
  {url:loopback.replace('http:','https:')},{url:loopback+'&unknown=1'},{url:loopback.replace('profile=1','profile=manual')},
  ...['profile','renderTrace','locationPerf'].flatMap(k=>[
   {url:loopback+'&'+k+'=1'},{url:loopback.replace(k+'=1','')},{url:loopback.replace(k+'=1',k+'=0')}])];
 for(const opts of [...accepted.map(url=>({url,pass:true})),...refused]){
  globalThis.location=new URL(opts.url||loopback);
  const gate=createNatureRenderProbe(location.search,()=>0,true);
  let contexts=0;
  const renderer={getContext(){contexts++;return {isContextLost:()=>false,getExtension:()=>null};},render(){}};
  const stats=Object.freeze({marker:true});
  const read=await configure(renderer,{},{},gate,opts.desktopMetal??true,{coarsePointer:opts.coarse??false},opts.ipad??false,{stats});
  assert.equal(contexts,opts.pass?1:0);
  const value=read();
  assert.equal('localMetalDurations' in value,!!opts.pass);
  if(opts.pass)assert.equal(value.localMetalDurations.status,'unsupported');
  assert.deepEqual(value.world,{marker:true});
 }
});
