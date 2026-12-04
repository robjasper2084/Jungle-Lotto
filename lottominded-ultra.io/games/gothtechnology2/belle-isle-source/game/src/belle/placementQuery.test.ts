import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {ParkTerrain,type ParkMap} from './terrain.ts';
import {guidePoints,placementQuery} from './placementQuery.ts';
import {planShoreClutter} from './shore.ts';
const map=JSON.parse(fs.readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8')) as ParkMap;
test('island-wide placement and guide coordinates equal the unfiltered search',()=>{
 const terrain=new ParkTerrain(map,true);
 const native=terrain.obstructed;
 terrain.obstructed=(x,z,m)=>native.call(terrain,x,z,m);
 const start=performance.now();
 const shore=planShoreClutter(map,terrain);
 const points=map.roads.flatMap(r=>r.points.slice(1).flatMap((b,i)=>{
  const a=r.points[i],steps=Math.max(1,Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/8));
  return Array.from({length:steps},(_,j)=>[a[0]+(b[0]-a[0])*j/steps,a[1]+(b[1]-a[1])*j/steps]);
 })).filter(p=>terrain.land(p[0],p[1])&&!terrain.obstructed(p[0],p[1],2));
 const mid=performance.now();
 terrain.obstructed=native;
 const after=planShoreClutter(map,terrain),route=guidePoints(map.roads,terrain);
 console.log('placement ms',mid-start,performance.now()-mid,'boxes',terrain.boxes.length,'stones',shore.stones.length,'guide points',points.length);
 assert.deepEqual(after,shore);
 assert.deepEqual(route,points);
 const query=placementQuery(terrain);
 terrain.boxes.push({minX:20000,maxX:20001,minZ:9000,maxZ:9001,height:2});
 assert.equal(query(20000,9000,.2),true);
});
