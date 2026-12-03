import type {TrialPoint} from './trialRules.ts';

const finite=(p:TrialPoint)=>[p.x,p.y,p.z].every(Number.isFinite);
/** Only a nearby, observed teammate contributes to framing. The caller damps
 * this offset; it never changes either rider's physics transform. */
export function circuitCameraOffset(self:TrialPoint,peer:TrialPoint|null){
 if(!peer||!finite(self)||!finite(peer))return{x:0,y:0,z:0,back:0};
 const distance=Math.hypot(peer.x-self.x,peer.y-self.y,peer.z-self.z);
 if(distance>60)return{x:0,y:0,z:0,back:0};
 const fade=Math.min(1,Math.max(0,(60-distance)/12));
 return{x:(peer.x-self.x)*.35*fade,y:Math.max(-3,Math.min(3,(peer.y-self.y)*.35))*fade,z:(peer.z-self.z)*.35*fade,back:Math.min(14,distance*.27)*fade};
}

/** Conservative continuous proximity sweep against a fresh interpolated peer.
 * Local contact uses the normal hover controller's braking/sweep response; no
 * remote position or collision impulse is written back over the network. */
export function circuitPeerObstacle(origin:TrialPoint,direction:TrialPoint,max:number,half:number,peer:TrialPoint|null):number|null{
 if(!peer||!finite(origin)||!finite(direction)||!finite(peer)||!Number.isFinite(max)||max<=0||!Number.isFinite(half)||half<0||half>5)return null;
 const dx=origin.x-peer.x,dy=origin.y-peer.y-.65,dz=origin.z-peer.z,radius=1.1+half;
 const a=direction.x**2+direction.y**2+direction.z**2;
 if(a<1e-12)return null;
 const b=dx*direction.x+dy*direction.y+dz*direction.z,c=dx*dx+dy*dy+dz*dz-radius*radius;
 // A pair already touching can always separate without repeated hard stops.
 if(c<=0)return b<0?0:null;
 const discriminant=b*b-a*c;if(discriminant<0)return null;
 const distance=(-b-Math.sqrt(discriminant))/a;
 return distance>=0&&distance<=max?distance:null;
}
