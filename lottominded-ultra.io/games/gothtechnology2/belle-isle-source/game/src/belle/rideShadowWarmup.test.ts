import assert from 'node:assert/strict';
import test from 'node:test';
import {
 BoxGeometry,Color,DirectionalLight,Group,InstancedMesh,Mesh,MeshBasicMaterial,MeshDepthMaterial,MeshStandardMaterial,PerspectiveCamera,Scene,Vector4,WebGLRenderTarget,
 type WebGLRenderer
} from 'three';
import {prepareLaunchColorPrograms,warmRideShadows,withRideWarmupPose} from './rideShadowWarmup.ts';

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

test('aerial preparation places the original model at the observed coordinates and restores matrices on failure',async()=>{
 const scene=new Scene(),rider=new Group(),child=new Group();scene.add(rider);rider.add(child);
 rider.position.set(12,3,17);rider.rotation.set(.15,.8,.12,'YXZ');child.position.set(1,2,3);
 scene.updateMatrixWorld(true);child.matrixWorldAutoUpdate=false;
 const pos=rider.position.toArray(),q=rider.quaternion.toArray(),matrix=rider.matrix.toArray(),world=child.matrixWorld.toArray();
 await assert.rejects(withRideWarmupPose(rider,{x:421.6,y:25,z:627.4,heading:1},async()=>{
  assert.deepEqual(rider.position.toArray(),[421.6,25,627.4]);
  assert.notDeepEqual(child.matrixWorld.toArray(),world);throw Error('test failure');
 }),/test failure/);
 assert.deepEqual(rider.position.toArray(),pos);assert.deepEqual(rider.quaternion.toArray(),q);
 assert.deepEqual(rider.matrix.toArray(),matrix);assert.deepEqual(child.matrixWorld.toArray(),world);assert.equal(child.matrixWorldAutoUpdate,false);
});
test('strict color warmup verifies the actual reused program and refuses an absent rider draw',async()=>{
 const scene=new Scene(),rider=new Group(),mesh=new Mesh(new BoxGeometry(),new MeshBasicMaterial()),view=new PerspectiveCamera();
 scene.add(rider);rider.add(mesh);rider.visible=false;let reflected=0,drawRider=true,linked=true;
 const handle={},program={program:handle,getUniforms(){reflected++;}};
 const fake={
  shadowMap:{enabled:false},renderBufferDirect(..._args:unknown[]){},
  properties:{get(){return {currentProgram:program};}},
  getContext:()=>({isContextLost:()=>false,fenceSync:()=>({}),clientWaitSync:()=>1,ALREADY_SIGNALED:1,TIMEOUT_EXPIRED:2,flush(){},deleteSync(){},LINK_STATUS:2,getExtension:()=>({COMPLETION_STATUS_KHR:1}),getProgramParameter:(p:object,key:number)=>{assert.equal(p,handle);return key===1||linked;}}),
  getRenderTarget:()=>null,getActiveCubeFace:()=>0,getActiveMipmapLevel:()=>0,
  getScissor:(target:Vector4)=>target.set(0,0,10,10),getScissorTest:()=>false,setScissor(){},setScissorTest(){},setRenderTarget(){},
  render(s:Scene,c:PerspectiveCamera){if(drawRider)this.renderBufferDirect(c,s,mesh.geometry,mesh.material,mesh,null);}
 };
 const warm=()=>warmRideShadows(fake as unknown as WebGLRenderer,scene,rider,0,0,view,false,true);
 await warm();assert.equal(reflected,1);assert.equal(rider.visible,false);
 linked=false;await assert.rejects(warm(),{name:'ShaderCompilationException',code:'SHADER_PROGRAM_NOT_READY',message:/program was not ready/});assert.equal(rider.visible,false);
 linked=true;drawRider=false;await assert.rejects(warm(),{name:'ResourceNotReadyException',code:'RESOURCE_NOT_READY',message:/did not exercise/});assert.equal(rider.visible,false);
 mesh.geometry.dispose();mesh.material.dispose();
});

import {VehicleReadinessError,vehicleFailure,vehicleReadinessError,vehicleShaderPreparationError} from './vehicleReadiness.ts';
test('mount readiness errors retain their underlying code and distinguish resource, shader and GPU timeout',()=>{
 const gpu=new VehicleReadinessError('GPU_FENCE_TIMEOUT','Fence did not retire');
 assert.equal(vehicleReadinessError(gpu,'SHADER_COMPILATION_FAILED'),gpu);
 assert.deepEqual(vehicleFailure(gpu),{code:'GPU_FENCE_TIMEOUT',name:'GpuDriverTimeoutException',message:'Fence did not retire'});
 assert.equal(vehicleFailure(new VehicleReadinessError('SHADER_PROGRAM_NOT_READY','Link incomplete')).name,'ShaderCompilationException');
 assert.equal(vehicleFailure(vehicleReadinessError(Error('Model missing'),'RESOURCE_NOT_READY')).name,'ResourceNotReadyException');
 const abort=new DOMException('Aborted','AbortError');
 assert.equal(vehicleReadinessError(abort,'RESOURCE_NOT_READY'),abort);
 assert.equal(vehicleFailure(abort).code,'MOUNT_CANCELLED');
});

test('classifies original scene preparation errors without modifying its pinned source',()=>{
 for(const [message,code] of [
  ['WebGL context lost during island preparation','GPU_CONTEXT_LOST'],
  ['Island shader link failed: bad link','SHADER_COMPILATION_FAILED'],
  ['Graphics preparation took too long while compiling shader batch 2/4. Please try starting again.','SHADER_PREPARATION_TIMEOUT'],
  ['Graphics preparation took too long while uploading scene textures. Please try starting again.','RESOURCE_TIMEOUT'],
  ['Unclassified preparation failure','MOUNT_FAILED']
 ]){
  const original=Error(message),classified=vehicleShaderPreparationError(original);
  assert.equal(vehicleFailure(classified).code,code);
  assert.equal(classified.message,message);assert.equal(classified.cause,original);
 }
 const typed=new VehicleReadinessError('GPU_FENCE_TIMEOUT','Fence did not retire');
 assert.equal(vehicleShaderPreparationError(typed),typed);
});

// The diagnostic must not grant readiness when only the earlier commands
// finish. The final fence remains mandatory, with no extra flush or wait.
for(const [precedingRetired,earlierRetired] of [[false,false],[true,false],[true,true]])test(`strict warmup reports preceding ${precedingRetired?'retired':'pending'} and depth ${earlierRetired?'retired':'pending'} checkpoints on final fence timeout`,async t=>{
 const scene=new Scene(),rider=new Group(),lamp=new DirectionalLight(),view=new PerspectiveCamera();
 const mesh=new Mesh(new BoxGeometry(),new MeshBasicMaterial()),depth=new MeshDepthMaterial();
 rider.add(mesh);scene.add(rider,lamp,lamp.target);lamp.castShadow=true;rider.visible=false;
 let created=0,flushed=0;const deleted:number[]=[],polls:number[]=[];let renderTarget:WebGLRenderTarget|null=null;
 const gl={isContextLost:()=>false,SYNC_GPU_COMMANDS_COMPLETE:1,ALREADY_SIGNALED:2,CONDITION_SATISFIED:3,TIMEOUT_EXPIRED:4,
  fenceSync:()=>++created,flush(){flushed++;},deleteSync:(id:number)=>deleted.push(id),
  clientWaitSync:(id:number,flags:number,timeout:number)=>{assert.equal(flags,0);assert.equal(timeout,0);polls.push(id);return (id===1&&precedingRetired)||(id===2&&earlierRetired)?2:4;}};
 const fake={shadowMap:{enabled:true,needsUpdate:false},renderBufferDirect(..._args:unknown[]){},properties:{get:()=>({})},
  getContext:()=>gl,getRenderTarget:()=>renderTarget,getActiveCubeFace:()=>0,getActiveMipmapLevel:()=>0,
  setRenderTarget:(value:WebGLRenderTarget|null)=>{renderTarget=value;},getScissor:(v:Vector4)=>v.set(0,0,10,10),getScissorTest:()=>false,setScissor(){},setScissorTest(){},
  render(s:Scene,c:PerspectiveCamera){if(renderTarget)this.renderBufferDirect(c,null,mesh.geometry,depth,mesh,null);else this.renderBufferDirect(c,s,mesh.geometry,mesh.material,mesh,null);}};
 let calls=0;t.mock.method(performance,'now',()=>calls++===0?0:3001);
 try{
  await assert.rejects(warmRideShadows(fake as unknown as WebGLRenderer,scene,rider,0,0,view,false,true),{code:'GPU_FENCE_TIMEOUT',message:new RegExp('initial depth checkpoint='+(earlierRetired?'retired':'pending')+'; preceding commands checkpoint='+(precedingRetired?'retired':'pending'))});
  assert.equal(created,3);assert.equal(flushed,1);assert.deepEqual(polls,[3,2,1]);assert.deepEqual(deleted,[3,2,1]);assert.equal(rider.visible,false);assert.equal(renderTarget,null);
 }finally{mesh.geometry.dispose();mesh.material.dispose();depth.dispose();}
});

test('full launch checks the actual instanced shore grass program before releasing preparation',async t=>{
 const scene=new Scene(),rider=new Group(),view=new PerspectiveCamera();
 const material=new MeshStandardMaterial({name:'Shore bank grass'}),geometry=new BoxGeometry();
 const grass=new InstancedMesh(geometry,material,2);grass.setColorAt(0,new Color(0xffffff));grass.count=1;scene.add(rider,grass);
 const handle={},program={program:handle,id:17,cacheKey:'real-shore-distance-settle-v1',getUniforms(){reflected++;if(loseAfterReflection)lost=true;}};
 let reflected=0,linked=true,completed=true,hasProgram=true,lost=false,loseAfterReflection=false;const calls:number[]=[];
 const messages:string[]=[];t.mock.method(console,'info',(message:string)=>{messages.push(message);});
 const fake={shadowMap:{enabled:false},renderBufferDirect(..._args:unknown[]){},
  properties:{get:()=>hasProgram?{currentProgram:program}:{}},
  getContext:()=>({isContextLost:()=>lost,fenceSync:()=>({}),clientWaitSync:()=>1,ALREADY_SIGNALED:1,TIMEOUT_EXPIRED:2,flush(){},deleteSync(){},
   LINK_STATUS:3,getExtension:()=>({COMPLETION_STATUS_KHR:4}),getProgramParameter:(p:object,k:number)=>{assert.equal(p,handle);calls.push(k);return k===4?completed:linked;}}),
  getRenderTarget:()=>null,getActiveCubeFace:()=>0,getActiveMipmapLevel:()=>0,
  getScissor:(v:Vector4)=>v.set(0,0,10,10),getScissorTest:()=>false,setScissor(){},setScissorTest(){},setRenderTarget(){},
  render(s:Scene,c:PerspectiveCamera){this.renderBufferDirect(c,s,geometry,material,grass,null);}};
 const warm=()=>warmRideShadows(fake as unknown as WebGLRenderer,scene,rider,0,0,view,true,false);
 try{
  await warm();assert.deepEqual(calls,[4,3]);assert.equal(reflected,1);assert.equal(grass.count,1);
  assert.match(messages[0],/"programId":17/);assert.match(messages[0],/"instanceColor":true/);assert.match(messages[0],/"linked":true/);
  calls.length=0;completed=false;
  await assert.rejects(warm(),{code:'SHADER_PROGRAM_NOT_READY',message:/Shore bank grass/});assert.deepEqual(calls,[4]);
  completed=true;linked=false;await assert.rejects(warm(),{code:'SHADER_PROGRAM_NOT_READY',message:/Shore bank grass/});
  linked=true;hasProgram=false;await assert.rejects(warm(),{code:'SHADER_PROGRAM_NOT_READY',message:/no program handle/});
  // An empty original pool is not proof of any shader, nor a fabricated draw.
  grass.count=0;calls.length=0;await warm();assert.deepEqual(calls,[]);assert.equal(messages.length,1);
  grass.count=1;hasProgram=true;loseAfterReflection=true;
  await assert.rejects(warm(),{code:'GPU_CONTEXT_LOST',message:/reflection lost/});assert.equal(messages.length,1);
 }finally{grass.dispose();geometry.dispose();material.dispose();}
});

test('loss during the depth draw stops launch rendering and new GL target binds',async()=>{
 const scene=new Scene(),rider=new Group(),lamp=new DirectionalLight(),view=new PerspectiveCamera();
 lamp.castShadow=true;scene.add(rider,lamp,lamp.target);rider.visible=false;
 let lost=false,rendered=0,created=0,bound=0,deleted=0;
 const draw=()=>{};
 const fake={shadowMap:{enabled:true,needsUpdate:false},renderBufferDirect:draw,
  getContext:()=>({isContextLost:()=>lost,fenceSync:()=>++created,deleteSync:()=>{deleted++;}}),
  getRenderTarget:()=>null,getActiveCubeFace:()=>0,getActiveMipmapLevel:()=>0,
  getScissor:(v:Vector4)=>v.set(0,0,10,10),getScissorTest:()=>false,setScissor(){},setScissorTest(){},
  setRenderTarget(){assert.equal(lost,false);bound++;},render(){rendered++;lost=true;}};
 await assert.rejects(warmRideShadows(fake as unknown as WebGLRenderer,scene,rider,0,0,view,false,true),{code:'GPU_CONTEXT_LOST'});
 assert.equal(rendered,1);assert.equal(created,1);assert.equal(bound,1);assert.equal(deleted,0);
 assert.equal(rider.visible,false);assert.equal(fake.renderBufferDirect,draw);
});

test('parallel launch preparation keeps every new variant, validates links before reflection and leaves scene ownership intact',async()=>{
 const scene=new Scene(),view=new PerspectiveCamera(),material=new MeshBasicMaterial(),geometry=new BoxGeometry();
 const visible=new Mesh(geometry,material),hidden=new Mesh(geometry,material),distant=new Mesh(geometry,material);
 visible.position.z=-5;hidden.position.z=-5;hidden.visible=false;distant.position.set(10000,0,-5);scene.add(visible,hidden,distant);
 const events:string[]=[],old={},first={},second={};
 const programs:{program:object;getUniforms():void}[]=[{program:old,getUniforms(){assert.fail('existing program re-reflected');}}];
 let supported=true,linked=true;
 const gl={isContextLost:()=>false,getExtension:()=>supported?{COMPLETION_STATUS_KHR:1}:null,LINK_STATUS:2,
  flush(){events.push('flush');},getProgramParameter(handle:object,key:number){events.push((handle===first?'first':'second')+':'+key);return key===1||linked;},
  getProgramInfoLog(){return 'test link failure';}};
 const fake={info:{programs},compile(root:Group,camera:PerspectiveCamera,target:Scene){
  assert.equal(camera,view);assert.equal(target,scene);const selected:unknown[]=[];root.traverse(object=>selected.push(object));
  assert.deepEqual(selected,[visible]);assert.equal(visible.parent,scene);events.push('compile');
  programs.push({program:first,getUniforms(){events.push('first:reflect');}},{program:second,getUniforms(){events.push('second:reflect');}});
 }};
 const warm=()=>prepareLaunchColorPrograms(fake as unknown as WebGLRenderer,scene,view,gl as unknown as WebGL2RenderingContext);
 try{
  supported=false;await warm();assert.deepEqual(events,[]);
  supported=true;await warm();
  assert.deepEqual(events,['compile','flush','first:1','first:2','first:reflect','second:1','second:2','second:reflect']);
  assert.equal(visible.parent,scene);assert.equal(hidden.visible,false);assert.equal(distant.position.x,10000);
  events.length=0;programs.splice(1);linked=false;
  await assert.rejects(warm(),{code:'SHADER_PROGRAM_NOT_READY',message:/test link failure/});
  assert.deepEqual(events,['compile','flush','first:1','first:2']);
 }finally{geometry.dispose();material.dispose();}
});

test('launch timeout names the stage and retains only unfinished handles for retry',async()=>{
 const scene=new Scene(),view=new PerspectiveCamera(),material=new MeshBasicMaterial(),geometry=new BoxGeometry();
 const mesh=new Mesh(geometry,material);mesh.position.z=-5;scene.add(mesh);
 const handle={},programs:{program:object;id:number;name:string;cacheKey:string;getUniforms():void}[]=[];
 let clock=0,first=true,polls=0,reflections=0;
 const reports:{stage:string;passed:boolean;remaining:number;newPrograms:number;submissionMs:number;variants:{id:number|null;state:string}[]}[]=[];
 const gl={isContextLost:()=>false,getExtension:()=>({COMPLETION_STATUS_KHR:1}),LINK_STATUS:2,
  flush(){},getProgramParameter(_handle:object,key:number){if(key===1)polls++;return true;}};
 const fake={info:{programs},compile(){
  if(first){first=false;programs.push({program:handle,id:71,name:'test material',cacheKey:'variant-71',getUniforms(){reflections++;}});clock+=3001;}
 }};
 const warm=()=>prepareLaunchColorPrograms(fake as unknown as WebGLRenderer,scene,view,gl as unknown as WebGL2RenderingContext,
  {clock:()=>clock,report:report=>{reports.push(report);}});
 try{
  await assert.rejects(warm(),{code:'SHADER_PREPARATION_TIMEOUT',message:/compile submission/});
  assert.equal(reports[0].submissionMs,3001);assert.equal(reports[0].remaining,1);
  assert.equal(reports[0].variants[0].id,71);assert.equal(polls,0);assert.equal(reflections,0);
  await warm();assert.equal(reports[1].newPrograms,0);assert.equal(reports[1].remaining,0);assert.equal(reports[1].passed,true);
  assert.equal(polls,1);assert.equal(reflections,1);
  await warm();assert.equal(polls,1);assert.equal(reflections,1);
 }finally{geometry.dispose();material.dispose();}
});

test('actual launch reuses only the exact just-verified program after the original GPU fence',async t=>{
 t.mock.method(console,'info',()=>{});
 for(const mode of ['same','wrapper','method','context','untracked'] as const){
  const scene=new Scene(),rider=new Group(),view=new PerspectiveCamera(),canvas=new EventTarget();
  const material=new MeshStandardMaterial({name:'Shore bank grass'}),geometry=new BoxGeometry();
  const grass=new InstancedMesh(geometry,material,2);grass.count=1;grass.position.z=-5;scene.add(rider,grass);
  const handle={},calls:number[]=[],events:string[]=[];
  let reflected=0;
  const original={program:handle,getUniforms(){reflected++;}};
  let actual=original;
  const programs:(typeof original)[]=[];
  const gl={isContextLost:()=>false,getExtension:()=>({COMPLETION_STATUS_KHR:4}),LINK_STATUS:3,
   getProgramParameter(p:object,k:number){assert.equal(p,handle);calls.push(k);return true;},
   SYNC_GPU_COMMANDS_COMPLETE:5,ALREADY_SIGNALED:1,TIMEOUT_EXPIRED:2,
   fenceSync(){events.push('fence');return {};},clientWaitSync(){events.push('retired');return 1;},flush(){},deleteSync(){}};
  const fake={domElement:mode==='untracked'?undefined:canvas,info:{programs},shadowMap:{enabled:false},
   properties:{get:()=>({currentProgram:actual})},getContext:()=>gl,
   compile(){programs.push(original);},renderBufferDirect(..._args:unknown[]){events.push('draw');},
   getRenderTarget:()=>null,getActiveCubeFace:()=>0,getActiveMipmapLevel:()=>0,
   getScissor:(v:Vector4)=>v.set(0,0,10,10),getScissorTest:()=>false,setScissor(){},setScissorTest(){},setRenderTarget(){},
   render(s:Scene,c:PerspectiveCamera){
    if(mode==='wrapper'){actual={program:handle,getUniforms(){reflected++;}};programs[0]=actual;}
    if(mode==='method')original.getUniforms=()=>{reflected++;};
    if(mode==='context')canvas.dispatchEvent(new Event('webglcontextrestored'));
    this.renderBufferDirect(c,s,geometry,material,grass,null);
   }};
  try{
   const work=warmRideShadows(fake as unknown as WebGLRenderer,scene,rider,0,0,view,true,false);
   if(mode==='context'){await assert.rejects(work,{code:'GPU_CONTEXT_LOST'});continue;}
   await work;
   assert.deepEqual(events,['draw','fence','retired']);
   assert.deepEqual(calls,mode==='same'?[4,3]:[4,3,4,3]);
   assert.equal(reflected,mode==='same'?1:2);
  }finally{grass.dispose();geometry.dispose();material.dispose();}
 }
});
