import * as T from 'three';

/** Link alone leaves driver work until the aircraft actually enters the view.
 * Borrow the hidden patrol for the existing covered colour pass.
 * Do not start navigation, change its skin or advance any animation. */
export function stagePatrolForView(root:T.Object3D|undefined,view:T.PerspectiveCamera,restorePilotBounds=false,primeMotors=false){
 if(!root||root.visible||!root.parent||!root.matrixAutoUpdate)return;
 // r185 caches each skinned sphere on its first frustum or depth-sort
 // query. The idle pose can differ from the pilot's first grip animation.
 // Keep authored or already computed spheres, including the batch proxies.
 // r185 initializes this field to null even though the declarations omit it.
 const cold:{boundingSphere:T.Sphere|null}[]=[];
 if(restorePilotBounds)root.traverse(mesh=>{
  if(mesh instanceof T.SkinnedMesh&&mesh.boundingSphere===null)cold.push(mesh);
 });
 // At rest the rotor disks and motor shimmer have zero opacity and are
 // hidden. Bind their real buffers in the covered pass without spinning up.
 const effects:T.InstancedMesh[]=[];
 if(primeMotors)root.traverse(mesh=>{
  if(mesh instanceof T.InstancedMesh&&!mesh.visible&&
     (mesh.name==='Jetson_Rotor_Blur'||mesh.name==='Jetson_Motor_Haze')&&mesh.geometry.hasAttribute('motorSample')){
   effects.push(mesh);
   if(mesh.boundingSphere===null)cold.push(mesh);
  }
 });
 const position=root.position.clone();
 const target=view.getWorldDirection(new T.Vector3()).multiplyScalar(16).add(view.getWorldPosition(new T.Vector3()));
 root.position.copy(root.parent.worldToLocal(target));root.visible=true;
 for(const mesh of effects)mesh.visible=true;
 return ()=>{
  for(const mesh of effects)mesh.visible=false;
  for(const mesh of cold)mesh.boundingSphere=null;
  root.visible=false;root.position.copy(position);root.updateMatrixWorld(true);
 };
}

// Each preparation owns a private camera. Consume its request once, before
// any asynchronous wait, and reuse the same actor for all preflight batches.
const pending=new WeakMap<T.Camera,{root:T.Object3D;restorePilotBounds:boolean;primeMotors:boolean}>();
export function queuePatrolDraw(view:T.PerspectiveCamera,root:T.Object3D,{restorePilotBounds=false,primeMotors=false}={}){
 pending.set(view,{root,restorePilotBounds,primeMotors});
}
export function takePatrolDraw(view:T.Camera){
 const request=pending.get(view);pending.delete(view);
 if(request&&view instanceof T.PerspectiveCamera)return ()=>stagePatrolForView(request.root,view,request.restorePilotBounds,request.primeMotors);
}
