import {prepareJeffersonShadow} from './jeffersonShadowRange.ts';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {skipEmptyColourDraws} from './emptyColourDraws.ts';
import {WorldQuality} from './worldQuality.ts';
import {TreeInstanceVisibility} from './farTreeVisibility.ts';

function setup(){
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(),material=new T.MeshStandardMaterial();
 const geometry=new T.BoxGeometry();
 const object=new T.InstancedMesh(geometry,material,2);
 const env={playing:true,xr:false,target:null as T.WebGLRenderTarget|null,program:{currentProgram:{} as unknown,__version:0}};
 const draws:unknown[][]=[];
 const original=function(this:T.WebGLRenderer,...args:unknown[]){draws.push([this,...args]);};
 const renderer={getRenderTarget:()=>env.target,xr:{get isPresenting(){return env.xr;}},
  properties:{get:()=>env.program},renderBufferDirect:original} as unknown as T.WebGLRenderer;
 const release=skipEmptyColourDraws(renderer,scene,()=>env.playing);
 const draw=(obj:T.Object3D=object,view:T.Camera=camera,world:T.Scene|null=scene)=>
  renderer.renderBufferDirect(view,world!,geometry,material,obj,null!);
 return {scene,camera,material,geometry,object,renderer,release,env,draw,draws,original};
}
test('range culling skips only warm empty regular meshes on the main view',()=>{
 const f=setup(),mesh=new T.Mesh(f.geometry,f.material),batch=new T.BatchedMesh(1,24,36,f.material);
 Object.assign(batch,{_multiDrawCount:1});
 f.geometry.setDrawRange(0,0);f.draw(mesh);assert.equal(f.draws.length,0);
 f.draw(batch);f.env.playing=false;f.draw(mesh);f.env.playing=true;
 f.geometry.setDrawRange(0,3);f.draw(mesh);assert.equal(f.draws.length,3);
 f.geometry.setDrawRange(0,0);f.material.needsUpdate=true;f.draw(mesh);assert.equal(f.draws.length,4);
 batch.dispose();f.release!();
});

test('only a warm empty colour submission is skipped and counts are live on every draw',()=>{
 const f=setup(),{object,draw,draws}=f;
 draw();object.count=0;draw();object.count=1;draw();
 assert.equal(draws.length,2);
 assert.deepEqual(draws[0],[f.renderer,f.camera,f.scene,f.geometry,f.material,object,null]);
 const batch=new T.BatchedMesh(2,48,72,f.material);
 Object.assign(batch,{_multiDrawCount:0});draw(batch);
 Object.assign(batch,{_multiDrawCount:1});draw(batch);
 assert.equal(draws.length,3);
 draw(new T.Mesh(f.geometry,f.material));assert.equal(draws.length,4);
 f.release!();assert.equal(f.renderer.renderBufferDirect,f.original);
 batch.dispose();
});
test('empty shadows, shader preparation, uninitialized or changed programs and special cameras remain native',()=>{
 const f=setup(),{object,draw,env,draws}=f;
 object.count=0;
 draw(object,f.camera,null);
 draw(object,f.camera,new T.Scene());
 draw(object,new T.ArrayCamera());draw(object,new T.OrthographicCamera());
 env.playing=false;draw();env.playing=true;
 env.xr=true;draw();env.xr=false;
 env.target=new T.WebGLRenderTarget(1,1);draw();env.target.dispose();env.target=null;
 f.scene.overrideMaterial=f.material;draw();f.scene.overrideMaterial=null;
 env.program.currentProgram=null;draw();env.program.currentProgram={};
 f.material.needsUpdate=true;draw();
 assert.equal(draws.length,10);
 const next=()=>{};f.renderer.renderBufferDirect=next;f.release!();
 assert.equal(f.renderer.renderBufferDirect,next);
});

test('the warmed world sun skips empty mesh and instance depth draws only during gameplay',()=>{
 const f=setup();
 f.release!();
 const sun=new T.DirectionalLight();
 sun.castShadow=true;
 f.scene.add(sun);
 const target=new T.WebGLRenderTarget(2,2);
 sun.shadow.map=target;
 f.env.target=target;
 const depth=new T.MeshDepthMaterial();
 const active=skipEmptyColourDraws(f.renderer,f.scene,()=>false,()=>f.env.playing)!;
 const mesh=new T.Mesh(f.geometry,f.material);
 mesh.castShadow=true;
 f.object.castShadow=true;
 const draw=(obj:T.Object3D=mesh,view:T.Camera=sun.shadow.camera)=>
  f.renderer.renderBufferDirect(view,null!,f.geometry,depth,obj,null!);
 f.geometry.setDrawRange(0,0);draw();
 f.geometry.setDrawRange(0,6);draw();
 f.object.count=0;draw(f.object);
 f.object.count=1;draw(f.object);
 assert.equal(f.draws.length,2);
 f.geometry.setDrawRange(0,0);
 const batch=new T.BatchedMesh(1,24,36,f.material);
 batch.castShadow=true;draw(batch);
 f.env.playing=false;draw();f.env.playing=true;
 f.env.xr=true;draw();f.env.xr=false;
 f.env.target=null;draw();f.env.target=target;
 draw(mesh,new T.OrthographicCamera());
 f.env.program.currentProgram=null;draw();f.env.program.currentProgram={};
 depth.needsUpdate=true;draw();f.env.program.__version=depth.version;
 f.scene.remove(sun);draw();
 assert.equal(f.draws.length,10);
 active();
 assert.equal(f.renderer.renderBufferDirect,f.original);
 f.geometry.dispose();f.material.dispose();target.dispose();depth.dispose();batch.dispose();
});


test('High and Ultra omit only already batched zero-command native sun passes, preserving each crossing command',()=>{
 for(const preset of ['high','ultra']){
  const quality=new WorldQuality(()=>{},()=>{},()=>2);
  quality.setQuality(preset);
  assert.equal(quality.effective,'high');
  assert.equal(quality.ultraActive,preset==='ultra');
  const f=setup();f.release!();
  const sun=new T.DirectionalLight();sun.castShadow=true;f.scene.add(sun);
  const target=new T.WebGLRenderTarget(2,2);
  sun.shadow.map=target;f.env.target=target;
  const depth=new T.MeshDepthMaterial();
  const state=Object.assign(f.env.program,{batching:true});
  const batch=new T.BatchedMesh(2,48,72,f.material);
  batch.castShadow=true;batch.sortObjects=false;f.scene.add(batch);
  const id=batch.addGeometry(f.geometry);
  for(const x of [-80,80])batch.setMatrixAt(batch.addInstance(id),new T.Matrix4().makeTranslation(x,0,0));
  const stop=skipEmptyColourDraws(f.renderer,f.scene,()=>false,()=>f.env.playing&&quality.effective==='high')!;
  const camera=sun.shadow.camera;
  const original=T.BatchedMesh.prototype.onBeforeShadow;
  function submit(x:number){
   camera.position.set(x,0,10);camera.lookAt(x,0,0);camera.updateMatrixWorld(true);
   batch.onBeforeShadow(f.renderer,f.scene,f.camera,camera,batch.geometry,depth,null!);
   f.renderer.renderBufferDirect(camera,null!,batch.geometry,depth,batch,null!);
   return (batch as T.BatchedMesh&{_multiDrawCount:number})._multiDrawCount;
  }
  // The original onBeforeShadow and culling are still called. Move out
  // and back into the two tiles, with their geometry range left intact.
  assert.deepEqual([-80,0,80,0,-80].map(submit),[1,0,1,0,1]);
  assert.equal(f.draws.length,3);
  state.batching=false;submit(0);state.batching=true;
  state.currentProgram=null;submit(0);state.currentProgram={};
  depth.needsUpdate=true;submit(0);state.__version=depth.version;
  f.env.playing=false;submit(0);f.env.playing=true;
  f.env.target=null;submit(0);f.env.target=target;
  batch.onBeforeShadow=function(...args){original.apply(this,args);};submit(0);batch.onBeforeShadow=original;
  batch.customDepthMaterial=depth;submit(0);batch.customDepthMaterial=undefined;
  f.renderer.renderBufferDirect(camera,null!,batch.geometry,depth,batch,{start:0,count:36,materialIndex:0});
  f.renderer.renderBufferDirect(camera,null!,f.geometry,depth,batch,null!);
  assert.equal(f.draws.length,12);
  assert.equal(submit(0),0);assert.equal(f.draws.length,12);
  batch.geometry.setDrawRange(0,0);
  assert.equal(submit(80),1);assert.equal(f.draws.length,13);
  stop();batch.dispose();depth.dispose();target.dispose();f.geometry.dispose();f.material.dispose();
 }
});

test('near-tree shadow draws use only a conservative prefix and restore counts even on errors',()=>{
 const f=setup();f.release!();
 const sun=new T.DirectionalLight();sun.castShadow=true;f.scene.add(sun);
 const target=new T.WebGLRenderTarget(2,2);sun.shadow.map=target;f.env.target=target;
 const depth=new T.MeshDepthMaterial(),camera=sun.shadow.camera;
 Object.assign(f.renderer,{shadowMap:{type:T.PCFShadowMap}});
 const geometry=new T.BoxGeometry(1,1,1),mesh=new T.InstancedMesh(geometry,f.material,4);
 mesh.castShadow=true;mesh.userData.seasonalLeaf=true;
 [0,90,5.58,100].forEach((x,i)=>mesh.setMatrixAt(i,new T.Matrix4().makeTranslation(x,0,0)));
 const saved=mesh.instanceMatrix.array.slice();
 let fail=false;
 const counts:number[]=[];
 f.renderer.renderBufferDirect=()=>{counts.push(mesh.count);if(fail)throw Error('depth failure');};
 const stop=skipEmptyColourDraws(f.renderer,f.scene,()=>false,()=>f.env.playing)!;
 const submit=()=>f.renderer.renderBufferDirect(camera,null!,geometry,depth,mesh,null!);
 const view=(x:number)=>{camera.position.set(x,0,10);camera.lookAt(x,0,0);camera.updateMatrixWorld(true);};
 const pool=new TreeInstanceVisibility([mesh],undefined,'near',undefined,true);
 view(0);submit();
 pool.enableSunDepthPrefix();submit();
 // Wind padding keeps the last grazing crown at 5.58. A hidden middle
 // instance remains in the prefix and never renumbers the later trees.
 assert.deepEqual(counts,[4,3]);assert.equal(mesh.count,4);
 view(160);submit();assert.equal(counts.length,2);
 view(100);submit();assert.equal(counts.at(-1),4);
 view(0);fail=true;assert.throws(submit,/depth failure/);fail=false;
 assert.equal(counts.at(-1),3);assert.equal(mesh.count,4);
 assert.deepEqual(mesh.instanceMatrix.array,saved);
 assert.equal(Object.hasOwn(mesh,'onBeforeShadow'),false);
 assert.equal(Object.hasOwn(mesh,'onAfterShadow'),false);
 mesh.position.x=100;mesh.updateMatrixWorld();view(200);submit();assert.equal(counts.at(-1),4);
 view(100);f.env.xr=true;submit();f.env.xr=false;
 f.env.playing=false;submit();f.env.playing=true;
 mesh.customDepthMaterial=depth;submit();mesh.customDepthMaterial=undefined;
 camera.projectionMatrix.elements[1]=NaN;submit();camera.updateProjectionMatrix();
 geometry.attributes.position.needsUpdate=true;submit();
 assert.deepEqual(counts.slice(-5),[4,4,4,4,4]);
 stop();target.dispose();geometry.dispose();mesh.dispose();depth.dispose();f.material.dispose();f.geometry.dispose();
});

test('district shadow ranges preserve grazing pennants, both grid scales and the full draw on exceptions',()=>{
 for(const scale of [1/256,1/4096]){
  const f=setup();f.release!();
  const sun=new T.DirectionalLight();sun.castShadow=true;f.scene.add(sun);
  const target=new T.WebGLRenderTarget(2,2);sun.shadow.map=target;f.env.target=target;
  const depth=new T.MeshDepthMaterial(),camera=sun.shadow.camera;
  Object.assign(f.renderer,{shadowMap:{type:T.PCFShadowMap}});
  camera.position.set(0,0,10);camera.updateMatrixWorld();
  const g=new T.BufferGeometry(),tile=new T.Mesh(g,f.material);
  const positions=[-7,5.6,0,7].flatMap(x=>[Math.round(x/scale),0,0]);
  g.setAttribute('position',new T.Int16BufferAttribute(positions,3));
  g.setAttribute('districtFinish',new T.Uint8BufferAttribute([1,1,1,1],1));
  g.setAttribute('districtVisibility',new T.Uint8BufferAttribute([1,1,1,1],1,true));
  const step=3*128;
  g.setIndex(Array.from({length:step*3+3},(_,i)=>Math.floor(i/step)));
  tile.castShadow=true;tile.scale.setScalar(scale);tile.updateMatrixWorld();
  let fail=false;
  const draws:number[][]=[];
  f.renderer.renderBufferDirect=()=>{
   draws.push([g.drawRange.start,g.drawRange.count]);
   if(fail)throw Error('depth failure');
  };
  const stop=skipEmptyColourDraws(f.renderer,f.scene,()=>false,()=>f.env.playing)!;
  const submit=()=>f.renderer.renderBufferDirect(camera,null!,g,depth,tile,null!);
  submit();prepareJeffersonShadow(tile);submit();
  assert.deepEqual(draws,[[0,Infinity],[step,step*2]]);
  fail=true;assert.throws(submit,/depth failure/);fail=false;
  assert.deepEqual(g.drawRange,{start:0,count:Infinity});
  camera.position.x=7;camera.updateMatrixWorld();submit();
  assert.deepEqual(draws.at(-1),[step,step*2+3]);
  camera.position.x=100;camera.updateMatrixWorld();submit();
  assert.equal(draws.length,4);
  f.env.program.currentProgram=null;submit();f.env.program.currentProgram={};
  f.env.xr=true;submit();f.env.xr=false;
  f.env.playing=false;submit();f.env.playing=true;
  tile.customDepthMaterial=depth;submit();tile.customDepthMaterial=undefined;
  camera.projectionMatrix.elements[1]=NaN;submit();camera.updateProjectionMatrix();
  g.setDrawRange(3,12);submit();g.setDrawRange(0,Infinity);
  g.index!.needsUpdate=true;submit();prepareJeffersonShadow(tile);
  g.attributes.position.needsUpdate=true;submit();
  assert.deepEqual(draws.slice(4),[[0,Infinity],[0,Infinity],[0,Infinity],[0,Infinity],[0,Infinity],[3,12],[0,Infinity],[0,Infinity]]);
  stop();target.dispose();g.dispose();depth.dispose();f.material.dispose();f.geometry.dispose();
 }
});
