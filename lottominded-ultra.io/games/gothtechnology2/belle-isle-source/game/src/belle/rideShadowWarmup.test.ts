import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {
 BoxGeometry,DirectionalLight,Float32BufferAttribute,Frustum,Group,Matrix4,Mesh,MeshBasicMaterial,MeshDepthMaterial,PerspectiveCamera,Scene,SpotLight,Vector4,VSMShadowMap,WebGLCoordinateSystem,WebGLRenderTarget,
 type BufferGeometry,type Camera,type Material,type Object3D,type WebGLRenderer
} from 'three';
import {WebGLAttributes} from 'three/src/renderers/webgl/WebGLAttributes.js';
import {WebGLGeometries} from 'three/src/renderers/webgl/WebGLGeometries.js';
import {WebGLInfo} from 'three/src/renderers/webgl/WebGLInfo.js';
import {WebGLObjects} from 'three/src/renderers/webgl/WebGLObjects.js';
import type {WebGLBindingStates} from 'three/src/renderers/webgl/WebGLBindingStates.js';
import {warmRideShadows} from './rideShadowWarmup.ts';
import {StartupContextError} from './startupWork.ts';

test('ride warmup submits a bounded depth draw and restores the live renderer',async()=>{
 const scene=new Scene();
 const rider=new Group();rider.visible=false;
 const lamp=new DirectionalLight();lamp.castShadow=true;lamp.shadow.autoUpdate=false;
 lamp.position.set(4,6,9);lamp.target.position.set(3,0,5);
 scene.add(rider,lamp,lamp.target);
 const geometry=new BoxGeometry();
 const mesh=new Mesh(geometry,new MeshBasicMaterial());
 const depth=new MeshDepthMaterial();
 const previousTarget=new WebGLRenderTarget(8,8);
 let target=previousTarget,deleted=false;
 const draws:number[]=[];
 const nativeDraw:WebGLRenderer['renderBufferDirect']=(_camera,_scene,buffer)=>draws.push(buffer.drawRange.count);
 const fake={
  renderBufferDirect:nativeDraw,shadowMap:{enabled:true,needsUpdate:false},
  getContext:()=>({
   isContextLost:()=>false,fenceSync:()=>({}),clientWaitSync:()=>1,ALREADY_SIGNALED:1,TIMEOUT_EXPIRED:2,
   flush(){},deleteSync(){deleted=true;}
  }),
  getRenderTarget:()=>target,getActiveCubeFace:()=>0,getActiveMipmapLevel:()=>0,
  setRenderTarget:(value:WebGLRenderTarget)=>{target=value;},
  render(value:Scene,camera:Parameters<WebGLRenderer['render']>[1]){
   assert.equal(value,scene);assert.ok(rider.visible);assert.equal(target.width,1);
   assert.equal(lamp.target.position.x,433);
   this.renderBufferDirect(camera,scene,geometry,mesh.material,mesh,null!);
   this.renderBufferDirect(camera,null!,geometry,depth,mesh,null!);
  }
 };
 try{
  await warmRideShadows(fake as unknown as WebGLRenderer,scene,rider,433,773);
  assert.deepEqual(draws,[3]);assert.equal(geometry.drawRange.count,Infinity);
  assert.equal(fake.renderBufferDirect,nativeDraw);assert.equal(target,previousTarget);
  assert.equal(rider.visible,false);assert.equal(lamp.shadow.autoUpdate,false);
  assert.deepEqual(lamp.position.toArray(),[4,6,9]);assert.deepEqual(lamp.target.position.toArray(),[3,0,5]);
  assert.ok(deleted&&fake.shadowMap.needsUpdate);
 }finally{previousTarget.dispose();geometry.dispose();mesh.material.dispose();depth.dispose();}
});

for(const fullLaunchDraw of [false,true])test(`the ${fullLaunchDraw?'full':'scissored'} launch draw warms the Smooth screen and restores clipping`,async()=>{
 const scene=new Scene(),rider=new Group(),view=new PerspectiveCamera();
 rider.visible=false;scene.add(rider);
 const scissor=new Vector4(7,8,900,600);
 let enabled=fullLaunchDraw,drawn=false;
 const fake={
  shadowMap:{enabled:false},renderBufferDirect(){},
  getContext:()=>({
   isContextLost:()=>false,fenceSync:()=>({}),clientWaitSync:()=>1,ALREADY_SIGNALED:1,TIMEOUT_EXPIRED:2,
   flush(){},deleteSync(){}
  }),
  getRenderTarget:()=>null,getActiveCubeFace:()=>0,getActiveMipmapLevel:()=>0,
  getScissor:(target:Vector4)=>target.copy(scissor),getScissorTest:()=>enabled,
  setScissor:(x:Vector4|number,y:number,w:number,h:number)=>{
   if(x instanceof Vector4)scissor.copy(x);else scissor.set(x,y,w,h);
  },
  setScissorTest:(value:boolean)=>{enabled=value;},
  setRenderTarget:(target:unknown)=>assert.equal(target,null),
  render(active:Scene,camera:PerspectiveCamera){
   assert.equal(active,scene);assert.equal(camera,view);assert.ok(rider.visible);
   assert.equal(enabled,!fullLaunchDraw);
   assert.deepEqual(scissor.toArray(),fullLaunchDraw?[7,8,900,600]:[0,0,1,1]);drawn=true;
  }
 };
 await warmRideShadows(fake as unknown as WebGLRenderer,scene,rider,0,0,view,fullLaunchDraw);
 assert.ok(drawn);assert.equal(rider.visible,false);assert.equal(enabled,fullLaunchDraw);
 assert.deepEqual(scissor.toArray(),[7,8,900,600]);
});

for(const interruption of ['restored','lost','aborted'] as const)test(`shadow warmup never polls invalid ownership while awaiting native retirement: ${interruption}`,async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const canvas=new EventTarget(),scene=new Scene(),rider=new Group(),view=new PerspectiveCamera();
 const signal=new AbortController(),reason=Error('Shadow owner cancelled');
 rider.visible=false;scene.add(rider);
 let lost=false,ready=false,polls=0,deletions=0,submissions=0,draws=0,scissorTest=false;
 const scissor=new Vector4(7,8,900,600),fence={};
 const gl={isContextLost:()=>lost,fenceSync(){submissions++;return fence;},
  clientWaitSync(value:unknown){assert.equal(value,fence);polls++;return submissions===1||ready?1:2;},
  ALREADY_SIGNALED:1,TIMEOUT_EXPIRED:2,flush(){},deleteSync(value:unknown){assert.equal(value,fence);deletions++;}};
 const renderer={domElement:canvas,shadowMap:{enabled:false},renderBufferDirect(){},getContext:()=>gl,
  getRenderTarget:()=>null,getActiveCubeFace:()=>0,getActiveMipmapLevel:()=>0,
  getScissor:(value:Vector4)=>value.copy(scissor),getScissorTest:()=>scissorTest,
  setScissor:(x:Vector4|number,y:number,w:number,h:number)=>{if(x instanceof Vector4)scissor.copy(x);else scissor.set(x,y,w,h);},
  setScissorTest:(value:boolean)=>{scissorTest=value;},setRenderTarget:(target:unknown)=>assert.equal(target,null),
  render(active:Scene,camera:PerspectiveCamera){assert.equal(active,scene);assert.equal(camera,view);draws++;}};
 const work=warmRideShadows(renderer as unknown as WebGLRenderer,scene,rider,0,0,view,false,signal.signal);
 const rejected=assert.rejects(work,error=>interruption==='aborted'?error===reason:error instanceof StartupContextError);
 await flushMicrotasks();assert.equal(polls,2);assert.equal(submissions,2);
 if(interruption==='aborted')signal.abort(reason);
 else{
  lost=true;canvas.dispatchEvent(new Event('webglcontextlost'));
  if(interruption==='restored'){lost=false;canvas.dispatchEvent(new Event('webglcontextrestored'));}
 }
 ready=true;await rejected;t.mock.timers.tick(90_000);
 assert.equal(polls,2,'Ownership must be checked before touching the old native fence');
 assert.equal(deletions,interruption==='aborted'?2:1,'Only a still-current context may delete its fence');
 assert.equal(draws,1);assert.equal(rider.visible,false);assert.equal(scissorTest,false);
 assert.deepEqual(scissor.toArray(),[7,8,900,600]);
});

function twoPassFixture(priorReady=true){
 const canvas=new EventTarget(),scene=new Scene(),rider=new Group(),view=new PerspectiveCamera(),lamp=new DirectionalLight();
 rider.visible=false;lamp.castShadow=true;lamp.shadow.autoUpdate=false;
 lamp.position.set(4,6,9);lamp.target.position.set(3,0,5);scene.add(rider,lamp,lamp.target);
 const geometry=new BoxGeometry(),material=new MeshBasicMaterial(),depth=new MeshDepthMaterial(),mesh=new Mesh(geometry,material);
 const previousTarget=new WebGLRenderTarget(8,8),scissor=new Vector4(7,8,900,600);
 let target:WebGLRenderTarget|null=previousTarget,scissorTest=false,lost=false,generation=0,next=0;
 const ready=new Set<number>(priorReady?[1]:[]),draws:string[]=[],polls:number[]=[],deleted:number[]=[],ranges:number[]=[];
 const programs:{type:string;diagnostics?:{runnable:boolean}}[]=[];
 const nativeDraw:WebGLRenderer['renderBufferDirect']=(_camera,_scene,buffer)=>ranges.push(buffer.drawRange.count);
 const gl={SYNC_GPU_COMMANDS_COMPLETE:1,ALREADY_SIGNALED:2,CONDITION_SATISFIED:3,TIMEOUT_EXPIRED:4,
  isContextLost:()=>lost,fenceSync:()=>({id:++next,generation}),flush(){},
  clientWaitSync(fence:{id:number;generation:number},flags:number,timeout:number){assert.equal(fence.generation,generation);assert.equal(flags,0);assert.equal(timeout,0);polls.push(fence.id);return ready.has(fence.id)?2:4;},
  deleteSync(fence:{id:number;generation:number}){assert.equal(fence.generation,generation);deleted.push(fence.id);}};
 const renderer={domElement:canvas,info:{programs},renderBufferDirect:nativeDraw,shadowMap:{enabled:true,needsUpdate:false},getContext:()=>gl,
  getRenderTarget:()=>target,getActiveCubeFace:()=>0,getActiveMipmapLevel:()=>0,setRenderTarget:(value:WebGLRenderTarget|null)=>{target=value;},
  getScissor:(value:Vector4)=>value.copy(scissor),getScissorTest:()=>scissorTest,
  setScissor:(x:Vector4|number,y:number,w:number,h:number)=>{if(x instanceof Vector4)scissor.copy(x);else scissor.set(x,y,w,h);},setScissorTest:(value:boolean)=>{scissorTest=value;},
  render(active:Scene,camera:Parameters<WebGLRenderer['render']>[1]){
   assert.equal(active,scene);assert.equal(rider.visible,true);assert.equal(lamp.target.position.x,433);assert.equal(lamp.shadow.autoUpdate,true);
   if(target?.width===1){draws.push('depth');this.renderBufferDirect(camera,null!,geometry,depth,mesh,null!);}
   else{assert.equal(target,null);assert.equal(camera,view);draws.push('launch');this.renderBufferDirect(camera,scene,geometry,material,mesh,null!);}
  }};
 return {renderer:renderer as unknown as WebGLRenderer,scene,rider,view,ready,draws,polls,deleted,ranges,programs,
  restored(){assert.equal(renderer.renderBufferDirect,nativeDraw);assert.equal(target,previousTarget);assert.equal(scissorTest,false);assert.deepEqual(scissor.toArray(),[7,8,900,600]);assert.equal(rider.visible,false);assert.equal(lamp.shadow.autoUpdate,false);assert.deepEqual(lamp.position.toArray(),[4,6,9]);assert.deepEqual(lamp.target.position.toArray(),[3,0,5]);assert.equal(geometry.drawRange.count,Infinity);},
  replaceContext(){lost=true;canvas.dispatchEvent(new Event('webglcontextlost'));lost=false;generation++;canvas.dispatchEvent(new Event('webglcontextrestored'));},
  dispose(){previousTarget.dispose();geometry.dispose();material.dispose();depth.dispose();}};
}
const flushMicrotasks=async()=>{for(let i=0;i<12;i++)await Promise.resolve();};

test('prior work retires before depth, depth before launch, and no unfinished pass hands off after three seconds',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});let now=0;t.mock.method(performance,'now',()=>now);
 const f=twoPassFixture(false);t.after(()=>f.dispose());const stages:string[]=[];let finished=false;
 const work=warmRideShadows(f.renderer,f.scene,f.rider,433,773,f.view,true,undefined,async(stage,run)=>{
  stages.push(stage+' begin');await run();stages.push(stage+' end');
 }).then(()=>{finished=true;});
 await flushMicrotasks();assert.deepEqual(f.draws,[]);f.restored();
 now=3001;t.mock.timers.tick(3001);await flushMicrotasks();assert.equal(finished,false);assert.deepEqual(f.draws,[]);
 f.ready.add(1);now+=10;t.mock.timers.tick(10);await flushMicrotasks();assert.deepEqual(f.draws,['depth']);assert.deepEqual(f.ranges,[3]);f.restored();
 now+=3001;t.mock.timers.tick(3001);await flushMicrotasks();assert.equal(finished,false);assert.deepEqual(f.draws,['depth']);
 f.ready.add(2);now+=10;t.mock.timers.tick(10);await flushMicrotasks();assert.deepEqual(f.draws,['depth','launch']);f.restored();
 assert.deepEqual(f.ranges,[3,Infinity]);assert.equal(finished,false);
 now+=3001;t.mock.timers.tick(3001);await flushMicrotasks();assert.equal(finished,false);assert.deepEqual(f.deleted,[1,2]);
 f.ready.add(3);now+=10;t.mock.timers.tick(10);await work;assert.equal(finished,true);f.restored();
 assert.deepEqual(f.deleted,[1,2,3]);assert.deepEqual(stages,['prior-retirement begin','prior-retirement end','depth-draw begin','depth-draw end','depth-retirement begin','depth-retirement end','launch-draw begin','launch-draw end','launch-retirement begin','launch-retirement end']);
});

test('an unfinished depth pass rejects its deadline instead of submitting the launch pass',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});const f=twoPassFixture();t.after(()=>f.dispose());
 const rejected=assert.rejects(warmRideShadows(f.renderer,f.scene,f.rider,433,773,f.view),/shadow depth preparation deadline/);
 await flushMicrotasks();f.restored();t.mock.timers.tick(45_000);await rejected;
 assert.deepEqual(f.draws,['depth']);assert.deepEqual(f.deleted,[1,2]);f.restored();
});

test('replacement while depth is pending prevents launch and never polls or deletes the old sync',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});const f=twoPassFixture();t.after(()=>f.dispose());
 const rejected=assert.rejects(warmRideShadows(f.renderer,f.scene,f.rider,433,773,f.view),StartupContextError);
 await flushMicrotasks();assert.deepEqual(f.polls,[1,2]);f.replaceContext();await rejected;t.mock.timers.tick(90_000);
 assert.deepEqual(f.polls,[1,2]);assert.deepEqual(f.deleted,[1]);assert.deepEqual(f.draws,['depth']);f.restored();
});

for(const interruption of ['abort','restore'] as const)test('pending prior work prevents every draw when interrupted by '+interruption,async t=>{
 t.mock.timers.enable({apis:['setTimeout']});const f=twoPassFixture(false);t.after(()=>f.dispose());
 const cancel=new AbortController(),reason=Error('shadow view cancelled');
 const rejected=assert.rejects(warmRideShadows(f.renderer,f.scene,f.rider,433,773,f.view,false,cancel.signal),error=>interruption==='abort'?error===reason:error instanceof StartupContextError);
 await flushMicrotasks();assert.deepEqual(f.polls,[1]);f.restored();
 if(interruption==='abort')cancel.abort(reason);else f.replaceContext();
 await rejected;t.mock.timers.tick(90_000);assert.deepEqual(f.polls,[1]);assert.deepEqual(f.draws,[]);
 assert.deepEqual(f.deleted,interruption==='abort'?[1]:[]);f.restored();
});

for(const failedPass of ['depth','launch'] as const)test('a reported '+failedPass+' shader failure rejects preparation even when native fences signal',async t=>{
 const f=twoPassFixture();t.after(()=>f.dispose());f.ready.add(2);f.ready.add(3);
 const render=f.renderer.render.bind(f.renderer),type=failedPass==='depth'?'MeshDepthMaterial':'MeshStandardMaterial';
 f.renderer.render=(scene,camera)=>{
  render(scene,camera);
  if(f.draws.at(-1)===failedPass)f.programs.push({type,diagnostics:{runnable:false}});
 };
 await assert.rejects(warmRideShadows(f.renderer,f.scene,f.rider,433,773,f.view),new RegExp('Shader program failed during shadow preparation: '+type));
 assert.deepEqual(f.draws,failedPass==='depth'?['depth']:['depth','launch']);
 assert.deepEqual(f.deleted,failedPass==='depth'?[1]:[1,2]);f.restored();
});

for(const autoUpdate of [false,true])test('splitting preparation preserves the consumed shadow request with global autoUpdate='+autoUpdate,async t=>{
 const f=twoPassFixture();t.after(()=>f.dispose());f.ready.add(2);f.ready.add(3);
 f.renderer.shadowMap.autoUpdate=autoUpdate;
 const render=f.renderer.render.bind(f.renderer),shadowPasses:string[]=[],requests:boolean[]=[];
 f.renderer.render=(scene,camera)=>{
  // Three's real shadow-map policy consumes a requested update on render.
  // The first pass uses the bounded depth wrapper; launch uses the full one.
  const requested=f.renderer.shadowMap.needsUpdate;requests.push(requested);
  render(scene,camera);
  if(autoUpdate||requested){shadowPasses.push(f.draws.at(-1)!);f.renderer.shadowMap.needsUpdate=false;}
 };
 await warmRideShadows(f.renderer,f.scene,f.rider,433,773,f.view);
 assert.deepEqual(requests,[true,false]);
 assert.deepEqual(shadowPasses,autoUpdate?['depth','launch']:['depth']);
 assert.equal(f.renderer.shadowMap.needsUpdate,true,'The real view must still refresh after temporary preparation');
 f.restored();
});

for(const autoUpdate of [false,true])test('restored resource batches precede the unchanged full launch and preserve shadow policy '+autoUpdate,async t=>{
 const f=twoPassFixture();t.after(()=>f.dispose());
 for(let id=1;id<100;id++)f.ready.add(id);
 f.renderer.shadowMap.autoUpdate=autoUpdate;
 const material=new MeshBasicMaterial(),geometry=new BoxGeometry();
 t.after(()=>{material.dispose();geometry.dispose();});
 const meshes=Array.from({length:25},(_,i)=>{
  const mesh=new Mesh(geometry,material);mesh.name='launch resource '+i;mesh.frustumCulled=false;f.scene.add(mesh);return mesh;
 });
 const originalLayers=meshes.map(mesh=>mesh.layers),render=f.renderer.render.bind(f.renderer);
 const screen:{scissored:boolean;selected:string[];autoUpdate:boolean;requested:boolean}[]=[];
 f.renderer.render=(scene,camera)=>{
  if(f.renderer.getRenderTarget()!==null){render(scene,camera);f.renderer.shadowMap.needsUpdate=false;return;}
  // Match the native ordering: the full scene hook chain runs before
  // projection decides which drawable resources are uploaded/submitted.
  Reflect.apply(f.scene.onBeforeRender,f.scene,[f.renderer,f.scene,camera,null]);
  try{
   screen.push({scissored:f.renderer.getScissorTest(),selected:meshes.filter(mesh=>mesh.layers.test(camera.layers)).map(mesh=>mesh.name),autoUpdate:f.renderer.shadowMap.autoUpdate,requested:f.renderer.shadowMap.needsUpdate});
   render(scene,camera);
  }finally{Reflect.apply(f.scene.onAfterRender,f.scene,[f.renderer,f.scene,camera]);}
 };
 await warmRideShadows(f.renderer,f.scene,f.rider,433,773,f.view,true,undefined,undefined,{prepareLaunchResources:true});
 const last=screen.at(-1)!;assert.equal(last.scissored,false);assert.equal(last.selected.length,25);
 assert.equal(last.autoUpdate,autoUpdate);assert.equal(last.requested,false,'The consumed depth request must survive the resource batches');
 const batches=screen.slice(0,-1);assert.ok(batches.length>=2);
 assert(batches.every(row=>row.scissored&&row.selected.length<=24&&!row.autoUpdate&&!row.requested));
 assert.equal(new Set(batches.flatMap(row=>row.selected)).size,25);
 meshes.forEach((mesh,i)=>assert.equal(mesh.layers,originalLayers[i]));
 assert.equal(f.renderer.shadowMap.autoUpdate,autoUpdate);assert.equal(f.renderer.shadowMap.needsUpdate,true);f.restored();
});

// Execute the installed r185 projection and shadow-caster functions themselves,
// with their real bounds and upload modules. The GL sink records submissions;
// this fixture does not claim pixels, native pipeline readiness, or GPU timing.
function threeFunction(module:string,name:string,next:string){
 const source=readFileSync(new URL(import.meta.resolve(module)),'utf8');
 const begin=source.indexOf('function '+name+'('),end=source.indexOf('function '+next+'(',begin);
 assert(begin>=0&&end>begin,'Expected installed Three function boundaries');
 return source.slice(begin,end).trim();
}
const projectSource=threeFunction('three/src/renderers/WebGLRenderer.js','projectObject','renderScene');
const shadowSource=threeFunction('three/src/renderers/webgl/WebGLShadowMap.js','renderObject','onMaterialDispose');
function actorProjectionFixture(count=1,shadows=false){
 const scene=new Scene(),rider=new Group(),view=new PerspectiveCamera(60,1.6,.08,22000),canvas=new EventTarget();
 rider.visible=false;scene.add(rider);view.position.set(1000,3.1,995.2);view.lookAt(1000,1.4,1000);view.updateMatrixWorld();
 const lamp=new DirectionalLight();lamp.castShadow=true;lamp.position.set(4,6,9);lamp.target.position.set(3,0,5);
 lamp.shadow.autoUpdate=false;scene.add(lamp,lamp.target);
 for(let i=0;i<5;i++)scene.add(new SpotLight());
 const meshes=Array.from({length:count},(_,i)=>{
  const mesh=new Mesh(new BoxGeometry(),new MeshBasicMaterial());mesh.name='rigid actor '+i;mesh.castShadow=true;rider.add(mesh);return mesh;
 });
 const depth=new MeshDepthMaterial(),scissor=new Vector4(7,8,900,600);
 let target:WebGLRenderTarget|null=null,scissorTest=false,lost=false,generation=0,serial=0;
 const frames:{projected:Object3D[];drawn:{object:Object3D;kind:string;count:number}[];lights:Object3D[];scissored:boolean}[]=[];
 const uploads:{array:ArrayBufferView;frame:number}[]=[],fences:number[]=[];
 let onFence=()=>{},onDraw=(_object:Object3D,_kind:string)=>{};
 const gl={ARRAY_BUFFER:1,ELEMENT_ARRAY_BUFFER:2,FLOAT:3,UNSIGNED_SHORT:4,UNSIGNED_INT:5,INT:6,UNSIGNED_BYTE:7,
  SYNC_GPU_COMMANDS_COMPLETE:8,ALREADY_SIGNALED:9,CONDITION_SATISFIED:10,TIMEOUT_EXPIRED:11,
  createBuffer:()=>({}),bindBuffer(){},bufferData(_target:number,array:ArrayBufferView){uploads.push({array,frame:frames.length-1});},bufferSubData(){},deleteBuffer(){},
  isContextLost:()=>lost,fenceSync(){onFence();fences.push(++serial);return {generation};},flush(){},
  clientWaitSync(fence:{generation:number}){assert.equal(fence.generation,generation);return 9;},deleteSync(fence:{generation:number}){assert.equal(fence.generation,generation);}};
 const context=gl as unknown as WebGL2RenderingContext,info=new WebGLInfo(context),attributes=new WebGLAttributes(context);
 const bindings={releaseStatesOfGeometry(){},releaseStatesOfObject(){}} as unknown as WebGLBindingStates;
 const geometries=Reflect.construct(WebGLGeometries,[context,attributes,info,bindings]) as WebGLGeometries;
 const nativeObjects=new WebGLObjects(context,geometries,attributes,bindings,info);info.programs=[];
 const objects={update(object:Mesh){frames.at(-1)!.projected.push(object);return nativeObjects.update(object);}};
 const renderer={domElement:canvas,info,xr:{isPresenting:false},shadowMap:{enabled:shadows,autoUpdate:false,needsUpdate:false},
  getContext:()=>context,getRenderTarget:()=>target,getActiveCubeFace:()=>0,getActiveMipmapLevel:()=>0,
  setRenderTarget(value:WebGLRenderTarget|null){target=value;},
  getScissor:(value:Vector4)=>value.copy(scissor),getScissorTest:()=>scissorTest,
  setScissor(x:Vector4|number,y:number,w:number,h:number){if(x instanceof Vector4)scissor.copy(x);else scissor.set(x,y,w,h);},
  setScissorTest(value:boolean){scissorTest=value;},
  renderBufferDirect(_camera:Camera,drawScene:Scene|null,buffer:BufferGeometry,_material:Material,object:Object3D){
   if(buffer.index)attributes.update(buffer.index,gl.ELEMENT_ARRAY_BUFFER);
   const kind=drawScene===null?'depth':'color';frames.at(-1)!.drawn.push({object,kind,count:buffer.drawRange.count});onDraw(object,kind);
  },
  render(root:Scene,camera:Camera){
   const frame={projected:[] as Object3D[],drawn:[] as {object:Object3D;kind:string;count:number}[],lights:[] as Object3D[],scissored:scissorTest};frames.push(frame);
   root.updateMatrixWorld();camera.updateMatrixWorld();
   Reflect.apply(root.onBeforeRender,root,[renderer,root,camera,null]);
   const projection=new Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
   const frustum=new Frustum().setFromProjectionMatrix(projection,WebGLCoordinateSystem,camera.reversedDepth);
   const items:{object:Mesh;geometry:BufferGeometry;material:Material;group:unknown}[]=[];
   const list={push(object:Mesh,geometry:BufferGeometry,material:Material,_order:number,_z:number,group:unknown){items.push({object,geometry,material,group});}};
   const lights={pushLight(light:Object3D){frame.lights.push(light);},pushShadow(){},pushLightProbeGrid(){}};
   const project=new Function('objects','_frustum','currentRenderList','currentRenderState','_vector4','_projScreenMatrix','return ('+projectSource+');')(objects,frustum,list,lights,new Vector4(),projection);
   project(root,camera,0,false);info.render.frame++;
   if(renderer.shadowMap.enabled&&(renderer.shadowMap.autoUpdate||renderer.shadowMap.needsUpdate)){
    lamp.shadow.updateMatrices(lamp);
    const shadow=new Function('objects','_frustum','renderer','getDepthMaterial','VSMShadowMap','return ('+shadowSource+');')(objects,lamp.shadow.getFrustum(),renderer,()=>depth,VSMShadowMap);
    shadow(root,camera,lamp.shadow.camera,lamp,1);renderer.shadowMap.needsUpdate=false;
   }
   for(const {object,geometry,material,group} of items){
    Reflect.apply(object.onBeforeRender,object,[renderer,root,camera,geometry,material,group]);
    Reflect.apply(material.onBeforeRender,material,[renderer,root,camera,geometry,object,group]);
    renderer.renderBufferDirect(camera,root,geometry,material,object);
    Reflect.apply(object.onAfterRender,object,[renderer,root,camera,geometry,material,group]);
   }
   Reflect.apply(root.onAfterRender,root,[renderer,root,camera]);
  }};
 return {scene,rider,view,lamp,meshes,renderer:renderer as unknown as WebGLRenderer,frames,uploads,attributes,fences,
  onFence(callback:()=>void){onFence=callback;},onDraw(callback:typeof onDraw){onDraw=callback;},
  replaceContext(){lost=true;canvas.dispatchEvent(new Event('webglcontextlost'));lost=false;generation++;canvas.dispatchEvent(new Event('webglcontextrestored'));},
  dispose(){depth.dispose();meshes.forEach(mesh=>{mesh.geometry.dispose();mesh.material.dispose();});}};
}

for(const fullLaunchDraw of [false,true])test('remote actor preparation reaches native projection, depth and '+(fullLaunchDraw?'full':'scissored')+' color draws',async t=>{
 const f=actorProjectionFixture(1,true);t.after(()=>f.dispose());const mesh=f.meshes[0],layers=mesh.layers,pose=mesh.matrixWorld.clone();
 f.rider.visible=true;f.renderer.render(f.scene,f.view);f.rider.visible=false;
 assert.equal(f.frames[0].projected.length,0,'The untouched actor is actually outside the remote view');
 assert.equal(f.uploads.length,0);const descriptor=Object.getOwnPropertyDescriptor(mesh,'frustumCulled');
 f.onFence(()=>{assert.deepEqual(Object.getOwnPropertyDescriptor(mesh,'frustumCulled'),descriptor);assert.equal(f.rider.visible,false);assert.equal(mesh.layers,layers);});
 await warmRideShadows(f.renderer,f.scene,f.rider,1000,1000,f.view,fullLaunchDraw);
 const depth=f.frames[1],color=f.frames[2];
 assert.deepEqual(depth.drawn.map(row=>[row.object,row.kind,row.count]),[[mesh,'depth',3]]);
 assert.deepEqual(color.drawn.map(row=>[row.object,row.kind,row.count]),[[mesh,'color',Infinity]]);
 assert.equal(color.scissored,!fullLaunchDraw);assert.equal(color.lights.filter(object=>(object as SpotLight).isSpotLight).length,5);
 assert(f.attributes.get(mesh.geometry.attributes.position));assert(f.attributes.get(mesh.geometry.index!));
 assert.deepEqual(mesh.matrixWorld,pose);assert.equal(mesh.layers,layers);assert.equal(mesh.frustumCulled,true);assert.equal(f.rider.visible,false);
 assert.deepEqual(f.renderer.getScissor(new Vector4()).toArray(),[7,8,900,600]);assert.equal(f.renderer.getScissorTest(),false);
});

test('actor unculling preserves hidden ancestors/materials, camera layers and mixed property descriptors',async t=>{
 const f=actorProjectionFixture(5);t.after(()=>f.dispose());const [rigid,already,hidden,unpainted,other]=f.meshes;
 already.frustumCulled=false;const hiddenRoot=new Group();hiddenRoot.visible=false;f.rider.add(hiddenRoot);hiddenRoot.add(hidden);
 unpainted.material.visible=false;other.layers.set(2);
 const descriptor={get:()=>true,enumerable:false,configurable:true};Object.defineProperty(rigid,'frustumCulled',descriptor);
 const before=f.meshes.map(mesh=>Object.getOwnPropertyDescriptor(mesh,'frustumCulled')),originalLayers=f.meshes.map(mesh=>mesh.layers);
 f.onFence(()=>f.meshes.forEach((mesh,i)=>{assert.deepEqual(Object.getOwnPropertyDescriptor(mesh,'frustumCulled'),before[i]);assert.equal(mesh.layers,originalLayers[i]);}));
 await warmRideShadows(f.renderer,f.scene,f.rider,1000,1000,f.view,true);
 assert.deepEqual(f.frames[0].drawn.map(row=>row.object),[rigid,already]);
 for(const mesh of [hidden,unpainted,other])assert.equal(f.attributes.get(mesh.geometry.attributes.position),undefined);
 assert.equal(hiddenRoot.visible,false);assert.equal(unpainted.material.visible,false);assert.equal(other.layers.mask,4);
 assert.equal(rigid.frustumCulled,true);assert.equal(already.frustumCulled,false);
});

test('captured actor flags restore after hook reparenting and leave later children unchanged',async t=>{
 const f=actorProjectionFixture();t.after(()=>f.dispose());const mesh=f.meshes[0],late=new Mesh(new BoxGeometry(),new MeshBasicMaterial());
 t.after(()=>{late.geometry.dispose();late.material.dispose();});
 const inherited=Object.create(Object.getPrototypeOf(mesh));Object.defineProperty(inherited,'frustumCulled',{value:true,writable:true,configurable:true});
 Object.setPrototypeOf(mesh,inherited);Reflect.deleteProperty(mesh,'frustumCulled');
 mesh.onBeforeRender=()=>{assert.equal(mesh.frustumCulled,false);f.scene.add(mesh);f.rider.add(late);};
 await warmRideShadows(f.renderer,f.scene,f.rider,1000,1000,f.view);
 assert.equal(mesh.parent,f.scene);assert.equal(Object.hasOwn(mesh,'frustumCulled'),false);assert.equal(mesh.frustumCulled,true);
 assert.equal(late.frustumCulled,true);assert.equal(f.attributes.get(late.geometry.attributes.position),undefined);
});

for(const interruption of ['throw','abort','restore'] as const)test('actor descriptors restore before failure escapes a synchronous draw: '+interruption,async t=>{
 const f=actorProjectionFixture(2);t.after(()=>f.dispose());const cancel=new AbortController(),reason=Error('actor draw interrupted');
 const descriptors=f.meshes.map(mesh=>Object.getOwnPropertyDescriptor(mesh,'frustumCulled'));f.meshes[1].frustumCulled=false;descriptors[1]=Object.getOwnPropertyDescriptor(f.meshes[1],'frustumCulled');
 f.onDraw(()=>{
  if(interruption==='throw')throw reason;
  if(interruption==='abort')cancel.abort(reason);else f.replaceContext();
 });
 await assert.rejects(warmRideShadows(f.renderer,f.scene,f.rider,1000,1000,f.view,true,cancel.signal),error=>interruption==='restore'?error instanceof StartupContextError:error===reason);
 f.meshes.forEach((mesh,i)=>assert.deepEqual(Object.getOwnPropertyDescriptor(mesh,'frustumCulled'),descriptors[i]));
 assert.equal(f.rider.visible,false);assert.equal(f.renderer.getRenderTarget(),null);assert.equal(f.renderer.getScissorTest(),false);
 assert.deepEqual(f.renderer.getScissor(new Vector4()).toArray(),[7,8,900,600]);assert.equal(f.fences.length,1,'No retirement fence after a failed draw');
});

test('unculled rigid actors still obey restored-resource layer admission and batch limits',async t=>{
 const f=actorProjectionFixture(29);t.after(()=>f.dispose());const layers=f.meshes.map(mesh=>mesh.layers),flags=f.meshes.map(mesh=>Object.getOwnPropertyDescriptor(mesh,'frustumCulled'));
 // Either whole object fits, but both cannot share the existing 8 MiB batch.
 for(const mesh of f.meshes.slice(0,2))mesh.geometry.setAttribute('preparationStorage',new Float32BufferAttribute(new Float32Array(5*1024*1024/4),1));
 const stages:string[]=[];
 f.onFence(()=>{f.meshes.forEach((mesh,i)=>{assert.equal(mesh.layers,layers[i]);assert.deepEqual(Object.getOwnPropertyDescriptor(mesh,'frustumCulled'),flags[i]);});assert.equal(f.rider.visible,false);});
 await warmRideShadows(f.renderer,f.scene,f.rider,1000,1000,f.view,true,undefined,(stage,work)=>{stages.push(stage);return work();},{prepareLaunchResources:true});
 assert.deepEqual(f.frames.map(frame=>frame.drawn.length),[24,5,0,29]);
 assert.deepEqual(f.frames.map(frame=>frame.scissored),[true,true,true,false]);
 assert(f.frames[0].drawn.some(row=>row.object===f.meshes[0]));assert(!f.frames[0].drawn.some(row=>row.object===f.meshes[1]));
 assert(f.frames[1].drawn.some(row=>row.object===f.meshes[1]));
 assert.equal(new Set(f.frames.slice(0,3).flatMap(frame=>frame.drawn.map(row=>row.object))).size,29);
 assert(f.uploads.every(row=>row.frame<2),'Only selected objects upload; the final draw reuses their buffers');
 assert(stages.some(stage=>stage.includes('retire n24 ')));assert(stages.some(stage=>stage.includes('retire n5 ')));
 assert(stages.filter(stage=>stage.includes('retire n')).every(stage=>Number(stage.match(/ b(\d+) /)?.[1])<=8*1024*1024));
});
