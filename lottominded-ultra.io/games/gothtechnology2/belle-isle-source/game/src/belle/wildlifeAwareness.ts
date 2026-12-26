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

// A camera or weather clock can keep ticking behind menus. Discard paused
// time, including the first resumed delta, without counting a second view.
export class WildlifeClock{
 private last=NaN;
 private time=0;
 private playing=false;
 sample(source:number,running:boolean){
  if(!Number.isFinite(source))return this.time;
  if(!Number.isFinite(this.last)||source<this.last)this.time=source;
  else if(running&&this.playing)this.time+=source-this.last;
  this.last=source;this.playing=running;
  return this.time;
 }
}
