// A fictional training basin, not surveyed Detroit River bathymetry.
import {createZSurfaceSampler} from './seabreacherZSurface.mjs';
const basin=Object.freeze({"halfWidth":30,"halfLength":40,"floorDepth":14,"hullRadius":3,"hullHalfHeight":1.5,"aerialCeiling":12,"habitatX":8,"habitatZ":8,"habitatDepth":8,"habitatBounds":{"minX":5.6,"maxX":10.4,"minZ":5.6,"maxZ":10.8,"minDepth":6,"maxDepth":14},"dock":{"id":"training-observation-station","x":8,"z":14,"depth":8,"heading":0}});
Object.freeze(basin.habitatBounds);Object.freeze(basin.dock);
function segmentBox(a,b,box){
 let lo=0,hi=1;
 for(const [key,min,max] of [['x',box.minX,box.maxX],['z',box.minZ,box.maxZ],['depth',box.minDepth,box.maxDepth]]){
  const d=b[key]-a[key];if(Math.abs(d)<1e-9){if(a[key]<min||a[key]>max)return false;continue;}
  const t0=(min-a[key])/d,t1=(max-a[key])/d;lo=Math.max(lo,Math.min(t0,t1));hi=Math.min(hi,Math.max(t0,t1));if(lo>hi)return false;
 }
 return true;
}
function createTrainingBasin(){
 const b=basin,r=b.hullRadius,h=b.hullHalfHeight,o=b.habitatBounds;
 const expanded={minX:o.minX-r,maxX:o.maxX+r,minZ:o.minZ-r,maxZ:o.maxZ+r,minDepth:o.minDepth-h,maxDepth:o.maxDepth+h};
 const within=(x,z)=>Number.isFinite(x)&&Number.isFinite(z)&&Math.abs(x)<=b.halfWidth-r&&Math.abs(z)<=b.halfLength-r;
 const valid=p=>p&&within(p.x,p.z)&&Number.isFinite(p.depth)&&Number.isFinite(p.heading)&&p.depth>=0&&p.depth<=b.floorDepth-h;
 const waveSample=createZSurfaceSampler({minX:-b.halfWidth,maxX:b.halfWidth,minZ:-b.halfLength,maxZ:b.halfLength});let surfaceState=null;
 const surface=(x,z,simulationTime=surfaceState?.simulationTime??0)=>{
  if(!within(x,z))return undefined;
  if(!surfaceState?.enabled)return {kind:'authored-flat-training-water',height:0,normal:{x:0,y:1,z:0}};
  const time=surfaceState.time+(surfaceState.reduced?0:simulationTime-surfaceState.simulationTime);
  return waveSample(x,z,{...surfaceState,time});
 };
 const sample=(x,z,time)=>within(x,z)?{wet:true,bottomDepth:b.floorDepth+(surface(x,z,time)?.height??0),surfaceClear:!(x>=expanded.minX&&x<=expanded.maxX&&z>=expanded.minZ&&z<=expanded.maxZ),fishNear:Math.hypot(x+9,z-4)<7}:undefined;
 const airValid=p=>p&&within(p.x,p.z)&&Number.isFinite(p.altitude)&&Number.isFinite(p.heading)&&p.altitude>=0&&Number.isFinite(p.y??p.altitude)&&(p.y??p.altitude)>=-.3&&(p.y??p.altitude)<=b.aerialCeiling-h;
 // Closed rectangular training airspace. Its hull-inset extent is convex, so
 // checked endpoints certify the complete segment; no geographic authority.
 const aerialSweep=(a,c)=>!!(airValid(a)&&airValid(c));
 return {sample,surface,aerialSweep,setSurfaceState(state){surfaceState=state?{...state,vessel:{...state.vessel},forward:{...state.forward}}:null;},sweep:(a,c)=>!!(valid(a)&&valid(c)&&!segmentBox(a,c,expanded)),dock:()=>({...b.dock})};
}
export {basin as SEABREACHER_TRAINING_BASIN,createTrainingBasin};
