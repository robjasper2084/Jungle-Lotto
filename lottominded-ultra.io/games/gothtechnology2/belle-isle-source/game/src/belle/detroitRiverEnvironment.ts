import * as T from 'three';

/** Staging opt-in. Optical coefficients are art calibration, not water samples. */
export const DETROIT_RIVER_REALISM_ENABLED=import.meta.env?.VITE_BELLE_RIVER_REALISM==='1';
export const DETROIT_RIVER_IOR=1.333;
export const DETROIT_RIVER_F0=((DETROIT_RIVER_IOR-1)/(DETROIT_RIVER_IOR+1))**2;
/** Authored southwest drift in the map's east/south axes, not a survey field. */
export const DETROIT_RIVER_CURRENT=Object.freeze([-.34,.44] as const);
type RGB=[number,number,number];
export type DetroitRiverProfile={turbidity:number;absorption:RGB;scattering:RGB;scatterColor:RGB;deepColor:RGB;foamColor:RGB;sunlight:number};
export type RiverWeather={rain?:number;wetness?:number;night?:number;windX?:number;windZ?:number};
const EMPTY_RIVER_WEATHER:Readonly<RiverWeather>=Object.freeze({});
export const riverUnit=(value:number|undefined)=>Number.isFinite(value)?Math.max(0,Math.min(1,value!)):0;
export function riverFresnel(cosine:number){return DETROIT_RIVER_F0+(1-DETROIT_RIVER_F0)*(1-riverUnit(cosine))**5;}
export function createDetroitRiverProfile():DetroitRiverProfile{
 return updateDetroitRiverProfile({turbidity:0,absorption:[0,0,0],scattering:[0,0,0],scatterColor:[0,0,0],deepColor:[0,0,0],foamColor:[0,0,0],sunlight:0});
}
/** Reuses its output/arrays; weather adds a bounded sediment response, never an
 * automatic pollution classification. Existing sky owns reflected water color. */
export function updateDetroitRiverProfile(out:DetroitRiverProfile,weather:RiverWeather=EMPTY_RIVER_WEATHER,bank=0){
 const rain=riverUnit(weather.rain),wet=riverUnit(weather.wetness),night=riverUnit(weather.night);
 const t=out.turbidity=riverUnit(.28+.36*wet+.18*rain+.14*riverUnit(bank));
 out.absorption[0]=.26+.20*t;out.absorption[1]=.105+.16*t;out.absorption[2]=.16+.28*t;
 out.scattering[0]=.11+.36*t;out.scattering[1]=.14+.35*t;out.scattering[2]=.10+.30*t;
 out.scatterColor[0]=.048+.052*t;out.scatterColor[1]=.095+.025*t;out.scatterColor[2]=.078-.026*t;
 out.deepColor[0]=.014+.014*t;out.deepColor[1]=.028+.010*t;out.deepColor[2]=.025-.007*t;
 out.foamColor[0]=.70-.09*t;out.foamColor[1]=.70-.13*t;out.foamColor[2]=.66-.19*t;
 out.sunlight=(1-night)*(1-.82*rain);
 return out;
}
export function riverTransmittance(profile:DetroitRiverProfile,distance:number):RGB{
 const d=Number.isFinite(distance)?Math.max(0,distance):0;
 return profile.absorption.map((a,i)=>Math.exp(-(a+profile.scattering[i])*d)) as RGB;
}
export type DetroitRiverPresentation={time:number;lastTime:number;running:boolean;reducedMotion:boolean;configured:boolean};
export type DetroitRiverEnvironment={normalMap?:T.Texture;profile:DetroitRiverProfile;current:T.Vector2;sunDirection:T.Vector3;light:number;directSun:number;presentation:DetroitRiverPresentation};
const environments=new WeakMap<T.Scene,DetroitRiverEnvironment>();
export function getDetroitRiverEnvironment(scene:T.Scene):DetroitRiverEnvironment{
 let state=environments.get(scene);
 if(!state){state={profile:createDetroitRiverProfile(),current:new T.Vector2(...DETROIT_RIVER_CURRENT),sunDirection:new T.Vector3(0,1,0),light:1,directSun:0,presentation:{time:0,lastTime:0,running:true,reducedMotion:false,configured:false}};state.profile.sunlight=0;environments.set(scene,state);}
 return state;
}
export function updateDetroitRiverEnvironment(scene:T.Scene,weather?:RiverWeather){
 const state=getDetroitRiverEnvironment(scene);updateDetroitRiverProfile(state.profile,weather);
 state.profile.sunlight*=state.directSun;
 return state;
}
export function setDetroitRiverLighting(scene:T.Scene,light:number,sun:T.Vector3|undefined,directSun:number){
 const state=getDetroitRiverEnvironment(scene);state.light=riverUnit(light);
 if(sun&&Number.isFinite(sun.lengthSq())&&sun.lengthSq()>.000001)state.sunDirection.copy(sun).normalize();
 state.directSun=riverUnit(directSun)*riverUnit(state.sunDirection.y*4);
}
/** Fallback clock for builds without the optional weather controller. All
 * contact views consume the same frozen displayed surface under reduced motion. */
export function updateDetroitRiverPresentation(scene:T.Scene,time:number,reducedMotion:boolean,running:boolean){
 const frame=getDetroitRiverEnvironment(scene).presentation;
 if(!Number.isFinite(time))return frame;
 if(!frame.configured)frame.time=reducedMotion?0:time;
 else if(running&&!reducedMotion)frame.time+=Math.max(0,Math.min(.1,time-frame.lastTime));
 frame.lastTime=time;frame.running=running;frame.reducedMotion=reducedMotion;frame.configured=true;return frame;
}
export function getDetroitRiverPresentation(scene:T.Scene){const frame=environments.get(scene)?.presentation;return frame?.configured?frame:undefined;}
