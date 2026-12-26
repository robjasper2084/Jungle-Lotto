import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {isStaticAtmosphereProgram,registerAtmosphereProgram,inheritAtmosphereProgram} from './atmosphereProgramIdentity.ts';
import {WorldAtmosphere} from './worldAtmosphere.ts';
import {installGardenPackets,stageGardenPackets} from './gardenPackets.ts';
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
 return {scene,parent,tiles,frame,env,mock,material,camera,reverse(){opaque=opaque.slice().reverse();}};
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

test('covered Metal views prime only the live prefix and never substitute a warmup draw',()=>{
 const {scene,frame,parent,tiles,env}=setup();
 const covered=new T.PerspectiveCamera();
 stageGardenPackets(covered);
 env.enabled=false;
 const original=frame(scene,covered);
 assert.equal(original.length,3);
 const packet=parent.children[3] as T.InstancedMesh;
 assert(packet&&packet.count===0&&!packet.castShadow);
 assert.deepEqual(packet.instanceMatrix.updateRanges,[{start:0,count:6*16}]);
 assert.deepEqual(packet.instanceColor!.updateRanges,[{start:0,count:6*3}]);
 const version=packet.instanceMatrix.version;
 assert.deepEqual(frame(scene,covered),original);
 assert.equal(packet.instanceMatrix.version,version);
 env.enabled=true;
 const game=frame();
 assert.equal(game.length,1);
 assert.deepEqual(game[0].matrix,original.flatMap(d=>d.matrix));
 assert.deepEqual(game[0].tint,original.flatMap(d=>d.tint));
 tiles[1].count=1;
 assert.equal(frame().length,3);
 assert.deepEqual(packet.instanceMatrix.updateRanges,[{start:0,count:5*16}]);
 assert.deepEqual(packet.instanceColor!.updateRanges,[{start:0,count:5*3}]);
 assert.equal(frame()[0].count,5);
});

test('shadow and reflection draws cannot stage a packet or hide a changed tile',()=>{
 const {scene,parent,frame,tiles,env}=setup();
 const covered=new T.PerspectiveCamera();
 stageGardenPackets(covered);
 env.enabled=false;
 frame(null,covered);
 env.target=true;frame(scene,covered);env.target=false;
 assert.equal(parent.children.length,3);
 frame(scene,covered);
 tiles[0].setMatrixAt(0,new T.Matrix4().makeTranslation(3,5,7));
 tiles[0].instanceMatrix.needsUpdate=true;
 env.enabled=true;
 const changed=frame();
 assert.equal(changed.length,3);
 assert.deepEqual(frame()[0].matrix,changed.flatMap(d=>d.matrix));
});

test('static maple draws omit only complete trailing groups outside this colour camera',()=>{
 const scene=new T.Scene(),garden=new T.Group(),grove=new T.Group();
 garden.name='Sunset Point reference garden';grove.name='Reference full autumn maple canopies';
 scene.add(garden);garden.add(grove);
 const geometry=new T.PlaneGeometry(1,1);
 const material=new T.MeshStandardMaterial({name:'Reference autumn leaves',side:T.DoubleSide});
 const leaves=new T.InstancedMesh(geometry,material,7200);
 leaves.name='Sunset Point maple leaves 0,0';leaves.castShadow=true;leaves.receiveShadow=true;
 const matrix=new T.Matrix4();
 for(let i=0;i<leaves.count;i++){
  const x=i<2400?0:i<4800?30:60;
  leaves.setMatrixAt(i,matrix.makeTranslation(x,0,-8));
 }
 grove.add(leaves);scene.updateMatrixWorld(true);
 const camera=new T.PerspectiveCamera(60,1,.1,200);
 let submitted=0,playing=true,offscreen=false,fail=false;
 const mock={xr:{isPresenting:false},getRenderTarget:()=>offscreen?{}:null,
  renderBufferDirect(){submitted=leaves.count;if(fail)throw Error('draw aborted');}};
 const renderer=mock as unknown as T.WebGLRenderer;
 const atmosphere=new WorldAtmosphere(scene,new T.Texture());
 atmosphere.flush();
 assert.notEqual(material.onBeforeCompile,T.Material.prototype.onBeforeCompile);
 installGardenPackets(renderer,scene,()=>playing);
 function draw(x=0){
  camera.position.x=x;camera.updateMatrixWorld();submitted=0;
  renderer.renderBufferDirect(camera,scene,geometry,material,leaves,null!);
  assert.equal(leaves.count,7200);
  return submitted;
 }
 assert.equal(draw(0),2400);
 assert.equal(draw(30),4800);
 assert.equal(draw(60),7200);
 assert.equal(draw(90),0);
 submitted=0;renderer.renderBufferDirect(camera,null!,geometry,material,leaves,null!);assert.equal(submitted,7200);
 const compile=material.onBeforeCompile;
 material.onBeforeCompile=()=>{};assert.equal(draw(),7200);material.onBeforeCompile=compile;
 offscreen=true;assert.equal(draw(),7200);offscreen=false;
 playing=false;assert.equal(draw(),7200);playing=true;
 mock.xr.isPresenting=true;assert.equal(draw(),7200);mock.xr.isPresenting=false;
 scene.overrideMaterial=material;assert.equal(draw(),7200);scene.overrideMaterial=null;
 material.displacementMap=new T.Texture();assert.equal(draw(),7200);material.displacementMap=null;
 leaves.position.x=-30;leaves.updateMatrixWorld(true);assert.equal(draw(),4800);
 fail=true;assert.throws(()=>draw(),/draw aborted/);assert.equal(leaves.count,7200);fail=false;
 leaves.setMatrixAt(7199,matrix.makeTranslation(30,0,-8));leaves.instanceMatrix.needsUpdate=true;
 assert.equal(draw(),7200);
 atmosphere.dispose();
});

test('the static atmosphere receipt never whitelists wind or unknown shader wrappers',()=>{
 const owner={},material=new T.MeshStandardMaterial();
 const native=material.onBeforeCompile;
 material.onBeforeCompile=()=>{};
 registerAtmosphereProgram(material,owner,true,native);
 assert.equal(isStaticAtmosphereProgram(material.onBeforeCompile),false);
 const wind=material.onBeforeCompile;
 material.onBeforeCompile=()=>{};
 registerAtmosphereProgram(material,owner,false,wind);
 assert.equal(isStaticAtmosphereProgram(material.onBeforeCompile),false);
 material.onBeforeCompile=()=>{};
 registerAtmosphereProgram(material,owner,false,native);
 const approved=material.onBeforeCompile;
 assert.equal(isStaticAtmosphereProgram(approved),true);
 material.onBeforeCompile=()=>{};
 inheritAtmosphereProgram(material,approved);
 assert.equal(isStaticAtmosphereProgram(material.onBeforeCompile),false);
});
