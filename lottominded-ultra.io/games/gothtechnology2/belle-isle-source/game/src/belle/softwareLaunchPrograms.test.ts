import test from 'node:test';
import assert from 'node:assert/strict';
import {Scene,Group,PerspectiveCamera,Mesh,BoxGeometry,MeshBasicMaterial,Vector4,type WebGLRenderer} from 'three';
import {needsBridgePreflight,prepareCoveredLaunchPrograms} from './softwareLaunchPrograms.ts';
import {installGpuFramePacing,gpuFramePacingDiagnostics} from './gpuFramePacing.ts';

for(const scenario of ['ready','throw','late','large','backoff','tablet','absolute'])test('software preflight restores every temporary state · '+scenario,t=>{
 const scene=new Scene(),view=new PerspectiveCamera(),actor=new Group(),mesh=new Mesh(new BoxGeometry(),new MeshBasicMaterial());
 actor.visible=false;
 const target={},shadow={autoUpdate:true,needsUpdate:true},scissor=new Vector4(2,3,7,11),submitted:number[]=[],batchEnds:number[]=[];
 const total=['ready','throw','late'].includes(scenario)?53:117;
 let active:object|null=target,enabled=false,deletes=0,tick=0,slot=0;
 t.mock.method(performance,'now',()=>tick);
 const draw:WebGLRenderer['renderBufferDirect']=(_v,_s,g,m,o)=>{
  assert.equal(o,mesh);assert.equal(g,mesh.geometry);assert.equal(m,mesh.material);
  assert.deepEqual(g.drawRange,{start:0,count:3});
  if(scenario==='throw'&&slot===30)throw Error('native draw failure');
  submitted.push(slot);
 };
 const gl={isContextLost:()=>false,flush(){},fenceSync:()=>({}),deleteSync:()=>{batchEnds.push(submitted.length);deletes++;},ALREADY_SIGNALED:1,
  clientWaitSync:(_sync:object,flags:number,timeout:number)=>{
   assert.equal(flags,0);assert.equal(timeout,0);assert.equal(actor.visible,false);assert.equal(active,target);
   assert.equal(mock.renderBufferDirect,draw);
   if(scenario==='late')tick=3001;
   if(scenario==='backoff'&&submitted.length===83)tick+=420;
   if(scenario==='absolute')tick+=2500;
   return 1;
  }};
 const mock={renderBufferDirect:draw,shadowMap:shadow,getRenderTarget:()=>active,getContext:()=>gl,getActiveCubeFace:()=>0,getActiveMipmapLevel:()=>0,
  getScissor:(v:Vector4)=>v.copy(scissor),getScissorTest:()=>enabled,setScissorTest:(v:boolean)=>{enabled=v;},
  setScissor:(v:Vector4|number,y:number,w:number,h:number)=>{if(v instanceof Vector4)scissor.copy(v);else scissor.set(v,y,w,h);},
  setRenderTarget:(to:object|null)=>{active=to;},
  render(){
   assert.equal(actor.visible,true);assert.equal(active,null);assert.equal(enabled,true);
   assert.deepEqual(scissor.toArray(),[0,0,1,1]);assert.equal(shadow.needsUpdate,false);
   for(slot=0;slot<total;slot++)this.renderBufferDirect(view,scene,mesh.geometry,mesh.material,mesh,null!);
  }};
 return (async()=>{
  const work=prepareCoveredLaunchPrograms(mock as unknown as WebGLRenderer,scene,actor,view,scenario==='tablet');
  if(scenario==='ready'){await work;assert.deepEqual(submitted,Array.from({length:53},(_,i)=>i));assert.deepEqual(batchEnds,[1,3,7,11,15,19,23,27,31,35,39,43,47,51,53]);assert.equal(deletes,15);}
  else if(scenario==='absolute'){
   await assert.rejects(work,/Covered pipeline preparation timed out/);
   assert.equal(tick,45000);assert.equal(deletes,18);
  }else if(scenario==='large'||scenario==='backoff'||scenario==='tablet'){
   await work;assert.deepEqual(submitted,Array.from({length:total},(_,i)=>i));
   const cold=[1,3,7,11,15,19,23,27,31,35,39,43,47,51,55,59,63];
   assert.deepEqual(batchEnds,scenario==='tablet'?[32,64,96,117]:scenario==='large'
    ?[...cold,71,83,95,107,117]:[...cold,71,83,87,95,107,117]);
   assert.equal(deletes,batchEnds.length);
  }
  else{await assert.rejects(work,scenario==='throw'?/native draw failure/:/batch timed out/);assert.equal(deletes,scenario==='throw'?8:1);}
  assert.deepEqual(mesh.geometry.drawRange,{start:0,count:Infinity});
  assert.equal(mock.renderBufferDirect,draw);assert.equal(actor.visible,false);assert.equal(active,target);
  assert.equal(enabled,false);assert.deepEqual(scissor.toArray(),[2,3,7,11]);assert.deepEqual(shadow,{autoUpdate:true,needsUpdate:true});
  mesh.material.dispose();mesh.geometry.dispose();
 })();
});

test('only the two recorded native bridge stations get a preflight',()=>{
 const stations=[.34,.46,.5,.8,.94,1+55/700,1+285/700];
 assert.deepEqual(stations.filter(needsBridgePreflight),[.34,.94]);
});

test('tablet covered draws restore offscreen hull culling even on failure',async()=>{
 const view=new PerspectiveCamera(),scene=new Scene(),actor=new Group(),hull=new Mesh(),hidden=new Mesh(),detached=new Mesh();
 hidden.frustumCulled=false;scene.add(actor,hull,hidden);
 const renderer={getContext:()=>({isContextLost:()=>false}),shadowMap:{autoUpdate:true,needsUpdate:true},
  getRenderTarget:()=>null,getActiveCubeFace:()=>0,getActiveMipmapLevel:()=>0,
  getScissor:(v:Vector4)=>v,getScissorTest:()=>false,setScissorTest(){},setScissor(){},setRenderTarget(){},
  renderBufferDirect(){},render(){
   assert.equal(hull.frustumCulled,false);assert.equal(hidden.frustumCulled,false);assert.equal(detached.frustumCulled,true);
   throw Error('test abort');
  }};
 await assert.rejects(prepareCoveredLaunchPrograms(renderer as unknown as WebGLRenderer,scene,actor,view,true,[hull,hidden,detached]),/test abort/);
 assert.equal(hull.frustumCulled,true);assert.equal(hidden.frustumCulled,false);
});

for(const phase of ['ready','expired','lost'])test('covered software launch respects the pending title draw · '+phase,async t=>{
 const scene=new Scene(),view=new PerspectiveCamera(),rider=new Group();
 let tick=0,loss=false,frame:(n:number)=>void=()=>{},draws=0,polls=0,submissions=0;
 t.mock.method(performance,'now',()=>tick);
 const gl={isContextLost:()=>loss,flush(){},fenceSync:()=>{submissions++;return {};},deleteSync(){},ALREADY_SIGNALED:1,
  clientWaitSync:(_sync:object,flags:number,delay:number)=>{assert.equal(flags,0);assert.equal(delay,0);polls++;return 1;}};
 const renderer={domElement:new EventTarget(),xr:{isPresenting:false},info:{render:{frame:0}},getContext:()=>gl,
  setAnimationLoop(fn:typeof frame){frame=fn;},dispose(){},shadowMap:{autoUpdate:true,needsUpdate:true},
  getRenderTarget:()=>null,getActiveCubeFace:()=>0,getActiveMipmapLevel:()=>0,getScissor:(v:Vector4)=>v,getScissorTest:()=>false,
  setScissorTest(){},setScissor(){},setRenderTarget(){},renderBufferDirect(){},render(){draws++;}};
 const cleanup=installGpuFramePacing(renderer);t.after(cleanup);
 renderer.setAnimationLoop(n=>{if(n===1)renderer.info.render.frame++;});
 frame(1);
 assert.equal(gpuFramePacingDiagnostics(renderer)?.pendingCallbacks,1);
 const work=prepareCoveredLaunchPrograms(renderer as unknown as WebGLRenderer,scene,rider,view);
 assert.equal(draws,0);assert.equal(polls,0);assert.equal(submissions,1);
 if(phase==='ready'){
  tick=3500;frame(2);
  assert.equal(polls,1);assert.equal(gpuFramePacingDiagnostics(renderer)?.pendingCallbacks,0);
  await work;
  assert.equal(draws,1);assert.equal(polls,2);assert.equal(submissions,2);
 }else{
  if(phase==='lost'){loss=true;renderer.domElement.dispatchEvent(new Event('webglcontextlost'));}
  else tick=45000;
  await assert.rejects(work,phase==='lost'?/context lost/:/Covered pipeline preparation timed out/);
  assert.equal(draws,0);assert.equal(polls,0);assert.equal(submissions,1);
 }
});
