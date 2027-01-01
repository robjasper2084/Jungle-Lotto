import * as T from 'three';

/** Link alone leaves driver work until the aircraft actually enters the view.
 * Borrow the hidden patrol for the existing covered one-pixel colour pass.
 * Do not start navigation, change its skin or advance any animation. */
export function stagePatrolForView(root:T.Object3D|undefined,view:T.PerspectiveCamera){
 if(!root||root.visible||!root.parent||!root.matrixAutoUpdate)return;
 const position=root.position.clone();
 const target=view.getWorldDirection(new T.Vector3()).multiplyScalar(16).add(view.getWorldPosition(new T.Vector3()));
 root.position.copy(root.parent.worldToLocal(target));root.visible=true;
 return ()=>{
  root.visible=false;root.position.copy(position);root.updateMatrixWorld(true);
 };
}

// Each preparation owns a private camera. Consume its request once, before
// any asynchronous wait, and reuse the same actor for all preflight batches.
const pending=new WeakMap<T.Camera,T.Object3D>();
export function queuePatrolDraw(view:T.PerspectiveCamera,root:T.Object3D){pending.set(view,root);}
export function takePatrolDraw(view:T.Camera){
 const root=pending.get(view);pending.delete(view);
 if(root&&view instanceof T.PerspectiveCamera)return ()=>stagePatrolForView(root,view);
}

/** The hidden traffic Fleetwood shares the patrol's covered colour pass,
 * after the shadow selection and before its fence. Keep the original light
 * list, and never displace another actor queued for this camera. */
export function queueBridgeCadillac(scene:T.Scene,view:T.PerspectiveCamera,car:T.Object3D|undefined){
 if(!car||car.name!=='Ambient gray Cadillac'||car.parent!==scene||car.visible||
    !car.matrixAutoUpdate||pending.has(view))return false;
 let hasLight=false;
 car.traverse(o=>{if(o instanceof T.Light)hasLight=true;});
 if(hasLight)return false;
 queuePatrolDraw(view,car);
 return true;
}
