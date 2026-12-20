import {createPose,lerpPose,type RidePose} from '../../runtime/ride-core/src/controller.ts';
import {CLOUD_TYPES,type SkySettings} from './skyModel.ts';
import {CORLEO_ACTIONS,type CorleoAnimationState} from './vehicles/corleoState.ts';
import {isCadillacVariant} from './rideChoice.ts';
import {bikeRider,type BikeRider} from './bikeRiderChoice.ts';
import type {CadillacVariant} from './cadillacRide.ts';
import type {CarGear} from './carController.ts';
import type {HydraulicPose} from './cadillacHydraulics.ts';
import type {TrickPose} from './patrolMoves.ts';
export const BELLE_PROTOCOL='belle-isle-explore-v2';
export const MAX_EXPLORERS=4;
export const PLAYER_COLORS=['#62e0d1','#ffc66d','#adabff','#fb91ab'] as const;
export type Explorer={id:string;name:string;joined:number;protocol:typeof BELLE_PROTOCOL;voice:false|'all'|'squad-a'|'squad-b';circuit?:1};
import {roadId,isPatrol} from './carNames.mjs';
type CadillacFrame={road?:{turn:number;beacon:number;door:number;siren?:number};steering:number;gear:CarGear;panels?:readonly [number,number,number];suspension?:HydraulicPose};
function hydraulicPose(value:unknown):HydraulicPose|undefined{
 if(!value||typeof value!=='object')return;
 const {heave,pitch,roll,front,rear,threeWheelLift}=value as HydraulicPose;
 if(threeWheelLift!==undefined&&(!Number.isFinite(threeWheelLift)||Math.abs(threeWheelLift)>.18))return;
 if(![heave,pitch,roll,front,rear].every(Number.isFinite)
   ||heave<-.12||heave>.341||Math.abs(pitch)>.16||Math.abs(roll)>.16
   ||front<0||front>.46||rear<0||rear>.46)return;
 return {heave,pitch,roll,front,rear,...(threeWheelLift?{threeWheelLift}:{})};
}
export type ExplorerFrame=CorleoAnimationState&{seq:number;pose:RidePose;mode:'ride'|'hover'|'slide';seat:number;active:boolean;vehicle?:'onewheel'|'hoverbike'|'patrol-hover'|'jetson'|'corleo'|CadillacVariant;bikeRider?:BikeRider;pilot?:'professional'|'maverick';livery?:'industrial'|'sport_red'|'sport_blue'|'detroit';lights?:boolean;brake?:boolean;energy?:number;cadillac?:CadillacFrame;hoverPatrol?:{beacon:boolean;siren:number};trick?:TrickPose};
const poseKeys=Object.keys(createPose()) as (keyof RidePose)[];
export function cleanName(v:unknown){return typeof v==='string'?v.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069<>]/g,'').trim().slice(0,24):'';}
export function explorer(v:any):Explorer|undefined{if(!v||v.protocol!==BELLE_PROTOCOL||typeof v.id!=='string'||!/^[-a-f0-9]{36}$/.test(v.id)||!cleanName(v.name)||!Number.isSafeInteger(v.joined)||v.joined<0||v.joined>Date.now()+60000||![false,'all','squad-a','squad-b'].includes(v.voice))return;return{id:v.id,name:cleanName(v.name),joined:v.joined,protocol:BELLE_PROTOCOL,voice:v.voice,...(v.circuit===1?{circuit:1 as const}:{})};}
export function explorerRoster(values:unknown[]){const seen=new Set<string>();return values.map(explorer).filter((m):m is Explorer=>!!m&&!seen.has(m.id)&&!!seen.add(m.id)).sort((a,b)=>a.joined-b.joined||a.id.localeCompare(b.id)).slice(0,MAX_EXPLORERS);}
export function explorerFrame(v:any,last=-1):ExplorerFrame|undefined{
 if(!v||!Number.isSafeInteger(v.seq)||v.seq<=last||!v.pose||!['ride','hover','slide'].includes(v.mode)||typeof v.active!=='boolean'||!Number.isFinite(v.seat)||v.seat<0||v.seat>1)return;
 for(const k of poseKeys)if(!Number.isFinite(v.pose[k])||Math.abs(v.pose[k])>1e7)return;
 if(Math.abs(v.pose.x)>20000||Math.abs(v.pose.z)>20000||v.pose.y< -500||v.pose.y>3000||Math.abs(v.pose.speed)>150)return;
 const isCar=isCadillacVariant(v.vehicle);
 if(v.vehicle!==undefined&&!isCar&&!['onewheel','hoverbike','patrol-hover','jetson','corleo'].includes(v.vehicle))return;
 const bike=v.vehicle==='patrol-hover',alerts=v.hoverPatrol;
 if(bike&&(v.mode!=='hover'||v.pilot!==undefined||v.livery!==undefined))return;
 // Older clients omit the rider. Normalize their frames to the same identity
 // as an explicit default so repeated updates never rebuild the kit.
 const rider=v.mode==='hover'&&(bike||v.vehicle==='hoverbike')?bikeRider(v.vehicle,v.bikeRider):undefined;
 if(v.bikeRider!==undefined&&(v.bikeRider!==rider||v.pilot!==undefined||v.livery!==undefined))return;
 if(alerts!==undefined&&(!bike||!alerts||typeof alerts.beacon!=='boolean'||![0,1,2].includes(alerts.siren)))return;
 const trick=v.trick;
 if(trick!==undefined&&(v.mode!=='hover'||v.vehicle!=='jetson'||!trick||!['left','right','front','back'].includes(trick.move)
    ||!Number.isFinite(trick.progress)||trick.progress<0||trick.progress>1))return;
 if(isCar&&v.mode!=='ride')return;
 const car=v.cadillac,signal=car?.road;
 if(signal!==undefined&&(!roadId(v.vehicle)||!signal||![-1,0,1,2].includes(signal.turn)||![0,1,2].includes(signal.beacon)||(signal.siren!==undefined&&(![0,1,2].includes(signal.siren)||signal.siren>0&&!isPatrol(v.vehicle)))||!Number.isFinite(signal.door)||signal.door<0||signal.door>1||(signal.beacon>0&&!isPatrol(v.vehicle))))return;
 const suspension=hydraulicPose(car?.suspension);
 if(car?.suspension!==undefined&&(!suspension||v.vehicle!=='hydraulic-cadillac'&&
    !(v.vehicle==='cadillac'&&suspension.front===0&&suspension.rear===0&&!suspension.threeWheelLift)))return;
 if(car!==undefined&&(!car||!isCar||!Number.isFinite(car.steering)||Math.abs(car.steering)>.55||!['P','R','N','D'].includes(car.gear)
    ||car.panels!==undefined&&(!Array.isArray(car.panels)||car.panels.length!==3||
      !(v.vehicle==='cadillac'||v.vehicle==='hydraulic-cadillac'&&car.panels[1]===0&&car.panels[2]===0)||
      !car.panels.every((p:unknown)=>typeof p==='number'&&Number.isFinite(p)&&p>=0&&p<=1))))return;
 if(v.pilot!==undefined&&!['professional','maverick'].includes(v.pilot))return;
 if(v.livery!==undefined&&!['industrial','sport_red','sport_blue','detroit'].includes(v.livery))return;
 if(v.corleoAction!==undefined||v.corleoTime!==undefined){if(v.vehicle!=='corleo'||!CORLEO_ACTIONS.includes(v.corleoAction)||!Number.isFinite(v.corleoTime)||v.corleoTime<0||v.corleoTime>60)return;}
 if(v.lights!==undefined&&typeof v.lights!=='boolean'||v.brake!==undefined&&typeof v.brake!=='boolean'||v.energy!==undefined&&(!Number.isFinite(v.energy)||v.energy<0||v.energy>1))return;
 const selection=v.vehicle===undefined?{}:{vehicle:v.vehicle,...(rider?{bikeRider:rider}:{}),...(v.pilot===undefined?{}:{pilot:v.pilot}),...(v.livery===undefined?{}:{livery:v.livery})};
 if(v.corleoPhase!==undefined&&(v.vehicle!=='corleo'||!Number.isFinite(v.corleoPhase)||v.corleoPhase<0||v.corleoPhase>=1))return;
 const telemetry=Object.fromEntries(['lights','brake','energy','corleoAction','corleoTime','corleoPhase'].filter(k=>v[k]!==undefined).map(k=>[k,v[k]]));
 const cadillac:CadillacFrame|undefined=car&&{...(signal?{road:{siren:signal.siren??0,turn:signal.turn,door:signal.door,beacon:signal.beacon}}:{}),steering:car.steering,gear:car.gear,...(suspension?{suspension}:{}),...(car.panels?{panels:[car.panels[0],car.panels[1],car.panels[2]] as const}:{})};
 const hoverPatrol=alerts&&{beacon:alerts.beacon,siren:alerts.siren};
 return {seq:v.seq,pose:Object.fromEntries(poseKeys.map(k=>[k,v.pose[k]])) as RidePose,mode:v.mode,seat:v.seat,active:v.active,...selection,...telemetry,...(cadillac?{cadillac}:{}),...(hoverPatrol?{hoverPatrol}:{}),...(trick?{trick:{move:trick.move,progress:trick.progress}}:{})};
}
export function networkSky(v:any):SkySettings|undefined{if(!v||!Number.isFinite(v.hour)||v.hour<0||v.hour>=24||typeof v.cycle!=='boolean'||![10,20,60].includes(v.dayMinutes)||!CLOUD_TYPES.includes(v.clouds))return;return{hour:v.hour,cycle:v.cycle,dayMinutes:v.dayMinutes,clouds:v.clouds};}
/** A full rotation ends upright. Cross that boundary for consecutive tricks
 * instead of unwinding the previous roll backwards. */
function blendTrick(a:TrickPose|undefined,b:TrickPose|undefined,t:number):TrickPose|undefined{
 if(!a)return b&&{move:b.move,progress:t*b.progress};
 if(!b)return {move:a.move,progress:a.progress+(1-a.progress)*t};
 if(a.move===b.move&&a.progress<=b.progress)return {move:a.move,progress:a.progress+(b.progress-a.progress)*t};
 const phase=a.progress+(1-a.progress+b.progress)*t;
 return phase<1?{move:a.move,progress:phase}:{move:b.move,progress:phase-1};
}
/** Receive-time interpolation avoids relying on synchronized device clocks. */
export class ExplorerBuffer{
 private frames:{at:number;frame:ExplorerFrame}[]=[];last=-1;
 push(value:unknown,at:number){const frame=explorerFrame(value,this.last);if(!frame)return false;const previous=this.frames.at(-1)?.frame;this.last=frame.seq;if(previous&&(Math.hypot(previous.pose.x-frame.pose.x,previous.pose.y-frame.pose.y,previous.pose.z-frame.pose.z)>40||previous.mode!==frame.mode||previous.vehicle!==frame.vehicle||previous.pilot!==frame.pilot||previous.livery!==frame.livery))this.frames=[];this.frames.push({at,frame});if(this.frames.length>6)this.frames.shift();return true;}
 sample(now:number):ExplorerFrame|undefined{const last=this.frames.at(-1);if(!last||now-last.at>3500||!last.frame.active)return;const target=now-130;let a=this.frames[0],b=last;for(const f of this.frames){if(f.at<=target)a=f;else{b=f;break;}}const t=Math.min(1,Math.max(0,(target-a.at)/Math.max(1,b.at-a.at))),out={...b.frame,pose:createPose(),seat:a.frame.seat+(b.frame.seat-a.frame.seat)*t};lerpPose(a.frame.pose,b.frame.pose,t,out.pose);for(const key of ['headingY','wheelSpin'] as const){const diff=Math.atan2(Math.sin(b.frame.pose[key]-a.frame.pose[key]),Math.cos(b.frame.pose[key]-a.frame.pose[key]));out.pose[key]=a.frame.pose[key]+diff*t;}if(a.frame.corleoPhase!==undefined&&b.frame.corleoPhase!==undefined){const start=a.frame.corleoPhase,delta=((b.frame.corleoPhase-start+1.5)%1)-.5;out.corleoPhase=((start+delta*t)%1+1)%1;}const from=a.frame.cadillac?.suspension,to=b.frame.cadillac?.suspension;
  if(a!==b&&(a.frame.trick||b.frame.trick))out.trick=blendTrick(a.frame.trick,b.frame.trick,t);
  if(from&&to&&out.cadillac){
   const mix=(start:number,end:number)=>start+(end-start)*t;
   const lift=mix(from.threeWheelLift??0,to.threeWheelLift??0);
   out.cadillac={...out.cadillac,suspension:{heave:mix(from.heave,to.heave),pitch:mix(from.pitch,to.pitch),roll:mix(from.roll,to.roll),front:mix(from.front,to.front),rear:mix(from.rear,to.rear),...(lift?{threeWheelLift:lift}:{})}};
  }
  return out;}
}
