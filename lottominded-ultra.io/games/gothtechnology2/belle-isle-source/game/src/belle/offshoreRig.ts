import * as T from 'three';
import type {BoatController} from './boatController.ts';
import {offshoreWrap} from './riverFinish.ts';

export function installOffshoreRig(root:T.Object3D){
 const lid=root.getObjectByName('Engine_Hatches'),lever=root.getObjectByName('Twin_Throttles');
 const wrap=offshoreWrap(root);
 let open=false,lift=0,throttle=0;
 const setPose=()=>{
  // In glTF space the compartment is forward of its hinge at the transom.
  if(lid){lid.rotation.x=-1.39*lift;lid.updateMatrix();}
  if(lever){lever.rotation.x=.63*throttle;lever.updateMatrix();}
 };
 return {wrap,get open(){return open;},get lift(){return lift;},get throttle(){return throttle;},
  toggle(sim:BoatController){
   if(!open&&(Math.abs(sim.pose.speed)>.45||Math.abs(sim.telemetry.throttle)>.05))return false;
   open=!open;return true;
  },
  update(sim:BoatController,dt:number){
   if(Math.abs(sim.pose.speed)>.45||Math.abs(sim.telemetry.throttle)>.05)open=false;
   const step=Math.min(.1,Math.max(0,dt));
   lift=T.MathUtils.clamp(lift+(open?1:-1)*step*1.18,0,1);
   throttle=T.MathUtils.damp(throttle,sim.telemetry.throttle,12,step);
   setPose();
  },
  reset(){open=false;lift=throttle=0;setPose();}
 };
}
