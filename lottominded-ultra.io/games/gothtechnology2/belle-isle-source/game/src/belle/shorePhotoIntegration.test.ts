import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {inside,segment,ParkTerrain,type ParkMap} from './terrain.ts';
import {clubPierDeck,clubQuay} from './boatClubPlan.ts';
import {pierDeck} from './waterfrontPlan.ts';
import {yachtDeck} from './yachtClub.ts';
import habitat from './interiorHabitat.json' with {type:'json'};
import {roadIndex} from './streetPlan.ts';
import {planShoreClutter} from './shore.ts';
const map:ParkMap=JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8'));
const beaches=map.areas.filter(a=>a.kind==='beach');
const protectedBeach=(x:number,z:number)=>beaches.some(a=>inside(x,z,a.points)||a.points.slice(1).some((b,i)=>segment(x,z,a.points[i],b).d<9));
test('inland habitat covers the length of the island and respects mapped uses',()=>{
 const terrain=new ParkTerrain(map),road=roadIndex(map.roads);
 const protectedLand=map.areas.filter(a=>['beach','pitch','track','playground','pedestrian','garden','golf_course','marina'].includes(a.kind));
 for(const sites of [habitat.birds,habitat.stones]){
  for(let x=-300;x<4000;x+=550)assert(sites.filter(p=>p[0]>=x&&p[0]<x+550).length>=10,'missing mapped habitat in east-west band '+x);
  for(const [x,z] of sites){
   assert(inside(x,z,map.island)&&terrain.land(x,z)&&!road(x,z,'',2));
   assert(!protectedLand.some(a=>inside(x,z,a.points)&&!a.holes?.some(h=>inside(x,z,h))));
  }
  for(const name of ['Sunset Point','Belle Isle Casino','Anna Scripps Whitcomb Conservatory','Nancy Brown Peace Carillon','Belle Isle Nature Center','William Livingstone Memorial Lighthouse']){
   const l=map.landmarks.find(p=>p.name===name)!;
   assert(sites.some(([x,z])=>Math.hypot(x-l.x,z-l.z)<150),name+' has nearby habitat');
  }
 }
});
test('photo-guided riprap retains real beach access and bridge envelopes',()=>{
 const terrain=new ParkTerrain(map),before=JSON.stringify(map);
 const plan=planShoreClutter(map,terrain);
 assert.equal(JSON.stringify(map),before,'shore dressing cannot mutate map geometry');
 const approach=plan.stones.filter(s=>Math.hypot(s.x-444,s.z-742)<20);
 assert(approach.length>=160,'the exposed bridge overlook needs a packed stone bank');
 for(const [low,high] of [[0,.62],[.62,1.12],[1.12,Infinity]])assert(approach.filter(s=>s.sx>=low&&s.sx<high).length>=15,'mixed stone sizes should fill exposed bank gaps');
 assert(approach.filter(s=>s.y<.65).length>=15,'partly submerged stones should break up the waterline');
 assert(approach.filter(s=>s.y>1.65).length>=15,'smaller dry stones should reach the turf');
 assert(plan.walls.length>0,'Detroit seawalls must remain');
 // Probe the full bank below the arch along the surveyed shoreline.
 // The panels close the edge of the flat lawn, never the open channel.
 const panels=plan.walls.filter(p=>Math.hypot(p.x-110,p.z-196)<42);
 let probes=0;
 for(let i=1;i<map.shoreline.length;i++){
  const [x,z]=map.shoreline[i-1],[u,v]=map.shoreline[i];
  const steps=Math.ceil(Math.hypot(x-u,z-v)*5);
  for(let j=0;j<=steps;j++){
   const a=x+(u-x)*j/steps,b=z+(v-z)*j/steps;
   if(!terrain.bridge(a,b).active)continue;
   probes++;
   assert(panels.some(p=>{
    const dx=a-p.x,dz=b-p.z,c=Math.cos(p.heading),s=Math.sin(p.heading);
    return Math.abs(dx*c-dz*s)<.01&&Math.abs(dx*s+dz*c)<=p.length/2;
   }),'no missing seawall behind the Jefferson pier');
  }
 }
 assert(probes>=130);
 const swatches=new Set(plan.stones.map(s=>s.color));
 assert(swatches.size>10,'avoid one uniform limestone gray');
 for(const stone of plan.stones){
  assert(![clubQuay,clubPierDeck,pierDeck,yachtDeck].some(deck=>deck(stone.x,stone.z,stone.sx)),'working docks and quay access should be clear');
  assert(!protectedBeach(stone.x,stone.z),'rock should never appear across the swim-beach sand');
  assert(!terrain.bridge(stone.x,stone.z).active,'riprap must leave MacArthur roadway/arch envelope open');
  assert([stone.x,stone.y,stone.z,stone.sx,stone.sy,stone.sz,stone.color].every(Number.isFinite));
 }
 for(const log of plan.driftwood){
  assert(terrain.land(log.x,log.z),'driftwood must be dry and reachable');
  assert(!protectedBeach(log.x,log.z),'natural driftwood must not obstruct sandy beaches');
  assert(!terrain.bridge(log.x,log.z).active,'driftwood must leave bridge approaches open');
 }
});
