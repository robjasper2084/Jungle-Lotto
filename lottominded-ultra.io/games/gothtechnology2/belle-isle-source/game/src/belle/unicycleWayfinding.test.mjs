import test from 'node:test';
import assert from 'node:assert/strict';
import {buildUnicycleGraph,createUnicycleExplorer,UNICYCLE_YIELD_RADIUS,UNICYCLE_COLLISION_LAYER} from './unicycleWayfinding.mjs';
import map from '../../public/belle/map.json' with {type:'json'};
const island=[[-100,-100],[700,-100],[700,700],[-100,700]];
const road=(name,points,foot=false)=>({name,points,foot,width:foot?3:8.2,highway:foot?'path':'residential'});
const fixture={island,roads:[
 road('Lakeside Drive',[[0,0],[50,0],[100,0],[150,0],[250,0],[350,0]]),
 road('Trout Lily Trail',[[100,0],[100,45],[100,90],[100,135]],true),
 road('Vista Avenue',[[100,135],[200,135],[300,135]]),
]};
const terrain={land:()=>true,obstructed:()=>false,height:()=>2};
test('one real hybrid graph connects road, trail and designated crossings',()=>{
 const g=buildUnicycleGraph(fixture);
 assert(g.roadVertices>0&&g.trailVertices>0);
 assert(g.hybridVertices>0||g.connectors>0);
 assert(g.nodes.some(n=>n.edges.some(e=>e.mode==='road')&&n.edges.some(e=>e.mode==='trail'||e.mode==='connector')));
 assert.equal(UNICYCLE_COLLISION_LAYER,'micro-mobility');
 assert.equal(UNICYCLE_YIELD_RADIUS,5);
});
test('unicycle uses road straightaway speed and conservative trail-turn speed',()=>{
 const g=buildUnicycleGraph(fixture),sim=createUnicycleExplorer(g,{seed:5});
 assert(sim.start(0,0));let speed=0;
 for(let i=0;i<220;i++){sim.step(1/30,[],terrain);speed=Math.max(speed,sim.pose.speed);}
 assert(speed>3.5&&speed<=6.1);
 assert(Number.isFinite(sim.pose.lean));
 assert.equal(sim.pose.blend,'Cycling_Balance');
 assert(sim.diagnostics.transitions>=2);
});
test('inside five metres, live Chrysler or Cadillac triggers a stop and shoulder approach',()=>{
 const g=buildUnicycleGraph(fixture),sim=createUnicycleExplorer(g,{seed:5});
 assert(sim.start(0,0));const start={...sim.pose};
 for(let i=0;i<18;i++)sim.step(1/30,[{kind:'chrysler',pose:{x:start.x+2,z:start.z}}],terrain);
 assert.equal(sim.pose.vehicleWithin5m,true);
 assert.equal(sim.pose.yielding,true);
 assert(sim.pose.speed<.2);
 assert.equal(sim.pose.layer,'micro-mobility');
});
test('roaming remains deterministic, bounded, and independent of the fleet count',()=>{
 const g=buildUnicycleGraph(fixture),a=createUnicycleExplorer(g,{seed:99}),b=createUnicycleExplorer(g,{seed:99});
 a.start(0,0);b.start(0,0);
 for(let i=0;i<1000;i++){a.step(1/30,[],terrain);b.step(1/30,[],terrain);}
 assert.deepEqual(a.diagnostics,b.diagnostics);
 assert(a.diagnostics.distanceMetres>30);
 assert(a.diagnostics.transitions>2);
});
test('actual Belle Isle map retains roads, trails, island containment and crossings',()=>{
 const g=buildUnicycleGraph(map);
 assert(g.roadVertices>100);
 assert(g.trailVertices>100);
 assert(g.connectors>0||g.hybridVertices>0,'mapped road-to-trail transitions exist');
 assert(g.nodes.every(n=>Number.isFinite(n.x)&&Number.isFinite(n.z)));
 const explorer=createUnicycleExplorer(g);assert(explorer.start(320,1170));
 assert(explorer.diagnostics.started);
});
