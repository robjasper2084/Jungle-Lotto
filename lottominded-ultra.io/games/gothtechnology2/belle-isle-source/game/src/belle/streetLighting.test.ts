import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {ParkTerrain,inside,type ParkMap} from './terrain.ts';
import {roadIndex,pathSamples} from './streetPlan.ts';
import {planStreetLights,type StreetLamp} from './streetLightPlan.ts';
import {streetFixtureGeometry} from './streetLighting.ts';

test('cell search reproduces the complete unindexed lamp plan, including priority and height',()=>{
 const map:ParkMap=JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8'));
 const terrain=new ParkTerrain(map),occupied=roadIndex(map.roads),expected:StreetLamp[]=[];
 const roads=map.roads.filter(r=>!r.bridge&&r.highway!=='corridor'&&r.highway!=='steps'&&
  (r.foot?r.surface==='concrete'||r.surface==='asphalt':r.width>=6));
 roads.sort((a,b)=>Number(a.foot)-Number(b.foot)||b.width-a.width||a.id.localeCompare(b.id));
 for(const r of roads)for(const [i,p] of pathSamples(r.points,r.foot?28:42).entries()){
  if(r.foot&&!map.landmarks.some(l=>Math.hypot(l.x-p.x,l.z-p.z)<85))continue;
  for(const side of r.width>=12?[-1,1]:[i%2?1:-1]){
   const offset=r.width/2+(r.foot?.85:1.35),x=p.x+p.dz*offset*side,z=p.z-p.dx*offset*side;
   if(!terrain.land(x,z)||terrain.bridge(x,z).active||occupied(x,z,'',.55)||terrain.obstructed(x,z,.65)||
     map.buildings.some(b=>inside(x,z,b.points))||expected.some(l=>Math.hypot(l.x-x,l.z-z)<(r.foot?20:26)))continue;
   expected.push({x,y:terrain.height(x,z),z,dx:-p.dz*side,dz:p.dx*side,height:r.foot?3.8:7.8,kind:r.foot?'path':'road',road:r.id});
  }
 }
 assert.deepEqual(planStreetLights(map,terrain),expected);
});

for(const count of [3,600])test('direct street buffers match merged fixtures at '+count+' lamps',()=>{
 const shapes=[new T.CylinderGeometry(.075,.13,1,6),new T.CylinderGeometry(.22,.26,.22,6),new T.BoxGeometry(),new T.BoxGeometry(.58,.18,.95)];
 const parts=shapes.map(shape=>new T.InstancedMesh(shape,new T.MeshBasicMaterial(),count));
 const pieces:T.BufferGeometry[]=[],m=new T.Matrix4(),dummy=new T.Object3D();
 for(const part of parts)for(let i=0;i<count;i++){
  dummy.rotation.set(.01*i,.011*i,.013*i);dummy.position.set(i*7.2,1.735-i*.4,304.7-i);
  dummy.scale.set(.93,7.8,.09);dummy.updateMatrix();part.setMatrixAt(i,dummy.matrix);
  part.getMatrixAt(i,m);pieces.push(new T.BufferGeometry().copy(part.geometry).applyMatrix4(m));
 }
 const reference=mergeGeometries(pieces,false)!,actual=streetFixtureGeometry(parts);
 assert.deepEqual(actual.index!.array,reference.index!.array);
 for(const channel of ['position','normal','uv'])assert.deepEqual(actual.attributes[channel].array,reference.attributes[channel].array);
 reference.computeBoundingSphere();actual.computeBoundingSphere();
 assert.deepEqual(actual.boundingSphere,reference.boundingSphere);
});
