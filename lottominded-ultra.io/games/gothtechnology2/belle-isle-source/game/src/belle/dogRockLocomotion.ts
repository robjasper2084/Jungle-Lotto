import type {DogClamberPlan,DogWaterPoint,DogWaterEnvironment,SwimmingDog} from './dogSwimming.ts';
type Clamber={plan:DogClamberPlan;progress:number;duration:number;heading:number;pitch:number;roll:number};
const climbs=new WeakMap<SwimmingDog,Clamber>();
export function beginDogClamber(dog:SwimmingDog,plan:DogClamberPlan){
 const distance=Math.hypot(plan.landing.x-plan.start.x,plan.landing.z-plan.start.z);
 const drop=plan.start.y-plan.landing.y,duration=drop>.1?Math.max(.28,Math.sqrt(2*drop/9.81)):Math.max(.55,distance/.8);
 climbs.set(dog,{plan,progress:0,duration,heading:Math.atan2(plan.landing.x-plan.start.x,plan.landing.z-plan.start.z),pitch:dog.groundPitch,roll:dog.groundRoll});
}
export function cancelDogClamber(dog:SwimmingDog){
 const active=climbs.get(dog);if(active){const y=active.plan.settle(dog.x,dog.z,dog.y);if(y!==null)dog.y=y;climbs.delete(dog);}
 dog.clamberBlend=dog.clamberPhase=0;
}
/** Bounded, continuous body motion over a ledge. The exact capsule sweep is
 * rechecked every frame; no waypoint assignment or navigation result can
 * teleport the dog across the solid. IK retains the real foot contacts. */
export function advanceDogClamber(dog:SwimmingDog,goal:DogWaterPoint|null,dt:number,env:DogWaterEnvironment){
 let active=climbs.get(dog);
 if(!goal){cancelDogClamber(dog);return false;}
 if(!active){const plan=env.clamber?.(dog,goal);if(!plan)return false;
  beginDogClamber(dog,plan);active=climbs.get(dog)!;
 }
 const {plan}=active,next=Math.min(1,active.progress+Math.max(0,Math.min(.05,dt))/active.duration),smooth=next*next*(3-2*next);
 const descending=plan.start.y-plan.landing.y>.1,vertical=descending?next*next:smooth;
 const position={x:plan.start.x+(plan.landing.x-plan.start.x)*smooth,y:plan.start.y+(plan.landing.y-plan.start.y)*vertical,z:plan.start.z+(plan.landing.z-plan.start.z)*smooth};
 if(!plan.clear({x:dog.x,y:dog.y,z:dog.z},position)){cancelDogClamber(dog);dog.speed=0;return false;}
 const moved=Math.hypot(position.x-dog.x,position.z-dog.z);dog.x=position.x;dog.y=position.y;dog.z=position.z;dog.speed=dt>0?moved/dt:0;
 const turn=Math.atan2(Math.sin(active.heading-dog.heading),Math.cos(active.heading-dog.heading));dog.heading+=turn*(1-Math.exp(-dt*12));
 const along=Math.hypot(plan.landing.x-plan.start.x,plan.landing.z-plan.start.z),grade=Math.atan2(plan.landing.y-plan.start.y,along);
 const normalGrade=-Math.atan((-plan.normal.x*Math.sin(dog.heading)-plan.normal.z*Math.cos(dog.heading))/plan.normal.y);
 dog.groundPitch=active.pitch*(1-smooth)+normalGrade*smooth-grade*.55*Math.sin(Math.PI*next);dog.groundRoll=active.roll*(1-smooth)+Math.atan((-plan.normal.x*Math.cos(dog.heading)+plan.normal.z*Math.sin(dog.heading))/plan.normal.y)*smooth;
 dog.clamberBlend=1;dog.clamberPhase=next;dog.rockSupport=plan.supportId;dog.rockTraction=plan.traction;dog.rockNormal=plan.normal;active.progress=next;
 if(next===1){climbs.delete(dog);dog.clamberBlend=0;dog.clamberPhase=1;}
 return true;
}
export function dogIsClambering(dog:SwimmingDog){return climbs.has(dog);}
