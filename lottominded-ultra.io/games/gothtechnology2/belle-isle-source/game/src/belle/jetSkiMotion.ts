import * as T from 'three';
import type {BoatController} from './boatController.ts';

/** Relative to the rider's bind pose. The wrist solver runs afterwards so
 * leaning and turning do not pull either hand away from the bars. */
function joint(rider:T.Object3D,name:string){
 const bone=rider.getObjectByName(name);
 if(!bone?.parent)return ()=>{};
 const rest=bone.quaternion.clone(),frame=bone.parent.getWorldQuaternion(new T.Quaternion());
 const inverse=frame.clone().invert(),rotation=new T.Quaternion(),angles=new T.Euler();
 return (pitch:number,yaw:number,roll:number)=>{
  rotation.setFromEuler(angles.set(pitch,yaw,roll,'YXZ'));
  bone.quaternion.copy(inverse).multiply(rotation).multiply(frame).multiply(rest);
 };
}

export function createSkiAnimation(group:T.Object3D,rider:T.Object3D,bars:T.Object3D){
 const part=(name:string)=>{
  const object=group.getObjectByName(name);
  if(!object)throw Error('Missing jet ski pivot '+name);
  return object;
 };
 const pump=part('Impeller'),nozzle=part('Jet_Nozzle'),trigger=part('Throttle_Lever'),lever=part('Brake_Lever');
 const back=joint(rider,'Spine'),head=joint(rider,'Head');
 let tuck=0,lean=0;
 function reset(){
  tuck=lean=0;
  bars.rotation.y=pump.rotation.z=nozzle.rotation.y=nozzle.rotation.x=trigger.rotation.x=lever.rotation.x=0;
  back(0,0,0);head(0,0,0);
 }
 function update(sim:BoatController,dt:number,angle:number,reduced:boolean,braking:boolean){
  const t=sim.telemetry,step=T.MathUtils.clamp(dt,0,.1),load=Math.max(0,t.throttle);
  const squeeze=1-Math.exp(-step*19),spring=1-Math.exp(-step*9);
  trigger.rotation.x+=(load*.36-trigger.rotation.x)*squeeze;
  lever.rotation.x+=((braking||t.throttle<0?.34:0)-lever.rotation.x)*squeeze;
  nozzle.rotation.y=-angle*.82;
  nozzle.rotation.x=.078*t.planing-.22*lever.rotation.x;
  if(!reduced)pump.rotation.z=(pump.rotation.z+step*t.rpm*.019)%(2*Math.PI);
  const compression=Math.min(1,Math.max(0,t.verticalAcceleration)/19);
  tuck+=((reduced?0:.18*t.planing+.08*load+.09*compression)-tuck)*spring;
  lean+=((reduced?0:-angle*.52*t.planing)-lean)*spring;
  back(.105+tuck,angle*.28,lean);
  head(-.08-.8*tuck,angle*.55,-.51*lean);
 }
 return {reset,update};
}
