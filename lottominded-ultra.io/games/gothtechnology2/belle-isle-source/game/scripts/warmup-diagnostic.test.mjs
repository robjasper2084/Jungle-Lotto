import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
import {stripTypeScriptTypes} from 'node:module';
import {spawnSync} from 'node:child_process';
import {resolve} from 'node:path';
import {instrumentWarmup,instrumentMain,instrumentPrograms,instrumentStartupWork,instrumentDetroitAssets} from './warmup-diagnostic-source.mjs';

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
  preparationEpoch:()=>epoch,assertPreparationEpoch:()=>{if(epoch.aborted)throw Error('epoch lost');},yieldStartupTask:()=>Promise.resolve()};
 context.window=context;vm.createContext(context);
 if(observed)vm.runInContext(probe,context);
 vm.runInContext('{'+executable(observed?instrumentPrograms(programs):programs)+'\nglobalThis.verifyWarmDrawPrograms=verifyWarmDrawPrograms;}',context);
 vm.runInContext('{'+executable(observed?instrumentWarmup(source):source)+'\nglobalThis.warmRideShadows=warmRideShadows;}',context);
 vm.runInContext('{'+executable(observed?instrumentStartupWork(startupWork):startupWork)+'\nglobalThis.warmObjectTextures=warmObjectTextures;}',context);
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
  initTexture(texture,...extra){
   log.push(['initTexture',this===renderer?'renderer':'other',encode(texture),...extra.map(encode)]);
   gl.activeTexture(33984);gl.bindTexture(3553,handles.texture);
   gl.texSubImage2D(3553,0,0,0,6408,5121,texture.image);
   return texture.receipt;
  },
  renderBufferDirect(_view,_scene,geometry){gl.drawElements(4,geometry.drawRange.count,1,0);},
  render(active,camera){
   log.push(['render',target?'depth':'screen',camera===view?'launch':'scratch']);
   gl.activeTexture(33984);gl.bindTexture(3553,handles.texture);gl.bindTexture(3553,handles.texture);gl.generateMipmap(3553);
   gl.bindBuffer(34962,handles.buffer);gl.bufferSubData(34962,0,new Float32Array([1,2]));
   this.renderBufferDirect(camera,target?null:active,geometry,material,object,null);
   if(scenario==='context-loss'&&!target)lost=true;
  },
 };
 const originalDirect=renderer.renderBufferDirect,originalRender=renderer.render,originalInit=Object.getOwnPropertyDescriptor(renderer,'initTexture');
 return {context,log,renderer,rider,scene,view,gl,run:()=>context.warmRideShadows(renderer,scene,rider,209.8698,369.5784,view),
  restored:()=>{assert.equal(renderer.renderBufferDirect,originalDirect);assert.equal(renderer.render,originalRender);assert.deepEqual(Object.getOwnPropertyDescriptor(renderer,'initTexture'),originalInit);assert.equal(rider.visible,false);assert.equal(lamp.shadow.autoUpdate,false);assert.equal(target,null);assert.equal(scissorEnabled,false);assert.deepEqual(scissor.toArray(),[2,3,640,480]);}};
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

function texturePack(name,index){
 const texture={tag:'texture-'+name,isTexture:true,uuid:'uuid-'+name,name:name+' atlas',version:3,
  image:{tag:'image-'+name,nodeName:'IMG',width:2048,height:1024,naturalWidth:2048,naturalHeight:1024,src:'blob:'+name},
  source:{},receipt:{tag:'receipt-'+name},addEventListener(){}};
 const material={id:index+1,name:name+' material',map:texture,uniforms:{repeat:{value:[texture]}}};
 const root={id:index,type:'Group',name,visible:true,traverse(fn){fn(this);fn(mesh);}};
 const mesh={id:index+2,type:'Mesh',name:name+' mesh',parent:root,material};
 return {root,mesh,texture,assetUrl:'/assets/'+name+'.glb'};
}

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
 assert.equal(row.textureUploads[0].attribution,'initTexture');assert.equal(row.textureUploads[0].phase,'warmDraw');
 assert.equal(row.textureUploads[0].returned,scenario==='success');
 const first=row.textureInventory[row.textureUploads[0].texture];assert.equal(first.uuid,'uuid-street-at-sunset');
 assert.equal(first.name.value,'street-at-sunset atlas');assert.equal(first.image.width,2048);assert.equal(first.image.height,1024);
 assert.equal(first.owners[0].root.assetUrl.value,'/assets/street-at-sunset.glb');assert.equal(first.owners[0].root.caller.value,'streamDetroitArt.load');
 assert.equal(first.owners[0].slot,'map');assert.equal(first.owners[1].slot,'uniforms.repeat[0]');
 assert.match(first.owners[0].objectPath.value,/street-at-sunset mesh/);assert.match(row.textureInitializations[0].caller,/warmTextureList/);
 assert.equal(row.textureInitializations[0].returned,scenario==='success');
 if(scenario==='success'){
  assert.equal(row.textureUploads.length,4);assert.equal(row.textureUploads.at(-1).attribution,'unattributed');
  assert.equal(row.textureUploads.at(-1).texture,null);assert.equal(row.textureUploads.at(-1).initialization,null);
  assert.equal(row.textureInventory[row.textureUploads[1].texture].owners[0].root.assetUrl.value,'/assets/detroit-scenery.glb');
  assert.equal(row.textureUploads[2].texture,row.textureUploads[0].texture);assert.equal(row.textureInitializations[2].version,3);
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
 assert.match(snapshot.errors[0],/CPU texture name unavailable/);assert.equal(snapshot.records[0].textureUploads[0].attribution,'unattributed');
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
 const earlier=row.textureInventory[row.textureUploads[0].texture];
 assert.equal(earlier.owners[0].root.assetUrl,null);assert.equal(earlier.owners[0].root.caller,null);
 assert.equal(earlier.owners.some(owner=>owner.root.assetUrl!==null),false);
 assert.equal(row.textureUploads[1].texture,row.textureUploads[0].texture);
 assert.equal(row.textureInventory[row.textureUploads[2].texture].owners[0].root.assetUrl.value,outer.assetUrl);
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
 assert.equal(row.textureUploads.length,256);assert.equal(row.droppedTextureUploads,44);assert.equal(row.gl['prepareView/texSubImage2D'].count,300);
});
