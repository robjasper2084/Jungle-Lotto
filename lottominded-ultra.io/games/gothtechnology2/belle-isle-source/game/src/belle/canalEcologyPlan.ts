import {inside,segment,ParkTerrain,type ParkMap,type Point,type Landmark} from './terrain.ts';
import type {CanalFloraSpecies} from './canalFloraModels.ts';
import {Ray,Vector3} from 'three';
import {buildShoreStrata,type ShoreStrataBuffers} from './shoreStrata.ts';
import {planLivingCanals} from './livingCanals.ts';

export type CanalEcologyPlant={species:CanalFloraSpecies;x:number;y:number;z:number;scale:number;yaw:number;tint:number;zoneId:string;waterId:string};
export type CanalEcologyZone={id:string;name:string;x:number;z:number;radius:number};
export type CanalEcologyMargin={ax:number;az:number;bx:number;bz:number;zoneId:string};
export type CanalEcologySightTarget={viewId:string;plantIndex:number;species:CanalFloraSpecies;x:number;y:number;z:number};
export type CanalEcologyPlan={version:1;seed:number;plants:CanalEcologyPlant[];zones:CanalEcologyZone[];margins:CanalEcologyMargin[];views:(Landmark&{heading:number;pitch:number})[];sightTargets:CanalEcologySightTarget[];envelopes:Record<CanalFloraSpecies,number>;productionAccepted:false;evidence:string};
type Terrain=Pick<ParkTerrain,'land'|'height'|'obstructed'|'bridge'>;
type Edge={a:Point;b:Point;minX:number;maxX:number;minZ:number;maxZ:number};
export const CANAL_FOLIAGE_BOTTOM:Readonly<Record<CanalFloraSpecies,number>>={'fragrant-water-lily':.018,'yellow-pond-lily':.019,'pickerelweed':.389,'broadleaf-arrowhead':.258};
export const canalFoliageY=(species:CanalFloraSpecies,scale:number,waterY=1.05)=>waterY+Math.max(0,CANAL_FOLIAGE_BOTTOM[species]*scale-.015);
const species:readonly CanalFloraSpecies[]=['fragrant-water-lily','yellow-pond-lily','pickerelweed','broadleaf-arrowhead'];
const round=(n:number)=>Math.round(n*1000)/1000;
const edges=(ring:Point[]):Edge[]=>ring.flatMap((a,i)=>{const b=ring[(i+1)%ring.length];return Math.hypot(b[0]-a[0],b[1]-a[1])>.001?[{a,b,minX:Math.min(a[0],b[0]),maxX:Math.max(a[0],b[0]),minZ:Math.min(a[1],b[1]),maxZ:Math.max(a[1],b[1])}]:[];});
const touches=(edge:Edge,x:number,z:number,r:number)=>x>=edge.minX-r&&x<=edge.maxX+r&&z>=edge.minZ-r&&z<=edge.maxZ+r&&segment(x,z,edge.a,edge.b).d<r;
type XYZ={x:number;y:number;z:number};

/** Queries the actual joined bank triangles. Map water polygons begin at the
 * dry lip; the rendered slope continues up to 2.4 m into that polygon. Clip
 * only the part above water for plant clearance: submerged roots may enter
 * the substrate, but the complete foliage disk cannot sit inside the bank. */
export function createCanalBankClearance(map:ParkMap,bank?:ShoreStrataBuffers){
 const {positions:raw,indices}=bank??buildShoreStrata(map);
 const positions=raw instanceof Float32Array?raw:new Float32Array(raw);
 // Store offsets into the same indexed triangles used for drawing. Read
 // candidates into scratch vectors instead of retaining a copy of every face.
 const cells=new Map<string,number[]>(),cellSize=24;
 const a=new Vector3(),b=new Vector3(),c=new Vector3(),source=[a,b,c];
 function readTriangle(i:number){
  a.fromArray(positions,indices[i]*3);
  b.fromArray(positions,indices[i+1]*3);
  c.fromArray(positions,indices[i+2]*3);
 }
 for(let i=0;i<indices.length;i+=3){
  readTriangle(i);
  const minX=Math.min(a.x,b.x,c.x),maxX=Math.max(a.x,b.x,c.x),minZ=Math.min(a.z,b.z,c.z),maxZ=Math.max(a.z,b.z,c.z);
  for(let x=Math.floor(minX/cellSize);x<=Math.floor(maxX/cellSize);x++)for(let z=Math.floor(minZ/cellSize);z<=Math.floor(maxZ/cellSize);z++){
   const key=x+','+z;let list=cells.get(key);if(!list){list=[];cells.set(key,list);}list.push(i);
  }
 }
 function nearby(minX:number,maxX:number,minZ:number,maxZ:number){
  const found=new Set<number>();for(let x=Math.floor(minX/cellSize);x<=Math.floor(maxX/cellSize);x++)for(let z=Math.floor(minZ/cellSize);z<=Math.floor(maxZ/cellSize);z++)for(const i of cells.get(x+','+z)??[])found.add(i);return found;
 }
 const ray=new Ray(),origin=new Vector3(),end=new Vector3(),hit=new Vector3();
 return {triangles:indices.length/3,foliageOpen(x:number,z:number,radius:number,foliageY=1.05){
  const r=radius+.05;for(const i of nearby(x-r,x+r,z-r,z+r)){
   readTriangle(i);if(Math.max(a.y,b.y,c.y)<foliageY)continue;
   const above:Point[]=[];
   for(let j=0;j<3;j++){
    const p=source[j],q=source[(j+1)%3],pAbove=p.y>=foliageY,qAbove=q.y>=foliageY;
    if(pAbove)above.push([p.x,p.z]);
    if(pAbove!==qAbove){const ratio=(foliageY-p.y)/(q.y-p.y);above.push([p.x+(q.x-p.x)*ratio,p.z+(q.z-p.z)*ratio]);}
   }
   if(above.length>=3&&(inside(x,z,above)||edges(above).some(e=>touches(e,x,z,r))))return false;
  }return true;
 },lineOfSight(from:XYZ,to:XYZ){
  origin.set(from.x,from.y,from.z);end.set(to.x,to.y,to.z);const length=origin.distanceTo(end);if(length<.001)return true;ray.set(origin,end.sub(origin).normalize());
  for(const i of nearby(Math.min(from.x,to.x),Math.max(from.x,to.x),Math.min(from.z,to.z),Math.max(from.z,to.z))){readTriangle(i);if(ray.intersectTriangle(a,b,c,false,hit)&&origin.distanceTo(hit)<length-.015)return false;}return true;
 }};
}

/** Whole plant disks must fit in a single mapped water polygon, including every
 * hole and dry island. These conservative build-time checks also preserve the
 * central navigation band and all source road, bridge and marker clearances. */
export function createCanalEcologyClearance(map:ParkMap,terrain:Terrain,buffers?:ShoreStrataBuffers){
 const bank=createCanalBankClearance(map,buffers);
 const water=map.water.map(w=>({w,edges:[...edges(w.points),...w.holes.flatMap(edges)]}));
 const dryEdges=[map.mainland,map.island,...(map.outerIslets??[]).map(i=>i.points)].flatMap(edges);
 // A plant tests only segments capable of reaching its cell. Keep the
 // same segment distance test and the full list for unusually large plants.
 const roads:(Edge&{width:number})[]=[];
 for(const r of map.roads)for(let i=1;i<r.points.length;i++){
  const a=r.points[i-1],b=r.points[i];
  if(Math.hypot(b[0]-a[0],b[1]-a[1])>.001)
   roads.push({a,b,width:r.width,minX:Math.min(a[0],b[0]),maxX:Math.max(a[0],b[0]),minZ:Math.min(a[1],b[1]),maxZ:Math.max(a[1],b[1])});
 }
 const cells=new Map<string,typeof roads>(),cell=(x:number)=>Math.floor(x/64);
 for(const e of roads){
  const pad=e.width*.5+4.001;
  const x0=cell(e.minX-pad),x1=cell(e.maxX+pad),z0=cell(e.minZ-pad),z1=cell(e.maxZ+pad);
  if(![x0,x1,z0,z1].every(Number.isSafeInteger)||(x1-x0+1)*(z1-z0+1)>4096){cells.clear();break;}
  for(let x=x0;x<=x1;x++)for(let z=z0;z<=z1;z++){
   const key=x+','+z;
   let group=cells.get(key);if(!group)cells.set(key,group=[]);
   group.push(e);
  }
 }
 const channels=(map.waterwayRoutes??[]).flatMap(r=>r.points.slice(1).map((b,i)=>({a:r.points[i],b,halfWidth:Math.max(1.8,Math.min(3,r.width*.24))})));
 const markers=[...map.pois,...map.landmarks].filter(p=>/marker|buoy|portage|launch|navigation/i.test(p.name??''));
 function wet(x:number,z:number,radius:number,foliageY=1.05){
  if(![x,z,radius,foliageY].every(Number.isFinite)||radius<=0||terrain.land(x,z,.2)||(map.outerIslets??[]).some(i=>inside(x,z,i.points))||terrain.bridge(x,z).active||terrain.obstructed(x,z,radius+.25))return undefined;
  const w=water.find(p=>inside(x,z,p.w.points)&&!p.w.holes.some(h=>inside(x,z,h))&&!p.edges.some(e=>touches(e,x,z,radius+.12)));
  if(!w||dryEdges.some(e=>touches(e,x,z,radius+.12)))return undefined;
  if(!bank.foliageOpen(x,z,radius,foliageY))return undefined;
  const candidates=radius<=3&&cells.size?cells.get(cell(x)+','+cell(z)):roads;
  if(candidates?.some(e=>touches(e,x,z,radius+e.width*.5+1)))return undefined;
  if(channels.some(e=>segment(x,z,e.a,e.b).d<e.halfWidth+radius+.35))return undefined;
  if(markers.some(p=>Math.hypot(p.x-x,p.z-z)<radius+(p.radius??.5)+5))return undefined;
  return w.w.id;
 }
 function view(x:number,z:number){
  if(!terrain.land(x,z)||terrain.bridge(x,z).active||terrain.obstructed(x,z,1.5))return false;
  if([...water.flatMap(w=>w.edges),...dryEdges].some(e=>touches(e,x,z,1.65)))return false;
  return !markers.some(p=>Math.hypot(p.x-x,p.z-z)<(p.radius??.5)+3);
 }
 function lineOfSight(from:XYZ,to:XYZ){
  if(!bank.lineOfSight(from,to))return false;
  const length=Math.hypot(to.x-from.x,to.z-from.z),steps=Math.max(1,Math.ceil(length/.10));
  for(let i=1;i<steps;i++){const t=i/steps,x=from.x+(to.x-from.x)*t,z=from.z+(to.z-from.z)*t,y=from.y+(to.y-from.y)*t;if(terrain.land(x,z,.2)&&y<terrain.height(x,z)+.04)return false;}
  return true;
 }
 return {wet,view,lineOfSight,bank};
}


/** The regular first-person photo view is offset 0.68 m to the right of the
 * walking origin. Test that real eye as well as the centred walking camera. */
export function canalPhotoEye(view:{x:number;z:number;heading:number},terrain:Pick<ParkTerrain,'height'>,shoulder=true):XYZ{
 return {x:view.x+(shoulder?.68*Math.cos(view.heading):0),y:terrain.height(view.x,view.z)+1.55,z:view.z-(shoulder?.68*Math.sin(view.heading):0)};
}
export function canalPhotoFramed(view:{heading:number;pitch:number},eye:XYZ,target:XYZ){
 const x=target.x-eye.x,y=target.y-eye.y,z=target.z-eye.z,sh=Math.sin(view.heading),ch=Math.cos(view.heading),sp=Math.sin(view.pitch),cp=Math.cos(view.pitch);
 const depth=x*sh*cp-y*sp+z*ch*cp;if(depth<=0)return false;
 // Inside the actual 35 mm photo frustum (37.85 degrees vertical at 1.6
 // aspect), leaving room around the plant silhouette rather than its centre.
 return Math.abs(x*ch-z*sh)<depth*.44&&Math.abs(x*sh*sp+y*cp+z*ch*sp)<depth*.27;
}
function selectCanalViews(plan:CanalEcologyPlan,map:ParkMap,terrain:ParkTerrain,clearance:ReturnType<typeof createCanalEcologyClearance>){
 const reeds=planLivingCanals(map,terrain).reeds;
 const visiblePastReeds=(eye:XYZ,target:XYZ)=>!reeds.some(r=>{const p=segment(r.x,r.z,[eye.x,eye.z],[target.x,target.z]),y=eye.y+(target.y-eye.y)*p.t;return p.t>0&&p.t<1&&p.d<r.scale*.40+.06&&y>=r.y&&y<=r.y+r.scale*1.50;});
 const heights:Record<CanalFloraSpecies,number>={'fragrant-water-lily':.065,'yellow-pond-lily':.17,pickerelweed:.83,'broadleaf-arrowhead':.68};
 for(const zone of plan.zones){
  const view=plan.views.find(v=>v.id===zone.id)!;
  const plants=plan.plants.map((p,index)=>({p,index,target:{x:p.x,y:p.y+heights[p.species]*p.scale,z:p.z}})).filter(p=>p.p.zoneId===zone.id);
  let best:{x:number;z:number;heading:number;pitch:number;score:number;targets:typeof plants}|undefined;
  for(const water of map.water)for(const ring of [water.points,...water.holes])for(const e of edges(ring)){
   if(segment(zone.x,zone.z,e.a,e.b).d>zone.radius+5)continue;
   const dx=e.b[0]-e.a[0],dz=e.b[1]-e.a[1],len=Math.hypot(dx,dz);
   for(let along=.4;along<len;along+=1.2){
    const bx=e.a[0]+dx*along/len,bz=e.a[1]+dz*along/len;if(Math.hypot(bx-zone.x,bz-zone.z)>zone.radius+5)continue;
    for(const side of [-1,1]){
     const x=round(bx-dz/len*side*1.85),z=round(bz+dx/len*side*1.85);
     if(!clearance.view(x,z)||reeds.some(r=>Math.hypot(r.x-x,r.z-z)<r.scale*.4+.75))continue;
     const near=plants.filter(p=>{const d=Math.hypot(p.p.x-x,p.p.z-z);return d>=2.5&&d<=10;}).sort((a,b)=>Math.hypot(a.p.x-x,a.p.z-z)-Math.hypot(b.p.x-x,b.p.z-z));
     if(near.length<2)continue;
     const aims=species.flatMap(s=>{const p=near.find(p=>p.p.species===s);return p?[p.target]:[];});
     aims.push({x:near.reduce((a,p)=>a+p.target.x,0)/near.length,y:near.reduce((a,p)=>a+p.target.y,0)/near.length,z:near.reduce((a,p)=>a+p.target.z,0)/near.length});
     for(const aim of aims){
      let heading=Math.atan2(aim.x-x,aim.z-z);for(let i=0;i<2;i++)heading=Math.atan2(aim.x-x-.68*Math.cos(heading),aim.z-z+.68*Math.sin(heading));
      const candidate={x,z,heading,pitch:0},eye=canalPhotoEye(candidate,terrain),centre=canalPhotoEye(candidate,terrain,false);
      const unblocked=near.filter(p=>visiblePastReeds(eye,p.target)&&clearance.lineOfSight(eye,p.target)&&clearance.lineOfSight(centre,p.target));
      for(const pitch of [.42,.48,.54]){
       candidate.pitch=pitch;const targets=unblocked.filter(p=>canalPhotoFramed(candidate,eye,p.target)),variety=new Set(targets.map(p=>p.p.species)).size;
       const floating=targets.filter(p=>p.p.species==='fragrant-water-lily'||p.p.species==='yellow-pond-lily').length;
       const score=variety*1000+Math.min(targets.length,10)*20+Math.min(floating,5)*8-Math.hypot(aim.x-x,aim.z-z)-Math.abs(pitch-.48)*10;
       if(!best||score>best.score)best={x,z,heading,pitch,score,targets};
      }
     }
    }
   }
  }
  if(!best||new Set(best.targets.map(p=>p.p.species)).size<2)throw Error('No unobscured native canal photo view: '+zone.name);
  Object.assign(view,{x:best.x,z:best.z,heading:best.heading,pitch:best.pitch});
  for(const s of species){const target=best.targets.find(p=>p.p.species===s);if(target)plan.sightTargets.push({viewId:view.id,plantIndex:target.index,species:s,...target.target});}
 }
}

/** Deterministic artistic summer planting in three canal margins. Water depth,
 * low-current pockets and individual species positions are habitat hypotheses,
 * never a field survey. Existing lake pads are outside these chosen zones. */
export function makeCanalEcologyPlan(map:ParkMap,envelopes:Record<CanalFloraSpecies,number>):CanalEcologyPlan{
 for(const s of species)if(!Number.isFinite(envelopes[s])||envelopes[s]<=0||envelopes[s]>2)throw Error('Invalid canal flora envelope '+s);
 const terrain=new ParkTerrain(map,true),clearance=createCanalEcologyClearance(map,terrain),seed0=1162026;
 let seed=seed0;const rand=()=>{seed=Math.imul(seed,1664525)+1013904223|0;return(seed>>>0)/4294967296;};
 const plan:CanalEcologyPlan={version:1,seed:seed0,plants:[],zones:[],margins:[],views:[],sightTargets:[],envelopes,productionAccepted:false,
  evidence:'Native-species artistic reconstruction limited to Loop, Nashua and Sylvan canal margins. Complete foliage envelopes respect mapped water and the actual above-water bank triangles, islands, paths, bridge spans, markers and navigation corridors. Guide sight lines include the normal photo-camera shoulder offset. Species, low-current habitat and shallow-bed depth are authored hypotheses, not measured botanical or hydrological survey data.'};
 const bankEdges=map.water.flatMap(w=>[w.points,...w.holes].flatMap(r=>edges(r).map(edge=>({...edge,water:w}))));
 for(const name of ['Loop Canal','Nashua Canal','Sylvan Canal']){
  const poi=map.pois.find(p=>p.name===name);if(!poi)continue;
  const nearby=bankEdges.filter(e=>segment(poi.x,poi.z,e.a,e.b).d<180);
  const viewCandidates:{x:number;z:number;target:Point;score:number}[]=[];
  for(const road of map.roads.filter(r=>r.foot&&!r.bridge))for(let i=1;i<road.points.length;i++){
   const a=road.points[i-1],b=road.points[i],len=Math.hypot(b[0]-a[0],b[1]-a[1]);
   if(Math.min(Math.hypot(a[0]-poi.x,a[1]-poi.z),Math.hypot(b[0]-poi.x,b[1]-poi.z))>230)continue;
   for(let d=1;d<len;d+=4){
    const x=a[0]+(b[0]-a[0])*d/len,z=a[1]+(b[1]-a[1])*d/len;if(!clearance.view(x,z))continue;
    let nearest:{edge:typeof nearby[number];d:number;t:number}|undefined;
    for(const edge of nearby){const hit=segment(x,z,edge.a,edge.b);if(!nearest||hit.d<nearest.d)nearest={edge,...hit};}
    if(!nearest||nearest.d<2||nearest.d>18)continue;
    const e=nearest.edge,dx=e.b[0]-e.a[0],dz=e.b[1]-e.a[1],l=Math.hypot(dx,dz),bx=e.a[0]+dx*nearest.t,bz=e.a[1]+dz*nearest.t;
    for(const sign of [-1,1]){
     const target:Point=[bx+dz/l*sign*1.3,bz-dx/l*sign*1.3];
     if(!inside(...target,e.water.points)||e.water.holes.some(h=>inside(...target,h)))continue;
     viewCandidates.push({x:round(x),z:round(z),target,score:Math.hypot(x-poi.x,z-poi.z)+nearest.d*2});break;
    }
   }
  }
  // A source trail can be sparse. A clear, dry bank remains a normal walking
  // destination; the renderer is never teleported through a water surface.
  if(!viewCandidates.length)for(const e of nearby){
   const dx=e.b[0]-e.a[0],dz=e.b[1]-e.a[1],l=Math.hypot(dx,dz);if(l<3)continue;
   const bx=(e.a[0]+e.b[0])*.5,bz=(e.a[1]+e.b[1])*.5;
   for(const sign of [-1,1]){
    const target:Point=[bx+dz/l*sign*1.3,bz-dx/l*sign*1.3],x=round(bx-dz/l*sign*4),z=round(bz+dx/l*sign*4);
    if(!clearance.view(x,z)||!inside(...target,e.water.points)||e.water.holes.some(h=>inside(...target,h)))continue;
    viewCandidates.push({x,z,target,score:Math.hypot(x-poi.x,z-poi.z)});
   }
  }
  viewCandidates.sort((a,b)=>a.score-b.score||a.x-b.x||a.z-b.z);
  const visit=viewCandidates[0];if(!visit)throw Error('No safe native canal view: '+name);
  const id='ecology-'+name.toLowerCase().replaceAll(' ','-'),zone={id,name,x:round(visit.target[0]),z:round(visit.target[1]),radius:76};plan.zones.push(zone);
  plan.views.push({id,name:name+' · native aquatic plants',kind:'landscape',x:visit.x,z:visit.z,heading:Math.atan2(visit.target[0]-visit.x,visit.target[1]-visit.z),pitch:.32,
   description:'Native floating leaves and flowering wetland plants arranged along the mapped canal margin. Individual plants and shallow-water appearance are an artistic reconstruction.'});
  let planted=0;
  const selectedEdges=nearby.filter(e=>segment(zone.x,zone.z,e.a,e.b).d<zone.radius).sort((a,b)=>segment(zone.x,zone.z,a.a,a.b).d-segment(zone.x,zone.z,b.a,b.b).d);
  for(const e of selectedEdges){
   const dx=e.b[0]-e.a[0],dz=e.b[1]-e.a[1],len=Math.hypot(dx,dz);if(len<.5)continue;
   let used=false;
   for(let d=.5;d<len&&planted<240;d+=1.35+rand()*1.25){
    const bx=e.a[0]+dx*d/len,bz=e.a[1]+dz*d/len;if(Math.hypot(bx-zone.x,bz-zone.z)>zone.radius)continue;
    for(const side of [-1,1]){
     const sx=dz/len*side,sz=-dx/len*side;
     if(!inside(bx+sx*.35,bz+sz*.35,e.water.points)||e.water.holes.some(h=>inside(bx+sx*.35,bz+sz*.35,h)))continue;
     const chosen=species[Math.floor(rand()*species.length)],scale=round(.8+rand()*.28),radius=envelopes[chosen]*scale;
     const floating=chosen==='fragrant-water-lily'||chosen==='yellow-pond-lily';
     const offset=radius+.3+rand()*(floating?1.25:.55);let x=0,z=0,waterId:string|undefined;
     // Seek an actual open margin beyond the rendered bank. If that footprint
     // reaches the protected channel before it clears the bank, leave it empty.
     for(let d=offset;d<=4.2;d+=.16){x=round(bx+sx*d);z=round(bz+sz*d);waterId=clearance.wet(x,z,radius,canalFoliageY(chosen,scale));if(waterId)break;}
     if(!waterId)continue;
     if(plan.plants.some(p=>Math.hypot(p.x-x,p.z-z)<Math.max(.5,(envelopes[p.species]*p.scale+radius)*.75)))continue;
     plan.plants.push({species:chosen,x,y:1.05,z,scale,yaw:round(rand()*Math.PI*2),tint:round(.91+rand()*.13),zoneId:id,waterId});planted++;used=true;
    }
   }
   if(used&&plan.margins.filter(p=>p.zoneId===id).length<12)plan.margins.push({ax:round(e.a[0]),az:round(e.a[1]),bx:round(e.b[0]),bz:round(e.b[1]),zoneId:id});
  }
  // Narrow canals have isolated pad-sized pockets between the true bank toe
  // and the protected channel. A fine, bounded second pass finds those small
  // eligible pockets without shrinking a model or changing navigation widths.
  const floatingSpecies=species.slice(0,2),floatingCount=(s:CanalFloraSpecies)=>plan.plants.filter(p=>p.zoneId===id&&p.species===s).length;
  if(floatingSpecies.some(s=>floatingCount(s)<2)){
   const pockets:{x:number;z:number;species:CanalFloraSpecies;waterId:string;score:number;edge:typeof selectedEdges[number]}[]=[];
   for(const e of selectedEdges){
    const dx=e.b[0]-e.a[0],dz=e.b[1]-e.a[1],len=Math.hypot(dx,dz);
    for(let along=.2;along<len;along+=.4){
     const bx=e.a[0]+dx*along/len,bz=e.a[1]+dz*along/len;if(Math.hypot(bx-zone.x,bz-zone.z)>zone.radius)continue;
     for(const side of [-1,1])for(const s of floatingSpecies){
      if(floatingCount(s)>=2)continue;const scale=.84,radius=envelopes[s]*scale;
      for(let offset=.6;offset<=3.4;offset+=.06){
       const x=round(bx+dz/len*side*offset),z=round(bz-dx/len*side*offset),waterId=clearance.wet(x,z,radius,canalFoliageY(s,scale));if(!waterId)continue;
       const nearby=plan.plants.filter(p=>p.zoneId===id&&Math.hypot(x-p.x,z-p.z)<8),variety=new Set(nearby.map(p=>p.species)).size;
       pockets.push({x,z,species:s,waterId,score:variety*100+nearby.length*4-Math.hypot(x-zone.x,z-zone.z)*.02,edge:e});break;
      }
     }
    }
   }
   pockets.sort((a,b)=>b.score-a.score||a.x-b.x||a.z-b.z||a.species.localeCompare(b.species));
   for(const p of pockets){
    if(floatingCount(p.species)>=2||planted>=240)continue;const scale=.84,radius=envelopes[p.species]*scale;
    if(plan.plants.some(q=>Math.hypot(q.x-p.x,q.z-p.z)<Math.max(.5,(envelopes[q.species]*q.scale+radius)*.75)))continue;
    plan.plants.push({species:p.species,x:p.x,y:1.05,z:p.z,scale,yaw:round(rand()*Math.PI*2),tint:round(.91+rand()*.13),zoneId:id,waterId:p.waterId});planted++;
   }
  }
  if(planted<4)throw Error('Insufficient safe native canal planting: '+name+' ('+planted+' complete foliage envelopes)');
 }
 selectCanalViews(plan,map,terrain,clearance);
 return plan;
}
