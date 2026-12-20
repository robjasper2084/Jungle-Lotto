import {sampleHeroAction} from './heroActions.ts';
export const WHEEL_PICKUP_APPROACH=.20;
export const WHEEL_PICKUP_DURATION=1.05;
export const WHEEL_REMOUNT_DURATION=.65;
export const WHEEL_PICKUP_TOTAL=WHEEL_PICKUP_APPROACH+WHEEL_PICKUP_DURATION+WHEEL_REMOUNT_DURATION;
const clamp=(n:number)=>Math.max(0,Math.min(1,n));
const smooth=(n:number)=>{n=clamp(n);return n*n*(3-2*n);};
// Load the handle before the case leaves the ground, then take the
// rider's weight on one pedal before the trailing foot comes up.
export function wheelTransfer(phase:number,mount:number,reduced=false){
 const window=(t:number,a:number,b:number,c:number,d:number)=>smooth((t-a)/(b-a))*(1-smooth((t-c)/(d-c)));
 const amount=reduced?.35:1;
 const load=window(phase,.08,.32,.57,.84);
 const heave=window(phase,.34,.51,.60,.77);
 const support=window(mount,.01,.20,.29,.59);
 const step=window(mount,.33,.57,.68,.89);
 const settle=window(mount,.70,.86,.87,1);
 return {
  hinge:amount*(.13*load-.05*heave),
  shift:amount*(.045*load-.073*heave),
  compression:amount*(.048*load-.022*heave),
  lateral:amount*(.062*support-.07*step+.022*settle),
  dip:amount*(.045*support+.034*settle),
  bank:amount*(.075*support-.105*step+.038*settle)
 };
}
export function wheelPickupTiming(time:number){
 const phase=clamp((time-WHEEL_PICKUP_APPROACH)/WHEEL_PICKUP_DURATION);
 const [grip,lift]=sampleHeroAction("pickup",phase);
 return {phase,approach:smooth(time/WHEEL_PICKUP_APPROACH),mount:smooth((time-WHEEL_PICKUP_APPROACH-WHEEL_PICKUP_DURATION)/WHEEL_REMOUNT_DURATION),
  weight:smooth(phase/.12)*(1-smooth((phase-.88)/.12)),
  grip,lift};
}
