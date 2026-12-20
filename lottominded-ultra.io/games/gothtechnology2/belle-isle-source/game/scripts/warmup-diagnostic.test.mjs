import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
import {stripTypeScriptTypes} from 'node:module';
import {spawnSync} from 'node:child_process';
import {resolve} from 'node:path';
import {instrumentWarmup,instrumentMain,instrumentBridgePrepass,digest,instrumentPrograms,instrumentStartupWork,instrumentDetroitAssets} from './warmup-diagnostic-source.mjs';

const game=resolve(import.meta.dirname,'..');
const [warmup,main,programs,probe,startupWork,detroitAssets]=await Promise.all([
 readFile(resolve(game,'src/belle/rideShadowWarmup.ts'),'utf8'),
 readFile(resolve(game,'src/belle/main.ts'),'utf8'),
 readFile(resolve(game,'src/belle/landmarkPrograms.ts'),'utf8'),
 readFile(resolve(import.meta.dirname,'warmup-diagnostic-probe.js'),'utf8'),
 readFile(resolve(game,'src/belle/startupWork.ts'),'utf8'),
 readFile(resolve(game,'src/belle/detroitAssets.ts'),'utf8'),
]);
const executable=source=>stripTypeScriptTypes(source,{mode:'transform'}).replace(/^import[\s\S]*?;\n/gm,'').replace(/^export /gm,'');
const colorCalls={legacy:'renderer.render(scene,launchView)',scoped:'renderCoveredScreenWarmup(renderer,scene,launchView)'};
// Native cold-view submission also uses renderer.render(scene,view). Select
// only the software helper when constructing the legacy/scoped test variants.
const softwareViewStart=source=>{
 const anchor='async function submitSoftwareView(';
 assert.equal(source.split(anchor).length-1,1);
 return source.indexOf(anchor);
};
const colorSources=Object.fromEntries(Object.entries(colorCalls).map(([shape,call])=>{
 const start=softwareViewStart(warmup),software=warmup.slice(start);
 const softwareCall=/(?:renderer\.render\(scene,view\)|renderCoveredScreenWarmup\(renderer,scene,view\))/g;
 assert.equal([...software.matchAll(softwareCall)].length,1);
 return [shape,warmup.slice(0,start)
  .replace(/(?:renderer\.render\(scene,launchView\)|renderCoveredScreenWarmup\(renderer,scene,launchView\))/,call)
  +software.replace(softwareCall,call.replace('launchView','view'))];
}));

test('guarded transforms parse and preserve the completion window and native bridge policy',()=>{
 const candidates=[[warmup,instrumentWarmup],[main,instrumentMain],[programs,instrumentPrograms],
  [startupWork,instrumentStartupWork],[detroitAssets,instrumentDetroitAssets]];
 for(const [source,transform] of candidates){
  const result=transform(source);
  const syntax=spawnSync(process.execPath,['--check','--input-type=module'],{input:stripTypeScriptTypes(result,{mode:'transform'}),encoding:'utf8'});
  assert.equal(syntax.status,0,syntax.stderr);
  assert.throws(()=>transform(result),/already contains diagnostic/);
 }
 const result=instrumentWarmup(warmup);
 assert.equal(result.split('deadline=startedAt+3000').length-1,1);
 assert.match(result,/while\(performance\.now\(\)<deadline\)/);
 assert.match(result,/if\(remaining<=0\)break;\s*if\(complete\)return;/);
 const transformedMain=instrumentMain(main);
 assert.match(transformedMain,/const warmApproach=warmCrossing&&appleMetal;/);
 assert.equal(transformedMain.includes('forceBridge'),false);
 assert.throws(()=>instrumentWarmup(warmup.replace('deadline=startedAt+3000','deadline=startedAt+3001')),/anchor/);
 assert.throws(()=>instrumentMain(main.replace('const warmApproach=warmCrossing&&appleMetal;','const warmApproach=true;')),/anchor/);
 assert.throws(()=>instrumentStartupWork(startupWork.replace('export async function warmObjectTextures(','export async function changedTextureOwner(')),/anchor/);
 assert.throws(()=>instrumentDetroitAssets(detroitAssets.replace('await warmObjectTextures(renderer,stage,epoch);','await changedTextureUpload(renderer,stage,epoch);')),/anchor/);
 assert.equal(instrumentStartupWork(startupWork).split('renderer.initTexture(texture);').length,startupWork.split('renderer.initTexture(texture);').length);
 assert.match(instrumentDetroitAssets(detroitAssets),/labelTextureOwner\(renderer,stage,\{assetUrl:url,caller:"streamDetroitArt.load"\}\);\s*await warmObjectTextures\(renderer,stage,epoch\);/);
});

test('receipt and legacy diagnostic calls preserve metrics and reject ambiguous sources',()=>{
 const current="timed(metrics,'reflectionCpuMs',()=>reflect.call(entry));checkEntry(entry,receipt);";
 const original='reflect.call(entry);checkEntry(entry,receipt);';
 for(const sample of [original,current]){
  const tagged=instrumentPrograms(sample);
  assert.equal(tagged.split('explicitReflection').length,2);
  assert.equal(tagged.includes('reflectionCpuMs'),sample===current);
  assert.throws(()=>instrumentPrograms(sample+sample),/anchor/);
 }
 assert.throws(()=>instrumentPrograms(current+original),/anchor/);
 assert.throws(()=>instrumentPrograms(current.replace('reflect.call','changed.call')),/anchor/);
 const tagged=instrumentWarmup(warmup);
 assert.equal(tagged.includes('verifyWarmDrawPrograms(renderer,epoch,receipt.programs)'),warmup.includes('verifyWarmDrawPrograms(renderer,epoch,receipt.programs)'));
 assert.throws(()=>instrumentWarmup(warmup.replace('gate.submitted()','gate.changed()')),/anchor/);
});

test('legacy and scoped color observations parse without substituting either original render call',()=>{
 for(const [shape,source] of Object.entries(colorSources)){
  const result=instrumentWarmup(source),call=colorCalls[shape];
  assert.ok(result.includes('()=>'+call.replace('launchView)','launchView!)')),'observation must forward the selected original call');
  const softwareCall=call.replace('launchView','view')+';';
  assert.equal(source.slice(softwareViewStart(source)).split(softwareCall).length-1,1);
  assert.equal(result.slice(softwareViewStart(result)).split(softwareCall).length-1,1,'software draw must remain unmodified');
  const coldStart=warmup.indexOf('function submitNativeColdView(');
  const coldEnd=warmup.indexOf('\n// A private preparation camera',coldStart);
  if(coldStart!==-1){
   assert.ok(coldEnd>coldStart,'native cold-view boundary must be present');
   const cold=warmup.slice(coldStart,coldEnd);
   assert.equal(cold.split('renderer.render(scene,view);').length-1,1);
   assert.ok(source.includes(cold),'fixture must retain the exact native cold-view helper');
   assert.ok(result.includes(cold),'observer must retain the exact native cold-view helper');
  }
  const syntax=spawnSync(process.execPath,['--check','--input-type=module'],{input:stripTypeScriptTypes(result,{mode:'transform'}),encoding:'utf8'});
  assert.equal(syntax.status,0,syntax.stderr);
 }
});

test('color observation refuses missing, duplicate, mixed and malformed render anchors',()=>{
 for(const [shape,source] of Object.entries(colorSources)){
  const call=colorCalls[shape],anchor='else '+call+';',other=colorCalls[shape==='legacy'?'scoped':'legacy'];
  for(const changed of [
   source.replace(anchor,'else changedColorDraw(renderer,scene,launchView);'),
   source.replace(anchor,anchor+'\n'+anchor),
   source.replace(anchor,anchor+'\n'+call+';'),
   source.replace(anchor,anchor+'\nelse '+other+';'),
   source.replace(anchor,'else { '+call+'; }'),
  ])assert.throws(()=>instrumentWarmup(changed),/color preparation call|anchor must occur once/);
 }
});

function fixture(observed,scenario,source=warmup){
 let clock=0,polls=0,lost=false;
 const log=[],coveredScreenCalls=[],handles={program:{tag:'program'},sync:{tag:'sync'},texture:{tag:'texture'},buffer:{tag:'buffer'},framebuffer:{tag:'framebuffer'},renderbuffer:{tag:'renderbuffer'}};
 const encode=value=>value&&typeof value==='object'?(value.tag??(ArrayBuffer.isView(value)?'bytes:'+value.byteLength:'object')):value;
 class NativeGL{}
 const gl=new NativeGL();Object.assign(gl,{ALREADY_SIGNALED:1,TIMEOUT_EXPIRED:2,CONDITION_SATISFIED:3,SYNC_GPU_COMMANDS_COMPLETE:4,LINK_STATUS:5,RENDERER:6});
 const methods={
  isContextLost(){return lost;},
  getExtension(name){return name==='KHR_parallel_shader_compile'?{COMPLETION_STATUS_KHR:7}:null;},
  getProgramParameter(){return true;},getActiveUniform(){if(scenario==='reflection-error')throw Error('original reflection failed');return null;},
  fenceSync(){return handles.sync;},flush(){},deleteSync(){},
  clientWaitSync(_sync,flags,timeout){assert.equal(flags,0);assert.equal(timeout,0);polls++;
   if(scenario==='late'){clock+=3100;return 1;}
   if(scenario==='timeout'){clock+=3001;return 2;}
   return polls===1?2:1;
  },
  activeTexture(){},bindTexture(){},generateMipmap(){},bindBuffer(){},bufferSubData(){},useProgram(){},
  createFramebuffer(){return handles.framebuffer;},bindFramebuffer(){},deleteFramebuffer(){},
  createRenderbuffer(){return handles.renderbuffer;},bindRenderbuffer(){},deleteRenderbuffer(){},
  renderbufferStorage(){},renderbufferStorageMultisample(){},framebufferTexture2D(){},framebufferTextureLayer(){},
  framebufferRenderbuffer(){if(scenario==='scratch-bind-error')throw Error('original target bind failed');},
  texImage2D(){},texImage3D(){},texSubImage3D(){},compressedTexImage2D(){},compressedTexSubImage2D(){},
  texSubImage2D(){if(scenario==='texture-error')throw Error('original texture upload failed');return 91;},
  drawElements(){if(scenario==='draw-error')throw Error('original draw failed');},
  getParameter(){return 'ANGLE (Apple, ANGLE Metal Renderer: Apple Test device, Unspecified Version)';},
 };
 for(const [name,fn] of Object.entries(methods))Object.defineProperty(NativeGL.prototype,name,{configurable:true,writable:true,value:function(...args){log.push([name,...args.map(encode)]);return fn.apply(this,args);}});
 class Vector3{constructor(x=0,y=0,z=0){this.x=x;this.y=y;this.z=z;}set(x,y,z){this.x=x;this.y=y;this.z=z;return this;}add(v){this.x+=v.x;this.y+=v.y;this.z+=v.z;return this;}sub(v){this.x-=v.x;this.y-=v.y;this.z-=v.z;return this;}toArray(){return [this.x,this.y,this.z];}}
 class Vector4{constructor(x=0,y=0,z=0,w=0){Object.assign(this,{x,y,z,w});}copy(v){Object.assign(this,v);return this;}set(x,y,z,w){Object.assign(this,{x,y,z,w});return this;}toArray(){return [this.x,this.y,this.z,this.w];}}
 class OrthographicCamera{constructor(){this.position=new Vector3();this.layers={mask:1,test:()=>true};}lookAt(){}}
 class WebGLRenderTarget{constructor(width,height){this.width=width;this.height=height;this.samples=0;this.texture={name:'scratch'};}dispose(){log.push(['dispose-target']);}}
 const epoch=new AbortController().signal;
 class GpuFrameGate{
  constructor(gl){this.gl=gl;}
  submitted(){if(this.gl.isContextLost())return false;this.sync=this.gl.fenceSync(4,0);this.gl.flush();return true;}
  ready(){if(this.gl.isContextLost())return false;const result=this.gl.clientWaitSync(this.sync,0,0);if(result===2)return false;this.gl.deleteSync(this.sync);this.sync=null;return true;}
  clear(){if(this.sync)this.gl.deleteSync(this.sync);this.sync=null;}
  forgetLostContext(){this.sync=null;}
 }
 const context={console,WeakMap,WeakSet,Map,Set,AbortController,ArrayBuffer,Float32Array,Error,JSON,Reflect,
  performance:{now:()=>clock},setTimeout:(fn,delay)=>{clock+=delay;fn();},
  WebGL2RenderingContext:NativeGL,OrthographicCamera,Vector3,Vector4,WebGLRenderTarget,GpuFrameGate,
  // The synthetic orthographic view has no queued patrol. Real camera staging
  // is exercised by stagePatrol.test.ts after dependencies are installed.
  takePatrolDraw:()=>undefined,
  // No berth policy is installed in this dependency-free fixture. Its real
  // Three.js ownership and lamp selection are covered by berthLampView.test.ts.
  renderCoveredScreenWarmup:(renderer,scene,view)=>{coveredScreenCalls.push([renderer,scene,view]);return renderer.render(scene,view);},
  preparationEpoch:()=>epoch,assertPreparationEpoch:()=>{if(epoch.aborted)throw Error('epoch lost');},yieldStartupTask:()=>Promise.resolve()};
 context.window=context;vm.createContext(context);
 if(observed)vm.runInContext(probe,context);
 vm.runInContext('{'+executable(observed?instrumentPrograms(programs):programs)+'\nglobalThis.verifyWarmDrawPrograms=verifyWarmDrawPrograms;}',context);
 vm.runInContext('{'+executable(observed?instrumentWarmup(source):source)+'\nglobalThis.warmRideShadows=warmRideShadows;globalThis.primeMetalPipelines=primeMetalPipelines;}',context);
 vm.runInContext('{'+executable(observed?instrumentStartupWork(startupWork):startupWork)+'\nglobalThis.warmObjectTextures=warmObjectTextures;}',context);
 const rider={id:1,type:'Group',name:'rider',visible:false,position:new Vector3(),traverse(fn){fn(this);}};
 const lamp={id:2,type:'DirectionalLight',name:'sun',isDirectionalLight:true,castShadow:true,visible:true,intensity:1,
  position:new Vector3(4,6,9),target:{position:new Vector3(3,0,5)},shadow:{autoUpdate:false},layers:{mask:1,test:()=>true}};
 const scene={id:3,type:'Scene',name:'world',visible:true,children:[rider,lamp],traverse(fn){fn(this);fn(rider);fn(lamp);}};
 rider.parent=scene;lamp.parent=scene;
 const view=new OrthographicCamera(),geometry={id:4,drawRange:{start:0,count:12},setDrawRange(start,count){this.drawRange={start,count};}};
 const material={id:5,type:'MeshBasicMaterial',name:'sample',transparent:false,side:0};
 const boneTexture={image:{data:new Float32Array(8),width:2,height:1},version:1};
 const object={id:6,type:'SkinnedMesh',name:'draw',parent:scene,isSkinnedMesh:true,skeleton:{boneTexture}};
 const properties=new WeakMap([[material,{}]]);
 let target=null,scissor=new Vector4(2,3,640,480),scissorEnabled=false;
 const renderer={shadowMap:{enabled:true,needsUpdate:false},properties:{has:value=>properties.has(value),get:value=>properties.get(value)},info:{programs:[{program:handles.program,getUniforms(){gl.getActiveUniform(handles.program,0);return {};}}]},
  getContext:()=>gl,getRenderTarget:()=>target,getActiveCubeFace:()=>0,getActiveMipmapLevel:()=>0,
  setRenderTarget(next){target=next;log.push(['target',next?'scratch':'screen']);
   if(next){
    const framebuffer=gl.createFramebuffer(),renderbuffer=gl.createRenderbuffer();
    gl.bindFramebuffer(36160,framebuffer);gl.framebufferTexture2D(36160,36064,3553,handles.texture,0);
    gl.bindRenderbuffer(36161,renderbuffer);gl.renderbufferStorage(36161,33189,next.width,next.height);
    gl.framebufferRenderbuffer(36160,36096,36161,renderbuffer);
   }
  },
  getScissor:value=>value.copy(scissor),getScissorTest:()=>scissorEnabled,
  setScissor(x,y,z,w){if(typeof x==='number')scissor.set(x,y,z,w);else scissor.copy(x);},setScissorTest(value){scissorEnabled=value;},
  initTexture(texture,...extra){
   log.push(['initTexture',this===renderer?'renderer':'other',encode(texture),...extra.map(encode)]);
   gl.activeTexture(33984);gl.bindTexture(3553,handles.texture);
   gl.texSubImage2D(3553,0,0,0,6408,5121,texture.image);
   return texture.receipt;
  },
  renderBufferDirect(_view,_scene,geometry){
   gl.texSubImage2D(3553,0,0,0,2,1,6408,5126,boneTexture.image.data);
   properties.set(boneTexture,{__webglTexture:handles.texture,__version:boneTexture.version});
   gl.drawElements(4,geometry.drawRange.count,1,0);
  },
  render(active,camera){
   log.push(['render',target?'depth':'screen',camera===view?'launch':'scratch']);
   gl.activeTexture(33984);gl.bindTexture(3553,handles.texture);gl.bindTexture(3553,handles.texture);gl.generateMipmap(3553);
   gl.bindBuffer(34962,handles.buffer);gl.bufferSubData(34962,0,new Float32Array([1,2]));
   this.renderBufferDirect(camera,target?null:active,geometry,material,object,null);
   if(scenario==='context-loss'&&!target)lost=true;
  },
 };
 const originalDirect=renderer.renderBufferDirect,originalRender=renderer.render,originalInit=Object.getOwnPropertyDescriptor(renderer,'initTexture');
 return {context,log,coveredScreenCalls,renderer,rider,scene,view,gl,handles,object,properties,run:(softwareStartup=false)=>context.warmRideShadows(renderer,scene,rider,209.8698,369.5784,view,false,false,softwareStartup),
  restored:()=>{assert.equal(renderer.renderBufferDirect,originalDirect);assert.equal(renderer.render,originalRender);assert.deepEqual(Object.getOwnPropertyDescriptor(renderer,'initTexture'),originalInit);assert.equal(rider.visible,false);assert.equal(lamp.shadow.autoUpdate,false);assert.equal(target,null);assert.equal(scissorEnabled,false);assert.deepEqual(scissor.toArray(),[2,3,640,480]);}};
}

for(const [shape,source] of Object.entries(colorSources))for(const scenario of ['success','timeout','late','draw-error','reflection-error','context-loss'])test(`diagnostic preserves exact original GL calls and outcome: ${shape} ${scenario}`,async()=>{
 const baseline=fixture(false,scenario,source),observed=fixture(true,scenario,source);
 const outcome=async fixture=>{try{await fixture.run();return 'complete';}catch(error){return error.message;}};
 assert.equal(await outcome(observed),await outcome(baseline));
 assert.deepEqual(observed.log,baseline.log,'observer inserted, omitted, or reordered an original operation');
 baseline.restored();observed.restored();
 const snapshot=observed.context.__belleWarmupProbe.snapshot();assert.equal(snapshot.releaseAcceptance,false);assert.deepEqual([...snapshot.errors],[]);
 assert.equal(snapshot.records.length,1);assert.equal(snapshot.active,false);
 if(['timeout','late'].includes(scenario)){
  const fence=snapshot.records[0].fences[0];assert.equal(fence.deadlineMs-fence.startedMs,3000);assert.ok(fence.finishedMs>fence.deadlineMs);
 }
 if(scenario==='success'){
  assert.deepEqual(observed.log.filter(([name])=>name==='render'||name==='fenceSync').map(([name,stage])=>name==='render'?stage:name),['depth','screen','fenceSync'],'native depth and color retain one final completion fence');
  assert.equal(snapshot.records[0].fences.length,1);
  const row=snapshot.records[0];assert.equal(row.bindingRequests.bindTexture.sameObservedRequest,3);
  assert.equal(Object.values(row.bufferUploads).reduce((sum,value)=>sum+value.requestedBytes,0),16);
  const uploads=Object.values(row.textureUploads),palettes=Object.values(row.bonePalettes);
  assert.equal(uploads.reduce((sum,value)=>sum+value.calls,0),2);
  assert.equal(uploads.reduce((sum,value)=>sum+value.sourceBytes,0),64);
  assert.equal(palettes.length,1);assert.equal(palettes[0].gpuHandleObserved,true);
  assert.ok(uploads.every(value=>value.texture===palettes[0].gpuTexture&&value.observedBindingRequest));
  assert.equal(palettes[0].lastUploadedVersion,1);
  assert.equal(Object.values(palettes[0].objects).reduce((a,b)=>a+b,0),2);
  assert.ok(Object.values(row.targets).some(value=>value.states[0].width===1&&value.states[0].height===1&&value.states[0].samples===0));
  assert.ok(row.operationTail.some(value=>value.name==='renderBufferDirect'&&value.materialSide===0));
  assert.ok(row.phases.explicitReflection.count);assert.ok(row.phases.depthPreparationRender.count);
  assert.equal(row.phases.scratchTargetCreate.count,1);assert.equal(row.phases.scratchTargetBind.count,1);
  assert.ok(row.phases.scissoredScreenRender.count);assert.ok(row.phases.restoreRenderTarget.count);assert.ok(row.phases.disposeScratchTarget.count);
  const before=observed.log.length;const backend=observed.context.__belleWarmupProbe.backendAfterCapture();assert.match(backend.renderer,/Metal/);
  assert.ok(observed.log.length>before,'identity is explicitly queried only after capture');
 }
});

test('legacy and scoped software preparation retain every original GL call and covered draw argument',async()=>{
 for(const [shape,source] of Object.entries(colorSources))for(const shadowEnabled of [true,false]){
  const baseline=fixture(false,'success',source),observed=fixture(true,'success',source);
  // The software-only before-depth gate is required only when a shadow pass
  // exists. This fixture submits exactly one depth sample, so no depth slice
  // fence is needed. The original pre-color and final fences remain mandatory.
  for(const f of [baseline,observed])f.renderer.shadowMap.enabled=shadowEnabled;
  await baseline.run(true);await observed.run(true);
  assert.deepEqual(observed.log,baseline.log,'software observation must not insert, omit or reorder native operations');
  const expected=shadowEnabled?['fenceSync','depth','fenceSync','screen','fenceSync']:['fenceSync','screen','fenceSync'];
  const ordered=observed.log.filter(([name])=>name==='render'||name==='fenceSync').map(([name,stage])=>name==='render'?stage:name);
  assert.deepEqual(ordered,expected,'retire selector work before depth only when needed; retain pre-color and final fences in order');
  assert.equal(observed.log.filter(([name])=>name==='fenceSync').length,shadowEnabled?3:2);
  for(const f of [baseline,observed]){
   assert.equal(f.coveredScreenCalls.length,shape==='scoped'?1:0);
   for(const args of f.coveredScreenCalls)assert.deepEqual(args,[f.renderer,f.scene,f.view]);
   f.restored();
  }
  const snapshot=observed.context.__belleWarmupProbe.snapshot();
  assert.deepEqual([...snapshot.errors],[]);assert.equal(snapshot.records.length,1);
  assert.equal(snapshot.records[0].fences.length,shadowEnabled?3:2);
  for(const fence of snapshot.records[0].fences)assert.equal(fence.deadlineMs-fence.startedMs,3000);
 }
});

for(const scenario of ['timeout','late'])test('software pre-depth gate rejects '+scenario+' before any draw',async()=>{
 for(const source of Object.values(colorSources)){
  const baseline=fixture(false,scenario,source),observed=fixture(true,scenario,source);
  await assert.rejects(baseline.run(true),/Graphics warmup GPU completion timed out/);
  await assert.rejects(observed.run(true),/Graphics warmup GPU completion timed out/);
  assert.deepEqual(observed.log,baseline.log,'observation must preserve failed software preparation');
  assert.equal(observed.log.filter(([name])=>name==='render'||name==='drawElements').length,0);
  assert.equal(observed.log.filter(([name])=>name==='fenceSync').length,1);
  for(const f of [baseline,observed])f.restored();
  const snapshot=observed.context.__belleWarmupProbe.snapshot();
  assert.deepEqual([...snapshot.errors],[]);assert.equal(snapshot.records.length,1);
  assert.equal(snapshot.records[0].fences.length,1);
  const row=snapshot.records[0],fence=row.fences[0];
  assert.equal(fence.deadlineMs-fence.startedMs,3000);
  assert.ok(fence.finishedMs>fence.deadlineMs);
  assert.equal(row.phases.scratchTargetCreate.count,1);
  assert.equal(row.phases.scratchTargetBind.count,1);
  const operations=['createFramebuffer','createRenderbuffer','bindFramebuffer','framebufferTexture2D','bindRenderbuffer','renderbufferStorage','framebufferRenderbuffer'];
  for(const name of operations)assert.equal(row.gl['scratchTargetBind/'+name].count,1);
  const tail=row.operationTail.filter(item=>item.phase==='scratchTargetBind');
  assert.deepEqual(Array.from(tail,item=>item.name),operations);
  assert.ok(tail.every(item=>item.returned&&item.endMs<=fence.startedMs));
  assert.deepEqual(Array.from(tail.find(item=>item.name==='renderbufferStorage').args),[36161,33189,1,1]);
 }
});

test('texture uploads retain bindings and source-byte aggregates after the operation tail is evicted',async()=>{
 const baseline=fixture(false,'success'),observed=fixture(true,'success');
 const sequence=f=>{
  f.gl.activeTexture(33984);f.gl.bindTexture(3553,f.handles.texture);
  for(let i=0;i<300;i++)f.gl.texSubImage2D(3553,0,0,0,1,1,6408,5126,new Float32Array(8),4);
 };
 sequence(baseline);
 await observed.context.__belleWarmupProbe.capture([observed.renderer,observed.scene,observed.rider,0,0,observed.view],async()=>sequence(observed),'view');
 assert.deepEqual(observed.log,baseline.log,'texture observations must not add, omit or reorder GL calls');
 const row=observed.context.__belleWarmupProbe.snapshot().records[0],uploads=Object.values(row.textureUploads);
 assert.equal(row.operationTail.length,256);assert.equal(row.droppedOperationTail,46);
 assert.equal(uploads.length,1);assert.equal(uploads[0].calls,300);assert.equal(uploads[0].returnedCalls,300);
 assert.equal(uploads[0].sourceBytes,300*16);assert.equal(uploads[0].unknownSourceSizeCalls,0);
 assert.equal(uploads[0].observedBindingRequest,true);assert.notEqual(uploads[0].texture,null);
 assert.equal(observed.log.some(([name])=>/getParameter|getError|readPixels/.test(name)),false);
});

test('texture observations normalize cube faces and keep unknown bindings and source sizes unknown',async()=>{
 const f=fixture(true,'success'),probe=f.context.__belleWarmupProbe;
 await probe.capture([f.renderer,f.scene,f.rider,0,0,f.view],async()=>{
  f.gl.texSubImage2D(3553,0,0,0,1,1,6408,5126,new Float32Array(4)); // no unit or binding
  f.gl.bindTexture(3553,f.handles.texture);
  f.gl.texSubImage2D(3553,0,0,0,1,1,6408,5126,new Float32Array(4)); // unit still unknown
  f.gl.activeTexture(33984);f.gl.bindTexture(34067,f.handles.texture);
  f.gl.texImage2D(34069,0,6408,1,1,0,6408,5126,new Float32Array(4));
  f.gl.texSubImage2D(34074,0,0,0,1,1,6408,5126,new Float32Array(4));
  f.gl.texSubImage2D(12345,0,0,0,1,1,6408,5126,new Float32Array(4));
  f.gl.activeTexture(33985); // no binding for this unit
  f.gl.texSubImage2D(3553,0,0,0,1,1,6408,5126,new Float32Array(4));
  f.gl.bindTexture(3553,f.handles.texture);
  f.gl.texImage2D(3553,0,6408,1,1,0,6408,5126,null);
  f.gl.texImage2D(3553,0,6408,6408,5121,{width:1,height:1}); // DOM source
  f.gl.texSubImage2D(3553,0,0,0,1,1,6408,5126,0); // PBO offset
  f.gl.texSubImage2D(3553,0,0,0,1,1,6408,5126,new Float32Array(4),20); // invalid offset
 },'view');
 const row=probe.snapshot().records[0],uploads=Object.values(row.textureUploads);
 assert.equal(uploads.filter(value=>!value.observedBindingRequest).reduce((sum,value)=>sum+value.calls,0),4);
 assert.ok(uploads.filter(value=>!value.observedBindingRequest).every(value=>value.texture===null));
 const cube=uploads.filter(value=>value.key==='texture:33984:34067');
 assert.equal(cube.length,2);assert.equal(cube[0].texture,cube[1].texture);assert.notEqual(cube[0].texture,null);
 assert.equal(uploads.reduce((sum,value)=>sum+value.unknownSourceSizeCalls,0),4);
 assert.equal(row.textureUploadEvents.filter(value=>!value.binding.observedBindingRequest).length,4);
 assert.ok(row.textureUploadEvents.filter(value=>!value.binding.observedBindingRequest).every(value=>value.binding.handle===null));
 assert.ok(row.textureUploadEvents.filter(value=>value.binding.key==='texture:33984:34067').every(value=>value.binding.handle===cube[0].texture));
 assert.deepEqual([...probe.snapshot().errors],[]);
});

test('bone associations use only existing JS receipts after completed draws',async()=>{
 const failed=fixture(true,'draw-error');await assert.rejects(failed.run(),/original draw failed/);
 assert.equal(Object.keys(failed.context.__belleWarmupProbe.snapshot().records[0].bonePalettes).length,0);
 const f=fixture(true,'success'),probe=f.context.__belleWarmupProbe;
 const draw=f.renderer.renderBufferDirect;
 f.renderer.renderBufferDirect=function(...args){draw.apply(this,args);f.properties.delete(f.object.skeleton.boneTexture);};
 let missingReads=0;const get=f.renderer.properties.get;
 f.renderer.properties.get=value=>{if(value===f.object.skeleton.boneTexture)missingReads++;return get(value);};
 await f.run();
 const palettes=Object.values(probe.snapshot().records[0].bonePalettes);
 assert.equal(missingReads,0,'observation must not initialize missing texture properties');
 assert.equal(palettes.length,1);assert.equal(palettes[0].gpuHandleObserved,false);assert.equal(palettes[0].gpuTexture,null);
 assert.deepEqual([...probe.snapshot().errors],[]);
});

test('3D and compressed texture payload offsets preserve original calls and available source sizes',async()=>{
 const baseline=fixture(false,'success'),observed=fixture(true,'success');
 const sequence=f=>{
  f.gl.activeTexture(33984);f.gl.bindTexture(32879,f.handles.texture);
  f.gl.texImage3D(32879,0,34836,1,1,1,0,6408,5126,new Float32Array(8),4);
  f.gl.texSubImage3D(32879,0,0,0,0,1,1,1,6408,5126,new Float32Array(8),4);
  f.gl.bindTexture(34067,f.handles.texture);
  f.gl.compressedTexImage2D(34069,0,33776,4,4,0,new Uint8Array(16),4,8);
  f.gl.compressedTexSubImage2D(34069,0,0,0,4,4,33776,new Uint8Array(16),4,0);
 };
 sequence(baseline);
 await observed.context.__belleWarmupProbe.capture([observed.renderer,observed.scene,observed.rider,0,0,observed.view],async()=>sequence(observed),'view');
 assert.deepEqual(observed.log,baseline.log);
 const uploads=Object.values(observed.context.__belleWarmupProbe.snapshot().records[0].textureUploads);
 assert.equal(uploads.length,4);assert.deepEqual(uploads.map(row=>row.sourceBytes),[16,16,8,12]);
 assert.ok(uploads.every(row=>row.observedBindingRequest&&row.calls===1&&row.unknownSourceSizeCalls===0));
});

test('both original scratch-view and proposed launch-view depth paths have unchanged observed operation sequences',async()=>{
 for(const decision of ['camera','launchView??camera']){
  const source=warmup.replace(/renderer\.render\(scene,(?:launchView\?\?)?camera\);/,'renderer.render(scene,'+decision+');');
  const baseline=fixture(false,'success',source),observed=fixture(true,'success',source);
  await baseline.run();await observed.run();assert.deepEqual(observed.log,baseline.log);
 }
});

test('outer view includes queued world work, nests one warm draw and isolates other contexts',async()=>{
 const f=fixture(true,'success'),probe=f.context.__belleWarmupProbe;
 const other=new f.context.WebGL2RenderingContext();
 await probe.capture([f.renderer,f.scene,f.rider,209.8698,369.5784,f.view,false,false],async()=>{
  assert.equal(probe.backendAfterCapture().unavailable,'capture-active');
  probe.measure('viewSelectionAndReflection',()=>{other.flush();f.gl.flush();},f.view);
  await f.run();
 },'view');
 const snapshot=probe.snapshot();assert.equal(snapshot.records.length,1);
 assert.equal(snapshot.records[0].gl['viewSelectionAndReflection/flush'].count,1);
 assert.equal(snapshot.records[0].phases.warmDraw.count,1);f.restored();
});

test('bounded operation tail retains aggregate counts and reports discarded observations',async()=>{
 const f=fixture(true,'success'),probe=f.context.__belleWarmupProbe;
 await probe.capture([f.renderer,f.scene,f.rider,0,0,f.view],async()=>{for(let i=0;i<300;i++)f.gl.flush();},'view');
 const row=probe.snapshot().records[0];assert.equal(row.operationTail.length,256);assert.equal(row.droppedOperationTail,44);
 assert.equal(row.gl['prepareView/flush'].count,300);
});

test('concurrent captures explicitly invalidate observer integrity',async()=>{
 const f=fixture(true,'success'),probe=f.context.__belleWarmupProbe;
 await assert.rejects(probe.capture([f.renderer,f.scene,f.rider,0,0,f.view],async()=>{
  await probe.capture([f.renderer,f.scene,f.rider,1,1,f.view],async()=>{},'view');
 },'view'),/Concurrent diagnostic/);
 const snapshot=probe.snapshot();assert.equal(snapshot.active,false);assert.equal(snapshot.errors.length,1);f.restored();
});

test('capture inventory exhaustion explicitly invalidates observer integrity',async()=>{
 const f=fixture(true,'success'),probe=f.context.__belleWarmupProbe;
 for(let i=0;i<64;i++)await probe.capture([f.renderer,f.scene,f.rider,0,0,f.view],async()=>{},'view');
 await assert.rejects(probe.capture([f.renderer,f.scene,f.rider,0,0,f.view],async()=>{},'view'),/inventory limit/);
 const snapshot=probe.snapshot();assert.equal(snapshot.active,false);assert.equal(snapshot.errors.length,1);assert.equal(snapshot.records.length,64);f.restored();
});

function texturePack(name,index){
 const texture={tag:'texture-'+name,isTexture:true,uuid:'uuid-'+name,name:name+' atlas',version:3,
  image:{tag:'image-'+name,nodeName:'IMG',width:2048,height:1024,naturalWidth:2048,naturalHeight:1024,src:'blob:'+name},
  source:{},receipt:{tag:'receipt-'+name},addEventListener(){}};
 const material={id:index+1,name:name+' material',map:texture,uniforms:{repeat:{value:[texture]}}};
 const root={id:index,type:'Group',name,visible:true,traverse(fn){fn(this);fn(mesh);}};
 const mesh={id:index+2,type:'Mesh',name:name+' mesh',parent:root,material};
 return {root,mesh,texture,assetUrl:'/assets/'+name+'.glb'};
}

test('one capture retains separate owner events and passive palette aggregates without changing GL calls',async()=>{
 const baseline=fixture(false,'success'),observed=fixture(true,'success');
 const run=async f=>{
  const pack=texturePack('mixed-receipts',500),probe=f.context.__belleWarmupProbe;
  probe?.labelTextureOwner(f.renderer,pack.root,{assetUrl:pack.assetUrl,caller:'streamDetroitArt.load'});
  const work=async()=>{await f.context.warmObjectTextures(f.renderer,pack.root);await f.run();};
  if(probe)await probe.capture([f.renderer,f.scene,f.rider,209.8698,369.5784,f.view],work,'view');else await work();
 };
 await run(baseline);await run(observed);assert.deepEqual(observed.log,baseline.log);baseline.restored();observed.restored();
 const snapshot=observed.context.__belleWarmupProbe.snapshot(),row=snapshot.records[0];
 assert.deepEqual([...snapshot.errors],[]);
 assert.equal(Array.isArray(row.textureUploads),false);assert.equal(Array.isArray(row.textureUploadEvents),true);
 assert.deepEqual([...row.textureUploadEvents.map(event=>event.attribution)],['initTexture','unattributed','unattributed']);
 assert.equal(row.textureInventory[row.textureUploadEvents[0].texture].uuid,'uuid-mixed-receipts');
 const uploads=Object.values(row.textureUploads),palettes=Object.values(row.bonePalettes);
 assert.equal(uploads.reduce((sum,value)=>sum+value.calls,0),3);
 assert.equal(uploads.reduce((sum,value)=>sum+value.sourceBytes,0),64);
 assert.equal(uploads.reduce((sum,value)=>sum+value.unknownSourceSizeCalls,0),1);
 assert.equal(palettes.length,1);assert.ok(palettes[0].gpuHandleObserved);
 assert.ok(row.textureUploadEvents.every(event=>event.binding.handle===palettes[0].gpuTexture));
 assert.equal(row.textureUploadEvents[0].sourceBytes,null);
 assert.deepEqual([...row.textureUploadEvents.slice(1).map(event=>event.sourceBytes)],[32,32]);
});

for(const scenario of ['success','texture-error'])test(`texture attribution preserves upload calls, returns, errors and unattached owners: ${scenario}`,async()=>{
 const baseline=fixture(false,scenario),observed=fixture(true,scenario);
 const run=async f=>{
  const packs=[texturePack('street-at-sunset',100),texturePack('detroit-scenery',200)],probe=f.context.__belleWarmupProbe;
  // Both stages exist outside the scene. Interleaved registration must retain
  // each texture's own pack, rather than an ambient asynchronous owner.
  for(const pack of packs)probe?.labelTextureOwner(f.renderer,pack.root,{assetUrl:pack.assetUrl,caller:'streamDetroitArt.load'});
  const work=async()=>{
   probe?.fenceWindow(3000);const sync=f.gl.fenceSync(4,0);f.gl.flush();
   for(const pack of packs)assert.equal(await f.context.warmObjectTextures(f.renderer,pack.root),1);
   assert.equal(f.renderer.initTexture(packs[0].texture,'forward-extra'),packs[0].texture.receipt);
   // Raw GL uploads remain explicitly unattributed, even after an owned call.
   assert.equal(f.gl.texSubImage2D(3553,0,0,0,6408,5121,{tag:'unowned-image',width:1,height:1}),91);
   f.gl.clientWaitSync(sync,0,0);f.gl.deleteSync(sync);
  };
  try{if(probe)await probe.capture([f.renderer,f.scene,f.rider,0,0,f.view],()=>probe.measureAsync('warmDraw',work),'view');else await work();return 'complete';}
  catch(error){return error.message;}
 };
 const expected=await run(baseline);assert.equal(expected,scenario==='success'?'complete':'original texture upload failed');
 assert.equal(await run(observed),expected);assert.deepEqual(observed.log,baseline.log);
 baseline.restored();observed.restored();
 const snapshot=observed.context.__belleWarmupProbe.snapshot(),row=snapshot.records[0];assert.deepEqual([...snapshot.errors],[]);
 assert.equal(row.textureUploadEvents[0].attribution,'initTexture');assert.equal(row.textureUploadEvents[0].phase,'warmDraw');
 assert.equal(row.textureUploadEvents[0].returned,scenario==='success');
 const first=row.textureInventory[row.textureUploadEvents[0].texture];assert.equal(first.uuid,'uuid-street-at-sunset');
 assert.equal(first.name.value,'street-at-sunset atlas');assert.equal(first.image.width,2048);assert.equal(first.image.height,1024);
 assert.equal(first.owners[0].root.assetUrl.value,'/assets/street-at-sunset.glb');assert.equal(first.owners[0].root.caller.value,'streamDetroitArt.load');
 assert.equal(first.owners[0].slot,'map');assert.equal(first.owners[1].slot,'uniforms.repeat[0]');
 assert.match(first.owners[0].objectPath.value,/street-at-sunset mesh/);assert.match(row.textureInitializations[0].caller,/warmTextureList/);
 assert.equal(row.textureInitializations[0].returned,scenario==='success');
 if(scenario==='success'){
  assert.equal(row.textureUploadEvents.length,4);assert.equal(row.textureUploadEvents.at(-1).attribution,'unattributed');
  assert.equal(row.textureUploadEvents.at(-1).texture,null);assert.equal(row.textureUploadEvents.at(-1).initialization,null);
  assert.equal(row.textureInventory[row.textureUploadEvents[1].texture].owners[0].root.assetUrl.value,'/assets/detroit-scenery.glb');
  assert.equal(row.textureUploadEvents[2].texture,row.textureUploadEvents[0].texture);assert.equal(row.textureInitializations[2].version,3);
 }
});

test('failed CPU texture metadata never suppresses the original upload or changes restoration',async()=>{
 const baseline=fixture(false,'success'),observed=fixture(true,'success');
 const run=async f=>{
  const texture=texturePack('metadata-error',300).texture;
  Object.defineProperty(texture,'name',{get(){throw Error('CPU texture name unavailable');}});
  const work=async()=>assert.equal(f.renderer.initTexture(texture),texture.receipt);
  if(f.context.__belleWarmupProbe)await f.context.__belleWarmupProbe.capture([f.renderer,f.scene,f.rider,0,0,f.view],work,'view');else await work();
 };
 await run(baseline);await run(observed);assert.deepEqual(observed.log,baseline.log);baseline.restored();observed.restored();
 const snapshot=observed.context.__belleWarmupProbe.snapshot();assert.equal(snapshot.active,false);
 assert.match(snapshot.errors[0],/CPU texture name unavailable/);assert.equal(snapshot.records[0].textureUploadEvents[0].attribution,'unattributed');
});

test('late pack labels never backfill an earlier upload or leak into a nested unattached root',async()=>{
 const f=fixture(true,'success'),probe=f.context.__belleWarmupProbe;
 const outer=texturePack('outer',300),nested=texturePack('nested',400);
 probe.labelTextureOwner(f.renderer,outer.root,{assetUrl:outer.assetUrl,caller:'streamDetroitArt.load'});
 await probe.capture([f.renderer,f.scene,f.rider,0,0,f.view],async()=>{
  await f.context.warmObjectTextures(f.renderer,nested.root);
  probe.labelTextureOwner(f.renderer,nested.root,{assetUrl:'/assets/later-proof.glb',caller:'later-registration'});
  probe.registerTextureOwners(f.renderer,nested.root);
  f.renderer.initTexture(nested.texture);
  await f.context.warmObjectTextures(f.renderer,outer.root);
 },'view');
 const snapshot=probe.snapshot(),row=snapshot.records[0];assert.deepEqual([...snapshot.errors],[]);f.restored();
 const earlier=row.textureInventory[row.textureUploadEvents[0].texture];
 assert.equal(earlier.owners[0].root.assetUrl,null);assert.equal(earlier.owners[0].root.caller,null);
 assert.equal(earlier.owners.some(owner=>owner.root.assetUrl!==null),false);
 assert.equal(row.textureUploadEvents[1].texture,row.textureUploadEvents[0].texture);
 assert.equal(row.textureInventory[row.textureUploadEvents[2].texture].owners[0].root.assetUrl.value,outer.assetUrl);
});

test('texture inventories are bounded without changing or dropping any native upload',async()=>{
 const baseline=fixture(false,'success'),observed=fixture(true,'success');
 const run=async f=>{
  const work=async()=>{for(let i=0;i<300;i++)f.renderer.initTexture(texturePack('bounded-'+i,400+i*3).texture);};
  if(f.context.__belleWarmupProbe)await f.context.__belleWarmupProbe.capture([f.renderer,f.scene,f.rider,0,0,f.view],work,'view');else await work();
 };
 await run(baseline);await run(observed);assert.deepEqual(observed.log,baseline.log);baseline.restored();observed.restored();
 const snapshot=observed.context.__belleWarmupProbe.snapshot(),row=snapshot.records[0];assert.deepEqual([...snapshot.errors],[]);
 assert.equal(Object.keys(row.textureInventory).length,256);assert.equal(row.droppedTextureInventory,44);
 assert.equal(row.textureInitializations.length,256);assert.equal(row.droppedTextureInitializations,44);
 assert.equal(row.textureUploadEvents.length,256);assert.equal(row.droppedTextureUploadEvents,44);assert.equal(row.gl['prepareView/texSubImage2D'].count,300);
});


function earlyBridgeBlock(source){
 const begin=" if(appleMetal&&!softwareStartup){\n  status('Preparing bridge materials');";
 const end='\n const riverWarmupStarted=performance.now();';
 assert.equal(source.split(begin).length,2);assert.equal(source.split(end).length,2);
 const landmark=source.indexOf(begin),after=source.indexOf(end,landmark);
 assert.ok(after>landmark);
 return source.slice(landmark,after);
}

test('early bridge preparation observer recognizes native and baseline shapes; inverse digest is exact',()=>{
 const original=earlyBridgeBlock(main),observed=earlyBridgeBlock(instrumentBridgePrepass(main));
 const unwrapped=observed
  .replace('   return warmupDiagnostic.capture([renderer,scene,hero.root,x,z,bridgeView,false,false],async()=>{\n','')
  .replace('warmupDiagnostic.measure("bridgeSelectionAndReflection",()=>world.update(clock,x,z,bridgeView,false,false),bridgeView)','world.update(clock,x,z,bridgeView,false,false)')
  .replace('warmupDiagnostic.measureAsync("bridgePatrolPreload",()=>preloadBridgePatrol(scene,clock))','preloadBridgePatrol(scene,clock)')
  .replace('warmupDiagnostic.measure("bridgePatrolStage",()=>stagePatrolForView(patrol,bridgeView))','stagePatrolForView(patrol,bridgeView)')
  .replace('warmupDiagnostic.measure("bridgeCyclistStage",()=>stageBridgeUnicyclist(scene,x,z,heading))','stageBridgeUnicyclist(scene,x,z,heading)')
  .replace('warmupDiagnostic.measure("bridgePipelinePrime",()=>primeMetalPipelines(renderer,scene,bridgeView),bridgeView)','primeMetalPipelines(renderer,scene,bridgeView)')
  .replace('warmupDiagnostic.measure("bridgeCyclistRestore",()=>restoreCyclist?.())','restoreCyclist?.()')
  .replace('warmupDiagnostic.measure("bridgePatrolRestore",()=>restorePatrol?.())','restorePatrol?.()')
  .replace('\n   },"bridgePrepass");','');
 assert.equal(unwrapped,original);
 assert.equal(digest(instrumentBridgePrepass(main).replace(observed,unwrapped)),digest(main));
 assert.throws(()=>instrumentBridgePrepass(main.replace(original,original+'\n'+original)),/anchor/);
 for(const change of ['Preparing bridge materials','appleMetal&&!softwareStartup','primeMetalPipelines(renderer,scene,bridgeView)','restoreCyclist?.()'])
  assert.throws(()=>instrumentBridgePrepass(main.replace(original,original.replace(change,'changed'+change))),/anchor/);
 assert.throws(()=>instrumentBridgePrepass(main.replace(original,'')),/anchor/);
 const legacy=" if(appleMetal||appleTouchGpu){status('Preparing the original Detroit unicyclist');authoredUnicyclistWarmRoot=await world.preloadUnicyclist();}\n status('Warming up island lighting');await sceneWarmup.prepare();";
 assert.equal(instrumentBridgePrepass(legacy),legacy);
 assert.throws(()=>instrumentBridgePrepass(legacy+'\n'+legacy),/anchor/);
 assert.throws(()=>instrumentBridgePrepass(legacy.replace('Warming up island lighting','changed')),/anchor/);
});

for(const scenario of ['success','draw-error','preload-error','cyclist-error','nonmetal','software'])test(`early bridge diagnostic exact GL and actor cleanup: ${scenario}`,async()=>{
 const run=async observed=>{
  const f=fixture(observed,scenario==='draw-error'?'draw-error':'success');
  const prepass=earlyBridgeBlock(observed?instrumentBridgePrepass(main):main);
  const state=f.context,log=f.log;Object.assign(state,{
   appleMetal:scenario!=='nonmetal',softwareStartup:scenario==='software',status:value=>log.push(['status',value]),
   data:{bridge:{a:[0,0],b:[600,1000]}},terrain:{height:()=>0},T:{PerspectiveCamera:f.view.constructor},camera:{aspect:1},clock:0,
   renderer:f.renderer,scene:f.scene,hero:{root:f.rider},
   world:{async prepareScene(fn){log.push(['prepareScene']);try{return await fn();}finally{log.push(['prepareSceneEnd']);}},
    update(){log.push(['worldSelection']);f.gl.flush();}},
   preloadBridgePatrol:async()=>{log.push(['patrolPreload']);if(scenario==='preload-error')throw Error('patrol preload failed');return {};},
   stagePatrolForView:()=>{log.push(['patrolStage']);return ()=>log.push(['patrolRestore']);},
   stageBridgeUnicyclist:()=>{log.push(['cyclistStage']);if(scenario==='cyclist-error')throw Error('cyclist stage failed');return ()=>log.push(['cyclistRestore']);},
  });
  if(observed)state.warmupDiagnostic=state.__belleWarmupProbe;
  let outcome;
  try{await vm.runInContext('(async()=>{'+prepass+'})()',state);outcome='complete';}
  catch(error){outcome=error.message;}
  f.restored();
  return {log,outcome,snapshot:observed?state.__belleWarmupProbe.snapshot():null};
 };
 const baseline=await run(false),diagnostic=await run(true);
 assert.deepEqual(diagnostic.log,baseline.log,'observer cannot insert/omit/reorder original calls');
 assert.equal(diagnostic.outcome,baseline.outcome);
 assert.deepEqual([...diagnostic.snapshot.errors],[]);assert.equal(diagnostic.snapshot.active,false);
 if(scenario==='nonmetal'||scenario==='software'){
  assert.equal(diagnostic.snapshot.records.length,0);assert.equal(diagnostic.snapshot.bridgePrepasses.length,0);assert.deepEqual(diagnostic.log,[]);return;
 }
 assert.equal(diagnostic.snapshot.records.length,0,'early bridge work must not satisfy view coverage');
 assert.equal(diagnostic.snapshot.bridgePrepasses.length,1);
 const row=diagnostic.snapshot.bridgePrepasses[0];assert.equal(row.kind,'bridgePrepass');
 assert.equal(row.outcome,scenario==='success'?'complete':'failed');
 assert.equal(row.fences.length,0);assert.equal(diagnostic.log.filter(([name])=>name==='fenceSync'||name==='clientWaitSync').length,0);
 assert.equal(row.phases.bridgeSelectionAndReflection.count,1);
 assert.equal(row.phases.bridgePatrolPreload.count,1);
 if(scenario==='success'||scenario==='draw-error'){
  assert.equal(row.phases.bridgePipelinePrime.count,1);
  assert.equal(row.phases.bridgeCyclistRestore.count,1);assert.equal(row.phases.bridgePatrolRestore.count,1);
  assert.ok(row.gl['bridgePipelinePrime/drawElements']);
 }else assert.equal(row.phases.bridgePipelinePrime,undefined);
});


test('bridge prepass remains separate from original prepared views and uses their same bounded inventory',async()=>{
 const f=fixture(true,'success'),probe=f.context.__belleWarmupProbe,args=[f.renderer,f.scene,f.rider,0,0,f.view];
 await probe.capture(args,async()=>{},'bridgePrepass');
 for(let i=0;i<63;i++)await probe.capture(args,async()=>{},'view');
 await assert.rejects(probe.capture(args,async()=>{},'view'),/inventory limit/);
 const snapshot=probe.snapshot();assert.equal(snapshot.records.length,63);assert.equal(snapshot.bridgePrepasses.length,1);
 assert.equal(snapshot.recordLimit,64);assert.equal(snapshot.records[0].index,1);assert.equal(snapshot.records[62].index,63);
 assert.equal(snapshot.errors.length,1);assert.equal(snapshot.active,false);f.restored();
});

test('scratch binding exception is observed without adding a fence, draw or changing restoration',async()=>{
 const baseline=fixture(false,'scratch-bind-error'),observed=fixture(true,'scratch-bind-error');
 for(const f of [baseline,observed]){
  await assert.rejects(f.run(true),/original target bind failed/);
  f.restored();
 }
 assert.deepEqual(observed.log,baseline.log);
 const row=observed.context.__belleWarmupProbe.snapshot().records[0];
 assert.equal(row.outcome,'failed');assert.equal(row.fences.length,0);
 assert.equal(row.gl['scratchTargetBind/framebufferRenderbuffer'].count,1);
 assert.equal(row.operationTail.find(item=>item.name==='framebufferRenderbuffer').returned,false);
 assert.ok(!observed.log.some(([name])=>name==='fenceSync'||name==='drawElements'));
});

test('scratch, asset and displayed-water observations retain exact original anchors',()=>{
 const taggedWarmup=instrumentWarmup(warmup),taggedMain=instrumentMain(main);
 const scratch=[
  ['const target=light?new WebGLRenderTarget(1,1):undefined;','const target=light?warmupDiagnostic.measure("scratchTargetCreate",()=>new WebGLRenderTarget(1,1)):undefined;'],
  ['renderer.setRenderTarget(target);','warmupDiagnostic.measure("scratchTargetBind",()=>renderer.setRenderTarget(target));'],
 ];
 const selection=[
  ['else await world.prepareNearbyBerths(x,z,view);','else await warmupDiagnostic.measureAsync("nearbyBerths",()=>world.prepareNearbyBerths(x,z,view));'],
  ['await world.prepareDetroitArt(x,z,view);','await warmupDiagnostic.measureAsync("detroitArt",()=>world.prepareDetroitArt(x,z,view));'],
  ['if(primeGameplay)prepareDisplayedWaterFrame(scene,view,clock);','if(primeGameplay)warmupDiagnostic.measure("displayedWaterSelection",()=>prepareDisplayedWaterFrame(scene,view,clock));'],
 ];
 for(const [source,transform,tagged,pairs] of [[warmup,instrumentWarmup,taggedWarmup,scratch],[main,instrumentMain,taggedMain,selection]]){
  for(const [original,observed] of pairs){
   assert.equal(source.split(original).length,2);assert.equal(tagged.split(observed).length,2);
   assert.throws(()=>transform(source.replace(original,original+original)),/anchor/);
   assert.throws(()=>transform(source.replace(original,original.replace(/\b(?:renderer|world|prepareDisplayedWaterFrame|WebGLRenderTarget)\b/,'changed'))),/anchor/);
   assert.throws(()=>transform(source.replace(original,'')),/anchor/);
  }
 }
});
function heldCameraBlock(source){
 const begin='  const holdWheelPreview=softwareStartup&&!choice.water&&choice.vehicle===\'onewheel\'&&!active&&!vr?.active;';
 const end='\n  setWheelProfile(core,choice.wheelModel);';
 assert.equal(source.split(begin).length,2);assert.equal(source.split(end).length,2);
 return source.slice(source.indexOf(begin),source.indexOf(end,source.indexOf(begin)));
}

test('software carried-camera transform is exact and retains strict existing hold guard',()=>{
 const original=heldCameraBlock(main),observed=heldCameraBlock(instrumentMain(main));
 const undo=observed.replace('try{if(holdWheelPreview)await warmupDiagnostic.capture([renderer,scene,hero.root,core.current.x,core.current.z,camera,false,false],()=>photo?.prepareCarriedCamera(renderer,camera),"carriedCamera");else await photo?.prepareCarriedCamera(renderer,camera);}',
  'try{await photo?.prepareCarriedCamera(renderer,camera);}');
 assert.equal(undo,original);assert.equal(digest(undo),digest(original));
 for(const anchor of ['softwareStartup&&!choice.water','if(holdWheelPreview)scenePreparing=true;','try{await photo?.prepareCarriedCamera(renderer,camera);}','finally{if(holdWheelPreview){scenePreparing=wasPreparing;resetFrameClock=true;}}'])
  assert.throws(()=>instrumentMain(main.replace(original,original.replace(anchor,'changed'+anchor))),/anchor/);
});

for(const scenario of ['software','native','absent','throw'])test('covered carried camera preserves original invocation and cleanup: '+scenario,async()=>{
 const run=async observed=>{
  const f=fixture(observed,'success'),{context,log,renderer,scene,rider,view,gl}=f;
  Object.assign(context,{warmupDiagnostic:context.__belleWarmupProbe,renderer,scene,hero:{root:rider},camera:view,
   core:{current:{x:0,z:0}},softwareStartup:scenario!=='native',choice:{water:'',vehicle:'onewheel'},active:false,vr:null,scenePreparing:false,resetFrameClock:false,photo:undefined});
  if(scenario!=='absent')context.photo={async prepareCarriedCamera(...args){
   log.push(['cameraPrep',context.scenePreparing,args[0]===renderer,args[1]===view]);
   gl.bindBuffer(34962,f.handles.buffer);gl.bufferSubData(34962,0,new Float32Array([1,2]));
   if(scenario==='throw')throw Error('original camera prep failed');
  }};
  const block=heldCameraBlock(observed?instrumentMain(main):main);
  let outcome;
  try{await vm.runInContext('(async()=>{'+block+'})()',context);outcome='complete';}
  catch(error){outcome=error.message;}
  f.restored();assert.equal(context.scenePreparing,false);assert.equal(context.resetFrameClock,scenario!=='native');
  return {outcome,log,report:observed?context.__belleWarmupProbe.snapshot():null};
 };
 const baseline=await run(false),observed=await run(true);
 assert.equal(observed.outcome,baseline.outcome);assert.deepEqual(observed.log,baseline.log);
 assert.equal(observed.report.records.length,0);assert.equal(observed.report.bridgePrepasses.length,0);
 assert.deepEqual(Array.from(observed.report.errors),[]);
 assert.equal(observed.report.cameraPreparations.length,scenario==='native'?0:1);
 if(scenario!=='native'){
  const row=observed.report.cameraPreparations[0];assert.equal(row.outcome,scenario==='throw'?'failed':'complete');
  assert.equal(row.fences.length,0);
  if(scenario!=='absent')assert.equal(row.gl['carriedCameraPreparation/bufferSubData'].count,1);
 }
});
