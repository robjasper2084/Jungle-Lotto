import * as T from 'three';
import {prepareJeffersonShadow,jeffersonShadowRange} from './jeffersonShadowRange.ts';
import {DirectionalShadowPlacement} from './directionalShadowPlacement.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync as read} from 'node:fs';
import {createHash} from 'node:crypto';
import {ParkTerrain,type ParkMap} from './terrain.ts';
import {districtCollisionBuildings} from './detroitGround.ts';
import {alignScottMap} from './fountainLayout.ts';
import {prepareWaterfrontMap} from './waterfrontPlan.ts';
import {prepareCoastGuardMap} from './coastGuard.ts';
import {APPROACH_IDS} from './jeffersonBlockIds.ts';
import {SERENGETI_BLOCK_IDS} from './serengetiBlock.ts';
import {JEFFERSON_BUILDING_IDS} from './jeffersonBuildings.ts';
import {JEFFERSON_BUILDING_PLACEMENTS} from './jeffersonPlacements.ts';
import {decodeDistrict,districtCollisions,districtStops,fromBridgeGrid} from './jeffersonBlocks.ts';
import index from './jeffersonDistrict.json' with {type:'json'};

const asset=(name:string)=>read(new URL('../../public/belle/approach/'+name,import.meta.url));
const digest=(b:Uint8Array)=>createHash('sha256').update(b).digest('hex');
const map:ParkMap=JSON.parse(read(new URL('../../public/belle/map.json',import.meta.url),'utf8'));
alignScottMap(map);prepareCoastGuardMap(map);prepareWaterfrontMap(map);
const terrain=new ParkTerrain(map,true);
districtCollisions(terrain);

test('the four mapped collections fill 219 unique shells without replacing bespoke or staged buildings',()=>{
 const preserve=new Set([...SERENGETI_BLOCK_IDS,...JEFFERSON_BUILDING_IDS,...index.retained,...JEFFERSON_BUILDING_PLACEMENTS.map(p=>p.buildingId)]);
 assert.equal(index.records.length,219);
 assert.equal(APPROACH_IDS.size,219);assert.equal(index.retained.length,4);
 assert.equal(SERENGETI_BLOCK_IDS.size,6);
 for(const id of preserve)assert.ok(!APPROACH_IDS.has(id),id);
 assert.deepEqual(['04','06','07','16'].map(id=>index.records.filter(v=>v.source===id).length),[21,53,33,112]);
 assert.equal(index.props.length,35);
 const sites=new Map([...map.buildings,...districtCollisionBuildings].map(s=>[s.id,s.points]));
 for(const {id,top} of index.records){
  const original=sites.get(id);assert.ok(original,id);
  const solid=terrain.boxes.find(b=>b.points===original);
  assert.ok(solid&&solid.height>=top,id);
 }
});

test('walking stops clear the prepared collision map and cars fit between the four fuel islands',()=>{
 assert.equal(districtStops.length,4);
 for(const {x,z,name} of districtStops){
  assert.ok(terrain.land(x,z)&&!terrain.obstructed(x,z,1.2),name);
 }
 for(const x of [104.438,111.438,119.438,126.438])assert.ok(terrain.obstructed(...fromBridgeGrid(x,70.978),.3));
 for(let i=0;i<=32;i++)for(let j=0;j<=12;j++){
  const [x,z]=fromBridgeGrid(100.692+i*29.492/32,65.251+j*11.454/12);
  const hit=terrain.flightSolids.ray({x,y:9,z},{x:0,y:-1,z:0},4,0);
  assert.ok(hit!==null&&Math.abs(hit-1.92)<.001);
 }
 for(const bx of [107.938,115.438,122.938]){
  const [x,z]=fromBridgeGrid(bx,70.978);
  for(let i=-20;i<=20;i++){
   const [px,pz]=fromBridgeGrid(bx,70.978+i/4);
   assert.ok(!terrain.obstructed(px,pz,1.28));
   assert.ok(!terrain.obstructedWithRockSupport(px,pz,.4,[]));
  }
  const hit=terrain.raycastObstacle({x,y:3.5,z},{x:0,y:1,z:0},6,.1);
  assert.ok(hit!==null&&Math.abs(hit-3.05)<.01);
 }
});

test('five full-size finish maps and the packed geometry are the exact authored set',()=>{
 assert.equal(index.maps.length,5);
 for(const {name,width,height,sha256,bytes} of index.maps){
  const blob=asset(name+'.webp');
  assert.equal(digest(blob),sha256);assert.equal(blob.length,bytes);
  assert.equal(blob.toString('ascii',8,12),'WEBP');
  assert.ok(Math.min(width,height)>=1024);
 }
 assert.equal(digest(asset('district.bin')),index.sha256);
});

test('decode every shipped triangle and material, reject partial downloads',async()=>{
 const blocks=await decodeDistrict(Uint8Array.from(asset('district.bin')));
 assert.equal(blocks.length,118);
 assert.equal(blocks.filter(b=>b.scale===1/4096).length,30);
 let letterFaces=0,occluded=0;
 assert.equal(index.finishes.length,index.materials.length);
 assert.deepEqual(index.finishes[20],[.73,0,2.55,.01368]);
 assert.deepEqual(index.finishes[16],[.135,.61,1,0]);
 let faces=0,vertices=0;
 const finishes=new Set<number>();
 for(const {g,scale,x,y,z} of blocks){
  assert.ok([scale,x,y,z,g.boundingSphere!.radius].every(Number.isFinite));
  const n=g.attributes.position.count;
  vertices+=n;faces+=g.index!.count/3;
  assert.ok(g.index!.array.every(i=>i<n));
  assert.equal(g.attributes.normal.count,n);
  for(const id of g.attributes.districtFinish.array)finishes.add(id);
  const access=g.attributes.districtVisibility;
  assert.equal(access.count,n);assert.ok(access.normalized);
  for(const a of access.array)if(a<240)occluded++;
  if(scale===1/4096){
   const v=g.attributes.position.array,f=g.index!.array;
   for(let k=0;k<f.length;k+=3){
    const a=3*f[k],b=3*f[k+1],c=3*f[k+2];
    const x=v[b]-v[a],y=v[b+1]-v[a+1],z=v[b+2]-v[a+2];
    const u=v[c]-v[a],w=v[c+1]-v[a+1],h=v[c+2]-v[a+2];
    assert.ok(y*h!==z*w||z*u!==x*h||x*w!==y*u,'Collapsed letter bevel');
    letterFaces++;
   }
  }
  g.dispose();
 }
 assert.equal(letterFaces,323408);assert.ok(occluded>100000);
 assert.equal(faces,1217290);assert.equal(vertices,2478162);
 assert.ok(Math.max(...finishes)<index.materials.length);
 assert.ok(finishes.has(31)&&finishes.has(32));
 await assert.rejects(decodeDistrict(new Uint8Array(16)),/Incomplete/);
 await assert.rejects(decodeDistrict(Uint8Array.from(asset('district.bin').subarray(0,256))));
});

test('the four stops keep every possible shadow caster in the real district at low and high sun',async()=>{
 const blocks=await decodeDistrict(Uint8Array.from(asset('district.bin')));
 const sun=new T.DirectionalLight(),place=new DirectionalShadowPlacement();
 const f=new T.Frustum(),m=new T.Matrix4(),v=new T.Vector3(),material=new T.MeshStandardMaterial();
 const scales=new Set<number>();
 let saved=0;
 for(const {g,x,y,z,scale} of blocks){
  const tile=new T.Mesh(g,material);tile.position.set(x,y,z);tile.scale.setScalar(scale);
  tile.updateMatrixWorld();prepareJeffersonShadow(tile);
  const index=g.index!,positions=g.getAttribute('position');
  for(const stop of districtStops)for(const direction of [[.4,.6,.55],[-.5,.32,-.24],[.1,.96,-.2]]){
   place.update(sun,new T.Vector3(...direction).normalize(),stop.x,stop.z,2);
   sun.updateMatrixWorld();sun.target.updateMatrixWorld();sun.shadow.updateMatrices(sun);
   const camera=sun.shadow.camera;
   f.setFromProjectionMatrix(m.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
   if(!f.intersectsObject(tile))continue;
   const range=jeffersonShadowRange(tile,g,camera);
   if(!range)continue;
   scales.add(scale);saved+=index.count-range.count;
   assert.equal(range.start%3,0);assert.equal(range.count%3,0);
   assert.ok(range.start+range.count<=index.count);
   // Independent world-space check of all excluded triples, including wind.
   const box=new T.Box3();
   for(let i=0;i<index.count;){
    if(i===range.start&&range.count>0){i+=range.count;continue;}
    box.makeEmpty();
    const end=Math.min(i+384,index.count);
    for(;i<end;i++)box.expandByPoint(v.fromBufferAttribute(positions,index.getX(i)).applyMatrix4(tile.matrixWorld));
    assert.ok(!f.intersectsBox(box.expandByScalar(.70)),stop.name);
   }
   assert.deepEqual(g.drawRange,{start:0,count:Infinity});
  }
  g.dispose();
 }
 material.dispose();sun.dispose();
 assert.deepEqual(scales,new Set([1/256,1/4096]));
 assert.ok(saved>0);
});
