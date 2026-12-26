import type {Object3D} from 'three';

// Only an on-foot companion influences a colony. Do not search the scene
// graph each frame or publish the dog as an active chase target.
const companions=new WeakMap<Object3D,Object3D>();
export function trackCompanion(root:Object3D){
 let parent:Object3D|null;
 root.addEventListener('added',()=>{
  parent=root.parent;if(parent)companions.set(parent,root);
 });
 root.addEventListener('removed',()=>{
  if(parent&&companions.get(parent)===root)companions.delete(parent);
  parent=null;
 });
}
export function nearbyCompanion(scene:Object3D){
 const root=companions.get(scene);
 return root?.parent===scene&&root.visible?root.position:undefined;
}
