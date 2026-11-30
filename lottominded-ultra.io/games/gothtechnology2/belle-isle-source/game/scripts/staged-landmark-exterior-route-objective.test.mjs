import test from 'node:test';
import assert from 'node:assert/strict';
import {searchObjectiveExteriorGrid} from './staged-landmark-exterior-route-objective.mjs';
import {searchFewTurnExteriorGrid} from './staged-landmark-exterior-grid-search.mjs';

test('all 3x3 masks preserve original BFS depth/legality and independently enumerated turn/metric optima',()=>{
 const width=3,points=Array.from({length:9},(_,i)=>({x:i%3,z:Math.floor(i/3)})),first=4;let cases=0;
 for(let mask=0;mask<256;mask++)for(const conservativeCorners of[false,true])for(const reject of[false,true]){
  const ground=points.map((_,i)=>({walkable:i===first||Boolean(mask&(1<<(i<first?i:i-1)))})),blocked=new Set(reject?['0:1','1:4','4:8']:[]),options={points,width,first,ground,blocked,conservativeCorners};
  const original=searchFewTurnExteriorGrid(options),actual=searchObjectiveExteriorGrid(options,'turns');assert.deepEqual(actual.queue,original.queue);assert.deepEqual(actual.depth,original.depth);
  const legal=(a,b)=>{const dx=points[b].x-points[a].x,dz=points[b].z-points[a].z,key=a<b?a+':'+b:b+':'+a;return a!==b&&Math.abs(dx)<=1&&Math.abs(dz)<=1&&ground[b].walkable&&!blocked.has(key)&&!(conservativeCorners&&dx&&dz&&(!ground[a+dx].walkable||!ground[a+dz*width].walkable));};
  const turns=path=>path.slice(2).reduce((n,p,i)=>n+Number(p-path[i+1]!==path[i+1]-path[i]),0);
  function enumerate(goal){if(goal===first)return[[first]];const paths=[];for(const p of original.queue)if(original.depth[p]===original.depth[goal]-1&&legal(p,goal))for(const path of enumerate(p))paths.push([...path,goal]);return paths;}
  const metric=searchObjectiveExteriorGrid(options,'distance-then-turns'),diagonals=path=>path.slice(1).reduce((n,p,i)=>n+Number(points[p].x!==points[path[i]].x&&points[p].z!==points[path[i]].z),0);
  for(const goal of original.queue){
   const path=actual.pathTo(goal);assert.equal(path.length-1,original.depth[goal]);for(let i=1;i<path.length;i++)assert(legal(path[i-1],path[i]));const all=enumerate(goal),expected=Math.min(...all.map(turns));assert.equal(turns(path),expected);assert.equal(actual.minTurns(goal),expected);
   const shortestMetric=Math.min(...all.map(diagonals)),fewestTurns=Math.min(...all.filter(p=>diagonals(p)===shortestMetric).map(turns)),metricPath=metric.pathTo(goal);assert.equal(metricPath.length-1,original.depth[goal]);for(let i=1;i<metricPath.length;i++)assert(legal(metricPath[i-1],metricPath[i]));assert.equal(diagonals(metricPath),shortestMetric);assert.equal(turns(metricPath),fewestTurns);assert.equal(metric.minDiagonals(goal),shortestMetric);assert.equal(metric.minTurns(goal),fewestTurns);
  }
  cases++;
 }
 assert.equal(cases,1024);
});

test('goal-specific incoming states improve a deterministic witnessed shortest path without weakening graph legality',()=>{
 let seed=164091,witness;
 const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
 for(let attempt=0;attempt<100&&!witness;attempt++){
  const width=9,points=Array.from({length:81},(_,i)=>({x:i%width,z:Math.floor(i/width)})),first=40,ground=points.map((_,i)=>({walkable:i===first||random()>.2})),options={points,width,first,ground,blocked:new Set(),conservativeCorners:true};
  const original=searchFewTurnExteriorGrid(options),actual=searchObjectiveExteriorGrid(options,'turns');
  for(const goal of original.queue)if(actual.minTurns(goal)<original.turns[goal]){witness={goal,local:original.turns[goal],global:actual.minTurns(goal),depth:actual.depth[goal]};break;}
 }
 assert(witness,'The extra state must remove a demonstrable local-parent limitation');assert(witness.global<witness.local);
});

test('objective is explicit, disconnected goals fail and all caller graph inputs remain unchanged',()=>{
 const points=Array.from({length:9},(_,i)=>({x:i%3,z:Math.floor(i/3)})),ground=points.map((_,i)=>({walkable:i===4})),blocked=new Set(['1:4']),options={points,width:3,first:4,ground,blocked,conservativeCorners:true},before=structuredClone(options);
 for(const priority of [undefined,null,'shorter','distance'])assert.throws(()=>searchObjectiveExteriorGrid(options,priority),/Unsupported exterior shortest-path objective/);
 for(const priority of ['turns','distance-then-turns']){const result=searchObjectiveExteriorGrid(options,priority);assert.deepEqual(result.pathTo(4),[4]);assert.throws(()=>result.pathTo(0),/unreachable/);assert.deepEqual(options,before);}
});
