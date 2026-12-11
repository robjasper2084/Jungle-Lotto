import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {installGardenPackets} from './gardenPackets.ts';

function setup(){
 const scene=new T.Scene(),parent=new T.Group(),camera=new T.PerspectiveCamera();
 const material=new T.MeshStandardMaterial(),geometry=new T.IcosahedronGeometry(1,1);
 parent.name="Sunset Point reference garden";material.name="Reference shaded inner canopy";
 scene.add(parent);
 const tiles=[1,2,3].map(i=>{
  const mesh=new T.InstancedMesh(geometry,material,i);
  for(let k=0;k<i;k++){
   mesh.setMatrixAt(k,new T.Matrix4().makeTranslation(i,k,0));
   mesh.setColorAt(k,new T.Color(i/4,k/4,.5));
  }
  mesh.receiveShadow=true;mesh.castShadow=true;parent.add(mesh);return mesh;
 });
 const draws:{name:string;count:number;matrix:number[];tint:number[]}[]=[];
 let opaque=tiles.map(object=>({object,geometry,material,group:null}));
 const env={enabled:true,target:false};
 const mock={info:{render:{frame:0}},xr:{isPresenting:false},getRenderTarget:()=>env.target?{}:null,
  renderLists:{get:()=>({opaque})},
  renderBufferDirect(_c:unknown,_s:unknown,_g:unknown,_m:unknown,mesh:T.InstancedMesh){
   draws.push({name:mesh.name,count:mesh.count,matrix:Array.from(mesh.instanceMatrix.array.slice(0,mesh.count*16)),tint:Array.from(mesh.instanceColor!.array.slice(0,mesh.count*3))});
  }
 };
 const renderer=mock as unknown as T.WebGLRenderer;
 installGardenPackets(renderer,scene,()=>env.enabled);
 function frame(world:T.Scene|null=scene,view:T.Camera=camera){
  mock.info.render.frame++;draws.length=0;
  for(const {object} of opaque)renderer.renderBufferDirect(view,world!,geometry,material,object,null!);
  return draws.slice();
 }
 return {scene,parent,tiles,frame,env,mock,material,reverse(){opaque=opaque.slice().reverse();}};
}

test('garden draw preserves sorted matrix and tint bytes, source counts and shadow flags',()=>{
 const {frame,tiles,reverse,parent}=setup();
 const initial=frame();assert.equal(initial.length,3);
 const combined=frame();assert.equal(combined.length,1);assert.equal(combined[0].count,6);
 assert.deepEqual(combined[0].matrix,initial.flatMap(d=>d.matrix));
 assert.deepEqual(combined[0].tint,initial.flatMap(d=>d.tint));
 assert.deepEqual(tiles.map(m=>m.count),[1,2,3]);assert(tiles.every(m=>m.castShadow&&m.visible));
 const scratch=parent.children[3] as T.InstancedMesh;
 assert(!scratch.castShadow&&!(scratch.material as T.Material).visible&&scratch.count===0);
 reverse();const changed=frame();assert.equal(changed.length,3);
 assert.deepEqual(frame()[0].matrix,changed.flatMap(d=>d.matrix));
});

test('changes in count, tint, transform or callbacks fall back to native draws',()=>{
 const {frame,tiles}=setup();frame();assert.equal(frame().length,1);
 tiles[1].count=1;assert.equal(frame().length,3);assert.equal(frame()[0].count,5);
 tiles[1].setColorAt(0,new T.Color(1,0,0));tiles[1].instanceColor!.needsUpdate=true;
 assert.equal(frame().length,3);assert.equal(frame().length,1);
 tiles[1].matrixWorld.makeTranslation(1,0,0);assert.equal(frame().length,3);
 tiles[1].matrixWorld.identity();tiles[2].onBeforeRender=()=>{};assert.equal(frame().length,3);
});

test('shadow, reflection, XR, orthographic, override and preparation draws stay native',()=>{
 const {frame,scene,env,mock,material}=setup();frame();assert.equal(frame().length,1);
 assert.equal(frame(null).length,3);assert.equal(frame(scene,new T.OrthographicCamera()).length,3);
 env.target=true;assert.equal(frame().length,3);env.target=false;
 mock.xr.isPresenting=true;assert.equal(frame().length,3);mock.xr.isPresenting=false;
 scene.overrideMaterial=material;assert.equal(frame().length,3);scene.overrideMaterial=null;
 env.enabled=false;assert.equal(frame().length,3);
});
