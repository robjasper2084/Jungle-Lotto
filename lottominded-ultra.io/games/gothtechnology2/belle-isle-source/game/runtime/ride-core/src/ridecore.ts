import {RideController,NEUTRAL_ACTIONS,createPose,copyPose,lerpPose,type RideActions,type RidePose,type OnFootLocomotion} from './controller.ts';
import type {TerrainSampler,Vec3} from './terrain.ts';
import {HUMAN_PROFILE,type RiderProfile} from './profiles.ts';

export const RIDECORE=Object.freeze({name:'Digital Static RideCore',version:'1.2.0',fixedHz:120,sourceMotion:'Digital Static Motion 4.1 + responsive upper body'});
export type RideSpawn={position:Vec3;headingY:number};
export type RideEvent={type:'trick';message:string;points:number}|{type:'landing';impact:number;quality:string}|{type:'crash';reason:string};
const STEP=1/RIDECORE.fixedHz;

/** Host-independent frame adapter. Only the TerrainSampler knows the game world. */
export class RideCore {
  readonly controller:RideController;
  readonly current:RidePose=createPose();readonly previous:RidePose=createPose();readonly renderPose:RidePose=createPose();
  profile:RiderProfile;
  // Only hosts whose synchronous terrain callbacks never inspect public
  // poses mid-step can opt into publishing just the final interpolation pair.
  private readonly framePosesOnly:boolean;
  private accumulator=0;
  private pending={hop:false,reset:false,trick:0,dismount:false,recover:false};
  private down={hop:false,reset:false,trick:0,dismount:false,recover:false};
  constructor(terrain:TerrainSampler,options:{profile?:RiderProfile;spawn?:RideSpawn;framePosesOnly?:boolean}={}){
    this.framePosesOnly=options.framePosesOnly===true;
    this.profile=options.profile??HUMAN_PROFILE;
    this.controller=new RideController(terrain,options.spawn?{spawn:options.spawn}:undefined);
    this.setProfile(this.profile);this.capture();copyPose(this.current,this.previous);copyPose(this.current,this.renderPose);
  }
  setProfile(profile:RiderProfile){
    for(const value of [profile.wheelScale,profile.motionScale,profile.pedalHeight,profile.pedalHalfSpacing])if(!Number.isFinite(value)||value<=0)throw new RangeError('Rider fit values must be positive and finite');
    this.profile=profile;this.controller.wheelScale=profile.wheelScale;
    this.capture();copyPose(this.current,this.previous);copyPose(this.current,this.renderPose);
  }
  private capture(out=this.current){this.controller.writePose(out);if(!this.profile.footDownStop)out.stopFoot=0;}
  reset(spawn?:RideSpawn){
    this.controller.reset(spawn);this.accumulator=0;this.pending={hop:false,reset:false,trick:0,dismount:false,recover:false};this.down={hop:false,reset:false,trick:0,dismount:false,recover:false};
    this.capture();copyPose(this.current,this.previous);copyPose(this.current,this.renderPose);
  }
  /** Input focus/session loss must not replay a queued edge or stored drive command. */
  clearPendingActions(){this.pending={hop:false,reset:false,trick:0,dismount:false,recover:false};this.down={hop:false,reset:false,trick:0,dismount:false,recover:false};this.controller.clearControlResponse();}
  /** Called only by a host's validated on-foot locomotion controller. This
   * updates every public pose together; writing current alone is not a handoff. */
  acceptOnFootLocomotion(next:OnFootLocomotion){
    if(!this.controller.acceptOnFootLocomotion(next))return false;
    this.accumulator=0;this.clearPendingActions();this.capture();copyPose(this.current,this.previous);copyPose(this.current,this.renderPose);return true;
  }
  /** Seconds since last frame; call with held inputs. Edge actions survive sub-step frames. */
  advance(seconds:number,input:Partial<RideActions>={}){
    if(!Number.isFinite(seconds)||seconds<0)throw new RangeError('Frame time must be finite and non-negative');
    const actions={...NEUTRAL_ACTIONS,...input};
    if(actions.hop&&!this.down.hop)this.pending.hop=true;
    if(actions.reset&&!this.down.reset)this.pending.reset=true;
    if(actions.trick&&actions.trick!==this.down.trick)this.pending.trick=actions.trick;
    if(actions.dismount&&!this.down.dismount)this.pending.dismount=true;
    if(actions.recover&&!this.down.recover)this.pending.recover=true;
    this.down={hop:actions.hop,reset:actions.reset,trick:actions.trick,dismount:!!actions.dismount,recover:!!actions.recover};
    const droppedSeconds=Math.max(0,seconds-.25);this.accumulator+=Math.min(seconds,.25);
    const events:RideEvent[]=[];let steps=0;
    while(this.accumulator+1e-10>=STEP&&steps<30){
      // Step and collect all events at 120 Hz. The last iteration uses the
      // exact same accumulator calculation and cap as the loop condition.
      const remaining=Math.max(0,this.accumulator-STEP);
      const publish=!this.framePosesOnly||steps===29||remaining+1e-10<STEP;
      if(publish){
        if(this.framePosesOnly&&steps>0)this.capture(this.previous);
        else copyPose(this.current,this.previous);
      }
      const crashed=this.controller.crashed;
      this.controller.step(STEP,{...actions,...this.pending});
      this.pending={hop:false,reset:false,trick:0,dismount:false,recover:false};
      if(publish)this.capture();
      // A blocked recovery may relocate to the last safe point across a barrier.
      if(publish&&crashed&&!this.controller.crashed)copyPose(this.current,this.previous);
      if(this.controller.tricks.event||this.controller.tricks.award)events.push({type:'trick',message:this.controller.tricks.event,points:this.controller.tricks.award});
      if(this.controller.touchedDown)events.push({type:'landing',impact:this.controller.lastLandingImpact,quality:this.controller.lastLandingQuality});
      if(!crashed&&this.controller.crashed)events.push({type:'crash',reason:this.controller.crashCause});
      this.accumulator=remaining;steps++;
    }
    lerpPose(this.previous,this.current,this.accumulator/STEP,this.renderPose);
    return {pose:this.renderPose,events,steps,droppedSeconds};
  }
  snapshot(){const state=this.controller.snapshot();return {...state,oneFootStop:this.profile.footDownStop?state.oneFootStop:0,rideCore:RIDECORE.version,profile:this.profile.id};}
}
