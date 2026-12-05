import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {BoxGeometry,BufferAttribute,Mesh,MeshStandardMaterial,PerspectiveCamera,Scene} from 'three';
import {installRenderSubmissionProbe} from '../src/belle/renderSubmissionDiagnostics.ts';
import {installOffscreenPassObserver} from './offscreen-pass-observer.mjs';
import {validateOffscreenPassEvidence} from './offscreen-trace-contract.mjs';

// Real Three scene/geometry/materials and the actual existing submission probe.
// Native operation functions and trusted events are controlled structural fixtures,
// not evidence of a browser GPU or genuine user input.
class Events {
 listeners=new Map();
 addEventListener(type,listener){const list=this.listeners.get(type)??[];list.push(listener);this.listeners.set(type,list);}
 dispatch(type,event={}){for(const listener of this.listeners.get(type)??[])listener({...event,type});}
}
function fixture(options={},mutateRenderer=()=>{}){
 let clock=0,target=null,registered,drawWork,renderWork;
 let cacheReads=0,contextReads=0,renderCalls=0,directCalls=0;
 const operations=[],marks=[],nativeCounts=new Map(),programCache=new WeakMap();
 const glMethods=new Map();
 const gl=new Proxy({},{
  get(object,name){
   if(Reflect.has(object,name))return Reflect.get(object,name);
   if(!glMethods.has(name))glMethods.set(name,function(...args){
    assert.equal(this,gl);nativeCounts.set(name,(nativeCounts.get(name)??0)+1);operations.push([name,args]);clock+=1;
    return name==='getProgramParameter'?true:undefined;
   });
   return glMethods.get(name);
  },
  getOwnPropertyDescriptor(object,name){
   return Reflect.getOwnPropertyDescriptor(object,name)??{configurable:true,enumerable:false,writable:true,value:this.get(object,name)};
  },
 });
 const world=new Scene();world.name='Actual world';
 const camera=new PerspectiveCamera();camera.position.set(390,9,712);
 const geometry=new BoxGeometry(),material=new MeshStandardMaterial();material.name='Authored shared surface';
 const mesh=new Mesh(geometry,material);mesh.name='Main bridge mesh';world.add(mesh);
 const wave=new Mesh(new BoxGeometry(),new MeshStandardMaterial());wave.name='River displacement pass';
 const mirror=new Scene();mirror.name='Reflection scene';const mirrorMesh=new Mesh(new BoxGeometry(),new MeshStandardMaterial());mirrorMesh.name='MacArthur arch';mirror.add(mirrorMesh);
 const waveTexture={id:901},mirrorTexture={id:902};
 const waveTarget={width:129,height:129,textures:[waveTexture]},mirrorTarget={width:768,height:384,textures:[mirrorTexture]};
 world.userData.bridgeReflection={biMirror:{value:mirrorTexture}};
 const canvas=new Events();canvas.id='game';
 const renderResult={rendered:true},directResult={drawn:true},loopResult={registered:true};
 const renderer={domElement:canvas,properties:{
  has(value){cacheReads++;return programCache.has(value);},get(value){cacheReads++;return programCache.get(value);}},
  shadowMap:{enabled:true,type:2},toneMapping:4,_outputColorSpace:'srgb',
  getContext(){contextReads++;return gl;},getRenderTarget(){return target;},
  render(root,view){
   assert.equal(this,renderer);renderCalls++;clock+=.25;
   if(renderWork)return renderWork(root,view);
   if(root===world)root.updateMatrixWorld();
   const objects=root===world?[mesh]:root===mirror?[mirrorMesh]:root.isMesh?[root]:root.children??[];
   for(const object of objects)renderer.renderBufferDirect(view,root,object.geometry,object.material,object,null);
   clock+=.25;return renderResult;
  },
  renderBufferDirect(view,root,geo,mat,object,group){
   assert.equal(this,renderer);directCalls++;
   if(drawWork)return drawWork(view,root,geo,mat,object,group);
   gl.useProgram(programCache.get(mat)?.currentProgram);
   gl.drawElements(4,3,5123,0);return directResult;
  },
  setAnimationLoop(callback){assert.equal(this,renderer);registered=callback;return loopResult;},
 };
 const bind=(mat,id,key)=>programCache.set(mat,{currentProgram:{id,cacheKey:key},__version:mat.version,uniforms:{}});
 bind(material,101,'main-cache-key');bind(wave.material,102,'reused-height-key');bind(mirrorMesh.material,103,'mirror-cache-key');
 mutateRenderer(renderer);
 const window=new Events(),document=new Events();
 const context=vm.createContext({window,document,performance:{
  now:()=>clock,timeOrigin:100000,
  mark(name,settings){marks.push({name,startTime:settings.startTime});return {name,startTime:settings.startTime};}
 },location:{href:'http://127.0.0.1:8388/?profile=1&locationPerf=1&renderTrace=1&water-check=1'},
 innerWidth:1440,innerHeight:900,devicePixelRatio:1});
 context.options=options;
 const rawApi=vm.runInContext('('+installOffscreenPassObserver.toString()+')(options)',context);
 // Playwright crosses this same JSON boundary when page.evaluate returns evidence.
 // Re-home snapshots so Node's strict comparisons do not compare VM prototypes.
 const api={snapshot:()=>plain(rawApi.snapshot()),stop:rawApi.stop};
 const handoff=()=>window.dispatch('belle-water-check',{detail:{scene:world,renderer,water:{},T:{},data:{},terrain:{}}});
 const click=(trusted=true)=>document.dispatch('click',{isTrusted:trusted,target:{closest:()=>({textContent:'Start profile'})}});
 const down=(trusted=true)=>document.dispatch('keydown',{isTrusted:trusted,code:'KeyW'});
 const up=(trusted=true)=>document.dispatch('keyup',{isTrusted:trusted,code:'KeyW'});
 const run=(timestamp=clock)=>Reflect.apply(registered,undefined,[timestamp]);
 const native=()=>Object.fromEntries(nativeCounts);
 return {renderer,gl,world,camera,mesh,wave,mirror,mirrorMesh,waveTarget,mirrorTarget,canvas,api,rawApi,context,marks,operations,
  handoff,click,down,up,run,bind,native,renderResult,directResult,loopResult,
  target(value){target=value;},advance(value){clock+=value;},get clock(){return clock;},
  get cacheReads(){return cacheReads;},get contextReads(){return contextReads;},get renderCalls(){return renderCalls;},get directCalls(){return directCalls;},
  draw(fn){drawWork=fn;},render(fn){renderWork=fn;},
 };
}
const plain=value=>JSON.parse(JSON.stringify(value));
function oneCallback(f,body){
 assert.equal(f.renderer.setAnimationLoop(body),f.loopResult);
 f.click();f.down();const result=f.run(100);f.up();return result;
}

test('serialized init script obtains only the existing handoff and ignores untrusted capture events',()=>{
 const f=fixture({timelineMarks:true});assert.equal(f.rawApi,f.context.window.__belleOffscreenPassEvidence);
 assert.equal(f.contextReads,0);assert.equal(f.cacheReads,0);
 f.handoff();f.renderer.setAnimationLoop(()=>{f.target(f.waveTarget);return f.renderer.render(f.wave,f.camera);});
 f.click(false);f.down(false);f.run();f.up(false);
 let report=f.api.snapshot();assert.equal(report.started,false);assert.equal(report.passes.length,0);
 assert.equal(f.cacheReads,0);assert.equal(f.contextReads,0);assert.equal(f.marks.length,0);
 f.click();f.down();f.up(false);assert.equal(f.api.snapshot().recording,true);
 f.run(99);f.up();report=f.api.snapshot();
 assert.equal(report.started,true);assert.equal(report.stopped,true);assert.equal(report.stopReason,'trusted-W-keyup');
 assert.deepEqual(report.markers.map(row=>row.label),['profile-start-click','first-w-keydown','w-keyup']);
 assert(report.markers.every(row=>row.trusted));assert.equal(report.counters.rejectedUntrustedMarkers,2);
 assert.equal(report.coverage.complete,true);assert.equal(f.contextReads,0);
});

test('actual main submission probe coexists with earlier offscreen wrappers and retains unchanged main-window operations',()=>{
 function run(install){
  const f=fixture({timelineMarks:true});if(install)f.handoff();
  // Match the real later shared-geometry wrapper layer before the app probe.
  const render=f.renderer.render,direct=f.renderer.renderBufferDirect;
  f.renderer.render=function(...args){return Reflect.apply(render,this,args);};
  f.renderer.renderBufferDirect=function(...args){return Reflect.apply(direct,this,args);};
  const probe=installRenderSubmissionProbe(f.renderer,f.world,()=>f.clock);const frames=[];
  oneCallback(f,()=>{
   f.target(f.waveTarget);f.renderer.render(f.wave,f.camera);
   f.target(f.mirrorTarget);f.renderer.render(f.mirror,f.camera);
   f.target(null);probe.beginFrame(true);
   const result=f.renderer.render(f.world,f.camera);frames.push(probe.finishFrame());return result;
  });
  const coverage=probe.coverage(),report=f.api.snapshot(),native=f.native();probe.dispose();
  return {f,report,native,frames,coverage};
 }
 const control=run(false),observed=run(true);
 assert.deepEqual(observed.native,control.native);
 const withoutAllocationIds=frames=>frames.map(frame=>({...frame,topDirectDraws:frame.topDirectDraws.map(({objectId,parentId,geometryId,materialId,...draw})=>draw)}));
 assert.deepEqual(withoutAllocationIds(observed.frames),withoutAllocationIds(control.frames));
 for(const {f,frames}of [control,observed]){
  assert.equal(frames[0].topDirectDraws.length,1);
  assert.equal(frames[0].topDirectDraws[0].objectId,f.mesh.id);
  assert.equal(frames[0].topDirectDraws[0].parentId,f.world.id);
  assert.equal(frames[0].topDirectDraws[0].geometryId,f.mesh.geometry.id);
  assert.equal(frames[0].topDirectDraws[0].materialId,f.mesh.material.id);
 }
 assert.equal(observed.coverage.status,'complete');
 assert.equal(observed.report.coverage.complete,true);
 assert.deepEqual(observed.report.passes.map(pass=>pass.owner.label),['river-height','bridge-mirror','main']);
 assert.equal(observed.report.counters.offscreenDirectDraws,2);
 assert.equal(observed.report.counters.mainDirectDrawsExcluded,1);
 assert.equal(observed.report.passes[2].draws.length,0);
 assert.equal(observed.report.programs.length,2);
 assert.equal(observed.frames[0].operations.draw.calls,1);
 assert.equal(observed.frames[0].operations.programStatus.calls,0);
 assert.equal(observed.f.contextReads,control.f.contextReads);
 assert.equal(observed.f.renderCalls,control.f.renderCalls);assert.equal(observed.f.directCalls,control.f.directCalls);
 assert.deepEqual(observed.report.hooks.map(hook=>hook.registrationBinding),['wrapped-later','wrapped-later','same']);
});

test('actual serialized observer evidence satisfies the independent lane contract with default bounds',()=>{
 const f=fixture({timelineMarks:true,mainAssociations:true});f.handoff();
 const probe=installRenderSubmissionProbe(f.renderer,f.world,()=>f.clock);
 oneCallback(f,()=>{
  f.target(f.waveTarget);f.renderer.render(f.wave,f.camera);
  f.target(f.mirrorTarget);f.renderer.render(f.mirror,f.camera);
  f.target(null);probe.beginFrame(true);f.renderer.render(f.world,f.camera);probe.finishFrame();
 });
 const evidence=f.api.snapshot(),envelope={url:evidence.url,evidence};
 const inspected=validateOffscreenPassEvidence(envelope,{url:evidence.url});
 assert.deepEqual(inspected.errors,[]);
 assert.deepEqual(inspected.counts,{callbacks:1,mainPasses:1,offscreenPasses:2});
 assert.equal(inspected.mainAssociations.rows,1);assert.equal(inspected.mainAssociations.checks,1);
 assert.equal(inspected.mainAssociations.limits.rows,2048);assert.equal(inspected.mainAssociations.limits.checksPerPass,64);
 assert.equal(evidence.callbacks[0].endContextGeneration,evidence.callbacks[0].contextGeneration);
 assert.equal(probe.coverage().status,'complete');probe.dispose();
});

test('offscreen program receipts retain cache reuse without inventing links and snapshots cannot mutate source data',()=>{
 const f=fixture({timelineMarks:true});f.handoff();
 oneCallback(f,()=>{f.target(f.waveTarget);f.renderer.render(f.wave,f.camera);f.renderer.render(f.wave,f.camera);});
 const report=f.api.snapshot();
 assert.equal(report.programs.length,1);assert.equal(report.programs[0].cacheKey,'reused-height-key');
 assert.deepEqual(report.passes.map(pass=>pass.draws[0].programRef),[1,1]);assert.equal(f.native().linkProgram,undefined);
 assert.equal(report.passes[0].target.width,129);assert.equal(report.passes[0].camera.id,f.camera.id);
 assert.deepEqual(report.passes[0].camera.position,{x:390,y:9,z:712});
 assert.deepEqual(f.marks.map(mark=>mark.name),report.passes.flatMap(pass=>[pass.startMark,pass.endMark]));
 for(const [index,pass]of report.passes.entries()){
  assert.equal(f.marks[index*2].startTime,pass.startMs);assert.equal(f.marks[index*2+1].startTime,pass.endMs);
  assert.equal(pass.callbackId,report.callbacks[0].id);assert.equal(pass.rafTimestampMs,100);
 }
 report.passes[0].camera.position.x=-1;report.programs[0].cacheKey='changed';
 assert.equal(f.api.snapshot().passes[0].camera.position.x,390);assert.equal(f.api.snapshot().programs[0].cacheKey,'reused-height-key');
 assert.equal(f.camera.position.x,390);
 const previous=plain(f.api.snapshot());f.advance(1);f.run(200);
 assert.deepEqual(f.api.snapshot().passes,previous.passes);assert.equal(f.api.snapshot().counters.offscreenDirectDraws,2);
});

test('nested render passes attach draws to the innermost owner without adding parent draw records',()=>{
 const f=fixture({timelineMarks:true});f.handoff();
 f.render((root,view)=>{
  if(root===f.world){
   f.target(f.mirrorTarget);f.renderer.render(f.mirror,view);f.target(null);
   return f.renderer.renderBufferDirect(view,root,f.mesh.geometry,f.mesh.material,f.mesh,null);
  }
  if(root===f.mirror){
   f.target(f.waveTarget);f.renderer.render(f.wave,view);f.target(f.mirrorTarget);
   return f.renderer.renderBufferDirect(view,root,f.mirrorMesh.geometry,f.mirrorMesh.material,f.mirrorMesh,null);
  }
  return f.renderer.renderBufferDirect(view,root,f.wave.geometry,f.wave.material,f.wave,null);
 });
 oneCallback(f,()=>{f.target(null);f.renderer.render(f.world,f.camera);});
 const report=f.api.snapshot();
 assert.deepEqual(report.passes.map(pass=>[pass.id,pass.parentPassId,pass.owner.label,pass.draws.length]),
  [[1,null,'main',0],[2,1,'bridge-mirror',1],[3,2,'river-height',1]]);
 assert.equal(report.passes[1].draws[0].object.id,f.mirrorMesh.id);
 assert.equal(report.passes[2].draws[0].object.id,f.wave.id);
 assert.equal(report.coverage.complete,true);assert.equal(f.renderCalls,3);assert.equal(f.directCalls,3);
});

test('original receivers, argument identities, return values and thrown exceptions survive active and inactive observation',()=>{
 const f=fixture({timelineMarks:true});f.handoff();const failure={nativeFailure:true};
 const seen=[];
 f.draw((...args)=>{seen.push(args);f.gl.drawElements(4,3,5123,0);return f.directResult;});
 oneCallback(f,()=>{
  f.target(f.waveTarget);assert.equal(f.renderer.render(f.wave,f.camera),f.renderResult);
  f.draw((...args)=>{seen.push(args);throw failure;});
  assert.throws(()=>f.renderer.render(f.wave,f.camera),error=>error===failure);
 });
 assert.equal(seen.length,2);
 for(const args of seen){assert.equal(args[0],f.camera);assert.equal(args[1],f.wave);assert.equal(args[2],f.wave.geometry);assert.equal(args[3],f.wave.material);assert.equal(args[4],f.wave);}
 const report=f.api.snapshot();assert.equal(report.passes[0].completed,true);assert.equal(report.passes[1].completed,false);
 assert.equal(report.passes[1].draws[0].completed,false);assert.equal(report.callbacks[0].completed,true);
 assert.throws(()=>f.run(200),error=>error===failure);
 assert.equal(f.api.snapshot().passes.length,2);
});

test('context replacement during a draw never reads its stale program and fresh passes use a separate generation',()=>{
 const f=fixture({timelineMarks:true});f.handoff();let once=true;
 const before=f.cacheReads;
 f.draw(()=>{
  f.gl.drawElements(4,3,5123,0);
  if(once){once=false;f.canvas.dispatch('webglcontextlost');f.bind(f.wave.material,102,'new-context-same-id');f.canvas.dispatch('webglcontextrestored');}
 });
 oneCallback(f,()=>{f.target(f.waveTarget);f.renderer.render(f.wave,f.camera);assert.equal(f.cacheReads,before);f.renderer.render(f.wave,f.camera);});
 const report=f.api.snapshot();
 assert.equal(report.passes[0].interrupted,'context-changed');assert.equal(report.passes[0].draws[0].programRef,null);
 assert.equal(report.programs.length,1);assert.equal(report.programs[0].contextGeneration,2);
 assert.equal(report.programs[0].cacheKey,'new-context-same-id');
 assert.equal(report.passes[1].contextGeneration,2);assert.equal(report.passes[1].completed,true);
 assert.equal(report.counters.contextLosses,1);assert.equal(report.counters.contextRestores,1);
 assert.equal(report.coverage.complete,false);assert.equal(report.coverage.recordsComplete,false);
});

test('stop inside a draw is immediate and does not read late program metadata or alter original operations',()=>{
 const f=fixture({timelineMarks:true});f.handoff();const before=f.cacheReads;
 f.draw(()=>{f.gl.drawElements(4,3,5123,0);f.up();return f.directResult;});
 oneCallback(f,()=>{f.target(f.waveTarget);return f.renderer.render(f.wave,f.camera);});
 const report=f.api.snapshot();
 assert.equal(report.stopReason,'trusted-W-keyup');assert.equal(f.cacheReads,before);
 assert.equal(report.passes[0].interrupted,'capture-stopped');assert.equal(report.passes[0].draws[0].interrupted,'capture-stopped');
 assert.equal(report.callbacks[0].interrupted,'capture-stopped');assert.equal(report.coverage.recordsComplete,false);
 assert.equal(f.native().drawElements,1);assert.equal(f.renderCalls,1);assert.equal(f.directCalls,1);
});

test('application metadata accessors are never invoked and observation faults cannot replace original failure',()=>{
 const f=fixture({timelineMarks:true});f.handoff();let getters=0;
 const hostile={};Object.defineProperty(hostile,'id',{get(){getters++;throw Error('metadata getter');}});
 Object.defineProperty(hostile,'name',{get(){getters++;throw Error('metadata getter');}});
 const failure=Error('original draw failure');
 f.render((root,view)=>f.renderer.renderBufferDirect(view,root,hostile,hostile,hostile,null));
 f.draw(()=>{throw failure;});
 oneCallback(f,()=>{f.target(f.waveTarget);assert.throws(()=>f.renderer.render(f.wave,f.camera),error=>error===failure);});
 const report=f.api.snapshot();assert.equal(getters,0);assert.equal(f.directCalls,1);
 assert(report.counters.metadataFailures>0);assert.equal(report.coverage.metadataComplete,false);
 assert.equal(report.passes[0].completed,false);
});

test('readonly/accessor hook failures and a late replacement have explicit coverage without calling getters',()=>{
 let getters=0;
 const denied=fixture({},renderer=>Object.defineProperty(renderer,'render',{get(){getters++;throw Error('hook getter');},configurable:true}));
 denied.handoff();assert.equal(getters,0);
 assert.equal(denied.api.snapshot().coverage.wrappersInstalled,false);
 assert.equal(denied.api.snapshot().hooks.find(hook=>hook.method==='render').status,'failed');
 const f=fixture();f.handoff();
 f.renderer.setAnimationLoop(()=>{f.target(f.waveTarget);f.renderer.render(f.wave,f.camera);});
 f.click();f.down();f.renderer.renderBufferDirect=()=>f.directResult;f.run(100);f.up();
 assert.equal(f.api.snapshot().coverage.bindingStable,false);
 assert.equal(f.api.snapshot().counters.bindingChanges,1);
});

test('unclassified targets and renders outside an animation callback remain explicit coverage gaps',()=>{
 const f=fixture({timelineMarks:true});f.handoff();f.renderer.setAnimationLoop(()=>{});
 f.click();f.down();f.target({width:129,height:129,textures:[{id:999}]});
 f.renderer.render(f.mirror,f.camera);f.up();
 const report=f.api.snapshot();assert.equal(report.passes[0].owner.label,'unclassified');
 assert.equal(report.passes[0].callbackId,null);assert.equal(report.counters.unassociatedPasses,1);
 assert.equal(report.coverage.ownerClassificationComplete,false);assert.equal(report.coverage.callbackAssociationComplete,false);
 assert.equal(report.passes[0].target.textureId,999);
});

test('record, key and dictionary bounds expose gaps without skipping native work',()=>{
 const f=fixture({timelineMarks:true,maxPasses:2,maxCallbacks:1,maxDrawsPerPass:1,maxDraws:1,maxPrograms:1,maxKeyCodeUnits:4});
 f.handoff();
 f.renderer.setAnimationLoop(()=>{f.target(f.waveTarget);f.renderer.render(f.wave,f.camera);f.renderer.render(f.wave,f.camera);f.renderer.render(f.wave,f.camera);});
 f.click();f.down();f.run(100);f.run(200);f.up();
 const report=f.api.snapshot();assert.equal(f.renderCalls,6);assert.equal(f.directCalls,6);
 assert.equal(report.passes.length,2);assert.equal(report.callbacks.length,1);
 assert.equal(report.counters.passesDropped,4);assert.equal(report.counters.callbacksDropped,1);
 assert.equal(report.counters.drawsDropped,1);assert.equal(report.programs.length,1);
 assert.equal(report.programs[0].cacheKey,'reus');assert.equal(report.programs[0].cacheKeyLength,'reused-height-key'.length);
 assert.equal(report.counters.keysTruncated,1);assert.equal(report.coverage.recordsComplete,false);
 const keys=fixture({maxPrograms:1});keys.handoff();
 oneCallback(keys,()=>{keys.target(keys.waveTarget);keys.renderer.render(keys.wave,keys.camera);keys.target(keys.mirrorTarget);keys.renderer.render(keys.mirror,keys.camera);});
 assert.equal(keys.api.snapshot().counters.programsDropped,1);assert.equal(keys.directCalls,2);
});

test('optional main association sampling rotates beyond the prefix and never enters offscreen draw history',()=>{
 const f=fixture({timelineMarks:true,mainAssociations:true,mainChecksPerPass:2,maxMainAssociations:10});f.handoff();
 const objects=Array.from({length:5},(_,index)=>{
  const object=new Mesh(new BoxGeometry(),new MeshStandardMaterial());object.name='Main group '+index;
  object.geometry.setAttribute('sourceVertex',new BufferAttribute(new Float32Array(8),2));
  f.bind(object.material,200+index,'main-'+index);return object;
 });
 f.render((root,view)=>{
  if(root!==f.world)return f.renderer.renderBufferDirect(view,root,root.geometry,root.material,root,null);
  for(const object of objects)f.renderer.renderBufferDirect(view,root,object.geometry,object.material,object,null);
  return f.renderResult;
 });
 f.renderer.setAnimationLoop(()=>{f.target(null);f.renderer.render(f.world,f.camera);});
 f.click();f.down();for(let i=0;i<3;i++)f.run(100+i*16);f.up();
 const report=f.api.snapshot();
 assert.deepEqual(report.passes.map(pass=>pass.mainAssociationWindow.start),[0,2,4]);
 assert.deepEqual(report.passes.map(pass=>pass.mainAssociationWindow.checks),[2,2,1]);
 assert.deepEqual(report.mainAssociations.rows.map(row=>row.object.name),objects.map(object=>object.name));
 assert.equal(report.mainAssociations.checks,5);assert.equal(report.mainAssociations.skippedCalls,10);
 assert.equal(report.mainAssociations.programs.length,5);assert.equal(report.programs.length,0);
 assert.equal(report.counters.offscreenDirectDraws,0);assert(report.passes.every(pass=>pass.draws.length===0));
 assert.equal(report.mainAssociations.rows[0].layout.attributes.find(attribute=>attribute.name==='sourceVertex').itemSize,2);
 assert(report.mainAssociations.rows.every(row=>row.observation==='capture-first-observed-sampled'));
 assert.equal(f.native().drawElements,15);assert.equal(f.native().getProgramParameter,undefined);
 assert.equal(report.coverage.complete,true);
});

test('optional main dictionary exhaustion and truncation cannot consume offscreen program capacity or coverage',()=>{
 const f=fixture({mainAssociations:true,maxMainAssociations:1,maxPrograms:1,maxKeyCodeUnits:4});f.handoff();
 f.bind(f.wave.material,102,'wave');f.bind(f.mesh.material,101,'long-main-key');
 oneCallback(f,()=>{
  f.target(null);f.renderer.render(f.world,f.camera);
  f.bind(f.mesh.material,110,'another-main-key');f.renderer.render(f.world,f.camera);
  f.target(f.waveTarget);f.renderer.render(f.wave,f.camera);
 });
 const report=f.api.snapshot();
 assert.equal(report.mainAssociations.rows.length,1);assert.equal(report.mainAssociations.keysTruncated,1);
 assert.equal(report.mainAssociations.droppedRows,1);assert.equal(report.mainAssociations.programs.length,1);
 assert.equal(report.programs.length,1);assert.equal(report.programs[0].cacheKey,'wave');
 assert.equal(report.counters.programsDropped,0);assert.equal(report.counters.keysTruncated,0);
 assert.equal(report.coverage.recordsComplete,true);assert.equal(report.coverage.complete,true);
});

test('duplicate handoff is retained as failure and cannot install another wrapper stack',()=>{
 const f=fixture();f.handoff();const methods=[f.renderer.render,f.renderer.renderBufferDirect,f.renderer.setAnimationLoop];
 f.handoff();assert.deepEqual([f.renderer.render,f.renderer.renderBufferDirect,f.renderer.setAnimationLoop],methods);
 assert.equal(f.api.snapshot().handoff.count,2);assert.equal(f.api.snapshot().coverage.handoffReady,false);
 assert.equal(f.api.snapshot().errors[0].code,'duplicate-renderer-handoff');
});

test('optional timer retains real pass ownership, queries ready results only, and never adds draws',()=>{
 let active=null,created=0,deleted=0,ended=0;const queries=[];
 const extension={TIME_ELAPSED_EXT:1,GPU_DISJOINT_EXT:2};
 const ctx={CURRENT_QUERY:3,QUERY_RESULT_AVAILABLE:4,QUERY_RESULT:5,
  isContextLost:()=>false,getExtension:()=>extension,getParameter:()=>false,getQuery:()=>active,
  createQuery(){const q={id:++created,ready:false};queries.push(q);return q;},
  beginQuery(_target,q){assert.equal(active,null);active=q;},
  endQuery(){assert(active);active=null;ended++;},
  getQueryParameter(q,key){if(key===4)return q.ready;assert(q.ready);return q.id*1000;},
  deleteQuery(){deleted++;}
 };
 const f=fixture({gpuTimer:true,gpuTimerStride:1},r=>{r.getContext=()=>ctx;});f.handoff();
 f.renderer.setAnimationLoop(()=>{f.target(f.waveTarget);f.renderer.render(f.wave,f.camera);f.target(f.mirrorTarget);f.renderer.render(f.mirror,f.camera);f.target(null);return f.renderer.render(f.world,f.camera);});
 f.click();f.down();f.run();queries.forEach(q=>q.ready=true);f.run();f.up();
 const r=f.api.snapshot().gpuTiming;assert.equal(r.supported,true);assert.equal(r.status,'finished');
 assert.equal(r.samples.length,6);assert.equal(created,6);assert.equal(ended,6);assert.equal(deleted,6);
 assert.deepEqual(r.samples.slice(0,3).map(v=>v.owner),['river-height','bridge-mirror','main']);
 assert.deepEqual(r.samples.slice(0,3).map(v=>v.elapsedNs),[1000,2000,3000]);
 assert.equal(r.samples.filter(v=>v.status==='unavailable-at-stop').length,3);
 assert.equal(f.renderCalls,6);assert.equal(f.directCalls,6);
});
test('unsupported extension is unavailable, never a zero GPU time',()=>{
 const f=fixture({gpuTimer:true},r=>{r.getContext=()=>({isContextLost:()=>false,getExtension:()=>null});});f.handoff();
 oneCallback(f,()=>{f.target(f.waveTarget);return f.renderer.render(f.wave,f.camera);});
 const r=f.api.snapshot();assert.equal(r.gpuTiming.status,'unsupported');assert.equal(r.gpuTiming.supported,false);
 assert.equal(r.gpuTiming.samples.length,0);assert.equal(r.coverage.complete,true);
});
