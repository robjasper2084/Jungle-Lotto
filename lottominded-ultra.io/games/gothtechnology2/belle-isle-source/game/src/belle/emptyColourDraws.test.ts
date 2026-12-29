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

test('Metal flight skips empty bridge spans after launch and retains visible views and warmup',async()=>{
 const {readFileSync}=await import('node:fs');
 const {addMacArthurSpandrels}=await import('./macArthurSpandrels.ts');
 const {cullMacArthurSpans}=await import('./macArthurSpanCulling.ts');
 const main=readFileSync(new URL('./main.ts',import.meta.url),'utf8');
 const start=main.indexOf('if(!softwareStartup)skipEmptyColourDraws(');
 const setupCode=main.slice(start,main.indexOf(';',start)+1);
 const install=new Function('skipEmptyColourDraws','renderer','scene','appleMetal','ipad','appleTouchGpu','active','scenePreparing','softwareStartup',setupCode);
 const {bridge,spawn}=JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8'));
 const scene=new T.Scene();addMacArthurSpandrels(scene,bridge);cullMacArthurSpans(scene);scene.updateMatrixWorld();
 const mesh=scene.children[0] as T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>;
 const {geometry,material}=mesh,heading=Math.atan2(421-spawn.x,628-spawn.z),sx=Math.sin(heading),sz=Math.cos(heading);
 for(const [metal,ipad,touch,active,preparing,software,skip] of [
  [true,false,false,true,false,false,true],[false,true,true,true,false,false,true],
  [false,false,false,true,false,false,false],[true,false,false,false,false,false,false],
  [true,false,false,true,true,false,false],[true,false,false,true,false,true,false],
 ]){
  const draws:number[]=[];
  const renderer={getRenderTarget:()=>null,xr:{isPresenting:false},properties:{get:()=>({currentProgram:{},__version:material.version})},
   renderBufferDirect(){draws.push(geometry.drawRange.count);}} as unknown as T.WebGLRenderer;
  install(skipEmptyColourDraws,renderer,scene,metal,ipad,touch,active,preparing,software);
  for(const aspect of [390/844,16/9])for(const fp of [false,true]){
   const camera=new T.PerspectiveCamera(fp?72:63,aspect,.08,22000);
   for(const offset of [120,-100]){
    const x=421+offset*sx,z=628+offset*sz;
    if(fp){camera.position.set(x-.4*sx,26.58,z-.4*sz);camera.lookAt(x+11.6*sx,26.58-12*Math.tan(.22),z+11.6*sz);}
    else{camera.position.set(x-5.4*sx,28.65,z-5.4*sz);camera.lookAt(x,26.15,z);}
    camera.updateMatrixWorld();
    assert(new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)).intersectsObject(mesh));
    mesh.onBeforeRender(renderer,scene,camera,geometry,material,null!);
    const count=geometry.drawRange.count;assert.equal(count===0,offset===120);
    draws.length=0;renderer.renderBufferDirect(camera,scene,geometry,material,mesh,null!);
    mesh.onAfterRender(renderer,scene,camera,geometry,material,null!);
    assert.deepEqual(draws,skip&&count===0?[]:[count]);assert.equal(geometry.drawRange.count,Infinity);
   }
  }
 }
 geometry.dispose();material.dispose();
});
