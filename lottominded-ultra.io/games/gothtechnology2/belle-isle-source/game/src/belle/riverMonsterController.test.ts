import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {RiverMonsterController,riverMonsterPath,RIVER_MONSTER_POLICY,type RiverMonsterEnvironment,type RiverMonsterNode,type RiverMonsterObserver} from './riverMonsterController.ts';
import {ParkTerrain,inside} from './terrain.ts';
import {buildRiverGraph,riverSafety,type RiverGraph} from './riverGraph.ts';
import {primeRiverGraph,takeRiverGraph} from './riverGraphPreload.ts';
import {validateRiverBedField,conservativeRiverBedDepth,type RiverBedField} from './riverExplorationPlan.ts';

function environment():RiverMonsterEnvironment{
 const nodes:RiverMonsterNode[]=[];
 for(let j=0;j<7;j++)for(let i=0;i<7;i++){
  const k=j*7+i;
  nodes.push({x:i*20-60,y:-8,z:j*20-60,neighbors:[i>0?k-1:-1,i<6?k+1:-1,j>0?k-7:-1,j<6?k+7:-1].filter(n=>n>=0)});
 }
 return {nodes,safePoint:p=>p.y>=-11&&p.y<1,clearSegment:()=>true,surfaceHeight:()=>0};
}
const observer=():RiverMonsterObserver=>({position:{x:0,y:-2,z:0},forward:{x:0,y:0,z:1},underwater:true,onWater:true,running:true,reducedMotion:false});
function run(c:RiverMonsterController,o:RiverMonsterObserver,start:number,end:number,hz=20,duplicate=false){
 for(let i=Math.round(start*hz);i<=Math.round(end*hz);i++){
  c.update(i/hz,o);if(duplicate)c.update(i/hz,o);
 }
 return c.snapshot();
}

test('rarity depends on simulation seconds and includes a real hidden lurking interval',()=>{
 const c=new RiverMonsterController(environment(),{random:()=>.999}),o=observer();
 run(c,o,0,89.95);assert.equal(c.pose.state,'dormant');assert.equal(c.snapshot().rolls,0);
 c.update(90,o);assert.equal(c.pose.state,'lurking');assert(c.snapshot().idleMoving);assert.equal(c.pose.visible,false);
 const initial={...c.pose.position};run(c,o,90.05,119.95);
 assert.notDeepEqual(c.pose.position,initial);assert.equal(c.snapshot().rolls,0);
 c.update(120,o);assert.equal(c.snapshot().rolls,1);assert.equal(c.snapshot().sightings,0);
 assert.equal(RIVER_MONSTER_POLICY.probability,.025);
});

test('30/120 Hz and repeated reflection views produce the same rare-event opportunities',()=>{
 const slow=new RiverMonsterController(environment(),{random:()=>.999}),fast=new RiverMonsterController(environment(),{random:()=>.999});
 const a=run(slow,observer(),0,600,30),b=run(fast,observer(),0,600,120,true);
 assert.equal(a.rolls,17);assert.equal(b.rolls,a.rolls);assert.equal(a.sightings,0);assert.equal(b.sightings,0);
 assert(Math.abs(a.elapsed-b.elapsed)<1e-7);
});

test('pause, hidden page, reduced motion, duplicate time and long gaps never advance or replay rolls',()=>{
 const c=new RiverMonsterController(environment(),{random:()=>.999}),o=observer();run(c,o,0,125);
 const before=c.snapshot();run(c,{...o,running:false},125.05,150);
 run(c,{...o,hidden:true},150.05,175);run(c,{...o,reducedMotion:true},175.05,200);
 assert.equal(c.snapshot().elapsed,before.elapsed);assert.equal(c.snapshot().rolls,before.rolls);
 c.update(10000,o);assert.equal(c.snapshot().elapsed,before.elapsed);
 c.update(10000,o);c.update(9999,o);c.update(10000,o);assert.equal(c.snapshot().elapsed,before.elapsed);
 c.update(10000.05,o);assert(Math.abs(c.snapshot().elapsed-(before.elapsed+.05))<1e-8);
});

test('land observers receive no rolls and entering water does not replay missed opportunities',()=>{
 const c=new RiverMonsterController(environment(),{random:()=>0}),o={...observer(),underwater:false,onWater:false};
 run(c,o,0,600);assert.equal(c.snapshot().rolls,0);assert.equal(c.pose.visible,false);
 run(c,observer(),600.05,629.95);assert.equal(c.snapshot().rolls,0);
 c.update(630,observer());assert.equal(c.snapshot().rolls,1);
});

test('a rare safe encounter surfaces briefly, retreats, then enforces five-minute cooldown',()=>{
 const c=new RiverMonsterController(environment(),{random:()=>0}),o=observer();
 let entered=0,left=0,maxY=-100,minDistance=Infinity,lastState='dormant',firstCooldown=0;
 for(let i=0;i<=6500;i++){
  const t=i/20,p=c.update(t,o);
  if(p.visible){maxY=Math.max(maxY,p.position.y);minDistance=Math.min(minDistance,Math.hypot(p.position.x-o.position.x,p.position.y-o.position.y,p.position.z-o.position.z));}
  if(p.state==='sighting'&&lastState!=='sighting')entered=t;
  if(p.state!=='sighting'&&lastState==='sighting')left=t;
  if(p.state==='cooldown'&&!firstCooldown){firstCooldown=t;assert(Math.abs(c.snapshot().cooldownRemaining-300)<1e-6);}
  lastState=p.state;
 }
 assert.equal(c.snapshot().sightings,1);assert(entered>=120);assert(left-entered>=5.9&&left-entered<=9.1);
 assert(maxY>-.8&&maxY<=-.44);assert(minDistance>=10);assert(firstCooldown>left);assert.equal(c.pose.visible,false);
 const at=6500/20;run(c,o,at+.05,firstCooldown+299.95);
 assert.equal(c.snapshot().sightings,1);assert.equal(c.pose.state,'cooldown');
});

test('unsafe surface clearance falls back to a certified underwater pass',()=>{
 const env=environment();env.safePoint=p=>p.y<=-3&&p.y>=-11;
 const c=new RiverMonsterController(env,{random:()=>0}),o=observer();run(c,o,0,200);
 assert.equal(c.snapshot().sightings,1);assert(c.pose.position.y<=-3);assert.equal(c.pose.surface,false);
});

test('blocked graph, shallow nodes and unsafe edges never become straight-line sightings',()=>{
 const env=environment();env.clearSegment=()=>false;
 assert.equal(riverMonsterPath(env,0,48),null);
 const c=new RiverMonsterController(env,{random:()=>0});run(c,observer(),0,300);
 assert.equal(c.snapshot().sightings,0);assert.equal(c.pose.visible,false);assert(c.snapshot().pathFailures>0);
 const shallow=environment();shallow.safePoint=p=>p.y<-10;
 assert.equal(riverMonsterPath(shallow,0,48),null);
});

test('a dynamic obstruction freezes movement and only permits disappearance under cover',()=>{
 const env=environment(),c=new RiverMonsterController(env,{random:()=>0}),o=observer();
 run(c,o,0,165);assert(c.pose.visible);
 // Put the observer close and looking directly at the creature to deny concealment.
 const at={...c.pose.position},close={...o,position:{x:at.x,y:at.y,z:at.z-12},forward:{x:0,y:0,z:1}};
 env.clearSegment=()=>false;run(c,close,165.05,170);
 assert.deepEqual(c.pose.position,at);assert(c.pose.visible);assert.equal(c.pose.opacity,1);
 const away={...o,position:{x:at.x+100,y:at.y,z:at.z}};run(c,away,170.05,172);
 assert.equal(c.pose.visible,false);assert.equal(c.pose.state,'cooldown');
});

test('graph search is bounded and does not cross an excluded approach path',()=>{
 const env=environment();const route=riverMonsterPath(env,0,48);assert(route);assert(route.length>2);
 const excluded=new Set([1,7]);assert.equal(riverMonsterPath(env,0,48,excluded),null);
 let checks=0;const nodes:RiverMonsterNode[]=Array.from({length:300},(_,i)=>({x:i*15,y:-8,z:0,neighbors:i<299?[i+1]:[]}));
 assert.equal(riverMonsterPath({nodes,safePoint:()=>{checks++;return true;},clearSegment:()=>true},0,299),null);
 assert(checks<=RIVER_MONSTER_POLICY.maxGraphVisits+3);
});

test('all three actual Blender canyons support a safe scripted encounter through the current game map',async t=>{
 const field=validateRiverBedField(JSON.parse(readFileSync(new URL('./riverExploration/detroit-river-canyons.json',import.meta.url),'utf8')) as RiverBedField);
 const map=JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8')),terrain=new ParkTerrain(map,true);
 const wet=(x:number,z:number)=>!terrain.land(x,z,0)&&!terrain.map.water.some(w=>inside(x,z,w.points)&&!w.holes.some(h=>inside(x,z,h)));
 const bottom=(x:number,z:number,r:number)=>conservativeRiverBedDepth(field,{minX:x-r,maxX:x+r,minZ:z-r,maxZ:z+r})??0;
 const safePoint:RiverMonsterEnvironment['safePoint']=(p,r)=>{
  if(p.y>.2||-p.y+1.45>bottom(p.x,p.z,r))return false;
  for(let i=0;i<8;i++){const angle=i*Math.PI/4;if(!wet(p.x+r*Math.sin(angle),p.z+r*Math.cos(angle)))return false;}
  return terrain.raycastFlight({x:p.x,y:p.y-1.4,z:p.z},{x:0,y:1,z:0},2.8,r)===null;
 };
 const clearSegment:RiverMonsterEnvironment['clearSegment']=(a,b,r)=>{
  const n=Math.max(1,Math.ceil(Math.hypot(b.x-a.x,b.y-a.y,b.z-a.z)/3));
  for(let i=0;i<=n;i++){const f=i/n;if(!safePoint({x:a.x+(b.x-a.x)*f,y:a.y+(b.y-a.y)*f,z:a.z+(b.z-a.z)*f},r))return false;}
  return true;
 };
 const nodes:RiverMonsterNode[]=[],counts:number[]=[];
 for(const tile of field.tiles){
  const grid=new Map<string,number>(),begin=nodes.length;
  for(let row=5;row<tile.rows-5;row+=6)for(let col=5;col<tile.cols-5;col+=6){
   const x=tile.originX+col*field.step,z=tile.originZ+row*field.step,d=bottom(x,z,5);
   if(d<8.2)continue;const p:RiverMonsterNode={x,y:Math.max(-10.3,-d+2),z,neighbors:[]};
   if(safePoint(p,5)){grid.set(col+','+row,nodes.length);nodes.push(p);}
  }
  for(const [key,index] of grid){
   const [col,row]=key.split(',').map(Number),neighbors:number[]=[];
   for(const [dx,dz] of [[6,0],[0,6],[-6,0],[0,-6],[6,6],[-6,6],[6,-6],[-6,-6]]){
    const neighbor=grid.get((col+dx)+','+(row+dz));
    if(neighbor!==undefined&&clearSegment(nodes[index],nodes[neighbor],5))neighbors.push(neighbor);
   }
   nodes[index].neighbors=neighbors;
  }
  counts.push(nodes.length-begin);
 }
 assert.equal(counts.length,3);assert(counts.every(n=>n>20));
 const local=await buildRiverGraph(field,riverSafety(terrain,field),async()=>{});
 assert.deepEqual(local.nodes,nodes);
 assert.deepEqual(local.tileNodes.map(ids=>ids.length),counts);
 let received:RiverGraph|undefined;
 const scope={onmessage:undefined as unknown as (event:{data:typeof map})=>Promise<void>,
  postMessage(value:RiverGraph){received=structuredClone(value);}};
 Object.assign(globalThis,{self:scope});t.after(()=>{Reflect.deleteProperty(globalThis,'self');});
 await import('./riverGraph.worker.ts');
 await scope.onmessage({data:structuredClone(map)});
 assert.deepEqual(received,local);
 const env:RiverMonsterEnvironment={nodes,certifiedGraph:true,safePoint,clearSegment,surfaceHeight:()=>0};
 let slowest=0;
 for(const [x,z] of [[64,556],[1182,1628],[3480,1086]]){
  const c=new RiverMonsterController(env,{random:()=>0}),o={...observer(),position:{x,y:-4,z},forward:{x:1,y:0,z:0}};
  let observed=false;
  for(let i=0;i<=2400;i++){
   const begin=performance.now(),p=c.update(i/10,o);slowest=Math.max(slowest,performance.now()-begin);
   if(p.visible){assert(safePoint(p.position,5));assert(Math.hypot(p.position.x-x,p.position.y+4,p.position.z-z)>=10);}
   observed||=p.state==='sighting';
  }
  assert(observed,'Expected a reachable rare encounter at '+x+','+z);assert.equal(c.snapshot().sightings,1);
 }
 t.diagnostic('Actual graph nodes per canyon: '+counts.join('/')+'; longest Node simulation update '+slowest.toFixed(2)+' ms. This is CPU logic evidence, not native rendering performance.');
});

test('river preloading does not wait for a blocked or late worker',t=>{
 const terrain=new ParkTerrain(JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8')),true);
 let stopped=0;
 class TestWorker {
  postMessage(data:unknown){assert.equal(data,terrain.map);}
  terminate(){stopped++;}
 }
 Object.assign(globalThis,{Worker:TestWorker});t.after(()=>{Reflect.deleteProperty(globalThis,'Worker');});
 primeRiverGraph(terrain);primeRiverGraph(terrain);
 assert.equal(takeRiverGraph(terrain),undefined);assert.equal(stopped,1);
 assert.equal(takeRiverGraph(terrain),undefined);assert.equal(stopped,1);
});
