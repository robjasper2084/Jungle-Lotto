// Directed lane chains in the same east/south coordinates as the painted streets.
const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const dot=(a,b)=>a.dx*b.dx+a.dz*b.dz;
const point=([x,z])=>({x,z});
export const jeff=name=>/jefferson/i.test(name);
export function speedLimit(r){
 const raw=parseFloat(r.maxspeed);
 return Math.min(jeff(r.name)?15.64:r.highway==='service'?4.45:11.17,raw>0?raw*(/mph/i.test(r.maxspeed)?.44704:1/3.6):jeff(r.name)?11.17:8.93);
}
export function routes(map,city,street,junctions,height){
 const roads=map.roads.filter(r=>!r.foot&&r.width>=5.3&&r.name!=='Park path'&&
   (jeff(r.name)||r.name==='East Grand Boulevard'||r.points.some(([x,z])=>z>300&&x>0))&&!/Trail|Path/.test(r.name));
 for(const r of city){
  if(!jeff(r.name)||r.points.some(p=>p[0]>-416))continue;
  const x=r.points[0][0],last=r.points.at(-1)[0];
  if(x> -630&&last<x)continue; // short turnaround spur, not mainline
  roads.push({...r,name:'East Jefferson Avenue',oneway:x<=-2710&&r.kind?(r.kind==='parallel-mainline'?1:-1):0});
 }
 // Join the two registered centerline sources across their 8.7 m seam.
 if(roads.some(r=>r.name==='East Jefferson Avenue'&&r.points[0][0]===-410.54))
  roads.push({id:'seam',width:14,points:[[-418.33,195.47],[-410.54,191.62]],name:'East Jefferson Avenue'});
 return laneChains(roads,map,street,junctions,height);
}

// The commuter lane matcher follows the bridge at its fork. Keep patrols on
// the actual one-way slip road instead, and include the northern shoreline.
export function patrolCircuit(map,street,height){
 const perimeter=new Set(['Riverbank Road','Sunset Drive','Strand Drive','Lakeside Drive']);
 // Bridge ramps, the parallel Sunset lane, and two dead-end park spurs.
 const branches=new Set(['657099911','8745620','681806103','8727906','32614102']);
 const roads=[],intersections=new Set();
 for(const r of map.roads){
  // Sunset and Lakeside both cross short canal bridges within the island.
  if(r.foot||r.width<5.3)continue;
  if(r.id==='42986448'&&r.highway==='tertiary_link'&&r.oneway===1){
   roads.push({...r,name:'Sunset Drive'});
  }else if(perimeter.has(r.name)&&r.oneway===1&&!branches.has(r.id)){
   roads.push(r);
  }else if(r.name!=='Park path'){
   for(const p of r.points)intersections.add(nodeKey(p));
  }
 }
 return laneChains(roads,map,street,[],height,intersections).find(path=>path.loop&&path.length>8000);
}
const nodeKey=p=>p.map(v=>v.toFixed(1)).join('/');
function laneChains(roads,map,street,junctions,height,intersections){
 const nodes=new Map(),all=[];
 function node(p){const id=nodeKey(p);
  if(!nodes.has(id))nodes.set(id,{...point(p),id,arms:new Set(),out:[]});
  return nodes.get(id)}
 function edge(a,b,r,dir){
  const len=dist(a,b);if(len<.08)return;
  const offset=Math.min(r.width*.25,1.85)+(r.cycleTrack?dir*1.7:0);
  const e={r,dir,offset,a,b,len,dx:(b.x-a.x)/len,dz:(b.z-a.z)/len,limit:speedLimit(r)};
  a.arms.add(b);b.arms.add(a);a.out.push(e);all.push(e)
 }
 for(const r of roads)for(let i=1;i<r.points.length;i++){
  const a=node(r.points[i-1]),b=node(r.points[i]);
  if(r.oneway!==-1)edge(a,b,r,1);
  if(r.oneway!==1)edge(b,a,r,-1);
 }
 // Pair straight-through lanes before minor turns. No U-turns or turns across
 // the divided Jefferson approaches. Unresolved ends are never joined off-road.
 const choices=[];
 for(const e of all)for(const f of e.b.out){
  if(f.b===e.a||dot(e,f)<-.44||jeff(e.r.name)!==jeff(f.r.name))continue;
  choices.push([e,f,dot(e,f)+(f.r.name===e.r.name?.36:0)+(e.r===f.r?.26:0)])
 }
 choices.sort((a,b)=>b[2]-a[2]);
 for(const [a,b] of choices)if(!a.next&&!b.prev){a.next=b;b.prev=a}
 const result=[];
 for(const start of [...all.filter(e=>!e.prev),...all]){
  if(start.used)continue;
  const chain=[];for(let e=start;e&&!e.used;e=e.next){e.used=true;chain.push(e)}
  const loop=chain.at(-1).next===start;
  if(chain.reduce((s,e)=>s+e.len,0)<60)continue;
  const points=[],events=[];
  function center(p,a,b){
   const scale=(a.offset+b.offset)*.5/Math.max(.84,1+dot(a,b));
   return {x:p.x-(a.dz+b.dz)*scale,z:p.z+(a.dx+b.dx)*scale}
  }
  for(const e of chain){
   const a=center(e.a,e.prev??e,e),b=center(e.b,e,e.next??e);
   const div=Math.max(1,Math.round(dist(a,b)/2.7));
   for(let i=0;i<div;i++)points.push({x:a.x+(b.x-a.x)*i/div,z:a.z+(b.z-a.z)*i/div,e,node:i?null:e.a});
  }
  const last=chain.at(-1);points.push({...center(last.b,last,last.next??last),e:last});
  // Round tight corners within the paved junction and keep cars level on the deck.
  const p=points.map((q,i)=>{
   const a=points[i-1]??(loop?points.at(-2):q),b=points[i+1]??(loop?points[1]:q);
   const x=(q.x*2+a.x+b.x)/4,z=(q.z*2+a.z+b.z)/4;
   return {...q,x,z,y:height(x,z,q.e.r),limit:q.e.limit}
  });
  let length=0;
  for(let i=0;i<p.length;i++){
   const q=p[i],a=p[i-1]??(loop?p.at(-2):q),b=p[i+1]??(loop?p[1]:q);
   const l=dist(a,b)||1;q.dx=(b.x-a.x)/l;q.dz=(b.z-a.z)/l;q.pitch=Math.atan2(a.y-b.y,l);
   if(i)length+=dist(p[i-1],q);
   q.s=length;
   if(q.node&&(q.node.arms.size>=3||intersections?.has(q.node.id))){
    const prev=q.e.prev??q.e,turn=Math.atan2(prev.dx*q.e.dz-prev.dz*q.e.dx,dot(prev,q.e));
    events.push({id:q.node.id,s:q.s-8,at:q.s,turn:Math.abs(turn)>.35?Math.sign(turn):0});
   }
   if(i&&dot(q,a)<.99)q.limit=Math.min(q.limit,Math.sqrt(1.65*dist(q,a)/Math.max(.10,Math.acos(Math.max(-1,dot(q,a))))));
  }
  const near=(x,z,test,radius)=>{
   let best,score=radius*radius;
   for(const q of p){const dx=x-q.x,dz=z-q.z,d=dx*dx+dz*dz;
    if(d<score&&test(q,dx,dz)){best=q;score=d}}
   return best?best.s+(x-best.x)*best.dx+(z-best.z)*best.dz:null
  };
  for(const j of junctions)for(const axis of ['jefferson','cross']){
   const s=near(...j.center,q=>axis==='jefferson'?jeff(q.e.r.name):j.source.crossNames.some(n=>q.e.r.name.toLowerCase().includes(n)),38);
   if(s!=null)events.push({s:s-(axis==='cross'?26:17),at:s,axis,offset:j.offsetSeconds,id:'light-'+j.id})
  }
  for(const sign of street.signs??[]){
   if(sign.kind!=='stop')continue;
   const s=near(sign.x,sign.z,(q,x,z)=>q.dx*Math.sin(sign.yaw)+q.dz*Math.cos(sign.yaw)<-.67&&z*q.dx-x*q.dz>0,14);
   if(s!=null)events.push({s:s-3.2,at:s,stop:true});
  }
  for(const n of map.traffic??[]){
   if(!['stop','traffic_signals'].includes(n.kind))continue;
   const s=near(...n.p,q=>!n.direction||q.e.dir===(n.direction==='forward'?1:-1),6);
   if(s!=null&&!events.some(e=>(e.axis||e.stop)&&Math.abs(e.at-s)<(e.axis?48:20)))events.push({s:s-6,at:s,stop:true});
  }
  for(const c of street.crossings??[]){
   const s=near(...c.point,q=>q.e.r.id===c.roadId,9);
   if(s!=null)events.push({s:s-6,at:s,crossing:true})
  }
  events.sort((a,b)=>a.s-b.s);
  for(const e of events){e.s=Math.max(0,e.s);if(e.crossing||e.turn){
   for(const q of p)if(Math.abs(q.s-e.at)<7)q.limit=Math.min(q.limit,e.turn?3.8:5.36)
  }}
  // Back-propagate reductions so the car is already below the next limit.
  for(let i=p.length-2;i>=0;i--)p[i].limit=Math.min(p[i].limit,Math.sqrt(p[i+1].limit**2+4*(p[i+1].s-p[i].s)));
  result.push({p,loop,length,events});
 }
 return result;
}
export function sample(route,s,out={},hint){
 const p=route.p;let lo=0,hi=p.length-1;
 if(hint&&hint.i+1<p.length&&s>=p[hint.i].s){
  lo=hint.i;
  while(lo+2<p.length&&s>=p[lo+1].s)lo++;
  hi=lo+1
 }
 while(hi-lo>1){const i=(lo+hi)>>1;if(p[i].s>s)hi=i;else lo=i}
 if(hint)hint.i=lo;
 const a=p[lo],b=p[hi],t=Math.min(1,Math.max(0,(s-a.s)/(b.s-a.s||1)));
 const dx=a.dx+(b.dx-a.dx)*t,dz=a.dz+(b.dz-a.dz)*t,l=Math.hypot(dx,dz)||1;
 out.x=a.x+(b.x-a.x)*t;out.y=a.y+(b.y-a.y)*t;out.z=a.z+(b.z-a.z)*t;
 out.dx=dx/l;out.dz=dz/l;out.pitch=a.pitch+(b.pitch-a.pitch)*t;out.limit=Math.min(a.limit,b.limit);out.road=a.e.r.name;
 return out
}
