/** Existing vessel wake coordinates, with the source water body made explicit.
 * y is the physical source height when available (including submerged craft).
 * This is a gameplay response model, not a hydrological measurement. */
export type NativeFishWake=Readonly<{x:number;z:number;dx:number;dz:number;length:number;width:number;power:number;waterY:number;y?:number}>;
export type NativeFishCurrent={x:number;z:number};
export type NativeFishEnvironment={
 wakes?:(simulationTime:number)=>readonly NativeFishWake[];
 /** Write local current in metres/second into the reusable output. */
 sampleCurrent?:(x:number,z:number,waterY:number,simulationTime:number,out:NativeFishCurrent)=>void;
};
export type NativeFishHabitat=Readonly<{x:number;z:number;waterY:number;depth:number;radius:number;phase:number;y?:number}>;
export type NativeFishResponse={x:number;z:number;dive:number;alarm:number};
export type NativeFishResponsivePose={x:number;y:number;z:number;yaw:number};

export const NATIVE_FISH_ENVIRONMENT_LIMITS=Object.freeze({frequency:30,maxSteps:16,maxWakes:4,maxCurrent:2,shiftRatio:.18,habitatRatio:.94,maxDive:.16});
const EMPTY_WAKES:readonly NativeFishWake[]=Object.freeze([]);
const finite=(value:number)=>Number.isFinite(value)?value:0;
const fade=(value:number)=>value>0?Math.min(1,value):0;
const settle=(value:number,target:number,amount:number)=>{const next=value+(target-value)*amount;return target===0&&Math.abs(next)<1e-6?0:next;};

/** A bounded fixed-step response per school. It is independent of camera
 * selection and consumes the fish simulation clock, so pause/reduced motion
 * cannot introduce a separate ecosystem clock or a catch-up burst. */
export function createNativeFishResponses(schools:readonly NativeFishHabitat[],environment:NativeFishEnvironment){
 const limits=NATIVE_FISH_ENVIRONMENT_LIMITS,blend=1-Math.exp(-4.2/limits.frequency),current:NativeFishCurrent={x:0,z:0};
 const offsets:NativeFishResponse[]=schools.map(()=>({x:0,z:0,dive:0,alarm:0}));
 let previousStep=0,previousTime=0;
 const reset=()=>{for(const offset of offsets)offset.x=offset.z=offset.dive=offset.alarm=0;previousStep=0;previousTime=0;};
 return {offsets,reset,advance(clock:number){
  if(!Number.isFinite(clock)||clock<0)return;
  if(clock<previousTime-1e-8){reset();previousStep=Math.floor(clock*limits.frequency);previousTime=clock;return;}
  previousTime=clock;
  const end=Math.floor(clock*limits.frequency+1e-7);
  // The owner admits at most 0.5s per update. Retain an explicit bound for
  // standalone callers too; a suspended tab cannot schedule unbounded work.
  const start=Math.max(previousStep+1,end-limits.maxSteps+1);
  for(let step=start;step<=end;step++){
   const time=step/limits.frequency,wakes=environment.wakes?.(time)??EMPTY_WAKES;
   for(let i=0;i<schools.length;i++){
    const school=schools[i],offset=offsets[i],maximum=school.radius*limits.shiftRatio;
    current.x=current.z=0;environment.sampleCurrent?.(school.x,school.z,school.waterY,time,current);
    let cx=finite(current.x),cz=finite(current.z),speed=Math.hypot(cx,cz);
    if(speed>limits.maxCurrent){cx*=limits.maxCurrent/speed;cz*=limits.maxCurrent/speed;speed=limits.maxCurrent;}
    // Fish station-keep within their authored habitat instead of accumulating
    // unlimited downstream displacement beyond the validated swimming disk.
    let x=cx/(1+speed)*maximum*.4,z=cz/(1+speed)*maximum*.4,alarm=0;
    for(let wi=0;wi<Math.min(limits.maxWakes,wakes.length);wi++){
     const wake=wakes[wi];
     if(wake.waterY!==school.waterY||!Number.isFinite(wake.x)||!Number.isFinite(wake.z)||!Number.isFinite(wake.dx)||!Number.isFinite(wake.dz))continue;
     const direction=Math.hypot(wake.dx,wake.dz),length=Math.min(240,finite(wake.length)),width=Math.min(40,finite(wake.width)),power=fade(finite(wake.power));
     if(!Number.isFinite(direction)||direction<1e-6||length<=0||width<=0||power===0)continue;
     const dx=wake.dx/direction,dz=wake.dz/direction,ox=school.x-wake.x,oz=school.z-wake.z,aft=-(ox*dx+oz*dz),side=ox*dz-oz*dx;
     // The same aft-facing footprint as the rendered hull wake, expanded only
     // by this school's radius so its leading fish can react before its centre.
     const reach=width+Math.max(0,aft)*.32+school.radius;
     if(aft<0||aft>length||Math.abs(side)>=reach)continue;
     const sourceY=Number.isFinite(wake.y)?wake.y!:wake.waterY,schoolY=Number.isFinite(school.y)?school.y!:school.waterY-Math.min(school.depth*.5,2.35),depthGap=Math.abs(schoolY-sourceY);
     const strength=power*(1-aft/length)*(1-Math.abs(side)/reach)/(1+(depthGap/3)**2);
     const sign=side===0?(Math.sin(school.phase)>=0?1:-1):Math.sign(side);
     x+=(dz*sign-dx*.18)*strength*maximum;z+=(-dx*sign-dz*.18)*strength*maximum;alarm+=strength;
    }
    const displacement=Math.hypot(x,z);if(displacement>maximum){x*=maximum/displacement;z*=maximum/displacement;}
    alarm=Math.min(1,alarm);
    offset.x=settle(offset.x,x,blend);offset.z=settle(offset.z,z,blend);offset.dive=settle(offset.dive,alarm*limits.maxDive,blend);offset.alarm=settle(offset.alarm,alarm,blend);
   }
  }
  previousStep=end;
 }};
}

/** Mutates the caller's reusable pose. The response never enlarges the
 * original swimming disk or its existing culling/reflection envelope. */
export function applyNativeFishResponse(pose:NativeFishResponsivePose,school:NativeFishHabitat,response:NativeFishResponse,headingOffset=0){
 if(response.x===0&&response.z===0&&response.dive===0&&response.alarm===0)return false;
 pose.x+=response.x;pose.z+=response.z;pose.y-=response.dive;
 const x=pose.x-school.x,z=pose.z-school.z,radius=school.radius*NATIVE_FISH_ENVIRONMENT_LIMITS.habitatRatio,distance=Math.hypot(x,z);
 if(distance>radius){pose.x=school.x+x*radius/distance;pose.z=school.z+z*radius/distance;}
 // Native fish point along +Z. Existing catch/swimming meshes point along +X
 // and pass -PI/2, retaining their original model-space forward direction.
 if(response.alarm>0&&Math.hypot(response.x,response.z)>1e-8){const target=Math.atan2(response.x,response.z)+headingOffset,turn=Math.atan2(Math.sin(target-pose.yaw),Math.cos(target-pose.yaw));pose.yaw+=Math.max(-.65,Math.min(.65,turn))*response.alarm;}
 return true;
}
