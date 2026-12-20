import {Euler,MathUtils,Quaternion} from 'three';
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
 for(let side=0;side<2;side++){
  const sign=side===0?1:-1,cycle=angle+side*Math.PI;
  // Accelerate through the bottom of the pump. The forearm trails the
  // reversal and folds on the forward drive, easing out past the ribs.
  const drive=cycle+.41,follow=cycle+.10;
  const beat=-Math.cos(drive-.085*Math.sin(2*drive));
  // Drive the elbow behind the ribs, then fold the forearm toward the
  // chest. The hinge catches up just after the upper arm reverses.
  const swing=-.42+beat*(reducedMotion?.46:.65);
  const flex=1.84-Math.cos(follow+.10*Math.sin(follow))*(reducedMotion?.16:.235);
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
 // Walk and sprint share one contact interval. Blending the two sets of
 // ankle positions directly lets the shorter stance drag the planted shoe.
 const run=MathUtils.smoothstep(speed,2.35,5.4);
 const stance=Math.min(.58,.75/footCycleDistance(speed));
 const strike=stance*(.46-.11*run),swing=1-stance;
 const u=(t-stance)/swing,heel=-.14+.10*run,roll=.37+.24*run;
 const fit=Math.min(1,legLength/.7);
 if(t<stance){
  const load=.45*stance;
  const pitch=t<load?cubic(t,0,load,heel,.06*run,.85,2.1*run):
   cubic(t,load,stance,.06*run,roll,2.1*run,2.4+3*run);
  return {z:(strike-t)*distance,lift:0,pitch:pitch*fit,contact:true,swing:0};
 }
 // At either end of swing, dz/du = -swing. This cancels forward motion
 // through the heel strike and toe-off even when stance duration changes.
 const rear=strike-stance-.0425*swing,front=strike+.045*swing,arc=front-rear;
 const travel=u<.10625?cubic(u,0,.10625,strike-stance,rear,-swing,0):
  u<.3875?cubic(u,.10625,.3875,rear,rear+.304*arc,0,1.926*arc):
  u<.66875?cubic(u,.3875,.66875,rear+.304*arc,rear+.793*arc,1.926*arc,1.57*arc):
  u<.90625?cubic(u,.66875,.90625,rear+.793*arc,front,1.57*arc,0):
  cubic(u,.90625,1,front,strike,0,-swing);
 const clearance=u<.15?cubic(u,0,.15,0,.24,0,1.72):
  u<.31875?cubic(u,.15,.31875,.24,.345,1.72,0):
  u<.5125?cubic(u,.31875,.5125,.345,.265,0,-.60):
  u<.70625?cubic(u,.5125,.70625,.265,.18,-.60,-.632):
  u<.875?cubic(u,.70625,.875,.18,.073,-.632,-.704):
  cubic(u,.875,1,.073,0,-.704,0);
 const point=.64+.90*run,pass=.06+.43*run,unwind=-1.6-2*run;
 const pitch=u<.3125?cubic(u,0,.3125,roll,point,(2.4+3*run)*swing,0):
  u<.625?cubic(u,.3125,.625,point,pass,0,unwind):
  u<.8625?cubic(u,.625,.8625,pass,heel-.07,unwind,0):
  cubic(u,.8625,1,heel-.07,heel,0,.85*swing);
 return {z:travel*distance,lift:clearance*legLength*fit*(.27+.73*run),pitch:pitch*fit,contact:false,swing:u};
}
