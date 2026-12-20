import {Euler,MathUtils,Quaternion} from 'three';
import {REFERENCE_RUN} from './referenceRunData.ts';
import {sampleSmoothSprint} from './kimodoAthletic.ts';
import {footCycleDistance} from './onFootGait.ts';
import {gaitScale} from './footAnimation.ts';

export function referenceRunChannels(phase:number){
 const rows=REFERENCE_RUN.frames,n=rows.length-1,f=((phase%1+1)%1)*n,i=Math.floor(f),t=f-i;
 return rows[i].map((v,k)=>v+(rows[i+1][k]-v)*t);
}
/** Keep the authored contact phase. Each arm drives opposite its own foot,
 * opening behind the hip and folding in towards the chest on the way up. */
export function referenceSprint(phase:number,reducedMotion=false){
 const row=sampleSmoothSprint(phase),c=referenceRunChannels(phase);
 const express=reducedMotion?.25:1;
 // The body loads over each supporting foot just after the heel touches.
 const support=Math.cos((phase-1/12)*Math.PI*2)*express;
 for(let side=0;side<2;side++){
  const p=side===0?c:referenceRunChannels(phase+.5),sign=side===0?1:-1;
  const drive=p[3]/.74;
  const swing=p[3]*(reducedMotion?.75:1)-.16;
  const forearm=swing+2.65-p[4];
  // The elbow clears the jacket, while the leading wrist tracks inwards.
  const spread=.175-.035*drive,inward=.075+.115*drive;
  const upper=Math.sqrt(1-spread*spread),lower=Math.sqrt(1-inward*inward);
  const arm=12+side*6;
  row[arm]=sign*spread;row[arm+1]=-Math.cos(swing)*upper;row[arm+2]=Math.sin(swing)*upper;
  row[arm+3]=-sign*inward;row[arm+4]=-Math.cos(forearm)*lower;row[arm+5]=Math.sin(forearm)*lower;
  // Align the clavicle with the same arm beat as the retargeted hands.
  const collar=38+side*3,y=.025+express*.05*drive,z=.36*express*drive;
  row[collar]=sign*Math.sqrt(1-y*y-z*z);row[collar+1]=y;row[collar+2]=z;
 }
 const lean=.2+(c[5]-.16)*express;
 new Quaternion().setFromEuler(new Euler(lean,c[6]*express,.018*support,'YXZ')).toArray(row,30);
 new Quaternion().setFromEuler(new Euler(lean*1.5,c[7]*1.4*express,-.038*support,'YXZ')).toArray(row,34);
 new Quaternion().setFromEuler(new Euler(lean*.25,c[7]*.15*express,0,'YXZ')).toArray(row,47);
 row[44]=.016*support;row[45]=c[8]*express;row[46]=0;
 return row;
}
export function referenceSprintFoot(phase:number,speed:number,legLength:number){
 const c=referenceRunChannels(phase),t=(phase%1+1)%1;
 // Match the controller's full travel during stance, including cadence
 // scaling. Limit only the short mascot rigs to a reachable stride.
 const distance=footCycleDistance(speed)*Math.min(gaitScale(legLength),legLength/.8);
 const stance=2/12,follow=1/12,extent=(stance+follow)/2;
 let travel:number;
 if(t<stance)travel=stance/2-t;
 else if(t<stance+follow)travel=-extent+(stance+follow-t)**2/(2*follow);
 else if(t>1-follow)travel=extent-(t-1+follow)**2/(2*follow);
 else travel=extent*(2*MathUtils.smoothstep(t,stance+follow,1-follow)-1);
 return {z:travel*distance,lift:c[1]*legLength*Math.min(1,legLength/.7),pitch:c[2],contact:t<stance};
}
