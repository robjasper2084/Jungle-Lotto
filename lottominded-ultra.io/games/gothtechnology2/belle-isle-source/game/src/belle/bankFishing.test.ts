import {test} from 'node:test';
import assert from 'node:assert/strict';
import {bankFishingSpot} from './bankFishing.ts';

type Terrain=Parameters<typeof bankFishingSpot>[0];
const angler={x:24,y:2,z:7,headingY:0};
function bank(overrides:Partial<Terrain>={}):Terrain{
 return {
  land:(_x,z)=>z<9,height:()=>2,obstructed:()=>false,contains:()=>false,
  bridge:()=>({active:false,t:0,side:0}),raycastCamera:()=>null,
  map:{water:[]},...overrides
 };
}

test('the cast follows the player heading and does not move the angler',()=>{
 const spot=bankFishingSpot(bank(),Object.freeze(angler));
 assert.deepEqual(spot,{id:'fish-here',name:'Detroit River',stand:[24,7],cast:[24,22],level:0});
 const east=bankFishingSpot(bank({land:x=>x<26}),{...angler,headingY:Math.PI/2});
 assert.equal(east?.cast[0],39);
 assert(Math.abs(east!.cast[1]-7)<1e-6);
 assert.equal(bankFishingSpot(bank(),{...angler,headingY:Math.PI}),undefined);
});

test('a short cast stops before the opposite bank and uses inland water height',()=>{
 const canal=bank({land:(_x,z)=>z<8||z>=14,map:{water:[{id:'a',name:'Canal',points:[],holes:[]}]},contains:()=>true});
 const spot=bankFishingSpot(canal,angler);
 assert.equal(spot?.level,1.05);
 assert.deepEqual(spot?.cast,[24,13.5]);
 assert.equal(bankFishingSpot(bank({land:(_x,z)=>z<9||z>=13}),angler),undefined);
});

test('no cast from water, midair, too far inland, a bridge, or through obstacles',()=>{
 for(const override of [
  {land:()=>false},{land:()=>true},{height:()=>.5},{obstructed:()=>true},
  {bridge:()=>({active:true,t:0,side:0})},{bridge:(_x,z)=>({active:z>12,t:0,side:0})},
  {raycastCamera:(_origin,direction)=>direction.y===-1?.4:null},
  {raycastCamera:(_origin,direction)=>direction.z>0?3:null},
  {obstructed:(_x,z)=>z>20}
 ] as Partial<Terrain>[])assert.equal(bankFishingSpot(bank(override),angler),undefined);
 assert.equal(bankFishingSpot(bank(),{...angler,headingY:NaN}),undefined);
});

test('a cast cannot cross two water levels, including a hole in a lake polygon',()=>{
 const terrain=bank({map:{water:[{id:'a',name:'Lake',points:[[24,8]],holes:[[[24,16]]]}]},
  contains:(_x,z,ring)=>z>=ring[0][1]});
 assert.equal(bankFishingSpot(terrain,angler),undefined);
});

test('the real Belle Isle shoreline supports inland and river casts without relocation',async()=>{
 const {readFileSync}=await import('node:fs');
 const {ParkTerrain}=await import('./terrain.ts');
 const {fishingSpots}=await import('./fishingPlan.ts');
 const map=JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8'));
 const terrain=new ParkTerrain(map);
 const levels=new Set<number>();
 for(const {stand,cast} of fishingSpots(map)){
  const [x,z]=stand,headingY=Math.atan2(cast[0]-x,cast[1]-z);
  const spot=bankFishingSpot(terrain,{x,y:terrain.height(x,z),z,headingY});
  assert(spot);assert.deepEqual(spot.stand,stand);assert(!terrain.land(...spot.cast));
  levels.add(spot.level);
 }
 assert.deepEqual([...levels].sort(),[0,1.05]);
});
