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
