import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {skipEmptyColourDraws} from './emptyColourDraws.ts';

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
