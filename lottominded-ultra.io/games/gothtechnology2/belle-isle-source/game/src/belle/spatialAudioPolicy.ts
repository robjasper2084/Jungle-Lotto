export type SoundPoint={x:number;y:number;z:number};
export type SpatialListener=SoundPoint&{forward:SoundPoint;up:SoundPoint};
export type BiomeKind='birds'|'woodland'|'water'|'insects';
export const BIOME_KINDS:readonly BiomeKind[]=['birds','woodland','water','insects'];
export type BiomeEmitter=SoundPoint&{id:string;kind:BiomeKind};
export const BIOME_RANGE:Record<BiomeKind,number>={birds:55,woodland:72,water:65,insects:32};
const unit=(n:number)=>Math.max(0,Math.min(1,Number.isFinite(n)?n:0));
export function seasonalBiomeMix(hour:number,month:number){
 const h=((Number.isFinite(hour)?hour:12)%24+24)%24;
 const m=Number.isFinite(month)?Math.max(1,Math.min(12,month)):7;
 const day=unit((h-4.5)/2)*unit((21.5-h)/2);
 const dawn=Math.exp(-(((h-7)/1.9)**2)),dusk=Math.exp(-(((h-19)/1.7)**2));
 const warm=unit((m-3.5)/2)*unit((11-m)/2);
 return {birds:(.09+.62*day+.29*dawn*day)*(.45+.55*warm),woodland:.6+.4*warm,water:1,
  insects:warm*unit(1-day+.28*dusk)};
}
export function spatialVoiceTargets(kind:BiomeKind,distance:number,occlusion:number,activity:number,volume:number,birdVolume=1){
 const distanceGain=unit(1-Math.max(0,distance)/BIOME_RANGE[kind])**2;
 const obstruction=unit(occlusion);
 const cutoff=Math.max(350,12000*(1-.72*unit(distance/BIOME_RANGE[kind]))*(1-.83*obstruction));
 const maxGain={birds:.12,woodland:.075,water:.10,insects:.045}[kind];
 // Keep bounded supplementary gain. Do not duck wildlife merely because vehicle effects are enabled.
 return {gain:maxGain*distanceGain*(1-.68*obstruction)*unit(activity)*unit(volume)*(kind==='birds'?unit(birdVolume):1) ,cutoff};
}
export function nearestBiomeEmitters(listener:SoundPoint,emitters:readonly BiomeEmitter[]){
 if(![listener.x,listener.y,listener.z].every(Number.isFinite))return [];
 const result:BiomeEmitter[]=[];
 for(const kind of BIOME_KINDS){
  let best:BiomeEmitter|undefined,distance=BIOME_RANGE[kind];
  for(const e of emitters){
   if(e.kind!==kind||![e.x,e.y,e.z].every(Number.isFinite))continue;
   const d=Math.hypot(e.x-listener.x,e.y-listener.y,e.z-listener.z);
   if(d<distance){best=e;distance=d;}
  }
  if(best)result.push(best);
 }
 return result;
}
export type UtilityContactSite={x:number;z:number;radius:number;kind:'road-cover'|'walk-access'};
type ContactFrame={x:number;z:number;speed:number;time:number;grounded:boolean};
/** One pulse on a new grounded wheel crossing; rejects teleports, pauses and repeated overlap. */
export class UtilityContactTracker{
 private previous?:ContactFrame;private occupied=new Set<number>();
 private readonly sites:readonly UtilityContactSite[];
 constructor(sites:readonly UtilityContactSite[]){this.sites=sites;}
 reset(){this.previous=undefined;this.occupied.clear();}
 update(f:ContactFrame){
  if(!f.grounded||![f.x,f.z,f.speed,f.time].every(Number.isFinite)||Math.abs(f.speed)<.7){this.reset();return 0;}
  const last=this.previous;this.previous={...f};
  const dx=last?f.x-last.x:0,dz=last?f.z-last.z:0,len2=dx*dx+dz*dz;
  const dt=last?(f.time-last.time)/1000:0;
  const valid=!!last&&dt>0&&dt<=.25&&Math.sqrt(len2)<=Math.min(12,Math.max(Math.abs(f.speed),Math.abs(last.speed))*dt+1);
  if(!valid)this.occupied.clear();
  let strength=0;const next=new Set<number>();
  for(let i=0;i<this.sites.length;i++){
   const s=this.sites[i];if(s.kind!=='road-cover'||!Number.isFinite(s.radius)||s.radius<=0)continue;
   const r=s.radius+.09,end=Math.hypot(f.x-s.x,f.z-s.z)<=r;
   if(end)next.add(i);
   if(!valid||!last||this.occupied.has(i)||len2<1e-8)continue;
   const t=unit(((s.x-last.x)*dx+(s.z-last.z)*dz)/len2);
   if(Math.hypot(last.x+dx*t-s.x,last.z+dz*t-s.z)<=r)strength=Math.max(strength,.15+.85*unit(Math.abs(f.speed)/13));
  }
  this.occupied=next;return strength;
 }
}
