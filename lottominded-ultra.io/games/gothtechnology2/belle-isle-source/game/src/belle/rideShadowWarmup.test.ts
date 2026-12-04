import assert from 'node:assert/strict';
import test from 'node:test';
import {
 BoxGeometry,DirectionalLight,Group,Mesh,MeshBasicMaterial,MeshDepthMaterial,PerspectiveCamera,Scene,Vector4,WebGLRenderTarget,
 type WebGLRenderer
} from 'three';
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
