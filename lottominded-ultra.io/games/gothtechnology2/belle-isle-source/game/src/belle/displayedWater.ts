import * as T from 'three';
import {DETROIT_RIVER_REALISM_ENABLED,getDetroitRiverPresentation} from './detroitRiverEnvironment.ts';
import {inside,type ParkMap,type ParkTerrain} from './terrain.ts';
import {riverWaveHeight} from './riverWaves.ts';
import {RIVER_PATCH_SIZE,RIVER_PATCH_SEGMENTS} from './riverPatch.ts';
import {getWorldWeather} from './weatherRegistry.ts';

export const WATER_CELL=RIVER_PATCH_SIZE/RIVER_PATCH_SEGMENTS;
export const INLAND_WATER_DATUM=1.05;
type WaterTerrain=Pick<ParkTerrain,'land'>&Partial<Pick<ParkTerrain,'contains'>>;
export type DisplayedWaterFrame=Readonly<{sequence:number;scale?:number;time:number;centreX:number;centreZ:number;flat:boolean;running:boolean;reducedMotion:boolean}>;
export type WaterSample={height:number;dx:number;dz:number;normalX:number;normalY:number;normalZ:number;datum:0|1.05;inland:boolean};
export type WaterPose={height:number;pitch:number;roll:number;datum:0|1.05;bow:number;stern:number;positiveSide:number;negativeSide:number};
export const newWaterSample=():WaterSample=>({height:0,dx:0,dz:0,normalX:0,normalY:1,normalZ:0,datum:0,inland:false});
export const newWaterPose=():WaterPose=>({height:0,pitch:0,roll:0,datum:0,bow:0,stern:0,positiveSide:0,negativeSide:0});
const finite=(n:number,fallback=0)=>Number.isFinite(n)?n:fallback;

/** Exactly the existing river vertex shader, including its square edge fade.
 * Between those vertices the visible water is triangular, not analytic. */
export function displayedRiverVertex(x:number,z:number,frame:DisplayedWaterFrame){
 if(frame.flat)return 0;
 const distance=Math.max(Math.abs(x-frame.centreX),Math.abs(z-frame.centreZ));
 if(distance>=195*(frame.scale??1))return 0;
 const a=Math.max(0,Math.min(1,(distance/(frame.scale??1)-165)/30)),edge=1-a*a*(3-2*a);
 return riverWaveHeight(x,z,frame.time)*edge;
}
// Wake triangles repeatedly query the same cells. Cache the four exact
// corner values (including addition order) in a bounded direct-mapped table.
// View changes and clock rewinds invalidate all entries in constant time.
const heights=new Float64Array(4096),ids=new Int32Array(1024),versions=new Uint32Array(1024);
let version=0,lastX=NaN,lastZ=NaN,lastT=NaN,lastSize=NaN;
export function sampleDisplayedRiver(x:number,z:number,frame:DisplayedWaterFrame,out:WaterSample=newWaterSample()){
 out.datum=0;out.inland=false;
 const half=200*(frame.scale??1),cell=WATER_CELL*(frame.scale??1);
 if(frame.flat||Math.max(Math.abs(x-frame.centreX),Math.abs(z-frame.centreZ))>=half){
  out.height=out.dx=out.dz=out.normalX=out.normalZ=0;out.normalY=1;return out;
 }
 const originX=frame.centreX-half,originZ=frame.centreZ-half;
 const gx=(x-originX)/cell,gz=(z-originZ)/cell,ix=Math.floor(gx),iz=Math.floor(gz),u=gx-ix,v=gz-iz;
 if(lastX!==originX||lastZ!==originZ||lastT!==frame.time||lastSize!==cell){
  lastX=originX;lastZ=originZ;lastT=frame.time;lastSize=cell;
  if(++version>0xffffffff){version=1;versions.fill(0);}
 }
 const id=iz*256+ix,slot=(ix+iz*53)&1023,k=slot*4;
 if(ids[slot]!==id||versions[slot]!==version){
  const bx=originX+ix*cell,bz=originZ+iz*cell;
  heights[k]=displayedRiverVertex(bx,bz,frame);heights[k+1]=displayedRiverVertex(bx+cell,bz,frame);
  heights[k+2]=displayedRiverVertex(bx,bz+cell,frame);heights[k+3]=displayedRiverVertex(bx+cell,bz+cell,frame);
  ids[slot]=id;versions[slot]=version;
 }
 const h00=heights[k],h10=heights[k+1],h01=heights[k+2];
 if(u+v<=1){out.height=h00+(h10-h00)*u+(h01-h00)*v;out.dx=(h10-h00)/cell;out.dz=(h01-h00)/cell;}
 else{const h11=heights[k+3];out.height=h11+(h01-h11)*(1-u)+(h10-h11)*(1-v);out.dx=(h11-h01)/cell;out.dz=(h11-h10)/cell;}
 const length=Math.hypot(out.dx,1,out.dz);out.normalX=-out.dx/length;out.normalY=1/length;out.normalZ=-out.dz/length;return out;
}

/** One scene owns one displayed field. Main locks a frame before simulation;
 * every world view then consumes that same clock, quality and grid. The old
 * camera/time behavior remains available for standalone warmups and tools. */
export class DisplayedWaterSurface{
 private riverPatches=new Set<(x:number,z:number,frame:DisplayedWaterFrame,out:WaterSample)=>boolean>();
 /** Optional rendered shoreline meshes have their own fixed grid. Contacts
  * sample those same triangles; ordinary scenes retain the original field. */
 registerRiverPatch(sample:(x:number,z:number,frame:DisplayedWaterFrame,out:WaterSample)=>boolean){this.riverPatches.add(sample);return()=>this.riverPatches.delete(sample);}
 sampleRiver(x:number,z:number,frame:DisplayedWaterFrame,out:WaterSample=newWaterSample()){
  for(const patch of this.riverPatches)if(patch(x,z,frame,out))return out;
  return sampleDisplayedRiver(x,z,frame,out);
 }
 private regions:{points:ParkMap['water'][number]['points'];holes:ParkMap['water'][number]['holes'];minX:number;maxX:number;minZ:number;maxZ:number}[];
 private frame:DisplayedWaterFrame=Object.freeze({sequence:0,time:0,centreX:0,centreZ:0,flat:false,running:true,reducedMotion:false});
 adaptive=false;
 private spacing(y:number){return this.adaptive&&this.quality!=='smooth'?.64+.36*T.MathUtils.smoothstep(y,5,40):1;}
 private preparedKey=NaN;private nextSequence=0;private quality='high';private scratch=newWaterSample();
 private readonly contains:typeof inside;
 readonly map:Pick<ParkMap,'water'|'island'|'mainland'|'outerIslets'>;private terrain?:WaterTerrain;
 constructor(map:Pick<ParkMap,'water'|'island'|'mainland'|'outerIslets'>,terrain?:WaterTerrain){
  this.map=map;this.terrain=terrain;
  this.contains=terrain?.contains?.bind(terrain)??inside;
  this.regions=(map.water??[]).map(w=>({points:w.points,holes:w.holes??[],minX:Math.min(...w.points.map(p=>p[0])),maxX:Math.max(...w.points.map(p=>p[0])),minZ:Math.min(...w.points.map(p=>p[1])),maxZ:Math.max(...w.points.map(p=>p[1]))}));
 }
 snapshot(){return this.frame;}
 setQuality(q:string){this.quality=q;if(this.frame.flat!==(q==='smooth'))this.frame=Object.freeze({...this.frame,flat:q==='smooth'});}
 prepare(key:number,x:number,z:number,time=key,running=true,reducedMotion=false,altitude=0){
  this.preparedKey=key;this.frame=Object.freeze({sequence:++this.nextSequence,time:finite(time),scale:this.spacing(altitude),centreX:Math.round(finite(x)/2)*2,centreZ:Math.round(finite(z)/2)*2,flat:this.quality==='smooth',running,reducedMotion});return this.frame;
 }
 /** An unprepared world/warmup can still select its own view. A prepared main
  * frame cannot be retimed or recentered by another split/Photo/VR view. */
 forView(key:number,x:number,z:number,time=key,running=true,reducedMotion=false,altitude=0){
  if(this.preparedKey===key)return this.frame;
  this.frame=Object.freeze({sequence:++this.nextSequence,time:finite(time),scale:this.spacing(altitude),centreX:Math.round(finite(x)/2)*2,centreZ:Math.round(finite(z)/2)*2,flat:this.quality==='smooth',running,reducedMotion});return this.frame;
 }
 datum(x:number,z:number):0|1.05{
  for(const w of this.regions)if(x>=w.minX&&x<=w.maxX&&z>=w.minZ&&z<=w.maxZ&&this.contains(x,z,w.points)&&!w.holes.some(h=>this.contains(x,z,h)))return INLAND_WATER_DATUM;
  return 0;
 }
 isWater(x:number,z:number){
  if(this.terrain)return !this.terrain.land(x,z,this.datum(x,z));
  if(this.datum(x,z))return true;
  return !inside(x,z,this.map.island??[])&&!inside(x,z,this.map.mainland??[])&&!(this.map.outerIslets??[]).some(p=>inside(x,z,p.points));
 }
 sample(x:number,z:number,out:WaterSample=newWaterSample()){
  if(this.datum(x,z)){out.height=out.datum=INLAND_WATER_DATUM;out.inland=true;out.dx=out.dz=out.normalX=out.normalZ=0;out.normalY=1;return out;}
  return this.sampleRiver(x,z,this.frame,out);
 }
 height(x:number,z:number){return this.sample(x,z,this.scratch).height;}
}

const surfaces=new WeakMap<T.Scene,DisplayedWaterSurface>(),eye=new T.Vector3();
const viewContacts=new WeakMap<T.Scene,Set<()=>void>>();
/** Refresh contact-only presentation after a view selects its water field.
 * Callbacks must not advance vessel physics, weather, or animation clocks. */
export function observeDisplayedWaterView(scene:T.Scene,callback:()=>void){
 let contacts=viewContacts.get(scene);if(!contacts){contacts=new Set();viewContacts.set(scene,contacts);}
 contacts.add(callback);return()=>{contacts!.delete(callback);if(!contacts!.size)viewContacts.delete(scene);};
}
export function registerDisplayedWater(scene:T.Scene,map:ParkMap,terrain?:WaterTerrain){
 const existing=surfaces.get(scene);if(existing)return existing;
 const surface=new DisplayedWaterSurface(map,terrain);surfaces.set(scene,surface);return surface;
}
export function getDisplayedWater(scene:T.Scene){return surfaces.get(scene);}
/** Select the same visual clock for hull samples taken before the pilot camera moves. */
export function selectRiverHullView(scene:T.Scene,surface:DisplayedWaterSurface,key:number,x:number,z:number){
 const weather=getWorldWeather(scene)?.getSnapshot(),river=getDetroitRiverPresentation(scene);
 return surface.forView(key,x,z,weather?.visualTime??river?.time??key,weather?.running??river?.running??true,weather?.reducedMotion??river?.reducedMotion??false);
}
export function prepareDisplayedWaterFrame(scene:T.Scene,camera:T.Camera,fallbackTime:number){
 const surface=surfaces.get(scene);if(!surface)return undefined;
 const weather=getWorldWeather(scene)?.getSnapshot(),river=DETROIT_RIVER_REALISM_ENABLED?getDetroitRiverPresentation(scene):undefined;camera.getWorldPosition(eye);
 const frame=surface.prepare(fallbackTime,eye.x,eye.z,weather?.visualTime??river?.time??fallbackTime,weather?.running??river?.running??true,weather?.reducedMotion??river?.reducedMotion??false,eye.y);
 for(const update of viewContacts.get(scene)??[])update();
 return frame;
}
type WaterViewWorld={update:(clock:number,x:number,z:number,camera:T.Camera,running?:boolean,allowDeferred?:boolean)=>void};
/** Co-op and races own cameras separate from the ordinary riding camera.
 * Prepare each actual view before contacts/culling, retaining one weather time. */
export function withDisplayedWaterView<World extends WaterViewWorld>(scene:T.Scene,world:World,needsViewPreparation:()=>boolean=()=>true):World{
 const update=world.update.bind(world);
 return {...world,update(clock:number,x:number,z:number,camera:T.Camera,running?:boolean,allowDeferred?:boolean){
  if(needsViewPreparation())prepareDisplayedWaterFrame(scene,camera,clock);
  update(clock,x,z,camera,running,allowDeferred);
 }};
}
export function sampleWaterPose(surface:DisplayedWaterSurface,x:number,z:number,heading:number,length:number,beam:number,out:WaterPose=newWaterPose()){
 const s=Math.sin(heading),c=Math.cos(heading),fore=Math.max(.05,length*.4),side=Math.max(.05,beam*.4);
 out.height=surface.height(x,z);out.datum=surface.datum(x,z);
 out.bow=surface.height(x+s*fore,z+c*fore);out.stern=surface.height(x-s*fore,z-c*fore);
 out.positiveSide=surface.height(x+c*side,z-s*side);out.negativeSide=surface.height(x-c*side,z+s*side);
 out.pitch=-Math.atan2(out.bow-out.stern,fore*2)||0;out.roll=Math.atan2(out.positiveSide-out.negativeSide,side*2)||0;return out;
}

/** The five hull probes of a moored boat stay at the same map coordinates.
 * Only the river vertices underneath them change with each displayed frame. */
export function fixedWaterPose(surface:DisplayedWaterSurface,x:number,z:number,heading:number,length:number,beam:number){
 const s=Math.sin(heading),c=Math.cos(heading),fore=Math.max(.05,length*.4),side=Math.max(.05,beam*.4);
 const scratch=newWaterSample();
 function probe(px:number,pz:number){
  const datum=surface.datum(px,pz);
  return (frame:DisplayedWaterFrame)=>datum||surface.sampleRiver(px,pz,frame,scratch).height;
 }
 const datum=surface.datum(x,z),centre=probe(x,z),bow=probe(x+s*fore,z+c*fore),stern=probe(x-s*fore,z-c*fore);
 const positive=probe(x+c*side,z-s*side),negative=probe(x-c*side,z+s*side);
 return (frame:DisplayedWaterFrame,out:WaterPose)=>{
  out.datum=datum;out.height=centre(frame);out.bow=bow(frame);out.stern=stern(frame);
  out.positiveSide=positive(frame);out.negativeSide=negative(frame);
  out.pitch=-Math.atan2(out.bow-out.stern,fore*2)||0;out.roll=Math.atan2(out.positiveSide-out.negativeSide,side*2)||0;
  return out;
 };
}
