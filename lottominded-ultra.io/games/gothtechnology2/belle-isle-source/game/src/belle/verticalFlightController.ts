/** Flight V2 policy for the existing HoverController. No second motion loop.
 * Game metres, relative to the existing skid support, not real aviation.
 * Keep the original 36 m envelope unless explicitly enabled for solo flight. */
export const LEGACY_FLIGHT_CEILING=36;
export const EXPLORATION_FLIGHT_CEILING=399;
export const MAX_ASCENT_SPEED=11;
export const MAX_DESCENT_SPEED=11;
const clamp=(v:number,a:number,b:number)=>Math.max(a,Math.min(b,v));
const smooth=(v:number)=>{const t=clamp(v,0,1);return t*t*(3-2*t);};
const validDt=(dt:number)=>Number.isFinite(dt)&&dt>0&&dt<=.12;
export function verticalFlightPreview(search:string){
 const values=new URLSearchParams(search).getAll('flightV2');
 return values.length===1&&values[0]==='1';
}
/** Lower-atmosphere approximation adapted from the standalone V2 experiment.
 * Normalize at the historical ceiling so the existing low-flight coefficients
 * are unchanged. This is a game tuning curve, not atmospheric certification. */
export function flightDensity(agl:number){
 const relative=Number.isFinite(agl)?Math.max(0,Math.min(EXPLORATION_FLIGHT_CEILING,agl)-LEGACY_FLIGHT_CEILING):0;
 return Math.exp(-relative/8500);
}
/** Stateless, bounded policy; the caller's existing swept integrator owns pose. */
export class VerticalFlightController{
 readonly ceiling=EXPLORATION_FLIGHT_CEILING;
 command(current:number,axis:number,baseRate:number,dt:number){
  if(![current,axis,baseRate].every(Number.isFinite)||!validDt(dt))return current;
  axis=clamp(axis,-1,1);
  const expansion=smooth((current-LEGACY_FLIGHT_CEILING)/64);
  const rate=baseRate+expansion*(axis>=0?3:4);
  const density=flightDensity(current);
  const gain=axis>0?.65+.35*density:1;
  const margin=axis>0?Math.max(.12,smooth((this.ceiling-current)/32)):1;
  return clamp(current+axis*rate*gain*margin*dt,.18,this.ceiling);
 }
 /** Limit acceleration, descent and positive approach velocity. A falling
  * support surface never teleports the craft back into an AGL envelope. */
 velocity(previous:number,acceleration:number,dt:number,agl:number){
  if(![previous,acceleration,agl].every(Number.isFinite)||!validDt(dt))return 0;
  const lift=.65+.35*flightDensity(agl);
  const next=clamp(previous+clamp(acceleration*lift,-12,12)*dt,-MAX_DESCENT_SPEED,MAX_ASCENT_SPEED);
  const remaining=Math.max(0,this.ceiling-agl);
  return next>0?Math.min(next,Math.sqrt(2*8*remaining),remaining/dt):next;
 }
}
export const verticalFlight=new VerticalFlightController();
/** Only prioritize existing mapped landmark loads; never change their visibility
 * thresholds or request a new pack. At most one extra load may be in flight. */
export function verticalPrefetchRadius(cameraY:number){
 if(!Number.isFinite(cameraY)||cameraY<=60)return 0;
 return 350+(Math.min(cameraY,EXPLORATION_FLIGHT_CEILING)-60)*.8;
}
