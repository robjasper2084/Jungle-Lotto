import type {Object3D} from 'three';

/** Select the late bridge spans and island landing from the authored map.
 * Native ride reports locate repeatable stalls in this region. Preserve the
 * launch lane's lateral offset, bounded to the central half of the deck.
 * This is a loading-screen view plan, not a ride route or physics change.
 */
function bridgeLane(a:readonly number[],b:readonly number[],launch:readonly number[],width:number){
 const dx=b[0]-a[0],dz=b[1]-a[1],length=Math.hypot(dx,dz);
 if(!Number.isFinite(length)||length<=0||!Number.isFinite(width)||width<=0||!Number.isFinite(launch[0])||!Number.isFinite(launch[1]))throw Error('Invalid bridge preparation geometry');
 const heading=Math.atan2(dx,dz),nx=dz/length,nz=-dx/length;
 const offset=Math.max(-width/4,Math.min(width/4,(launch[0]-a[0])*nx+(launch[1]-a[1])*nz));
 return {length,at:(fraction:number)=>({
  x:a[0]+dx*fraction+offset*nx,z:a[1]+dz*fraction+offset*nz,heading
 })};
}
export function bridgeGameplayWarmupPlan(a:readonly number[],b:readonly number[],launch:readonly number[],width:number){
 const lane=bridgeLane(a,b,launch,width);
 return [.76,.895,.91,1+18/lane.length].map(lane.at);
}

/** The first Sunset Point tiles become visible before the late-span views. */
export function bridgeGardenEntry(a:readonly number[],b:readonly number[],launch:readonly number[],width:number){
 return bridgeLane(a,b,launch,width).at(.653);
}

/** The native tablet exposes the riverbank birds just before the deck.
 * The first Sunset Point draw uses a different mask from the later landing.
 * Separate island views keep the near canal lilies in the forward frustum
 * and bind both distant fish schools and the kingfisher before riding. */
export function tabletBridgeWarmupPlan(a:readonly number[],b:readonly number[],launch:readonly number[],width:number){
 const lane=bridgeLane(a,b,launch,width);
 return [lane.at(-51/lane.length),lane.at(.646),lane.at(1+120/lane.length),lane.at(1+234/lane.length)];
}

/** The early full-ride stall was on the actual launch lane, roughly
 * X221 Z399. The diagnostic route also stalled near X141 Z255. These
 * are covered ANGLE Metal views. Touch emulation first hit X223 Z403.
 * Keep the original late views and Safari's separate Apple GPU path. */
export function bridgeMetalPrelude(a:readonly number[],b:readonly number[],launch:readonly number[],width:number,
 touch=false,ecology=import.meta.env?.VITE_JEFFERSON_ECOLOGY_PREVIEW==='1'){
 const lane=bridgeLane(a,b,launch,width);
 if(touch)return [lane.at(.391)];
 const spans=[lane.at(.15),lane.at(.385),bridgeGardenEntry(a,b,launch,width)];
 // The closest covered span and spawn both miss the 120 m riverbank bird
 // pool. Select the actual approach grass and bird buffers while the launch
 // screen still covers the full desktop Metal draw. Keep the touch path above.
 if(ecology)spans.unshift(lane.at(-48/lane.length));
 return spans;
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

/** Use an existing render root only while the loading overlay owns the view.
 * Keep its authored geometry, materials, animation pose and scene ownership.
 * Restore transforms and all visibility flags even if a warmup draw throws.
 */
export function stageBridgeWarmupActor(root:Object3D,parts:readonly Object3D[],fallback:Object3D,x:number,y:number,z:number,heading:number){
 const saved=[root,...parts,fallback].map(object=>({object,visible:object.visible}));
 const restorePose=stageBridgeWarmupRider(root,x,y,z,heading);
 const restore=()=>{try{for(const {object,visible} of saved)object.visible=visible;}finally{restorePose();}};
 try{
  root.visible=true;
  for(const part of parts)part.visible=true;
  fallback.visible=false;
 }catch(error){restore();throw error;}
 return restore;
}
