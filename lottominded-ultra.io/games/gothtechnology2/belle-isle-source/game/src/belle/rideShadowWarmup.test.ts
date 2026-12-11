import assert from 'node:assert/strict';
import test from 'node:test';
import {
 BoxGeometry,DirectionalLight,Group,Mesh,MeshBasicMaterial,MeshDepthMaterial,PerspectiveCamera,Scene,Vector4,WebGLRenderTarget,
 type WebGLRenderer
} from 'three';
import {warmRideShadows,rideShadowWarmupReceipts} from './rideShadowWarmup.ts';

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
  const receipt=rideShadowWarmupReceipts(fake as unknown as WebGLRenderer).at(-1)!;
  assert.equal(receipt.status,'complete');assert.equal(receipt.x,433);assert.equal(receipt.z,773);
  assert.equal(receipt.passCount,1);assert.equal(receipt.passes[0].stage,'depth');assert.equal(receipt.passes[0].target,'1x1');assert.equal(receipt.fencePolls,1);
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
 const receipt=rideShadowWarmupReceipts(fake as unknown as WebGLRenderer).at(-1)!;
 assert.equal(receipt.fullLaunchDraw,fullLaunchDraw);assert.equal(receipt.passCount,1);assert.equal(receipt.passes[0].stage,'screen');assert.equal(receipt.passes[0].target,'screen');assert.equal(receipt.fencePolls,1);
 assert.deepEqual(scissor.toArray(),[7,8,900,600]);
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
 const draw:WebGLRenderer['renderBufferDirect']=(_camera,drawScene,geometry)=>{calls.push({depth:drawScene===null,count:geometry.drawRange.count});};
 const fake={shadowMap:{enabled:true,needsUpdate:false},renderBufferDirect:draw,
  getContext:()=>({isContextLost:()=>false,fenceSync:()=>({}),clientWaitSync:()=>1,ALREADY_SIGNALED:1,flush(){},deleteSync(){}}),
  getRenderTarget:()=>target,getActiveCubeFace:()=>0,getActiveMipmapLevel:()=>0,setRenderTarget:(v:WebGLRenderTarget|null)=>{target=v;},
  getScissor:(v:Vector4)=>v.copy(scissor),getScissorTest:()=>scissorTest,setScissor:(v:Vector4|number,y:number,w:number,h:number)=>{if(v instanceof Vector4)scissor.copy(v);else scissor.set(v,y,w,h);},setScissorTest:(v:boolean)=>{scissorTest=v;},
  render(active:Scene,camera:PerspectiveCamera){assert.equal(active,scene);assert.equal(rider.visible,true);assert.equal(mesh.frustumCulled,false);this.renderBufferDirect(camera,target?null!:scene,mesh.geometry,target?depth:mesh.material,mesh,null!);}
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
