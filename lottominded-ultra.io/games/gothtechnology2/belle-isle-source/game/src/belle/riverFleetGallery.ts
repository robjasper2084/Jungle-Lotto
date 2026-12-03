import * as T from 'three';
/** Local, build-gated review camera only. Never writes a vessel or player pose. */
export function installRiverFleetGallery(scene:T.Scene,camera:T.PerspectiveCamera){
 const fleet=scene.getObjectByName('Detroit River traffic');
 if(!fleet)throw Error('Actual river fleet not found');
 const ids=fleet.children.filter(c=>c instanceof T.Group).map(c=>c.name);
 let selected='',frames=0;
 const bounds=new T.Box3(),size=new T.Vector3(),center=new T.Vector3(),eye=new T.Vector3(),offset=new T.Vector3();
 const localCorners:Array<T.Vector3>=Array.from({length:8},()=>new T.Vector3());
 let last:Record<string,unknown>|null=null;
 const api=Object.freeze({
  ids:()=>[...ids],
  select(id:unknown){if(typeof id!=='string'||!ids.includes(id))throw Error('Unknown actual vessel');selected=id;frames=0;last=null;},
  read:()=>last?JSON.parse(JSON.stringify(last)):null,
  stop(){selected='';last=null;}
 });
 Object.defineProperty(window,'__belleRiverGallery',{value:api,configurable:true,writable:false});
 function place(){
  const vessel=fleet!.children.find(c=>c.name===selected&&c instanceof T.Group);
  if(!vessel)return false;
  const hull=vessel.children[0];
  if(!(hull instanceof T.Mesh))return false;
  hull.geometry.computeBoundingBox();const box=hull.geometry.boundingBox!;
  box.getSize(size);box.getCenter(center);
  const length=size.z;
  if(!Number.isFinite(length)||length<=0)return false;
  // Constant local camera direction. Fit the entire actual model in both
  // landscape and portrait; allow generous margin for actual hull motion.
  const vfov=T.MathUtils.degToRad(42),hfov=2*Math.atan(Math.tan(vfov/2)*camera.aspect);
  const radius=Math.hypot(size.x,size.y,size.z)*.5;
  const distance=radius/Math.sin(Math.min(vfov,hfov)/2)*1.14;
  offset.set(.91,.19,.38).normalize().multiplyScalar(distance);
  eye.copy(center).add(offset);vessel.updateWorldMatrix(true,false);
  camera.position.copy(vessel.localToWorld(eye));camera.up.set(0,1,0);camera.lookAt(vessel.localToWorld(center.clone()));
  if(camera.fov!==42){camera.fov=42;camera.updateProjectionMatrix();}
  camera.updateMatrixWorld(true);
  return true;
 }
 return {place,rendered(){
  const vessel=fleet!.children.find(c=>c.name===selected&&c instanceof T.Group);
  if(!vessel)return;
  const hull=vessel.children[0];if(!(hull instanceof T.Mesh))return;
  const box=hull.geometry.boundingBox;if(!box)return;
  camera.updateMatrixWorld(true);vessel.updateWorldMatrix(true,false);
  let inside=true,minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity;
  for(let i=0;i<8;i++){
   const point=localCorners[i].set(i&1?box.max.x:box.min.x,i&2?box.max.y:box.min.y,i&4?box.max.z:box.min.z);
   point.applyMatrix4(vessel.matrixWorld).project(camera);
   inside&&=[point.x,point.y,point.z].every(Number.isFinite)&&Math.abs(point.x)<=.97&&Math.abs(point.y)<=.97&&point.z>=-1&&point.z<=1;
   minX=Math.min(minX,point.x);maxX=Math.max(maxX,point.x);minY=Math.min(minY,point.y);maxY=Math.max(maxY,point.y);
  }
  last={id:selected,frame:++frames,visible:vessel.visible,inside,screenBounds:[minX,minY,maxX,maxY],vertices:hull.geometry.getAttribute('position').count,
   camera:{position:camera.position.toArray(),fov:camera.fov,aspect:camera.aspect,matrix:camera.matrixWorld.toArray()},
   vessel:{position:vessel.position.toArray(),quaternion:vessel.quaternion.toArray()}};
 },dispose(){api.stop();Reflect.deleteProperty(window,'__belleRiverGallery');}};
}
