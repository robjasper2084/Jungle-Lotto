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

/** Keep summer crowns in 3D until they span roughly 40 physical pixels.
 * A telephoto view or larger buffer pushes the transition farther away. */
export function summerCardEnd(quality:string,month:number,split:boolean,diagnostic:boolean,focalPixels:number){
 if(diagnostic||month<6||month>9)return Infinity;
 if(split)return 145;
 if(quality!=='high'||!(focalPixels>0))return Infinity;
 const end=Math.max(320,Math.ceil(focalPixels*.48/32)*32);
 return end<1300?end:Infinity;
}

/** Preserve the uploaded instances when their ordered sources and GPU fades
 * are unchanged. Per-camera compaction still runs against these sources. */
export function reuseNatureInstanceSelection<T>(
 previous:NatureInstanceSelection<T>|undefined,sources:readonly T[],weight:(source:T)=>number
):NatureInstanceSelection<T>{
 if(previous&&previous.sources.length===sources.length&&sources.every((source,i)=>
  source===previous.sources[i]&&Object.is(Math.fround(weight(source)),previous.weights[i])))return previous;
 return {sources,weights:Float32Array.from(sources,weight)};
}
