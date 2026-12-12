import {inside,ParkTerrain,type ParkMap,type Point} from './terrain.ts';
import {FishingPhysics,fishingEnvironment,chooseFishingSpecies,fishingActivity,FISHING_SPECIES,FISHING_STEP,FISHING_MAX_FRAME,FISHING_MAX_STEPS,type FishingEnvironment} from './fishingPhysics.ts';
export type FishingSpot={id:string;name:string;stand:Point;cast:Point;level:number};
/** Shoreline candidates must be dry, unobstructed and face open water all the way to the float. */
export function fishingSpots(map:ParkMap){const terrain=new ParkTerrain(map),result:FishingSpot[]=[];
 for(const [id,name] of [['51476983','Lake Muskoday'],['420959','Lake Okonoka'],['4894381950','Sunset Point']] as const){const lm=map.landmarks.find(l=>l.id===id);if(!lm)continue;const river=id==='4894381950';const outlines=river?[map.island]:map.water.filter(w=>inside(lm.x,lm.z,w.points)||w.points.some(p=>Math.hypot(p[0]-lm.x,p[1]-lm.z)<220)).map(w=>w.points);let best:{spot:FishingSpot;score:number}|undefined;
  for(const outline of outlines)for(let i=1;i<outline.length;i++){const a=outline[i-1],b=outline[i],length=Math.hypot(b[0]-a[0],b[1]-a[1]);if(length<.5)continue;for(let t=.2;t<1;t+=Math.min(.5,8/length)){const x=a[0]+(b[0]-a[0])*t,z=a[1]+(b[1]-a[1])*t,nx=(b[1]-a[1])/length,nz=-(b[0]-a[0])/length;
   for(const sign of [-1,1]){const stand:Point=[x+nx*sign*3,z+nz*sign*3],cast:Point=[x-nx*sign*9,z-nz*sign*9];if(!terrain.land(...stand)||terrain.obstructed(...stand,1.4)||terrain.land(...cast)||terrain.height(...stand)<1.3)continue;if([.45,.6,.8,1].some(u=>terrain.land(stand[0]+(cast[0]-stand[0])*u,stand[1]+(cast[1]-stand[1])*u)))continue;
    const score=Math.hypot(stand[0]-lm.x,stand[1]-lm.z);if(!best||score<best.score)best={spot:{id:'fish-'+id,name,stand,cast,level:river?0:1.05},score};}
  }}if(best)result.push(best.spot);
 }return result;}
export type FishingPhase='ready'|'casting'|'waiting'|'bite'|'reeling'|'caught'|'lost';
export class FishingSession{
 phase:FishingPhase='ready';age=0;elapsed=0;tension=.25;progress=0;wait=4;reason='';catchIndex=0;
 readonly physics=new FishingPhysics();
 environment:FishingEnvironment;stepsLastTick=0;
 private accumulator=0;private slackTime=0;
 constructor(environment:Partial<FishingEnvironment>={}){this.environment=fishingEnvironment(environment);this.physics.reset(this.environment.waterLevel);}
 cast(random=Math.random(),environment?:Partial<FishingEnvironment>){
  if(!['ready','caught','lost'].includes(this.phase))return;
  if(environment)this.environment=fishingEnvironment({...this.environment,...environment});
  const chance=Number.isFinite(random)?Math.max(0,Math.min(1-Number.EPSILON,random)):.5;
  this.phase='casting';this.age=this.elapsed=this.accumulator=this.slackTime=0;this.tension=.25;this.progress=0;
  this.catchIndex=chooseFishingSpecies(chance,this.environment);
  this.wait=Math.max(2.4,Math.min(10,(3+chance*4)/fishingActivity(this.catchIndex,this.environment)));
  this.reason='';this.physics.reset(this.environment.waterLevel);
 }
 hook(){if(this.phase==='bite'){this.phase='reeling';this.age=0;return true;}return false;}
 tick(seconds:number,reel:boolean,environment?:Partial<FishingEnvironment>){
  this.stepsLastTick=0;
  if(!Number.isFinite(seconds)||seconds<=0)return;
  if(environment)this.environment=fishingEnvironment({...this.environment,...environment});
  this.accumulator+=Math.min(FISHING_MAX_FRAME,seconds);
  while(this.accumulator+1e-12>=FISHING_STEP&&this.stepsLastTick<FISHING_MAX_STEPS){
   this.accumulator=Math.max(0,this.accumulator-FISHING_STEP);this.stepsLastTick++;this.advance(FISHING_STEP,reel);
  }
 }
 private advance(dt:number,reel:boolean){
  this.age+=dt;this.elapsed+=dt;
  this.physics.step(dt,this.elapsed,this.age,this.phase,reel,this.catchIndex,this.environment);this.tension=this.physics.tension;
  const species=FISHING_SPECIES[this.catchIndex];
  if(this.phase==='casting'&&this.age>.9){this.phase='waiting';this.age=0;}
  else if(this.phase==='waiting'&&this.age>this.wait){this.phase='bite';this.age=0;}
  else if(this.phase==='bite'&&this.age>species.biteWindow){this.phase='lost';this.reason='The fish let go. Try another cast.';}
  else if(this.phase==='reeling'){
   this.slackTime=this.tension<.075?this.slackTime+dt:0;
   const gain=reel?species.reelRate*(1-this.physics.slack)*Math.max(.65,1-this.physics.pull*.16):-.012*this.physics.pull;
   this.progress=Math.max(0,Math.min(1,this.progress+dt*gain));
   if(this.tension>=1){this.phase='lost';this.reason='Too much tension—the fish got away.';}
   else if(this.slackTime>species.slackLimit){this.phase='lost';this.reason='The line went slack—the fish got away.';}
   else if(this.progress>=1){this.phase='caught';this.progress=1;}
  }
 }
}
export const FISH=[{name:'Yellow perch',cm:24,color:0x9ba04d},{name:'Smallmouth bass',cm:36,color:0x657443},{name:'Bluegill',cm:18,color:0x718e76},{name:'Largemouth bass',cm:41,color:0x687852}] as const;
