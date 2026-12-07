import type {Object3D} from 'three';

/** Select the late bridge spans and island landing from the authored map.
 * Native ride reports locate repeatable stalls in this region. Preserve the
 * launch lane's lateral offset, bounded to the central half of the deck.
 * This is a loading-screen view plan, not a ride route or physics change.
 */
export function bridgeGameplayWarmupPlan(a:readonly number[],b:readonly number[],launch:readonly number[],width:number){
 const dx=b[0]-a[0],dz=b[1]-a[1],length=Math.hypot(dx,dz);
 if(!Number.isFinite(length)||length<=0||!Number.isFinite(width)||width<=0||!Number.isFinite(launch[0])||!Number.isFinite(launch[1]))throw Error('Invalid bridge preparation geometry');
 const heading=Math.atan2(dx,dz),nx=dz/length,nz=-dx/length;
 const offset=Math.max(-width/4,Math.min(width/4,(launch[0]-a[0])*nx+(launch[1]-a[1])*nz));
 return [.76,.895,.91,1+18/length].map(fraction=>({
  x:a[0]+dx*fraction+offset*nx,z:a[1]+dz*fraction+offset*nz,heading
 }));
}

/** The camera alone can leave the real rider hundreds of metres behind it.
 * Stage only its render root under the loading screen, preserving its pose
 * and hierarchy. Never move the RideCore, traffic actor or collision state.
 */
export function stageBridgeWarmupRider(rider:Object3D,x:number,y:number,z:number,heading:number){
 const position=rider.position.clone(),quaternion=rider.quaternion.clone();
 const restore=()=>{rider.position.copy(position);rider.quaternion.copy(quaternion);rider.updateMatrixWorld(true);};
 try{
  rider.position.set(x,y,z);rider.rotation.set(0,heading,0);
  rider.updateMatrixWorld(true);
 }catch(error){restore();throw error;}
 return restore;
}

/** The handheld camera lives directly in the scene. Match Photography.update's
 * authored hand attachment while the staged rider is at the selected view.
 * Only loading-screen render state changes, and every saved value is restored.
 */
export function stageBridgeWarmupCarriedCamera(carried:Object3D,actor:Object3D){
 const hand=actor.getObjectByName('RightHand')??actor.getObjectByName('Hand_R');
 if(!hand||!carried.children.length)return;
 const position=carried.position.clone(),quaternion=carried.quaternion.clone(),visible=carried.visible;
 const restore=()=>{carried.position.copy(position);carried.quaternion.copy(quaternion);carried.visible=visible;carried.updateMatrixWorld(true);};
 try{
  carried.position.copy(hand.getWorldPosition(position.clone()));
  carried.quaternion.copy(actor.getWorldQuaternion(quaternion.clone()));
  carried.position.y-=.08;
  carried.visible=true;
  carried.updateMatrixWorld(true);
 }catch(error){restore();throw error;}
 return restore;
}
