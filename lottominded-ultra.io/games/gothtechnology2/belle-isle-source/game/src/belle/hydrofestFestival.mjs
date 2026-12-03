// Provisional festival placements for the mapped Detroit preview, NOT historic locations.
import {DETROIT_CANDIDATE} from './hydrofestDetroitCourse.mjs';
const specs=Object.freeze([
 ['main-grandstand-west','stand',1,-540,12,32],
 ['main-grandstand-east','stand',1,420,12,32],
 ['island-grandstand-west','stand',-1,-420,12,32],
 ['island-grandstand-east','stand',-1,500,12,32],
 ['team-pavilion-west','pit',1,-200,14,20],
 ['team-pavilion-east','pit',1,20,14,20],
 ['service-gantry','gantry',1,170,10,14],
 ['race-control','control',1,-340,8,10]
].map(Object.freeze));
const margin=3;
function insideFestival(p,ring){
 let c=false;for(let i=0,j=ring.length-1;i<ring.length;j=i++){const a=ring[i],b=ring[j];if((a[1]>p.z)!==(b[1]>p.z)&&p.x<(b[0]-a[0])*(p.z-a[1])/(b[1]-a[1])+a[0])c=!c;}return c;
}
function festivalSeg(p,a,b){const dx=b[0]-a[0],dz=b[1]-a[1],l=dx*dx+dz*dz,t=l?Math.max(0,Math.min(1,((p.x-a[0])*dx+(p.z-a[1])*dz)/l)):0;return Math.hypot(p.x-a[0]-t*dx,p.z-a[1]-t*dz);}
const ringValid=r=>Array.isArray(r)&&r.length>=3&&r.every(p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite));
function festivalRing(r){if(!ringValid(r))throw Error('Invalid festival map ring');return {r,x0:Math.min(...r.map(p=>p[0])),x1:Math.max(...r.map(p=>p[0])),z0:Math.min(...r.map(p=>p[1])),z1:Math.max(...r.map(p=>p[1]))};}
function nearRing(p,r,limit){return p.x>=r.x0-limit&&p.x<=r.x1+limit&&p.z>=r.z0-limit&&p.z<=r.z1+limit;}
function ringDistance(p,r){let d=Infinity;for(let i=0;i<r.length;i++)d=Math.min(d,festivalSeg(p,r[i],r[(i+1)%r.length]));return d;}
function festivalMap(map){
 if(!map||map.axes!=='x east, y up, z south; metres; river 0 m, island 2 m'||JSON.stringify(map.origin)!=='[-83.00175,42.3468]'||!Array.isArray(map.water)||!Array.isArray(map.buildings)||!Array.isArray(map.roads))throw Error('Festival requires mapped land, water, buildings and roads');
 const banks={1:festivalRing(map.mainland),'-1':festivalRing(map.island)};
 const blocks=[...map.buildings,...map.water].map(o=>festivalRing(o.points));
 const roads=[];
 for(const road of map.roads){
  if(!Array.isArray(road.points)||!road.points.every(p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite))||!Number.isFinite(road.width)||road.width<=0)throw Error('Invalid festival road geometry');
  for(let i=1;i<road.points.length;i++){const a=road.points[i-1],b=road.points[i],w=road.width/2;roads.push({a,b,w,x0:Math.min(a[0],b[0])-w,x1:Math.max(a[0],b[0])+w,z0:Math.min(a[1],b[1])-w,z1:Math.max(a[1],b[1])+w});}
 }
 return {banks,blocks,roads};
}
function validFestivalSite(geo,course,site,placed){
 const radius=Math.hypot(site.depth,site.length)/2,clear=radius+margin,p={x:site.x,z:site.z},bank=geo.banks[site.side];
 if(!insideFestival(p,bank.r))return false;
 const shore=ringDistance(p,bank.r);
 if(shore<clear||shore>125)return false;
 // Whole footprint disk (not only its centre) must remain off all obstacles.
 if(geo.blocks.some(r=>nearRing(p,r,clear)&&(insideFestival(p,r.r)||ringDistance(p,r.r)<clear)))return false;
 if(geo.roads.some(r=>nearRing(p,r,clear)&&festivalSeg(p,r.a,r.b)<clear+r.w))return false;
 const q=course.toLocal(p),nearest=Math.hypot(q.x,q.z-Math.max(-course.straightM/2,Math.min(course.straightM/2,q.z)));
 if(nearest-course.radiusM-course.widthM/2<clear+15)return false;
 if(placed.some(s=>Math.hypot(s.x-p.x,s.z-p.z)<Math.hypot(s.depth,s.length)/2+clear+3))return false;
 return true;
}
export function festivalSiteAllowed(map,course,site,placed=[]){return validFestivalSite(festivalMap(map),course,site,placed);}
export function planHydrofestFestival(map,course=DETROIT_CANDIDATE){
 if(course.synthetic)return Object.freeze({sites:Object.freeze([]),omitted:Object.freeze([]),spectators:0,crew:0});
 const geo=festivalMap(map),sites=[],omitted=[];
 for(const [id,kind,side,z0,depth,length] of specs){
  let best=null,bestScore=Infinity;
  const start=course.radiusM+course.widthM/2+Math.hypot(depth,length)/2+20;
  for(let dz=0;dz<=180;dz+=20)for(const sign of dz===0?[1]:[-1,1]){
   const z=z0+sign*dz;if(Math.abs(z)>course.straightM/2-30)continue;
   for(let x=start;x<=1100;x+=8){
    const p=course.toWorld(side*x,z),score=x+dz*1.8;
    if(score>=bestScore)break;
    const candidate={id,kind,side,depth,length,x:p.x,z:p.z,heading:course.heading,localX:side*x,localZ:z};
    if(validFestivalSite(geo,course,candidate,sites)){best=candidate;bestScore=score;break;}
   }
  }
  if(best)sites.push(Object.freeze(best));else omitted.push(id);
 }
 return Object.freeze({sites:Object.freeze(sites),omitted:Object.freeze(omitted),spectators:sites.filter(s=>s.kind==='stand').length*80,crew:sites.filter(s=>s.kind==='pit').length*8});
}
