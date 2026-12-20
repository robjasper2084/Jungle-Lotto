import {Euler,Quaternion} from 'three';
import {REFERENCE_RUN} from './referenceRunData.ts';
import {sampleSmoothSprint} from './kimodoAthletic.ts';
import {footCycleDistance} from './onFootGait.ts';
import {gaitScale} from './footAnimation.ts';

export function referenceRunChannels(phase:number){
 const rows=REFERENCE_RUN.frames,n=rows.length-1,f=((phase%1+1)%1)*n,i=Math.floor(f),t=f-i;
 return rows[i].map((v,k)=>v+(rows[i+1][k]-v)*t);
}
/** Fit the captured sprint to the rider's actual foot contacts. The upper
 * arm leads the hand slightly during the reversal behind the hip. */
export function referenceSprint(phase:number,reducedMotion=false){
 const row=sampleSmoothSprint(phase),c=referenceRunChannels(phase);
 const express=reducedMotion?.25:1,angle=phase*2*Math.PI;
 const support=Math.cos(angle-.55)*express;
 const drive=-Math.cos(angle+.41),follow=-Math.cos(angle+.12);
 for(let side=0;side<2;side++){
  const sign=side===0?1:-1,beat=sign*drive;
  // Drive the elbow behind the ribs, then fold the forearm toward the
  // chest. The hinge catches up just after the upper arm reverses.
  const swing=-.42+beat*(reducedMotion?.46:.65);
  const flex=1.84+sign*follow*(reducedMotion?.16:.235);
  const spread=.18-.065*beat,inward=.125+.135*beat;
  const length=Math.sqrt(1-spread*spread),sin=Math.sin(swing),cos=Math.cos(swing);
  // Build an orthonormal bend plane about the humerus. Steering the fist
  // inward must not open the elbow or change the length of either bone.
  const along=Math.cos(flex),bend=Math.sin(flex);
  const forward=bend*Math.cos(inward),across=bend*Math.sin(inward);
  const arm=12+side*6;
  row[arm]=sign*spread;row[arm+1]=-cos*length;row[arm+2]=sin*length;
  row[arm+3]=sign*(along*spread-across*length);
  row[arm+4]=forward*sin-(along*length+across*spread)*cos;
  row[arm+5]=forward*cos+(along*length+across*spread)*sin;
  const collar=38+side*3,y=.025+express*.05*beat,z=.39*express*beat;
  row[collar]=sign*Math.sqrt(1-y*y-z*z);row[collar+1]=y;row[collar+2]=z;
 }
 const lean=.20+(c[5]-.16)*express;
 new Quaternion().setFromEuler(new Euler(lean,-.12*Math.cos(angle+.46)*express,.03*support,'YXZ')).toArray(row,30);
 new Quaternion().setFromEuler(new Euler(lean*1.45,.155*Math.cos(angle+.24)*express,-.047*support,'YXZ')).toArray(row,34);
 new Quaternion().setFromEuler(new Euler(lean*.26,c[7]*.12*express,0,'YXZ')).toArray(row,47);
 row[44]=.019*support;
 // Compress during loading, extend at toe-off, then float through flight.
 row[45]=-.038*Math.cos(2*(angle-.57))*(reducedMotion?.5:1);
 row[46]=0;
 return row;
}

// Periodic cubic curves with endpoint velocities in units per stride.
// Ground contact is linear in travel distance. Once airborne, the heel
// sweeps back and up behind the pelvis before the knee drives forward.
function cubic(t:number,a:number,b:number,start:number,end:number,va:number,vb:number){
 const u=(t-a)/(b-a);
 return start+(end-start)*u*u*(3-2*u)+(b-a)*u*(1-u)*(va*(1-u)-vb*u);
}
export function referenceSprintFoot(phase:number,speed:number,legLength:number){
 const t=(phase%1+1)%1;
 const distance=footCycleDistance(speed)*Math.min(gaitScale(legLength),legLength/.8);
 // Strike just ahead of the hips. The longer rearward half of the arc
 // gives the planted leg time to push off without reaching ahead to brake.
 const stance=.20,strike=.07;
 const travel=t<stance?strike-t:
  t<.285?cubic(t,stance,.285,strike-stance,-.164,-1,0):
  t<.51?cubic(t,.285,.51,-.164,-.082,0,.65):
  t<.735?cubic(t,.51,.735,-.082,.05,.65,.53):
  t<.925?cubic(t,.735,.925,.05,.106,.53,0):
  cubic(t,.925,1,.106,strike,0,-1);
 const clearance=t<stance?0:
  t<.32?cubic(t,stance,.32,0,.24,0,2.15):
  t<.455?cubic(t,.32,.455,.24,.345,2.15,0):
  t<.61?cubic(t,.455,.61,.345,.265,0,-.75):
  t<.765?cubic(t,.61,.765,.265,.18,-.75,-.79):
  t<.90?cubic(t,.765,.90,.18,.073,-.79,-.88):
  cubic(t,.90,1,.073,0,-.88,0);
 // Toe roll starts in late support. Point the toe down during heel recovery,
 // then unwind the ankle as the shin swings through to the next strike.
 const pitch=t<.09?cubic(t,0,.09,-.04,.06,.85,2.1):
  t<.22?cubic(t,.09,.22,.06,.72,2.1,5.4):
  t<.45?cubic(t,.22,.45,.72,1.54,5.4,0):
  t<.70?cubic(t,.45,.70,1.54,.49,0,-4.50):
  t<.89?cubic(t,.70,.89,.49,-.11,-4.50,0):
  cubic(t,.89,1,-.11,-.04,0,.85);
 const fit=Math.min(1,legLength/.7);
 return {z:travel*distance,lift:clearance*legLength*fit,pitch:pitch*fit,contact:t<stance};
}
