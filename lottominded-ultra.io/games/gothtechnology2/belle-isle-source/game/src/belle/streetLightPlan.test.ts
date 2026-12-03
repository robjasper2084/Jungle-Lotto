import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {planStreetLights} from './streetLightPlan.ts';import {ParkTerrain,inside,type ParkMap} from './terrain.ts';import {roadIndex} from './streetPlan.ts';
import {coastGuardLampPlan} from './coastGuardLampPlan.ts';
import layout from './coastGuardLayout.json' with {type:'json'};
import {FlightSolids} from './flightCollision.ts';
import {segment,type Point} from './terrain.ts';
const map=JSON.parse(fs.readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8')) as ParkMap,terrain=new ParkTerrain(map),lamps=planStreetLights(map),occupied=roadIndex(map.roads);
test('street lamps illuminate main routes and visitor paths without entering travel corridors',()=>{
 assert.ok(lamps.length>120&&lamps.length<1200);assert.ok(lamps.some(l=>l.kind==='path'));assert.ok(lamps.some(l=>Math.hypot(l.x,l.z)<100));
 for(const l of lamps){assert.ok(terrain.land(l.x,l.z));assert.ok(!terrain.bridge(l.x,l.z).active);assert.ok(!occupied(l.x,l.z,'',.5));assert.ok(!map.buildings.some(b=>inside(l.x,l.z,b.points)));assert.ok(Number.isFinite(l.y));}
});
test('woodland footpaths do not receive an uninterrupted row of street lamps',()=>{
 for(const l of lamps.filter(l=>l.kind==='path'))assert.ok(map.landmarks.some(p=>Math.hypot(p.x-l.x,p.z-l.z)<100));
 for(let i=0;i<lamps.length;i++)for(let j=i+1;j<lamps.length;j++)assert.ok(Math.hypot(lamps[i].x-lamps[j].x,lamps[i].z-lamps[j].z)>=19.999);
});

test('Coast Guard lamp repair moves only the offshore fixture onto dry support and preserves clearance',()=>{
 const dry=JSON.parse(fs.readFileSync(new URL('../../public/belle/beach-land.json',import.meta.url),'utf8')) as Point[][][];
 const onDry=(x:number,z:number)=>dry.some(p=>inside(x,z,p[0])&&!p.slice(1).some(h=>inside(x,z,h)));
 assert.equal(coastGuardLampPlan.length,4);
 assert.deepEqual(coastGuardLampPlan.slice(0,3).map(l=>l.local),[[-35,-36],[18,-24],[-22,15]]);
 assert.equal(coastGuardLampPlan.filter(l=>l.repaired).length,1);
 const pole=coastGuardLampPlan[3],{x,z,bottom,top,radius}=pole;
 const c=Math.cos(layout.yaw),s=Math.sin(layout.yaw);
 assert(!onDry(layout.center[0]+32*c+14*s,layout.center[1]-32*s+14*c),'old lamp location must reproduce the offshore defect');
 for(const dx of [-.1,0,.1])for(const dz of [-.1,0,.1]){
  assert(onDry(x+dx,z+dz),'entire repaired lamp base must have dry support');
  assert(terrain.land(x+dx,z+dz));
  assert.equal(terrain.height(x+dx,z+dz),bottom);
 }
 assert(inside(x,z,layout.boundary as Point[]));
 assert(Math.min(...map.island.slice(1).map((p,i)=>segment(x,z,map.island[i],p).d))>1.5);
 assert(!occupied(x,z,'',1));
 assert(!terrain.obstructed(x,z,.65));
 assert(!map.buildings.some(b=>inside(x,z,b.points)));
 const solids=new FlightSolids();solids.add(pole);
 const hit=solids.ray({x:x-1,y:3,z},{x:1,y:0,z:0},2,0);
 assert(hit!==null&&Math.abs(hit-(1-radius))<1e-8);
 assert.equal(solids.ray({x:x-1,y:top+.01,z},{x:1,y:0,z:0},2,0),null);
 assert.equal(solids.ray({x:x-1,y:3,z:z+1},{x:1,y:0,z:0},2,.2),null);
});
