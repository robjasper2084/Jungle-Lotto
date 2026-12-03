import {districts} from './detroitGround.ts';
import {inside,segment,ParkTerrain,type ParkMap,type Point,type Landmark} from './terrain.ts';
import {JEFFERSON_SIGNAL_INVENTORY,projectJeffersonSignal} from './jeffersonSignalPlan.ts';
import {planJeffersonBuildings} from './jeffersonBuildings.ts';
import {selectJeffersonTravelView} from './jeffersonTravel.ts';
import sidewalkData from './jeffersonSidewalks.json' with {type:'json'};
import type {Plant} from './naturePlan.ts';
import type {JeffersonFloraSpecies} from './jeffersonFloraModels.ts';
import {cherryTreeSite,replacedByCherry} from './treeGrounding.ts';
import {clockLocal,floralClock} from './activitiesPlan.ts';

export type EcologyPlant={species:JeffersonFloraSpecies;x:number;y:number;z:number;scale:number;yaw:number;tint:number;habitat:'street-grove'|'river-margin'|'sunny-verge'|'island-grove';replacement?:string;groveId?:string};
export type EcologyView=Landmark&{heading:number;pitch:number};
export type EcologyFaunaSite={id:string;species:'heron'|'blackbird'|'bass'|'perch';x:number;z:number;radius:number;waterY?:number;perchHeight?:number};
export type EcologyShallow={id:string;x:number;z:number;radius:number;waterY:number};
export type IslandEcologyGrove={id:string;name:string;sourceIds:string[];trees:number;replacements:number;additions:number};
export type JeffersonEcologyPlan={version:1;seed:number;plants:EcologyPlant[];replacedTrees:string[];fauna:EcologyFaunaSite[];shallows:EcologyShallow[];views:EcologyView[];islandGroves:IslandEcologyGrove[];envelopes:Record<JeffersonFloraSpecies,number>;evidence:string;productionAccepted:false};
export const ecologyTreeKey=(p:{x:number;z:number})=>p.x.toFixed(3)+','+p.z.toFixed(3);
type Ring={points:Point[];minX:number;maxX:number;minZ:number;maxZ:number};
const round=(v:number)=>Math.round(v*1000)/1000;
function ring(points:readonly (readonly number[])[]):Ring{
 const p=points.map(v=>[v[0],v[1]] as Point);
 return{points:p,minX:Math.min(...p.map(v=>v[0])),maxX:Math.max(...p.map(v=>v[0])),minZ:Math.min(...p.map(v=>v[1])),maxZ:Math.max(...p.map(v=>v[1]))};
}
function nearRing(r:Ring,x:number,z:number,radius:number){
 if(x<r.minX-radius||x>r.maxX+radius||z<r.minZ-radius||z>r.maxZ+radius)return false;
 return inside(x,z,r.points)||r.points.some((a,i)=>segment(x,z,a,r.points[(i+1)%r.points.length]).d<radius);
}
type RoadSegment={a:Point;b:Point;width:number;minX:number;maxX:number;minZ:number;maxZ:number};
/** A full foliage envelope is excluded, not just a trunk or the central walk band.
 * This is an artistic planting policy over the game map, not a field survey. */
export function createEcologyClearance(map:ParkMap,terrain:ParkTerrain){
 const roads=[...map.roads,...districts.roads];
 const roadSegments:RoadSegment[]=roads.flatMap(r=>r.points.slice(1).map((b,i)=>({a:r.points[i],b,width:r.width,
  minX:Math.min(r.points[i][0],b[0]),maxX:Math.max(r.points[i][0],b[0]),minZ:Math.min(r.points[i][1],b[1]),maxZ:Math.max(r.points[i][1],b[1])})));
 const buildings=[...map.buildings,...districts.buildings].map(b=>ring(b.points));
 const paved=sidewalkData.surfaces.map(s=>ring(s.outer));
 const walking:RoadSegment[]=sidewalkData.walkingCorridors.flatMap(path=>path.points.slice(1).map((b,i)=>({
  a:path.points[i] as Point,b:b as Point,width:path.widthM,
  minX:Math.min(path.points[i][0],b[0]),maxX:Math.max(path.points[i][0],b[0]),
  minZ:Math.min(path.points[i][1],b[1]),maxZ:Math.max(path.points[i][1],b[1]),
 })));
 const excluded=map.areas.filter(a=>['pitch','track','pedestrian','playground','golf_course','swimming_pool','outdoor_seating','fitness_station','beach','marina','parking','parking_space'].includes(a.kind)).map(a=>ring(a.points));
 const shores=[map.mainland,map.island,...map.water.flatMap(w=>[w.points,...w.holes]),...(map.outerIslets??[]).map(i=>i.points),...(map.landPolygons??[]).flat(),...districts.water].map(ring);
 const junctions=JEFFERSON_SIGNAL_INVENTORY.map(s=>projectJeffersonSignal(s.longitude,s.latitude));
 const plans=planJeffersonBuildings(map,(x,z)=>terrain.height(x,z));
 const sightlines=plans.flatMap(p=>{
  const v=selectJeffersonTravelView(terrain,'jefferson-'+p.profile.id,{plans});
  return v?[{a:[v.x,v.z] as Point,b:p.center}]:[];
 });
 function roadClear(x:number,z:number,radius:number){return !roadSegments.some(s=>{
  const r=radius+s.width/2+.6;
  return x>=s.minX-r&&x<=s.maxX+r&&z>=s.minZ-r&&z<=s.maxZ+r&&segment(x,z,s.a,s.b).d<r;
 });}
 function dryDisk(x:number,z:number,radius:number){
  if(!terrain.land(x,z)||terrain.bridge(x,z).active)return false;
  // Check every source boundary segment, including small holes that radial
  // samples alone could miss. The land predicate owns polygon unions.
  for(const s of shores){
   if(x<s.minX-radius||x>s.maxX+radius||z<s.minZ-radius||z>s.maxZ+radius)continue;
   if(s.points.some((a,i)=>segment(x,z,a,s.points[(i+1)%s.points.length]).d<radius))return false;
  }
  for(let i=0;i<12;i++){const a=i*Math.PI/6;if(!terrain.land(x+Math.cos(a)*radius,z+Math.sin(a)*radius))return false;}
  return true;
 }
 return {roadClear,dryDisk,clear(x:number,z:number,radius:number,tall=false){
  if(![x,z,radius].every(Number.isFinite)||radius<0||!dryDisk(x,z,radius+.35)||!roadClear(x,z,radius)||terrain.obstructed(x,z,radius+1))return false;
  if(buildings.some(b=>nearRing(b,x,z,radius+1.5))||paved.some(b=>nearRing(b,x,z,radius+.4))||excluded.some(b=>nearRing(b,x,z,radius+.5)))return false;
  // The walking inventory also contains independent paths and painted/unpainted
  // crossings which need not have a rendered sidewalk polygon.
  if(walking.some(s=>{
   const r=radius+s.width/2+.4;
   return x>=s.minX-r&&x<=s.maxX+r&&z>=s.minZ-r&&z<=s.maxZ+r&&segment(x,z,s.a,s.b).d<r;
  }))return false;
  if(junctions.some(p=>Math.hypot(p[0]-x,p[1]-z)<radius+(tall?22:15)))return false;
  if(tall&&sightlines.some(s=>segment(x,z,s.a,s.b).d<radius+2))return false;
  return true;
 }};
}

/** Executed by the explicit ecology builder. No GIS sampling during a ride. */
export function makeJeffersonEcologyPlan(map:ParkMap,originalTrees:readonly Plant[],envelopes:Record<JeffersonFloraSpecies,number>):JeffersonEcologyPlan{
 const terrain=new ParkTerrain(map,true),clearance=createEcologyClearance(map,terrain);
 let seed=813026;const random=()=>{seed=Math.imul(seed,1664525)+1013904223|0;return(seed>>>0)/4294967296;};
 const plan:JeffersonEcologyPlan={version:1,seed,plants:[],replacedTrees:[],fauna:[],shallows:[],views:[],islandGroves:[],envelopes,
  evidence:'Authored native-species planting over the committed Jefferson road, sidewalk, building and mainland shore map, plus distributed Belle Isle woodland and moist-bank groves identified by mapped habitat source IDs and the retained original tree field. Individual species, ages, soil moisture, fish shoals and wildlife counts are artistic habitat hypotheses, not a current botanical census or a bathymetric survey. Source references and original-model provenance are in research/geographic/jefferson-ecology/README.md.',productionAccepted:false};
 const roads=[...map.roads,...districts.roads].filter(r=>/Jefferson/.test(r.name)&&!('bridge'in r&&r.bridge));
 const nearCorridor=(x:number,z:number)=>roads.some(r=>r.points.some((b,i)=>i>0&&segment(x,z,r.points[i-1],b).d<68));
 const shoreDistance=(x:number,z:number)=>Math.min(...map.mainland.map((a,i)=>segment(x,z,a,map.mainland[(i+1)%map.mainland.length]).d));
 const trees:EcologyPlant[]=[];
 const planted=(species:JeffersonFloraSpecies,x:number,z:number,scale:number,habitat:EcologyPlant['habitat'],replacement?:string)=>{
  const p:EcologyPlant={species,x:round(x),z:round(z),y:round(terrain.height(x,z)),scale:round(scale),yaw:round(random()*Math.PI*2),tint:round(.9+random()*.18),habitat,...replacement?{replacement}:{}};
  const radius=envelopes[species]*p.scale,tall=species==='cottonwood'||species==='sycamore';
  if(!clearance.clear(p.x,p.z,radius,tall))return undefined;
  if(plan.views.some(v=>Math.hypot(v.x-p.x,v.z-p.z)<radius+2))return undefined;
  const kind=tall?'tree':species==='gray-dogwood'||species==='ninebark'?'shrub':'flower';
  if(plan.plants.some(q=>{
   const other=q.species==='cottonwood'||q.species==='sycamore'?'tree':q.species==='gray-dogwood'||q.species==='ninebark'?'shrub':'flower';
   const gap=kind===other?(kind==='tree'?9:kind==='shrub'?.95:.38):(kind==='tree'||other==='tree'?1.8:.65);
   return Math.hypot(q.x-p.x,q.z-p.z)<gap;
  }))return undefined;
  plan.plants.push(p);if(tall)trees.push(p);return p;
 };
 // Reserve shore views before planting. All circles stay outside actual land;
 // the small beds are authored visibility aids, not measured river shallows.
 for(let i=1;i<map.mainland.length&&plan.shallows.length<2;i++){
  const a=map.mainland[i-1],b=map.mainland[i],dx=b[0]-a[0],dz=b[1]-a[1],length=Math.hypot(dx,dz);
  if(length<25)continue;
  const x=(a[0]+b[0])/2,z=(a[1]+b[1])/2;
  if(x<150||x>360||z<0||z>180)continue;
  let nx=dz/length,nz=-dx/length;if(terrain.land(x+nx*2,z+nz*2)){nx=-nx;nz=-nz;}
  const sx=round(x+nx*5.1),sz=round(z+nz*5.1),radius=3.6;
  if(terrain.bridge(sx,sz).active||terrain.obstructed(sx,sz,radius+1))continue;
  if(Array.from({length:32},(_,k)=>k*Math.PI/16).some(q=>terrain.land(sx+Math.cos(q)*radius,sz+Math.sin(q)*radius)))continue;
  const vx=round(x-nx*2.8),vz=round(z-nz*2.8);
  if(!terrain.land(vx,vz)||terrain.obstructed(vx,vz,1.4)||terrain.bridge(vx,vz).active)continue;
  const id='ecology-jefferson-riverbank-'+plan.shallows.length;
  plan.shallows.push({id,x:sx,z:sz,radius,waterY:0});
  plan.views.push({id,name:plan.shallows.length===1?'Jefferson riverbank · native habitat':'Jefferson riverbank · sheltered shoal',x:vx,z:vz,kind:'landscape',heading:Math.atan2(sx-vx,sz-vz),pitch:.37,
   description:'Explore native riverbank plants and ambient wildlife. The species and habitat details are an artistic reconstruction within the mapped shoreline.'});
  plan.fauna.push({id:id+'-bass',species:'bass',x:sx,z:sz,radius:.8,waterY:0});
  for(let k=0;k<5;k++){const q=k*2.39996;plan.fauna.push({id:id+'-perch-'+k,species:'perch',x:round(sx+Math.sin(q)*1.1),z:round(sz+Math.cos(q)*1.1),radius:.55,waterY:0});}
  for(let k=0;k<2;k++){
   const bx=round(x-nx*5+dx/length*(k===0?-7:7)),bz=round(z-nz*5+dz/length*(k===0?-7:7));
   if(clearance.clear(bx,bz,1.25))plan.fauna.push({id:id+'-bird-'+k,species:k===0?'heron':'blackbird',x:bx,z:bz,radius:0});
  }
  // Moist bank colony set back above the edge, away from its walking route.
  for(let k=0;k<15;k++){
   const bx=x-nx*(7+random()*15)+dx/length*(random()-.5)*48,bz=z-nz*(7+random()*15)+dz/length*(random()-.5)*48;
   planted(k%2?'gray-dogwood':'ninebark',bx,bz,.65+random()*.3,'river-margin');
  }
 }
 // Replacing a generic authored arrival tree is optional and source-keyed.
 // A location that cannot contain the full new crown keeps its original tree.
 for(const old of originalTrees){
  if(old.x>580||old.z>500||inside(old.x,old.z,map.island)||!nearCorridor(old.x,old.z))continue;
  const species=random()<.55?'cottonwood':'sycamore',key=ecologyTreeKey(old);
  const p=planted(species,old.x,old.z,.68+random()*.18,'street-grove',key);
  if(p)plan.replacedTrees.push(key);
 }
 const originalRetained=originalTrees.filter(p=>!plan.replacedTrees.includes(ecologyTreeKey(p)));
 // Irregular tree groups, shrub colonies and sunny openings follow the road
 // corridor without planting pavement, crossings, building entries or vistas.
 for(const road of roads)for(let i=1;i<road.points.length;i++){
  const a=road.points[i-1],b=road.points[i],dx=b[0]-a[0],dz=b[1]-a[1],length=Math.hypot(dx,dz);if(length<1)continue;
  for(let d=9;d<length;d+=24+random()*17)for(const side of[-1,1]){
   const offset=road.width/2+13+random()*25,x=a[0]+dx*d/length+side*dz/length*offset,z=a[1]+dz*d/length-side*dx/length*offset;
   if(x< -3600||x>580||trees.length>=130||trees.some(p=>Math.hypot(p.x-x,p.z-z)<11)||originalRetained.some(p=>Math.hypot(p.x-x,p.z-z)<8)||districts.trees.some(p=>Math.hypot(p[0]-x,p[1]-z)<8))continue;
   // Both species tolerate planted riverfront parkland; this is not a claim
   // that the street's present-day soil is a natural floodplain.
   planted(random()<.5?'cottonwood':'sycamore',x,z,.66+random()*.28,shoreDistance(x,z)<100?'river-margin':'street-grove');
  }
 }
 for(const tree of trees){
  for(let k=0;k<7;k++){
   const q=random()*Math.PI*2,r=3+random()*7;
   planted(k%2?'gray-dogwood':'ninebark',tree.x+Math.cos(q)*r,tree.z+Math.sin(q)*r,.55+random()*.35,tree.habitat);
  }
 }
 let patches=0;
 for(const road of roads)for(let i=1;i<road.points.length;i++){
  const a=road.points[i-1],b=road.points[i],dx=b[0]-a[0],dz=b[1]-a[1],length=Math.hypot(dx,dz);if(length<1)continue;
  for(let d=7;d<length&&patches<100;d+=28+random()*25){
   const side=random()<.5?-1:1,offset=road.width/2+6+random()*10,cx=a[0]+dx*d/length+side*dz/length*offset,cz=a[1]+dz*d/length-side*dx/length*offset;
   if(cx< -3600||cx>580||shoreDistance(cx,cz)<12||trees.some(p=>Math.hypot(p.x-cx,p.z-cz)<envelopes[p.species]*p.scale*.8))continue;
   let count=0;
   for(let k=0;k<12;k++){
    const q=random()*Math.PI*2,r=Math.sqrt(random())*3.2;
    if(planted(k%3?'black-eyed-susan':'wild-bergamot',cx+Math.cos(q)*r,cz+Math.sin(q)*r,.7+random()*.45,'sunny-verge'))count++;
   }
   if(count)patches++;
  }
 }
 appendIslandGroves(map,originalTrees,plan,terrain,clearance);
 appendTreeViews(map,originalTrees,plan,terrain,clearance);
 return plan;
}

/** Retain the established path-side clearings when cameras move closer to an
 * open water pocket. A camera adjustment must not resample the island groves. */
const ISLAND_ECOLOGY_CANAL_CLEARINGS=[
 {id:'ecology-loop-canal',x:415.584,z:960.171,heading:-.06233303452606357},
 {id:'ecology-nashua-canal',x:2080.533,z:711.723,heading:-2.526313362257656},
 {id:'ecology-sylvan-canal',x:2143.510,z:298.309,heading:-2.2200256356616044},
] as const;
/** Matched to the canal planner's bank- and vegetation-ray-checked Photo views.
 * Independent tests verify their body/eye clearances and catch camera drift. */
export const ISLAND_ECOLOGY_CANAL_VIEWS=[
 {id:'ecology-loop-canal',x:366.499,z:952.504,heading:-1.4817360305964857,pitch:.48},
 {id:'ecology-nashua-canal',x:2004.118,z:718.319,heading:2.2336174796923833,pitch:.42},
 {id:'ecology-sylvan-canal',x:2174.374,z:246.658,heading:-2.79250401119445,pitch:.42},
] as const;
/** Only the four anonymous filler variants may be exchanged. Keep the authored
 * Sunset photo canopy, cherry and any named/protected/unknown source unchanged. */
export function protectedEcologyTree(p:Plant){
 const metadata=p as Plant&{name?:string;heritage?:boolean;protected?:boolean};
 return replacedByCherry(p)||p.canopyTone!==undefined||!['maple','birch','willow','pine'].includes(p.id)||!!metadata.name||!!metadata.heritage||!!metadata.protected;
}
type GrovePolicy={id:string;name:string;sourceIds:string[];limit:number;accepts:(x:number,z:number,r:number)=>boolean;woodland:boolean};
function islandPolicies(map:ParkMap):GrovePolicy[]{
 const distance=(x:number,z:number,points:Point[],closed=true)=>Math.min(...points.slice(closed?0:1).map((b,i)=>segment(x,z,closed?points[(i+points.length-1)%points.length]:points[i],b).d));
 const water=(id:string,name:string,sourceId:string,limit:number):GrovePolicy=>{
  const source=(map.waterSources??map.water).find(w=>w.id===sourceId);
  return{id,name,sourceIds:[sourceId],limit,woodland:false,accepts:(x,z)=>!!source&&[source.points,...source.holes].some(p=>distance(x,z,p)<55)};
 };
 const wood=(id:string,name:string,sourceIds:string[],limit:number):GrovePolicy=>{
  const sources=map.areas.filter(a=>sourceIds.includes(a.id));
  return{id,name,sourceIds,limit,woodland:true,accepts:(x,z,r)=>sources.some(a=>inside(x,z,a.points)&&distance(x,z,a.points)>=r+.5&&!(a.holes??[]).some(h=>inside(x,z,h)||distance(x,z,h)<r+.5))};
 };
 const sunset=[...map.landmarks,...map.pois].find(p=>p.id==='4894381950'),loop=map.waterwayRoutes?.find(p=>p.id==='32613652');
 return[
  {id:'sunset-riverbank',name:'Sunset riverbank groves',sourceIds:['4894381950','island-shoreline'],limit:18,woodland:false,
   accepts:(x,z)=>!!sunset&&Math.hypot(x-sunset.x,z-sunset.z)<330&&distance(x,z,map.island)<65},
  {id:'loop-canal',name:'Loop Canal bank groves',sourceIds:['32613652'],limit:28,woodland:false,accepts:(x,z)=>!!loop&&distance(x,z,loop.points,false)<55},
  water('lake-tacoma','Lake Tacoma moist-bank groves','420953',24),
  wood('flatwoods-south','Belle Isle southern flatwoods',['17884436-3','17884436-4','17884436-5'],36),
  wood('flatwoods-north','Belle Isle northern flatwoods',['17884436-0','17884436-2','17884436-6'],36),
  wood('flatwoods-east','Belle Isle eastern flatwoods',['17884436-1'],34),
  water('lake-muskoday','Lake Muskoday wooded fringe','51476983',20),
  water('lake-okonoka','Lake Okonoka shore groves','420959',30),
  water('blue-heron','Blue Heron Lagoon bank groves','32613819',24),
 ];
}
/** Further island-only exclusions leave the previously reviewed mainland pass
 * unchanged. Crown discs cannot cover formal/meadow gardens, activity lawns,
 * landmarks, special trees, authored habitat cameras or canal camera corridors. */
function islandProtection(map:ParkMap,original:readonly Plant[]){
 const gardens=map.areas.filter(a=>['garden','meadow','orchard','allotments','cemetery'].includes(a.kind)||/garden|cricket field/i.test(a.name)).map(a=>ring(a.points));
 const heritage=original.filter(protectedEcologyTree);
 const landmarks=[...map.landmarks,...(map.monuments??[])];
 const views=[map.lagoonHabitat,map.lakeHabitat,...(map.historicHouses??[])].filter((p):p is NonNullable<typeof p>=>!!p);
 const canalViews=[...ISLAND_ECOLOGY_CANAL_CLEARINGS,...ISLAND_ECOLOGY_CANAL_VIEWS];
 return(x:number,z:number,radius:number)=>{
  if(gardens.some(a=>nearRing(a,x,z,radius+2)))return false;
  if(Math.hypot(x-cherryTreeSite.x,z-cherryTreeSite.z)<radius+14||heritage.some(p=>Math.hypot(x-p.x,z-p.z)<radius+6))return false;
  if(landmarks.some(p=>Math.hypot(x-p.x,z-p.z)<radius+Math.max(12,p.radius??0,p.viewDistance??0)))return false;
  const [cx,cz]=clockLocal(x,z);if((cx/(floralClock.hillWidth+radius+2))**2+((cz-floralClock.hillOffset)/(floralClock.hillDepth+radius+2))**2<1)return false;
  if(map.entranceSign&&Math.hypot(x-map.entranceSign.point[0],z-map.entranceSign.point[1])<radius+17)return false;
  if(views.some(v=>segment(x,z,v.view,v.look).d<radius+3))return false;
  if(canalViews.some(v=>Math.hypot(x-v.x,z-v.z)<radius+8||segment(x,z,[v.x,v.z],[v.x+Math.sin(v.heading)*15,v.z+Math.cos(v.heading)*15]).d<radius+3))return false;
  return true;
 };
}
function appendIslandGroves(map:ParkMap,original:readonly Plant[],plan:JeffersonEcologyPlan,terrain:ParkTerrain,clearance:ReturnType<typeof createEcologyClearance>){
 // A separate random stream and an appended pass preserve the exact Jefferson
 // tree/shrub/flower matrices, replacement identities and ambient wildlife.
 let seed=12012026;const rand=()=>{seed=Math.imul(seed,1664525)+1013904223|0;return(seed>>>0)/4294967296;};
 const permitted=islandProtection(map,original),keys=new Map<string,number>();
 for(const p of original){const key=ecologyTreeKey(p);keys.set(key,(keys.get(key)??0)+1);}
 const eligible=original.filter(p=>inside(p.x,p.z,map.island)&&!protectedEcologyTree(p)&&keys.get(ecologyTreeKey(p))===1);
 const replacements=new Set(plan.replacedTrees),nativeTrees=plan.plants.filter(p=>p.species==='cottonwood'||p.species==='sycamore');
 function plant(policy:GrovePolicy,x:number,z:number,replacement?:string){
  if(nativeTrees.length>=400)return false;
  const species=rand()<(policy.woodland ? .28 : .64)?'cottonwood':'sycamore',scale=round(.72+rand()*.25),px=round(x),pz=round(z),r=plan.envelopes[species]*scale;
  if(!inside(px,pz,map.island)||!policy.accepts(px,pz,r)||!permitted(px,pz,r)||!clearance.clear(px,pz,r,true))return false;
  if(nativeTrees.some(p=>Math.hypot(p.x-px,p.z-pz)<9)||plan.views.some(v=>Math.hypot(v.x-px,v.z-pz)<r+2))return false;
  if(replacement?replacements.has(replacement):original.some(p=>Math.hypot(p.x-px,p.z-pz)<8))return false;
  // New origins remain part of an existing woodland group rather than forming
  // uniform trees across unrelated open lawns. Retained crowns may interleave.
  if(!replacement&&eligible.filter(p=>Math.hypot(p.x-px,p.z-pz)<42).length<2)return false;
  const p:EcologyPlant={species,x:px,z:pz,y:round(terrain.height(px,pz)),scale,yaw:round(rand()*Math.PI*2),tint:round(.9+rand()*.18),habitat:'island-grove',groveId:policy.id,...replacement?{replacement}:{}};
  plan.plants.push(p);nativeTrees.push(p);if(replacement){replacements.add(replacement);plan.replacedTrees.push(replacement);}return true;
 }
 for(const policy of islandPolicies(map)){
  const seeds=eligible.filter(p=>policy.accepts(p.x,p.z,0)).map(p=>({p,order:rand()})).sort((a,b)=>a.order-b.order).map(o=>o.p);
  const count=()=>plan.plants.filter(p=>p.groveId===policy.id).length;
  // Qualified filler replacements make the species visible without changing
  // their source collision identity; additional stems fill selected gaps.
  for(const old of seeds){if(count()>=Math.floor(policy.limit*.6))break;plant(policy,old.x,old.z,ecologyTreeKey(old));}
  for(let attempt=0;attempt<2200&&count()<policy.limit&&seeds.length;attempt++){
   const anchor=seeds[Math.floor(rand()*seeds.length)],angle=rand()*Math.PI*2,radius=10+rand()*26;
   plant(policy,anchor.x+Math.cos(angle)*radius,anchor.z+Math.sin(angle)*radius);
  }
  // Small or densely occupied banks may not have new-stem gaps. Use only the
  // remaining qualified identities; never relax the clearance to meet a quota.
  for(const old of seeds){if(count()>=policy.limit)break;plant(policy,old.x,old.z,ecologyTreeKey(old));}
  const members=plan.plants.filter(p=>p.groveId===policy.id),replaced=members.filter(p=>p.replacement).length;
  plan.islandGroves.push({id:policy.id,name:policy.name,sourceIds:policy.sourceIds,trees:members.length,replacements:replaced,additions:members.length-replaced});
 }
}
function appendTreeViews(map:ParkMap,original:readonly Plant[],plan:JeffersonEcologyPlan,terrain:ParkTerrain,clearance:ReturnType<typeof createEcologyClearance>){
 const trees=plan.plants.filter(p=>p.species==='cottonwood'||p.species==='sycamore'),replaced=new Set(plan.replacedTrees),retained=original.filter(p=>!replaced.has(ecologyTreeKey(p)));
 const policies=[
  {id:'ecology-jefferson-grove',name:'Jefferson native grove · trees and understory',accept:(p:EcologyPlant)=>p.habitat!=='island-grove'},
  {id:'ecology-island-flatwoods',name:'Belle Isle flatwoods · native canopy',accept:(p:EcologyPlant)=>p.groveId?.startsWith('flatwoods-')??false},
  {id:'ecology-island-tacoma',name:'Lake Tacoma · native tree grove',accept:(p:EcologyPlant)=>p.groveId==='lake-tacoma'},
 ];
 for(const policy of policies){
  const targets=trees.filter(policy.accept);let best:{x:number;z:number;target:EcologyPlant;score:number}|undefined;
  for(const target of targets)for(const distance of[20,27,35])for(let k=0;k<12;k++){
   const angle=k*Math.PI/6,x=round(target.x+Math.cos(angle)*distance),z=round(target.z+Math.sin(angle)*distance);
   if(!clearance.clear(x,z,1.65)||plan.views.some(v=>Math.hypot(x-v.x,z-v.z)<20))continue;
   if(plan.plants.some(p=>Math.hypot(x-p.x,z-p.z)<plan.envelopes[p.species]*p.scale+2)||retained.some(p=>Math.hypot(x-p.x,z-p.z)<5))continue;
   if(retained.some(p=>segment(p.x,p.z,[x,z],[target.x,target.z]).d<2.5))continue;
   let blocked=false;for(let d=2;d<distance-3;d+=2)if(terrain.obstructed(x+(target.x-x)*d/distance,z+(target.z-z)*d/distance,.6)){blocked=true;break;}if(blocked)continue;
   const heading=Math.atan2(target.x-x,target.z-z);
   const visible=targets.filter(p=>{const dx=p.x-x,dz=p.z-z,length=Math.hypot(dx,dz);return length>12&&length<55&&(dx*Math.sin(heading)+dz*Math.cos(heading))/length>.8;}).length;
   const score=Math.min(visible,5)*10-distance*.3;
   if(!best||score>best.score)best={x,z,target,score};
  }
  if(best)plan.views.push({id:policy.id,name:policy.name,kind:'landscape',x:best.x,z:best.z,heading:Math.atan2(best.target.x-best.x,best.target.z-best.z),pitch:-.12,
   description:'View the original native-species tree geometry and retained park vegetation from clear, dry ground. Grove positions are an artistic reconstruction over mapped woodland and shoreline habitats.'});
 }
}
