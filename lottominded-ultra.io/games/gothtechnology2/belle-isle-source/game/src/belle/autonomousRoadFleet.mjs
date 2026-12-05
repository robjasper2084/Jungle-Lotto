import {sample} from './carRoutes.mjs';

// Existing main perimeter lanes carry bicycle tracks. Use terrain-validated,
// explicitly paved pull-off bays on non-cycle island roads instead of putting
// stationary cars in a moving lane or the mapped bicycle corridor.
const PARKING_ROADS=new Set(['Casino Way','Strand Drive','Lakeside Drive','Sunset Drive','Riverbank Road','Fountain Drive','Picnic Way','Loiter Way','Muse Road','Vista Avenue','Central Avenue','Conservatory Drive']);
export const ISLAND_CHRYSLERS=8;
export const ISLAND_CADILLACS=2;
export const ISLAND_TRAFFIC_TOTAL=ISLAND_CHRYSLERS+ISLAND_CADILLACS;
// Keep the mainland, Jefferson approach and MacArthur Bridge out of
// the ambient island fleet, including route endpoints and intermediate turns.
export function insideIsland(x,z,outline){
 if(!Array.isArray(outline)||outline.length<3)return false;
 let inside=false;
 for(let i=0,j=outline.length-1;i<outline.length;j=i++){
  const a=outline[i],b=outline[j];
  if((a[1]>z)!==(b[1]>z)&&x<(b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0])inside=!inside;
 }
 return inside;
}
export function islandTrafficPaths(paths,outline){
 return paths.filter(path=>path.length>=160&&path.p?.length>2&&
  path.p.every(p=>insideIsland(p.x,p.z,outline)));
}
const priority=[{kind:'cadillac',x:515.56,z:1359.85},{kind:'hydraulic-cadillac',x:1332.88,z:1173.99}];
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const CHRYSLER_STYLES=['chrysler','chrysler-blue','chrysler-red','chrysler-gold','chrysler-black'];
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
export const parkEase=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};

function footprintClear(terrain,p,shift){
 if(!terrain)return true;
 const x=p.x-p.dz*shift,z=p.z+p.dx*shift;
 const y=terrain.height(x,z);
 if(!Number.isFinite(y))return false;
 for(const forward of [-3.2,-1.6,0,1.6,3.2])for(const side of [-1.25,0,1.25]){
  const px=x+p.dx*forward-p.dz*side,pz=z+p.dz*forward+p.dx*side;
  if(terrain.map?.island&&!insideIsland(px,pz,terrain.map.island))return false;
  if(!terrain.land(px,pz,y)||terrain.obstructed(px,pz,.12)||Math.abs(terrain.height(px,pz,y)-y)>.48)return false;
 }
 return true;
}
const pedestrianCell=(x,z)=>Math.floor(x/64)+'/'+Math.floor(z/64);
function pedestrianClear(lanes,q,shift){
 // Reserve the final 11 m stall clear of official footpaths, named park
 // paths, and dedicated cycleways, including their finite segment width.
 if(!lanes.size)return true;
 const x=q.x-q.dz*shift,z=q.z+q.dx*shift;
 for(const forward of [-5.8,-2.9,0,2.9,5.8]){
  const px=x+q.dx*forward,pz=z+q.dz*forward;
  for(const [ax,az,bx,bz,margin]of lanes.get(pedestrianCell(px,pz))??[]){
   if(Math.min(ax,bx)>px+margin||Math.max(ax,bx)<px-margin||
      Math.min(az,bz)>pz+margin||Math.max(az,bz)<pz-margin)continue;
   const dx=bx-ax,dz=bz-az,len=dx*dx+dz*dz;
   const t=len?clamp(((px-ax)*dx+(pz-az)*dz)/len,0,1):0;
   if(Math.hypot(px-ax-t*dx,pz-az-t*dz)<margin)return false;
  }
 }
 return true;
}
export function parkingBays(paths,terrain){
 const bays=[];
 // Index protected paths into 64 m cells once; do not scan the island's
 // hundreds of footways for every prospective parking bay.
 const pedestrians=new Map();
 for(const road of terrain?.map?.roads??[]){
  if(!road.foot&&road.name!=='Park path'&&road.highway!=='cycleway')continue;
  const radius=Math.max(2.45,(road.width??2.6)*.5+2.2);
  for(let i=1;i<road.points.length;i++){
   const [ax,az]=road.points[i-1],[bx,bz]=road.points[i];
   const seg=[ax,az,bx,bz,radius];
   for(let cx=Math.floor((Math.min(ax,bx)-radius)/64);cx<=Math.floor((Math.max(ax,bx)+radius)/64);cx++)
    for(let cz=Math.floor((Math.min(az,bz)-radius)/64);cz<=Math.floor((Math.max(az,bz)+radius)/64);cz++){
     const key=cx+'/'+cz,list=pedestrians.get(key)??[];list.push(seg);pedestrians.set(key,list);
    }
  }
 }
 for(const path of paths){
  if(path.length<125||!path.p?.length)continue;
  const points=path.p,usedSpans=new Set();
  // Evaluate sparsely over the entire route, retaining geographically distinct
  // bays while limiting startup terrain casts on slower iPads.
  for(let i=11;i<points.length-11;i+=9){
   const q=points[i],road=q.e?.r;
   if(!road||!PARKING_ROADS.has(road.name)||road.width<8.3||road.foot||road.bridge||road.cycleTrack)continue;
   if(q.s<37||path.length-q.s<37||usedSpans.has(Math.floor(q.s/90)))continue;
   if(path.events.some(e=>Math.abs(e.at-q.s)<29))continue;
   if(q.dx*points[i-7].dx+q.dz*points[i-7].dz<.975||q.dx*points[i+7].dx+q.dz*points[i+7].dz<.975)continue;
   // The bay center is outside the road edge; its entire approach gets a
   // dedicated paved pull-off, not a green shoulder or a cycle-lane bay.
   const shift=Math.max(5.35,road.width*.5+1.25);
   if(!footprintClear(terrain,q,shift)||!pedestrianClear(pedestrians,q,shift))continue;
   let approachClear=true;
   for(const back of [27,19,11,4]){
    const earlier=points.findLast(p=>p.s<=q.s-back);
    const approachShift=shift*parkEase((30-back)/30);
    if(!earlier||!footprintClear(terrain,earlier,approachShift)||
       !pedestrianClear(pedestrians,earlier,approachShift)){approachClear=false;break;}
   }
   if(!approachClear)continue;
   if(bays.some(b=>b.path===path&&Math.abs(b.s-q.s)<15))continue;
   bays.push({id:road.id+'/'+Math.round(q.s/6),road:road.name,path,s:q.s,shift,
    x:q.x-q.dz*shift,z:q.z+q.dx*shift,dx:q.dx,dz:q.dz});
   usedSpans.add(Math.floor(q.s/90));
   if(usedSpans.size>=5)break;
  }
 }
 return bays;
}
export function parkingPose(base,bay,portion,out={},direction=0){
 const t=clamp(portion,0,1),amount=bay.shift*parkEase(t);
 // During a 30 m approach/departure, tangent direction follows the curved
 // pull-off instead of sliding the car sideways with a road-aligned bonnet.
 // The eased path has zero lateral velocity at each end, so parking
 // straightens naturally and the original road heading is restored on exit.
 const lateralRate=direction*bay.shift*6*t*(1-t)/30;
 const dx=base.dx-base.dz*lateralRate,dz=base.dz+base.dx*lateralRate;
 const length=Math.hypot(dx,dz)||1;
 Object.assign(out,base,{x:base.x-base.dz*amount,z:base.z+base.dx*amount,
  dx:dx/length,dz:dz/length,parked:t>=.999});
 return out;
}
function findStart(path,bay,occupied){
 // Enter the traffic stream well before the chosen parking approach.
 for(let offset=65;offset>=24;offset-=7){
  const s=clamp(bay.s-offset,2,path.length-3),p=sample(path,s,{});
  if(occupied.every(v=>distance(v.pose,p)>12))return{s,pose:p};
 }
 return null;
}
export function seedAutonomousFleet(paths,vehicles,terrain){
 const bays=parkingBays(paths,terrain),used=[];
 for(const target of priority){
  const sorted=bays.filter(b=>!used.some(s=>distance(b,s)<18))
    .sort((a,b)=>(distance(a,target)+(used.some(s=>s.path===a.path)?300:0))-(distance(b,target)+(used.some(s=>s.path===b.path)?300:0)));
  let chosen,spawn;
  for(const bay of sorted){const trial=findStart(bay.path,bay,vehicles);if(trial){chosen=bay;spawn=trial;break;}}
  if(chosen&&spawn){
   const v={kind:target.kind,path:chosen.path,s:spawn.s,pose:spawn.pose,speed:0,spin:0,done:new Set(),parkBay:chosen,mode:'driving',featured:true};
   vehicles.push(v);used.push(chosen);
   continue;
  }
  // A missing valid parking bay must not prevent both Cadillacs from driving.
  // Such a car remains on-road; it will not fake a parked/trunk-open state.
  for(const path of paths.filter(p=>p.length>=160).sort((a,b)=>b.length-a.length)){
   const s=path.length*(target.kind==='cadillac'?.26:.58),pose=sample(path,s,{});
   if(vehicles.every(v=>distance(v.pose,pose)>13)){
    vehicles.push({kind:target.kind,path,s,pose,speed:0,spin:0,done:new Set(),mode:'driving',featured:true});
    break;
   }
  }
 }
 return {bays,featured:vehicles.filter(v=>v.featured).length,scheduled:vehicles.filter(v=>v.parkBay).length};
}
const anchors=[[320,1170],[850,1290],[1400,950],[1900,820],[2350,430],[2800,650],[3250,390],[3700,130]];
export function seedIslandChryslers(paths,vehicles,count=ISLAND_CHRYSLERS){
 for(let n=0;n<count;n++){
  const target=anchors[n%anchors.length];
  let selected;
  for(const path of paths){
   for(let part=1;part<=13;part++){
    const s=path.length*part/14,p=sample(path,s,{});
    if(vehicles.some(v=>distance(v.pose,p)<23))continue;
    const samePath=vehicles.filter(v=>v.path===path).length;
    const score=Math.hypot(p.x-target[0],p.z-target[1])+samePath*240+Math.max(0,260-path.length)*.6;
    if(!selected||score<selected.score)selected={path,s,pose:{...p},score};
   }
  }
  if(!selected)break;
  vehicles.push({kind:CHRYSLER_STYLES[n%CHRYSLER_STYLES.length],
   path:selected.path,s:selected.s,pose:selected.pose,speed:0,spin:0,done:new Set(),mode:'driving'});
 }
 return vehicles.filter(v=>!v.featured).length;
}
export function scheduleIslandParking(vehicles,bays,max=4){
 const reservations=vehicles.filter(v=>v.parkBay).map(v=>v.parkBay);
 let scheduled=0;
 for(const v of vehicles){
  if(v.featured||scheduled>=max)continue;
  const bay=bays.find(b=>b.path===v.path&&b.s-v.s>42&&
   reservations.every(s=>distance(b,s)>18));
  if(bay){v.parkBay=bay;reservations.push(bay);scheduled++;}
 }
 return scheduled;
}
export function trafficQueue(v,vehicles){
 let behind=0;
 for(const other of vehicles){
  if(other===v||other.mode==='parked'||other.mode==='predepart')continue;
  const x=other.pose.x-v.pose.x,z=other.pose.z-v.pose.z,forward=v.pose.dx*x+v.pose.dz*z;
  if(forward>=-42&&forward<=-7&&Math.abs(v.pose.dx*z-v.pose.dz*x)<4&&other.speed<1.8)behind++;
 }
 return behind;
}
