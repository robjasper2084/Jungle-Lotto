import {sampleHeroAction} from './heroActions.ts';
export const WHEEL_PICKUP_APPROACH=.20;
export const WHEEL_PICKUP_DURATION=1.05;
export const WHEEL_REMOUNT_DURATION=.65;
export const WHEEL_PICKUP_TOTAL=WHEEL_PICKUP_APPROACH+WHEEL_PICKUP_DURATION+WHEEL_REMOUNT_DURATION;
const clamp=(n:number)=>Math.max(0,Math.min(1,n));
const smooth=(n:number)=>{n=clamp(n);return n*n*(3-2*n);};
const window=(t:number,a:number,b:number,c:number,d:number)=>smooth((t-a)/(b-a))*(1-smooth((t-c)/(d-c)));
// The controller already eases the rider origin. Use elapsed time for the
// authored steps so the swing leg doesn't rush through mid-stride twice.
function wheelStepPhase(blend:number){
 return blend<=0||blend>=1?clamp(blend):.5-Math.sin(Math.asin(1-2*blend)/3);
}
// Load the handle before the case leaves the ground, then take the
// rider's weight on one pedal before the trailing foot comes up.
export function wheelTransfer(phase:number,blend:number,reduced=false,off=false){
 const mount=wheelStepPhase(blend);
 const amount=reduced?.35:1;
 const load=window(phase,.04,.28,.71,.92);
 const heave=window(phase,.37,.56,.59,.73);
 const support=window(mount,0,.17,.25,.54);
 const step=window(mount,.31,.56,.62,.87);
 const settle=window(mount,.69,.84,.85,1);
 const catchStep=window(mount,.15,.47,.55,.86);
 return {
  stepPhase:mount,
  hinge:amount*(.13*load-.09*heave),
  shift:amount*(.055*load-.038*heave),
  compression:amount*(.057*load-.051*heave),
  lateral:amount*(off?.115*catchStep-.024*support:.062*support-.075*step+.016*settle),
  dip:amount*(off?.045*support+.06*catchStep+.016*settle:.052*support+.038*settle),
  bank:amount*(off?.09*catchStep-.045*support:.074*support-.105*step+.032*settle)
 };
}
export function wheelPickupTiming(time:number){
 const phase=clamp((time-WHEEL_PICKUP_APPROACH)/WHEEL_PICKUP_DURATION);
 const [grip,lift]=sampleHeroAction("pickup",phase);
 return {phase,approach:smooth(time/WHEEL_PICKUP_APPROACH),mount:smooth((time-WHEEL_PICKUP_APPROACH-WHEEL_PICKUP_DURATION)/WHEEL_REMOUNT_DURATION),
  weight:smooth(phase/.12)*(1-smooth((phase-.88)/.12)),
  grip,lift};
}
