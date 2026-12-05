import type {ParkTerrain} from './terrain.ts';
import type {DisplayedWaterSurface} from './displayedWater.ts';
import {createBeachShelf} from './shorelineDepth.ts';
import {makeBeachProfiles} from './beachProfile.ts';
import {getRockContactSurface,type RockContact} from './rockContacts.ts';
import {HERO_WATER_LIMITS,heroEntryPoint,heroWaterPathClear,type HeroWaterEnvironment,type HeroSwimEntry,type HeroWaterSample} from './heroSwimming.ts';

/** Swim support uses the displayed beach triangles and physical terrain. The
 * original land-only riding, vessel survey, and navigation envelope stay intact. */
export function createHeroSwimmingNavigation(terrain:ParkTerrain,surface:DisplayedWaterSurface){
 const shelf=createBeachShelf(terrain.map,(x,z)=>surface.datum(x,z)===0&&surface.isWater(x,z));
 const radius=HERO_WATER_LIMITS.radius,footprint=[[0,0],[radius*.7,0],[-radius*.7,0],[0,radius*.7],[0,-radius*.7]] as const;
 function support(x:number,z:number,referenceY:number){
  const rocks=getRockContactSurface(terrain);if(!rocks)return null;
  const hit=rocks.sample(x,z,referenceY+HERO_WATER_LIMITS.step+.025,1.2);
  if(!hit||hit.normal.y<HERO_WATER_LIMITS.minimumNormalY||hit.y-referenceY>HERO_WATER_LIMITS.step||hit.y<referenceY-.7)return null;
  // Only a sufficiently broad exact triangle patch permits cylinder exemption.
  for(const [dx,dz]of footprint){const p=rocks.sample(x+dx,z+dz,hit.y+.35,.7);if(!p||p.id!==hit.id||p.normal.y<HERO_WATER_LIMITS.minimumNormalY||Math.abs(p.y-hit.y)>.20)return null;}
  return hit;
 }
 function sample(x:number,z:number,referenceY:number):HeroWaterSample|null{
  if(![x,z,referenceY].every(Number.isFinite))return null;
  const water=surface.sample(x,z),wet=surface.isWater(x,z),bed=wet?shelf.sample(x,z):null;
  if(wet&&(!bed||water.datum!==0))return null;
  let floor=wet?bed!.bedHeight:terrain.height(x,z,referenceY),tag:HeroWaterSample['tag']=wet?'Water-Surface':'Ground',normalY=1;
  const rock=support(x,z,referenceY),centers=rock?[rock.collider]:[];
  if(terrain.obstructedWithRockSupport(x,z,radius,centers))return null;
  if(rock&&rock.y>floor){floor=rock.y;normalY=rock.normal.y;tag='Rock';}
  else if(!wet){
   // The generic terrain has no underwater bathymetry. A derivative straddling
   // the beach must sample its rendered shelf, not the legacy 2 m land default.
   const ground=(px:number,pz:number)=>surface.isWater(px,pz)?shelf.sample(px,pz)?.bedHeight??floor:terrain.height(px,pz,referenceY);
   const step=.18,dx=(ground(x+step,z)-ground(x-step,z))/(2*step),dz=(ground(x,z+step)-ground(x,z-step))/(2*step);normalY=1/Math.hypot(dx,1,dz);
  }
  return{floor,surface:water.height,wet:wet&&floor<water.height,dx:water.dx,dz:water.dz,tag,normalY};
 }
 const environment:HeroWaterEnvironment={sample,
  clear(from,to,half){
   const dx=to.x-from.x,dy=to.y-from.y,dz=to.z-from.z,length=Math.hypot(dx,dy,dz);if(length<1e-8)return true;
   const direction={x:dx/length,y:dy/length,z:dz/length},a=support(from.x,from.z,from.y),b=support(to.x,to.z,to.y),centers=[a?.collider,b?.collider].filter((p):p is RockContact['collider']=>!!p),rocks=getRockContactSurface(terrain);
   for(const lift of [.30,.78,1.26,1.57]){
    const origin={x:from.x,y:from.y+lift,z:from.z},hit=terrain.raycastWithRockSupport(origin,direction,length,half,centers);
    if(hit!==null&&hit<=length+1e-6)return false;
    // Exempted supporting cylinders never exempt their actual rendered rock.
    if(rocks&&centers.length){
     const transverse=Math.hypot(dx,dz),sx=transverse?dz/transverse:1,sz=transverse?-dx/transverse:0;
     for(const offset of [-half,0,half])if(rocks.raycast({x:origin.x+sx*offset,y:origin.y,z:origin.z+sz*offset},direction,length))return false;
    }
   }
   return true;
  },
  exitGround(x,z,originY,maxDrop){
   if(![x,z,originY,maxDrop].every(Number.isFinite)||maxDrop<=0||maxDrop>12)return null;
   const ray=terrain.raycast({x,y:originY,z},{x:0,y:-1,z:0},maxDrop),rock=getRockContactSurface(terrain)?.sample(x,z,originY,maxDrop);
   // In open water the legacy ground ray hits a virtual 2 m datum. It is not
   // an exit surface and cannot hide a genuine emerged rock top below it.
   const terrainY=ray===null||surface.isWater(x,z)?-Infinity:originY-ray,y=rock&&rock.y>terrainY?rock.y:terrainY;if(!Number.isFinite(y))return null;
   const s=sample(x,z,y);if(!s||s.wet||s.normalY<HERO_WATER_LIMITS.minimumNormalY||Math.abs(s.floor-y)>.03)return null;
   // A dry coordinate alone is insufficient: check a complete supporting base
   // and headroom, preserving rocks, gates, roofs, rails and physical walls.
   for(const [dx,dz]of footprint){const q=sample(x+dx,z+dz,y);if(!q||q.wet||Math.abs(q.floor-y)>.20||q.normalY<HERO_WATER_LIMITS.minimumNormalY)return null;}
   const supported=rock&&Math.abs(rock.y-y)<.03?[rock.collider]:[];
   if(terrain.raycastWithRockSupport({x,y:y+.30,z},{x:0,y:1,z:0},1.38,radius,supported)!==null)return null;
   if(getRockContactSurface(terrain)?.raycast({x,y:y+.30,z},{x:0,y:1,z:0},1.38))return null;
   return{x,y,z};
  }
 };
 const entries:HeroSwimEntry[]=[];
 for(const profile of makeBeachProfiles(terrain.map))for(const edge of profile.waterside){
  const dx=edge.b[0]-edge.a[0],dz=edge.b[1]-edge.a[1],length=Math.hypot(dx,dz);if(length<5)continue;
  const count=Math.max(1,Math.ceil(length/12));
  for(let i=0;i<count;i++){
   const t=(i+.5)/count,x=edge.a[0]+dx*t,z=edge.a[1]+dz*t,nx=dz/length,nz=-dx/length,side=surface.isWater(x+nx,z+nz)?1:surface.isWater(x-nx,z-nz)?-1:0;if(!side)continue;
   const entry:HeroSwimEntry={id:profile.id+':hero:'+i+':'+entries.length,x,z,nx:nx*side,nz:nz*side,distance:24},dry=heroEntryPoint(entry,-HERO_WATER_LIMITS.entryInset),water=heroEntryPoint(entry,entry.distance),start=sample(dry.x,dry.z,terrain.height(dry.x,dry.z));
   const end=sample(water.x,water.z,-HERO_WATER_LIMITS.surfaceDraft);
   if(!start||start.wet||!end?.wet||end.surface-end.floor<HERO_WATER_LIMITS.diveDepth||!environment.exitGround(dry.x,dry.z,start.floor+2,4)||!heroWaterPathClear(environment,{...dry,y:start.floor},water))continue;
   entries.push(entry);
  }
 }
 return{entries,environment};
}
