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
// The road car may still be visible in another pool. Share its buffers and
// material for the covered launch draw without moving or reparenting the car.
const roadViews=new WeakMap<T.Camera,{scene:T.Scene;paint:T.Mesh}>();
export function queueRoadPatrolDraw(view:T.PerspectiveCamera,scene:T.Scene,paint:T.Mesh){
 roadViews.set(view,{scene,paint});
}
export function takePatrolDraw(view:T.Camera){
 const root=pending.get(view);pending.delete(view);
 const road=roadViews.get(view);roadViews.delete(view);
 if(!(view instanceof T.PerspectiveCamera)||(!root&&!road))return;
 return ()=>{
  const restore=stagePatrolForView(root,view);
  if(!road)return restore;
  const {scene,paint}=road;
  const sample=new T.Mesh(paint.geometry,paint.material);
  sample.name='Road patrol · covered paint upload';
  sample.layers.mask=paint.layers.mask;
  sample.receiveShadow=paint.receiveShadow;
  sample.frustumCulled=false;
  try{
   sample.position.copy(scene.worldToLocal(view.getWorldDirection(new T.Vector3()).multiplyScalar(16).add(view.getWorldPosition(new T.Vector3()))));
   scene.add(sample);
  }catch(error){sample.removeFromParent();restore?.();throw error;}
  return ()=>{try{sample.removeFromParent();}finally{restore?.();}};
 };
}
