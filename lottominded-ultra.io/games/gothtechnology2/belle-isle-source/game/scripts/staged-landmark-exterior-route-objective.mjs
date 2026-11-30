/** Proof-only path ordering over the original shortest-depth BFS graph.
 * `turns` minimizes direction changes. `distance-then-turns` first minimizes
 * diagonal steps (therefore metric length at fixed hop depth), then turns.
 * Neighbor order, reachability, conservative corners and rejected edges are
 * the original BFS inputs. Every downstream body/stopping check still applies.
 * The caller retains its original grid-size/search/leg/deadline bounds.
 * Per-goal incoming-direction ancestry is essential; a single parent per cell
 * cannot represent the chosen optimum for all possible goals.
 */
import {searchFewTurnExteriorGrid} from './staged-landmark-exterior-grid-search.mjs';

export function searchObjectiveExteriorGrid(options,priority){
 if(!['turns','distance-then-turns'].includes(priority))throw Error('Unsupported exterior shortest-path objective');
 const {points,width,first,ground,blocked,conservativeCorners}=options;
 const baseline=searchFewTurnExteriorGrid(options),{parent,queue,depth}=baseline,n=points.length;
 const costs=new Int32Array(n*8).fill(2147483647),previous=new Int32Array(n*8).fill(-1),diagonals=priority==='distance-then-turns'?new Int32Array(n*8).fill(2147483647):null,directions=[];
 for(const dx of[-1,0,1])for(const dz of[-1,0,1])if(dx||dz)directions.push({dx,dz,step:dx+dz*width});
 const edgeKey=(a,b)=>a<b?a+':'+b:b+':'+a;
 let transitions=0,reachableStates=0;
 for(const current of queue){
  const x=current%width,z=Math.floor(current/width);
  for(let direction=0;direction<8;direction++){
   const {dx,dz,step}=directions[direction];if(x+dx<0||x+dx>=width||z+dz<0||z+dz>=width)continue;
   if(conservativeCorners&&dx&&dz&&(!ground[current+dx].walkable||!ground[current+dz*width].walkable))continue;
   const next=current+step;if(!ground[next].walkable||blocked.has(edgeKey(current,next))||depth[next]!==depth[current]+1)continue;
   const nextState=next*8+direction;
   if(current===first){if(costs[nextState]===2147483647)reachableStates++;costs[nextState]=0;previous[nextState]=-2;if(diagonals)diagonals[nextState]=Number(Boolean(dx&&dz));continue;}
   for(let incoming=0;incoming<8;incoming++){
    const currentState=current*8+incoming;if(costs[currentState]===2147483647)continue;transitions++;
    const candidate=costs[currentState]+Number(incoming!==direction);
    const diagonalCount=diagonals?diagonals[currentState]+Number(Boolean(dx&&dz)):0;
    if(diagonals?(diagonalCount<diagonals[nextState]||diagonalCount===diagonals[nextState]&&candidate<costs[nextState]):candidate<costs[nextState]){
     if(costs[nextState]===2147483647)reachableStates++;costs[nextState]=candidate;previous[nextState]=currentState;if(diagonals)diagonals[nextState]=diagonalCount;
    }
   }
  }
 }
 function goalState(goal){
  let state=goal*8;for(let direction=1;direction<8;direction++){
   const candidate=goal*8+direction;
   if(diagonals?(diagonals[candidate]<diagonals[state]||diagonals[candidate]===diagonals[state]&&costs[candidate]<costs[state]):costs[candidate]<costs[state])state=candidate;
  }
  return state;
 }
 function pathTo(goal){
  if(parent[goal]<0)throw Error('Original BFS goal is unreachable');if(goal===first)return[first];
  let state=goalState(goal);
  if(costs[state]===2147483647)throw Error('Shortest-path DAG state is incomplete');
  const path=[];while(state>=0){path.push(Math.floor(state/8));state=previous[state];if(path.length>depth[goal])throw Error('Invalid shortest-path DAG ancestry');}
  if(state!==-2)throw Error('Shortest-path DAG did not reach its original start');path.push(first);return path.reverse();
 }
 const minTurns=goal=>goal===first?0:costs[goalState(goal)];
 const minDiagonals=goal=>goal===first?0:diagonals?.[goalState(goal)]??null;
 return{parent,queue,depth,pathTo,minTurns,minDiagonals,stats:{priority,gridCells:n,reachableCells:queue.length,allocatedStates:n*8,reachableStates,transitions,
  typedArrayAllocatedBytes:parent.byteLength+depth.byteLength+baseline.turns.byteLength+costs.byteLength+previous.byteLength+(diagonals?.byteLength??0),
  scope:'Exact typed-array allocation count only; JS queue/object overhead and process RSS are separate'}};
}
