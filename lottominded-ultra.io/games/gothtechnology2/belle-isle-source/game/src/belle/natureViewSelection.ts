import type {Plant} from './naturePlan.ts';

export const NATURE_VIEW_REFRESH_METRES=6;

/** Detail belongs to the view being rendered, not a different rider/ground
 * anchor. Retain the original near-count/radius/hysteresis in the selector.
 * Before the first camera is known, normal world preparation still primes the
 * original player-centered instances. Afterwards it must not rebuild them back
 * to the player immediately before every camera draw (especially in co-op).
 */
export class NatureViewSelection {
  private seenView=false;
  private readonly select:(x:number,z:number)=>void;
  constructor(select:(x:number,z:number)=>void){this.select=select;}
  prepare(x:number,z:number){
    if(!this.seenView&&Number.isFinite(x)&&Number.isFinite(z))this.select(x,z);
  }
  render(x:number,z:number){
    if(!Number.isFinite(x)||!Number.isFinite(z))return;
    this.seenView=true;this.select(x,z);
  }
}

export type NatureInstanceSelection<T>={sources:readonly T[];weights:Float32Array};

/** Preserve the uploaded instances when their ordered sources and GPU fades
 * are unchanged. Per-camera compaction still runs against these sources. */
export function reuseNatureInstanceSelection<T>(
 previous:NatureInstanceSelection<T>|undefined,sources:readonly T[],weight:(source:T)=>number
):NatureInstanceSelection<T>{
 if(previous&&previous.sources.length===sources.length&&sources.every((source,i)=>
  source===previous.sources[i]&&Object.is(Math.fround(weight(source)),previous.weights[i])))return previous;
 return {sources,weights:Float32Array.from(sources,weight)};
}

export type NearbyInstanceSelection=NatureInstanceSelection<Plant>&{inputs:readonly Plant[]};

function sameNearbyPlacement(a:Plant,b:Plant){
 return a.id===b.id&&Object.is(a.x,b.x)&&Object.is(a.y,b.y)&&Object.is(a.z,b.z)&&
  Object.is(a.yaw,b.yaw)&&Object.is(a.scale,b.scale)&&Object.is(a.heightScale,b.heightScale)&&
  Object.is(a.tint,b.tint)&&Object.is(a.canopyTone,b.canopyTone);
}

/** Near sources can retain their identities while a tree site changes. Keep a
 * snapshot of the placement inputs separately from the live selected plants. */
export function reuseNearbyInstanceSelection(
 previous:NearbyInstanceSelection|undefined,sources:readonly Plant[],weight:(source:Plant)=>number
):NearbyInstanceSelection{
 const selected=reuseNatureInstanceSelection(previous,sources,weight);
 const inputs=previous?.inputs;
 const unchanged=inputs&&inputs.length===sources.length&&sources.every((p,i)=>sameNearbyPlacement(p,inputs[i]));
 if(previous&&selected===previous&&unchanged)return previous;
 return {sources,weights:selected.weights,inputs:unchanged?inputs:sources.map(p=>({...p}))};
}
