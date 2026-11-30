import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {southDeck,southPier,pierEdge,joinedPierVertex,onSouthPier} from './southPier.ts';
import {ParkTerrain,inside,segment,type ParkMap,type Point} from './terrain.ts';
import {kidsRowSolids} from './kidsRowPlan.ts';
import {playgrounds} from './playgrounds.ts';
import * as T from 'three';
import {livingstone,livingstoneWidthAt} from './livingstoneDimensions.ts';

const map:ParkMap=JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8'));
test('South Pier render edges and rail joins meet at the elbow and the landward path',()=>{
  const t=new ParkTerrain(map);
  for(const sign of [-1,1]){
    const offset=sign*southPier.width/2,expected=pierEdge(southDeck,2,offset);
    for(const i of [1,2]){
      const a=southDeck[i],b=southDeck[i+1],dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz);
      const p=joinedPierVertex(i,southDeck[2][0]+offset*dz/len,southDeck[2][1]-offset*dx/len);
      assert(Math.hypot(p[0]-expected[0],p[1]-expected[1])<.00001);
    }
    assert(onSouthPier(...expected,0));
  }
  for(let i=0;i<southDeck.length-1;i++){
    const a=southDeck[i],b=southDeck[i+1];
    for(let k=0;k<50;k++){
      const f=k/50,x=a[0]+(b[0]-a[0])*f,z=a[1]+(b[1]-a[1])*f;
      assert(t.land(x,z)&&!t.obstructed(x,z,.35));assert.equal(t.height(x,z),2.04);
    }
  }
  const path=map.roads.find(r=>r.id==='507290017')!;
  assert(southDeck[0].every((c,i)=>Math.abs(c-path.points.at(-2)![i])<.01));
});
test('the widened fluted lighthouse matches Michigan DNR shaft diameters',()=>{
  const bytes=readFileSync(new URL('../../public/belle/landmarks.glb',import.meta.url)),size=bytes.readUInt32LE(12);
  const gltf=JSON.parse(bytes.toString('utf8',20,20+size));
  const shaft=gltf.nodes.find((n:{name:string})=>n.name.includes('107208288_Livingstone pale'));
  const pos=gltf.accessors[gltf.meshes[shaft.mesh].primitives[0].attributes.POSITION];
  const view=gltf.bufferViews[pos.bufferView],binaryStart=28+size+(view.byteOffset??0)+(pos.byteOffset??0);
  const matrix=new T.Matrix4().compose(new T.Vector3().fromArray(shaft.translation),new T.Quaternion().fromArray(shaft.rotation),new T.Vector3().fromArray(shaft.scale));
  const radius=[0,0];
  for(let i=0;i<pos.count;i++){
    const off=binaryStart+i*(view.byteStride??12);
    const p=new T.Vector3(bytes.readFloatLE(off),bytes.readFloatLE(off+4),bytes.readFloatLE(off+8)).applyMatrix4(matrix);
    // Sample the flutes at the bottom and at their upper termination, excluding the cap molding.
    for(const [band,y] of [livingstone.baseY,livingstone.capitalY].entries()){
      if(Math.abs(p.y-y)<.005)radius[band]=Math.max(radius[band],Math.hypot(p.x-livingstone.x,p.z-livingstone.z)*livingstoneWidthAt(p.y));
    }
  }
  assert(Math.abs(2*radius[0]-11*.3048)<.035);assert(Math.abs(2*radius[1]-8*.3048)<.035);
  const t=new ParkTerrain(map);
  assert(t.obstructed(livingstone.x+3.15,livingstone.z,.1));
  assert.equal(t.raycastFlight({x:livingstone.x-6,y:21,z:livingstone.z},{x:1,y:0,z:0},12,.1),null);
});
test('the new Kids Row equipment stays on its mapped play surface with the main path open',()=>{
  const site=playgrounds.find(p=>p.key==='kids-row')!;
  const path=map.roads.find(r=>r.id==='107202911')!;
  for(const box of kidsRowSolids()){
    for(const x of [box.min[0],box.max[0]])for(const z of [box.min[2],box.max[2]]){
      assert(inside(x,z,site.polygon as Point[]));
      assert(path.points.slice(1).every((p,i)=>segment(x,z,path.points[i],p).d>path.width/2+.4));
    }
  }
});
