import * as T from 'three';
import {detroitPoliceCar} from './detroitPoliceCar.mjs';

// A private controller for the selectable unit. Autonomous DPD cars keep
// their original LOD, lightweight cabin and independent convoy blink clock.
export function playablePatrol(beam,gt=false){
 const {root,door,exterior,contact,wheels,cabin,clear,pane,mirror,
  blue,red,fronts,tails,left,right,reverse,radius}=detroitPoliceCar(gt?'dpd-mustang':'dpd-charger',true);
 const axle=new T.Vector4(radius,wheels[0].position.z,wheels[2].position.z,1);
 const wheelbase=axle.y-axle.z,point=new T.Vector3();
 const contacts=wheels.map((wheel,i)=>{
  wheel.name=['Front right','Front left','Rear right','Rear left'][i]+' patrol wheel';
  wheel.castShadow=true;
  return {x:wheel.position.x,z:wheel.position.z,dy:0,phase:0};
 });
 // Track generated assets before adding the shared beam, radio or camera.
 const owned=new Set();
 root.traverse(node=>{
  if(!node.isMesh||node===contact)return;
  owned.add(node.geometry);owned.add(node.material);
  if(node.material.map)owned.add(node.material.map);
 });
 beam.name='Patrol headlight beam';beam.visible=false;root.add(beam);
 for(const [name,mesh] of Object.entries({blue,red,mirror,fronts,tails,left,right,reverse})){
  mesh.name='Patrol '+name;
 }
 function reset(){
  for(const entry of contacts)entry.phase=entry.dy=0;
  left.visible=right.visible=blue.visible=mirror.visible=red.visible=reverse.visible=false;
  door.rotation.y=0;
 }
 function update(p,dt,gear,lamps,motion,reduced,angle,siren){
  const steering=motion.y,night=motion.w,tan=Math.tan(steering);
  for(let i=0;i<4;i++){
   const mesh=wheels[i],entry=contacts[i],side=Math.sign(entry.x);
   const arc=1-entry.x*tan/wheelbase,steer=i<2?Math.atan2(tan,arc):0;
   // Ackermann steering. Each loaded tire covers its own signed arc.
   entry.phase=(entry.phase+dt*p.speed*Math.hypot(arc,i<2?tan:0)/radius)%(2*Math.PI);
   mesh.rotation.set(side*entry.phase,(side<0?Math.PI:0)+steer,0,'YXZ');
   const height=point.set(entry.x,radius,entry.z).applyQuaternion(root.quaternion).y;
   const ride=radius+entry.dy-root.position.y-height;
   mesh.position.y=radius+T.MathUtils.clamp(ride,-.072,.031);
  }
  door.rotation.y=-angle*1.03;
  fronts.material.color.set(0xf9fbff).multiplyScalar((p.engine===false?.22:.65)+night);
  tails.material.color.set(0xff1525).multiplyScalar(lamps.y?1.65:.22+.36*night);
  reverse.visible=gear==='R'&&p.engine!==false;
  const blink=reduced||motion.z<.5;
  left.visible=blink&&(lamps.x===1||lamps.x===2);
  right.visible=blink&&(lamps.x===-1||lamps.x===2);
  if(gt&&blink){
   const step=reduced?2:Math.min(2,Math.floor(motion.z*8));
   if(left.visible)left.geometry.setDrawRange(0,left.userData.sweep[step]);
   if(right.visible)right.geometry.setDrawRange(0,right.userData.sweep[step]);
  }
  blue.visible=mirror.visible=lamps.w>0&&(reduced||motion.z<.5);
  red.visible=lamps.w>0&&(reduced||motion.z>=.5);
  cabin.update({speed:p.speed,pose:p,s:Math.floor((p.distance??0)/8)*16,steering,gear,siren,lights:lamps.w});
 }
 reset();
 update({speed:0,x:0,z:0},0,'P',new T.Vector4(0,0,0,0),new T.Vector4(0,0,0,0),true,0,0);
 return {root,door,exterior,beam,contact,contacts,axle,update,reset,
  interior(inside,driverView){
   clear.material.opacity=pane.material.opacity=inside?.085:.39;
   cabin.interior(inside&&driverView);
  },
  dispose(){for(const resource of owned)resource.dispose();owned.clear();}
 };
}
