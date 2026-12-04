import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {WebGLProperties} from 'three/src/renderers/webgl/WebGLProperties.js';
import {RenderSubmissionSummary,NatureRenderProbe} from './renderDiagnostics.ts';
import {RideProfileStats} from './rideProfileStats.ts';
import {
  installRenderSubmissionProbe,createEmptyRenderSubmissionFrame,copyRenderSubmissionFrame,
  renderSubmissionOperationNames,renderProgramLinkLimit,renderProgramKeyLimit,type RenderSubmissionProbe,
} from './renderSubmissionDiagnostics.ts';

function fixture(){
  let time=0,clockCalls=0;
  const events:unknown[][]=[];
  const gl={
    bufferData(this:unknown,...args:unknown[]){events.push(['bufferData',this,...args]);time+=2;return args[1];},
    bufferSubData(this:unknown,...args:unknown[]){events.push(['bufferSubData',this,...args]);time+=3;return args[2];},
    texImage2D(this:unknown,...args:unknown[]){events.push(['texImage2D',this,...args]);time+=5;return 'texture';},
    compileShader(this:unknown,...args:unknown[]){events.push(['compileShader',this,...args]);time+=7;},
    linkProgram(this:unknown,...args:unknown[]){events.push(['linkProgram',this,...args]);time+=11;},
    getProgramParameter(this:unknown,...args:unknown[]){events.push(['getProgramParameter',this,...args]);time+=13;return true;},
    useProgram(this:unknown,...args:unknown[]){events.push(['useProgram',this,...args]);time+=17;},
    drawElements(this:unknown,...args:unknown[]){events.push(['drawElements',this,...args]);time+=19;return 'draw';},
  };
  const scene={updateMatrixWorld(this:unknown,...args:unknown[]){events.push(['matrix',this,...args]);time+=23;return 'matrix';}};
  const renderer={getContext(){return gl;},renderBufferDirect(this:unknown,...args:unknown[]){
    events.push(['direct',this,...args]);gl.bufferSubData(1,2,args);gl.useProgram('p');gl.drawElements(1,2,3,4);return 'direct';
  }};
  const clock=()=>{clockCalls++;return time;};
  return {gl,scene,renderer,events,clock,get time(){return time;},advance(value:number){time+=value;},get clockCalls(){return clockCalls;}};
}

test('inactive and disabled observations forward exact receiver, argument identity and result with zero clock calls',()=>{
  const f=fixture(),probe=installRenderSubmissionProbe(f.renderer,f.scene,f.clock),array=new Float32Array([1,2]);
  assert.equal(f.gl.bufferData(1,array,3),array);
  const receiver={borrowed:true};
  assert.equal(f.gl.bufferSubData.call(receiver,1,2,array,1,1),array);
  assert.deepEqual(f.events,[['bufferData',f.gl,1,array,3],['bufferSubData',receiver,1,2,array,1,1]]);
  assert.equal(f.clockCalls,0);assert.equal(probe.finishFrame(),undefined);
  probe.beginFrame(false);f.renderer.renderBufferDirect('camera','scene','geometry','material','object');
  assert.equal(f.clockCalls,0);assert.equal(probe.finishFrame(),undefined);probe.dispose();
});

test('active CPU scopes preserve original operations and distinguish nested GL work from outside-direct work',()=>{
  const f=fixture(),probe=installRenderSubmissionProbe(f.renderer,f.scene,f.clock);
  probe.beginFrame(true);
  assert.equal(f.scene.updateMatrixWorld(true),'matrix');
  f.gl.bufferData(1,new Uint8Array(4),3);f.gl.texImage2D(1,2,3,4);
  f.gl.compileShader('shader');f.gl.linkProgram('program');assert.equal(f.gl.getProgramParameter('program',1),true);
  const parent={id:7,name:'Shelter'},object={id:8,name:'Bench',parent},material={id:9,name:'Wood',type:'MeshStandardMaterial'},geometry={id:10};
  assert.equal(f.renderer.renderBufferDirect({},f.scene,geometry,material,object,null),'direct');
  const frame=probe.finishFrame()!;
  assert.equal(frame.invalidObservations,0);assert.equal(frame.operations.matrix.cpuMs,23);
  assert.equal(frame.operations.matrix.outsideDirectCpuMs,23);
  assert.equal(frame.operations.bufferData.cpuMs,2);assert.equal(frame.operations.bufferData.outsideDirectCpuMs,2);
  assert.equal(frame.operations.textureUpload.cpuMs,5);assert.equal(frame.operations.programCompile.cpuMs,7);
  assert.equal(frame.operations.programLink.cpuMs,11);assert.equal(frame.operations.programStatus.cpuMs,13);
  assert.deepEqual(frame.operations.directDraw,{calls:1,cpuMs:39,maxCpuMs:39,outsideDirectCalls:0,outsideDirectCpuMs:0});
  assert.equal(frame.operations.bufferSubData.cpuMs,3);assert.equal(frame.operations.programUse.cpuMs,17);
  assert.equal(frame.operations.draw.cpuMs,19);
  for(const name of ['bufferSubData','programUse','draw'] as const){assert.equal(frame.operations[name].outsideDirectCalls,0);assert.equal(frame.operations[name].outsideDirectCpuMs,0);}
  assert.deepEqual(frame.topDirectDraws,[{cpuMs:39,objectId:8,object:'Bench',parentId:7,parent:'Shelter',geometryId:10,materialId:9,material:'Wood',materialType:'MeshStandardMaterial'}]);
  assert.equal(f.events.length,10);assert.equal(probe.finishFrame(),undefined);probe.dispose();
});

test('same-category recursion counts calls once each and times their union while partitioning outside-direct intervals',()=>{
  let time=0,depth=0;
  const gl={bufferData(){time+=1;if(depth++===0){renderer.renderBufferDirect();time+=2;}depth--;time+=1;}};
  const renderer={getContext:()=>gl,renderBufferDirect(){time+=3;gl.bufferData();time+=4;}};
  const probe=installRenderSubmissionProbe(renderer,{},()=>time);probe.beginFrame(true);gl.bufferData();
  const frame=probe.finishFrame()!;
  assert.deepEqual(frame.operations.bufferData,{calls:2,cpuMs:13,maxCpuMs:13,outsideDirectCalls:1,outsideDirectCpuMs:4});
  assert.deepEqual(frame.operations.directDraw,{calls:1,cpuMs:9,maxCpuMs:9,outsideDirectCalls:0,outsideDirectCpuMs:0});
  probe.dispose();
});

test('nested direct draws retain top individual durations without double-counting direct CPU',()=>{
  let time=0;
  const renderer={renderBufferDirect(level:number){time+=2;if(level)renderer.renderBufferDirect(level-1);time+=3;}};
  const probe=installRenderSubmissionProbe(renderer,{},()=>time);probe.beginFrame(true);renderer.renderBufferDirect(2);
  const frame=probe.finishFrame()!;
  assert.equal(frame.operations.directDraw.calls,3);assert.equal(frame.operations.directDraw.cpuMs,15);
  assert.equal(frame.operations.directDraw.maxCpuMs,15);assert.deepEqual(frame.topDirectDraws.map(row=>row.cpuMs),[15,10,5]);
  probe.dispose();
});

test('original exceptions propagate unchanged and later calls recover clean timing state',()=>{
  let time=0,fail=true;const failure={original:true};
  const gl={bufferData(){time+=2;if(fail)throw failure;return 42;}};
  const renderer={getContext:()=>gl,renderBufferDirect(){time+=3;gl.bufferData();time+=4;}};
  const probe=installRenderSubmissionProbe(renderer,{},()=>time);probe.beginFrame(true);
  assert.throws(()=>renderer.renderBufferDirect(),error=>error===failure);fail=false;
  assert.equal(gl.bufferData(),42);
  const frame=probe.finishFrame()!;assert.equal(frame.operations.directDraw.cpuMs,5);
  assert.equal(frame.operations.bufferData.calls,2);assert.equal(frame.operations.bufferData.cpuMs,4);
  assert.equal(frame.operations.bufferData.outsideDirectCalls,1);assert.equal(frame.operations.bufferData.outsideDirectCpuMs,2);
  probe.dispose();
});

test('clock throws and invalid timestamps cannot suppress results or replace an original exception',()=>{
  const failure={original:true};let call=0,throwOriginal=false;
  const renderer={renderBufferDirect(){call++;if(throwOriginal)throw failure;return 24;}};
  const readings:unknown[]=[1,NaN,5,4,Infinity,8,()=>{throw Error('clock');},9,10,11];
  const clock=()=>{const value=readings.shift();return typeof value==='function'?value():value as number;};
  const probe=installRenderSubmissionProbe(renderer,{},clock);probe.beginFrame(true);
  for(let i=0;i<4;i++)assert.equal(renderer.renderBufferDirect(),24);
  throwOriginal=true;assert.throws(()=>renderer.renderBufferDirect(),error=>error===failure);
  const frame=probe.finishFrame()!;assert.equal(call,5);assert.equal(frame.operations.directDraw.calls,5);
  assert(frame.invalidObservations>=4);assert.equal(frame.operations.directDraw.cpuMs,1);
  assert.equal(frame.operations.directDraw.maxCpuMs,1);probe.dispose();
});

test('finite fake-clock accumulation overflow is flagged without emitting nonfinite totals',()=>{
  const readings=[0,Number.MAX_VALUE,0,Number.MAX_VALUE];let calls=0;
  const renderer={renderBufferDirect(){calls++;return 42;}};
  const probe=installRenderSubmissionProbe(renderer,{},()=>readings.shift()!);probe.beginFrame(true);
  assert.equal(renderer.renderBufferDirect(),42);assert.equal(renderer.renderBufferDirect(),42);
  const frame=probe.finishFrame()!;assert.equal(calls,2);assert(frame.invalidObservations>=2);
  assert.equal(frame.operations.directDraw.cpuMs,Number.MAX_VALUE);
  for(const stats of Object.values(frame.operations))for(const value of Object.values(stats))assert(Number.isFinite(value));
  probe.dispose();
});

test('cancel/reset during a wrapped call does not leak old scopes into the next frame',()=>{
  let time=0,reset=true;let probe:RenderSubmissionProbe;
  const gl={bufferData(){time+=5;}};
  const renderer={getContext:()=>gl,renderBufferDirect(){time+=2;if(reset){probe.cancelFrame();probe.beginFrame(true);reset=false;}gl.bufferData();time+=3;}};
  probe=installRenderSubmissionProbe(renderer,{},()=>time);probe.beginFrame(true);renderer.renderBufferDirect();
  let frame=probe.finishFrame()!;assert.equal(frame.operations.directDraw.calls,0);
  assert.equal(frame.operations.bufferData.calls,1);assert.equal(frame.operations.bufferData.cpuMs,5);
  assert.equal(frame.operations.bufferData.outsideDirectCpuMs,5);
  probe.beginFrame(true);renderer.renderBufferDirect();frame=probe.finishFrame()!;
  assert.equal(frame.operations.directDraw.calls,1);assert.equal(frame.operations.directDraw.cpuMs,10);
  assert.equal(frame.operations.bufferData.outsideDirectCpuMs,0);probe.dispose();
});

test('metadata is bounded, detached from objects, and hostile getters cannot affect original calls',()=>{
  let time=0,getterCalls=0;const failure={original:true};let throwing=false;
  const renderer={renderBufferDirect(..._args:unknown[]){time+=2;if(throwing)throw failure;return 'ok';}};
  const probe=installRenderSubmissionProbe(renderer,{},()=>time);probe.beginFrame(true);
  const hostile={get name(){getterCalls++;throw Error('label');},get id(){getterCalls++;throw Error('id');},get parent(){getterCalls++;throw Error('parent');}};
  assert.equal(renderer.renderBufferDirect(null,null,{},hostile,hostile),'ok');
  throwing=true;assert.throws(()=>renderer.renderBufferDirect(null,null,{},hostile,hostile),error=>error===failure);
  let frame=probe.finishFrame()!;assert.equal(getterCalls,0);assert(frame.invalidObservations>=6);assert.equal(frame.topDirectDraws[0].objectId,null);
  throwing=false;probe.beginFrame(true);
  for(let i=0;i<10;i++){const object={id:i,name:'a'.repeat(200),parent:{id:i+100,name:'p'.repeat(200)}};renderer.renderBufferDirect(null,null,{id:3},{id:4,name:'m'.repeat(200),type:'t'.repeat(200)},object);object.name='changed';}
  frame=probe.finishFrame()!;assert.equal(frame.topDirectDraws.length,3);
  for(const row of frame.topDirectDraws){assert.equal(row.object.length,96);assert.equal(row.parent.length,96);assert.equal(row.material.length,96);assert.equal(row.materialType.length,96);}
  assert.doesNotThrow(()=>JSON.stringify(frame));probe.dispose();
});

test('finishing a frame inside an original call flags incomplete scopes and disposal remains safe',()=>{
  let time=0;let probe:RenderSubmissionProbe;
  let early:ReturnType<RenderSubmissionProbe['finishFrame']>;
  const renderer={renderBufferDirect(){time+=2;early=probe.finishFrame();time+=3;probe.dispose();return 'original';}};
  probe=installRenderSubmissionProbe(renderer,{},()=>time);probe.beginFrame(true);
  assert.equal(renderer.renderBufferDirect(),'original');assert.equal(early?.invalidObservations,1);
  assert.equal(early?.operations.directDraw.calls,1);assert.equal(probe.finishFrame(),undefined);
  assert.equal(probe.coverage().status,'disposed');
});

test('missing, readonly, accessor and nonextensible hooks have explicit partial coverage',()=>{
  let getterCalls=0;
  const inherited={bufferData(){return 1;}};const gl=Object.create(inherited) as {bufferData:()=>number;bufferSubData:()=>number;texImage2D:()=>number};
  Object.defineProperty(gl,'bufferSubData',{value:()=>2,writable:false,configurable:true});
  Object.defineProperty(gl,'texImage2D',{get(){getterCalls++;return ()=>3;},configurable:true});
  const renderer={getContext:()=>gl},scene=Object.preventExtensions(Object.create({updateMatrixWorld(){return 4;}})) as object;
  const probe=installRenderSubmissionProbe(renderer,scene,()=>0),coverage=probe.coverage();
  assert.equal(coverage.status,'partial');assert.equal(coverage.context,'available');assert.equal(getterCalls,0);
  assert.equal(coverage.hooks.find(h=>h.name==='gl.bufferData')?.status,'installed');
  for(const name of ['gl.bufferSubData','gl.texImage2D','scene.updateMatrixWorld'])assert.equal(coverage.hooks.find(h=>h.name===name)?.status,'failed');
  assert.equal(coverage.hooks.find(h=>h.name==='renderer.renderBufferDirect')?.status,'missing');
  assert.equal(gl.bufferSubData(),2);assert.equal(gl.bufferData(),1);
  coverage.hooks[0].status='installed';coverage.notes.length=0;
  assert.notEqual(probe.coverage().hooks[0].status,'installed');assert(probe.coverage().notes.length>0);
  probe.dispose();assert.equal(Object.hasOwn(gl,'bufferData'),false);
  assert.equal(Object.getOwnPropertyDescriptor(gl,'bufferSubData')?.writable,false);
});

test('context lookup failure is covered without touching GL and unavailable probes remain safe',()=>{
  const renderer={getContext(){throw Error('unavailable');}};
  const probe=installRenderSubmissionProbe(renderer,{},()=>{throw Error('must not clock');});
  assert.equal(probe.coverage().status,'unavailable');assert.equal(probe.coverage().context,'failed');
  probe.beginFrame(true);assert.deepEqual(probe.finishFrame(),createEmptyRenderSubmissionFrame());probe.dispose();
});

test('disposal restores exact owned descriptors while preserving a later owner',()=>{
  const f=fixture(),original=f.renderer.renderBufferDirect,descriptor=Object.getOwnPropertyDescriptor(f.renderer,'renderBufferDirect');
  const originalBuffer=f.gl.bufferData,probe=installRenderSubmissionProbe(f.renderer,f.scene,f.clock);
  const later=()=>new Uint8Array(1);f.gl.bufferData=later;
  const changed=probe.coverage().hooks.find(h=>h.name==='gl.bufferData');
  assert.equal(changed?.status,'failed');assert.equal(changed?.reason,'hook-binding-changed');
  probe.beginFrame(true);probe.dispose();probe.dispose();
  assert.equal(probe.finishFrame(),undefined);assert.equal(probe.coverage().status,'disposed');assert.equal(probe.coverage().installed,false);
  assert.equal(f.renderer.renderBufferDirect,original);assert.deepEqual(Object.getOwnPropertyDescriptor(f.renderer,'renderBufferDirect'),descriptor);
  assert.equal(f.gl.bufferData,later);assert.notEqual(f.gl.bufferData,originalBuffer);
  assert.equal(probe.coverage().hooks.some(h=>h.status==='installed'),false);
  probe.beginFrame(true);f.renderer.renderBufferDirect();assert.equal(f.clockCalls,0);
});

test('snapshots and resets are isolated; malformed values are rejected without retaining references',()=>{
  const f=fixture(),probe=installRenderSubmissionProbe(f.renderer,f.scene,f.clock);probe.beginFrame(true);f.gl.bufferData();
  const first=probe.finishFrame()!,copy=copyRenderSubmissionFrame(first)!;
  assert.deepEqual(Object.keys(first.operations),[...renderSubmissionOperationNames]);copy.operations.bufferData.calls=99;
  assert.equal(first.operations.bufferData.calls,1);probe.beginFrame(true);const second=probe.finishFrame()!;
  assert.equal(second.operations.bufferData.calls,0);assert.equal(first.operations.bufferData.calls,1);
  const malformed=createEmptyRenderSubmissionFrame();malformed.operations.draw.cpuMs=NaN;assert.equal(copyRenderSubmissionFrame(malformed),null);
  assert.equal(copyRenderSubmissionFrame({get operations(){throw Error('bad');}}),null);
  assert.equal(copyRenderSubmissionFrame(null),null);probe.dispose();
});

function linkedFixture(){
  let time=0,queries=0,links=0,link=true,programId=11,cacheKey='physical,highp,srgb,306,128,old';
  const properties=new WebGLProperties(),material=new T.MeshStandardMaterial(),geometry=new T.BoxGeometry();
  const first=new T.Mesh(geometry,material),second=new T.Mesh(geometry,material),scene=new T.Scene();
  first.name='MacArthur limestone';second.name='Shared limestone copy';material.name='Limestone';scene.add(first,second);
  const oldEnvironment=new T.WebGLRenderTarget(192,128).texture,newEnvironment=new T.WebGLRenderTarget(192,256).texture;
  oldEnvironment.mapping=newEnvironment.mapping=T.CubeUVReflectionMapping;scene.environment=newEnvironment;scene.fog=new T.FogExp2(0xffffff,.01);
  const cached=properties.get(material) as Record<string,unknown>;
  Object.assign(cached,{currentProgram:{id:10,cacheKey:'physical,highp,srgb,306,128,old'},environment:oldEnvironment,envMap:oldEnvironment,
    fog:scene.fog,__version:0,lightsStateVersion:1,toneMapping:4,outputColorSpace:'srgb',numClippingPlanes:0,numIntersection:0,
    uniforms:Object.fromEntries(['directionalLights','pointLights','spotLights','hemisphereLights','rectAreaLights','directionalLightShadows','pointLightShadows','spotLightShadows','spotLightMap'].map(name=>[name,{value:Array(name==='pointLights'?4:1).fill(null)}]))});
  const gl={linkProgram(){links++;time+=2;},getProgramParameter(){queries++;throw Error('Observer must not query GL');}};
  const receiver:unknown[]=[];
  const renderer={properties,getContext:()=>gl,getRenderTarget:()=>null,toneMapping:4,_outputColorSpace:'srgb',shadowMap:{enabled:false,type:1},
    renderBufferDirect(this:unknown,..._args:unknown[]){receiver.push(this);if(link){gl.linkProgram();cached.currentProgram={id:programId,cacheKey};cached.environment=cached.envMap=newEnvironment;}time+=3;return material;}};
  const probe=installRenderSubmissionProbe(renderer,scene,()=>time);
  return {probe,renderer,scene,material,geometry,first,second,cached,receiver,oldEnvironment,newEnvironment,
    set(next:{link?:boolean;id?:number;key?:string}){if(next.link!==undefined)link=next.link;if(next.id!==undefined)programId=next.id;if(next.key!==undefined)cacheKey=next.key;},
    draw(object=first){return renderer.renderBufferDirect({},scene,geometry,material,object);},get queries(){return queries;},get links(){return links;}};
}

test('linked draws retain changed and shared native program keys without inventing rows for reuse',()=>{
  const f=linkedFixture();f.set({key:'physical,highp,srgb,306,256,new'});f.probe.beginFrame(true);
  assert.equal(f.draw(),f.material);f.set({link:false});assert.equal(f.draw(f.second),f.material);
  const frame=f.probe.finishFrame()!,row=frame.programLinks[0];
  assert.equal(frame.linkedDirectDraws,1);assert.equal(frame.linkedDirectCalls,1);assert.equal(frame.programLinks.length,1);
  assert.equal(row.object,'MacArthur limestone');assert.equal(row.completed,true);
  assert.equal(row.before.programId,10);assert.equal(row.after.programId,11);
  assert.equal(row.before.cacheKey,'physical,highp,srgb,306,128,old');assert.equal(row.after.cacheKey,'physical,highp,srgb,306,256,new');
  assert.equal(row.before.environment!.height,128);assert.equal(row.after.environment!.height,256);
  assert.equal(row.atLink.environment!.height,256);assert.equal(row.afterDraw.environment!.height,256);
  assert.equal(row.before.uniformLightCounts.pointLights,4);assert.equal(row.atLink.fog,'FogExp2');
  assert.equal(row.atLink.target,null);assert.equal(row.atLink.outputColorSpace,'srgb');assert.equal(row.atLink.shadowEnabled,false);
  assert(row.before.available&&row.after.available&&row.atLink.available&&row.afterDraw.available);
  assert.equal(f.queries,0);assert.equal(f.links,1);assert.deepEqual(f.receiver,[f.renderer,f.renderer]);
  const summary=new RenderSubmissionSummary();summary.add(frame);assert.equal(summary.report().programKeyEvidence.callbackCaptureComplete,true);
  summary.invalidSample();assert.equal(summary.report().programKeyEvidence.callbackCaptureComplete,false,'An invalid diagnostic callback leaves its native links unknown');
  // A native recreation can keep the exact same key. Preserve both IDs rather
  // than classifying every link as a new shader variant.
  f.set({link:true,id:12});f.probe.beginFrame(true);f.draw(f.second);const next=f.probe.finishFrame()!.programLinks[0];
  assert.equal(next.before.cacheKey,next.after.cacheKey);assert.equal(next.before.programId,11);assert.equal(next.after.programId,12);f.probe.dispose();
});

test('linked state copies are detached and unknown source fields cannot retain object references',()=>{
  const f=linkedFixture();f.probe.beginFrame(true);f.draw();const frame=f.probe.finishFrame()!;
  const copy=copyRenderSubmissionFrame(frame)!;copy.programLinks[0].before.environment!.height=999;
  copy.programLinks[0].after.uniformLightCounts.pointLights=999;copy.programLinks[0].afterDraw.environment!.width=999;
  assert.equal(frame.programLinks[0].before.environment!.height,128);assert.equal(frame.programLinks[0].after.uniformLightCounts.pointLights,4);assert.equal(frame.programLinks[0].afterDraw.environment!.width,192);
  const unsafe=frame.programLinks[0].before as unknown as Record<string,unknown>;unsafe.liveSource=f.scene;
  assert.equal('liveSource' in copyRenderSubmissionFrame(frame)!.programLinks[0].before,false);
  f.cached.currentProgram={id:99,cacheKey:'changed later'};(f.newEnvironment.source.data as {height:number}).height=1024;
  assert.equal(frame.programLinks[0].after.programId,11);assert.equal(frame.programLinks[0].after.environment!.height,256);
  frame.programLinks[0].after.cacheKeyLength=0;assert.equal(copyRenderSubmissionFrame(frame),null);f.probe.dispose();
});

test('profile current/preceding callback receipts survive input and returned-report mutation',()=>{
  const f=linkedFixture(),stats=new RideProfileStats(),nature=new NatureRenderProbe(()=>0);
  f.set({key:'physical,new-layout'});f.probe.beginFrame(true);f.draw();const submission=f.probe.finishFrame()!;
  nature.beginFrame(true);nature.pass();const frame={dt:.3,times:[1,2,3,99,1],draws:1,triangles:1,textures:1,geometries:1,x:393,z:711,speed:2,place:'Bridge',eligible:true,hidden:false,nature:nature.finishFrame()!};
  stats.sample({...frame,submission});submission.programLinks[0].after.cacheKey='mutated input';submission.programLinks[0].before.environment!.height=999;
  stats.sample({...frame,dt:.4,x:394,times:[1,2,3,1,1]});
  const report=stats.report(),previous=report.slowFrames[0].previousEligibleCallback!.submission!.programLinks[0];
  assert.equal(previous.after.cacheKey,'physical,new-layout');assert.equal(previous.before.environment!.height,128);
  report.renderDiagnostics!.topRenderWork[0].submission!.programLinks[0].after.cacheKey='mutated top row';previous.atLink.environment!.height=999;
  report.submissionDiagnostics!.programKeyEvidence.droppedRows=999;
  const again=stats.report();assert.equal(again.renderDiagnostics!.topRenderWork[0].submission!.programLinks[0].after.cacheKey,'physical,new-layout');
  assert.equal(again.slowFrames[0].previousEligibleCallback!.submission!.programLinks[0].atLink.environment!.height,256);
  assert.equal(again.submissionDiagnostics!.programKeyEvidence.callbackCaptureComplete,true);assert.equal(again.submissionDiagnostics!.programKeyEvidence.droppedRows,0);f.probe.dispose();
});

test('linked receipts expose row/key truncation and summaries retain missing evidence without altering timings',()=>{
  const f=linkedFixture(),long='x'.repeat(renderProgramKeyLimit+7);f.set({key:long});f.probe.beginFrame(true);
  for(let i=0;i<renderProgramLinkLimit+2;i++)f.draw();const frame=f.probe.finishFrame()!;
  assert.equal(frame.programLinks.length,renderProgramLinkLimit);assert.equal(frame.droppedProgramLinks,2);assert.equal(frame.linkedDirectDraws,130);assert.equal(frame.linkedDirectCalls,130);
  assert.equal(frame.programLinks[0].after.cacheKey!.length,renderProgramKeyLimit);assert.equal(frame.programLinks[0].after.cacheKeyLength,long.length);
  assert.equal(frame.operations.programLink.calls,130);assert.equal(frame.operations.programLink.cpuMs,260);
  const summary=new RenderSubmissionSummary();summary.add(frame);const report=summary.report();
  assert.equal(report.programKeyEvidence.callbackCaptureComplete,false);assert.equal(report.programKeyEvidence.droppedRows,2);assert(report.programKeyEvidence.truncatedKeys>0);
  assert.equal(report.operations.programLink.calls,130);assert.equal(f.queries,0);f.probe.dispose();
});

test('inactive receipts do not inspect caches and hostile metadata cannot replace a native exception',()=>{
  let time=0,reads=0,getters=0;const native=Error('native draw failed');
  const gl={linkProgram(){time++;}};
  const material={id:1,name:'surface',type:'MeshStandardMaterial'};
  const renderer={properties:{has(){reads++;throw Error('cache unavailable');},get(){throw Error('must not get');}},getContext:()=>gl,
    get getRenderTarget(){getters++;throw Error('must not invoke target getter');},
    renderBufferDirect(..._args:unknown[]){gl.linkProgram();throw native;}};
  const probe=installRenderSubmissionProbe(renderer,{},()=>time);
  assert.throws(()=>renderer.renderBufferDirect(null,null,{id:3},material,{id:2}),error=>error===native);assert.equal(reads,0);assert.equal(getters,0);
  probe.beginFrame(true);assert.throws(()=>renderer.renderBufferDirect(null,null,{id:3},material,{id:2}),error=>error===native);
  const frame=probe.finishFrame()!,row=frame.programLinks[0];assert.equal(row.completed,false);assert.equal(row.before.available,false);assert.equal(row.after.available,false);assert.equal(row.atLink.available,false);assert.equal(getters,0);
  assert.equal(frame.operations.programLink.calls,1);assert.equal(frame.invalidObservations,0);
  const summary=new RenderSubmissionSummary();summary.add(frame);assert.equal(summary.report().programKeyEvidence.incompleteRows,1);probe.dispose();
});

test('nested native links belong only to the innermost direct call and cancellation drops stale scopes',()=>{
  let time=0,reset=false;let probe:RenderSubmissionProbe;
  const gl={linkProgram(){time++;}},material={id:1,name:'shared',type:'MeshStandardMaterial'};
  const renderer={getContext:()=>gl,renderBufferDirect(level:number,...args:unknown[]){if(level)renderer.renderBufferDirect(0,...args);else{gl.linkProgram();if(reset){probe.cancelFrame();probe.beginFrame(true);}}time++;}};
  probe=installRenderSubmissionProbe(renderer,{},()=>time);probe.beginFrame(true);renderer.renderBufferDirect(1,{}, {id:3},material,{id:2});
  let frame=probe.finishFrame()!;assert.equal(frame.operations.directDraw.calls,2);assert.equal(frame.linkedDirectDraws,1);assert.equal(frame.linkedDirectCalls,1);assert.equal(frame.programLinks.length,1);
  reset=true;probe.beginFrame(true);renderer.renderBufferDirect(1,{}, {id:3},material,{id:2});frame=probe.finishFrame()!;
  assert.equal(frame.linkedDirectDraws,0);assert.equal(frame.programLinks.length,0);probe.dispose();
});

test('metadata reset after the native draw cannot leak old timing or keys into a new frame',()=>{
  let time=0,reads=0;let probe:RenderSubmissionProbe;
  const gl={linkProgram(){time+=5;}},material={id:1,name:'old surface',type:'MeshStandardMaterial'};
  const cache={currentProgram:{id:1,cacheKey:'old'}};
  const renderer={properties:{has:()=>true,get(){if(++reads===2){probe.cancelFrame();probe.beginFrame(true);}return cache;}},getContext:()=>gl,
    renderBufferDirect(..._args:unknown[]){gl.linkProgram();}};
  probe=installRenderSubmissionProbe(renderer,{},()=>time);probe.beginFrame(true);
  renderer.renderBufferDirect(null,null,{id:3},material,{id:2,name:'old draw'});
  assert.deepEqual(probe.finishFrame(),createEmptyRenderSubmissionFrame());probe.dispose();
});

test('revoked metadata proxies cannot prevent or replace original linked draws',()=>{
  const revoked=Proxy.revocable([],{});revoked.revoke();let nativeCalls=0,links=0,time=0;
  const originalError=Error('original failure'),gl={linkProgram(){links++;time++;}};
  const cached={currentProgram:{id:1,cacheKey:'physical'},uniforms:{directionalLights:{value:revoked.proxy}}};
  const renderer={properties:{has:()=>true,get:()=>cached},getContext:()=>gl,getRenderTarget:()=>({textures:revoked.proxy}),
    renderBufferDirect(..._args:unknown[]){nativeCalls++;gl.linkProgram();throw originalError;}};
  const probe=installRenderSubmissionProbe(renderer,{},()=>time);probe.beginFrame(true);
  assert.throws(()=>renderer.renderBufferDirect(null,{}, {id:1},{id:2},{id:3}),error=>error===originalError);
  const frame=probe.finishFrame()!;assert.equal(nativeCalls,1);assert.equal(links,1);assert.equal(frame.programLinks.length,1);
  assert.equal(frame.programLinks[0].before.available,false);assert.equal(frame.programLinks[0].after.available,false);assert.equal(frame.programLinks[0].afterDraw.available,false);probe.dispose();
});
