import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
import {stripTypeScriptTypes} from 'node:module';
import {spawnSync} from 'node:child_process';
import {resolve} from 'node:path';
import {instrumentWarmup,instrumentMain,instrumentPrograms} from './warmup-diagnostic-source.mjs';

const game=resolve(import.meta.dirname,'..');
const [warmup,main,programs,probe]=await Promise.all([
 readFile(resolve(game,'src/belle/rideShadowWarmup.ts'),'utf8'),
 readFile(resolve(game,'src/belle/main.ts'),'utf8'),
 readFile(resolve(game,'src/belle/landmarkPrograms.ts'),'utf8'),
 readFile(resolve(import.meta.dirname,'warmup-diagnostic-probe.js'),'utf8'),
]);
const executable=source=>stripTypeScriptTypes(source,{mode:'transform'}).replace(/^import[\s\S]*?;\n/gm,'').replace(/^export /gm,'');

test('guarded transforms parse and preserve the completion window and native bridge policy',()=>{
 const candidates=[[warmup,instrumentWarmup],[main,instrumentMain],[programs,instrumentPrograms]];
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
});

function fixture(observed,scenario,source=warmup){
 let clock=0,polls=0,lost=false;
 const log=[],handles={program:{tag:'program'},sync:{tag:'sync'},texture:{tag:'texture'},buffer:{tag:'buffer'}};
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
  preparationEpoch:()=>epoch,assertPreparationEpoch:()=>{if(epoch.aborted)throw Error('epoch lost');},yieldStartupTask:()=>Promise.resolve()};
 context.window=context;vm.createContext(context);
 if(observed)vm.runInContext(probe,context);
 vm.runInContext('{'+executable(observed?instrumentPrograms(programs):programs)+'\nglobalThis.verifyWarmDrawPrograms=verifyWarmDrawPrograms;}',context);
 vm.runInContext('{'+executable(observed?instrumentWarmup(source):source)+'\nglobalThis.warmRideShadows=warmRideShadows;}',context);
 const rider={id:1,type:'Group',name:'rider',visible:false,position:new Vector3(),traverse(fn){fn(this);}};
 const lamp={id:2,type:'DirectionalLight',name:'sun',isDirectionalLight:true,castShadow:true,visible:true,intensity:1,
  position:new Vector3(4,6,9),target:{position:new Vector3(3,0,5)},shadow:{autoUpdate:false},layers:{mask:1,test:()=>true}};
 const scene={id:3,type:'Scene',name:'world',visible:true,children:[rider,lamp],traverse(fn){fn(this);fn(rider);fn(lamp);}};
 rider.parent=scene;lamp.parent=scene;
 const view=new OrthographicCamera(),geometry={id:4,drawRange:{start:0,count:12},setDrawRange(start,count){this.drawRange={start,count};}};
 const material={id:5,type:'MeshBasicMaterial',name:'sample',transparent:false,side:0};
 const object={id:6,type:'Mesh',name:'draw',parent:scene};
 let target=null,scissor=new Vector4(2,3,640,480),scissorEnabled=false;
 const renderer={shadowMap:{enabled:true,needsUpdate:false},info:{programs:[{program:handles.program,getUniforms(){gl.getActiveUniform(handles.program,0);return {};}}]},
  getContext:()=>gl,getRenderTarget:()=>target,getActiveCubeFace:()=>0,getActiveMipmapLevel:()=>0,
  setRenderTarget(next){target=next;log.push(['target',next?'scratch':'screen']);},
  getScissor:value=>value.copy(scissor),getScissorTest:()=>scissorEnabled,
  setScissor(x,y,z,w){if(typeof x==='number')scissor.set(x,y,z,w);else scissor.copy(x);},setScissorTest(value){scissorEnabled=value;},
  renderBufferDirect(_view,_scene,geometry){gl.drawElements(4,geometry.drawRange.count,1,0);},
  render(active,camera){
   log.push(['render',target?'depth':'screen',camera===view?'launch':'scratch']);
   gl.activeTexture(33984);gl.bindTexture(3553,handles.texture);gl.bindTexture(3553,handles.texture);gl.generateMipmap(3553);
   gl.bindBuffer(34962,handles.buffer);gl.bufferSubData(34962,0,new Float32Array([1,2]));
   this.renderBufferDirect(camera,target?null:active,geometry,material,object,null);
   if(scenario==='context-loss'&&!target)lost=true;
  },
 };
 const originalDirect=renderer.renderBufferDirect,originalRender=renderer.render;
 return {context,log,renderer,rider,scene,view,gl,run:()=>context.warmRideShadows(renderer,scene,rider,209.8698,369.5784,view),
  restored:()=>{assert.equal(renderer.renderBufferDirect,originalDirect);assert.equal(renderer.render,originalRender);assert.equal(rider.visible,false);assert.equal(lamp.shadow.autoUpdate,false);assert.equal(target,null);assert.equal(scissorEnabled,false);assert.deepEqual(scissor.toArray(),[2,3,640,480]);}};
}

for(const scenario of ['success','timeout','late','draw-error','reflection-error','context-loss'])test(`diagnostic preserves exact original GL calls and outcome: ${scenario}`,async()=>{
 const baseline=fixture(false,scenario),observed=fixture(true,scenario);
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
  const row=snapshot.records[0];assert.equal(row.bindingRequests.bindTexture.sameObservedRequest,3);
  assert.equal(Object.values(row.bufferUploads).reduce((sum,value)=>sum+value.requestedBytes,0),16);
  assert.ok(Object.values(row.targets).some(value=>value.states[0].width===1&&value.states[0].height===1&&value.states[0].samples===0));
  assert.ok(row.operationTail.some(value=>value.name==='renderBufferDirect'&&value.materialSide===0));
  assert.ok(row.phases.explicitReflection.count);assert.ok(row.phases.depthPreparationRender.count);
  assert.ok(row.phases.scissoredScreenRender.count);assert.ok(row.phases.restoreRenderTarget.count);assert.ok(row.phases.disposeScratchTarget.count);
  const before=observed.log.length;const backend=observed.context.__belleWarmupProbe.backendAfterCapture();assert.match(backend.renderer,/Metal/);
  assert.ok(observed.log.length>before,'identity is explicitly queried only after capture');
 }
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
