/** Six-hole short-game interpretation within the mapped Chip and Putt Course.
 * Hole positions are authored for gameplay, not a surveyed real-world scorecard. */
import {createGroundSample} from '../../runtime/ride-core/src/terrain.ts';
import {GOLF_PHYSICS,golfAir,golfContactOffset,golfContactTime,golfLaunch,normalizeGolfGround,stepGolfBall} from './golfPhysics.ts';
import type {GolfAir,GolfEnvironment,GolfGroundSampler,GolfLie} from './golfPhysics.ts';
export type GolfPoint=[number,number];
export type GolfHole={name:string;tee:GolfPoint;cup:GolfPoint;par:number;green:number;sand:GolfPoint;radius:number};
export const GOLF_HOLES:GolfHole[]=[
 {name:'First roll',tee:[3140,-116],cup:[3137,-125],par:2,green:13,sand:[3124,-132],radius:32},
 {name:'Lagoon approach',tee:[3120,-149],cup:[3135,-172],par:3,green:8,sand:[3127,-166],radius:35},
 {name:'Long putt',tee:[3091,-226],cup:[3102,-228],par:2,green:13,sand:[3084,-220],radius:35},
 {name:'Sand-side chip',tee:[3110,-233],cup:[3125,-258],par:3,green:8,sand:[3119,-251],radius:36},
 {name:'River bend',tee:[3069,-284],cup:[3036,-284],par:3,green:9,sand:[3046,-278],radius:44},
 {name:'Home green',tee:[3074,-233],cup:[3079,-245],par:2,green:15,sand:[3061,-248],radius:32},
];
export type GolfPhase='aim'|'moving'|'holed'|'limit';
export type GolfEnvironmentProvider=()=>GolfEnvironment;
export type GolfSupport={ground?:GolfGroundSampler;environment?:GolfEnvironmentProvider};
export class GolfRound {
 holeIndex=0;strokes=0;score:number[]=[];phase:GolfPhase='aim';club:'putter'|'wedge'='putter';
 x=0;z=0;y=0;vx=0;vz=0;vy=0;aim=0;power=.45;contact=0;notice='';elapsed=0;groundHeight=2;supportOffset:number=GOLF_PHYSICS.radius;grounded=true;
 shot={x:0,z:0,height:2,aim:0,power:.45,contact:0,active:false};private launched=false;private air:GolfAir=golfAir();
 private accumulator=0;private last:GolfPoint=[0,0];private ground=createGroundSample();private nextGround=createGroundSample();
 private playable:(x:number,z:number)=>boolean;private support:GolfSupport;
 constructor(playable:(x:number,z:number)=>boolean=()=>true,support:GolfSupport={}){this.playable=playable;this.support=support;this.startHole(0);}
 get hole(){return GOLF_HOLES[this.holeIndex];}
 get distance(){return Math.hypot(this.x-this.hole.cup[0],this.z-this.hole.cup[1]);}
 get lie():GolfLie{return Math.hypot(this.x-this.hole.sand[0],this.z-this.hole.sand[1])<3.5?'sand':this.distance<this.hole.green?'green':'fairway';}
 get worldY(){return this.groundHeight+this.supportOffset+this.y;}
 get finished(){return this.holeIndex===GOLF_HOLES.length-1&&['holed','limit'].includes(this.phase);}
 private sampleGround:GolfGroundSampler=(x,z,out)=>{
  if(this.support.ground)this.support.ground(x,z,out);else{out.height=2;out.normal.x=out.normal.z=0;out.normal.y=1;out.surface='grass';out.offCourse=false;}
  normalizeGolfGround(out,this.groundHeight);
  // Match the existing flat rendered course circles; do not invent invisible slopes.
  for(const h of GOLF_HOLES){const distance=Math.hypot(x-h.cup[0],z-h.cup[1]);
   const top=Math.hypot(x-h.sand[0],z-h.sand[1])<=3.5?2.04:distance<=h.green?2.035:distance<=h.green+1.2?2.025:-Infinity;
   if(top>out.height){out.height=top;out.normal.x=out.normal.z=0;out.normal.y=1;}
  }
  return out;
 };
 private place(){this.sampleGround(this.x,this.z,this.ground);this.groundHeight=this.ground.height;this.supportOffset=golfContactOffset(this.ground);this.grounded=true;}
 startHole(index:number){this.holeIndex=Math.max(0,Math.min(5,index));this.x=this.hole.tee[0];this.z=this.hole.tee[1];this.y=0;this.vx=this.vz=this.vy=0;this.strokes=0;this.phase='aim';this.notice='';this.accumulator=0;this.elapsed=0;this.launched=false;this.shot.active=false;this.place();this.aim=Math.atan2(this.hole.cup[0]-this.x,this.hole.cup[1]-this.z);this.club=this.hole.par===2?'putter':'wedge';this.power=.45;this.contact=0;}
 strike(){if(this.phase!=='aim')return false;this.last=[this.x,this.z];this.strokes++;this.phase='moving';this.notice='';this.elapsed=0;this.accumulator=0;this.launched=false;this.vx=this.vz=this.vy=0;
  this.shot={x:this.x,z:this.z,height:this.groundHeight,aim:this.aim,power:this.power,contact:this.contact,active:true};
  // A short shot uses the actual conditions at contact setup. Missing pressure
  // and temperature remain model defaults, never a fabricated live observation.
  this.air=golfAir(this.support.environment?.());return true;}
 next(){if(!['holed','limit'].includes(this.phase)||this.finished)return false;this.startHole(this.holeIndex+1);return true;}
 private finish(phase:'holed'|'limit'){this.phase=phase;this.vx=this.vz=this.vy=0;this.shot.active=false;this.score[this.holeIndex]=this.strokes;}
 tick(dt:number,running=true){if(!running){this.accumulator=0;return;}if(this.phase!=='moving'||!Number.isFinite(dt)||dt<=0)return;this.accumulator+=Math.min(GOLF_PHYSICS.maxFrame,dt);let steps=0;
  while(this.accumulator+1e-12>=GOLF_PHYSICS.step&&this.phase==='moving'&&steps++<GOLF_PHYSICS.maxSteps){this.step(GOLF_PHYSICS.step);this.accumulator=Math.max(0,this.accumulator-GOLF_PHYSICS.step);}}
 private step(dt:number){
  this.elapsed+=dt;if(!this.launched){if(this.elapsed+1e-12<golfContactTime(this.shot.power))return;
   const launch=golfLaunch(this.club,this.shot.power,this.shot.aim,this.shot.contact);this.vx=launch.vx;this.vz=launch.vz;this.vy=launch.vy;this.grounded=this.club==='putter';this.launched=true;
   this.notice=Math.abs(this.shot.contact)<.025?'Centered contact':`${Math.round(Math.abs(this.shot.contact)*100)}% ${this.shot.contact<0?'left':'right'} contact offset`;
  }
  const ox=this.x,oz=this.z;const resting=stepGolfBall(this,dt,this.air,this.lie,this.sampleGround,this.ground,this.nextGround);
  // Swept cup test prevents a low-speed putt from skipping across the small cup.
  const dx=this.x-ox,dz=this.z-oz,l=dx*dx+dz*dz;const t=l?Math.max(0,Math.min(1,((this.hole.cup[0]-ox)*dx+(this.hole.cup[1]-oz)*dz)/l)):0;
  if(this.y<.04&&Math.hypot(this.vx,this.vz)<1.7&&Math.hypot(ox+t*dx-this.hole.cup[0],oz+t*dz-this.hole.cup[1])<.085){this.x=this.hole.cup[0];this.z=this.hole.cup[1];this.y=-.06;this.finish('holed');this.notice='In the cup!';return;}
  const returned=Math.hypot(this.x-this.hole.cup[0],this.z-this.hole.cup[1])>this.hole.radius||(this.y<.04&&!this.playable(this.x,this.z))||this.elapsed>35;
  if(returned){this.x=this.last[0];this.z=this.last[1];this.y=0;this.vx=this.vz=this.vy=0;this.place();this.strokes++;this.notice='Outside the practice area · one penalty stroke. Ball returned.';}
  if(returned||resting){this.vx=this.vz=this.vy=0;this.shot.active=false;if(this.strokes>=8){this.finish('limit');this.notice='Eight-stroke practice limit reached.';}else{this.phase='aim';this.aim=Math.atan2(this.hole.cup[0]-this.x,this.hole.cup[1]-this.z);}}
 }
}
