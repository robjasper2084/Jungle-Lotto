/** Visual advection using regional surface wind as a cloud-motion proxy.
 * Map axes: +X east, +Z south. Shader sampling travels against the wind.
 * Corrections integrate against the original shader rates, keeping cloud phase
 * continuous across fresh/stale observations; authored modes use zero offsets.
 */
export type CloudWind=Readonly<{speed:number|null;fromDegrees:number|null}>;
export type CloudOffset={x:number;z:number};
const BASE_X=9,BASE_Z=3,LAY_X=.00028,LAY_Z=.00011,LAY_SCALE=.000031;
const clamp=(n:number,min:number,max:number)=>Math.max(min,Math.min(max,n));
export class LiveCloudMotion{
 readonly volume:CloudOffset={x:0,z:0};
 readonly layered:CloudOffset={x:0,z:0};
 private vx=BASE_X;private vz=BASE_Z;private lx=LAY_X;private lz=LAY_Z;
 reset(){this.volume.x=this.volume.z=this.layered.x=this.layered.z=0;this.vx=BASE_X;this.vz=BASE_Z;this.lx=LAY_X;this.lz=LAY_Z;}
 tick(seconds:number,enabled:boolean,moving:boolean,wind:CloudWind|null){
  if(!enabled){this.reset();return;}
  if(!moving||!Number.isFinite(seconds)||seconds<=0)return;
  const dt=clamp(seconds,0,.1),blend=-Math.expm1(-dt/8);
  const speed=wind?.speed,from=wind?.fromDegrees;
  const valid=typeof speed==='number'&&Number.isFinite(speed)&&speed>=0&&(speed===0||(typeof from==='number'&&Number.isFinite(from)&&from>=0&&from<=360));
  const a=(valid&&speed!==0?from!:0)*Math.PI/180,s=valid?Math.min(30,speed!):0;
  const tx=valid?s*Math.sin(a):BASE_X,tz=valid?-s*Math.cos(a):BASE_Z;
  const ltx=valid?tx*LAY_SCALE:LAY_X,ltz=valid?tz*LAY_SCALE:LAY_Z;
  this.vx+=(tx-this.vx)*blend;this.vz+=(tz-this.vz)*blend;
  this.lx+=(ltx-this.lx)*blend;this.lz+=(ltz-this.lz)*blend;
  this.volume.x+=(this.vx-BASE_X)*dt;this.volume.z+=(this.vz-BASE_Z)*dt;
  this.layered.x+=(this.lx-LAY_X)*dt;this.layered.z+=(this.lz-LAY_Z)*dt;
 }
}
