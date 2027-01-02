import test from 'node:test';
import assert from 'node:assert/strict';
import {Scene,Group,PerspectiveCamera,Mesh,InstancedMesh,BoxGeometry,MeshBasicMaterial,Vector4,type WebGLRenderer} from 'three';
import {needsBridgePreflight,prepareCoveredLaunchPrograms} from './softwareLaunchPrograms.ts';

for(const scenario of ['ready','throw','late'])test('software preflight restores every temporary state · '+scenario,t=>{
 const scene=new Scene(),view=new PerspectiveCamera(),actor=new Group(),mesh=new Mesh(new BoxGeometry(),new MeshBasicMaterial());
 actor.visible=false;
 const target={},shadow={autoUpdate:true,needsUpdate:true},scissor=new Vector4(2,3,7,11),submitted:number[]=[],batchEnds:number[]=[];
 let active:object|null=target,enabled=false,deletes=0,tick=0,slot=0;
 t.mock.method(performance,'now',()=>tick);
 const draw:WebGLRenderer['renderBufferDirect']=(_v,_s,g,m,o)=>{
  assert.equal(o,mesh);assert.equal(g,mesh.geometry);assert.equal(m,mesh.material);
  if(scenario==='throw'&&slot===30)throw Error('native draw failure');
  submitted.push(slot);
 };
 const gl={isContextLost:()=>false,flush(){},fenceSync:()=>({}),deleteSync:()=>{batchEnds.push(submitted.length);deletes++;},ALREADY_SIGNALED:1,
  clientWaitSync:(_sync:object,flags:number,timeout:number)=>{
   assert.equal(flags,0);assert.equal(timeout,0);assert.equal(actor.visible,false);assert.equal(active,target);
   assert.equal(mock.renderBufferDirect,draw);
   if(scenario==='late')tick=3001;
   return 1;
  }};
 const mock={renderBufferDirect:draw,shadowMap:shadow,getRenderTarget:()=>active,getContext:()=>gl,getActiveCubeFace:()=>0,getActiveMipmapLevel:()=>0,
  getScissor:(v:Vector4)=>v.copy(scissor),getScissorTest:()=>enabled,setScissorTest:(v:boolean)=>{enabled=v;},
  setScissor:(v:Vector4|number,y:number,w:number,h:number)=>{if(v instanceof Vector4)scissor.copy(v);else scissor.set(v,y,w,h);},
  setRenderTarget:(to:object|null)=>{active=to;},
  render(){
   assert.equal(actor.visible,true);assert.equal(active,null);assert.equal(enabled,true);
   assert.deepEqual(scissor.toArray(),[0,0,1,1]);assert.equal(shadow.needsUpdate,false);
   for(slot=0;slot<53;slot++)this.renderBufferDirect(view,scene,mesh.geometry,mesh.material,mesh,null!);
  }};
 return (async()=>{
  const work=prepareCoveredLaunchPrograms(mock as unknown as WebGLRenderer,scene,actor,view);
  if(scenario==='ready'){await work;assert.deepEqual(submitted,Array.from({length:53},(_,i)=>i));assert.deepEqual(batchEnds,[1,3,7,11,15,19,23,27,31,35,39,43,47,51,53]);assert.equal(deletes,15);}
  else{await assert.rejects(work,scenario==='throw'?/native draw failure/:/batch timed out/);assert.equal(deletes,scenario==='throw'?8:1);}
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

for(const fail of [false,true])test('tablet primes one triangle per hidden binding and restores the exact group range, fail='+fail,async()=>{
 const scene=new Scene(),actor=new Group(),view=new PerspectiveCamera(),secondary=new PerspectiveCamera();
 const mesh=new Mesh(new BoxGeometry(),new MeshBasicMaterial()),geo=mesh.geometry;
 const group={start:6,count:9,materialIndex:1};
 geo.setDrawRange(3,24);
 const ranges:number[][]=[];
 let clipped=false;
 const gl={isContextLost:()=>false,fenceSync:()=>({}),clientWaitSync:()=>1,ALREADY_SIGNALED:1,flush(){},deleteSync(){}};
 const draw:WebGLRenderer['renderBufferDirect']=(_camera,_scene,geometry,material,object,part)=>{
  assert.equal(geometry,geo);assert.equal(material,mesh.material);assert.equal(object,mesh);assert.equal(part,group);
  ranges.push([geometry.drawRange.start,geometry.drawRange.count]);
  if(fail&&ranges.length===2)throw Error('draw failed');
 };
 const renderer={getContext:()=>gl,shadowMap:{autoUpdate:true,needsUpdate:true},getRenderTarget:()=>null,
  getActiveCubeFace:()=>0,getActiveMipmapLevel:()=>0,getScissor:(v:Vector4)=>v,getScissorTest:()=>clipped,
  setScissorTest(v:boolean){clipped=v;},setScissor(){},setRenderTarget(){},renderBufferDirect:draw,
  render(){
   this.renderBufferDirect(secondary,scene,geo,mesh.material,mesh,group);
   this.renderBufferDirect(view,scene,geo,mesh.material,mesh,group);
  }};
 const work=prepareCoveredLaunchPrograms(renderer as unknown as WebGLRenderer,scene,actor,view,true);
 if(fail)await assert.rejects(work,/draw failed/);else await work;
 assert.deepEqual(geo.drawRange,{start:3,count:24});
 assert.deepEqual(ranges,[[3,24],[6,3]]);
 assert.equal(renderer.renderBufferDirect,draw);assert.equal(clipped,false);
 renderer.renderBufferDirect(view,scene,geo,mesh.material,mesh,group);
 assert.deepEqual(ranges.at(-1),[3,24]);
 geo.dispose();mesh.material.dispose();
});

for(const fail of [false,true])test('one real instance primes only a covered tablet binding, fail='+fail,async()=>{
 const mesh=new InstancedMesh(new BoxGeometry(),new MeshBasicMaterial(),4096);
 const scene=new Scene(),view=new PerspectiveCamera(),secondary=new PerspectiveCamera();
 const seen:number[][]=[];
 const draw:WebGLRenderer['renderBufferDirect']=(camera,world,geometry,material,object)=>{
  assert.equal(mesh,object);assert.equal(world,scene);assert.equal(geometry,mesh.geometry);
  seen.push([mesh.count,geometry.drawRange.count]);
  if(fail&&camera===view)throw Error('binding failed');
 };
 const gl={isContextLost:()=>false,fenceSync:()=>({}),clientWaitSync:()=>1,ALREADY_SIGNALED:1,flush(){},deleteSync(){}};
 const renderer={getContext:()=>gl,shadowMap:{autoUpdate:true,needsUpdate:true},getRenderTarget:()=>null,
  getActiveCubeFace:()=>0,getActiveMipmapLevel:()=>0,getScissor:(v:Vector4)=>v,getScissorTest:()=>false,
  setScissorTest(){},setScissor(){},setRenderTarget(){},renderBufferDirect:draw,
  render(){
   this.renderBufferDirect(secondary,scene,mesh.geometry,mesh.material,mesh,null!);
   this.renderBufferDirect(view,scene,mesh.geometry,mesh.material,mesh,null!);
  }};
 const run=(tablet:boolean)=>prepareCoveredLaunchPrograms(renderer as unknown as WebGLRenderer,scene,mesh,view,tablet);
 try{
  mesh.geometry.setDrawRange(0,36);
  if(fail)await assert.rejects(run(true),/binding failed/);
  else assert.deepEqual(await run(true),{batches:1,bindings:1,avoidedInstances:4095});
  assert.deepEqual(seen,[[4096,36],[1,3]]);
  assert.equal(mesh.count,4096);assert.deepEqual(mesh.geometry.drawRange,{start:0,count:36});
  assert.equal(renderer.renderBufferDirect,draw);
  if(!fail){
   renderer.render();assert.deepEqual(seen.at(-1),[4096,36]);
   await run(false);assert.deepEqual(seen.at(-1),[4096,36]);
   mesh.geometry.setDrawRange(0,3);
   for(const n of [0,1,7,2.5,-1,4097]){
    mesh.count=n;await run(true);
    assert.equal(mesh.count,n);assert.deepEqual(seen.at(-1),[n===7?1:n,3]);
   }
   mesh.material.wireframe=true;mesh.count=24;await run(true);assert.deepEqual(seen.at(-1),[24,3]);
  }
 }finally{mesh.dispose();mesh.geometry.dispose();mesh.material.dispose();}
});

for(const mode of ['ordinary','failed','wireframe','subclass','morph','short','different geometry'] as const)
test('software preflight samples only an ordinary covered binding and retains the complete launch draw, '+mode,async()=>{
 const scene=new Scene(),view=new PerspectiveCamera(),other=new PerspectiveCamera(),actor=new Group();
 class SpecialMesh extends Mesh<BoxGeometry,MeshBasicMaterial>{}
 const material=new MeshBasicMaterial({wireframe:mode==='wireframe'}),geometry=new BoxGeometry(1,1,1,16,16,16);
 const mesh=mode==='subclass'?new SpecialMesh(geometry,material):new Mesh(geometry,material);
 if(mode==='morph')mesh.morphTargetInfluences=[.25];
 const buffer=mode==='different geometry'?geometry.clone():geometry;
 const initial={start:3,count:mode==='short'?7:3000},group={start:9,count:1800,materialIndex:0};
 buffer.setDrawRange(initial.start,initial.count);
 let fences=0,clipped=false;
 const visits:number[][]=[];
 const gl={isContextLost:()=>false,flush(){},fenceSync:()=>({}),clientWaitSync:()=>1,ALREADY_SIGNALED:1,deleteSync:()=>fences++};
 const draw:WebGLRenderer['renderBufferDirect']=(camera,world,g,m,o,part)=>{
  assert.equal(world,scene);assert.equal(g,buffer);assert.equal(m,material);assert.equal(o,mesh);assert.equal(part,group);
  assert(clipped);
  visits.push([g.drawRange.start,g.drawRange.count]);
  if(camera===view&&mode==='failed')throw Error('binding error');
 };
 const renderer={shadowMap:{enabled:false,autoUpdate:true,needsUpdate:false},autoClear:true,getContext:()=>gl,
  getRenderTarget:()=>null,getActiveCubeFace:()=>0,getActiveMipmapLevel:()=>0,setRenderTarget(){},
  getScissor:(v:Vector4)=>v,getScissorTest:()=>clipped,setScissor(){},setScissorTest:(v:boolean)=>{clipped=v;},
  renderBufferDirect:draw,render(){
   this.renderBufferDirect(view,scene,buffer,material,mesh,group);
   this.renderBufferDirect(other,scene,buffer,material,mesh,group);
  }};
 const actual=renderer as unknown as WebGLRenderer;
 const original=[initial.start,initial.count];
 try{
  const task=prepareCoveredLaunchPrograms(actual,scene,actor,view);
  if(mode==='failed'){
   await assert.rejects(task,/binding error/);assert.deepEqual(visits,[[9,3]]);assert.equal(fences,0);
  }else{
   await task;
   assert.deepEqual(visits,[mode==='ordinary'?[9,3]:original,original]);
   assert.equal(fences,1);
   const {warmRideShadows}=await import('./rideShadowWarmup.ts');
   await warmRideShadows(actual,scene,actor,0,0,view,false,false,true);
   assert.deepEqual(visits.slice(2),[original,original]);
   assert.equal(fences,3);
  }
  assert.equal(clipped,false);assert.equal(renderer.renderBufferDirect,draw);
  assert.deepEqual(buffer.drawRange,initial);
 }finally{if(buffer!==geometry)buffer.dispose();geometry.dispose();material.dispose();}
});
