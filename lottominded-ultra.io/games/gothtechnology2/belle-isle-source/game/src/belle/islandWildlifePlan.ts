export const NATIVE_BIRD_SPECIES=['red-winged-blackbird','belted-kingfisher','great-blue-heron'] as const;
export type NativeBirdSpecies=typeof NATIVE_BIRD_SPECIES[number];
export type BirdRoute={id:number;species:NativeBirdSpecies;a:{x:number;y:number;z:number};b:{x:number;y:number;z:number};phase:number;clearance:number};
export type BirdPose={x:number;y:number;z:number;yaw:number;pitch:number;bank:number;flight:number;wing:number;wrist:number;tail:number;vx:number;vy:number;vz:number;state:'perched'|'flying'};
const TAU=Math.PI*2,clamp=(v:number,a:number,b:number)=>Math.min(b,Math.max(a,v)),smooth=(v:number)=>{v=clamp(v,0,1);return v*v*(3-2*v);};
/** Continuous two-perch circuit. High cruise arc clears nearby roofs; eased
 * launch/landing keep pose and velocity continuous at the perches. */
export function nativeBirdPose(route:BirdRoute,time:number,reduced=false):BirdPose{
 const t=Math.max(0,Number.isFinite(time)?time:0)+route.phase,period=route.species==='great-blue-heron'?42:30;
 const cycle=(t%period)/period;let u=0,flight=0,du=0,df=0;
 if(cycle<.26)u=0;
 else if(cycle<.5){const s=(cycle-.26)/.24;u=smooth(s);du=6*s*(1-s);flight=Math.sin(Math.PI*s)**2;df=Math.PI*Math.sin(TAU*s);}
 else if(cycle<.76)u=1;
 else{const s=(cycle-.76)/.24;u=1-smooth(s);du=-6*s*(1-s);flight=Math.sin(Math.PI*s)**2;df=Math.PI*Math.sin(TAU*s);}
 const dx=route.b.x-route.a.x,dz=route.b.z-route.a.z,len=Math.hypot(dx,dz)||1;
 const baseYaw=Math.atan2(dx,dz);
 let yaw=cycle<.26?baseYaw+Math.PI*(1-smooth(cycle/.18)):cycle<.5?baseYaw:cycle<.76?baseYaw+Math.PI*smooth((cycle-.54)/.16):baseYaw+Math.PI;
 const arc=flight*route.clearance,turn=flight*Math.sin(u*TAU)*Math.min(5,len*.13);
 const x=route.a.x+dx*u-dz/len*turn,z=route.a.z+dz*u+dx/len*turn,y=route.a.y+(route.b.y-route.a.y)*u+arc;
 const speciesScale=route.species==='great-blue-heron'?.44:route.species==='belted-kingfisher'?.78:1;
 const flapPhase=t*TAU*5.3*speciesScale;
 const moving=du!==0;
 const turnRate=Math.min(5,len*.13)*(df*Math.sin(u*TAU)+flight*Math.cos(u*TAU)*TAU*du);
 const vx=dx*du-dz/len*turnRate,vz=dz*du+dx/len*turnRate,vy=(route.b.y-route.a.y)*du+df*route.clearance;
 if(moving)yaw=Math.atan2(vx,vz);
 // Asymmetric power stroke, delayed wrist and slight tail fan. Reduced-motion
 // uses a stable glide pose while maintaining spatial route/landing continuity.
 const wing=moving?(reduced?.08:Math.sin(flapPhase)*.68+.16*Math.sin(flapPhase*2)):.0;
 const wrist=moving?(reduced?.03:Math.sin(flapPhase-.65)*.35):0;
 const flightSeconds=period*.24;
 return{x,y,z,yaw,vx:vx/flightSeconds,vy:vy/flightSeconds,vz:vz/flightSeconds,pitch:moving?clamp(-Math.atan2(vy,Math.hypot(vx,vz)),-.65,.65):0,
  bank:reduced?0:flight*Math.sin(u*TAU)*.13,flight,wing,wrist,tail:moving?.1:Math.sin(t*.9)*.025,state:moving?'flying':'perched'};
}
export function wildlifeLod(distance:number,previous=0):0|1|2{
 if(!Number.isFinite(distance)||distance<0)return 2;
 if(previous===0&&distance<52||distance<44)return 0;
 if(previous===1&&distance<165||distance<150)return 1;
 return 2;
}

export type NativeBirdMotion={offset:number;startledAt:number;yawAtStart:number;startles:number};
export function createNativeBirdMotion():NativeBirdMotion{return {offset:0,startledAt:-Infinity,yawAtStart:0,startles:0};}
/** Interrupt only a stationary perch. Advancing to that perch's exact launch
 * endpoint preserves position and zero velocity; the ordinary eased route then
 * supplies both rendered motion and pursuit velocity, with a short body turn. */
export function startleNativeBird(route:BirdRoute,motion:NativeBirdMotion,time:number,threats:readonly {x:number;z:number}[]){
 const pose=nativeBirdMotionPose(route,motion,time);
 if(pose.state!=='perched'||time-motion.startledAt<4||!threats.some(t=>Number.isFinite(t.x)&&Number.isFinite(t.z)&&Math.hypot(t.x-pose.x,t.z-pose.z)<4.5))return false;
 const period=route.species==='great-blue-heron'?42:30,cycle=((time+motion.offset+route.phase)%period)/period;
 const departure=cycle<.26?.26:.76;
 motion.offset+=(departure-cycle)*period;motion.startledAt=time;motion.yawAtStart=pose.yaw;motion.startles++;return true;
}
export function nativeBirdMotionPose(route:BirdRoute,motion:NativeBirdMotion,time:number,reduced=false):BirdPose{
 const pose=nativeBirdPose(route,time+motion.offset,reduced),age=time-motion.startledAt;
 if(age>=0&&age<.28){const difference=Math.atan2(Math.sin(pose.yaw-motion.yawAtStart),Math.cos(pose.yaw-motion.yawAtStart));pose.yaw=motion.yawAtStart+difference*smooth(age/.28);}
 return pose;
}
