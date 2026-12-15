import {Object3D} from 'three';

/** Render-only budgets: no collision, gameplay, or route rules change. */
export const islandRenderOrder={ground:-102,river:-101,sky:-100} as const;
/** Limit redundant directional shadow-map submissions while retaining full
 * map resolution, every caster, and the original world geometry.
 * Clock values are simulation seconds; resets cover a sky/quality transition. */
export class ShadowMapCadence {
 private last=-Infinity;
 private previousViewClock=-Infinity;
 private lastX=0;
 private lastZ=0;
 private framesSinceRefresh=0;
 private readonly interval:number;
 constructor(interval=1/10){this.interval=interval;}
 shouldRefresh(clock:number,x=0,z=0):boolean{
  if(!Number.isFinite(clock))return true;
  if(clock===this.previousViewClock)return false;
  this.previousViewClock=clock;
  this.framesSinceRefresh++;
  // A slow view can consume the entire time interval on its own. Leave one
  // color-only frame between shadow updates so the next frame can recover.
  // Camera jumps and world resets still get a fresh map on their first frame.
  const relocated=Math.hypot(x-this.lastX,z-this.lastZ)>20;
  if(!Number.isFinite(this.last)||clock<this.last||relocated||
     (this.framesSinceRefresh>=2&&clock-this.last>=this.interval)){
   this.last=clock;
   this.lastX=x;
   this.lastZ=z;
   this.framesSinceRefresh=0;
   return true;
  }
  return false;
 }
 reset(){this.last=this.previousViewClock=-Infinity;this.framesSinceRefresh=0;}
}


export type WorldPerformanceTier='smooth'|'automatic'|'high';

/** Fewer shadow texels on high quality; the 110m caster budget keeps
 * near-rider shadows while avoiding irrelevant geometry submissions.
 * Smooth retains contact shadows instead of a directional shadow map. */
/** Software WebGL cannot sustain large shadow-texture raster passes at dense bridges.
 * Native GPU quality remains unchanged; the software renderer retains real mapped shadows. */
export function softwareWebGLRenderer(description:string):boolean{
 return /swiftshader|llvmpipe|softpipe|software rasterizer/i.test(description);
}
export function directionalShadowResolution(quality:WorldPerformanceTier,software=false,ultra=false):number{
 if(software&&quality!=='smooth')return 768;
 return quality==='high'?(ultra?2048:1536):1024;
}
export function directionalCasterEligible(quality:WorldPerformanceTier,distance:number,radius:number,authored:boolean):boolean{
 if(!authored||quality==='smooth'||!Number.isFinite(distance)||!Number.isFinite(radius))return false;
 const reach=quality==='high'?110:85;
 return distance<=reach+Math.max(0,radius);
}

/** Co-op's 2–4 viewports have different culling, but share a single
 * world clock. Gate only position-independent work, not per-eye scenery. */
export class WorldFrameWork{
 private lastClock:number|undefined;
 begin(clock:number):boolean{
  if(!Number.isFinite(clock))return true;
  if(this.lastClock===clock)return false;
  this.lastClock=clock;
  return true;
 }
 reset(){this.lastClock=undefined;}
}

/** One or two desktop co-op cameras retain mapped shadows. On coarse
 * pointer devices, use the already-present contact shadows for every pane. */
export function coopMappedShadows(viewCount:number,coarsePointer:boolean):boolean{
 return viewCount<3&&!coarsePointer;
}

/** Large optional landmark preparation must not compete for texture uploads or
 * shader compilation in the same travel frame. Work is never dropped; failures
 * release the lane so the remaining nearby scenery can still prepare. */
export class ScenePreparationQueue {
 private tail:Promise<void>=Promise.resolve();
 run<T>(prepare:()=>Promise<T>):Promise<T>{
  const active=this.tail.then(prepare);
  this.tail=active.then(()=>undefined,()=>undefined);
  return active;
 }
}

/** Keep optional model loading serialized without holding a view's GPU lane.
 * Acquire GPU ownership only after decoding, and retain the scenery lane until
 * preparation finishes. Dependencies run scenery -> GPU, never the reverse. */
export function prepareSceneAsset<A,R>(
 scenery:ScenePreparationQueue,gpu:ScenePreparationQueue,
 load:()=>Promise<A>,prepare:(asset:A)=>Promise<R>
):Promise<R>{
 return scenery.run(async()=>{
  const asset=await load();
  return gpu.run(()=>prepare(asset));
 });
}

/** Keep hardware prefetch unchanged. On software WebGL, do not compile heavy
 * offscreen presentation GLBs hundreds of metres before they are visible.
 * Actual display distances, meshes, textures and collisions are unaffected. */
export function deferredSceneryRadius(visibleRange:number,prefetchRange:number,software:boolean,lead:number):number{
 return software?Math.min(prefetchRange,visibleRange+lead):prefetchRange;
}

/** For authored, world-fixed scenery only. Final transforms and hierarchy
 * are established before calling; animation may still change materials,
 * instance data, visibility and shadow flags. Do not use on a moving or
 * reparented root. Mirrors the existing fixed landmark matrix policy.
 */
export function freezeStaticWorldTransforms(roots:readonly Object3D[]):void{
 for(const root of new Set(roots)){
  root.updateWorldMatrix(true,true);
  const native=Object3D.prototype.updateMatrixWorld;
  let fixed=root.children.length>0;
  root.traverse(object=>{
   object.matrixAutoUpdate=false;object.matrixWorldAutoUpdate=false;object.matrixWorldNeedsUpdate=false;
   if(object.updateMatrixWorld!==native)fixed=false;
  });
  if(!fixed)continue;
  // Three still walks every frozen descendant on each unforced scene update.
  // New children can be animated, so retire this shortcut on the first edit
  // anywhere in the fixed hierarchy. Explicit queries and forced walks stay native.
  const invalidate=()=>{fixed=false;};
  root.traverse(object=>{
   object.addEventListener('childadded',invalidate);
   object.addEventListener('childremoved',invalidate);
  });
  root.updateMatrixWorld=function(force){
   if(fixed&&this===root&&!force&&!this.matrixAutoUpdate&&!this.matrixWorldAutoUpdate&&!this.matrixWorldNeedsUpdate)return;
   native.call(this,force);
  };
 }
}
