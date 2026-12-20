import assert from 'node:assert/strict';
import test from 'node:test';
import {
 BoxGeometry,DirectionalLight,Group,InstancedMesh,Matrix4,Mesh,MeshBasicMaterial,MeshDepthMaterial,MeshStandardMaterial,PerspectiveCamera,Scene,Vector3,Vector4,WebGLRenderTarget,
 PointLight,SpotLight,type Object3D,type WebGLRenderer
} from 'three';
import {WebGLShadowMap} from 'three/src/renderers/webgl/WebGLShadowMap.js';
import {primeMetalPipelines,queueLaunchPrelink,warmRideShadows,rideShadowWarmupReceipts} from './rideShadowWarmup.ts';
import {NatureViewSelection,NATURE_VIEW_REFRESH_METRES} from './natureViewSelection.ts';
import {TreeInstanceVisibility,TreeShadowVisibility} from './farTreeVisibility.ts';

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
 const ranges:{start:number;count:number}[]=[];
 const nativeDraw:WebGLRenderer['renderBufferDirect']=(_camera,_scene,buffer)=>{ranges.push({...buffer.drawRange});};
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
   assert.equal(camera.type,'OrthographicCamera','depth-only calls retain the existing fallback viewpoint');
   assert.equal(lamp.target.position.x,433);
   this.renderBufferDirect(camera,scene,geometry,mesh.material,mesh,null!);
   this.renderBufferDirect(camera,null!,geometry,depth,mesh,null!);
   geometry.setDrawRange(9,13);
   // The fourth box face begins at index 18, beyond the first triangle of this range.
   this.renderBufferDirect(camera,null!,geometry,depth,mesh,geometry.groups[3]);
   assert.deepEqual(geometry.drawRange,{start:9,count:13});
   this.renderBufferDirect(camera,null!,geometry,depth,mesh,geometry.groups[4]);
   geometry.setDrawRange(9,11);
   this.renderBufferDirect(camera,null!,geometry,depth,mesh,geometry.groups[3]);
   assert.deepEqual(geometry.drawRange,{start:9,count:11});
   geometry.setDrawRange(0,Infinity);
  }
 };
 try{
  await warmRideShadows(fake as unknown as WebGLRenderer,scene,rider,433,773);
  assert.deepEqual(ranges,[{start:0,count:3},{start:18,count:3},{start:24,count:0},{start:18,count:2}]);assert.equal(geometry.drawRange.count,Infinity);
  assert.equal(fake.renderBufferDirect,nativeDraw);assert.equal(target,previousTarget);
  assert.equal(rider.visible,false);assert.equal(lamp.shadow.autoUpdate,false);
  assert.deepEqual(lamp.position.toArray(),[4,6,9]);assert.deepEqual(lamp.target.position.toArray(),[3,0,5]);
  assert.ok(deleted&&fake.shadowMap.needsUpdate);
  const receipt=rideShadowWarmupReceipts(fake as unknown as WebGLRenderer).at(-1)!;
  assert.equal(receipt.status,'complete');assert.equal(receipt.x,433);assert.equal(receipt.z,773);
  assert.equal(receipt.passCount,1);assert.equal(receipt.passes[0].stage,'depth');assert.equal(receipt.passes[0].target,'1x1');assert.equal(receipt.fencePolls,1);
 }finally{previousTarget.dispose();geometry.dispose();mesh.material.dispose();depth.dispose();}
});

for(const prelink of [false,true])for(const fullLaunchDraw of [false,true])test(`the ${prelink?'prelinked':'native'} ${fullLaunchDraw?'full':'scissored'} launch retains real shadow casters without reselecting an overhead vegetation pool`,async()=>{
 // Use Three's actual shadow traversal and the production tree selection /
 // camera-shadow union. The GL adapter records submissions, not GPU timing.
 function fixture(){
  const scene=new Scene(),rider=new Group(),view=new PerspectiveCamera(20,1,.1,200);
  view.position.set(0,4,-10);view.lookAt(0,0,10);view.layers.set(2);view.updateMatrixWorld(true);
  const lamp=new DirectionalLight();lamp.castShadow=true;lamp.layers.set(2);
  lamp.position.set(0,20,0);lamp.target.position.set(0,0,0);
  Object.assign(lamp.shadow.camera,{left:-20,right:20,top:20,bottom:-20,near:.1,far:100});
  lamp.shadow.camera.updateProjectionMatrix();
  const geometry=new BoxGeometry(1,3,1),material=new MeshStandardMaterial();
  const pool=new InstancedMesh(geometry,material,3);pool.name='Launch tree pool';
  pool.layers.set(2);pool.castShadow=true;pool.frustumCulled=false;
  rider.visible=false;scene.add(rider,lamp,lamp.target,pool);scene.updateMatrixWorld(true);
  const visibility=new TreeInstanceVisibility([pool],undefined,'near'),shadowVisibility=new TreeShadowVisibility();
  const eye=new Vector3(),matrix=new Matrix4();
  let lastX=Infinity,lastZ=Infinity,refreshes=0;
  const selection=new NatureViewSelection((x,z)=>{
   if(Math.hypot(x-lastX,z-lastZ)<NATURE_VIEW_REFRESH_METRES)return;
   lastX=x;lastZ=z;refreshes++;
   // Tree 0 is in the camera; tree 10 is only in the light's shadow
   // frustum; tree 100 is in neither. All remain authored source instances.
   pool.count=3;
   for(const [i,sx] of [0,10,100].entries())pool.setMatrixAt(i,matrix.makeTranslation(sx,0,0));
   pool.instanceMatrix.needsUpdate=true;visibility.capture();
  });
  selection.render(view.position.x,view.position.z);
  scene.onBeforeRender=(renderer,_scene,camera)=>{
   camera.getWorldPosition(eye);selection.render(eye.x,eye.z);
   visibility.render(camera,shadowVisibility.forRender(scene,renderer,camera));
  };
  let target:WebGLRenderTarget|null=null,scissorTest=false;
  const scissor=new Vector4(4,5,640,480);
  const submitted:{kind:string;instances:number[][];count:number;material:string;cameraIsLight:boolean}[]=[];
  const draw:WebGLRenderer['renderBufferDirect']=(camera,drawScene,buffer,drawMaterial,object)=>{
   assert.equal(object,pool);
   const instances=Array.from({length:pool.count},(_,i)=>Array.from(pool.instanceMatrix.array.slice(i*16,i*16+16)));
   submitted.push({kind:drawScene===null?'depth':'color',instances,count:buffer.drawRange.count,
    material:drawMaterial.type,cameraIsLight:camera===lamp.shadow.camera});
  };
  const renderer={
   shadowMap:null as unknown as WebGLShadowMap,renderBufferDirect:draw,
   compiled:[] as unknown[],
   compile(batch:Group,camera:PerspectiveCamera,world:Scene){
    assert.equal(target,null);assert.equal(camera,view);assert.equal(world,scene);
    assert.equal(this.renderBufferDirect,draw);
    assert.deepEqual(submitted.map(s=>s.kind),['depth']);
    batch.traverse(o=>{this.compiled.push(o);});
   },
   capabilities:{reversedDepthBuffer:false},xr:{isPresenting:false},localClippingEnabled:false,
   state:{setBlending(){},setScissorTest(){},viewport(){},buffers:{depth:{getReversed:()=>false,setTest(){}},color:{setClear(){}}}},
   getContext:()=>({getExtension:()=>null,isContextLost:()=>false,fenceSync:()=>({}),clientWaitSync:()=>1,ALREADY_SIGNALED:1,flush(){},deleteSync(){}}),
   getRenderTarget:()=>target,getActiveCubeFace:()=>0,getActiveMipmapLevel:()=>0,
   setRenderTarget:(value:WebGLRenderTarget|null)=>{target=value;},clear(){},
   getScissor:(v:Vector4)=>v.copy(scissor),getScissorTest:()=>scissorTest,
   setScissor:(v:Vector4|number,y:number,w:number,h:number)=>{if(v instanceof Vector4)scissor.copy(v);else scissor.set(v,y,w,h);},
   setScissorTest:(value:boolean)=>{scissorTest=value;},
   render(active:Scene,camera:Parameters<WebGLRenderer['render']>[1]){
    active.updateMatrixWorld(true);camera.updateMatrixWorld(true);
    Reflect.apply(active.onBeforeRender,active,[this,active,camera,target]);
    this.shadowMap.render([lamp],active,camera);
    if(pool.layers.test(camera.layers)){
     pool.onBeforeRender(this as unknown as WebGLRenderer,active,camera,geometry,material,null!);
     try{this.renderBufferDirect(camera,active,geometry,material,pool,null!);}
     finally{pool.onAfterRender(this as unknown as WebGLRenderer,active,camera,geometry,material,null!);}
    }
   }
  };
  renderer.shadowMap=new WebGLShadowMap(renderer as unknown as WebGLRenderer,
   {update:(object:Mesh)=>object.geometry} as never,{maxTextureSize:4096} as never);
  renderer.shadowMap.enabled=true;renderer.shadowMap.autoUpdate=false;renderer.shadowMap.needsUpdate=true;
  return {scene,rider,view,lamp,pool,renderer,submitted,refreshes:()=>refreshes,
   dispose(){geometry.dispose();material.dispose();lamp.shadow.map?.dispose();}};
 }
 const reference=fixture(),candidate=fixture();
 try{
  reference.renderer.render(reference.scene,reference.view);
  if(prelink)queueLaunchPrelink(candidate.view);
  await warmRideShadows(candidate.renderer as unknown as WebGLRenderer,candidate.scene,candidate.rider,0,0,candidate.view,fullLaunchDraw);
  assert.deepEqual(candidate.renderer.compiled,prelink?[candidate.pool]:[]);
  assert.equal(reference.refreshes(),1);assert.equal(candidate.refreshes(),1,'preparation rewrote an unrelated overhead selection');
  assert.deepEqual(candidate.submitted,reference.submitted.map(draw=>({...draw,count:draw.kind==='depth'?3:draw.count})));
  assert.deepEqual(candidate.submitted.map(draw=>({kind:draw.kind,x:draw.instances.map(matrix=>matrix[12])})),
   [{kind:'depth',x:[0,10]},{kind:'color',x:[0]}]);
  assert.equal(candidate.submitted[0].cameraIsLight,true,'depth must retain the light projection');
  assert.equal(candidate.submitted[1].cameraIsLight,false);
  assert.equal(candidate.pool.geometry.drawRange.count,Infinity);
  assert.equal(candidate.rider.visible,false);
  assert.deepEqual(candidate.lamp.position.toArray(),[0,20,0]);
  assert.deepEqual(candidate.lamp.target.position.toArray(),[0,0,0]);
  assert.equal(candidate.renderer.shadowMap.needsUpdate,true,'gameplay still refreshes its original complete shadow map');
 }finally{reference.dispose();candidate.dispose();}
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
 const receipt=rideShadowWarmupReceipts(fake as unknown as WebGLRenderer).at(-1)!;
 assert.equal(receipt.fullLaunchDraw,fullLaunchDraw);assert.equal(receipt.passCount,1);assert.equal(receipt.passes[0].stage,'screen');assert.equal(receipt.passes[0].target,'screen');assert.equal(receipt.fencePolls,1);
 assert.deepEqual(scissor.toArray(),[7,8,900,600]);
});

for(const lit of [false,true])for(const outcome of ['submitted','lost','draw error'])test('Metal '+(lit?'lit ride':'bridge')+' priming restores state without a wait or fence on '+outcome,()=>{
 const scene=new Scene(),view=new PerspectiveCamera(),geometry=new BoxGeometry(),material=new MeshBasicMaterial();
 const mesh=new Mesh(geometry,material),prior=new WebGLRenderTarget(),scissor=new Vector4(3,5,700,600);
 const actor=new Group();actor.visible=false;
 actor.add(new SpotLight(),new SpotLight(),new PointLight());
 scene.add(actor,mesh);
 let sceneryDraws=0;
 let target:WebGLRenderTarget|null=prior,clipped=false,lost=false,flushes=0;
 const shadowMap={autoUpdate:true,needsUpdate:true};
 const draw:WebGLRenderer['renderBufferDirect']=(_camera,_scene,buffer)=>{
  assert.equal(actor.visible,lit);
  sceneryDraws++;
  assert.deepEqual(buffer.drawRange,{start:18,count:3});
  if(outcome==='draw error')throw Error('draw failed');
 };
 const renderer={renderBufferDirect:draw,shadowMap,
  getRenderTarget:()=>target,getActiveCubeFace:()=>0,getActiveMipmapLevel:()=>0,
  setRenderTarget(value:WebGLRenderTarget|null){target=value;},
  getScissor:(v:Vector4)=>v.copy(scissor),getScissorTest:()=>clipped,setScissorTest(value:boolean){clipped=value;},
  setScissor(x:number|Vector4,y:number,w:number,h:number){if(typeof x==='number')scissor.set(x,y,w,h);else scissor.copy(x);},
  getContext:()=>({isContextLost:()=>lost,flush(){flushes++;lost=outcome==='lost';}}),
  render(){
   assert.equal(target,null);assert(clipped);assert.deepEqual(scissor.toArray(),[0,0,1,1]);
   assert.deepEqual(shadowMap,{autoUpdate:false,needsUpdate:false});
   this.renderBufferDirect(view,scene,geometry,material,mesh,geometry.groups[3]);
  }
 };
 geometry.setDrawRange(9,13);
 try{
  const submit=()=>primeMetalPipelines(renderer as unknown as WebGLRenderer,scene,view,lit?actor:undefined);
  if(outcome==='submitted')assert.equal(submit(),undefined);
  else assert.throws(submit,outcome==='lost'?/context lost/:/draw failed/);
  assert.equal(actor.visible,false);assert.equal(sceneryDraws,1);
  assert.equal(flushes,outcome==='draw error'?0:1);
  assert.equal(renderer.renderBufferDirect,draw);assert.equal(target,prior);assert.equal(clipped,false);
  assert.deepEqual(scissor.toArray(),[3,5,700,600]);assert.deepEqual(geometry.drawRange,{start:9,count:13});
  assert.deepEqual(shadowMap,{autoUpdate:true,needsUpdate:true});
 }finally{geometry.dispose();material.dispose();prior.dispose();}
});

test('a failed Smooth prelink restores the renderer and is not inherited by the next draw',async()=>{
 const scene=new Scene(),rider=new Group(),view=new PerspectiveCamera();
 const mesh=new Mesh(new BoxGeometry(),new MeshBasicMaterial()),hidden=mesh.clone();
 hidden.visible=false;rider.add(mesh,hidden);rider.visible=false;scene.add(rider);
 const original=new WebGLRenderTarget(4,4);
 let target:WebGLRenderTarget|null=original,draws=0,links=0;
 const direct=()=>{};
 const renderer={
  shadowMap:{enabled:false},renderBufferDirect:direct,
  getContext:()=>({isContextLost:()=>false,fenceSync:()=>({}),clientWaitSync:()=>1,ALREADY_SIGNALED:1,flush(){},deleteSync(){}}),
  getRenderTarget:()=>target,setRenderTarget:(value:WebGLRenderTarget|null)=>{target=value;},
  getActiveCubeFace:()=>0,getActiveMipmapLevel:()=>0,
  getScissor:(v:Vector4)=>v,getScissorTest:()=>false,setScissor(){},setScissorTest(){},
  compile(batch:Group){
   links++;
   const selected:unknown[]=[];batch.traverse(object=>selected.push(object));
   assert.deepEqual(selected,[mesh]);throw Error('link failed');
  },
  render(){draws++;}
 };
 try{
  const run=()=>warmRideShadows(renderer as unknown as WebGLRenderer,scene,rider,0,0,view);
  queueLaunchPrelink(view);
  await assert.rejects(run(),/link failed/);
  assert.equal(target,original);assert.equal(renderer.renderBufferDirect,direct);assert.equal(rider.visible,false);
  assert.equal(draws,0);
  await run();
  assert.equal(links,1);assert.equal(draws,1);
 }finally{original.dispose();mesh.geometry.dispose();mesh.material.dispose();}
});

for(const full of [false,true])test(`desktop Metal ${full?'full':'covered'} warmup retains original bindings and uses a single fence`,async()=>{
 const scene=new Scene(),rider=new Group(),view=new PerspectiveCamera(),auxiliary=new PerspectiveCamera();
 const geometry=new BoxGeometry(),material=new MeshBasicMaterial(),mesh=new Mesh(geometry,material);
 const ranges:{camera:unknown;start:number;count:number}[]=[];
 const draw:WebGLRenderer['renderBufferDirect']=(camera,drawScene,buffer,surface,object,group)=>{
  assert.equal(drawScene,scene);assert.equal(buffer,geometry);
  assert.equal(surface,material);assert.equal(object,mesh);assert.equal(group,geometry.groups[3]);
  ranges.push({camera,...buffer.drawRange});
 };
 let fences=0;
 const renderer={
  renderBufferDirect:draw,shadowMap:{enabled:false},getRenderTarget:()=>null,getActiveCubeFace:()=>0,getActiveMipmapLevel:()=>0,
  getScissor:(v:Vector4)=>v,getScissorTest:()=>false,setScissor(){},setScissorTest(){},setRenderTarget(){},
  getContext:()=>({isContextLost:()=>false,fenceSync(){fences++;return {};},clientWaitSync:()=>1,ALREADY_SIGNALED:1,flush(){},deleteSync(){}}),
  render(){
   this.renderBufferDirect(view,scene,geometry,material,mesh,geometry.groups[3]);
   assert.deepEqual(geometry.drawRange,{start:9,count:13});
   this.renderBufferDirect(auxiliary,scene,geometry,material,mesh,geometry.groups[3]);
  }
 };
 geometry.setDrawRange(9,13);
 try{
  await warmRideShadows(renderer as unknown as WebGLRenderer,scene,rider,0,0,view,full,false,false,true);
  assert.deepEqual(ranges,[{camera:view,start:full?9:18,count:full?13:3},{camera:auxiliary,start:9,count:13}]);
  assert.equal(fences,1);assert.equal(renderer.renderBufferDirect,draw);
  assert.deepEqual(geometry.drawRange,{start:9,count:13});
 }finally{material.dispose();geometry.dispose();}
});

for(const late of [-1,0,1,2])test('software depth groups retain the final complete shadow pass and deadline, late fence='+late,async t=>{
 const scene=new Scene(),view=new PerspectiveCamera(),rider=new Group(),lamp=new DirectionalLight();
 lamp.castShadow=true;rider.visible=false;scene.add(lamp,lamp.target,rider);
 const mesh=new Mesh(new BoxGeometry(),new MeshDepthMaterial()),batches:number[][]=[];
 let slot=0,retired=0,now=0,target:WebGLRenderTarget|null=null;
 t.mock.method(performance,'now',()=>now);
 const gl={isContextLost:()=>false,flush(){},fenceSync:()=>({}),ALREADY_SIGNALED:1,
  clientWaitSync(){if(retired===late)now+=3001;return 1;},deleteSync(){retired++;}};
 const draw:WebGLRenderer['renderBufferDirect']=()=>{assert.equal(mesh.geometry.drawRange.count,3);batches.at(-1)!.push(slot);};
 const renderer={shadowMap:{enabled:true,needsUpdate:false},getContext:()=>gl,renderBufferDirect:draw,autoClear:true,
  getRenderTarget:()=>target,setRenderTarget:(next:WebGLRenderTarget|null)=>{target=next;},getActiveCubeFace:()=>0,getActiveMipmapLevel:()=>0,
  getScissor:(v:Vector4)=>v,getScissorTest:()=>false,setScissor(){},setScissorTest(){},
  render(){
   if(!target)return;
   assert.equal(retired,batches.length+1,'selector work must retire before shadow samples');
   batches.push([]);
   for(slot=0;slot<17;slot++)this.renderBufferDirect(view,null!,mesh.geometry,mesh.material,mesh,null!);
  }};
 try{
  const result=warmRideShadows(renderer as unknown as WebGLRenderer,scene,rider,0,0,view,false,false,true);
  const all=Array.from({length:17},(_,i)=>i);
  const groups=[all.slice(0,2),all.slice(2,10),all.slice(10)];
  if(late>=0){
   await assert.rejects(result,/warmup GPU completion timed out/);
   assert.deepEqual(batches,groups.slice(0,late));
   const [receipt]=rideShadowWarmupReceipts(renderer as unknown as WebGLRenderer);
   assert.deepEqual(receipt.failedBatch,late===0?{phase:'before-depth'}:
    {phase:'depth',first:late===1?0:2,draws:late===1?2:8,total:17});
   assert.equal(receipt.screenWallMs,0);
   assert.equal(retired,late+1);
  }else{
   await result;
   assert.deepEqual(batches,[...groups,all]);
   assert.equal(retired,6,'selector, three groups, before-color and final fence');
  }
  assert.equal(target,null);assert.equal(renderer.renderBufferDirect,draw);assert.equal(rider.visible,false);
  assert.equal(mesh.geometry.drawRange.count,Infinity);assert.equal(renderer.shadowMap.needsUpdate,true);
 }finally{mesh.geometry.dispose();mesh.material.dispose();}
});

test('software startup submits every original draw in order once and fences each bounded batch',async()=>{
 const scene=new Scene(),view=new PerspectiveCamera(),rider=new Group();
 const geometry=new BoxGeometry(),material=new MeshBasicMaterial(),mesh=new Mesh(geometry,material);
 const gl={isContextLost:()=>false,fenceSync:()=>({}),clientWaitSync:()=>1,ALREADY_SIGNALED:1,
  flush(){},deleteSync(){completed++;}};
 const calls:number[][]=[];
 let slot=0,completed=0;
 const draw:WebGLRenderer['renderBufferDirect']=()=>{
  assert.equal(geometry.drawRange.count,Infinity);
  calls.at(-1)!.push(slot);
 };
 const r={
  shadowMap:{enabled:false},getContext:()=>gl,renderBufferDirect:draw,autoClear:true,
  getRenderTarget:()=>null,getActiveCubeFace:()=>0,getActiveMipmapLevel:()=>0,setRenderTarget(){},
  getScissor:(v:Vector4)=>v,getScissorTest:()=>false,setScissor(){},setScissorTest(){},
  render(){
   assert.equal(completed,calls.length+1,'prior GPU work retires before the first color batch');
   assert.equal(this.autoClear,calls.length===0);
   calls.push([]);
   for(slot=0;slot<67;slot++)this.renderBufferDirect(view,scene,geometry,material,mesh,null!);
  }
 };
 try{
  await warmRideShadows(r as unknown as WebGLRenderer,scene,rider,0,0,view,false,false,true);
  const expected=Array.from({length:67},(_,i)=>i);
  assert.deepEqual(calls.flat(),expected);
  assert.deepEqual(calls.map(batch=>batch.length),[8,8,8,8,8,8,8,8,3]);
  assert.equal(completed,calls.length+1);
  assert.equal(r.renderBufferDirect,draw);
  assert.equal(r.autoClear,true);
 }finally{geometry.dispose();material.dispose();}
});

for(const phase of ['before-color','color'] as const)test(`software ${phase} timeout stops submission and restores the renderer`,async t=>{
 const scene=new Scene(),view=new PerspectiveCamera(),rider=new Group(),mesh=new Mesh(new BoxGeometry(),new MeshBasicMaterial());
 const original=new Vector4(1,2,640,480),scissor=original.clone();
 let now=0,retired=0,drawn=0,clipping=false;
 t.mock.method(performance,'now',()=>now);
 const gl={isContextLost:()=>false,fenceSync:()=>({}),flush(){},deleteSync(){retired++;},
  ALREADY_SIGNALED:1,clientWaitSync(){if(phase==='before-color'||retired>0)now+=3001;return 1;}};
 const draw:WebGLRenderer['renderBufferDirect']=()=>{drawn++;};
 const renderer={
  autoClear:true,shadowMap:{enabled:false},getContext:()=>gl,renderBufferDirect:draw,
  getRenderTarget:()=>null,getActiveCubeFace:()=>0,getActiveMipmapLevel:()=>0,setRenderTarget(){},
  getScissor:(v:Vector4)=>v.copy(scissor),getScissorTest:()=>clipping,setScissorTest:(enabled:boolean)=>{clipping=enabled;},
  setScissor:(v:Vector4|number)=>{if(v instanceof Vector4)scissor.copy(v);else scissor.set(0,0,1,1);},
  render(){for(let i=0;i<17;i++)this.renderBufferDirect(view,scene,mesh.geometry,mesh.material,mesh,null!);}
 };
 rider.visible=false;
 try{
  await assert.rejects(warmRideShadows(renderer as unknown as WebGLRenderer,scene,rider,0,0,view,false,false,true),(e:Error)=>{
   assert.equal(e.message,'Graphics warmup GPU completion timed out');
   const details=JSON.parse(e.stack!.split('\nGPU warmup ')[1]);
   assert.deepEqual(details.software,phase==='color'?{phase,first:0,draws:8,total:17}:{phase});
   return true;
  });
  assert.equal(drawn,phase==='before-color'?0:8);
  assert.equal(retired,phase==='before-color'?1:2);
  assert.equal(renderer.autoClear,true);assert.equal(renderer.renderBufferDirect,draw);
  assert.equal(rider.visible,false);assert.equal(clipping,false);assert.deepEqual(scissor,original);
 }finally{mesh.geometry.dispose();mesh.material.dispose();}
});

test('explicit authored actor preparation restores culling and visibility even when a draw fails',async()=>{
 const scene=new Scene(),rider=new Group(),view=new PerspectiveCamera(),mesh=new Mesh(new BoxGeometry(),new MeshBasicMaterial());
 rider.add(mesh);rider.visible=false;scene.add(rider);mesh.frustumCulled=true;
 const scissor=new Vector4(2,3,10,10);let scissorTest=false;const failure=Error('draw failed');
 const fake={shadowMap:{enabled:false},getContext:()=>({isContextLost:()=>false}),renderBufferDirect(){},
 getRenderTarget:()=>null,getActiveCubeFace:()=>0,getActiveMipmapLevel:()=>0,setRenderTarget(){},getScissor:(v:Vector4)=>v.copy(scissor),getScissorTest:()=>scissorTest,setScissor:(x:Vector4|number)=>{if(x instanceof Vector4)scissor.copy(x);},setScissorTest:(v:boolean)=>{scissorTest=v;},
 render(){assert.equal(mesh.frustumCulled,false);assert.equal(rider.visible,true);throw failure;}};
 await assert.rejects(warmRideShadows(fake as unknown as WebGLRenderer,scene,rider,0,0,view,false,true),error=>error===failure);
 assert.equal(mesh.frustumCulled,true);assert.equal(rider.visible,false);assert.equal(scissorTest,false);
 mesh.geometry.dispose();mesh.material.dispose();
});

test('authored aircraft mesh preparation submits out-of-frustum depth and color bindings then restores original flags',async()=>{
 const scene=new Scene(),rider=new Group(),view=new PerspectiveCamera(),mesh=new Mesh(new BoxGeometry(),new MeshBasicMaterial());
 const depth=new MeshDepthMaterial(),lamp=new DirectionalLight();lamp.castShadow=true;
 rider.add(mesh);rider.visible=false;scene.add(rider,lamp,lamp.target);
 const scissor=new Vector4(7,8,900,600);let scissorTest=false;
 let target:WebGLRenderTarget|null=null;
 const calls:{depth:boolean;count:number}[]=[];
 let flushes=0;
 const draw:WebGLRenderer['renderBufferDirect']=(_camera,drawScene,geometry)=>{calls.push({depth:drawScene===null,count:geometry.drawRange.count});};
 const fake={shadowMap:{enabled:true,needsUpdate:false},renderBufferDirect:draw,
  getContext:()=>({isContextLost:()=>false,fenceSync:()=>({}),clientWaitSync:()=>1,ALREADY_SIGNALED:1,flush(){flushes++;},deleteSync(){}}),
  getRenderTarget:()=>target,getActiveCubeFace:()=>0,getActiveMipmapLevel:()=>0,setRenderTarget:(v:WebGLRenderTarget|null)=>{target=v;},
  getScissor:(v:Vector4)=>v.copy(scissor),getScissorTest:()=>scissorTest,setScissor:(v:Vector4|number,y:number,w:number,h:number)=>{if(v instanceof Vector4)scissor.copy(v);else scissor.set(v,y,w,h);},setScissorTest:(v:boolean)=>{scissorTest=v;},
  render(active:Scene,camera:PerspectiveCamera){assert.equal(active,scene);assert.equal(rider.visible,true);assert.equal(mesh.frustumCulled,false);
   if(!target)assert.equal(flushes,1,'submit scratch depth before preparing the launch view');
   this.renderBufferDirect(camera,target?null!:scene,mesh.geometry,target?depth:mesh.material,mesh,null!);}
 };
 try{
  await warmRideShadows(fake as unknown as WebGLRenderer,scene,rider,421,628,view,true,true);
  assert.deepEqual(calls,[{depth:true,count:3},{depth:false,count:Infinity}]);assert.equal(mesh.geometry.drawRange.count,Infinity);
  assert.equal(rider.visible,false);assert.equal(mesh.frustumCulled,true);assert.equal(fake.renderBufferDirect,draw);assert.equal(target,null);assert.equal(scissorTest,false);assert.deepEqual(scissor.toArray(),[7,8,900,600]);
 }finally{mesh.geometry.dispose();mesh.material.dispose();depth.dispose();}
});

test('warmup records nested reflection submissions without issuing another render',async()=>{
 const scene=new Scene(),rider=new Group(),view=new PerspectiveCamera();scene.add(rider);
 const target=new WebGLRenderTarget(32,16),scissor=new Vector4();let activeTarget:WebGLRenderTarget|null=null,renders=0,fences=0;
 const fake={shadowMap:{enabled:false},renderBufferDirect(){},getContext:()=>({isContextLost:()=>false,fenceSync:()=>{fences++;return {};},clientWaitSync:()=>1,ALREADY_SIGNALED:1,flush(){},deleteSync(){}}),
 getRenderTarget:()=>activeTarget,getActiveCubeFace:()=>0,getActiveMipmapLevel:()=>0,setRenderTarget:(v:WebGLRenderTarget|null)=>{activeTarget=v;},getScissor:(v:Vector4)=>v.copy(scissor),getScissorTest:()=>false,setScissor(){},setScissorTest(){},
 render(s:Scene,c:PerspectiveCamera){renders++;if(renders===1){this.setRenderTarget(target);this.render(s,c);this.setRenderTarget(null);}}};
 const original=fake.render;try{await warmRideShadows(fake as unknown as WebGLRenderer,scene,rider,1,2,view,true);
 const receipt=rideShadowWarmupReceipts(fake as unknown as WebGLRenderer).at(-1)!;
 assert.equal(renders,2);assert.equal(fences,1);assert.equal(receipt.passCount,2);assert.equal(receipt.passes[0].nested,true);assert.equal(receipt.passes[0].target,'32x16');assert.equal(receipt.passes[1].nested,false);assert.equal(fake.render,original);
 }finally{target.dispose();}
});

for(const [scenario,title] of [
 ['on-time','a ready fence can be observed before a delayed compositor callback'],
 ['late','a fence first observed after the three-second deadline fails and is released'],
 ['pending','a fence still pending at the deadline fails with its view and poll count']
])test(title,async t=>{
 let now=0,polls=0,deletes=0;
 t.mock.method(performance,'now',()=>now);
 // A busy compositor can deliver the next animation callback after our deadline.
 const original=Object.getOwnPropertyDescriptor(globalThis,'requestAnimationFrame');
 Object.defineProperty(globalThis,'requestAnimationFrame',{configurable:true,value:(callback:FrameRequestCallback)=>{
  setImmediate(()=>{now=3100;callback(now);});return 1;
 }});
 t.after(()=>{if(original)Object.defineProperty(globalThis,'requestAnimationFrame',original);else Reflect.deleteProperty(globalThis,'requestAnimationFrame');});
 const gl={
  isContextLost:()=>false,flush(){},fenceSync:()=>({}),deleteSync:()=>{deletes++;},
  TIMEOUT_EXPIRED:1,ALREADY_SIGNALED:2,CONDITION_SATISFIED:3,
  clientWaitSync:(_sync:object,flags:number,timeout:number)=>{
   assert.equal(flags,0);assert.equal(timeout,0);
   if(++polls===1)return 1;
   now=Math.max(now,scenario==='on-time'?16:3001);
   return scenario==='pending'?1:2;
  }
 };
 const renderer={
  shadowMap:{enabled:false},getContext:()=>gl,renderBufferDirect(){},
  getRenderTarget:()=>null,getActiveCubeFace:()=>0,getActiveMipmapLevel:()=>0,setRenderTarget(){},
  getScissor:(target:Vector4)=>target,getScissorTest:()=>false,setScissor(){},setScissorTest(){},render(){}
 };
 const completion=warmRideShadows(renderer as unknown as WebGLRenderer,new Scene(),new Group(),421,628,new PerspectiveCamera());
 if(scenario==='on-time'){
  await completion;assert.ok(now<3000,'fence observation waited for a late compositor callback');
 }else{
  await assert.rejects(completion,(error:Error)=>{
   assert.equal(error.message,'Graphics warmup GPU completion timed out');
   const receipt=JSON.parse(error.stack!.split('\nGPU warmup ')[1]);
   assert.deepEqual(receipt,{x:421,z:628,fullLaunchDraw:false,launchView:true,polls:2,elapsedMs:3001});
   return true;
  });
 }
 assert.equal(polls,2);assert.equal(deletes,1);
});

test('Jetson bridge arrival prelinks the selected objects before one complete screen draw and one fence',async()=>{
 const scene=new Scene(),view=new PerspectiveCamera(),rider=new Group(),sun=new DirectionalLight();
 sun.castShadow=true;scene.add(rider,sun,sun.target);
 const geometry=new BoxGeometry(),material=new MeshBasicMaterial();
 const objects=Array.from({length:87},()=>new Mesh(geometry,material));
 scene.add(...objects);
 const batches:number[]=[],selected:Object3D[]=[],drawn:Object3D[]=[];
 let target:WebGLRenderTarget|null=null,passes=0,fences=0,clipped=false;
 const gl={isContextLost:()=>false,getExtension:()=>null,
  flush(){assert.ok(drawn.length===0||drawn.length===objects.length,'no partial screen flush on desktop');},
  deleteSync(){},ALREADY_SIGNALED:1,
  fenceSync(){assert.equal(drawn.length,objects.length);fences++;return {};},clientWaitSync:()=>1};
 const draw:WebGLRenderer['renderBufferDirect']=(_camera,_world,buffer,_material,object)=>{
  assert.equal(target,null);assert.equal(clipped,false);assert.equal(buffer.drawRange.count,Infinity);
  assert.equal(selected.length,objects.length);drawn.push(object);
 };
 const renderer={
  shadowMap:{enabled:true,needsUpdate:false},renderBufferDirect:draw,getContext:()=>gl,
  getRenderTarget:()=>target,setRenderTarget:(value:WebGLRenderTarget|null)=>{target=value;},
  getActiveCubeFace:()=>0,getActiveMipmapLevel:()=>0,getScissor:(v:Vector4)=>v,
  getScissorTest:()=>clipped,setScissorTest:(flag:boolean)=>{clipped=flag;},setScissor(){},
  compile(batch:Group,camera:PerspectiveCamera,world:Scene){
   assert.equal(camera,view);assert.equal(world,scene);assert.equal(target,null);assert.equal(drawn.length,0);
   const start=selected.length;batch.traverse(o=>selected.push(o));batches.push(selected.length-start);
  },
  render(){
   passes++;
   for(const object of objects)renderer.renderBufferDirect(view,scene,geometry,material,object,geometry.groups[0]);
  }
 } as unknown as WebGLRenderer;
 try{
  queueLaunchPrelink(view);
  await warmRideShadows(renderer,scene,rider,421,628,view,true,false,false,true);
  assert.deepEqual(batches,[48,39]);assert.deepEqual(selected,objects);assert.deepEqual(drawn,objects);
  assert.equal(passes,2);assert.equal(fences,1);assert.equal(renderer.renderBufferDirect,draw);
  const [receipt]=rideShadowWarmupReceipts(renderer);
  assert.equal(receipt.prelink?.drawables,87);assert.ok(receipt.prelink.wallMs>=0);
  receipt.prelink.drawables=0;
  assert.equal(rideShadowWarmupReceipts(renderer)[0].prelink?.drawables,87);
  assert.equal(receipt.status,'complete');
 }finally{geometry.dispose();material.dispose();}
});

test('tablet bridge view flushes bounded submissions in one full render and still fences the tail',async()=>{
 const scene=new Scene(),view=new PerspectiveCamera(),rider=new Group();scene.add(rider);
 const draws:number[]=[],flushes:number[]=[];let renders=0,fences=0;
 const gl={isContextLost:()=>false,fenceSync(){fences++;return {};},clientWaitSync:()=>1,ALREADY_SIGNALED:1,
  flush(){flushes.push(draws.length);},deleteSync(){}};
 const draw=(_v:unknown,_s:unknown,_g:unknown,_m:unknown,id:number)=>{draws.push(id);};
 const renderer={getContext:()=>gl,shadowMap:{enabled:false},getRenderTarget:()=>null,getActiveCubeFace:()=>0,getActiveMipmapLevel:()=>0,
  getScissor:(v:Vector4)=>v,getScissorTest:()=>false,setScissorTest(){},setScissor(){},setRenderTarget(){},
  renderBufferDirect:draw,render(){
   renders++;
   for(let i=0;i<39;i++)this.renderBufferDirect(view,scene,null,null,i);
  }};
 queueLaunchPrelink(view);
 await warmRideShadows(renderer as unknown as WebGLRenderer,scene,rider,223,406,view,true);
 assert.deepEqual(draws,Array.from({length:39},(_,i)=>i));assert.equal(renders,1);
 assert.deepEqual(flushes,[16,32,39]);assert.equal(fences,1);assert.equal(renderer.renderBufferDirect,draw);
});

test('cold native tablet station submits all covered draws and retains one final fence per view',async()=>{
 const scene=new Scene(),view=new PerspectiveCamera(),rider=new Group();scene.add(rider);
 const frames:number[][]=[];let clipped=false,fences=0;
 const gl={isContextLost:()=>false,fenceSync(){fences++;return {};},clientWaitSync:()=>1,ALREADY_SIGNALED:1,flush(){},deleteSync(){}};
 const draw=(_v:unknown,_s:unknown,_g:unknown,_m:unknown,id:number)=>{frames.at(-1)!.push(id);};
 const renderer={getContext:()=>gl,shadowMap:{enabled:false},getRenderTarget:()=>null,getActiveCubeFace:()=>0,getActiveMipmapLevel:()=>0,
  getScissor:(v:Vector4)=>v,getScissorTest:()=>clipped,setScissorTest(v:boolean){clipped=v;},setScissor(){},setRenderTarget(){},
  renderBufferDirect:draw,render(){
   assert.equal(clipped,frames.length===0);
   frames.push([]);
   for(let i=0;i<78;i++)this.renderBufferDirect(view,scene,null,null,i);
  }};
 queueLaunchPrelink(view,true);
 for(const x of [223,399])await warmRideShadows(renderer as unknown as WebGLRenderer,scene,rider,x,406,view,true);
 const all=Array.from({length:78},(_,i)=>i);
 assert.deepEqual(frames,[all,all,all]);
 assert.equal(fences,2);assert.equal(renderer.renderBufferDirect,draw);assert.equal(clipped,false);
});

for(const outcome of ['ready','draw error','late'] as const)test('native cold berth keeps authored hull draws and original completion · '+outcome,async t=>{
 const scene=new Scene(),view=new PerspectiveCamera(),rider=new Group(),hull=new Mesh(),unculled=new Mesh(),detached=new Mesh();
 const previousTarget=new WebGLRenderTarget(4,4),original=new Vector4(2,3,80,60),scissor=original.clone();
 scene.add(rider,hull,unculled);rider.visible=false;unculled.frustumCulled=false;
 let target:WebGLRenderTarget|null=previousTarget,clipped=false,now=0,fences=0,deletes=0,polls=0;
 t.mock.method(performance,'now',()=>now);
 const shadowMap={enabled:false,autoUpdate:true,needsUpdate:true};
 const frames:Object3D[][]=[];
 const draw:WebGLRenderer['renderBufferDirect']=(_v,_s,_g,_m,object)=>{frames.at(-1)!.push(object);};
 const gl={getExtension:()=>null,isContextLost:()=>false,flush(){},fenceSync(){fences++;return {};},deleteSync(){deletes++;},
  ALREADY_SIGNALED:1,clientWaitSync(){polls++;if(outcome==='late')now=3001;return 1;}};
 const renderer={getContext:()=>gl,shadowMap,renderBufferDirect:draw,
  getRenderTarget:()=>target,getActiveCubeFace:()=>0,getActiveMipmapLevel:()=>0,
  setRenderTarget:(value:WebGLRenderTarget|null)=>{target=value;},
  getScissor:(v:Vector4)=>v.copy(scissor),getScissorTest:()=>clipped,
  setScissorTest:(value:boolean)=>{clipped=value;},
  setScissor:(v:Vector4|number,y:number,w:number,h:number)=>{if(v instanceof Vector4)scissor.copy(v);else scissor.set(v,y,w,h);},
  compile(){},
  render(){
   assert.equal(fences,0);assert.equal(target,null);assert.equal(rider.visible,true);
   frames.push([]);
   const cold=frames.length===1;
   assert.equal(clipped,cold);assert.equal(hull.frustumCulled,!cold);
   assert.equal(unculled.frustumCulled,false);assert.equal(detached.frustumCulled,true);
   if(cold){assert.equal(shadowMap.autoUpdate,false);assert.equal(shadowMap.needsUpdate,false);}
   if(cold)this.renderBufferDirect(view,scene,hull.geometry,hull.material as MeshBasicMaterial,hull,null!);
   this.renderBufferDirect(view,scene,unculled.geometry,unculled.material as MeshBasicMaterial,unculled,null!);
   if(cold&&outcome==='draw error')throw Error('cold draw failed');
  }};
 try{
  queueLaunchPrelink(view,true,[hull,unculled,detached]);
  const work=warmRideShadows(renderer as unknown as WebGLRenderer,scene,rider,0,0,view,true);
  if(outcome==='ready')await work;
  else await assert.rejects(work,outcome==='draw error'?/cold draw failed/:/Graphics warmup GPU completion timed out/);
  assert.deepEqual(frames,outcome==='draw error'?[[hull,unculled]]:[[hull,unculled],[unculled]]);
  assert.equal(fences,outcome==='draw error'?0:1);assert.equal(deletes,fences);assert.equal(polls,fences);
  assert.equal(hull.frustumCulled,true);assert.equal(unculled.frustumCulled,false);assert.equal(detached.frustumCulled,true);
  assert.equal(rider.visible,false);assert.equal(renderer.renderBufferDirect,draw);assert.equal(target,previousTarget);
  assert.equal(clipped,false);assert.deepEqual(scissor,original);assert.deepEqual(shadowMap,{enabled:false,autoUpdate:true,needsUpdate:true});
 }finally{previousTarget.dispose();for(const mesh of [hull,unculled,detached]){mesh.geometry.dispose();(mesh.material as MeshBasicMaterial).dispose();}}
});

for(const cause of ['submit','poll','context-loss'] as const)test('software before-depth failure keeps its own fence timing and original rejection · '+cause,async t=>{
 const scene=new Scene(),view=new PerspectiveCamera(),rider=new Group(),lamp=new DirectionalLight();
 lamp.castShadow=true;rider.visible=false;scene.add(lamp,lamp.target,rider);
 let now=0,target:WebGLRenderTarget|null=null,lost=false,cleared=0;
 const calls:string[]=[];
 t.mock.method(performance,'now',()=>now);
 const gl={isContextLost:()=>lost,
  fenceSync(){calls.push('fence');if(cause==='submit')now=3001;if(cause==='context-loss')lost=true;return {};},
  flush(){calls.push('flush');},ALREADY_SIGNALED:1,
  clientWaitSync(){calls.push('poll');if(cause==='poll')now=3001;return 1;},
  deleteSync(){calls.push('delete');cleared++;}};
 const draw:WebGLRenderer['renderBufferDirect']=()=>{assert.fail('before-depth failure must not draw');};
 const renderer={shadowMap:{enabled:true,needsUpdate:false},getContext:()=>gl,renderBufferDirect:draw,autoClear:true,
  getRenderTarget:()=>target,setRenderTarget:(next:WebGLRenderTarget|null)=>{target=next;},getActiveCubeFace:()=>0,getActiveMipmapLevel:()=>0,
  getScissor:(v:Vector4)=>v,getScissorTest:()=>false,setScissor(){},setScissorTest(){},
  render(){assert.fail('before-depth failure must not render');}};
 const gameRenderer=renderer as unknown as WebGLRenderer;
 await assert.rejects(warmRideShadows(gameRenderer,scene,rider,0,0,view,false,false,true),
  cause==='context-loss'?/context lost/i:/Graphics warmup GPU completion timed out/);
 const [row]=rideShadowWarmupReceipts(gameRenderer);
 assert.equal(row.status,'failed');assert.equal(row.passCount,0);assert.equal(row.depthWallMs,0);
 assert.deepEqual({submit:row.fenceSubmitCpuMs,poll:row.fencePollCpuMs,polls:row.fencePolls,wall:row.fenceWallMs,gap:row.maxPollGapMs},
  {submit:0,poll:0,polls:0,wall:0,gap:0},'do not mislabel this as the final completion fence');
 if(cause==='context-loss'){
  assert.match(row.error!,/context lost/i);assert.equal(row.failedBatchFence,undefined);
  assert.equal(cleared,0,'do not delete syncs from a lost context');
 }else{
  assert.deepEqual(row.failedBatch,{phase:'before-depth'});
  const expected={fenceSubmitCpuMs:cause==='submit'?3001:0,fencePollCpuMs:cause==='poll'?3001:0,
   fencePolls:cause==='poll'?1:0,fenceWallMs:3001,maxPollGapMs:0};
  assert.deepEqual(row.failedBatchFence,expected);
  assert.deepEqual(calls,cause==='submit'?['fence','flush','delete']:['fence','flush','poll','delete']);
  assert.equal(cleared,1);
  row.failedBatchFence!.fencePolls=99;
  assert.deepEqual(rideShadowWarmupReceipts(gameRenderer)[0].failedBatchFence,expected,'returned metrics are defensive copies');
 }
 assert.equal(target,null);assert.equal(renderer.renderBufferDirect,draw);assert.equal(rider.visible,false);
});
