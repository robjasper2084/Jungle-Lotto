// Game-only collision evidence. This module grants no survey or world approval.
// The caller must provide a complete conservative origin-path enclosure for the
// entire query interval, not merely two observed frames of an arbitrary path.
const finite=Number.isFinite,EPS=1e-7;
const vec=v=>Array.isArray(v)&&v.length===3&&v.every(finite);
const box=b=>b&&vec(b.min)&&vec(b.max)&&b.min.every((v,i)=>v<=b.max[i]);
const overlaps=(a,b)=>a.min.every((v,i)=>v<=b.max[i]+EPS&&a.max[i]>=b.min[i]-EPS);
const contains=(outer,inner)=>outer.min.every((v,i)=>v<=inner.min[i]&&outer.max[i]>=inner.max[i]);
const dot=(a,b)=>a.reduce((n,v,i)=>n+v*b[i],0);
function rigidRows(m){
 if(!Array.isArray(m)||m.length!==9||!m.every(finite))throw Error('Missing fixed rotation');
 const rows=[m.slice(0,3),m.slice(3,6),m.slice(6,9)];
 const [a,b,c]=rows,det=a[0]*(b[1]*c[2]-b[2]*c[1])-a[1]*(b[0]*c[2]-b[2]*c[0])+a[2]*(b[0]*c[1]-b[1]*c[0]);
 if(Math.abs(det-1)>EPS||rows.some((r,i)=>Math.abs(dot(r,r)-1)>EPS||rows.some((q,j)=>i!==j&&Math.abs(dot(r,q))>EPS)))throw Error('Non-rigid rotation');
 return rows;
}
export function linearOriginPath(a,b){
 if(!vec(a)||!vec(b))throw Error('Invalid scripted translation');
 return {min:a.map((v,i)=>Math.min(v,b[i])),max:a.map((v,i)=>Math.max(v,b[i]))};
}
export function encloseObstacle({id,localBounds,originPath,attitude,rotation}){
 if(typeof id!=='string'||!id||!box(localBounds)||!box(originPath))throw Error('Incomplete obstacle bounds');
 const lo=localBounds.min,hi=localBounds.max;
 let min,max;
 if(attitude==='fixed'){
  const rows=rigidRows(rotation);
  min=rows.map(r=>r.reduce((n,v,i)=>n+Math.min(v*lo[i],v*hi[i]),0));
  max=rows.map(r=>r.reduce((n,v,i)=>n+Math.max(v*lo[i],v*hi[i]),0));
 }else if(attitude==='any'){
  // Independent of yaw, pitch and roll. Deliberately broad for large vessels.
  const radius=Math.hypot(...lo.map((v,i)=>Math.max(Math.abs(v),Math.abs(hi[i]))));
  min=[-radius,-radius,-radius];max=[radius,radius,radius];
 }else throw Error('Unknown attitude motion');
 const result={id,min:min.map((v,i)=>v+originPath.min[i]-EPS),max:max.map((v,i)=>v+originPath.max[i]+EPS)};
 if(!box(result))throw Error('Obstacle envelope overflow');
 return result;
}
export function createObstacleInterval({startMs,endMs,expectedIds,obstacles,coverage}){
 if(!finite(startMs)||!finite(endMs)||endMs<=startMs||endMs-startMs>1000||!box(coverage)||!Array.isArray(expectedIds)||!expectedIds.length||expectedIds.some(id=>typeof id!=='string'||!id)||new Set(expectedIds).size!==expectedIds.length||!Array.isArray(obstacles)||obstacles.length!==expectedIds.length)throw Error('Incomplete collision interval');
 const ids=new Set(expectedIds),entries=obstacles.map(o=>{
  if(!o||!ids.delete(o.id)||!box(o))throw Error('Missing, duplicate or invalid obstacle');
  return Object.freeze({id:o.id,min:Object.freeze([...o.min]),max:Object.freeze([...o.max])});
 });
 if(ids.size)throw Error('Missing obstacle inventory');
 const boundary={min:[...coverage.min],max:[...coverage.max]};
 // Convert positive-down survey depth into the game's Y-up collision frame.
 function query(volume,fromMs,toMs){
  if(!volume||![volume.minX,volume.maxX,volume.minZ,volume.maxZ,volume.minDepth,volume.maxDepth,fromMs,toMs].every(finite)||fromMs<startMs||toMs>endMs||fromMs>toMs)return {clear:false,reason:'stale-or-invalid-interval'};
  const q={min:[volume.minX,-volume.maxDepth,volume.minZ],max:[volume.maxX,-volume.minDepth,volume.maxZ]};
  if(!box(q)||!contains(boundary,q))return {clear:false,reason:'outside-reviewed-volume'};
  const hit=entries.find(o=>overlaps(o,q));
  return hit?{clear:false,reason:'obstacle',id:hit.id}:{clear:true,reason:'interval-clear'};
 }
 return Object.freeze({query,obstacleCount:entries.length,startMs,endMs});
}
