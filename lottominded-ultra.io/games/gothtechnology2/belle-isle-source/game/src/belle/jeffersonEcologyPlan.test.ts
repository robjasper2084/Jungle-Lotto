import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {makeJeffersonEcologyPlan,ecologyTreeKey,createEcologyClearance,ISLAND_ECOLOGY_CANAL_VIEWS,protectedEcologyTree,type EcologyPlant,type JeffersonEcologyPlan} from './jeffersonEcologyPlan.ts';
import {createJeffersonFloraModel,JEFFERSON_FLORA_SPECIES,JEFFERSON_FLORA_SPECS,type JeffersonFloraSpecies} from './jeffersonFloraModels.ts';
import {validateJeffersonFaunaSites,jeffersonFaunaPose,createJeffersonFaunaGeometry} from './jeffersonFauna.ts';
import {validateJeffersonShallows} from './jeffersonShallows.ts';
import {ParkTerrain,type ParkMap,type Point} from './terrain.ts';
import type {NaturePlan} from './naturePlan.ts';
import {districts,districtCollisionBuildings} from './detroitGround.ts';
import {JEFFERSON_SIGNAL_INVENTORY,projectJeffersonSignal} from './jeffersonSignalPlan.ts';
import {planJeffersonBuildings} from './jeffersonBuildings.ts';
import {selectJeffersonTravelView} from './jeffersonTravel.ts';
import sidewalks from './jeffersonSidewalks.json' with {type:'json'};
import {cherryTreeSite} from './treeGrounding.ts';
import {makeCanalEcologyPlan} from './canalEcologyPlan.ts';
import {selectJeffersonFlora,JEFFERSON_FLORA_LIMITS} from './jeffersonFlora.ts';
import {surveySites} from './surveySites.ts';

const source=JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8')) as ParkMap;
const original=JSON.parse(readFileSync(new URL('../../public/belle/nature/placements.json',import.meta.url),'utf8')) as NaturePlan;
const committed=new URL('./jeffersonEcologyPlacements.json',import.meta.url);
const envelopes={} as Record<JeffersonFloraSpecies,number>;
for(const species of JEFFERSON_FLORA_SPECIES){
 let radius=0;
 for(const detail of ['near','far'] as const){
  const m=createJeffersonFloraModel(species,detail);radius=Math.max(radius,m.bounds.radiusMeters);m.geometry.dispose();m.material.dispose();
 }
 envelopes[species]=Math.ceil((radius+.02)*1000)/1000;
}
const hash=(value:unknown)=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const originalHash=hash({source,original,districts,districtCollisionBuildings});
const terrain=new ParkTerrain(source,true),originalBoxes=JSON.stringify(terrain.boxes);
let cached:JeffersonEcologyPlan|undefined;
const plan=()=>cached??=makeJeffersonEcologyPlan(source,original.trees,envelopes);
const category=(p:EcologyPlant)=>JEFFERSON_FLORA_SPECS[p.species].kind;
type P=readonly [number,number];
type Ring={points:readonly P[];minX:number;maxX:number;minZ:number;maxZ:number};
function bound(points:readonly (readonly number[])[]):Ring{
 return{points:points as readonly P[],minX:Math.min(...points.map(p=>p[0])),maxX:Math.max(...points.map(p=>p[0])),minZ:Math.min(...points.map(p=>p[1])),maxZ:Math.max(...points.map(p=>p[1]))};
}
// Independent distance/ray checks avoid asserting the planner against itself.
function distance(x:number,z:number,a:P,b:P){
 const dx=b[0]-a[0],dz=b[1]-a[1],length2=dx*dx+dz*dz;
 const t=length2===0?0:Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/length2));
 return Math.hypot(x-a[0]-t*dx,z-a[1]-t*dz);
}
function contains(x:number,z:number,points:readonly P[]){
 let inside=false;
 for(let i=0,j=points.length-1;i<points.length;j=i++){
  const a=points[i],b=points[j];
  if((a[1]>z)!==(b[1]>z)&&x<a[0]+(z-a[1])*(b[0]-a[0])/(b[1]-a[1]))inside=!inside;
 }
 return inside;
}
function touches(ring:Ring,x:number,z:number,radius:number){
 if(x+radius<ring.minX||x-radius>ring.maxX||z+radius<ring.minZ||z-radius>ring.maxZ)return false;
 return contains(x,z,ring.points)||ring.points.some((a,i)=>distance(x,z,a,ring.points[(i+1)%ring.points.length])<radius-1e-7);
}
const roadSegments=[...source.roads,...districts.roads].flatMap(road=>road.points.slice(1).map((b,i)=>({id:road.id,a:road.points[i],b,width:road.width})));
const buildingRings=[...source.buildings,...districts.buildings].map(b=>({id:b.id,ring:bound(b.points)}));
const pavement=sidewalks.surfaces.map(s=>({id:s.id,ring:bound(s.outer)}));
const walking=sidewalks.walkingCorridors.flatMap(w=>w.points.slice(1).map((b,i)=>({id:w.id,category:w.category,a:[w.points[i][0],w.points[i][1]] as P,b:[b[0],b[1]] as P,half:w.widthM*.5,sourceIds:w.sourceIds})));
const shoreRings:Point[][]=[source.mainland,source.island,...source.water.flatMap(w=>[w.points,...w.holes]),...(source.outerIslets??[]).map(w=>w.points),...(source.landPolygons??[]).flat(),...districts.land.flat(),...districts.water];

test('ecology plan rebuilds from exact source map, original tree identities and actual near/far geometry bounds without mutating collision inputs',()=>{
 const first=plan(),second=makeJeffersonEcologyPlan(source,original.trees,envelopes);
 assert.deepEqual(first,second);assert.deepEqual(first.envelopes,envelopes);
 assert.equal(hash({source,original,districts,districtCollisionBuildings}),originalHash);
 createEcologyClearance(source,terrain);
 assert.equal(JSON.stringify(terrain.boxes),originalBoxes,'Planner and clearance must not append or edit terrain colliders');
 assert.equal(JSON.stringify(new ParkTerrain(source,true).boxes),originalBoxes);
 if(existsSync(committed))assert.deepEqual(JSON.parse(readFileSync(committed,'utf8')),first,'Generated JSON must be the exact deterministic plan');
 assert.equal(first.productionAccepted,false);
 assert.match(first.evidence,/not a current botanical census/);
 const keys=Object.keys(first.envelopes).sort();assert.deepEqual(keys,[...JEFFERSON_FLORA_SPECIES].sort());
 for(const species of JEFFERSON_FLORA_SPECIES)assert.ok(first.plants.some(p=>p.species===species),'Missing requested native species '+species);
 const botanicalNames=Object.values(JEFFERSON_FLORA_SPECS).map(s=>s.scientificName);
 for(const name of ['Populus deltoides','Platanus occidentalis','Cornus racemosa','Physocarpus opulifolius','Monarda fistulosa','Rudbeckia hirta'])assert.ok(botanicalNames.includes(name));
});

test('every complete plant envelope clears mapped roads, sidewalks, crossing corridors, building walls, signals and reserved views',()=>{
 const p=plan(),junctions=JEFFERSON_SIGNAL_INVENTORY.map(s=>({id:s.objectId,p:projectJeffersonSignal(s.longitude,s.latitude)}));
 assert.ok(walking.some(w=>w.category==='crosswalk')&&walking.some(w=>w.category==='crosswalk_painted'),'Test must include native source crosswalk categories');
 assert.ok(walking.every(w=>w.sourceIds.length>0),'Walking exclusions retain their native source references');
 for(const plant of p.plants){
  const label=plant.species+' at '+plant.x+','+plant.z,r=p.envelopes[plant.species]*plant.scale;
  assert.ok([plant.x,plant.y,plant.z,plant.scale,plant.yaw,plant.tint,r].every(Number.isFinite));
  assert.ok(plant.scale>0&&plant.tint>0);
  assert.equal(terrain.land(plant.x,plant.z),true,label+' must be on land');
  assert.equal(terrain.bridge(plant.x,plant.z).active,false,label+' must not be planted on a bridge');
  assert.equal(terrain.obstructed(plant.x,plant.z,r+1),false,label+' overlaps an existing physical obstruction');
  assert.ok(Math.abs(plant.y-terrain.height(plant.x,plant.z))<.002,label+' has wrong ground height');
  for(const s of roadSegments)assert.ok(distance(plant.x,plant.z,s.a,s.b)>=r+s.width*.5+.6-1e-7,label+' overlaps road '+s.id);
  for(const s of pavement)assert.equal(touches(s.ring,plant.x,plant.z,r+.4),false,label+' overlaps paved surface '+s.id);
  for(const s of walking)assert.ok(distance(plant.x,plant.z,s.a,s.b)>=r+s.half-1e-7,label+' overlaps full walking corridor '+s.id);
  for(const b of buildingRings)assert.equal(touches(b.ring,plant.x,plant.z,r+1.5),false,label+' overlaps building envelope '+b.id);
  for(const j of junctions)assert.ok(Math.hypot(plant.x-j.p[0],plant.z-j.p[1])>=r+(category(plant)==='tree'?22:15)-1e-7,label+' blocks intersection '+j.id);
  for(const v of p.views)assert.ok(Math.hypot(plant.x-v.x,plant.z-v.z)>=r+2-1e-7,label+' blocks ecology viewpoint '+v.id);
 }
});

test('historic building approach and normal Guide sightlines remain clear',()=>{
 const plans=planJeffersonBuildings(source,(x,z)=>terrain.height(x,z));assert.equal(plans.length,6);
 let doorways=0;
 for(const building of plans){
  const door=building.edges.filter(e=>e.nx*building.front[0]+e.nz*building.front[1]>.6&&e.length>4).sort((a,b)=>b.length-a.length)[0];
  // Wells' curved wing is split into height zones by the renderer. Its source
  // ring has no unsplit doorway edge; do not invent one from a centroid.
  if(door)doorways++;else assert.equal(building.profile.kind,'wells');
  const view=selectJeffersonTravelView(terrain,'jefferson-'+building.profile.id,{plans});assert.ok(view,'Missing normal Guide view '+building.profile.id);
  for(const plant of plan().plants){
   const r=plan().envelopes[plant.species]*plant.scale,label=plant.species+' '+plant.x+','+plant.z+' at '+building.profile.name;
   if(door){
    const entrance:P=[(door.a[0]+door.b[0])*.5,(door.a[1]+door.b[1])*.5],approach:P=[entrance[0]+door.nx*4,entrance[1]+door.nz*4];
    assert.ok(distance(plant.x,plant.z,entrance,approach)>=r+1.08,label+' obstructs the four-metre doorway approach');
   }
   if(category(plant)==='tree')assert.ok(distance(plant.x,plant.z,[view.x,view.z],building.center)>=r+2-1e-7,label+' blocks normal Guide sightline');
  }
 }
 assert.equal(doorways,5);
});

test('replacement trees correspond one-to-one to original identities and native clusters have intentional spacing',()=>{
 const p=plan(),sourceKeys=new Map<string,number>();
 for(const tree of original.trees){const key=ecologyTreeKey(tree);sourceKeys.set(key,(sourceKeys.get(key)??0)+1);}
 assert.ok(p.replacedTrees.length>0,'The audit must produce at least one qualified filler replacement');
 assert.equal(new Set(p.replacedTrees).size,p.replacedTrees.length);
 const replacements=p.plants.filter(x=>x.replacement);
 assert.equal(replacements.length,p.replacedTrees.length);
 for(const key of p.replacedTrees){
  assert.equal(sourceKeys.get(key),1,'Replacement must resolve exactly one original tree: '+key);
  const matches=replacements.filter(x=>x.replacement===key);assert.equal(matches.length,1);
  assert.equal(category(matches[0]),'tree');assert.equal(ecologyTreeKey(matches[0]),key);
 }
 const positions=new Set<string>();
 for(let i=0;i<p.plants.length;i++){
  const a=p.plants[i],key=ecologyTreeKey(a);assert.equal(positions.has(key),false,'No duplicate native origin '+key);positions.add(key);
  for(let j=i+1;j<p.plants.length;j++){
   const b=p.plants[j],ca=category(a),cb=category(b),gap=ca===cb?(ca==='tree'?9:ca==='shrub'?.95:.38):(ca==='tree'||cb==='tree'?1.8:.65);
   assert.ok(Math.hypot(a.x-b.x,a.z-b.z)>=gap-1e-7,'Accidental native overlay '+i+'/'+j+' '+a.species+'/'+b.species);
  }
 }
});

test('all four fauna species survive real-map validation and complete fish motion disks stay inside validated river windows',()=>{
 const p=plan(),validation=validateJeffersonFaunaSites(terrain,p.fauna),shoals=validateJeffersonShallows(terrain,p.shallows);
 assert.deepEqual(validation.rejected,[]);assert.equal(validation.accepted.length,p.fauna.length);
 assert.deepEqual(shoals.rejected,[]);assert.equal(shoals.accepted.length,p.shallows.length);
 for(const species of ['heron','blackbird','bass','perch'])assert.ok(validation.accepted.some(s=>s.species===species),'Missing '+species);
 const radii:Record<string,number>={};
 for(const species of ['bass','perch'] as const){
  const g=createJeffersonFaunaGeometry(species),a=g.getAttribute('position');let r=0;
  for(let i=0;i<a.count;i++)r=Math.max(r,Math.hypot(a.getX(i),a.getZ(i)));
  // Shader tail/fin articulation is bounded by .08 m in horizontal axes.
  radii[species]=r+.08;assert.ok(radii[species]<=.55,'Fauna geometry exceeds its declared safe body reach');g.dispose();
 }
 for(const site of validation.accepted){
  if(site.species!=='bass'&&site.species!=='perch')continue;
  // The elliptical centre path is contained in the radius disk for every
  // phase. Adding the full rotational body envelope proves continuous safety;
  // the edge minimum below is exact, not a handful of sampled poses.
  const reach=site.radius+radii[site.species];
  assert.equal(terrain.land(site.x,site.z,site.waterY-1),false);
  for(const ring of shoreRings)for(let i=0;i<ring.length;i++)assert.ok(distance(site.x,site.z,ring[i],ring[(i+1)%ring.length])>=reach+.10,'Full fish motion envelope crosses a mapped shore: '+site.id);
  assert.ok(distance(site.x,site.z,source.bridge.a,source.bridge.b)>=reach+13.1,'Fish disk overlaps a bridge');
  for(const road of roadSegments)assert.ok(distance(site.x,site.z,road.a,road.b)>=reach+road.width*.5,'Fish disk overlaps a road/path');
  assert.ok(shoals.accepted.some(s=>Math.hypot(site.x-s.x,site.z-s.z)+reach<=s.radius-.15),'Fish leaves the validated viewing window');
  for(let i=0;i<257;i++){
   const pose=jeffersonFaunaPose(site,i*.731);
   assert.ok(Math.hypot(pose.x-site.x,pose.z-site.z)<=site.radius+1e-9,'Animation must honor its declared disk radius');
   assert.ok(pose.y<site.waterY-.35,'Fish body remains below river datum');
  }
 }
 assert.equal(JSON.stringify(terrain.boxes),originalBoxes,'Ambient actors do not alter existing collision records');
});

test('the island pass preserves every reviewed Jefferson matrix, replacement and wildlife record',()=>{
 const p=plan(),mainland=p.plants.filter(p=>p.habitat!=='island-grove');
 assert.equal(mainland.length,1580);
 assert.equal(mainland.filter(p=>category(p)==='tree').length,130);
 assert.equal(hash(mainland),'69c0855b58a461de69ea3309913684aab5eb128194d34592db946f390276ca1c','Appending island groves must not resample the mainland');
 assert.equal(hash(p.replacedTrees.filter(key=>mainland.some(p=>p.replacement===key))),'4f4acec8cdc28d27ab96163ef88e789bb8987c6844cb9dcbf6d757ea91a24c5f');
 assert.equal(hash({fauna:p.fauna,shallows:p.shallows,views:p.views.filter(v=>v.id.startsWith('ecology-jefferson-riverbank-'))}),'97bf8d7222ca31c604823861966e3b91b4ddf3c984cde9278492f44ae94f0b9e');
});

test('native island trees are distributed among mapped wet-bank and flatwoods groups, with controlled additions and source-keyed replacements',()=>{
 const p=plan(),island=p.plants.filter(p=>p.habitat==='island-grove'),allTrees=p.plants.filter(p=>category(p)==='tree');
 assert.ok(allTrees.length>=300&&allTrees.length<=400,'Whole-island work stays within the bounded native tree pool');
 assert.equal(p.islandGroves.length,9);
 assert.ok(island.length>=200);assert.ok(island.every(p=>category(p)==='tree'));
 const habitatIds=new Set(['island-shoreline',...source.areas.map(a=>a.id),...(source.waterSources??source.water).map(w=>w.id),...(source.waterwayRoutes??[]).map(w=>w.id),...source.landmarks.map(l=>l.id)]);
 let additions=0,replacements=0;
 for(const grove of p.islandGroves){
  const members=island.filter(p=>p.groveId===grove.id);
  assert.ok(grove.trees>=10,'A named distributed grove cannot be just an isolated token tree: '+grove.id);
  assert.equal(grove.trees,members.length);assert.equal(grove.replacements,members.filter(p=>p.replacement).length);
  assert.equal(grove.additions,members.filter(p=>!p.replacement).length);assert.ok(grove.additions>0&&grove.replacements>0);
  assert.ok(grove.sourceIds.every(id=>habitatIds.has(id)),'Every grove retains its real source habitat IDs');
  additions+=grove.additions;replacements+=grove.replacements;
  for(const tree of members){
   const r=p.envelopes[tree.species]*tree.scale;
   assert.equal(contains(tree.x,tree.z,source.island),true,'Island trees belong to the island, not the yacht-club islet');
   if(grove.id.startsWith('flatwoods-')){
    const woods=source.areas.filter(a=>grove.sourceIds.includes(a.id));
    assert.ok(woods.some(w=>contains(tree.x,tree.z,w.points)&&w.points.every((a,i)=>distance(tree.x,tree.z,a,w.points[(i+1)%w.points.length])>=r+.5-1e-7)&&!(w.holes??[]).some(h=>touches(bound(h),tree.x,tree.z,r+.5))),'A woodland crown must fit within its actual mapped wood polygon');
   }else if(grove.id==='loop-canal'){
    const canal=source.waterwayRoutes!.find(w=>w.id==='32613652')!;
    assert.ok(canal.points.some((b,i)=>i>0&&distance(tree.x,tree.z,canal.points[i-1],b)<55),'Loop trees remain near the actual mapped canal');
   }else if(grove.id!=='sunset-riverbank'){
    const water=source.waterSources!.find(w=>w.id===grove.sourceIds[0])!;
    assert.ok([water.points,...water.holes].some(ring=>ring.some((a,i)=>distance(tree.x,tree.z,a,ring[(i+1)%ring.length])<55)),'Shore grove remains close to its own source water');
   }
   if(!tree.replacement){
    assert.ok(original.trees.every(p=>Math.hypot(p.x-tree.x,p.z-tree.z)>=8-1e-7),'New stems cannot overlay retained source trees');
    assert.ok(original.trees.filter(p=>Math.hypot(p.x-tree.x,p.z-tree.z)<42).length>=2,'New stems extend a source tree group');
   }
  }
 }
 assert.equal(additions+replacements,island.length);assert.ok(additions>=80&&replacements>=100);
 assert.ok(Math.min(...island.map(p=>p.x))<0&&Math.max(...island.map(p=>p.x))>3800,'Groves reach both ends of the island');
 assert.ok(Math.min(...island.map(p=>p.z))< -200&&Math.max(...island.map(p=>p.z))>1350,'Groves extend to both shoreline sides');
});

test('island crown discs protect all water holes, bridge approaches, recreation, gardens, landmark views and special trees',()=>{
 const p=plan(),island=p.plants.filter(p=>p.habitat==='island-grove');
 const forbidden=source.areas.filter(a=>['pitch','track','pedestrian','playground','golf_course','swimming_pool','outdoor_seating','fitness_station','beach','marina','parking','parking_space','garden','meadow','orchard','allotments','cemetery'].includes(a.kind)||/garden|cricket field/i.test(a.name));
 const special=original.trees.filter(p=>p.canopyTone!==undefined||!['maple','birch','willow','pine'].includes(p.id));
 assert.ok(special.length>0,'The supplied Sunset photo canopy must exercise the preservation checks');
 for(const old of special)assert.equal(p.replacedTrees.includes(ecologyTreeKey(old)),false);
 assert.equal(protectedEcologyTree({...original.trees[0],heritage:true} as typeof original.trees[number]),true);
 assert.equal(protectedEcologyTree({...original.trees[0],name:'Named retained tree'} as typeof original.trees[number]),true);
 for(const tree of island){
  const r=p.envelopes[tree.species]*tree.scale,label=tree.species+' '+tree.x+','+tree.z;
  for(const ring of shoreRings)for(let i=0;i<ring.length;i++)assert.ok(distance(tree.x,tree.z,ring[i],ring[(i+1)%ring.length])>=r+.35-1e-7,label+' crosses a complete mapped bank/islet/hole boundary');
  for(const area of forbidden)assert.equal(touches(bound(area.points),tree.x,tree.z,r+.5),false,label+' encroaches on '+area.kind+' '+area.id);
  for(const landmark of [...source.landmarks,...(source.monuments??[])])assert.ok(Math.hypot(tree.x-landmark.x,tree.z-landmark.z)>=r+Math.max(12,landmark.radius??0,landmark.viewDistance??0)-1e-7,label+' blocks landmark '+landmark.name);
  assert.ok(Math.hypot(tree.x-cherryTreeSite.x,tree.z-cherryTreeSite.z)>=r+14-1e-7,label+' affects the authored cherry');
  for(const old of special)assert.ok(Math.hypot(tree.x-old.x,tree.z-old.z)>=r+6-1e-7,label+' affects preserved source canopy');
  for(const view of [source.lagoonHabitat,source.lakeHabitat,...(source.historicHouses??[])])if(view)assert.ok(distance(tree.x,tree.z,view.view,view.look)>=r+3-1e-7,label+' blocks an established habitat/heritage view');
 }
});

test('tree Guide cameras frame native clusters safely and reserve the independent canal cameras',()=>{
 const p=plan(),clearance=createEcologyClearance(source,terrain);
 const canal=makeCanalEcologyPlan(source,{'fragrant-water-lily':.341,'yellow-pond-lily':.379,pickerelweed:.381,'broadleaf-arrowhead':.345});
 for(const reservation of ISLAND_ECOLOGY_CANAL_VIEWS){
  const actual=canal.views.find(v=>v.id===reservation.id);assert.ok(actual);
  assert.equal(actual.x,reservation.x);assert.equal(actual.z,reservation.z);assert.ok(Math.abs(actual.heading-reservation.heading)<1e-10,'Canal reservation heading drifted');
  assert.equal(actual.pitch,reservation.pitch,'Photo view pitch must retain the verified bank sightline');
  assert.equal(terrain.land(actual.x,actual.z),true);assert.equal(terrain.bridge(actual.x,actual.z).active,false);
  assert.equal(terrain.obstructed(actual.x,actual.z,1.65),false,'Canal camera body disk must clear existing solid geometry');
  for(const ring of shoreRings)for(let i=0;i<ring.length;i++)assert.ok(distance(actual.x,actual.z,ring[i],ring[(i+1)%ring.length])>=1.65-1e-7,'Complete canal camera body disk must remain on dry ground');
  const eye={x:actual.x+Math.cos(actual.heading)*.68,z:actual.z-Math.sin(actual.heading)*.68};
  // addNature installs these source trunk colliders after the offline terrain
  // is made; include them explicitly instead of assuming terrain owns them yet.
  const sourceTrunks=[...original.trees.map(p=>({x:p.x,z:p.z,radius:.28*p.scale})),...surveySites.flatMap(s=>s.plants.filter(p=>p[3]==='tree').map(p=>({x:s.anchor[0]+p[0],z:s.anchor[1]+p[1],radius:.28})))];
  for(const trunk of sourceTrunks){
   assert.ok(Math.hypot(actual.x-trunk.x,actual.z-trunk.z)>=trunk.radius+1.65,'Canal camera body intersects a retained source trunk');
   assert.ok(Math.hypot(eye.x-trunk.x,eye.z-trunk.z)>=trunk.radius+.25,'Photo shoulder eye intersects a retained source trunk');
  }
  for(const tree of p.plants.filter(p=>p.habitat==='island-grove')){
   const r=p.envelopes[tree.species]*tree.scale;
   assert.ok(Math.hypot(tree.x-reservation.x,tree.z-reservation.z)>=r+8-1e-7);
   assert.ok(Math.hypot(tree.x-eye.x,tree.z-eye.z)>=r+2-1e-7,'Photo shoulder eye must clear the complete native crown');
   assert.ok(distance(tree.x,tree.z,[reservation.x,reservation.z],[reservation.x+Math.sin(reservation.heading)*15,reservation.z+Math.cos(reservation.heading)*15])>=r+3-1e-7);
  }
 }
 const ids=['ecology-jefferson-grove','ecology-island-flatwoods','ecology-island-tacoma'];
 for(const id of ids){
  const v=p.views.find(v=>v.id===id);assert.ok(v,'Missing usable normal Guide tree camera '+id);
  assert.equal(clearance.clear(v.x,v.z,1.65),true,'Guide origin must be clear, dry and outside every physical obstacle');
  assert.ok(v.pitch<0&&v.pitch>=-.2,'Tree view looks gently up toward the crown');
  const visible=p.plants.filter(p=>{
   if(category(p)!=='tree')return false;
   const dx=p.x-v.x,dz=p.z-v.z,d=Math.hypot(dx,dz);
   return d>12&&d<55&&(dx*Math.sin(v.heading)+dz*Math.cos(v.heading))/d>.8;
  });
  assert.ok(visible.length>=2,'Camera must face a native tree group, not only empty water or a facade');
  assert.ok(visible.some(p=>Math.hypot(p.x-v.x,p.z-v.z)<30),'At least one nearby native crown must be inspectable');
 }
});

test('every real source replacement keeps complete native LOD coverage throughout the original tree visibility range',()=>{
 const p=plan(),replacements=p.plants.flatMap((plant,index)=>plant.replacement?[{plant,index}]:[]);
 for(const quality of ['smooth','automatic','high'] as const){
  // These are the retained original nature renderer ranges. The new island
  // count cannot exhaust the native far pool and leave replacement holes.
  assert.ok(JEFFERSON_FLORA_LIMITS[quality].tree.range>=(quality==='smooth'?850:1300));
  for(const {plant,index} of replacements)for(const offset of [0,JEFFERSON_FLORA_LIMITS[quality].tree.range-.01]){
   const selection=selectJeffersonFlora(p.plants,quality,plant.x+offset,plant.z);
   const weight=[...selection.near,...selection.far].filter(s=>s.index===index).reduce((sum,s)=>sum+s.weight,0);
   assert.ok(Math.abs(weight-1)<1e-12,plant.replacement+' disappears inside the original '+quality+' visibility range');
  }
 }
});
