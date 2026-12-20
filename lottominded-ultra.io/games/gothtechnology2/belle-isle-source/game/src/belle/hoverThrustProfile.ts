import {sampleWeather,type WeatherSnapshot} from './weatherState.ts';
/** Experimental port of V3 thrust tuning into the existing fixed-step hover integrator.
 * The authored collision envelope, 36 m clearance command and gear speed cap
 * remain authoritative. This module is not a replacement physics loop. */
export type HoverThrustMode='legacy'|'hoverbike'|'jetson';
export type HoverThrustProfile=Readonly<{
 climb:number;descent:number;groundDamping:number;
 altitudeRate:number;altitudeDamping:number;terrainFollowRate:number;heaveAmplitude:number;heaveHz:number;
}>;
type JetsonThrustProfile=HoverThrustProfile&Readonly<{
 acceleration:number;response:number;coast:number;motorRate:number;levelRate:number;
}>;
export const THRUST_PROFILES:Readonly<{hoverbike:HoverThrustProfile;jetson:JetsonThrustProfile}>=Object.freeze({
 hoverbike:Object.freeze({
  climb:5,descent:5,groundDamping:.85,
  altitudeRate:4.1,altitudeDamping:.94,terrainFollowRate:2.6,heaveAmplitude:.14,heaveHz:.53
 }),
 jetson:Object.freeze({
  acceleration:12,response:3.4,coast:.38,motorRate:9,
  levelRate:5.2,
  climb:6,descent:5,groundDamping:.65,
  altitudeRate:3.0,altitudeDamping:.9,terrainFollowRate:1.45,heaveAmplitude:.25,heaveHz:.37
 })
});
const clamp=(n:number,a:number,b:number)=>Math.max(a,Math.min(b,n));
export function levelToward(current:number,target:number,rate:number,dt:number){
 return current+(target-current)*(-Math.expm1(-rate*dt));
}
/** The caller provides filtered throttle and only an already authorized boost.
 * Reverse, neutral coast and the current transmission ceiling are preserved. */
export function thrustAcceleration(p:JetsonThrustProfile,demand:number,speed:number,speedLimit:number,boost:number,dt:number){
 if(!(dt>0))return 0;
 const target=clamp(demand,-1,1)*(demand<0?Math.min(7,speedLimit):speedLimit);
 const response=demand===0?p.coast:p.response;
 const cap=p.acceleration*(1+.45*clamp(boost,0,1));
 return clamp((target-speed)*(-Math.expm1(-response*dt))/dt,-cap,cap)||0;
}
export function groundWindScale(p:HoverThrustProfile,agl:number){
 const t=clamp((agl-.15)/5,0,1);
 return 1-p.groundDamping*(1-t*t*(3-2*t));
}

/** Ordinary rides use vehicle-specific thrust. An explicit legacy URL supports comparison. */
export function hoverV3Preview(search:string):boolean{
 const values=new URLSearchParams(search).getAll('hoverPhysics');
 return values.length===0||(values.length===1&&values[0]==='v3');
}
export function hoverProfileForVehicle(vehicle:string,enabled:boolean):HoverThrustMode{
 if(!enabled)return 'legacy';
 return vehicle==='hoverbike'||vehicle==='patrol-hover'?'hoverbike':vehicle==='jetson'||vehicle==='jetson:maverick'?'jetson':'legacy';
}
/** Convert existing world weather velocity (m/s) to bounded acceleration (m/s²).
 * The authoritative controller still clamps and sweeps all displacement. */
export function previewWeatherWind(mode:HoverThrustMode,frame:WeatherSnapshot|undefined,x:number,y:number,z:number){
 if(mode==='legacy'||!frame||![x,y,z,frame.windX,frame.windZ].every(Number.isFinite))return undefined;
 const wind=sampleWeather(frame,x,y,z),factor=mode==='jetson'?.025:.045;
 const ax=wind.windX*factor,az=wind.windZ*factor,magnitude=Math.hypot(ax,az);
 if(!Number.isFinite(magnitude))return undefined;
 const scale=magnitude>.8?.8/magnitude:1;
 return{x:ax*scale,z:az*scale};
}
/** Bounded, non-translating camera effect. Pilot demand must exceed 70%. */
export function thrustCameraVibration(mode:HoverThrustMode,demand:number,seconds:number){
 if(mode==='legacy'||!Number.isFinite(demand)||!Number.isFinite(seconds)||demand<=.7)return 0;
 const t=clamp((demand-.7)/.3,0,1),amount=t*t*(3-2*t);
 return amount*(mode==='hoverbike'?.0025:.0015)*(.65*Math.sin(seconds*2*Math.PI*7)+.35*Math.sin(seconds*2*Math.PI*11))||0;
}
