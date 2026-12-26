import {shorelineFooting} from './companionRocks.ts';
import * as T from 'three';
import {placementQuery} from './placementQuery.ts';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {segment,type ParkMap,ParkTerrain} from './terrain.ts';
import {macArthurLanding} from './macArthurLanding.ts';
import {clubPierDeck,clubQuay} from './boatClubPlan.ts';
import {pierDeck} from './waterfrontPlan.ts';
import {yachtDeck} from './yachtClub.ts';
import {limitGroundDrawRange,type GroundRange} from './groundDrawRange.ts';
import {roadIndex} from './streetPlan.ts';
import {bankGrassGeometry,createShoreDetailPool,type ShoreInstance} from './shoreDetail.ts';
import {shorePatch,shoreStyle,stoneCharacter,stoneHSL,type ShoreZone} from './shorePhotoPolicy.ts';
import {indexBreakers,type BreakRock} from './breakers.ts';
import interiorHabitat from './interiorHabitat.json' with {type:'json'};
import {riverBankFrames,riverBankHeight} from './riverBank.ts';
import {shoreStoneBound,shoreStoneGeometry,shoreStoneMaterial,type ShoreRockSkins} from './shoreStone.ts';

/** Bank dressing follows the mapped slope and leaves beaches and bridge openings clear. */
export function planShoreClutter(data:ParkMap,terrain:ParkTerrain){
 const walls:{x:number;z:number;length:number;heading:number}[]=[],stones:ShoreInstance[]=[],plants:ShoreInstance[]=[],driftwood:ShoreInstance[]=[];
 const impacts:BreakRock[]=[];
 const blocked=placementQuery(terrain);
 const occupied=roadIndex(data.roads),beaches=data.areas.filter(a=>a.kind==='beach'),woods=data.areas.filter(a=>a.kind==='wood'||a.kind==='forest'),tint=new T.Color();
 // Reject distant beaches before testing every edge for each stone or sedge.
 // Keep the authored polyline open for proximity, closed for containment.
 const beachZones=beaches.map(({points})=>{
  let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity;
  for(const [x,z] of points){
   left=Math.min(left,x-9);right=Math.max(right,x+9);
   top=Math.min(top,z-9);bottom=Math.max(bottom,z+9);
  }
  return {points,left,right,top,bottom};
 });
 const sandy=(x:number,z:number)=>beachZones.some(({points,left,right,top,bottom})=>{
  if(x<left||x>right||z<top||z>bottom)return false;
  if(terrain.contains(x,z,points))return true;
  for(let i=1;i<points.length;i++)if(segment(x,z,points[i-1],points[i]).d<9)return true;
  return false;
 });
 let seed=174;const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)|0;return(seed>>>0)/4294967296;};
 let armorSeed=93617;
 const armorRandom=()=>{armorSeed=(Math.imul(armorSeed,1664525)+1013904223)>>>0;return armorSeed/4294967296;};
 const clearForStone=(x:number,z:number,r:number)=>!sandy(x,z)&&!terrain.bridge(x,z).active&&
  !occupied(x,z,'',r+.35)&&!blocked(x,z,r)&&!clubQuay(x,z,r)&&!clubPierDeck(x,z,r)&&!pierDeck(x,z,r)&&!yachtDeck(x,z,r);
 const banks=[{points:data.shoreline,land:data.mainland,frames:null},...[data.island,...(data.outerIslets??[]).map(i=>i.points)].map(land=>{
  const frames=riverBankFrames(land);
  return {points:frames.length?[...frames.map(frame=>frame.point),frames[0].point]:[],land,frames};
 })];
 for(const {points,land,frames} of banks)for(let i=1;i<points.length;i++){
  const a=points[i-1],b=points[i],length=Math.hypot(b[0]-a[0],b[1]-a[1]);if(length<.1)continue;
  const closed=frames!==null,from=frames?.[i-1],to=frames?.[i%frames.length];
  const topA=closed?terrain.height(a[0],a[1]):0,topB=closed?terrain.height(b[0],b[1]):0;
  const tx=(b[0]-a[0])/length,tz=(b[1]-a[1])/length,nx=tz,nz=-tx,n=Math.ceil(length/7);
  for(let j=0;j<n;j++){
   const t=(j+.5)/n,x=T.MathUtils.lerp(a[0],b[0],t),z=T.MathUtils.lerp(a[1],b[1],t),bp=terrain.bridge(x,z);
   // The Detroit land polygon has no thickness. Its seawall must meet
   // the river even under the bridge. Only skip loose scenery here.
   if(!closed)walls.push({x,z,length:length/n+.06,heading:Math.atan2(tx,tz)});
   if(Math.abs(bp.side)<15&&bp.t>-.03&&bp.t<1.03)continue;
   const outward=terrain.contains(x+nx,z+nz,land)?-1:1;
   const nearBridge=bp.t>-.08&&bp.t<1.08&&Math.abs(bp.side)<40;
   const wooded=woods.some(a=>terrain.contains(x-nx*7*outward,z-nz*7*outward,a.points));
   const zone:ShoreZone=sandy(x,z)?'swim-beach':!closed&&!nearBridge?'formal-edge':nearBridge?'bridge-approach':wooded?'wooded-bank':'natural-riprap';
   const style=shoreStyle(x,z,zone);
   const count=random()<style.rockChance?style.minStones+Math.floor(random()*(style.maxStones-style.minStones+1)):0;
   const cluster=.92+random()*1.88;
   for(let k=0;k<count;k++){
    const offset=T.MathUtils.clamp(cluster+(random()-.5)*2.5,.46,3.78);
    const rockT=t+(random()-.5)*.94/n,weight=random();
    const size=T.MathUtils.lerp(style.minRadius,style.maxRadius,k===0?.67+.33*weight:weight**1.65);
    const normalX=from&&to?T.MathUtils.lerp(from.normal[0],to.normal[0],rockT):nx*outward;
    const normalZ=from&&to?T.MathUtils.lerp(from.normal[1],to.normal[1],rockT):nz*outward;
    const rx=T.MathUtils.lerp(a[0],b[0],rockT)+normalX*offset,rz=T.MathUtils.lerp(a[1],b[1],rockT)+normalZ*offset;
    if(!clearForStone(rx,rz,size*1.48))continue;
    const sy=size*(.58+random()*.58);
    const y=(closed?riverBankHeight(offset,T.MathUtils.lerp(topA,topB,rockT)):-.22)-sy*.14;
    const [h,s,l]=stoneHSL(stoneCharacter(random(),y<.65),random());
    stones.push({x:rx,z:rz,y,yaw:random()*Math.PI*2,sx:size*(.98+random()*.50),sy,sz:size*(.74+random()*.45),color:tint.setHSL(h,s,l).getHex()});
    if(offset>2.25)impacts.push({stone:stones[stones.length-1],nx:normalX,nz:normalZ});
   }
   if(from&&to&&zone!=='swim-beach'&&zone!=='formal-edge'){
    // Larger interlocking blocks brace the slope. Smaller pieces fill its crest,
    // with a second line of darker, partly submerged stones below the blocks.
    const patch=shorePatch(x,z);
    const exposure=nearBridge?1.30:wooded?Math.max(0,patch-.35):.96+patch*.32;
    const spacing=[1.10,.94,.66,.72];
    for(let band=0;band<spacing.length;band++){
     const density=length/n*exposure/spacing[band];
     const pieces=Math.floor(density+armorRandom());
     for(let k=0;k<pieces;k++){
      const along=(j+(k+.12+.76*armorRandom())/pieces)/n;
      const lipX=T.MathUtils.lerp(a[0],b[0],along),lipZ=T.MathUtils.lerp(a[1],b[1],along);
      const drift=.35*Math.sin(lipX*.27+lipZ*.11)+.23*Math.cos(lipZ*.35-lipX*.19);
      const offset=drift+(band===0?.60+.95*armorRandom():band===1?2.03+1.11*armorRandom():band===2?-.18+.98*armorRandom():3.13+1.04*armorRandom());
      const rx=lipX+T.MathUtils.lerp(from.normal[0],to.normal[0],along)*offset;
      const rz=lipZ+T.MathUtils.lerp(from.normal[1],to.normal[1],along)*offset;
      const radius=band===0?.79+.62*armorRandom():band===1?.51+.46*armorRandom():.22+.32*armorRandom();
      if(!clearForStone(rx,rz,radius*1.51))continue;
      const sy=radius*(.63+.41*armorRandom());
      const y=riverBankHeight(offset,T.MathUtils.lerp(topA,topB,along))-.08*sy;
      const [h,s,l]=stoneHSL(stoneCharacter(armorRandom(),y<.65),armorRandom());
      stones.push({x:rx,y,z:rz,yaw:Math.atan2(-tz,tx)+(armorRandom()-.5)*Math.PI,
       sx:radius*(1.08+.43*armorRandom()),sy,sz:radius*(.72+.30*armorRandom()),color:tint.setHSL(h,s,l).getHex()});
      if(offset>2.25)impacts.push({stone:stones[stones.length-1],nx:nx*outward,nz:nz*outward});
     }
    }
   }
   if(closed&&style.driftwoodChance>0&&random()<style.driftwoodChance){
    const along=(random()-.5)*3.5,inland=1.2+random()*2.4;
    const px=x-nx*inland*outward+tx*along,pz=z-nz*inland*outward+tz*along;
    if(!sandy(px,pz)&&terrain.land(px,pz)&&!terrain.bridge(px,pz).active&&!occupied(px,pz,'',2.4)&&!blocked(px,pz,.4)){
     driftwood.push({x:px,y:terrain.height(px,pz)+.09,z:pz,yaw:random()*Math.PI*2,sx:.65+random()*1.4,sy:.85+random()*.6,sz:.75+random()*.45,color:tint.setHSL(.085,.14,.25+random()*.16).getHex()});
    }
   }
   if(!closed||random()>.61)continue;
   // Low grass on the landward lip breaks the straight turf/soil join. It is
   // separate from taller lagoon sedges and never enters the sandy beaches.
   const clump=2+Math.floor(random()*4);
   for(let k=0;k<clump;k++){
    const along=(random()-.5)*3.5,inland=.16+random()*1.05,px=x-nx*inland*outward+tx*along,pz=z-nz*inland*outward+tz*along;
    if(sandy(px,pz)||!terrain.land(px,pz)||occupied(px,pz,'',1.2)||blocked(px,pz,.5))continue;
    const width=.7+random()*.65;
    plants.push({x:px,y:terrain.height(px,pz)+.012,z:pz,yaw:random()*Math.PI*2,sx:width,sy:.24+random()*.38,sz:width,color:tint.setHSL(.17+random()*.04,.25,.24+random()*.13).getHex()});
   }
  }
 }
 return {walls,stones,plants,driftwood,impacts};
}

/** Shoreline surfaces share the controller's mapped bank and ramp heights. */
export function addShoreDetails(scene:T.Scene,data:ParkMap,terrain:ParkTerrain,grass:T.Material,concrete:T.Material,skins:ShoreRockSkins,canalStones:readonly ShoreInstance[]=[]){
 const wingWalls:T.BufferGeometry[]=[];
 for(const island of [false,true]){
  const {ground,wings,ranges}=macArthurLanding(data.bridge,terrain,island);
  const mesh=new T.Mesh(ground,grass);mesh.name=island?'MacArthur approach · island':'MacArthur approach · Jefferson';mesh.receiveShadow=true;
  limitGroundDrawRange(mesh,ranges);scene.add(mesh);
  wingWalls.push(...wings);
 }

 const plan=planShoreClutter(data,terrain),walls:T.BufferGeometry[]=plan.walls.map(w=>{
  const geometry=new T.BoxGeometry(.48,2.2,w.length);geometry.rotateY(w.heading);geometry.translate(w.x,.9,w.z);return geometry;
 });
 // Reuse the existing concrete submission. Keep each abutment in
 // a separate range so the two distant shores can cull independently.
 const shoreEnd=walls.length;
 walls.push(...wingWalls);
 if(walls.length){
  // Segments already follow the river in order. Keep the one draw and its
  // original indices; skip runs beyond the camera at either end of the wall.
  const ranges:GroundRange[]=[],bounds=new T.Box3();
  let end=0;
  for(let i=0;i<walls.length;i++){
   const part=walls[i];part.computeBoundingBox();bounds.union(part.boundingBox!);
   end+=part.index!.count;
   if((i<shoreEnd&&(i+1)%32===0)||i+1===shoreEnd||i+1===shoreEnd+2||i===walls.length-1){
    const {min,max}=bounds;ranges.push([end,min.x,min.y,min.z,max.x,max.y,max.z]);bounds.makeEmpty();
   }
  }
  const geometry=mergeGeometries(walls)!;
  for(const part of walls)part.dispose();
  const wall=new T.Mesh(geometry,concrete);
  wall.name='Mapped Detroit seawall';wall.receiveShadow=true;
  limitGroundDrawRange(wall,ranges);scene.add(wall);
 }
 const plantMaterial=new T.MeshStandardMaterial({color:0xffffff,roughness:1,side:T.DoubleSide});plantMaterial.name='Shore bank grass';
 const occupied=roadIndex(data.roads);
 for(const stone of canalStones){
  if(!terrain.bridge(stone.x,stone.z).active&&!occupied(stone.x,stone.z,'',stone.sx))plan.stones.push(stone);
 }
 const fieldstones=interiorHabitat.stones.map(([x,z,radius,yaw])=>{
  const y=terrain.height(x,z),sy=radius*.77;
  return {x,z,y:y+sy*.13,yaw,sx:radius*1.22,sy,sz:radius*.91,color:new T.Color().setHSL(.095,.09,.26+.09*Math.sin(yaw)).getHex()};
 });
 terrain.registerBoulders(fieldstones.filter(s=>s.sx>.55).map(s=>({x:s.x,z:s.z,bottom:s.y-s.sy*.2,top:s.y+s.sy*.64,radius:s.sx*.82})));
 plan.stones.push(...fieldstones);
 const stoneGeometry=shoreStoneGeometry(),nearStone=shoreStoneGeometry('near'),distantStone=shoreStoneGeometry('distant');
 indexBreakers(scene,plan.impacts,nearStone);
 const footing=shorelineFooting(plan.stones,stoneGeometry,nearStone);
 terrain.shoreRockTop=footing.top;
 const stoneBounds=shoreStoneBound(stoneGeometry).union(shoreStoneBound(nearStone)).union(shoreStoneBound(distantStone));
 const stones=createShoreDetailPool(scene,stoneGeometry,shoreStoneMaterial(skins),plan.stones,'rocks','Shoreline riprap',{
  near:nearStone,distant:distantStone,viewBound:stoneBounds
 });
 const plants=createShoreDetailPool(scene,bankGrassGeometry(),plantMaterial,plan.plants,'plants','Low riverbank grass');
 const log=new T.CylinderGeometry(.09,.14,1.4,6,1),branch=new T.CylinderGeometry(.035,.065,.55,5,1);
 log.rotateZ(Math.PI/2);branch.rotateZ(-.63);branch.translate(.42,.23,0);
 const wood=mergeGeometries([log,branch])!;log.dispose();branch.dispose();
 const woodMat=new T.MeshStandardMaterial({name:'Aged driftwood on wooded shores',color:0xffffff,roughness:1,flatShading:true});
 const logs=createShoreDetailPool(scene,wood,woodMat,plan.driftwood,'rocks','Natural riverbank driftwood');
 return {rocks:plan.stones.length,plants:plan.plants.length,driftwood:plan.driftwood.length,stats:{rocks:stones.stats,plants:plants.stats,driftwood:logs.stats,get maxDraws(){return stones.stats.maxDraws+2;}},
  setQuality(quality:string){footing.quality(quality);stones.setQuality(quality);plants.setQuality(quality);logs.setQuality(quality);},
  update(x:number,z:number){stones.update(x,z);plants.update(x,z);logs.update(x,z);}
 };
}
