import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {getEventListeners} from 'node:events';
import ts from 'typescript';
import * as T from 'three';
import {WebGLProperties} from 'three/src/renderers/webgl/WebGLProperties.js';
import {StartupContextError,startupContextEpoch,warmObjectTextures} from './startupWork.ts';
import {prepareRemoteModel,type RemoteModelPreparationOptions} from './remoteModelPreparation.ts';

const read=(name:string)=>readFileSync(new URL(name,import.meta.url),'utf8');
const tick=()=>new Promise<void>(resolve=>setImmediate(resolve));
async function until(check:()=>boolean){for(let i=0;i<200;i++){if(check())return;await new Promise(resolve=>setTimeout(resolve,1));}throw Error('Remote preparation fixture did not reach its boundary');}
function declaration(source:ts.SourceFile,find:(node:ts.Node)=>boolean){let found:ts.Node|undefined;const visit=(node:ts.Node)=>{if(find(node))found=node;ts.forEachChild(node,visit);};visit(source);assert(found);return found;}
const nativeSource=ts.createSourceFile('WebGLRenderer.js',read('../../node_modules/three/src/renderers/WebGLRenderer.js'),ts.ScriptTarget.Latest,true,ts.ScriptKind.JS);
function nativeMethod(name:string){
 const node=declaration(nativeSource,node=>ts.isBinaryExpression(node)&&node.left.getText(nativeSource)==='this.'+name||ts.isFunctionDeclaration(node)&&node.name?.text===name);
 return ts.isBinaryExpression(node)?node.right.getText(nativeSource):node.getText(nativeSource);
}
function mainPreparation(renderer:unknown,camera:T.Camera,scene:T.Scene){
 const main=ts.createSourceFile('main.ts',process.env.BELLE_REMOTE_MAIN_SOURCE?readFileSync(process.env.BELLE_REMOTE_MAIN_SOURCE,'utf8'):read('main.ts'),ts.ScriptTarget.Latest,true,ts.ScriptKind.TS);
 const call=declaration(main,node=>ts.isNewExpression(node)&&node.expression.getText(main)==='OnlineRiders') as ts.NewExpression;
 assert.equal(call.arguments?.length,5);
 const code=ts.transpileModule('return ('+call.arguments![4].getText(main)+');',{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
 return new Function('renderer','camera','scene','warmObjectTextures','prepareRemoteModel',code)(renderer,camera,scene,warmObjectTextures,prepareRemoteModel) as (model:T.Object3D)=>Promise<unknown>;
}

type NativeTask={callback:()=>void;delay:number};
type Program={program:{generation:number;key:string};isReady():boolean;getUniforms():void};
type MaterialPrograms={programs:Map<string,Program>;currentProgram?:Program};
function rendererFixture(parallel=false){
 const canvas=new EventTarget(),scene=new T.Scene(),camera=new T.PerspectiveCamera(60,1.5,.08,22000);
 const sun=new T.DirectionalLight();sun.castShadow=true;scene.add(sun);
 let lost=false,generation=0,properties=new WebGLProperties(),complete=true,linked=true,subscriptions=0;
 let afterCompile:(()=>void)|undefined,afterPoll:((handle:Program['program'],kind:number)=>void)|undefined,afterUpload:(()=>void)|undefined;
 const programs:Program[]=[],tasks:NativeTask[]=[],uploads:T.Texture[]=[],polls:{key:string;kind:number}[]=[],reflected:string[]=[],compileCalls:T.Object3D[]=[];
 const cache=new Map<string,Program>(),failedKeys=new Set<string>();
 const epoch=startupContextEpoch(canvas as HTMLCanvasElement)!,subscribe=epoch.subscribe;
 epoch.subscribe=listener=>{subscriptions++;const remove=subscribe(listener);let removed=false;return()=>{if(!removed){removed=true;subscriptions--;remove();}};};
 const gl={LINK_STATUS:2,isContextLost:()=>lost,getExtension:()=>parallel?{COMPLETION_STATUS_KHR:1}:null,
  flush(){assert(!lost);},
  getProgramParameter(handle:Program['program'],kind:number){assert(!lost);assert.equal(handle.generation,generation,'No native query may use a previous context handle');polls.push({key:handle.key,kind});afterPoll?.(handle,kind);return kind===1?complete:linked&&!failedKeys.has(handle.key);},
 };
 const getProgram=(material:T.Material,_scene:T.Scene,object:T.Object3D)=>{
  const key=material.uuid+':'+Number(!!(object as T.InstancedMesh).isInstancedMesh)+':'+material.side;
  let entry=cache.get(key);
  if(!entry){const handle={generation,key};entry={program:handle,isReady:()=>parallel?complete:true,getUniforms(){assert(!lost);assert.equal(handle.generation,generation,'No reflection may use a previous context handle');reflected.push(key);}};cache.set(key,entry);programs.push(entry);}
  const owner=properties.get(material) as MaterialPrograms;owner.programs??=new Map();owner.programs.set(key,entry);owner.currentProgram=entry;return entry;
 };
 const native=Function('properties','extensions','setTimeout','getProgram','renderStates','renderStateStack','DoubleSide','BackSide','FrontSide',
  'let currentRenderState;'+nativeMethod('prepareMaterial')+';const compile='+nativeMethod('compile')+';const compileAsync='+nativeMethod('compileAsync')+';return {compile,compileAsync,replaceProperties(next){properties=next;}};')
  (properties,{get:()=>parallel?{}:null},(callback:()=>void,delay:number)=>tasks.push({callback,delay}),getProgram,
   {get:()=>({init(){},pushLight(){},pushShadow(){},setupLights(){}})},[],T.DoubleSide,T.BackSide,T.FrontSide);
 const renderer={domElement:canvas,getContext:()=>gl,get properties(){return properties;},info:{programs},shadowMap:{enabled:true},
  initTexture(texture:T.Texture){assert(!lost);uploads.push(texture);afterUpload?.();},
  compile(root:T.Object3D,view:T.Camera,target:T.Scene){
   assert.equal(view,camera);assert.equal(target,scene);assert(!lost);compileCalls.push(root);
   const materials=native.compile.call(renderer,root,view,target) as Set<T.Material>;afterCompile?.();return materials;
  },compileAsync:native.compileAsync,
 };
 return{renderer,scene,camera,sun,canvas,tasks,uploads,programs,polls,reflected,compileCalls,failedKeys,
  owned:(material:T.Material)=>properties.get(material) as MaterialPrograms,
  prepare:(root:T.Object3D,options?:RemoteModelPreparationOptions)=>prepareRemoteModel(renderer as unknown as Parameters<typeof prepareRemoteModel>[0],root,camera,scene,options),
  addUnrelatedProgram(){const material=new T.MeshStandardMaterial(),object=new T.Mesh(new T.BoxGeometry(),material);return getProgram(material,scene,object);},
  onCompile:(hook:typeof afterCompile)=>{afterCompile=hook;},onPoll:(hook:typeof afterPoll)=>{afterPoll=hook;},onUpload:(hook:typeof afterUpload)=>{afterUpload=hook;},
  setComplete:(value:boolean)=>{complete=value;},setLinked:(value:boolean)=>{linked=value;},subscriptions:()=>subscriptions,
  replaceContext(){lost=true;canvas.dispatchEvent(new Event('webglcontextlost',{cancelable:true}));generation++;properties=new WebGLProperties();native.replaceProperties(properties);programs.length=0;cache.clear();lost=false;canvas.dispatchEvent(new Event('webglcontextrestored'));},
 };
}

// Execute the actual class body; only browser canvas and asset-loader boundaries
// are controlled. Remote publication, loading flags, retries and disposal are
// the application's real methods, not a copied state machine.
function onlineFixture(kind:'vehicle'|'cadillac',prepare:(root:T.Object3D)=>Promise<unknown>,scene:T.Scene,textureCount=1){
 const source=ts.createSourceFile('onlineRiders.ts',read('onlineRiders.ts'),ts.ScriptTarget.Latest,true,ts.ScriptKind.TS);
 const node=declaration(source,node=>ts.isClassDeclaration(node)&&node.name?.text==='OnlineRiders');
 const code=ts.transpileModule(node.getText(source).replace(/^export\s+/,'')+'\nreturn OnlineRiders;',{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
 let loaderCalls=0,now=1000;const roots:T.Group[]=[],disposed:T.Group[]=[],disposedTextures:T.Texture[]=[],errors:unknown[][]=[];
 const choice={vehicle:'corleo',pilot:'test',livery:'test'};
 const makeModel=()=>{loaderCalls++;const root=new T.Group();for(let i=0;i<textureCount;i++){const map=new T.DataTexture(new Uint8Array([255,1,2,255]),1,1);map.needsUpdate=true;map.addEventListener('dispose',()=>disposedTextures.push(map));root.add(new T.Mesh(new T.BoxGeometry(),new T.MeshStandardMaterial({map})));}roots.push(root);return root;};
 const dispose=(root:T.Group)=>{disposed.push(root);root.removeFromParent();root.traverse(object=>{if((object as T.Mesh).isMesh){const mesh=object as T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>;mesh.material.map?.dispose();mesh.material.dispose();mesh.geometry.dispose();}});};
 class RiderView{root=new T.Group();apply(){}dispose(){this.root.removeFromParent();}}
 const deps={T,ThreeRiderView:RiderView,HUMAN_PROFILE:{},PLAYER_COLORS:['#ffffff','#00ffff'],applyRealisticMaterials:()=>[],authoredChoice:()=>choice,
  createVehicleModel:async()=>{const root=makeModel();return{root,choice,update(){},dispose:()=>dispose(root)};},
  prepareCadillacActor:async()=>{const root=makeModel();return{ride:{model:root,variant:'cadillac',sim:{pose:{}},present(){},remoteLights(){},presentNetworkPanels(){}},dispose:()=>dispose(root)};},
  isCadillacVariant:(value:string)=>value==='cadillac',
  document:{createElement:()=>({width:0,height:0,getContext:()=>({fillRect(){},fillText(){}})}),getElementById:()=>null},performance:{now:()=>now},console:{error:(...args:unknown[])=>errors.push(args)},
 };
 const OnlineRiders=new Function(...Object.keys(deps),code)(...Object.values(deps));
 const riders=new OnlineRiders(scene,{height:()=>0},{},{},prepare);
 const sample={pose:{x:2,y:0,z:0,headingY:0,speed:0,groundPitch:0,groundRoll:0},mode:kind==='vehicle'?'hover':'ride',vehicle:kind==='vehicle'?'corleo':'cadillac'};
 const online={self:'self',members:[{id:'self',name:'Self'},{id:'peer',name:'Peer'}],buffers:new Map([['peer',{sample:()=>sample}]])};
 return{riders,online,sample,roots,disposed,disposedTextures,errors,update:()=>riders.update(online,now,0,0),remote:()=>riders.riders.get('peer'),loaderCalls:()=>loaderCalls,setNow:(value:number)=>{now=value;},changeSelection:()=>{choice.livery='other';}};
}

for(const kind of ['vehicle','cadillac'] as const)test('actual main and '+kind+' loader reject a replaced context before polling, dispose and retry successfully',async()=>{
 const f=rendererFixture(),prepare=mainPreparation(f.renderer,f.camera,f.scene),r=onlineFixture(kind,prepare,f.scene);
 let interrupt=true;f.onCompile(()=>{if(interrupt){interrupt=false;queueMicrotask(()=>f.replaceContext());}});
 r.update();await until(()=>f.compileCalls.length===1);await tick();
 const timerErrors:unknown[]=[];
 for(const task of f.tasks){try{task.callback();}catch(error){timerErrors.push(error);}}
 await tick();
 assert.deepEqual(timerErrors,[],'No delayed Three callback may read the replacement material cache');
 assert.equal(f.tasks.length,0,'Native readiness must not use Three compileAsync timers');
 assert.equal(r.errors.length,1);assert(r.errors[0][1] instanceof StartupContextError);assert.equal(r.disposed.length,1);assert.equal(r.disposedTextures.length,1);
 assert.equal(r.remote().loading,false);assert.equal(r.remote().retryAt,11000);assert.equal(r.loaderCalls(),1);
 assert.equal(r.remote().model,undefined);assert.equal(r.remote().cadillac,undefined);assert.equal(r.roots[0].parent,null);
 assert.equal(f.polls.length,0);assert.equal(f.reflected.length,0);assert.equal(f.subscriptions(),0);
 r.setNow(10999);r.update();await tick();assert.equal(r.loaderCalls(),1);
 r.setNow(11000);r.update();await until(()=>r.loaderCalls()===2);assert.equal(r.roots[1].parent,null);
 await until(()=>!r.remote().loading);
 assert.equal(r.roots[1].parent,f.scene);assert.equal(r.disposed.length,1);assert.equal(r.disposedTextures.length,1);assert.equal(r.errors.length,1);assert.equal(f.subscriptions(),0);
 assert.equal(kind==='vehicle'?r.remote().model.root:r.remote().cadillac.ride.model,r.roots[1]);
});

for(const kind of ['vehicle','cadillac'] as const)test('actual '+kind+' loader publishes only after healthy current-generation preparation',async()=>{
 const f=rendererFixture(true);f.setComplete(false);const r=onlineFixture(kind,mainPreparation(f.renderer,f.camera,f.scene),f.scene);
 r.update();await until(()=>f.compileCalls.length===1);
 assert.equal(r.remote().loading,true);assert.equal(r.roots[0].parent,null);assert.equal(r.disposed.length,0);
 const children=f.scene.children.slice(),shadow=f.sun.castShadow;
 await tick();assert.deepEqual(f.scene.children,children);assert.equal(f.sun.castShadow,shadow);
 f.setComplete(true);await until(()=>!r.remote().loading);
 assert.equal(r.roots[0].parent,f.scene);assert.equal(r.loaderCalls(),1);assert.equal(r.errors.length,0);assert.equal(r.disposed.length,0);assert.equal(f.subscriptions(),0);
 r.update();assert.equal(r.loaderCalls(),1);
});

function variantModel(){
 const root=new T.Group(),material=new T.MeshStandardMaterial({transparent:true,side:T.DoubleSide});
 const geometry=new T.BoxGeometry();root.add(new T.Mesh(geometry,material),new T.InstancedMesh(geometry,material,2));return{root,material};
}
function sceneState(f:ReturnType<typeof rendererFixture>,root:T.Object3D){return{children:f.scene.children.slice(),camera:f.camera.toJSON(),visible:root.visible,parent:root.parent,sunVisible:f.sun.visible,sunShadow:f.sun.castShadow,shadowMap:{...f.renderer.shadowMap}};}

for(const parallel of [false,true])test('native '+(parallel?'KHR':'no-KHR')+' compilation verifies all returned-material variants and leaves shared scene policy unchanged',async()=>{
 const f=rendererFixture(parallel),{root,material}=variantModel();root.visible=false;const unrelated=f.addUnrelatedProgram(),before=sceneState(f,root);
 await f.prepare(root);
 const owned=[...f.owned(material).programs.values()];
 assert.equal(owned.length,4,'Actual Three prepares both sides for ordinary and instanced meshes');
 assert.equal(f.owned(material).currentProgram,owned.at(-1));
 assert.deepEqual(new Set(f.reflected),new Set(owned.map(entry=>entry.program.key)));assert.equal(f.reflected.length,4);
 assert(f.polls.every(poll=>poll.key!==unrelated.program.key));assert(f.programs.includes(unrelated));
 assert.deepEqual(sceneState(f,root),before);assert.equal(material.side,T.DoubleSide);assert.equal(f.tasks.length,0);assert.equal(f.subscriptions(),0);
});

test('a failed nonfinal DoubleSide program rejects even though currentProgram linked',async()=>{
 const f=rendererFixture(true),{root,material}=variantModel();
 f.onCompile(()=>{const owned=[...f.owned(material).programs.values()];f.failedKeys.add(owned[0].program.key);assert.notEqual(owned[0],f.owned(material).currentProgram);});
 await assert.rejects(f.prepare(root),/Remote model shader failed to link/);
 assert.equal(f.reflected.length,0);assert.equal(material.side,T.DoubleSide);assert.equal(root.parent,null);assert.equal(f.subscriptions(),0);
});

test('cancellation between link status and reflection preserves its reason and retires listeners',async()=>{
 const f=rendererFixture(true),{root}=variantModel(),cancel=new AbortController(),reason=new Error('Remote preparation cancelled');
 f.onPoll((_handle,kind)=>{if(kind===f.renderer.getContext().LINK_STATUS)cancel.abort(reason);});
 await assert.rejects(f.prepare(root,{signal:cancel.signal}),error=>error===reason);
 assert.equal(f.reflected.length,0);const count=f.polls.length;await tick();assert.equal(f.polls.length,count);
 assert.equal(getEventListeners(cancel.signal,'abort').length,0);assert.equal(f.subscriptions(),0);
});

test('context replacement between link status and reflection never reads an old native handle again',async()=>{
 const f=rendererFixture(true),{root}=variantModel();f.onPoll((_handle,kind)=>{if(kind===2)f.replaceContext();});
 await assert.rejects(f.prepare(root),StartupContextError);
 assert.equal(f.reflected.length,0);assert.equal(f.subscriptions(),0);assert.equal(f.tasks.length,0);
});

test('a pending remote compiler has a bounded deadline and the actual loader disposes and can retry',async()=>{
 const f=rendererFixture(true);f.setComplete(false);
 const r=onlineFixture('vehicle',root=>f.prepare(root,{timeoutMs:30}),f.scene);r.update();
 await until(()=>f.compileCalls.length===1);await new Promise(resolve=>setTimeout(resolve,40));
 assert.equal(r.errors.length,1);assert.match(String(r.errors[0][1]),/Remote model preparation exceeded its deadline/);
 assert.equal(r.remote().loading,false);assert.equal(r.disposed.length,1);assert.equal(r.disposedTextures.length,1);assert.equal(r.roots[0].parent,null);assert.equal(f.reflected.length,0);assert.equal(f.subscriptions(),0);
 f.setComplete(true);r.setNow(11000);r.update();await until(()=>r.loaderCalls()===2&&!r.remote().loading);
 assert.equal(r.roots[1].parent,f.scene);assert.equal(r.disposed.length,1);
});

test('a synchronous no-KHR link query cannot overrun the deadline and publish readiness',async t=>{
 let now=0;t.mock.method(performance,'now',()=>now);
 const f=rendererFixture(),{root}=variantModel();f.onPoll((_handle,kind)=>{if(kind===2)now=45001;});
 await assert.rejects(f.prepare(root),/Remote model preparation exceeded its deadline/);
 assert.equal(f.reflected.length,0);assert.equal(root.parent,null);assert.equal(f.subscriptions(),0);
});

test('texture-stage context replacement rejects before compilation and runs actual remote cleanup',async()=>{
 const f=rendererFixture(),r=onlineFixture('vehicle',mainPreparation(f.renderer,f.camera,f.scene),f.scene);
 f.onUpload(()=>f.replaceContext());r.update();await until(()=>r.errors.length===1);
 assert(r.errors[0][1] instanceof StartupContextError);assert.equal(f.compileCalls.length,0);assert.equal(r.disposed.length,1);assert.equal(r.disposedTextures.length,1);assert.equal(r.remote().loading,false);assert.equal(f.subscriptions(),0);
});

test('cancellation of a yielded texture batch cleans up the actual remote model without a later upload',async()=>{
 const f=rendererFixture(),r=onlineFixture('vehicle',mainPreparation(f.renderer,f.camera,f.scene),f.scene,3);
 f.onUpload(()=>{if(f.uploads.length===2)queueMicrotask(()=>f.replaceContext());});
 r.update();await until(()=>r.errors.length===1);
 assert(r.errors[0][1] instanceof StartupContextError);assert.equal(r.disposed.length,1);assert.equal(r.disposedTextures.length,3);
 await new Promise(resolve=>setTimeout(resolve,10));
 assert.equal(f.uploads.length,2);assert.equal(f.compileCalls.length,0);assert.equal(r.remote().loading,false);assert.equal(f.subscriptions(),0);
});

test('already-cancelled work never uploads or compiles and invalid deadlines have no preparation effects',async()=>{
 const f=rendererFixture(),{root}=variantModel(),cancel=new AbortController(),reason=new Error('Already cancelled');cancel.abort(reason);
 await assert.rejects(f.prepare(root,{signal:cancel.signal}),error=>error===reason);
 for(const timeoutMs of [0,-1,Infinity,120001])await assert.rejects(f.prepare(root,{timeoutMs}),/Invalid remote model preparation deadline/);
 assert.equal(f.compileCalls.length,0);assert.equal(f.uploads.length,0);assert.equal(f.polls.length,0);assert.equal(f.subscriptions(),0);assert.equal(getEventListeners(cancel.signal,'abort').length,0);
});

test('unchanged OnlineRiders member removal disposes a late successful prepared model instead of publishing it',async()=>{
 const f=rendererFixture(true);f.setComplete(false);const r=onlineFixture('vehicle',mainPreparation(f.renderer,f.camera,f.scene),f.scene);
 r.update();await until(()=>f.compileCalls.length===1);const remote=r.remote();r.online.members=r.online.members.filter(member=>member.id==='self');r.update();
 assert.equal(remote.closed,true);assert.equal(r.remote(),undefined);assert.equal(r.roots[0].parent,null);
 f.setComplete(true);await until(()=>r.disposed.length===1);assert.equal(r.roots[0].parent,null);assert.equal(r.disposedTextures.length,1);assert.equal(r.errors.length,0);assert.equal(f.subscriptions(),0);
});

test('unchanged selection ownership disposes an old prepared vehicle without clearing the new load',async()=>{
 const f=rendererFixture(true);f.setComplete(false);const r=onlineFixture('vehicle',mainPreparation(f.renderer,f.camera,f.scene),f.scene);
 r.update();await until(()=>f.compileCalls.length===1);const firstGeneration=r.remote().generation;
 r.changeSelection();r.update();await until(()=>f.compileCalls.length===2);
 assert(r.remote().generation>firstGeneration);assert.equal(r.remote().loading,true);assert.equal(r.roots[0].parent,null);assert.equal(r.roots[1].parent,null);
 f.setComplete(true);await until(()=>r.disposed.length===1&&!r.remote().loading);
 assert.equal(r.disposed[0],r.roots[0]);assert.equal(r.roots[0].parent,null);assert.equal(r.roots[1].parent,f.scene);assert.equal(r.remote().model.root,r.roots[1]);
 assert.equal(r.errors.length,0);assert.equal(r.disposedTextures.length,1);assert.equal(f.subscriptions(),0);
});
