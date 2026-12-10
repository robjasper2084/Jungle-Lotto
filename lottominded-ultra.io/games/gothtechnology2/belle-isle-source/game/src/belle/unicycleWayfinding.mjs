import {insideIsland} from './autonomousRoadFleet.mjs';

// One low-cost hybrid navigation graph for the island's existing mapped road,
// footpath and cycleway centerlines. No geometry or physical collision meshes
// are created. The authored terrain remains the final movement authority.
const cell=(x,z,s=4)=>Math.floor(x/s)+':'+Math.floor(z/s);
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const walkway=r=>!!r.foot||r.highway==='cycleway'||r.highway==='footway'||r.highway==='path'||
 /trail|path|walk|cycle|pedestrian/i.test(r.name??'');
export const UNICYCLE_YIELD_RADIUS=5;
export const UNICYCLE_SPAWN_CLEARANCE=8;
export const UNICYCLE_COLLISION_LAYER='micro-mobility';

export function buildUnicycleGraph(map){
 const nodes=[],buckets=new Map(),roads=[],trails=[],outline=map?.island??[];
 const get=(x,z)=>{
  const cx=Math.floor(x/4),cz=Math.floor(z/4);
  for(let dx=-1;dx<=1;dx++)for(let dz=-1;dz<=1;dz++){
   for(const id of buckets.get((cx+dx)+':'+(cz+dz))??[]){
    if(Math.hypot(nodes[id].x-x,nodes[id].z-z)<=1.9)return id;
   }
  }
  const id=nodes.length;nodes.push({id,x,z,edges:[]});
  const key=cell(x,z),items=buckets.get(key)??[];items.push(id);buckets.set(key,items);
  return id;
 };
 const connect=(a,b,mode,width)=>{
  if(a===b)return;
  const na=nodes[a],nb=nodes[b],length=dist(na,nb);
  if(length<.3||length>32)return;
  if(na.edges.some(edge=>edge.to===b&&edge.mode===mode))return;
  na.edges.push({to:b,length,mode,width});
  nb.edges.push({to:a,length,mode,width});
 };
 for(const r of map?.roads??[]){
  const mode=walkway(r)?'trail':'road';
  if(mode==='road'&&(!(r.width>=5.2)||r.bridge))continue;
  if(!Array.isArray(r.points)||r.points.length<2)continue;
  let previous=null;
  for(let i=0;i<r.points.length;i++){
   const point=r.points[i],x=point?.[0],z=point?.[1];
   if(!Number.isFinite(x)||!Number.isFinite(z)||!insideIsland(x,z,outline)){
    previous=null;continue;
   }
   const current=get(x,z);
   if(previous!==null){
    const a=nodes[previous],b=nodes[current],length=dist(a,b);
    if(length>.3&&length<320&&insideIsland((a.x+b.x)/2,(a.z+b.z)/2,outline)){
     const steps=Math.max(1,Math.ceil(length/24));
     let from=previous;
     for(let j=1;j<=steps;j++){
      const t=j/steps,to=j===steps?current:get(a.x+(b.x-a.x)*t,a.z+(b.z-a.z)*t);
      connect(from,to,mode,r.width??(mode==='trail'?2.6:7.5));from=to;
     }
    }
   }
   previous=current;
  }
 }
 // Real crossings between existing road and trail centerlines are traversable
 // only when within 4.5 metres, not via speculative off-trail shortcuts.
 const roadIndex=new Map();
 for(const n of nodes)if(n.edges.some(e=>e.mode==='road')){
  roads.push(n.id);const key=cell(n.x,n.z,6),list=roadIndex.get(key)??[];
  list.push(n.id);roadIndex.set(key,list);
 }
 for(const n of nodes)if(n.edges.some(e=>e.mode==='trail')){
  trails.push(n.id);const cx=Math.floor(n.x/6),cz=Math.floor(n.z/6);
  const nearby=[];
  for(let dx=-1;dx<=1;dx++)for(let dz=-1;dz<=1;dz++)
   for(const id of roadIndex.get((cx+dx)+':'+(cz+dz))??[]){
    const r=nodes[id],length=dist(n,r);
    if(length>.4&&length<=4.5&&insideIsland((n.x+r.x)/2,(n.z+r.z)/2,outline))
     nearby.push({id,length});
   }
  nearby.sort((a,b)=>a.length-b.length);
  for(const v of nearby.slice(0,2))connect(n.id,v.id,'connector',2);
 }
 const minX=Math.min(...nodes.map(n=>n.x)),maxX=Math.max(...nodes.map(n=>n.x));
 const sectors=[];
 for(let k=0;k<4;k++){
  const target=minX+(maxX-minX)*(k+.5)/4;
  const choices=nodes.filter(n=>n.edges.some(e=>e.mode==='trail'));
  const selected=(choices.length?choices:nodes).reduce((best,n)=>
   !best||Math.abs(n.x-target)<Math.abs(best.x-target)?n:best,null);
  if(selected&&!sectors.includes(selected.id))sectors.push(selected.id);
 }
 return {nodes,roadVertices:roads.length,trailVertices:trails.length,
  hybridVertices:nodes.filter(n=>n.edges.some(e=>e.mode==='road')&&n.edges.some(e=>e.mode==='trail'||e.mode==='connector')).length,
  connectors:nodes.reduce((n,v)=>n+v.edges.filter(e=>e.mode==='connector').length,0)/2,sectors};
}

export function createUnicycleExplorer(graph,{seed=0x51a4f8}={}){
 const nodes=graph.nodes;let rng=seed>>>0||1,current=-1,previous=-1,edge=null,s=0,
  speed=0,shoulder=0,elapsed=0,sector=0,sectorVisits=0,transitions=0,travel=0,started=false;
 const pose={x:0,y:0,z:0,heading:0,speed:0,lean:0,shoulder:0,mode:'trail',
  state:'Wayfinding Explorer',blend:'Cycling_Balance',yielding:false,vehicleWithin5m:false,layer:UNICYCLE_COLLISION_LAYER};
 const random=()=>{rng^=rng<<13;rng^=rng>>>17;rng^=rng<<5;return(rng>>>0)/4294967296;};
 const choose=()=>{
  const n=nodes[current];if(!n?.edges.length){edge=null;return;}
  const target=nodes[graph.sectors[sector%Math.max(1,graph.sectors.length)]];
  const candidates=n.edges.map(e=>{
   const q=nodes[e.to],approach=target?dist(q,target):0;
   const reverse=e.to===previous?26:0;
   const bonus=e.mode==='connector'?-5:e.mode==='trail'?-3:0;
   return {edge:e,weight:-approach*.035-reverse+bonus+random()*12};
  }).sort((a,b)=>b.weight-a.weight);
  edge=candidates[0].edge;s=0;transitions++;
 };
 const nearest=(x,z,minimumClearance,terrain)=>{
  let best=-1,score=Infinity,y=0;
  const minimumSquared=minimumClearance**2;
  for(const n of nodes){
   if(!n.edges.length)continue;
   const d=(n.x-x)**2+(n.z-z)**2;
   if(d<minimumSquared||d>=score)continue;
   // Use the same terrain authority and obstruction margin as ordinary movement.
   if(terrain&&(!terrain.land(n.x,n.z)||terrain.obstructed(n.x,n.z,.32)))continue;
   const height=terrain?.height(n.x,n.z)??0;
   if(!Number.isFinite(height))continue;
   score=d;best=n.id;y=height;
  }
  return {id:best,y};
 };
 return {
  pose,
  start(x,z,{minimumClearance=0,terrain=null}={}){
   if(!nodes.length||!Number.isFinite(x)||!Number.isFinite(z)||!Number.isFinite(minimumClearance)||minimumClearance<0)return false;
   const selected=nearest(x,z,minimumClearance,terrain);
   if(selected.id<0)return false;
   current=selected.id;
   pose.x=nodes[current].x;pose.z=nodes[current].z;pose.y=selected.y;
   sector=Math.floor(random()*Math.max(1,graph.sectors.length));
   choose();started=true;return true;
  },
  step(dt,vehicles=[],terrain=null){
   if(!started||!edge||!(dt>0))return pose;
   dt=clamp(dt,0,.12);elapsed+=dt;
   const node=nodes[current],next=nodes[edge.to],dx=(next.x-node.x)/edge.length,dz=(next.z-node.z)/edge.length;
   const ax=pose.x,az=pose.z;
   const nearby=vehicles.filter(v=>{
    const p=v.pose??v;if(!Number.isFinite(p.x)||!Number.isFinite(p.z))return false;
    return Math.hypot(p.x-ax,p.z-az)<9;
   });
   const closest=nearby.reduce((n,v)=>Math.min(n,dist(v.pose??v,pose)),Infinity);
   const urgent=closest<=UNICYCLE_YIELD_RADIUS;
   const anticipating=closest<9;
   const mode=edge.mode==='connector'?'trail':edge.mode;
   const bend=previous>=0?Math.acos(clamp((node.x-nodes[previous].x)*(-dx)/Math.max(.01,dist(node,nodes[previous]))+
      (node.z-nodes[previous].z)*(-dz)/Math.max(.01,dist(node,nodes[previous])),-1,1)):0;
   const base=mode==='road'?6:edge.mode==='connector'?1.6:3.2;
   const target=base*(1-.65*clamp((bend-.2)/2,0,1));
   const desired=urgent?0:anticipating?Math.min(target,1.1):target;
   speed+=clamp(desired-speed,-2.8*dt,2.0*dt);
   const away=nearby.length?nearby[0].pose??nearby[0]:null;
   let want=0;
   if(anticipating&&mode==='road'){
    const side=away?(away.x-ax)*(-dz)+(away.z-az)*dx:0;
    want=(side>=0?-1:1)*Math.min(1.7,Math.max(.9,(edge.width??7)*.23));
   }
   const nextShoulder=shoulder+clamp(want-shoulder,-2.2*dt,2.2*dt);
   const nextProgress=Math.min(edge.length,s+speed*dt);
   let nx=node.x+dx*nextProgress-dz*nextShoulder;
   let nz=node.z+dz*nextProgress+dx*nextShoulder;
   const valid=()=>!terrain||terrain.land(nx,nz)&&!terrain.obstructed(nx,nz,.32);
   if(!valid()){
    nx=node.x+dx*s-dz*shoulder;nz=node.z+dz*s+dx*shoulder;
    if(!valid()){nx=pose.x;nz=pose.z;}
    speed=0;
   }else{s=nextProgress;shoulder=nextShoulder;}
   const oldHeading=pose.heading,heading=Math.atan2(dx,dz);
   const yaw=Math.atan2(Math.sin(heading-oldHeading),Math.cos(heading-oldHeading));
   const lean=clamp(-yaw*2.6*clamp(speed/4,0,1),-.32,.32);
   pose.x=nx;pose.z=nz;pose.y=terrain?.height(nx,nz)??0;
   pose.heading=heading;pose.speed=speed;pose.lean+=clamp(lean-pose.lean,-dt*2.4,dt*2.4);
   pose.shoulder=shoulder;pose.mode=mode;pose.yielding=anticipating;pose.vehicleWithin5m=urgent;
   pose.state=urgent?'Yield-to-Vehicle':anticipating?'Shoulder approach':mode==='trail'?'Trail explorer':'Main loop explorer';
   travel+=speed*dt;
   if(s>=edge.length-.03){
    previous=current;current=edge.to;
    if(graph.sectors[sector%graph.sectors.length]===current||elapsed>100){
     sector=(sector+1+Math.floor(random()*Math.max(1,graph.sectors.length-1)))%Math.max(1,graph.sectors.length);
     sectorVisits++;elapsed=0;
    }
    choose();
   }
   return pose;
  },
  get diagnostics(){return {started,state:pose.state,mode:pose.mode,blend:pose.blend,
   speed:pose.speed,vehicleWithin5m:pose.vehicleWithin5m,shoulder:pose.shoulder,
   transitions,sectorVisits,distanceMetres:travel,roadVertices:graph.roadVertices,
   trailVertices:graph.trailVertices,hybridVertices:graph.hybridVertices,
   connectors:graph.connectors};},
 };
}
