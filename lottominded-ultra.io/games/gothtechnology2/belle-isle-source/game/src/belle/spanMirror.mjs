import * as T from 'three';
import {Reflector} from 'three/addons/objects/Reflector.js';
// The mirror is built first, while its meshes still share the authored buffers.
// Transfer those copies once, indexed by their own landmark root.
const pendingCopies=new WeakMap();
export function takeSpanMirrorCopies(root){
 const copies=pendingCopies.get(root);
 pendingCopies.delete(root);
 return copies;
}
// Reflection-only scene. Borrow the static arch meshes before spatial batching.
// No land, shadows, whole-world update, nested water or game UI in this pass.
export function spanMirror(world,bridge,r,copies=new Map()){
 const scene=new T.Scene(),sun=new T.DirectionalLight(),fill=new T.HemisphereLight(0xdfeaf3,0x465152,1.05);
 scene.add(sun,fill);bridge.updateWorldMatrix(true,true);
 bridge.traverse(o=>{
  if(!o.isMesh||!/^MacArthur[ _]/i.test(o.name)||/rail|lamp/i.test(o.name))return;
  const copy=new T.Mesh(o.geometry,o.material);copy.matrixAutoUpdate=false;copy.matrix.copy(o.matrixWorld);scene.add(copy);
  copies.set(o,copy);
 });
 pendingCopies.set(bridge,copies);
 const probe=world.userData.dayProbe;
 const u=world.userData.bridgeReflection={biMirror:{value:null},biUV:{value:new T.Matrix4()},biReflect:{value:0}};
 const center=new T.Vector3(264,7,467),prev=new T.Vector3(),rot=new T.Quaternion(),frustum=new T.Frustum(),proj=new T.Matrix4();
 const bound=new T.Box3(new T.Vector3(74,-24,145),new T.Vector3(450,18,800));
 const capturedSun=new T.Vector3();
 let mirror,last=-Infinity,prevCamera=null,projection=0;
 return (camera,dir,q,ultra=false)=>{
  u.biReflect.value=0;
  const enhanced=ultra&&!r.xr.isPresenting&&camera.userData.tabletFlightView!==true&&r.capabilities.maxTextureSize>=1536;
  const width=enhanced?1536:768,height=width/2;
  if(!probe?.islandPhoto.value||q==='smooth'||r.xr.isPresenting||camera.position.y<.04||camera.position.distanceToSquared(center)>720**2)return;
  camera.updateMatrixWorld();
  if(!frustum.setFromProjectionMatrix(proj.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)).intersectsBox(bound))return;
  // Resize only when the reflection is actually visible. Do not allocate or
  // invalidate GPU targets during distant, underwater or disabled views.
  if(mirror){const target=mirror.getRenderTarget();if(target.width!==width||target.height!==height){target.setSize(width,height);last=-Infinity;}}
  if(!mirror){
   mirror=new Reflector(new T.PlaneGeometry(1,1),{textureWidth:width,textureHeight:height,multisample:0,clipBias:.0001});
   mirror.rotation.x=-Math.PI/2;mirror.updateMatrixWorld();
   u.biMirror.value=mirror.getRenderTarget().texture;
   u.biUV.value=mirror.material.uniforms.textureMatrix.value;
   r.domElement.addEventListener('webglcontextrestored',()=>last=-Infinity)
  }
  const now=performance.now(),pv=camera.projectionMatrix.elements[0],movement=prev.distanceToSquared(camera.position),turn=rot.angleTo(camera.quaternion);
  // Reproject the cached image in world space between captures.
  if(prevCamera!==camera||pv!==projection||movement>36||turn>.11||!Number.isFinite(last)||
    now-last>1600&&(capturedSun.distanceToSquared(dir)>.00001||movement>.0004||turn>.0002)||
    now-last>85&&(movement>.25||turn>.012)){
   sun.position.copy(dir);sun.color.set(0xffedcc);sun.intensity=2.4;
   const alpha=r.getClearAlpha(),needs=r.shadowMap.needsUpdate;
   try{
    r.setClearAlpha(0);r.shadowMap.needsUpdate=false;
    mirror.onBeforeRender(r,scene,camera);
   }finally{r.setClearAlpha(alpha);r.shadowMap.needsUpdate=needs}
   capturedSun.copy(dir);prev.copy(camera.position);rot.copy(camera.quaternion);last=now;prevCamera=camera;projection=pv;
  }
  u.biReflect.value=(1-T.MathUtils.smoothstep(camera.position.distanceTo(center),620,720))*probe.islandPhoto.value;
 };
}
