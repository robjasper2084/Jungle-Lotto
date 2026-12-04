import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {getEventListeners} from 'node:events';
import {build} from 'esbuild';
import ts from 'typescript';

// Execute the actual main closure, dock controller and SceneWarmup. The
// surrounding game/asset builder and WebGL driver are the only test adapters.
// These checks prove ownership/order; they do not claim GPU completion or FPS.
const mainName=fileURLToPath(new URL('./main.ts',import.meta.url)),mainText=fs.readFileSync(mainName,'utf8');
const main=ts.createSourceFile(mainName,mainText,ts.ScriptTarget.Latest,true,ts.ScriptKind.TS);
let helper;
function findHelper(node){if(ts.isFunctionDeclaration(node)&&node.name?.text==='prepareSceneLighting')helper=node;else ts.forEachChild(node,findHelper);}
findHelper(main);assert(helper);
const declaration=name=>helper.parent.statements.find(node=>ts.isVariableStatement(node)&&node.declarationList.declarations.some(item=>item.name.getText(main)===name));
const holder=declaration('berthLightingPreparations'),warmup=declaration('sceneWarmup');assert(holder&&warmup);
const dockName=fileURLToPath(new URL('./zHost.mjs',import.meta.url)),dockText=fs.readFileSync(dockName,'utf8');
const dock=ts.createSourceFile(dockName,dockText,ts.ScriptTarget.Latest,true,ts.ScriptKind.JS);
const dockFactory=dock.statements.find(node=>ts.isFunctionDeclaration(node)&&node.name?.text==='dockWorld');assert(dockFactory);
const code=`
 import * as T from 'three';
 import {SceneWarmup} from './sceneWarmup.ts';
 import {captureStartupContext,checkStartupAbort,checkStartupContext,StartupContextError,startupResource} from './startupWork.ts';
 export function fixture(initialPreparing=false){
  let scenePreparing=initialPreparing,resetFrameClock=false,clears=0,lost=false;
  const clear=()=>{clears++;};
  const hooks={asset:async()=>{},traffic:async()=>undefined,compile:async()=>{}};
  const canvas=new EventTarget(),records=[],installed=[],scene=new T.Scene(),camera=new T.PerspectiveCamera();
  const renderer={domElement:canvas,shadowMap:{enabled:false,type:1},info:{programs:[]},
   getContext:()=>gl,compileAsync(root,view,target){
    const lights=[];target.traverseVisible(object=>{if(object.isLight)lights.push(object);});
    const drawables=[];root.traverse(object=>{if(object.material)drawables.push(object.name);});
    const row={lights:lights.length,drawables};records.push(row);return hooks.compile(row);
   }};
  const gl={isContextLost:()=>lost,getExtension:()=>null,flush(){}};
  const mesh=name=>{const object=new T.Mesh(new T.BoxGeometry(),new T.MeshStandardMaterial());object.name=name;return object;};
  scene.add(mesh('island pavement'));
  const vehicle=new T.Group();vehicle.name='vehicle without lights';vehicle.visible=false;vehicle.add(mesh('vehicle body'));scene.add(vehicle);
  const layout={center:[2310,-235]},boatLayout=()=>({center:[657.085,737.947]});
  const ready=()=>hooks.asset(),getDisplayedWater=()=>undefined;
  function installBerths(group,location){
   const index=installed.length,crafts=[0,1].map(number=>{
    const root=new T.Group();root.position.set(location.center[0]+number,1,location.center[1]);
    root.add(mesh('berth '+index+' craft '+number));
    root.add(new T.SpotLight(),new T.SpotLight());group.add(root);return {root};
   });
   const result={group,crafts,update(){throw Error('Preparation must not advance berth animation');}};installed.push(result);return result;
  }
  ${dockFactory.getText(dock).replace(/^export\s+/,'')}
  const docks=dockWorld(scene,{}),world={prepareBerthLighting:docks.prepareLighting,prepareTrafficLighting:signal=>hooks.traffic(signal)};
  ${holder.getText(main)}
  ${warmup.getText(main)}
  ${helper.getText(main)}
  return {hooks,canvas,scene,vehicle,records,installed,prepare:prepareSceneLighting,
   get state(){return {scenePreparing,resetFrameClock,clears,holders:berthLightingPreparations};},
   setOuterPreparing(value){scenePreparing=value;},
   lose(){lost=true;canvas.dispatchEvent(new Event('webglcontextlost'));},
   restore(){lost=false;canvas.dispatchEvent(new Event('webglcontextrestored'));},
   visibleLights(){let count=0;scene.traverseVisible(object=>{if(object.isLight)count++;});return count;}
  };
 }
`;
const {outputFiles}=await build({stdin:{contents:code,loader:'ts',sourcefile:'berth-lighting-main-integration.ts',resolveDir:fileURLToPath(new URL('.',import.meta.url))},bundle:true,write:false,platform:'node',format:'esm',logLevel:'error'});
const {fixture}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].text).toString('base64'));
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};
const flush=async()=>{for(let i=0;i<40;i++)await Promise.resolve();};
function browser(t){
 const previous=Object.getOwnPropertyDescriptor(globalThis,'requestAnimationFrame');
 Object.defineProperty(globalThis,'requestAnimationFrame',{configurable:true,value:callback=>queueMicrotask(()=>callback(performance.now()))});
 t.after(()=>{if(previous)Object.defineProperty(globalThis,'requestAnimationFrame',previous);else delete globalThis.requestAnimationFrame;});
 const errors=[];t.mock.method(console,'error',error=>errors.push(error));return errors;
}

test('a later vehicle start prepares newly available berth and island lighting after optional initial asset failure',async t=>{
 const errors=browser(t),f=fixture();f.hooks.asset=async()=>{throw Error('optional berth unavailable');};
 await f.prepare();assert.equal(errors.length,1);assert.equal(f.installed.length,0);assert.equal(f.state.scenePreparing,false);
 const baseline=f.records.length;f.hooks.asset=async()=>{};
 await f.prepare(f.vehicle);
 const warm=f.records.slice(baseline).filter(row=>row.lights===4),drawables=new Set(warm.flatMap(row=>row.drawables));
 assert(warm.length>0);assert(drawables.has('island pavement'),'newly available lights must warm the island, not only the selected vehicle');
 for(let club=0;club<2;club++)for(let craft=0;craft<2;craft++)assert(drawables.has('berth '+club+' craft '+craft));
 assert(drawables.has('vehicle body'));assert.equal(f.vehicle.visible,false);assert.equal(f.visibleLights(),0);
 assert.equal(f.state.scenePreparing,false);assert.equal(f.state.holders,0);assert.equal(f.state.resetFrameClock,true);
});

test('the preparation hold spans optional asset waiting and caller cancellation prevents late publication',async t=>{
 browser(t);const f=fixture(),asset=deferred(),cancel=new AbortController();f.hooks.asset=()=>asset.promise;
 const pending=assert.rejects(f.prepare(undefined,cancel.signal),{name:'AbortError'});
 assert.equal(f.state.scenePreparing,true);assert.equal(f.state.holders,1);await flush();
 cancel.abort();await pending;assert.equal(f.state.scenePreparing,false);assert.equal(f.state.holders,0);assert.equal(f.records.length,0);
 assert.equal(getEventListeners(cancel.signal,'abort').length,0);
 asset.resolve();await flush();assert.equal(f.installed.length,0);
 await f.prepare();assert.equal(f.installed.length,2);assert.equal(f.visibleLights(),0);assert.equal(f.state.scenePreparing,false);
});

test('native context invalidation cancels an asset waiter and the restored generation can prepare normally',async t=>{
 browser(t);const f=fixture(),asset=deferred();f.hooks.asset=()=>asset.promise;
 const pending=assert.rejects(f.prepare(),/context changed/);await flush();f.lose();await pending;
 assert.equal(f.state.scenePreparing,false);assert.equal(f.installed.length,0);assert.equal(f.records.length,0);
 f.restore();asset.resolve();await f.prepare();assert.equal(f.installed.length,2);assert.equal(f.visibleLights(),0);assert.equal(f.state.scenePreparing,false);
});

test('recovery inside a club prepares both its four-light layout and the no-berth exit before restoring the live view',async t=>{
 browser(t);const f=fixture();await f.prepare();
 f.installed[1].group.visible=true;assert.equal(f.visibleLights(),4);
 const baseline=f.records.length;f.lose();f.restore();await f.prepare();
 const recovered=f.records.slice(baseline);
 assert(recovered.some(row=>row.lights===0&&row.drawables.includes('island pavement')),'leaving the club must already have a prepared island program');
 assert(recovered.some(row=>row.lights===4&&row.drawables.includes('island pavement')));
 assert.equal(f.installed[1].group.visible,true);assert.equal(f.installed[0].group.visible,false);assert.equal(f.visibleLights(),4);
 assert.equal(f.state.holders,0);assert.equal(f.state.scenePreparing,false);
});

test('overlapping holders stay blocked when an older shader preparation is cancelled',async t=>{
 browser(t);const f=fixture(),oldCompile=deferred(),newCompile=deferred(),cancel=new AbortController();let calls=0;
 f.hooks.compile=()=>++calls===1?oldCompile.promise:calls===2?newCompile.promise:Promise.resolve();
 const old=assert.rejects(f.prepare(undefined,cancel.signal),{name:'AbortError'});await flush();assert.equal(calls,1);
 const next=f.prepare(f.vehicle);assert.equal(f.state.holders,2);cancel.abort();await old;await flush();
 assert.equal(f.state.holders,1);assert.equal(f.state.scenePreparing,true);assert.equal(calls,2);
 newCompile.resolve();await next;assert.equal(f.state.scenePreparing,false);assert.equal(f.state.holders,0);assert.equal(f.visibleLights(),0);
 oldCompile.resolve();await flush();assert.equal(f.state.scenePreparing,false);assert.equal(f.visibleLights(),0);
});

test('an outer recovery hold survives successful preparation and shader failure until its owner releases it',async t=>{
 browser(t);const f=fixture(true);await f.prepare();assert.equal(f.state.scenePreparing,true);assert.equal(f.state.holders,0);
 f.lose();f.restore();f.hooks.compile=async()=>{throw Error('fixture native shader rejected');};
 await assert.rejects(f.prepare(),/fixture native shader rejected/);
 assert.equal(f.state.scenePreparing,true);assert.equal(f.state.holders,0);assert.equal(f.visibleLights(),0);
 f.setOuterPreparing(false);assert.equal(f.state.scenePreparing,false);
});

test('traffic becoming available after initial preparation warms both real light layouts despite cached island work',async t=>{
 browser(t);const f=fixture();await f.prepare();
 const traffic=f.vehicle;traffic.children[0].name='retained traffic shell';
 f.hooks.traffic=async()=>traffic;
 const baseline=f.records.length;await f.prepare();
 const prepared=f.records.slice(baseline).filter(row=>row.drawables.includes('retained traffic shell'));
 assert(prepared.some(row=>row.lights===0),'The live no-berth shell program must be prepared');
 assert(prepared.some(row=>row.lights===4),'The real four-spotlight berth layout must also prepare the shell');
 assert.equal(traffic.visible,false);assert.equal(f.visibleLights(),0);assert.equal(f.state.scenePreparing,false);
});

test('traffic asset preparation is inside the same input and context cancellation hold',async t=>{
 browser(t);const f=fixture(),asset=deferred();
 f.hooks.traffic=signal=>new Promise((resolve,reject)=>{
  const abort=()=>reject(signal.reason);signal.addEventListener('abort',abort,{once:true});
  asset.promise.then(value=>{signal.removeEventListener('abort',abort);resolve(value);},reject);
 });
 const pending=assert.rejects(f.prepare(),/context changed/);await flush();
 assert.equal(f.state.scenePreparing,true);assert.equal(f.installed.length,0);assert.equal(f.records.length,0);
 f.lose();await pending;assert.equal(f.state.scenePreparing,false);assert.equal(f.state.holders,0);
 asset.resolve(f.vehicle);await flush();assert.equal(f.installed.length,0);assert.equal(f.records.length,0);
});
