import assert from 'node:assert/strict';
import test from 'node:test';
import {
 BoxGeometry,DirectionalLight,Group,Mesh,MeshBasicMaterial,MeshDepthMaterial,PerspectiveCamera,Scene,Vector4,WebGLRenderTarget,
 type WebGLRenderer
} from 'three';
import {warmRideShadows} from './rideShadowWarmup.ts';
import {beginWarmupProgramBatch} from './shadowProgramReadiness.ts';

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

test('native loading prepares only newly submitted real shadow-depth programs',async()=>{
 const scene=new Scene(),rider=new Group(),lamp=new DirectionalLight();
 scene.add(rider,lamp,lamp.target);lamp.castShadow=true;
 const geometry=new BoxGeometry(),material=new MeshDepthMaterial();
 let target:WebGLRenderTarget|null=null,reflections=0,links=0;
 const info={programs:[] as {program:WebGLProgram;getUniforms():unknown}[]};
 const depthProgram={program:{} as WebGLProgram,getUniforms(){reflections++;}};
 const gl={
  LINK_STATUS:35714,isContextLost:()=>false,getExtension:()=>null,
  getProgramParameter:(_p:WebGLProgram,mode:number)=>{assert.equal(mode,35714);links++;return true;},
  flush(){},fenceSync:()=>({}),clientWaitSync:()=>1,ALREADY_SIGNALED:1,TIMEOUT_EXPIRED:2,deleteSync(){}
 };
 const fake={
  info,renderBufferDirect(_camera:unknown,_scene:unknown,..._args:unknown[]){info.programs.push(depthProgram);},
  shadowMap:{enabled:true,needsUpdate:false},
  getContext:()=>gl,getRenderTarget:()=>null,getActiveCubeFace:()=>0,getActiveMipmapLevel:()=>0,
  setRenderTarget:(v:WebGLRenderTarget|null)=>{target=v;},
  render(_scene:Scene,camera:unknown){
   assert.ok(target);assert.equal(_scene,scene);
   this.renderBufferDirect(camera,null,geometry,material,new Mesh(geometry,material),null);
  }
 };
 try{
  await warmRideShadows(fake as unknown as WebGLRenderer,scene,rider,394,712,undefined,false,true);
  assert.equal(reflections,1);assert.equal(links,1);
  assert.equal(target,null);assert.equal(geometry.drawRange.count,Infinity);
 }finally{geometry.dispose();material.dispose();}
});

test('prewarms a previously linked depth shader actually selected in the shadow pass',async()=>{
 const scene=new Scene(),rider=new Group(),lamp=new DirectionalLight();
 lamp.castShadow=true;scene.add(rider,lamp,lamp.target);
 const geometry=new BoxGeometry(),depth=new MeshDepthMaterial();
 const used=new Mesh(geometry,depth);
 const preexisting={program:{} as WebGLProgram,getUniforms(){reflections++;}};
 let reflections=0,linkQueries=0,depthDraws=0;
 let target:WebGLRenderTarget|null=null;
 const info={programs:[preexisting]}; // No new shader appended during warmup.
 const gl={
  LINK_STATUS:35714,getExtension:()=>null,isContextLost:()=>false,
  getProgramParameter:(program:WebGLProgram,mode:number)=>{
   assert.equal(program,preexisting.program);assert.equal(mode,35714);linkQueries++;return true;
  },
  flush(){},fenceSync:()=>({}),clientWaitSync:()=>1,ALREADY_SIGNALED:1,TIMEOUT_EXPIRED:2,deleteSync(){}
 };
 const fake={
  info,properties:{get:(material:unknown)=>{
   assert.equal(material,depth);return {currentProgram:preexisting};
  }},
  renderBufferDirect(_camera:unknown,drawScene:unknown,..._args:unknown[]){
   assert.equal(drawScene,null);depthDraws++;
  },
  shadowMap:{enabled:true,needsUpdate:false},
  getContext:()=>gl,getRenderTarget:()=>null,getActiveCubeFace:()=>0,getActiveMipmapLevel:()=>0,
  setRenderTarget:(value:WebGLRenderTarget|null)=>{target=value;},
  render(_scene:Scene,camera:unknown){
   assert.equal(_scene,scene);assert(target);
   this.renderBufferDirect(camera,null,geometry,depth,used,null);
   this.renderBufferDirect(camera,null,geometry,depth,used,null);
  }
 };
 try{
  await warmRideShadows(fake as unknown as WebGLRenderer,scene,rider,394,712,undefined,false,true);
  assert.equal(depthDraws,2,'Original two shadow submissions remain unchanged');
  assert.equal(reflections,1,'The existing program is reflected exactly once');
  assert.equal(linkQueries,1,'Existing GL status is checked before the live ride');
  assert.equal(info.programs.length,1,'No new shader was created to make the test pass');
  assert.equal(target,null);assert.equal(geometry.drawRange.count,Infinity);
 }finally{geometry.dispose();depth.dispose();}
});


test('actual reused color and depth draws across three unchanged views receive one check per handle',async()=>{
 const scene=new Scene(),rider=new Group(),lamp=new DirectionalLight(),view=new PerspectiveCamera();
 lamp.castShadow=true;scene.add(rider,lamp,lamp.target);rider.visible=false;
 const geometry=new BoxGeometry(),color=new MeshBasicMaterial(),depth=new MeshDepthMaterial(),mesh=new Mesh(geometry,color);
 let target:WebGLRenderTarget|null=null,enabled=true;const scissor=new Vector4(7,8,900,600);
 const queried:WebGLProgram[]=[],draws:string[]=[],reflected:string[]=[];
 const program=(name:string)=>({program:{} as WebGLProgram,getUniforms(){reflected.push(name)}});
 const d=program('depth'),c=program('color'),canvas=new EventTarget();
 const gl={LINK_STATUS:35714,getExtension:()=>null,isContextLost:()=>false,getProgramParameter:(p:WebGLProgram)=>{queried.push(p);return true;},flush(){},fenceSync:()=>({}),clientWaitSync:()=>1,ALREADY_SIGNALED:1,TIMEOUT_EXPIRED:2,deleteSync(){}};
 const fake={domElement:canvas,info:{programs:[d,c]},properties:{get:(m:unknown)=>({currentProgram:m===depth?d:c})},
  shadowMap:{enabled:true,needsUpdate:false},renderBufferDirect(_v:unknown,s:unknown,g:BoxGeometry,m:unknown,_o:unknown,_group:unknown){draws.push((s===null?'depth':'color')+':'+g.drawRange.count+':'+(m===depth?'depth':'color'))},
  getContext:()=>gl,getRenderTarget:()=>target,getActiveCubeFace:()=>0,getActiveMipmapLevel:()=>0,setRenderTarget:(t:WebGLRenderTarget|null)=>{target=t;},
  getScissor:(v:Vector4)=>v.copy(scissor),getScissorTest:()=>enabled,setScissor:(x:Vector4|number,y:number,w:number,h:number)=>{if(x instanceof Vector4)scissor.copy(x);else scissor.set(x,y,w,h);},
  setScissorTest:(v:boolean)=>{enabled=v;},
  render(s:Scene,v:unknown){if(this.shadowMap.enabled)this.renderBufferDirect(v,null,geometry,depth,mesh,null);this.renderBufferDirect(v,s,geometry,color,mesh,null);}
 };
 const batch=beginWarmupProgramBatch(canvas,gl as never,()=>gl,()=>fake.info.programs);
 try{
  for(let i=0;i<3;i++)await warmRideShadows(fake as unknown as WebGLRenderer,scene,rider,394+i,712,view,true,true,{batch,finish:i===2});
  assert.deepEqual(queried,[d.program,c.program]);assert.deepEqual(reflected,['depth','color']);
  assert.deepEqual(draws,Array.from({length:3},()=>['depth:3:depth','depth:Infinity:depth','color:Infinity:color']).flat());
  assert.equal(geometry.drawRange.count,Infinity);assert.equal(rider.visible,false);assert.equal(target,null);
  assert.deepEqual(scissor.toArray(),[7,8,900,600]);assert.equal(enabled,true);
 }finally{batch.dispose();geometry.dispose();color.dispose();depth.dispose();}
});
