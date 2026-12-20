import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {installGardenPackets} from './gardenPackets.ts';
import {trimOffscreenInstanceRows} from './instanceRowCulling.ts';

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

test('flower packets use the native row count and leave unsupported callbacks alone',()=>{
 const scene=new T.Scene(),garden=new T.Group(),beds=new T.Group(),view=new T.PerspectiveCamera(60,1,.1,100);
 garden.name='Fountain & Casino reference garden';garden.add(beds);scene.add(garden);
 view.updateMatrixWorld();
 const material=new T.MeshStandardMaterial({name:'Reference flower stems'});
 const geometry=new T.CylinderGeometry(.009,.015,1,4);
 const rows=[{box:new T.Box3(new T.Vector3(-.1,-.1,-5),new T.Vector3(.1,.1,-4)),end:1},
  {box:new T.Box3(new T.Vector3(200,0,-5),new T.Vector3(201,.1,-4)),end:2}];
 const tiles=[1,2,3].map(index=>{
  const mesh=new T.InstancedMesh(geometry,material,2);
  mesh.setMatrixAt(0,new T.Matrix4().makeTranslation(index*.1,0,-4));
  mesh.setMatrixAt(1,new T.Matrix4().makeTranslation(200,0,-4));
  trimOffscreenInstanceRows(mesh,rows);
  beds.add(mesh);
  return mesh;
 });
 const visited:{count:number;coloured:boolean}[]=[];
 const opaque=tiles.map(object=>({object,geometry,material,group:null}));
 const mock={info:{render:{frame:0}},xr:{isPresenting:false},getRenderTarget:()=>null,renderLists:{get:()=>({opaque})},
  renderBufferDirect(_c:unknown,_s:unknown,_g:unknown,_m:unknown,mesh:T.InstancedMesh){
   visited.push({count:mesh.count,coloured:!!mesh.instanceColor});
  }
 };
 const renderer=mock as unknown as T.WebGLRenderer;
 installGardenPackets(renderer,scene,()=>true);
 function draw(){
  mock.info.render.frame++;visited.length=0;
  for(const mesh of tiles){
   mesh.onBeforeRender(renderer,scene,view,geometry,material,null as never);
   renderer.renderBufferDirect(view,scene,geometry,material,mesh,null as never);
   mesh.onAfterRender(renderer,scene,view,geometry,material,null as never);
  }
  assert.deepEqual(tiles.map(mesh=>mesh.count),[2,2,2]);
  return visited.slice();
 }
 assert.deepEqual(draw(),[{count:1,coloured:false},{count:1,coloured:false},{count:1,coloured:false}]);
 assert.deepEqual(draw(),[{count:3,coloured:false}]);
 const saved=tiles[2].onAfterRender;
 tiles[2].onAfterRender=(...args)=>saved.apply(tiles[2],args);
 assert.equal(draw().length,3);
});

test('disjoint limestone runs retain exact order, including a native separator and a bounded third run',()=>{
 const scene=new T.Scene(),garden=new T.Group(),camera=new T.PerspectiveCamera();
 garden.name='Sunset Point reference garden';scene.add(garden);
 const material=new T.MeshStandardMaterial({name:'Reference shoreline limestone'});
 const near=new T.IcosahedronGeometry(1,1),far=new T.IcosahedronGeometry(1,0);
 const tiles=Array.from({length:12},(_,i)=>{
  const mesh=new T.InstancedMesh(i%4===0?far:near,material,1);
  mesh.setMatrixAt(0,new T.Matrix4().makeTranslation(i,1,-9));
  mesh.setColorAt(0,new T.Color(.1,i/12,.5));
  mesh.receiveShadow=true;garden.add(mesh);return mesh;
 });
 const list=tiles.map(object=>({object,geometry:object.geometry,material,group:null}));
 const actual:number[]=[],sizes:number[]=[];
 const mock={info:{render:{frame:0}},xr:{isPresenting:false},getRenderTarget:()=>null,renderLists:{get:()=>({opaque:list})},
  renderBufferDirect(_c:unknown,_s:unknown,_g:unknown,_m:unknown,mesh:T.InstancedMesh){
   sizes.push(mesh.count);for(let i=0;i<mesh.count;i++)actual.push(mesh.instanceMatrix.array[i*16+12]);
  }
 };
 const renderer=mock as unknown as T.WebGLRenderer;
 installGardenPackets(renderer,scene,()=>true);
 const render=()=>{
  mock.info.render.frame++;actual.length=sizes.length=0;
  for(const {object,geometry} of list)renderer.renderBufferDirect(camera,scene,geometry,material,object,null!);
  assert.deepEqual(actual,tiles.map(t=>t.instanceMatrix.array[12]));
  return sizes.slice();
 };
 assert.equal(render().length,12);
 assert.deepEqual(render(),[1,3,1,3,1,1,1,1]);
 assert.equal(garden.children.length,tiles.length+2);
 tiles[6].setMatrixAt(0,new T.Matrix4().makeTranslation(81,1,-9));
 tiles[6].instanceMatrix.needsUpdate=true;
 assert.deepEqual(render(),[1,3,1,1,1,1,1,1,1,1]);
 assert.deepEqual(render(),[1,3,1,3,1,1,1,1]);
 assert.equal(garden.children.length,tiles.length+2);
});

test('a changed tint uploads only its own components and leaves matrices alone',()=>{
 const {frame,tiles,parent}=setup();
 frame();frame();
 const scratch=parent.children[3] as T.InstancedMesh;
 const matrices=scratch.instanceMatrix,colors=scratch.instanceColor!;
 // Three clears ranges after completing a buffer update.
 matrices.clearUpdateRanges();colors.clearUpdateRanges();
 const version=matrices.version;
 tiles[1].setColorAt(0,new T.Color(.1,.3,.8));tiles[1].instanceColor!.needsUpdate=true;
 const expanded=frame();assert.equal(expanded.length,3);
 assert.equal(matrices.version,version);assert.deepEqual(matrices.updateRanges,[]);
 assert.deepEqual(colors.updateRanges,[{start:3,count:6}]);
 assert.deepEqual(frame()[0].tint,expanded.flatMap(x=>x.tint));
 // Simulate a second change before a pending partial upload was consumed.
 tiles[2].setColorAt(1,new T.Color(.2,.4,.5));tiles[2].instanceColor!.needsUpdate=true;
 frame();assert.deepEqual(colors.updateRanges,[{start:3,count:15}]);
 assert.equal(matrices.version,version);
});
