import assert from 'node:assert/strict';
import {test} from 'node:test';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {installLandmarkComparisonObserver} from './landmark-comparison-observer.mjs';
import {assertObservedCamera,assertCapture,verifyCapturePng,views,sha256} from './staged-landmark-comparison-contract.mjs';

const identity=()=>[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];
function node(id,name,type='Group'){
 return{id,uuid:'node-'+id,name,type,visible:true,children:[],parent:null,position:{x:0,y:0,z:0},matrixWorld:{elements:identity()},layers:{mask:1}};
}
function attach(parent,child){parent.children.push(child);child.parent=parent;return child;}
function camera(id=30){return{...node(id,'Main camera','PerspectiveCamera'),isCamera:true,isPerspectiveCamera:true,
 matrixWorldInverse:{elements:identity()},projectionMatrix:{elements:identity()},projectionMatrixInverse:{elements:identity()},fov:60,aspect:1.6,near:.1,far:12000,zoom:1};}
class CustomEvent extends Event {constructor(type,{detail}){super(type);this.detail=detail;}}

function fixture(options={},behavior={}){
 let clock=0,target=null;const trace=[],directResults=[],canvas={id:'game',width:1280,height:800};
 if(behavior.loopFixture){const events=new EventTarget();canvas.addEventListener=events.addEventListener.bind(events);canvas.dispatchEvent=events.dispatchEvent.bind(events);}
 const scene={...node(1,'Original island','Scene'),isScene:true};
 const aquarium=attach(scene,{...node(2,'107227742_Aquarium illuminated habitat','Mesh'),isMesh:true,
  geometry:{id:50,index:{count:18}},material:{id:51}});
 const conservatory=attach(scene,node(3,'107310050_Conservatory concrete paving','Mesh'));conservatory.isMesh=true;
 const root=attach(scene,node(4,'Anna Scripps Whitcomb Conservatory (STAGED)'));
 const child=attach(root,node(5,'West_Vestibule_SideGlass','Mesh'));child.isMesh=true;
 const inputCamera=camera(),shadowCamera=camera(31),otherCamera=camera(32),shadowTarget={id:90},otherTarget={id:91};
 const renderer={domElement:canvas,xr:{isPresenting:!!behavior.xr},info:{autoReset:true,render:{frame:0,calls:0,triangles:0,lines:0,points:0}},getRenderTarget(){return target;}};
 const color={id:60,name:'Opaque original'},depth={id:61,isMeshDepthMaterial:true};
 const geometry={id:62,calls:3,triangles:18},group={start:0,count:54};
 function nativeDirect(...args){
  trace.push({kind:'direct',receiver:this,args});
  if(behavior.directError)throw behavior.directError;
  const g=args[2];renderer.info.render.calls+=g.calls??1;renderer.info.render.triangles+=g.triangles??6;
  return behavior.directReturn;
 }
 function nativeRender(...args){
  trace.push({kind:'render',receiver:this,args});
  if(behavior.renderError)throw behavior.renderError;
  const entryTarget=target;
  renderer.info.render.frame+=behavior.frameStep??1;Object.assign(renderer.info.render,{calls:0,triangles:0,lines:0,points:0});
  behavior.onRender?.(args);
  // Native Three updates the input camera inside render, after observer entry.
  const c=args[1];c.matrixWorld.elements[12]=behavior.x??10.123456789;c.matrixWorldInverse.elements[12]=-c.matrixWorld.elements[12];
  if(behavior.arrayCamera)c.isArrayCamera=true;
  if(behavior.shadow){target=shadowTarget;directResults.push(renderer.renderBufferDirect(shadowCamera,null,{id:64,calls:1,triangles:4},depth,aquarium,group));target=null;}
  if(!behavior.noColor){
   directResults.push(renderer.renderBufferDirect(c,args[0],geometry,color,aquarium,group));
   if(behavior.changeDuring)c.matrixWorldInverse.elements[12]+=.00001;
   if(behavior.extraTarget)target=otherTarget;
   const second=behavior.bypassSecond?nativeDirect:renderer.renderBufferDirect;
   directResults.push(second.call(renderer,behavior.extraCamera?otherCamera:c,args[0],{id:63,calls:2,triangles:10},color,conservatory,null));
   target=entryTarget;
  }
  if(behavior.changeAfter)c.matrixWorld.elements[12]+=.00001;
  if(behavior.leaveTarget)target=otherTarget;
  return behavior.renderReturn;
 }
 let callback=null;const registrations=[],registrationReturn={native:true};
 if(behavior.loopFixture){renderer.setAnimationLoop=function(fn,...rest){registrations.push({receiver:this,fn,rest});if(behavior.registrationError)throw behavior.registrationError;callback=fn;return registrationReturn;};renderer.getContext=()=>({isContextLost:()=>!!behavior.contextLost});}
 renderer.render=nativeRender;renderer.renderBufferDirect=nativeDirect;
 const context=vm.createContext({EventTarget,Event,CustomEvent,structuredClone,Float32Array,Uint32Array,
  performance:{now:()=>++clock},document:{getElementById:id=>id==='game'?canvas:null},
  ...(behavior.hook!==undefined?{__THREE_DEVTOOLS__:behavior.hook}:{})});
 vm.runInContext('('+installLandmarkComparisonObserver.toString()+')('+JSON.stringify(options)+')',context);
 context.__THREE_DEVTOOLS__?.dispatchEvent?.(new CustomEvent('observe',{detail:renderer}));
 return{context,renderer,scene,inputCamera,shadowCamera,otherCamera,canvas,trace,directResults,geometry,color,group,nativeRender,nativeDirect,aquarium,conservatory,child,
  api:context.__landmarkComparisonObserver,draw:()=>renderer.render(scene,inputCamera),target:value=>{target=value;},behavior,registrations,registrationReturn,tick:(...args)=>callback?.call(renderer,...args)};
}

test('serializable hook captures submitted matrices after native camera update and conserves multi-draw work',()=>{
 const result={original:'return'},f=fixture({}, {shadow:true,renderReturn:result,directReturn:'draw-result'});
 assert.equal(f.api.ready(),false);assert.equal(f.draw(),result);assert.equal(f.api.ready(),true);
 const receipt=f.api.snapshot(),row=receipt.latest;
 assert.equal(row.valid,true);assert.equal(row.colorDirectInvocations,2);assert.equal(row.shadowDirectInvocations,1);
 assert.deepEqual(row.counters,{calls:6,triangles:32,lines:0,points:0});
 assert.deepEqual(row.colorSubmitted,{calls:5,triangles:28,lines:0,points:0});
 assert.deepEqual(row.shadowSubmitted,{calls:1,triangles:4,lines:0,points:0});
 assert.deepEqual(row.nativeEndTotals,row.counters);assert.equal(row.camera.matrixWorld[12],10.123456789);
 assert.equal(row.camera.gpu.cameraPosition[0],Math.fround(10.123456789));
 const bits=new Uint32Array(new Float32Array([-10.123456789]).buffer)[0];assert.equal(row.camera.gpu.viewMatrixBits[12],bits);
 assert.deepEqual(row.camera,row.postCamera);
 assert.equal(f.trace.filter(row=>row.kind==='render').length,1);assert.equal(f.trace.filter(row=>row.kind==='direct').length,3);
 for(const call of f.trace)assert.equal(call.receiver,f.renderer);
 assert.equal(f.trace[0].args[0],f.scene);assert.equal(f.trace[0].args[1],f.inputCamera);
 assert.equal(f.trace[2].args[0],f.inputCamera);assert.equal(f.trace[2].args[4],f.aquarium);
 assert.equal(f.trace[2].args[2],f.geometry);assert.equal(f.trace[2].args[3],f.color);assert.equal(f.trace[2].args[5],f.group);
 assert.deepEqual(f.directResults,['draw-result','draw-result','draw-result']);
 assert.equal(receipt.inventory.nodes.find(node=>node.id===f.child.id).landmark,'conservatory');
 assert.deepEqual(Object.keys(f.api).sort(),['arm','canArm','frame','ready','snapshot']);
});

test('copied bounded history and scene inventory expose no mutable application objects',()=>{
 const f=fixture({historyLimit:2});for(let i=0;i<5;i++)f.draw();
 const a=f.api.snapshot();assert.deepEqual(a.history.map(row=>row.sequence),[4,5]);assert.equal(f.api.frame(),5);
 a.latest.camera.matrixWorld[12]=999;a.inventory.nodes[0].name='changed copy';a.coverage.direct=false;
 const b=f.api.snapshot();assert.equal(b.latest.camera.matrixWorld[12],10.123456789);assert.equal(b.inventory.nodes[0].name,f.aquarium.name);
 assert.equal(b.coverage.direct,true);assert.equal(f.inputCamera.matrixWorld.elements[12],10.123456789);
});

test('missing and partial native color coverage fail without skipping original rendering',()=>{
 const none=fixture({}, {noColor:true});none.draw();assert.equal(none.api.ready(),false);assert(none.api.snapshot().latest.issues.includes('missing-color-draw-coverage'));
 const partial=fixture({}, {bypassSecond:true});partial.draw();const row=partial.api.snapshot().latest;
 assert.equal(partial.trace.filter(row=>row.kind==='direct').length,2);assert.equal(partial.api.ready(),false);
 assert(row.issues.includes('partial-native-draw-coverage'));assert.equal(row.nativeEndTotals.calls,5);assert.equal(row.counters.calls,3);
});

test('a changed draw-time or post-return raw camera is invalid even for a stationary screenshot',()=>{
 for(const [option,expected] of [['changeDuring','changed-color-draw-camera'],['changeAfter','changed-post-render-camera']]){
  const f=fixture({}, {[option]:true});f.draw();assert.equal(f.api.ready(),false);assert(f.api.snapshot().latest.issues.includes(expected));
 }
});

test('additional cameras, targets, XR and ArrayCamera cannot produce an accepted island receipt',()=>{
 for(const option of ['extraCamera','extraTarget','leaveTarget','xr','arrayCamera']){
  const f=fixture({}, {[option]:true});f.draw();assert.equal(f.api.ready(),false,option);assert.equal(f.api.snapshot().latest.valid,false,option);
 }
});

test('native render and direct exceptions preserve their original identity and are never retried',()=>{
 for(const option of ['renderError','directError']){
  const originalError=Error(option),f=fixture({}, {[option]:originalError});
  assert.throws(()=>f.draw(),error=>error===originalError);assert.equal(f.api.ready(),false);
  assert.equal(f.trace.filter(row=>row.kind==='render').length,1);
  assert.equal(f.trace.filter(row=>row.kind==='direct').length,option==='directError'?1:0);
 }
});

test('held serialized render wrapper delegates once despite throwing public-hook metadata accessors',()=>{
 for(const method of ['render','renderBufferDirect'])for(const nativeThrows of [false,true]){
  const result={native:'unchanged result'},nativeError=Error('original renderer error'),metadataError=Error('observer hook metadata error');
  const f=fixture({}, {noColor:true,renderReturn:result,...(nativeThrows?{renderError:nativeError}:{})});
  const held=f.renderer.render,descriptor=Object.getOwnPropertyDescriptor(f.renderer,method);let metadataReads=0;
  Object.defineProperty(f.renderer,method,{configurable:true,get(){metadataReads++;throw metadataError;}});
  if(nativeThrows)assert.throws(()=>held.call(f.renderer,f.scene,f.inputCamera),error=>error===nativeError);
  else assert.equal(held.call(f.renderer,f.scene,f.inputCamera),result);
  Object.defineProperty(f.renderer,method,descriptor);
  assert.equal(metadataReads,1);assert.equal(f.trace.filter(row=>row.kind==='render').length,1);
  assert.equal(f.trace[0].receiver,f.renderer);assert.equal(f.trace[0].args[0],f.scene);assert.equal(f.trace[0].args[1],f.inputCamera);
  const receipt=f.api.snapshot();assert.equal(receipt.ready,false);
  assert(receipt.errors.some(row=>row.where==='begin render observation'&&row.message.includes(metadataError.message)));
  assert(receipt.firstNativeLedgerFailures[0].issues.includes('begin-observation-error'));
 }
});

test('missing landmark names, ambiguous island scenes, stale native frames and truncated inventories fail closed',()=>{
 const missing=fixture();missing.conservatory.name='Different building';missing.draw();assert.equal(missing.api.ready(),false);assert.equal(missing.api.frame(),0);
 const truncated=fixture({maxInventoryNodes:3});truncated.draw();assert.equal(truncated.api.ready(),false);assert(truncated.api.snapshot().errors.length>0);
 const rows=fixture({maxLandmarkNodes:2});rows.draw();assert.equal(rows.api.ready(),false);
 const stale=fixture();stale.draw();assert.equal(stale.api.ready(),true);stale.nativeRender.call(stale.renderer,stale.scene,stale.inputCamera);assert.equal(stale.api.ready(),false);assert.equal(stale.api.snapshot().fresh,false);
 const ambiguous=fixture();ambiguous.draw();const other={...node(80,'Another island','Scene'),isScene:true};
 attach(other,node(81,'107227742_Aquarium illuminated habitat'));attach(other,node(82,'107310050_Conservatory concrete paving'));
 ambiguous.renderer.render(other,ambiguous.inputCamera);assert.equal(ambiguous.api.ready(),false);assert(ambiguous.api.snapshot().errors.some(error=>error.where==='scene selection'));
});

test('Float32 equality is exact while distinct original doubles remain available',()=>{
 const f=fixture({}, {x:1.00000001});f.draw();const first=f.api.snapshot().latest.camera;
 f.behavior.x=1.00000002;f.draw();const second=f.api.snapshot().latest.camera;
 assert.notEqual(first.position[0],second.position[0]);assert.deepEqual(first.gpu.cameraPositionBits,second.gpu.cameraPositionBits);
 assert.equal(f.api.ready(),true);
 f.behavior.x=-0;f.draw();const zero=f.api.snapshot().latest.camera;
 assert(Object.is(zero.position[0],-0));assert.equal(zero.gpu.cameraPositionBits[0],0x80000000);
});

test('existing devtools event ownership is retained and incompatible hooks are not replaced',()=>{
 const hook=new EventTarget(),f=fixture({}, {hook});f.draw();assert.equal(f.context.__THREE_DEVTOOLS__,hook);assert.equal(f.api.ready(),true);
 const incompatible={existing:true},g=fixture({}, {hook:incompatible});assert.equal(g.context.__THREE_DEVTOOLS__,incompatible);assert.equal(g.api.ready(),false);assert(g.api.snapshot().errors.length>0);
});

test('ordinary auxiliary preparation renders cannot be mistaken for fresh island evidence',()=>{
 const f=fixture();f.draw();assert.equal(f.api.ready(),true);
 const auxiliary={...node(100,'Invisible geometry registration','Scene'),isScene:true};
 f.renderer.render(auxiliary,f.otherCamera);assert.equal(f.api.ready(),false);assert.equal(f.api.snapshot().fresh,false);
 assert.equal(f.api.frame(),1);f.draw();assert.equal(f.api.ready(),true);assert.equal(f.api.frame(),2);
 assert.equal(f.api.snapshot().ignoredOtherSceneRenders,1);
});

test('later forwarding renderer wrappers preserve observed coverage without assuming wrapper identity',()=>{
 const f=fixture({}, {shadow:true}),beforeRender=f.renderer.render,beforeDirect=f.renderer.renderBufferDirect;
 let renders=0,directs=0;
 f.renderer.render=function(...args){renders++;return Reflect.apply(beforeRender,this,args);};
 f.renderer.renderBufferDirect=function(...args){directs++;return Reflect.apply(beforeDirect,this,args);};
 f.draw();assert.equal(renders,1);assert.equal(directs,3);assert.equal(f.api.ready(),true);
 assert.deepEqual(f.api.snapshot().latest.counters,f.api.snapshot().latest.nativeEndTotals);
});

test('serialized observer validates interleaved offscreen completions at the boundary and every island history row',()=>{
 const result={native:'return'},f=fixture({}, {renderReturn:result}),target={id:400};
 f.draw();f.target(target);assert.equal(f.draw(),result);f.target(null);f.draw();
 const boundary=f.api.arm();assert.equal(boundary.nativeLedger.completedOffscreenPasses,1);
 for(let i=0;i<6;i++){
  f.target(target);assert.equal(f.draw(),result);if(i%2)assert.equal(f.draw(),result);
  f.target(null);assert.equal(f.draw(),result);
 }
 const receipt=f.api.snapshot();assert.equal(receipt.ready,true);assert.doesNotThrow(()=>assertObservedCamera(receipt));
 assert.equal(receipt.nativeLedger.offscreenAttempts,10);assert.equal(receipt.nativeLedger.completedOffscreenPasses,10);
 assert.equal(receipt.nativeLedger.invalidOffscreenPasses,0);assert.equal(receipt.nativeLedger.invalidNativePasses,0);
 assert.equal(f.trace.filter(row=>row.kind==='render').length,18);assert.equal(f.renderer.info.render.frame,18);
 for(const row of receipt.history.slice(-6)){
  assert.equal(row.rendererFrameAfter-row.rendererFrameBefore,1);
  assert.equal(row.rendererFrameAfter-boundary.afterRendererFrame,row.sequence-boundary.afterSequence+
   row.nativeLedger.completedOffscreenPasses-boundary.nativeLedger.completedOffscreenPasses);
 }
 boundary.nativeLedger.completedOffscreenPasses=999;receipt.latest.nativeLedger.completedOffscreenPasses=999;
 assert.equal(f.api.snapshot().captureWindow.nativeLedger.completedOffscreenPasses,1);
 assert.equal(f.api.snapshot().latest.nativeLedger.completedOffscreenPasses,10);
});

test('offscreen entry counts cannot validate skipped, extra, reset, failed or changed native passes',()=>{
 const cases=[
  ['missing frame',f=>{f.behavior.frameStep=0;}],
  ['extra frame',f=>{f.behavior.frameStep=2;}],
  ['reset frame',f=>{f.behavior.frameStep=-1;}],
  ['original exception',f=>{f.behavior.renderError=Error('native offscreen failure');}],
  ['changed target',f=>{f.behavior.leaveTarget=true;}],
  ['disabled counters',f=>{f.renderer.info.autoReset=false;}],
  ['changed hook',f=>{f.behavior.onRender=()=>{f.renderer.renderBufferDirect=f.nativeDirect;};}],
  ['wrong receiver',()=>{}],
 ];
 for(const [name,change] of cases){
  const f=fixture(),target={id:401};f.draw();f.api.arm();const direct=f.renderer.renderBufferDirect;
  f.target(target);change(f);const nativeError=f.behavior.renderError;
  const invoke=()=>name==='wrong receiver'?f.renderer.render.call({},f.scene,f.inputCamera):f.draw();
  if(nativeError)assert.throws(invoke,error=>error===nativeError);else invoke();
  Object.assign(f.behavior,{frameStep:1,renderError:null,leaveTarget:false,onRender:null});
  f.renderer.info.autoReset=true;f.renderer.renderBufferDirect=direct;f.target(null);
  for(let i=0;i<10;i++)f.draw();
  const receipt=f.api.snapshot();assert.equal(receipt.ready,false,name);
  assert.equal(receipt.nativeLedger.offscreenAttempts,1,name);assert.equal(receipt.nativeLedger.completedOffscreenPasses,0,name);
  assert.equal(receipt.nativeLedger.invalidOffscreenPasses,1,name);assert.equal(receipt.captureNativeLedgerFailures,1,name);
  assert.equal(receipt.firstCaptureNativeLedgerFailures.length,1,name);
  assert(receipt.firstCaptureNativeLedgerFailures[0].issues.length>0,name);
  assert.equal(receipt.latest.valid,true,'Later valid islands cannot erase '+name);
  assert.throws(()=>assertObservedCamera(receipt),/not ready/,name);
 }
});

test('extra and skipped offscreen calls cannot cancel into a valid aggregate frame count',()=>{
 const f=fixture(),target={id:402};f.draw();const boundary=f.api.arm();
 f.target(target);f.behavior.frameStep=2;f.draw();f.behavior.frameStep=0;f.draw();
 f.behavior.frameStep=1;f.target(null);f.draw();const receipt=f.api.snapshot();
 assert.equal(receipt.latest.rendererFrameAfter-boundary.afterRendererFrame,
  receipt.latest.sequence-boundary.afterSequence+receipt.ignoredOffscreenRenders);
 assert.equal(receipt.nativeLedger.completedOffscreenPasses,0);assert.equal(receipt.nativeLedger.invalidOffscreenPasses,2);
 assert.equal(receipt.captureNativeLedgerFailures,2);assert.equal(receipt.ready,false);
});

test('unobserved calls and counter resets between wrapped renders permanently invalidate the capture ledger',()=>{
 for(const bypass of [f=>f.nativeRender.call(f.renderer,f.scene,f.inputCamera),f=>{f.renderer.info.render.frame++;},f=>{f.renderer.info.render.frame=0;}]){
  const f=fixture();f.draw();f.api.arm();bypass(f);f.draw();
  assert(f.api.snapshot().firstCaptureNativeLedgerFailures[0].issues.includes('unaccounted-native-frame-progression'));
  for(let i=0;i<10;i++)f.draw();const receipt=f.api.snapshot();
  assert.equal(receipt.latest.valid,true);assert.equal(receipt.ready,false);assert.equal(receipt.captureNativeLedgerFailures,1);
 }
});

test('nested offscreen and island renders cannot be credited as independent completed offscreen passes',()=>{
 for(const nestedIsland of [false,true]){
  const f=fixture(),target={id:403};f.draw();f.api.arm();f.target(target);
  f.behavior.onRender=()=>{f.behavior.onRender=null;if(nestedIsland)f.target(null);f.draw();f.target(target);};
  f.draw();f.target(null);f.draw();const receipt=f.api.snapshot();
  assert.equal(f.trace.filter(row=>row.kind==='render').length,4,'Original invocations are forwarded once');
  assert.equal(receipt.nativeLedger.completedOffscreenPasses,0);assert.equal(receipt.captureNativeLedgerFailures,2);
  assert(receipt.firstCaptureNativeLedgerFailures.every(row=>row.issues.includes('nested-render')));
  assert.equal(receipt.ready,false);
 }
});

test('other-scene renders after arming remain forbidden even when native progress is complete',()=>{
 const f=fixture();f.draw();f.api.arm();
 f.renderer.render({...node(404,'Auxiliary scene','Scene'),isScene:true},f.otherCamera);
 for(let i=0;i<6;i++)f.draw();const receipt=f.api.snapshot();
 assert.equal(receipt.nativeLedger.otherScenePasses,1);assert.equal(receipt.nativeLedger.invalidNativePasses,0);
 assert.equal(receipt.latest.valid,true);assert.equal(receipt.ready,false);
});

test('preparation ledger failures stay recorded without being miscredited after the one-shot boundary',()=>{
 const f=fixture(),target={id:405};f.target(target);f.behavior.frameStep=0;f.draw();
 f.behavior.frameStep=1;f.target(null);f.draw();assert.equal(f.api.ready(),false);assert.equal(f.api.canArm(),true);
 const boundary=f.api.arm();assert.equal(boundary.nativeLedger.invalidNativePasses,1);
 for(let i=0;i<6;i++)f.draw();const receipt=f.api.snapshot();
 assert.equal(receipt.ready,true);assert.equal(receipt.captureNativeLedgerFailures,0);
 assert.equal(receipt.firstNativeLedgerFailures.length,1);assert.equal(receipt.firstNativeLedgerFailures[0].observationPhase,'preparation');
 assert.deepEqual(receipt.firstCaptureNativeLedgerFailures,[]);assert.doesNotThrow(()=>assertObservedCamera(receipt));
 receipt.firstNativeLedgerFailures[0].issues.length=0;
 assert(f.api.snapshot().firstNativeLedgerFailures[0].issues.length>0);
});

test('the actual GLTFLoader underscore names select the same retained island without rewriting inventory',()=>{
 const f=fixture();f.aquarium.name=f.aquarium.name.replaceAll(' ','_');f.conservatory.name=f.conservatory.name.replaceAll(' ','_');
 attach(f.scene,node(88,'107310050_Timber','Mesh'));
 f.draw();assert.equal(f.api.ready(),true);const inventory=f.api.snapshot().inventory;
 assert.deepEqual(inventory.requiredNames,['107227742_Aquarium illuminated habitat','107310050_Conservatory concrete paving']);
 assert.equal(inventory.nodes[0].name,'107227742_Aquarium_illuminated_habitat');
 assert.equal(inventory.actualRequiredNames[0].actual,inventory.nodes[0].name);
 assert.equal(inventory.nodes.find(node=>node.id===88).landmark,'conservatory');
 const wrongId=fixture();wrongId.aquarium.name='x107227742_Aquarium_illuminated_habitat';wrongId.draw();assert.equal(wrongId.api.ready(),false);
});

test('replacing either previously attested public renderer method immediately fails coverage',()=>{
 for(const method of ['render','renderBufferDirect']){
  const f=fixture();f.draw();assert.equal(f.api.ready(),true);
  f.renderer[method]=()=>undefined;assert.equal(f.api.ready(),false);
  const field=method==='render'?'currentRenderHook':'currentDirectHook';assert.equal(f.api.snapshot().coverage[field],false);
 }
});

test('one-shot capture boundary retains preparation failures and requires a new complete pass',()=>{
 const f=fixture({}, {noColor:true});
 assert.throws(()=>f.api.arm(),/current complete/);f.draw();assert.equal(f.api.canArm(),false);
 f.behavior.noColor=false;f.draw();assert.equal(f.api.ready(),false,'Lifetime failure remains visible before the capture boundary');
 assert.equal(f.api.canArm(),true);const renders=f.trace.length,before=structuredClone(f.inputCamera),arm=f.api.arm();
 assert.equal(f.trace.length,renders);assert.deepEqual(f.inputCamera,before);assert.equal(arm.afterSequence,2);assert.equal(arm.preparationInvalidPasses,1);
 assert.equal(f.api.ready(),false,'The pre-boundary valid pass cannot count as capture evidence');
 arm.afterSequence=-1;assert.equal(f.api.snapshot().captureWindow.afterSequence,2);
 for(let i=0;i<12;i++)f.draw();const result=f.api.snapshot();
 assert.equal(result.ready,true);assert.equal(result.invalidPasses,1);assert.equal(result.captureInvalidPasses,0);
 assert.equal(result.firstInvalidPasses[0].sequence,1);assert.equal(result.firstInvalidPasses[0].observationPhase,'preparation');
 assert.equal(result.history.some(row=>!row.valid),false);assert.equal(result.firstCaptureInvalidPasses.length,0);
 assert.throws(()=>f.api.arm(),/one-shot/);assert.equal(f.api.snapshot().captureWindow.afterSequence,2);
});

test('any invalid capture-window pass stays fatal after later valid passes and cannot be reset',()=>{
 const f=fixture();f.draw();f.api.arm();f.draw();assert.equal(f.api.ready(),true);
 f.behavior.bypassSecond=true;f.draw();f.behavior.bypassSecond=false;for(let i=0;i<12;i++)f.draw();
 const result=f.api.snapshot();assert.equal(result.latest.valid,true);assert.equal(result.ready,false);
 assert.equal(result.captureInvalidPasses,1);assert.equal(result.invalidPasses,1);
 assert.equal(result.firstCaptureInvalidPasses[0].observationPhase,'capture');
 assert(result.firstCaptureInvalidPasses[0].issues.includes('partial-native-draw-coverage'));
 assert.throws(()=>f.api.arm(),/one-shot/);assert.equal(f.api.snapshot().captureInvalidPasses,1);
});

test('arming requires fresh attested hooks and never clears setup errors or bounded first failures',()=>{
 for(const key of ['render','renderBufferDirect']){
  const f=fixture();f.draw();f.renderer[key]=()=>{};assert.equal(f.api.canArm(),false);assert.throws(()=>f.api.arm(),/current complete/);
 }
 const stale=fixture();stale.draw();stale.nativeRender.call(stale.renderer,stale.scene,stale.inputCamera);
 assert.equal(stale.api.canArm(),false);assert.throws(()=>stale.api.arm(),/current complete/);
 const bounded=fixture({}, {noColor:true});for(let i=0;i<12;i++)bounded.draw();bounded.behavior.noColor=false;bounded.draw();bounded.api.arm();
 bounded.behavior.noColor=true;bounded.draw();const result=bounded.api.snapshot();
 assert.equal(result.invalidPasses,13);assert.equal(result.firstInvalidPasses.length,8);
 assert.deepEqual(result.firstInvalidPasses.map(row=>row.sequence),[1,2,3,4,5,6,7,8]);
 assert.equal(result.firstCaptureInvalidPasses.length,1);assert.equal(result.firstCaptureInvalidPasses[0].sequence,14);
 const missing=fixture({maxInventoryNodes:3});missing.draw();const errors=missing.api.snapshot().errors;
 assert.throws(()=>missing.api.arm(),/current complete/);assert.deepEqual(missing.api.snapshot().errors,errors);
});

test('diagnostic watchdog preserves actual callback arguments, receiver, return, exception and stop',()=>{
 const f=fixture({diagnosticWatchdog:true},{loopFixture:true}),token={},failure=new Error('native failure'),calls=[];
 assert.equal(f.renderer.setAnimationLoop(function(...args){calls.push({receiver:this,args});return token;},'extra'),f.registrationReturn);
 assert.equal(f.tick(123,token),token);assert.equal(calls[0].receiver,f.renderer);assert.deepEqual(calls[0].args,[123,token]);
 assert.equal(f.registrations[0].receiver,f.renderer);assert.deepEqual(f.registrations[0].rest,['extra']);
 f.renderer.setAnimationLoop(()=>{throw failure;});assert.throws(()=>f.tick(124),error=>error===failure);
 f.renderer.setAnimationLoop(null);assert.equal(f.registrations.at(-1).fn,null);assert.equal(f.tick(125),undefined);
 const r=f.api.watchdogSnapshot();assert.equal(r.diagnosticOnly,true);assert.equal(r.releaseAcceptance,false);
 assert.equal(r.loop.starts,2);assert.equal(r.loop.completions,2);assert.equal(r.loop.throws,1);assert.equal(r.loop.active,false);
 assert.equal(r.loop.registrations,3);assert.equal(f.trace.length,0);
});
test('watchdog retains no-draw callbacks, real native advancement, hook replacement and context loss separately',()=>{
 const f=fixture({diagnosticWatchdog:true},{loopFixture:true});f.draw();f.api.arm();
 let draw=false;f.renderer.setAnimationLoop(()=>{if(draw)f.draw();});f.tick(1);f.api.watchdogMark();draw=true;f.tick(2);f.api.watchdogMark();
 f.behavior.contextLost=true;f.canvas.dispatchEvent(new Event('webglcontextlost'));f.api.watchdogMark();
 f.renderer.setAnimationLoop=()=>{};const r=f.api.watchdogSnapshot();
 assert.equal(r.loop.starts,2);assert.equal(r.loop.nativeAdvances,1);assert.equal(r.loop.islandAdvances,1);
 assert.equal(r.contextEvents[0].type,'webglcontextlost');assert.equal(r.samples.at(-1).contextLost,true);assert.equal(r.samples.at(-1).registrationHookCurrent,false);
 assert.equal(f.api.snapshot().captureInvalidPasses,0);r.loop.starts=99;assert.equal(f.api.watchdogSnapshot().loop.starts,2);
});
test('watchdog caps diagnostic records without resetting capture readiness or inventing passes',()=>{
 const f=fixture({diagnosticWatchdog:true},{loopFixture:true});f.draw();f.api.arm();
 for(let i=0;i<2050;i++)f.api.watchdogMark();
 const r=f.api.watchdogSnapshot();assert.equal(r.samples.length,2048);assert.equal(r.sampleOverflow,true);
 assert.equal(f.api.ready(),false);assert.equal(f.api.frame(),1);assert.equal(r.loop.starts,0);
 f.draw();assert.equal(f.api.ready(),true);assert.equal(f.api.snapshot().captureInvalidPasses,0);
});
test('failed loop registration propagates the original error and cannot claim activation',()=>{
 const failure=new Error('registration failed'),f=fixture({diagnosticWatchdog:true},{loopFixture:true,registrationError:failure});
 assert.throws(()=>f.renderer.setAnimationLoop(()=>{}),e=>e===failure);
 const r=f.api.watchdogSnapshot();assert.equal(r.loop.registrations,1);assert.equal(r.loop.registrationFailures,1);
 assert.equal(r.loop.active,null);assert.equal(r.loop.generation,0);assert.equal(r.loop.starts,0);
});

// Execute the actual nested driver functions, including the native V route and
// waiter predicate. Only browser transport and GPU/PNG boundaries are controlled;
// every camera/history/ledger receipt comes from the original observer above.
const comparisonSource=await readFile(process.env.BELLE_COMPARISON_DRIVER_SOURCE||new URL('./staged-landmark-native-comparison.mjs',import.meta.url),'utf8');
function comparisonDefinition(begin,end){
 const start=comparisonSource.indexOf(begin),finish=comparisonSource.indexOf(end,start);
 assert(start>=0&&finish>start&&comparisonSource.indexOf(begin,start+begin.length)<0,'The actual comparison driver definition must be unique');
 return comparisonSource.slice(start,finish);
}
const waiterDefinitions=comparisonDefinition(' const snapshot=async()=>',' async function guide(');
const captureDefinition=comparisonDefinition(' async function capture(id){',' async function exercise(){');
const flushDriver=()=>new Promise(yes=>setImmediate(yes));

function comparisonDriver(onPaint=()=>{}){
 const f=fixture({historyLimit:8}),waits=new Set(),pngStarted=new Error('Native PNG boundary reached'),cancelled=new Error('Driver fixture cancelled');
 const state={firstPerson:true,focused:false,keys:[],polls:[],painted:0,pngCalls:0,lastSnapshot:null,phase:null};
 let stopped=false;
 f.draw();const boundary=f.api.arm();for(let i=0;i<6;i++)f.draw();
 f.context.window=f.context;
 const evaluate=(fn,arg)=>{
  f.context.comparisonArgument=arg;
  return vm.runInContext('('+fn.toString()+')(comparisonArgument)',f.context);
 };
 function poll(){
  for(const wait of [...waits])try{if(evaluate(wait.fn,wait.arg)){waits.delete(wait);wait.yes();}}
  catch(error){waits.delete(wait);wait.no(error);}
 }
 const page={
  evaluate:async(fn,arg)=>{const result=evaluate(fn,arg);if(result?.latest)state.lastSnapshot=result;return result;},
  waitForFunction:(fn,arg,options)=>{
   state.polls.push({arg,...options});
   return new Promise((yes,no)=>{waits.add({fn,arg,yes,no});poll();});
  },
  bringToFront:async()=>{},
  keyboard:{
   down:async key=>{assert.equal(key,'v');state.keys.push({type:'keydown',key});state.firstPerson=!state.firstPerson;},
   up:async key=>{state.keys.push({type:'keyup',key});},
  },
  locator:selector=>({
   selector,getAttribute:async name=>{assert.equal(selector,'#view');assert.equal(name,'aria-pressed');return String(state.firstPerson);},
   click:async()=>{assert.equal(selector,'#game');state.focused=true;},
  }),
 };
 const viewport={width:1280,height:800},report={captures:[]},ownedKeys=new Set();
 const context={page,ownedKeys,viewport,assert,assertObservedCamera,assertCapture,verifyCapturePng,views,sha256,resolve,
  check:()=>{if(stopped)throw cancelled;},
  expect:locator=>({
   toHaveAttribute:async(name,value)=>assert.equal(await locator.getAttribute(name),value),
   toBeFocused:async()=>assert.equal(state.focused,true),
  }),
  phase:async value=>{state.phase=value;},
  painted:async()=>{state.painted++;onPaint(f);return{gpuFence:true,paintOpportunities:2,renderer:'Metal fixture',...viewport};},
  settings:async()=>({fixture:true}),
  captureCadillacViewportPng:()=>{state.pngCalls++;throw pngStarted;},
  bounded:value=>value,client:{},out:'unused-native-png-boundary',report,mode:'default',layout:'desktop',
 };
 const driver=vm.runInNewContext(waiterDefinitions+captureDefinition+'\n({settle,view,capture})',context);
 return{...f,state,boundary,ownedKeys,pngStarted,
  start(method,...args){
   const run={settled:false,value:undefined,error:undefined};
   run.promise=driver[method](...args).then(value=>{run.settled=true;run.value=value;return value;},error=>{run.settled=true;run.error=error;throw error;});
   run.promise.catch(()=>{});return run;
  },
  async advance(count=1){for(let i=0;i<count;i++){f.draw();poll();await flushDriver();}},
  close(){stopped=true;for(const wait of waits)wait.no(cancelled);waits.clear();},
 };
}

test('actual comparison native V waiter rejects six old passes and requires six new complete passes',async t=>{
 const h=comparisonDriver();t.after(()=>h.close());const floor=h.api.frame(),run=h.start('view',false);
 await flushDriver();
 assert.deepEqual(h.state.keys,[{type:'keydown',key:'v'},{type:'keyup',key:'v'}]);assert.equal(h.ownedKeys.size,0);
 assert.equal(h.state.firstPerson,false);assert.equal(h.api.frame(),floor);
 assert.equal(run.settled,false,'The pending native V action must not settle on six pre-input passes');
 h.behavior.x=42;await h.advance(5);
 assert.equal(run.settled,false,'Five post-input complete passes are insufficient');
 assert.throws(()=>assertObservedCamera(h.api.snapshot()),/six complete passes/);
 await h.advance();await run.promise;
 const receipt=h.state.lastSnapshot;
 assert.equal(receipt.latest.sequence,floor+6);assert.equal(receipt.history.slice(-6)[0].sequence,floor+1);
 assert.doesNotThrow(()=>assertObservedCamera(receipt));assert.deepEqual(receipt.captureWindow,h.boundary);
 assert(h.state.polls.every(p=>p.polling===100&&p.timeout===90_000),'Native observation cadence and timeout must remain unchanged');
});

test('actual comparison capture rejects a camera transition during painted before starting PNG',async t=>{
 const h=comparisonDriver(f=>{f.behavior.x=42;for(let i=0;i<5;i++)f.draw();});t.after(()=>h.close());
 const run=h.start('capture','conservatory-exterior');await flushDriver();await h.advance(6);
 await assert.rejects(run.promise,/six complete passes/);
 assert.equal(h.state.painted,1);assert.equal(h.state.pngCalls,0,'An unchecked replacement receipt must never start native PNG capture');
 assert.equal(h.state.lastSnapshot.history.slice(-6)[0].camera.position[0],10.123456789);
 assert.equal(h.state.lastSnapshot.latest.camera.position[0],42);
});

test('actual comparison capture retains fatal island and native-ledger failures before PNG',async t=>{
 for(const kind of ['island','offscreen']){
  const h=comparisonDriver(f=>{
   if(kind==='island'){f.behavior.noColor=true;f.draw();f.behavior.noColor=false;}
   else{f.target({id:99});f.behavior.frameStep=2;f.draw();f.behavior.frameStep=1;f.target(null);}
   for(let i=0;i<12;i++)f.draw();
  });t.after(()=>h.close());
  const run=h.start('capture','conservatory-exterior');await flushDriver();await h.advance(6);
  await assert.rejects(run.promise,/not ready/);assert.equal(h.state.pngCalls,0,kind);
  const receipt=h.state.lastSnapshot;
  assert(receipt.history.slice(-6).every(row=>row.valid),'Later valid passes cannot erase the fatal failure');
  if(kind==='island')assert.equal(receipt.captureInvalidPasses,1);
  else assert.equal(receipt.captureNativeLedgerFailures,1);
  assert.deepEqual(receipt.captureWindow,h.boundary);
 }
});

test('actual comparison capture reaches PNG only with a checked post-painted receipt',async t=>{
 const h=comparisonDriver(f=>{for(let i=0;i<3;i++)f.draw();});t.after(()=>h.close());
 const run=h.start('capture','conservatory-exterior');await flushDriver();await h.advance(6);
 await assert.rejects(run.promise,error=>error===h.pngStarted);
 assert.equal(h.state.painted,1);assert.equal(h.state.pngCalls,1);
 assert.equal(h.state.lastSnapshot.latest.sequence,16);assert.doesNotThrow(()=>assertObservedCamera(h.state.lastSnapshot));
 assert.deepEqual(h.state.lastSnapshot.captureWindow,h.boundary);
});
