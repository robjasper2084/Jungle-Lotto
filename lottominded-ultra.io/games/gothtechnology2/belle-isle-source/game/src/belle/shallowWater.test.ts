import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {inside,ParkTerrain,type ParkMap} from './terrain.ts';
import * as T from 'three';
import {createWater} from './water.ts';
import {SHALLOW_LIMITS,planShallows,addShallowWater,type ShoalStone} from './shallowWater.ts';
import {addLivingCanals,planLivingCanals,CANAL_DETAIL_LIMITS,type CanalPiece} from './livingCanals.ts';
const map:ParkMap=JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8'));
test('shallow lagoon detail stays bounded, deterministic and inside actual water',()=>{
 const a=planShallows(map);assert.deepEqual(a,planShallows(map));
 assert(a.edges>0&&a.edges<=2100);
 assert.equal(a.points.length,a.edges*12);
 assert.equal(a.index.length,a.edges*6);
 assert(a.stones.length<=115);
 for(const p of a.stones){assert([p.x,p.y,p.z,p.size,p.yaw].every(Number.isFinite));
  assert(map.water.some(w=>inside(p.x,p.z,w.points)&&!w.holes.some(h=>inside(p.x,p.z,h))));}
 assert.equal(SHALLOW_LIMITS.smooth.stones,0);assert(SHALLOW_LIMITS.high.stones>SHALLOW_LIMITS.automatic.stones);
});

test('render-order and transparency keep submerged stones visible through High/Automatic water',()=>{
 const scene=new T.Scene(),p=planShallows(map).stones[0],camera=new T.PerspectiveCamera();
 camera.position.set(p.x,2,p.z);
 const water=createWater(scene,{} as T.WebGLRenderer,map,new ParkTerrain(map),
  ()=>new T.PlaneGeometry(1,1).rotateX(-Math.PI/2));
 const lagoon=scene.children.find(x=>x.name.startsWith('Lagoon · ')) as T.Mesh<T.BufferGeometry,T.MeshPhysicalMaterial>;
 const bed=scene.getObjectByName('Submerged lagoon sediment bed') as T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>;
 const stones=scene.getObjectByName('Visible submerged lagoon stones') as T.InstancedMesh<T.BufferGeometry,T.MeshStandardMaterial>;
 const edge=scene.getObjectByName('Lagoon shallow-depth and ripple gradient') as T.Mesh<T.BufferGeometry,T.ShaderMaterial>;
 assert(lagoon&&bed&&stones&&edge,'real lagoon layers must exist');
 for(const tier of ['automatic','high']){
  water.setQuality(tier);water.update(tier==='high'?1:2,camera);
  assert(lagoon.material.transparent&&lagoon.material.depthWrite===false);
  assert(lagoon.material.depthTest&&lagoon.material.opacity>0&&lagoon.material.opacity<1);
  assert.equal(bed.visible,true);assert.equal(bed.material.transparent,false);
  assert.equal(stones.material.transparent,false);assert(stones.count>0);
  assert(edge.visible&&edge.material.transparent&&!edge.material.depthWrite);
  assert(edge.renderOrder>lagoon.renderOrder,'shallow ripple must be drawn after lagoon refraction');
 }
 water.setQuality('smooth');
 water.update(3,camera);
 assert.equal(lagoon.material.transparent,false);
 assert.equal(lagoon.material.depthWrite,true);
 assert.equal(bed.visible,false);assert.equal(edge.visible,false);
 assert.equal(stones.visible,false);
});

const polygon=()=>new T.PlaneGeometry(1,1).rotateX(-Math.PI/2);
const getPool=(scene:T.Scene,name:string)=>{
 const mesh=scene.getObjectByName(name);assert(mesh instanceof T.InstancedMesh);return mesh;
};
const quality=(q:string)=>q==='high'||q==='smooth'?q:'automatic';

// Independent legacy writer: every selected slot is rebuilt, including slots
// whose plant identity has not changed. Compare real Float32 buffer contents.
function legacyPool(capacity:number,colored:boolean){
 const mesh=new T.InstancedMesh(new T.BufferGeometry(),new T.MeshBasicMaterial(),capacity);
 if(colored)mesh.setColorAt(0,new T.Color());
 const transform=new T.Object3D(),tint=new T.Color();
 return {mesh,write(sites:readonly (ShoalStone|CanalPiece)[]){
  mesh.count=sites.length;mesh.visible=sites.length>0;
  for(let i=0;i<sites.length;i++){
   const p=sites[i];transform.position.set(p.x,p.y,p.z);transform.rotation.set(0,p.yaw,0);
   if('size' in p)transform.scale.set(p.size,p.size*.73,p.size);else transform.scale.setScalar(p.scale);
   transform.updateMatrix();mesh.setMatrixAt(i,transform.matrix);
   if('color' in p)mesh.setColorAt(i,tint.setHex(p.color));
  }
 }};
}
function selected<P extends {x:number;z:number}>(sites:readonly P[],x:number,z:number,range:number,limit:number){
 return sites.filter(p=>(p.x-x)**2+(p.z-z)**2<range*range)
  .sort((a,b)=>(a.x-x)**2+(a.z-z)**2-(b.x-x)**2-(b.z-z)**2).slice(0,limit);
}
function samePool(actual:T.InstancedMesh,expected:T.InstancedMesh){
 assert.equal(actual.count,expected.count);assert.equal(actual.visible,expected.visible);
 assert.deepEqual(actual.instanceMatrix.array,expected.instanceMatrix.array);
 if(expected.instanceColor)assert.deepEqual(actual.instanceColor?.array,expected.instanceColor.array);
 else assert.equal(actual.instanceColor,null);
}

test('shallow stone cache retains every legacy Float32 transform through relocation and quality changes',()=>{
 const scene=new T.Scene(),plan=planShallows(map),water=addShallowWater(scene,map,polygon);
 const rock=getPool(scene,'Visible submerged lagoon stones'),reference=legacyPool(rock.instanceMatrix.count,false);
 const geometry=rock.geometry,material=rock.material,attribute=rock.instanceMatrix,bounds=rock.boundingSphere;
 const edge=scene.getObjectByName('Lagoon shallow-depth and ripple gradient') as T.Mesh<T.BufferGeometry,T.ShaderMaterial>;
 const first=plan.stones[0],middle=plan.stones[Math.floor(plan.stones.length/2)],last=plan.stones.at(-1)!;
 let priorX=Infinity,priorZ=Infinity,current='automatic',time=0;
 const steps:[number,number,string?][]=[
  [first.x,first.z],[first.x+7.99,first.z],[first.x+8,first.z],
  [first.x,first.z,'high'],[middle.x,middle.z],[last.x,last.z],
  [last.x,last.z,'smooth'],[last.x,last.z,'high'],[10000,10000],
  [first.x,first.z,'automatic'],[first.x,first.z,'ultra'],[first.x,first.z,'high'],
 ];
 for(const [x,z,tier] of steps){
  if(tier){water.setQuality(tier);current=tier;priorX=Infinity;}
  water.update(x,z,++time);
  if(Math.hypot(x-priorX,z-priorZ)>=8){
   priorX=x;priorZ=z;const budget=SHALLOW_LIMITS[quality(current)];
   reference.write(selected(plan.stones,x,z,budget.range,budget.stones));
  }
  samePool(rock,reference.mesh);assert.equal(water.stats.visibleStones,rock.count);
  assert.equal(edge.material.uniforms.time.value,time,'water animation advances even below the movement threshold');
  assert.equal(rock.geometry,geometry);assert.equal(rock.material,material);assert.equal(rock.instanceMatrix,attribute);
  assert.equal(rock.boundingSphere,bounds);assert.equal(rock.castShadow,false);assert.equal(rock.frustumCulled,true);
 }
});

test('unchanged stone slots skip matrix writes and uploads when hidden slots return',()=>{
 const scene=new T.Scene(),water=addShallowWater(scene,map,polygon),first=planShallows(map).stones[0];
 const rock=getPool(scene,'Visible submerged lagoon stones'),setMatrix=rock.setMatrixAt;
 let writes=0;rock.setMatrixAt=function(index,matrix){writes++;return setMatrix.call(this,index,matrix);};
 water.setQuality('high');water.update(first.x,first.z,1);
 const count=rock.count,version=rock.instanceMatrix.version,initial=rock.instanceMatrix.array.slice();
 assert(count>0);assert.equal(writes,count);rock.instanceMatrix.clearUpdateRanges();writes=0;
 for(const tier of ['high','smooth','high']){
  water.setQuality(tier);water.update(first.x,first.z,2);
 }
 water.update(10000,10000,3);assert.equal(rock.count,0);
 water.update(first.x,first.z,4);
 assert.equal(rock.count,count);assert.equal(writes,0);
 assert.equal(rock.instanceMatrix.version,version);assert.deepEqual(rock.instanceMatrix.updateRanges,[]);
 assert.deepEqual(rock.instanceMatrix.array,initial);
});

test('deferred shallow uploads preserve all pending matrices across reorder and shrinking views',()=>{
 const scene=new T.Scene(),water=addShallowWater(scene,map,polygon),plan=planShallows(map);
 const rock=getPool(scene,'Visible submerged lagoon stones'),attribute=rock.instanceMatrix;
 const gpu=new Float32Array(attribute.array),reference=legacyPool(attribute.count,false);
 let gpuVersion=attribute.version;
 const views=[plan.stones[0],plan.stones[Math.floor(plan.stones.length/2)],plan.stones.at(-1)!];
 for(const [i,p] of views.entries()){
  const tier=i===1?'automatic':'high';water.setQuality(tier);water.update(p.x,p.z,i);
  const budget=SHALLOW_LIMITS[tier];reference.write(selected(plan.stones,p.x,p.z,budget.range,budget.stones));
  // A warmup/reflection view can update the pool before it has been drawn.
  // Recreate Three's ranged upload only for the final view in this sequence.
  if(i!==views.length-1)continue;
  assert(attribute.version>gpuVersion);
  for(const range of attribute.updateRanges)gpu.set(attribute.array.slice(range.start,range.start+range.count),range.start);
  gpuVersion=attribute.version;attribute.clearUpdateRanges();
  assert.deepEqual(gpu,reference.mesh.instanceMatrix.array);
  assert.equal(rock.count,reference.mesh.count);
 }
 assert.equal(gpuVersion,attribute.version);
});

test('existing canal reed and branch caches retain legacy matrices, colors, order and moving wind',()=>{
 const scene=new T.Scene(),terrain=new ParkTerrain(map),plan=planLivingCanals(map,terrain),canals=addLivingCanals(scene,map,terrain);
 const reeds=getPool(scene,'Sheltered canal reeds and sedges'),branches=getPool(scene,'Dry fallen branches along wooded canals');
 const refReeds=legacyPool(reeds.instanceMatrix.count,!!reeds.instanceColor),refBranches=legacyPool(branches.instanceMatrix.count,!!branches.instanceColor);
 const shader={uniforms:{},vertexShader:'#include <begin_vertex>',fragmentShader:''} as unknown as T.WebGLProgramParametersWithUniforms;
 (reeds.material as T.Material).onBeforeCompile(shader,{} as T.WebGLRenderer);
 const first=plan.reeds[0],last=plan.reeds.at(-1)!;
 let priorX=Infinity,priorZ=Infinity,current='automatic',time=0;
 for(const [x,z,tier] of [[first.x,first.z,'high'],[first.x+6.99,first.z],[first.x+7,first.z],
  [last.x,last.z,'automatic'],[last.x,last.z,'smooth'],[last.x,last.z,'high'],[10000,10000],[first.x,first.z,'high']] as [number,number,string?][]){
  if(tier){canals.setQuality(tier);current=tier;priorX=Infinity;}
  canals.update(x,z,++time);
  if(Math.hypot(x-priorX,z-priorZ)>=7){
   priorX=x;priorZ=z;const budget=CANAL_DETAIL_LIMITS[quality(current)];
   refReeds.write(selected(plan.reeds,x,z,budget.range,budget.reeds));
   refBranches.write(selected(plan.branches,x,z,budget.range,budget.branches));
  }
  samePool(reeds,refReeds.mesh);samePool(branches,refBranches.mesh);
  assert.equal(shader.uniforms.canalWind.value,time);
  assert.equal(canals.stats.visibleReeds,reeds.count);assert.equal(canals.stats.visibleBranches,branches.count);
 }
});
