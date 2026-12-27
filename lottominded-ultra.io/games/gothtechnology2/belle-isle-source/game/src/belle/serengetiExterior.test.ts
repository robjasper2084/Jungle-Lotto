import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {districts,districtCollisionBuildings} from './detroitGround.ts';
import {createMeldrumShops,MELDRUM_SHOP_IDS} from './meldrumShops.ts';
import {segment,inside} from './terrain.ts';
import {SERENGETI_ID,SERENGETI_ARRIVAL as arrival,SERENGETI_DOOR as door,nearSerengeti,createSerengetiExterior} from './serengetiExterior.ts';

const mapped=districts.buildings.find(b=>b.id===SERENGETI_ID)!;
test('6470 E Jefferson arrival is on the street sidewalk, facing the entrance',()=>{
 assert.equal(SERENGETI_ID,'detroit-38145');
 assert.ok(districtCollisionBuildings.includes(mapped));
 assert.ok(Math.abs(door.x+503.52)<.001&&Math.abs(door.z-266.055)<.001);
 const street=districts.roads.find(r=>r.id==='city-35655')!;
 assert.equal(street.name,'Jefferson');
 const distance=segment(arrival.x,arrival.z,street.points[0],street.points[1]).d;
 assert.ok(distance>street.width/2&&distance<street.width/2+1.8);
 const dx=Math.sin(arrival.yaw),dz=Math.cos(arrival.yaw);
 assert.ok(Math.hypot(arrival.x+10*dx-door.x,arrival.z+10*dz-door.z)<1e-5);
 for(let d=1.5;d<=10;d+=.5){
  const x=door.x-d*dx,z=door.z-d*dz;
  assert.equal(nearSerengeti(x,z),d<=4.2);
  for(const b of districtCollisionBuildings){
   assert.ok(!inside(x,z,b.points));
   for(let j=1;j<b.points.length;j++)assert.ok(segment(x,z,b.points[j-1],b.points[j]).d>1.25);
  }
 }
 assert.equal(nearSerengeti(door.x+dx,door.z+dz),false);
 assert.equal(nearSerengeti(NaN,door.z),false);
});

test('Serengeti roof vertices agree with the mapped footprint at any terrain height',()=>{
 const group=createSerengetiExterior(3.75);
 group.updateMatrixWorld(true);
 const mesh=group.children[0] as T.Mesh;
 const pos=mesh.geometry.attributes.position;
 const roof=[];
 for(let i=0;i<pos.count;i++){
  const point=new T.Vector3().fromBufferAttribute(pos,i).applyMatrix4(mesh.matrixWorld);
  if(Math.abs(point.y-(3.75+mapped.height))<1e-5)roof.push(point);
 }
 for(const [x,z] of mapped.points)assert.ok(roof.some(p=>Math.hypot(x-p.x,z-p.z)<1e-4));
});

test('exterior batches remain finite, opaque, nondegenerate and under the draw budget',()=>{
 const group=createSerengetiExterior(2);
 let draws=0,triangles=0,lit=false;
 group.traverse(object=>{
  assert.ok(!(object instanceof T.Light));
  if(!(object instanceof T.Mesh))return;
  assert.ok(object.material instanceof T.MeshStandardMaterial);
  assert.ok(!object.material.transparent);
  if(object.material.emissive.getHex()!==0&&object.material.emissiveIntensity>0)lit=true;
  const g=object.geometry as T.BufferGeometry;
  draws++;
  for(const attr of Object.values(g.attributes))assert.ok(attr.array.every(Number.isFinite));
  const pos=g.attributes.position,normal=g.attributes.normal;
  triangles+=pos.count/3;
  for(let i=0;i<normal.count;i++)assert.ok(new T.Vector3().fromBufferAttribute(normal,i).lengthSq()>.99);
  g.computeBoundingSphere();
  assert.ok(g.boundingSphere!.radius>0&&g.boundingSphere!.radius<25);
 });
 assert.ok(lit&&draws===3&&triangles<4000);
});

test('ventilation units remain on the correct roofs and murals avoid the light strings',()=>{
 const gallery=createSerengetiExterior(0),shops=createMeldrumShops(0);
 for(const group of [gallery,shops]){
  const ids=group===gallery?[SERENGETI_ID]:MELDRUM_SHOP_IDS;
  group.updateMatrixWorld(true);
  const sites=ids.map(id=>districts.buildings.find(b=>b.id===id)!);
  const touched=new Set<string>();
  const trim=(group.children[1] as T.Mesh).geometry.attributes.position;
  for(let i=0;i<trim.count;i++){
   const point=new T.Vector3().fromBufferAttribute(trim,i).applyMatrix4(group.matrixWorld);
   if(point.y<7.05)continue;
   const roof=sites.find(b=>inside(point.x,point.z,b.points));
   assert.ok(roof);touched.add(roof.id);
  }
  assert.equal(touched.size,ids.length);
 }
 const glass=(gallery.children[2] as T.Mesh).geometry.attributes.position;
 const ranges:number[][]=[];
 for(let i=0;i<glass.count;i+=6){
  if(glass.getZ(i)>0)continue;
  const depths=Array.from({length:6},(_,j)=>-glass.getZ(i+j));
  ranges.push([Math.min(...depths),Math.max(...depths)]);
 }
 assert.equal(ranges.length,2);
 for(const [lo,hi] of ranges)for(const anchor of [7,24,36])assert.ok(anchor<lo-1||anchor>hi+1);
});
