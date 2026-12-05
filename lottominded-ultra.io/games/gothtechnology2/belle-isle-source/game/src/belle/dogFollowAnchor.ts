import type {CompanionAnchor} from './companionSafety.ts';
import type {DogWaterEnvironment} from './dogSwimming.ts';
/** Only an actually immersed player's authoritative foot pose can extend the
 * preview follower into an authored Water-Surface route. A flyover and a
 * seated vehicle keep the existing dry shore anchor. No location API is used. */
export function dogWaterFollowAnchor(dry:CompanionAnchor,rider:CompanionAnchor&{y:number},environment:DogWaterEnvironment,vehicle=false):CompanionAnchor{
 if(vehicle||![rider.x,rider.y,rider.z].every(Number.isFinite))return dry;
 const sample=environment.sample(rider.x,rider.z,rider.y);
 if(sample?.tag==='Water-Surface'&&sample.wet&&rider.y<=sample.surface+.04&&rider.y>=sample.floor-.04)return{x:rider.x,z:rider.z,headingY:rider.headingY,speed:rider.speed};
 return dry;
}
