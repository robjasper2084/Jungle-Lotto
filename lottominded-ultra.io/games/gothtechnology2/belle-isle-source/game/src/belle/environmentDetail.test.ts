import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {SHORE_BUDGETS,visibleWithHysteresis} from './environmentDetail.ts';
import {createShoreDetailPool,type ShoreInstance} from './shoreDetail.ts';
import {shoreStoneBound,shoreStoneGeometry,shoreStoneMaterial} from './shoreStone.ts';

test('landmark visibility stays stable inside a culling dead band',()=>{
 let visible=true;
 for(const distance of [99,101,104,98,109]){visible=visibleWithHysteresis(distance,100,visible,10);assert(visible);}
 visible=visibleWithHysteresis(111,100,visible,10);assert.equal(visible,false);
 for(const distance of [109,101,99,91]){visible=visibleWithHysteresis(distance,100,visible,10);assert.equal(visible,false);}
 assert(visibleWithHysteresis(89,100,visible,10));assert.equal(visibleWithHysteresis(Infinity,100,true),false);
});
test('shore pools keep a fixed draw/instance budget and stop drawing far from the bank',()=>{
 const scene=new T.Scene(),instances:ShoreInstance[]=Array.from({length:2200},(_,i)=>({x:(i%40)-20,y:2,z:Math.floor(i/40)-28,yaw:0,sx:1,sy:1,sz:1,color:0x667744}));
 const pool=createShoreDetailPool(scene,new T.IcosahedronGeometry(1,1),new T.MeshStandardMaterial(),instances,'rocks','test bank');
 const mesh=scene.children[0] as T.InstancedMesh;
 for(const quality of ['smooth','automatic','high'] as const){pool.setQuality(quality);pool.update(0,0);assert.equal(mesh.count,SHORE_BUDGETS[quality].rocks);assert.equal(scene.children.length,1);assert(mesh.visible);}
 pool.update(10000,10000);assert.equal(mesh.count,0);assert.equal(mesh.visible,false);
});
test('shore buffers upload only when the camera selects different placements or slot order',()=>{
 const scene=new T.Scene(),instances=[0,26].map((x,i)=>({x,y:2,z:0,yaw:0,sx:1,sy:1,sz:1,color:i?0x335522:0x667744}));
 const pool=createShoreDetailPool(scene,new T.PlaneGeometry(),new T.MeshStandardMaterial(),instances,'plants','test grass');
 const mesh=scene.children[0] as T.InstancedMesh;pool.update(0,0);
 const matrixVersion=mesh.instanceMatrix.version,colorVersion=mesh.instanceColor!.version;
 for(let x=0;x<8;x+=.25)pool.update(x,0);
 pool.update(8,0);
 assert.equal(mesh.instanceMatrix.version,matrixVersion);
 assert.equal(mesh.instanceColor!.version,colorVersion);
 pool.update(24,0);
 assert.equal(mesh.instanceMatrix.version,matrixVersion+1);
 assert.equal(mesh.instanceColor!.version,colorVersion+1);
 const matrix=new T.Matrix4(),color=new T.Color();
 mesh.getMatrixAt(0,matrix);mesh.getColorAt(0,color);
 assert.equal(matrix.elements[12],26);
 assert.equal(color.getHex(),instances[1].color);
 pool.update(10000,10000);
 assert.equal(mesh.count,0);
 pool.update(24,0);
 assert.equal(mesh.count,2);
 assert.equal(mesh.instanceMatrix.version,matrixVersion+1);
 assert.equal(mesh.instanceColor!.version,colorVersion+1);
});

test('riprap keeps shader-deformed stones within bounds and culls each camera independently',()=>{
 const geometry=shoreStoneGeometry(),bound=shoreStoneBound(geometry),positions=geometry.getAttribute('position');
 for(let i=0;i<positions.count;i++){
  const x=positions.getX(i),y=positions.getY(i),z=positions.getZ(i);
  for(const fade of [0,.5,1])for(const lean of [-.24,.24])for(const rise of [.8,1.2]){
   assert(Math.hypot(fade*x+lean*y,fade*y*rise,fade*z)<=bound.radius+1e-8);
  }
 }
 const scene=new T.Scene(),material=shoreStoneMaterial();
 const stones=[-20,20].map((z,i)=>({x:0,y:0,z,yaw:0,sx:1,sy:1,sz:1,color:i?0xff0000:0x00ff00}));
 const pool=createShoreDetailPool(scene,geometry,material,stones,'rocks','test riprap',bound);
 pool.update(0,0);
 const mesh=scene.children[0] as T.InstancedMesh,camera=new T.PerspectiveCamera(60,1,.1,200);
 const matrix=new T.Matrix4(),color=new T.Color();
 for(const z of [-20,20,-20]){
  camera.lookAt(0,0,z);camera.updateMatrixWorld(true);
  scene.onBeforeRender({} as T.WebGLRenderer,scene,camera,geometry,material,null!);
  assert.equal(mesh.count,1);mesh.getMatrixAt(0,matrix);mesh.getColorAt(0,color);
  assert.equal(matrix.elements[14],z);assert.equal(color.getHex(),z<0?0x00ff00:0xff0000);
  const ray=new T.Raycaster(new T.Vector3(),new T.Vector3(0,0,-Math.sign(z)));
  assert(ray.intersectObject(mesh).some(h=>h.instanceId===(z<0?1:0)));
 }
 assert.equal(pool.stats.visible,2);
});
