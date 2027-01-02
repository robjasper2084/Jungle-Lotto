import {BOAT_CLUB,CLUB_PIERS,clubPierDeck,clubQuay} from './boatClubPlan.ts';
import {makeSmallBridgePlan,SmallBridgeCollision} from './smallBridges.ts';
import {FlightSolids,bridgeRay,type RockSupportCenter} from './flightCollision.ts';
import {livingstone,livingstoneWidthAt} from './livingstoneDimensions.ts';
import {waterfrontRails,pierDeck} from './waterfrontPlan.ts';

import {activityFacilities,clockHillHeight,floralClock} from './activitiesPlan.ts';
import {outsidePlaygrounds,playgroundBlocked,playgroundRay} from './playgrounds.ts';
import {YACHT,outsideMarinas,yachtBlocked,yachtRay,yachtFloor,yachtDeck} from './yachtClub.ts';
import {lagoonBridges,lagoonBridgeBlocked,lagoonBridgeRay,type LagoonBridge} from './lagoonBridge.ts';
import {ENCLOSED_SHELTERS,REFERENCE_HEIGHTS} from './referenceSites.ts';
import {FacilityCollision,type ParkFacilities} from './facilityPlan.ts';
import {dossinBlocked,dossinRay,type DossinLayout} from './dossin.ts';
import {aquariumFloor,aquariumBlocked,aquariumRay,type AquariumLayout} from './aquarium.ts';
import {makeBeachProfiles,beachHeight,type BeachProfile} from './beachProfile.ts';
import {greenhouseBlocked,greenhouseRay,type ConservatoryLayout} from './conservatory.ts';
import {monumentSolids,rayMonument,type MonumentSolid} from './monumentCollision.ts';
import type {TerrainSampler,GroundSample} from '../../runtime/ride-core/src/terrain.ts';
import {districts,districtCollisionBuildings,districtHeight,greenwayHeight} from './detroitGround.ts';
import {RoadContactSurface} from './roadContactSurface.ts';
// Ground and normal queries run several times per physics step. Reject remote
// decks in world space before rotating the sample into each local frame.
// The radius of a rotated rectangle is bounded by the hypotenuse of its
// furthest local extents. Include both extra browser-only marina fingers.
const clubRadius=Math.max(75,...CLUB_PIERS.map(p=>1+Math.hypot(Math.abs(p.u)+p.width/2,Math.abs(p.v)+p.length/2)));
const yachtRadius=Math.max(150,...YACHT.piers.map(p=>1+Math.hypot(Math.abs(p.u)+p.width/2,Math.max(Math.abs(p.start),Math.abs(p.end)))));
const hillRadius=1+Math.hypot(floralClock.hillWidth,Math.abs(floralClock.hillOffset)+floralClock.hillDepth);
function nearClub(x:number,z:number){return Math.abs(x-BOAT_CLUB.x)<=clubRadius&&Math.abs(z-BOAT_CLUB.z)<=clubRadius;}
function nearYacht(x:number,z:number){return Math.abs(x-YACHT.center[0])<=yachtRadius&&Math.abs(z-YACHT.center[1])<=yachtRadius;}
function nearStairs(a:AquariumLayout,x:number,z:number){
 const s=a.stairs;if(!s)return false;
 const radius=1+s.width/2+Math.max(Math.abs(s.outsideStart),Math.abs(s.insideEnd));
 return Math.abs(x-a.center[0])<=radius&&Math.abs(z-a.center[1])<=radius;
}
export type Point=[number,number];
export function inside(x:number,z:number,p:Point[]){let c=false;for(let i=0,j=p.length-1;i<p.length;j=i++){const a=p[i],b=p[j];if((a[1]>z)!==(b[1]>z)&&x<(b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0])c=!c;}return c;}
export function segment(x:number,z:number,a:Point,b:Point){const dx=b[0]-a[0],dz=b[1]-a[1],l=dx*dx+dz*dz;const t=l?Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/l)):0;return{t,d:Math.hypot(x-a[0]-t*dx,z-a[1]-t*dz)};}
export type Landmark={id:string;name:string;x:number;z:number;kind:string;model?:string;radius?:number;height?:number;yaw?:number;viewDistance?:number;description?:string;reference?:string;indoor?:boolean};
export type Monument=Landmark & {model:string;radius:number;height:number;yaw:number};
export type ParkMap={lagoonHabitat?:{id:string;view:Point;look:Point;description:string};lakeHabitat?:{id:string;view:Point;look:Point;reference:string;description:string};historicHouses?:{id:string;name:string;center:Point;angle:number;view:Point;look:Point;description:string}[];facilities?:ParkFacilities;outerIslets?:{id:string;name:string;points:Point[]}[];entranceSign?:{id:string;point:Point;direction:number;source:string};landPolygons?:Point[][][];waterwayRoutes?:{id:string;name:string;points:Point[];width:number;widthEvidence:string}[];waterSources?:{id:string;name:string;points:Point[];holes:Point[][]}[];conservatory?:ConservatoryLayout;aquarium?:AquariumLayout;dossin?:DossinLayout;monuments?:Monument[];origin:Point;traffic?:{id:string;p:Point;kind:string;markings:string;direction:string}[];island:Point[];mainland:Point[];shoreline:Point[];bridge:{a:Point;b:Point;length:number;width:number;arches?:number};spawn:{x:number;z:number;heading:number};roads:{id:string;name:string;points:Point[];width:number;foot:boolean;bridge:boolean;surface:string;surfaceEvidence?:string;sidewalk?:boolean;highway?:string;oneway?:number;lanes?:number;maxspeed?:string;cycleTrack?:boolean;cycleSide?:string}[];buildings:{id:string;name:string;points:Point[];height:number}[];water:{id:string;name:string;points:Point[];holes:Point[][]}[];areas:{id:string;name:string;kind:string;points:Point[];holes?:Point[][]}[];landmarks:Landmark[];pois:any[]};

/** Cached bounds reject distant geometry before the exact, unchanged point/segment tests. */
type Bounds={minX:number;maxX:number;minZ:number;maxZ:number};
type ObstacleVector={x:number;y:number;z:number};
function bounds(points:Point[],padding=0):Bounds{let minX=Infinity,maxX=-Infinity,minZ=Infinity,maxZ=-Infinity;for(const [x,z]of points){minX=Math.min(minX,x);maxX=Math.max(maxX,x);minZ=Math.min(minZ,z);maxZ=Math.max(maxZ,z);}return{minX:minX-padding,maxX:maxX+padding,minZ:minZ-padding,maxZ:maxZ+padding};}
function inBounds(b:Bounds,x:number,z:number){return x>=b.minX&&x<=b.maxX&&z>=b.minZ&&z<=b.maxZ;}
const POLYGON_BAND_METRES=32,MAX_POLYGON_BANDS=4096,MAX_POLYGON_EDGE_REFERENCES=65536;
type PolygonQuery=Bounds&{length:number;firstBand:number;bands:number[][]|null};
/** Land/water rings are static after map preparation. A new ring array or a
 * changed point count rebuilds the query; same-length coordinate edits require
 * replacing the ring array, as the cached bounds also depend on its coordinates. */
function polygonQuery(points:Point[]):PolygonQuery{
 const b=bounds(points),firstBand=Math.floor(b.minZ/POLYGON_BAND_METRES),lastBand=Math.floor(b.maxZ/POLYGON_BAND_METRES),count=lastBand-firstBand+1;
 const query:PolygonQuery={...b,length:points.length,firstBand,bands:null};
 if(points.length<16||![b.minX,b.maxX,b.minZ,b.maxZ].every(Number.isFinite)||b.minX===b.maxX||b.minZ===b.maxZ||!Number.isSafeInteger(firstBand)||!Number.isSafeInteger(lastBand)||count<1||count>MAX_POLYGON_BANDS)return query;
 const bands:number[][]=Array.from({length:count},()=>[]);let references=0;
 for(let i=0,j=points.length-1;i<points.length;j=i++){
  const a=points[i],b=points[j];if(a[1]===b[1])continue;
  // Include both endpoint bands. The original strict crossing comparison below
  // decides vertices and boundaries; band membership only excludes distant edges.
  const first=Math.floor(Math.min(a[1],b[1])/POLYGON_BAND_METRES)-firstBand,last=Math.floor(Math.max(a[1],b[1])/POLYGON_BAND_METRES)-firstBand;
  references+=last-first+1;if(references>MAX_POLYGON_EDGE_REFERENCES)return query;
  for(let band=first;band<=last;band++)bands[band].push(i);
 }
 query.bands=bands;return query;
}
export type BoulderCollision={x:number;z:number;bottom:number;top:number;radius:number};
export class ParkTerrain implements TerrainSampler{
 readonly roadContact=new RoadContactSurface();
 private pedestrianSupport?:{sample(x:number,z:number,baseY:number,out:GroundSample):boolean};
 /** Static pedestrian tops share their rendered triangles. Keep height() as
  * the raw terrain used by road, building and prop construction. */
 registerPedestrianSupport(surface:{sample(x:number,z:number,baseY:number,out:GroundSample):boolean}){this.pedestrianSupport=surface;}
 readonly flightSolids=new FlightSolids();
 private readonly boulderCells=new Map<string,BoulderCollision[]>();
 /** Static mineral obstacles are always physical, regardless of graphics tier. */
 registerBoulders(boulders:readonly BoulderCollision[]){
  for(const b of boulders){
   if(![b.x,b.z,b.bottom,b.top,b.radius].every(Number.isFinite)||b.radius<=0||b.top<=b.bottom)throw Error('Invalid rock collider');
   const key=Math.floor(b.x/32)+','+Math.floor(b.z/32),list=this.boulderCells.get(key)||[];
   if(list.some(p=>p.x===b.x&&p.z===b.z))continue;
   list.push(b);this.boulderCells.set(key,list);this.rockNeighbourhood=undefined;
   this.flightSolids.add({...b,kind:'rock'});
  }
 }
 /** Rounded upper envelope of the registered mineral colliders. Only the dog
  * walks here. Scenery LOD and visibility cannot remove its footing. */
 shoreRockTop?:(x:number,z:number)=>number;
 rockTop(x:number,z:number){
  const surface=this.shoreRockTop?.(x,z);
  if(surface!==undefined&&Number.isFinite(surface))return surface;
  let top=-Infinity;
  for(let i=Math.floor((x-3)/32);i<=Math.floor((x+3)/32);i++)
   for(let j=Math.floor((z-3)/32);j<=Math.floor((z+3)/32);j++){
    const cell=this.boulderCells.get(i+','+j);
    if(!cell)continue;
    for(const b of cell){
     const q=((x-b.x)**2+(z-b.z)**2)/(1.14*b.radius)**2;
     if(q<1)top=Math.max(top,b.bottom+(b.top-b.bottom)*Math.sqrt(1-q));
    }
   }
  return top;
 }
 // The fifteen chassis samples and their substeps usually share one grid
 // neighbourhood. Cache its exact bucket order, never the collision result.
 private rockNeighbourhood?:{ix:number;iz:number;pad:number;cells:BoulderCollision[][]};
 /** Prove an empty four-metre half-extent for a single synchronous panel
  * motion. Each tested point and segment must still fit, padding included.
  * The caller checks the ground separately and keeps all rays >= 0.2 m
  * (the first land sample) on the normal path. Never persist this result. */
 emptyPanelFootprint(x:number,z:number){
  const native=ParkTerrain.prototype;
  if(Object.getPrototypeOf(this)!==native||this.height!==native.height||this.bridge!==native.bridge||
     this.footprintClearance!==native.footprintClearance||this.obstructed!==native.obstructed||
     this.raycastObstacle!==native.raycastObstacle||this.obstacleRay!==native.obstacleRay||
     this.boulderBlocked!==native.boulderBlocked||this.land!==native.land||
     !(Math.abs(x)<100000&&Math.abs(z)<100000))return false;
  // A half-metre of slack beyond the padded points covers rounding in
  // the short ray endpoints, including the squared-distance tests.
  const r=4.5,bridge=this.map.bridge;
  if(!(Math.abs(bridge.b[0]-bridge.a[0])>1||Math.abs(bridge.b[1]-bridge.a[1])>1))return false;
  if(x>=Math.min(bridge.a[0],bridge.b[0])-32&&x<=Math.max(bridge.a[0],bridge.b[0])+32&&
     z>=Math.min(bridge.a[1],bridge.b[1])-32&&z<=Math.max(bridge.a[1],bridge.b[1])+32)return false;
  // Building tests reject beyond 65 m plus the ray length. For points
  // allow the rotated walls, outlying signs, and twice the swept margin.
  for(const site of [this.map.aquarium,this.map.dossin,this.map.conservatory])
   if(site&&!(Math.abs(site.center[0]-x)>100||Math.abs(site.center[1]-z)>100))return false;
  if(!outsidePlaygrounds(x,z,10)||!outsideMarinas(x,z,10))return false;
  for(const rail of this.lagoonRails){
   const b=rail.bounds;
   if(!b||!(b.minX>x+16||b.maxX<x-16||b.minZ>z+16||b.maxZ<z-16))return false;
  }
  for(const m of this.monuments)if(!(m.radius>=0&&(Math.abs(x-m.x)>r+m.radius||Math.abs(z-m.z)>r+m.radius)))return false;
  for(const b of this.boxes)if(!(b.minX>x+r||b.maxX<x-r||b.minZ>z+r||b.maxZ<z-r))return false;
  for(const grid of [this.facilities,this.activityCollision]){
   const proto=FacilityCollision.prototype;
   if(Object.getPrototypeOf(grid)!==proto||grid.blocked!==proto.blocked||grid.ray!==proto.ray||
      grid.emptyFootprint!==proto.emptyFootprint||!grid.emptyFootprint(x,z,r))return false;
  }
  const small=this.smallBridges,sp=SmallBridgeCollision.prototype,flight=this.flightSolids,fp=FlightSolids.prototype;
  if(Object.getPrototypeOf(small)!==sp||small.blocked!==sp.blocked||small.ray!==sp.ray||
     small.emptyFootprint!==sp.emptyFootprint||!small.emptyFootprint(x,z,r)||
     Object.getPrototypeOf(flight)!==fp||flight.ray!==fp.ray||
     flight.emptyFootprint!==fp.emptyFootprint||!flight.emptyFootprint(x,z,r))return false;
  // For a margin below one metre the original point query visits exactly
  // the surrounding one-cell ring. Check all cells the box can touch.
  for(let i=Math.floor((x-r)/32)-1;i<=Math.floor((x+r)/32)+1;i++)
   for(let j=Math.floor((z-r)/32)-1;j<=Math.floor((z+r)/32)+1;j++)
    for(const p of this.boulderCells.get(i+','+j)??[])
     if(!(p.radius>=0&&(Math.abs(x-p.x)>r+p.radius||Math.abs(z-p.z)>r+p.radius)))return false;
  return true;
 }
 private boulderBlocked(x:number,z:number,margin=0){
  const ix=Math.floor(x/32),iz=Math.floor(z/32),pad=Math.ceil((Math.max(0,margin)+2.5)/32);
  let nearby=this.rockNeighbourhood;
  if(!nearby||nearby.ix!==ix||nearby.iz!==iz||nearby.pad!==pad){
   const cells:BoulderCollision[][]=[];
   for(let i=ix-pad;i<=ix+pad;i++)for(let j=iz-pad;j<=iz+pad;j++){
    const cell=this.boulderCells.get(i+','+j);
    if(cell)cells.push(cell);
   }
   this.rockNeighbourhood=nearby={ix,iz,pad,cells};
  }
  for(const cell of nearby.cells)for(const b of cell)if(Math.hypot(x-b.x,z-b.z)<b.radius+margin)return true;
  return false;
 }
 /** Only exact, reachable support triangles may authorize these centers. This
  * is an actor-specific query; the ordinary rider collision path is unchanged. */
 private boulderBlockedWithSupport(x:number,z:number,margin:number,supportRocks:readonly RockSupportCenter[]){
  const ix=Math.floor(x/32),iz=Math.floor(z/32),pad=Math.ceil((Math.max(0,margin)+2.5)/32);
  for(let i=ix-pad;i<=ix+pad;i++)for(let j=iz-pad;j<=iz+pad;j++)for(const b of this.boulderCells.get(i+','+j)||[]){
   if(supportRocks.some(p=>p.x===b.x&&p.z===b.z))continue;
   if(Math.hypot(x-b.x,z-b.z)<b.radius+margin)return true;
  }
  return false;
 }
 private polygonBounds=new WeakMap<Point[],PolygonQuery>();
 private deckSegments:{a:Point;b:Point;radius:number;bounds:Bounds}[]=[];
 contains(x:number,z:number,p:Point[]){
  let query=this.polygonBounds.get(p);if(!query||query.length!==p.length){query=polygonQuery(p);this.polygonBounds.set(p,query);}
  if(!inBounds(query,x,z))return false;
  const edges=query.bands?.[Math.floor(z/POLYGON_BAND_METRES)-query.firstBand];if(!edges)return inside(x,z,p);
  let c=false;for(let k=0;k<edges.length;k++){const i=edges[k],a=p[i],b=p[i===0?p.length-1:i-1];if((a[1]>z)!==(b[1]>z)&&x<(b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0])c=!c;}return c;
 }

 readonly lagoonRails:LagoonBridge[];
 readonly smallBridges:SmallBridgeCollision;
 readonly facilities:FacilityCollision;
 readonly activityCollision:FacilityCollision;
 readonly beaches:BeachProfile[];
 readonly decks:{points:Point[];width:number}[]=[];
 map:ParkMap;
 readonly monuments:MonumentSolid[];
 /** Narrow the original road and obstacle lists once per swept vehicle footprint. */
 footprintClearance(x:number,z:number,radius:number){
  const minX=x-radius,maxX=x+radius,minZ=z-radius,maxZ=z+radius;
  const overlaps=(b:Bounds)=>b.minX<=maxX&&b.maxX>=minX&&b.minZ<=maxZ&&b.maxZ>=minZ;
  const boxes=this.boxes.filter(overlaps),decks=this.deckSegments.filter(s=>overlaps(s.bounds));
  const clear=(px:number,pz:number,y:number,margin:number)=>this.land(px,pz,y,decks)&&!this.obstructed(px,pz,margin,boxes);
  const raycast=(origin:ObstacleVector,direction:ObstacleVector,max:number,half=.4)=>{
   const endX=origin.x+direction.x*max,endZ=origin.z+direction.z*max;
   const roundoff=8*Number.EPSILON*Math.max(1,Math.abs(origin.x),Math.abs(origin.z),Math.abs(endX),Math.abs(endZ),Math.abs(half));
   const pad=half+2*roundoff;
   const local=this.raycastObstacle===ParkTerrain.prototype.raycastObstacle&&max>=0&&half>=0&&Number.isFinite(max)&&
    Math.min(origin.x,endX)-pad>=minX&&Math.max(origin.x,endX)+pad<=maxX&&
    Math.min(origin.z,endZ)-pad>=minZ&&Math.max(origin.z,endZ)+pad<=maxZ;
   return local?this.obstacleRay(origin,direction,max,half,false,boxes,decks):this.raycastObstacle(origin,direction,max,half);
  };
  return Object.assign(clear,{raycast});
 }
 obstructed(x:number,z:number,margin=0,boxes=this.boxes){return this.boulderBlocked(x,z,margin)||this.smallBridges.blocked(x,z,margin)||this.activityCollision.blocked(x,z,margin)||playgroundBlocked(x,z,margin)||yachtBlocked(x,z,margin)||lagoonBridgeBlocked(this.lagoonRails,x,z,margin)||this.facilities.blocked(x,z,margin)||(this.map.dossin&&dossinBlocked(this.map.dossin,x,z,margin))||(this.map.aquarium&&aquariumBlocked(this.map.aquarium,x,z,margin))||(this.map.conservatory&&greenhouseBlocked(this.map.conservatory,x,z,margin))||boxes.some(b=>x>b.minX-margin&&x<b.maxX+margin&&z>b.minZ-margin&&z<b.maxZ+margin&&(!b.points||inside(x,z,b.points)||b.points.some((p,j)=>j>0&&segment(x,z,b.points![j-1],p).d<=margin)))||this.monuments.some(m=>Math.abs(x-m.x)<=m.radius+margin&&Math.hypot(x-m.x,z-m.z)<m.radius+margin); }
 obstructedWithRockSupport(x:number,z:number,margin:number,supportRocks:readonly RockSupportCenter[]){
  return this.boulderBlockedWithSupport(x,z,margin,supportRocks)||this.smallBridges.blocked(x,z,margin)||this.activityCollision.blocked(x,z,margin)||playgroundBlocked(x,z,margin)||yachtBlocked(x,z,margin)||lagoonBridgeBlocked(this.lagoonRails,x,z,margin)||this.facilities.blocked(x,z,margin)||(this.map.dossin&&dossinBlocked(this.map.dossin,x,z,margin))||(this.map.aquarium&&aquariumBlocked(this.map.aquarium,x,z,margin))||(this.map.conservatory&&greenhouseBlocked(this.map.conservatory,x,z,margin))||this.boxes.some(b=>x>b.minX-margin&&x<b.maxX+margin&&z>b.minZ-margin&&z<b.maxZ+margin&&(!b.points||inside(x,z,b.points)||b.points.some((p,j)=>j>0&&segment(x,z,b.points![j-1],p).d<=margin)))||this.monuments.some(m=>Math.hypot(x-m.x,z-m.z)<m.radius+margin);
 }
 private readonly connectedMainland:boolean;
 constructor(map:ParkMap,connectedMainland=false){this.map=map;this.connectedMainland=connectedMainland;this.activityCollision=new FacilityCollision({...map,facilities:activityFacilities()});this.lagoonRails=[...lagoonBridges(map),...waterfrontRails];this.facilities=new FacilityCollision(map);this.beaches=makeBeachProfiles(map);this.monuments=monumentSolids(map.monuments||[]);this.smallBridges=new SmallBridgeCollision(makeSmallBridgePlan(map,(x,z)=>this.height(x,z)));this.decks=map.roads.filter(r=>r.bridge||r.points.some(p=>map.water.some(w=>inside(p[0],p[1],w.points)&&!w.holes.some(h=>inside(p[0],p[1],h))))); for(const r of this.decks)for(let i=1;i<r.points.length;i++)this.deckSegments.push({a:r.points[i-1],b:r.points[i],radius:r.width*.5,bounds:bounds([r.points[i-1],r.points[i]],r.width*.5)}); const districtBuildings=new Set(connectedMainland?districtCollisionBuildings:[]);for(const b of [...map.buildings,...districtBuildings]){if(map.facilities?.sites.some(s=>s.id===b.id&&s.kind==='shelter')&&!ENCLOSED_SHELTERS.has(b.id))continue;if(b.id===YACHT.id||map.dossin?.ids.includes(b.id)||b.id===map.conservatory?.id||b.id===map.aquarium?.id)continue;if(b.id==='107208288'){
  this.monuments.push({x:livingstone.x,z:livingstone.z,radius:1.88*livingstoneWidthAt(2),height:.87});
 }const xs=b.points.map(p=>p[0]),zs=b.points.map(p=>p[1]);this.boxes.push({minX:Math.min(...xs),maxX:Math.max(...xs),minZ:Math.min(...zs),maxZ:Math.max(...zs),height:REFERENCE_HEIGHTS[b.id]??b.height,base:districtBuildings.has(b)?this.height(...b.points[0]):2,points:b.points});}}
 boxes:{minX:number;maxX:number;minZ:number;maxZ:number;height:number;base?:number;points?:Point[]}[]=[];
 bridge(x:number,z:number){const b=this.map.bridge,dx=b.b[0]-b.a[0],dz=b.b[1]-b.a[1],t=((x-b.a[0])*dx+(z-b.a[1])*dz)/(b.length*b.length),side=((x-b.a[0])*dz-(z-b.a[1])*dx)/b.length;return{t,side,active:t>=-1e-7&&t<=1+1e-7&&Math.abs(side)<=13.05};}
 height(x:number,z:number,referenceY?:number){
  const mainlandY=this.connectedMainland?(districtHeight(x,z)??greenwayHeight(x,z,referenceY)):undefined;
  if(mainlandY!==undefined)return mainlandY;
  const club=nearClub(x,z);
  if(club){
   if(clubPierDeck(x,z))return .87;
   if(clubQuay(x,z))return 2;
  }
  if(pierDeck(x,z))return 2.04;
  if(club||nearYacht(x,z)){
   const yacht=yachtFloor(x,z);if(yacht!==null)return yacht;
  }
  const aquarium=this.map.aquarium;
  if(aquarium&&nearStairs(aquarium,x,z)){
   const floor=aquariumFloor(aquarium,x,z);if(floor!==null)return floor;
  }
  const b=this.bridge(x,z),s=b.t*this.map.bridge.length;
  if(b.active){
   if(referenceY!==undefined&&referenceY<4)return 2;
   return 6+4*Math.sin(Math.PI*b.t);
  }
  const clockRise=Math.abs(x-floralClock.center[0])<=hillRadius&&Math.abs(z-floralClock.center[1])<=hillRadius?clockHillHeight(x,z)-2:0;
  if(s>=-180&&s<=this.map.bridge.length+110&&(s<0||s>this.map.bridge.length)){
   const smooth=(t:number)=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t);};
   const ramp=s<0?smooth((s+180)/180):1-smooth((s-this.map.bridge.length)/110);
   return 2+4*ramp*(1-smooth((Math.abs(b.side)-13)/25))+clockRise;
  }
  return beachHeight(this.beaches,x,z)+clockRise;
 }
 land(x:number,z:number,referenceY?:number,decks=this.deckSegments){
  if(this.connectedMainland&&x<0&&districts.water.some(r=>this.contains(x,z,r)))return false;
  const bridge=this.bridge(x,z).active,under=bridge&&referenceY!==undefined&&referenceY<4;
  if(bridge&&!under)return true;
  const club=nearClub(x,z);
  if(club&&(clubPierDeck(x,z)||clubQuay(x,z)))return true;
  if(pierDeck(x,z))return true;
  if((club||nearYacht(x,z))&&yachtDeck(x,z))return true;
  if(this.contains(x,z,this.map.mainland))return true;
  if(this.connectedMainland&&x<0&&districts.land.some(([outer,...holes])=>this.contains(x,z,outer)&&!holes.some(h=>this.contains(x,z,h))))return true;
  if(!under&&decks.some(s=>inBounds(s.bounds,x,z)&&segment(x,z,s.a,s.b).d<=s.radius))return true;
  return (this.contains(x,z,this.map.island)||(this.map.outerIslets||[]).some(i=>this.contains(x,z,i.points)))&&!this.map.water.some(w=>this.contains(x,z,w.points)&&!w.holes.some(h=>this.contains(x,z,h)));
 }
 sampleGround(x:number,z:number,out:GroundSample,referenceY?:number){out.height=this.height(x,z,referenceY);const step=.3,dx=(this.height(x+step,z,referenceY)-this.height(x-step,z,referenceY))/(step*2),dz=(this.height(x,z+step,referenceY)-this.height(x,z-step,referenceY))/(step*2),n=Math.hypot(dx,1,dz);out.normal.x=-dx/n;out.normal.y=1/n;out.normal.z=-dz/n;out.surface='pavement';out.offCourse=!this.land(x,z,referenceY);if(this.connectedMainland&&!out.offCourse)this.pedestrianSupport?.sample(x,z,out.height,out);return out;}
 raycast(o:{x:number;y:number;z:number},d:{x:number;y:number;z:number},max:number){if(Math.abs(d.y)<.00001)return null;let t=(this.height(o.x,o.z,o.y)-o.y)/d.y;for(let i=0;i<5;i++)t=(this.height(o.x+d.x*t,o.z+d.z*t,o.y)-o.y)/d.y;return t>=0&&t<=max?t:null;}
 raycastObstacle(o:{x:number;y:number;z:number},d:{x:number;y:number;z:number},max:number,half=.4){return this.obstacleRay(o,d,max,half,false);}
 // Camera clearance ignores the water travel boundary, but retains physical walls and rails.
 raycastCamera(o:{x:number;y:number;z:number},d:{x:number;y:number;z:number},max:number,half=.16){return this.obstacleRay(o,d,max,half,true);}
 /** Exact support geometry is checked by the actor before excluding its broad
  * rock cylinder. Buildings, gates, trees and every other rock remain solid. */
 raycastWithRockSupport(o:ObstacleVector,d:ObstacleVector,max:number,half:number,supportRocks:readonly RockSupportCenter[]){return this.obstacleRay(o,d,max,half,true,this.boxes,this.deckSegments,supportRocks);}
 raycastFlight(o:{x:number;y:number;z:number},d:{x:number;y:number;z:number},max:number,half=1.35){return this.obstacleRay(o,d,max,half,true);}
 raycastCompanion(o:ObstacleVector,d:ObstacleVector,max:number,half=.24){return this.obstacleRay(o,d,max,half,true,this.boxes,this.deckSegments,true);}
 private obstacleRay(o:ObstacleVector,d:ObstacleVector,max:number,half:number,flight:boolean,boxes=this.boxes,decks=this.deckSegments,supportRocks?:readonly RockSupportCenter[]|boolean){
  // Conservative swept bounds only reject buildings the ray cannot reach. Keep
  // the existing slab/polygon tests and their order, including appended towers.
  const endX=o.x+d.x*max,endZ=o.z+d.z*max;
  const roundoff=8*Number.EPSILON*Math.max(1,Math.abs(o.x),Math.abs(o.z),Math.abs(endX),Math.abs(endZ),Math.abs(half));
  const bounded=max>=0&&half>=0&&Number.isFinite(max)&&Number.isFinite(roundoff);
  const minX=Math.min(o.x,endX)-roundoff,maxX=Math.max(o.x,endX)+roundoff,minZ=Math.min(o.z,endZ)-roundoff,maxZ=Math.max(o.z,endZ)+roundoff;
  let hit=Math.min(this.smallBridges.ray(o,d,max,half)??max+1,bridgeRay(this.map,o,d,max,half)??max+1, this.flightSolids.ray(o,d,max,half,supportRocks)??max+1,playgroundRay(o,d,max,half,flight)??max+1,yachtRay(o,d,max,half,flight)??max+1,this.facilities.ray(o,d,max,half)??max+1,this.activityCollision.ray(o,d,max,half)??max+1,lagoonBridgeRay(this.lagoonRails,o,d,max,half)??max+1);for(const b of boxes){if(bounded&&(maxX<b.minX-half||minX>b.maxX+half||maxZ<b.minZ-half||minZ>b.maxZ+half))continue;const base=b.base??2;if(Math.min(o.y,o.y+d.y*max)>base+b.height+.2||Math.max(o.y,o.y+d.y*max)<base)continue;let t0=0,t1=max;for(const [p,v,lo,hi]of [[o.x,d.x,b.minX-half,b.maxX+half],[o.z,d.z,b.minZ-half,b.maxZ+half],[o.y,d.y,base,base+b.height]]){if(Math.abs(v)<1e-7){if(p<lo||p>hi){t0=max+1;break;}}else{const a=(lo-p)/v,c=(hi-p)/v;t0=Math.max(t0,Math.min(a,c));t1=Math.min(t1,Math.max(a,c));}}if(t0<=t1&&t0<hit){if(!b.points)hit=t0;else{const end=Math.min(t1,max),steps=Math.max(1,Math.ceil((end-t0)/.15));for(let i=0;i<=steps;i++){const t=t0+(end-t0)*i/steps,x=o.x+d.x*t,z=o.z+d.z*t;if(inside(x,z,b.points)||b.points.some((p,j)=>j>0&&segment(x,z,b.points![j-1],p).d<=half)){hit=t;break;}}}}}

 for(const m of this.monuments){const t=rayMonument(o,d,max,m,half);if(t!==null&&t<hit)hit=t;}
 if(this.map.conservatory){const t=greenhouseRay(this.map.conservatory,o,d,Math.min(max,hit),half);if(t!==null&&t<hit)hit=t;}
 if(this.map.aquarium){const t=aquariumRay(this.map.aquarium,o,d,Math.min(max,hit),half);if(t!==null&&t<hit)hit=t;}
 if(this.map.dossin){const t=dossinRay(this.map.dossin,o,d,Math.min(max,hit),half);if(t!==null&&t<hit)hit=t;}
 // Keep riders on the bridge deck and out of river/lagoon water.
 if(!flight)for(let t=.2;t<=Math.min(max,hit);t+=.35){
  const x=o.x+d.x*t,z=o.z+d.z*t;
  if(!this.land(x,z,o.y,decks)){hit=t;break;}
 }
 return hit<=max?hit:null;
 }
}
