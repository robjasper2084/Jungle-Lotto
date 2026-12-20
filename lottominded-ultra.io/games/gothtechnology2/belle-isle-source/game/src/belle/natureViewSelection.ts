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

type GroundPlacement={id:string;x:number;y:number;z:number;yaw:number;scale:number;heightScale?:number;tint:number;canopyTone?:number};
const groundSourceFields=['id','x','y','z','yaw','scale','heightScale','tint','canopyTone'] as const;
/** Static ground cover has no distance fade or seasonal instance stream.
 * Keep the last complete source snapshot only when every authored source and
 * every matrix/color input still occupy the same slot. View compaction must
 * continue on every render; it owns the mutable GPU prefix independently.
 */
export class GroundInstanceSelection<T extends GroundPlacement>{
 private previous?:{sources:readonly T[];values:readonly unknown[]};
 refresh(sources:readonly T[],writeAndCapture:()=>void){
  const previous=this.previous;
  if(previous&&previous.sources.length===sources.length&&sources.every((source,i)=>
   source===previous.sources[i]&&groundSourceFields.every((field,n)=>Object.is(source[field],previous.values[i*groundSourceFields.length+n]))))return false;
  const values:unknown[]=[];
  for(const source of sources)for(const field of groundSourceFields)values.push(source[field]);
  const snapshot=sources.slice();
  writeAndCapture();
  this.previous={sources:snapshot,values};
  return true;
 }
 invalidate(){this.previous=undefined;}
}
