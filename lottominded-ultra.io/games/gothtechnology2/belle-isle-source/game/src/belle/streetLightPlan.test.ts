import * as T from 'three';
import {addStreetLighting} from './streetLighting.ts';
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {planStreetLights} from './streetLightPlan.ts';import {ParkTerrain,inside,type ParkMap} from './terrain.ts';import {roadIndex} from './streetPlan.ts';
const map=JSON.parse(fs.readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8')) as ParkMap,terrain=new ParkTerrain(map),lamps=planStreetLights(map),occupied=roadIndex(map.roads);
test('street lamps illuminate main routes and visitor paths without entering travel corridors',()=>{
 assert.ok(lamps.length>120&&lamps.length<1200);assert.ok(lamps.some(l=>l.kind==='path'));assert.ok(lamps.some(l=>Math.hypot(l.x,l.z)<100));
 for(const l of lamps){assert.ok(terrain.land(l.x,l.z));assert.ok(!terrain.bridge(l.x,l.z).active);assert.ok(!occupied(l.x,l.z,'',.5));assert.ok(!map.buildings.some(b=>inside(l.x,l.z,b.points)));assert.ok(Number.isFinite(l.y));}
});
test('woodland footpaths do not receive an uninterrupted row of street lamps',()=>{
 for(const l of lamps.filter(l=>l.kind==='path'))assert.ok(map.landmarks.some(p=>Math.hypot(p.x-l.x,p.z-l.z)<100));
 for(let i=0;i<lamps.length;i++)for(let j=i+1;j<lamps.length;j++)assert.ok(Math.hypot(lamps[i].x-lamps[j].x,lamps[i].z-lamps[j].z)>=19.999);
});

test('streetlight posts and feet share cap centers and preserve each triangle corner',()=>{
 const scene=new T.Scene(),built=addStreetLighting(scene,map);
 assert.deepEqual(built.plan,lamps);
 const cells=new Map<string,typeof lamps>();
 for(const lamp of lamps){
  const key=Math.floor(lamp.x/2048)+','+Math.floor(lamp.z/2048);
  if(!cells.has(key))cells.set(key,[]);
  cells.get(key)!.push(lamp);
 }
 for(const [key,cell] of cells){
  const fixture=scene.getObjectByName('Streetlight fixtures '+key);
  assert(fixture instanceof T.Mesh);
  const g=fixture.geometry as T.BufferGeometry;
  assert.equal(g.index!.count,cell.length*72*3);
  assert.equal(g.getAttribute('position').count,cell.length*108);
  const lamp=cell[0],spin=new T.Quaternion().setFromAxisAngle(new T.Vector3(0,1,0),Math.atan2(lamp.dx,lamp.dz));
  let offset=0;
  for(const [top,bottom,height,rise] of [[.075,.13,1,lamp.height],[.22,.26,.22,1]]){
   const transform=new T.Matrix4().compose(new T.Vector3(lamp.x,lamp.y+height*rise/2,lamp.z),spin,new T.Vector3(1,rise,1));
   // Instance matrices pass through float32 storage before the static merge.
   transform.fromArray(new Float32Array(transform.elements));
   const expected=new T.CylinderGeometry(top,bottom,height,6).applyMatrix4(transform).toNonIndexed();
   for(const [name,source] of Object.entries(expected.attributes)){
    const actual=g.getAttribute(name);
    for(let i=0;i<source.count;i++)for(let n=0;n<source.itemSize;n++){
     assert.equal(actual.array[g.index!.getX(offset+i)*actual.itemSize+n],source.array[i*source.itemSize+n]);
    }
   }
   offset+=cell.length*expected.getAttribute('position').count;
  }
 }
});
