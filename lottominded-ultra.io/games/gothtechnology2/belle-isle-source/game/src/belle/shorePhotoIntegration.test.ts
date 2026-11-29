import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {inside,segment,ParkTerrain,type ParkMap} from './terrain.ts';
import {clubPierDeck,clubQuay} from './boatClubPlan.ts';
import {pierDeck} from './waterfrontPlan.ts';
import {yachtDeck} from './yachtClub.ts';
import {planShoreClutter} from './shore.ts';
const map:ParkMap=JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8'));
const beaches=map.areas.filter(a=>a.kind==='beach');
const protectedBeach=(x:number,z:number)=>beaches.some(a=>inside(x,z,a.points)||a.points.slice(1).some((b,i)=>segment(x,z,a.points[i],b).d<9));
test('photo-guided riprap retains real beach access and bridge envelopes',()=>{
 const terrain=new ParkTerrain(map),before=JSON.stringify(map);
 const plan=planShoreClutter(map,terrain);
 assert.equal(JSON.stringify(map),before,'shore dressing cannot mutate map geometry');
 const approach=plan.stones.filter(s=>Math.hypot(s.x-444,s.z-742)<20);
 assert(approach.length>=75,'the exposed bridge overlook needs a packed stone bank');
 assert(approach.filter(s=>s.y<.65).length>=15,'partly submerged stones should break up the waterline');
 assert(approach.filter(s=>s.y>1.65).length>=15,'smaller dry stones should reach the turf');
 assert(plan.walls.length>0,'Detroit seawalls must remain');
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
