import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import type {NaturePlan} from './naturePlan.ts';
import type {MeadowPlan} from './meadowPlan.ts';
import type {JeffersonEcologyPlan} from './jeffersonEcologyPlan.ts';
import {ParkTerrain,type ParkMap} from './terrain.ts';
import {districts} from './detroitGround.ts';
import {roadIndex} from './streetPlan.ts';
import {moveTunnelPlant,moveTunnelMeadow} from './tunnelPlanting.ts';
import {tunnelLocal,TUNNEL_END,TUNNEL_PORTAL} from './jeffersonTunnel.ts';
import {TUNNEL_CUT_HALF} from './tunnelCut.ts';

function read<T>(path:string):T{return JSON.parse(readFileSync(new URL(path,import.meta.url),'utf8'));}
const map=read<ParkMap>('../../public/belle/map.json'),terrain=new ParkTerrain(map,true);
const paved=roadIndex([...map.roads,...districts.roads].map(r=>({foot:false,bridge:false,surface:'asphalt',...r})),true);
function inOpening(x:number,z:number,radius:number){
 const q=tunnelLocal(x,z);
 return !!q&&Math.abs(q.s)>TUNNEL_PORTAL-radius&&Math.abs(q.s)<TUNNEL_END+radius&&Math.abs(q.x)<TUNNEL_CUT_HALF+radius;
}

test('the approach birch and its native replacement share the same clear root site, with all plants retained',()=>{
 const {trees,ground}=read<NaturePlan>('../../public/belle/nature/placements.json');
 const {plants}=read<JeffersonEcologyPlan>('./jeffersonEcologyPlacements.json');
 const moved=[...trees,...ground,...plants].map(p=>[p,moveTunnelPlant(p,terrain)] as const).filter(([a,b])=>a!==b);
 assert.equal(moved.length,9);
 const [tree]=moved.filter(([p])=>'id' in p&&p.id==='birch');
 const [native]=moved.filter(([p])=>'replacement' in p&&p.replacement);
 assert.equal(tree[1].x,native[1].x);assert.equal(tree[1].z,native[1].z);
 for(const [source,p] of moved){
  assert.ok(inOpening(source.x,source.z,1.5));
  assert.equal(inOpening(p.x,p.z,5),false);
  assert.ok(terrain.land(p.x,p.z));assert.equal(p.y,terrain.height(p.x,p.z));
  assert.equal(terrain.obstructed(p.x,p.z,1.8),false);assert.equal(paved(p.x,p.z,'',1.8),false);
  assert.equal(p.scale,source.scale);assert.equal(p.yaw,source.yaw);
  assert.equal(moveTunnelPlant(p,terrain),p);
 }
});

test('all turf cells survive with clear verges, unchanged zones and no grass over the ramps',()=>{
 const {cellSize,cells}=read<MeadowPlan>('../../public/belle/nature/meadow.json');
 const index=new Map(cells.map(p=>[p[0]*65536+p[1],p]));
 const count=index.size,margin=Math.SQRT2*cellSize/2+1;
 const zones=(cells:typeof index)=>[...cells.values()].reduce((r,c)=>{r[c[3]]++;return r;},[0,0,0]);
 const before=zones(index);moveTunnelMeadow(index,cellSize);
 assert.equal(index.size,count);assert.deepEqual(zones(index),before);
 const originals=new Set(cells);
 let moved=0;
 for(const p of index.values()){
  const x=p[0]*cellSize,z=p[1]*cellSize;
  assert.equal(inOpening(x,z,margin),false);
  if(originals.has(p))continue;
  moved++;
  assert.equal(terrain.obstructed(x,z,margin),false);assert.equal(paved(x,z,'',margin),false);
  for(const dx of [-3,3])for(const dz of [-3,3]){
   assert.ok(terrain.land(x+dx,z+dz));
   assert.ok(Math.abs(p[2]-terrain.height(x+dx,z+dz))<.005);
  }
 }
 assert.equal(moved,5);
});
