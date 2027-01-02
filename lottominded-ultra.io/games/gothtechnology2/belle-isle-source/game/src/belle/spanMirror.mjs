import * as T from 'three';
import {prepareUnderDeck} from './spanUnderDeck.mjs';
import {Reflector} from 'three/addons/objects/Reflector.js';
import {sameStillAtmosphere} from './atmosphereProgramIdentity.ts';
import {localViewFrustum} from './localViewFrustum.ts';

// These static, opaque bridge finishes use rigid vertex positions. The world
// pass reorders indices later for its own span selection. Preserve this
// reflection's original index order and share all GPU buffers, omitting only
// runs proven outside the actual reflected view, in original triangle order.
const fixedFinishes=new Set([
 'MacArthur_Higgsfield_•_warm_limestone','MacArthur_MacArthur_galvanized_crash_barrier',
 'MacArthur_MacArthur_sidewalk_expansion_joints','MacArthur_Painted_steel_glazing_bars',
 'MacArthur_Patinated_bronze','MacArthur outer spandrel arches and cutwaters',
]);
function trimReflection(copy,name){
 const source=copy.geometry,material=copy.material,position=source.attributes.position,index=source.index;
 if(!fixedFinishes.has(name)||material?.constructor!==T.MeshStandardMaterial||material.transparent||
    material.displacementMap||material.wireframe||source.groups.length||Object.keys(source.morphAttributes).length||
    source.drawRange.start!==0||source.drawRange.count!==Infinity||!position?.isBufferAttribute||
    position.itemSize!==3||!(position.array instanceof Float32Array)||position.normalized||
    (index&&(!(index.array instanceof Uint16Array||index.array instanceof Uint32Array)||index.itemSize!==1||index.normalized)))return;
 const size=index?index.count:position.count,step=3*32,minGap=64,runs=[],xyz=position.array,order=index?.array;
 if(size<step*2||size%3)return;
 for(let i=0;i<size;i+=step){
  const box=new T.Box3(),end=Math.min(size,i+step);
  const {min,max}=box;
  for(let j=i;j<end;j++){
   const offset=(order?order[j]:j)*3,x=xyz[offset],y=xyz[offset+1],z=xyz[offset+2];
   min.x=Math.min(min.x,x);min.y=Math.min(min.y,y);min.z=Math.min(min.z,z);
   max.x=Math.max(max.x,x);max.y=Math.max(max.y,y);max.z=Math.max(max.z,z);
  }
  runs.push(box.expandByScalar(.05));
 }
 const view=new T.BufferGeometry();
 for(const [key,a] of Object.entries(source.attributes))view.setAttribute(key,a);
 view.setIndex(index);view.boundingSphere=source.boundingSphere;view.boundingBox=source.boundingBox;
 copy.geometry=view;
 const pv=position.version,iv=index?.version,compile=material.onBeforeCompile;
 // A few finishes contain several long, interleaved spans. Split only when
 // another draw avoids at least 2,048 triangles. Keep scratch on the private
 // reflection copy and issue at most three additional commands per finish.
 const gaps=new Int32Array(6);
 let gapCount=0,tail=0;
 copy.onBeforeRender=(renderer,scene,camera,geometry,m,group)=>{
  gapCount=0;
  view.setDrawRange(0,Infinity);
  if(geometry!==view||m!==material||m.onBeforeCompile!==compile||m.displacementMap||m.wireframe||m.transparent||
     view.attributes.position!==position||position.version!==pv||position.array!==xyz||
     view.index!==index||index?.version!==iv||index?.array!==order)return;
  const planes=localViewFrustum(camera,copy.matrixWorld).planes;
  // Reflector replaces the near plane. Use only left, right, top and bottom.
  let first=0,last=runs.length-1;
  while(first<=last&&outside(runs[first],planes))first++;
  if(first>last){view.setDrawRange(0,0);return;}
  while(last>first&&outside(runs[last],planes))last--;
  const start=first*step,end=Math.min(size,(last+1)*step);
  if(T.REVISION==='185'&&typeof renderer.renderBufferDirect==='function'&&!scene.overrideMaterial&&
     !group&&m.onBeforeRender===T.Material.prototype.onBeforeRender&&last-first>minGap){
   // Every gap large enough to split must include a probe. Only walk the
   // neighbours of a rejected probe, verifying every block before omitting it.
   let previous=first,stride=minGap,shortest=0;
   while(previous+stride<last){
    const probe=previous+stride;
    if(!outside(runs[probe],planes)){previous=probe;continue;}
    let left=probe,right=probe+1;
    while(left>previous+1&&outside(runs[left-1],planes))left--;
    while(right<last&&outside(runs[right],planes))right++;
    if(right-left>=stride){
     // A long clipped interval can come after all three slots filled.
     // Evict the shortest, keeping the other pairs in triangle order.
     if(gapCount===gaps.length){
      gaps.copyWithin(shortest,shortest+2);
      gapCount-=2;
     }
     gaps[gapCount++]=left*step;
     gaps[gapCount++]=right*step;
     if(gapCount===gaps.length){
      shortest=0;
      for(let i=2;i<gapCount;i+=2){
       if(gaps[i+1]-gaps[i]<=gaps[shortest+1]-gaps[shortest])shortest=i;
      }
      // Ties retain the earlier range. Shorter gaps no longer need probes.
      stride=1+(gaps[shortest+1]-gaps[shortest])/step;
     }
    }
    previous=right;
   }
  }
  view.setDrawRange(start,(gapCount?gaps[0]:end)-start);
  tail=end;
 };
 // r185 calls this hook immediately after renderBufferDirect, with this
 // object's model-view and normal matrices still current. Direct submissions
 // don't re-enter either hook. Keep the same VAO, material and draw order.
 copy.onAfterRender=(renderer,scene,camera,geometry,m,group)=>{
  try{
   for(let i=1;i<gapCount;i+=2){
    const start=gaps[i],end=i+1<gapCount?gaps[i+1]:tail;
    view.setDrawRange(start,end-start);
    renderer.renderBufferDirect(camera,scene,geometry,m,copy,group);
   }
  }finally{gapCount=0;view.setDrawRange(0,Infinity);}
 };
}
function outside(box,planes){
 const {min,max}=box;
 for(let i=0;i<4;i++){
  const {normal:n,constant}=planes[i];
  if(n.x*(n.x<0?min.x:max.x)+n.y*(n.y<0?min.y:max.y)+n.z*(n.z<0?min.z:max.z)+constant<0)return true;
 }
 return false;
}

// Reflection-only scene. Borrow the static arch meshes before spatial batching.
// No land, shadows, whole-world update, nested water or game UI in this pass.
const pending=new WeakMap();
export function prelinkSpanMirror(world,renderer,camera,ultra,epoch,boot){
 pending.get(world)?.(renderer,camera,ultra,epoch,boot);
}

// Material.clone() JSON-serializes userData. The six bridge finishes only
// own plain scalar metadata. Unknown application data stays on the live draw.
function cloneableFinish(m){
 const d=Object.getOwnPropertyDescriptor(m,'userData')?.value;
 return d&&Object.getPrototypeOf(d)===Object.prototype&&
  Object.values(Object.getOwnPropertyDescriptors(d)).every(p=>
   'value' in p&&['string','number','boolean'].includes(typeof p.value));
}

function makeMirror(width){
 const result=new Reflector(new T.PlaneGeometry(1,1),{textureWidth:width,textureHeight:width/2,multisample:0,clipBias:.0001});
 result.rotation.x=-Math.PI/2;result.updateMatrixWorld();
 return result;
}

export function spanMirror(world,bridge,r){
 const scene=new T.Scene(),sun=new T.DirectionalLight(),fill=new T.HemisphereLight(0xdfeaf3,0x465152,1.05);
 const finishes=new Map();
 scene.add(sun,fill);bridge.updateWorldMatrix(true,true);
 bridge.traverse(o=>{
  if(!o.isMesh||!/^MacArthur[ _]/i.test(o.name)||/rail|lamp/i.test(o.name))return;
  const copy=new T.Mesh(o.geometry,o.material);copy.matrixAutoUpdate=false;copy.matrix.copy(o.matrixWorld);
  trimReflection(copy,o.name);scene.add(copy);
  if(fixedFinishes.has(o.name))finishes.set(o.name,{mesh:copy,compile:o.material.onBeforeCompile,key:o.material.customProgramCacheKey});
 });
 const probe=world.userData.dayProbe;
 const u=world.userData.bridgeReflection={biMirror:{value:null},biUV:{value:new T.Matrix4()},biReflect:{value:0}};
 const center=new T.Vector3(264,7,467),prev=new T.Vector3(),rot=new T.Quaternion(),frustum=new T.Frustum(),proj=new T.Matrix4();
 const bound=new T.Box3(new T.Vector3(74,-24,145),new T.Vector3(450,18,800));
 const capturedSun=new T.Vector3();
 let mirror,last=-Infinity,prevCamera=null,projection=0;
 // Only the first desktop High/Ultra crossing can opt in. Prelink the
 // exact six static copies against their own two lights and linear target.
 // r185 shares programs by key, but stores only the last uniform table per
 // material. Temporary owners keep real uniforms in the original order.
 let staged,release,restoreUpper;
 pending.set(world,(renderer,camera,ultra,epoch,boot)=>{
  if(r!==renderer||T.REVISION!=='185'||mirror||staged||epoch.aborted||boot.aborted||
     !probe?.islandPhoto.value||world.overrideMaterial||camera.constructor!==T.PerspectiveCamera||camera.layers.mask!==1||
     camera.fov!==60||camera.zoom!==1||!Number.isFinite(camera.aspect)||camera.aspect<=0||camera.view?.enabled||camera.filmOffset!==0||
     camera.near!==.08||camera.far!==22000||camera.userData.tabletFlightView||r.capabilities.precision!=='highp'||
     r.xr.isPresenting||r.getRenderTarget()||r.getScissorTest()||r.getActiveCubeFace()||r.getActiveMipmapLevel()||
     r.clippingPlanes.length||r.localClippingEnabled||!r.sortObjects||!r.autoClear)return;
  if(finishes.size!==fixedFinishes.size||scene.children.length!==2+fixedFinishes.size)return;
  const copies=Array.from(finishes.values()).sort((a,b)=>a.mesh.material.id-b.mesh.material.id);
  if(!copies.every(({mesh:o,compile,key})=>{
   const m=o.material;
   return m?.constructor===T.MeshStandardMaterial&&cloneableFinish(m)&&m.visible&&!m.transparent&&!m.wireframe&&
    // Static multi-draw batches may rewrap a shared bronze finish after
    // registration. Only accept a known still owner and the original key.
    ((m.onBeforeCompile===compile&&m.customProgramCacheKey===key)||
     (m.onBeforeCompile!==compile&&m.customProgramCacheKey!==key&&sameStillAtmosphere(compile,m.onBeforeCompile)&&
      m.customProgramCacheKey()===key.call(m)))&&m.onBeforeRender===T.Material.prototype.onBeforeRender&&
    !m.displacementMap&&!m.envMap&&m.precision===null&&!m.clippingPlanes?.length&&
    Object.keys(m.defines).length===1&&m.defines.STANDARD===''&&!o.geometry.groups.length;
  }))return;
  const width=ultra&&r.capabilities.maxTextureSize>=1536?1536:768;
  const batch=new T.Group();
  staged=makeMirror(width);
  release=()=>{
   epoch.removeEventListener('abort',release);boot.removeEventListener('abort',release);
   for(const copy of batch.children)copy.material.dispose();
   if(staged!==mirror){staged.dispose();staged.geometry.dispose();}
   staged=release=undefined;
  };
  epoch.addEventListener('abort',release,{once:true});boot.addEventListener('abort',release,{once:true});
  try{
   for(const {mesh:{geometry,material}} of copies){
    const m=material.clone();
    m.onBeforeCompile=material.onBeforeCompile.bind(material);
    m.customProgramCacheKey=material.customProgramCacheKey.bind(material);
    batch.add(new T.Mesh(geometry,m));
   }
   restoreUpper??=prepareUnderDeck(scene,r,finishes,()=>mirror?.getRenderTarget());
   try{r.setRenderTarget(staged.getRenderTarget());r.compile(batch,camera,scene);}
   finally{r.setRenderTarget(null);}
  }catch(error){release?.();throw error;}
 });
 function update(camera,dir,q,ultra=false){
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
   mirror=staged?.getRenderTarget().width===width?staged:makeMirror(width);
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
   }finally{restoreUpper?.();r.setClearAlpha(alpha);r.shadowMap.needsUpdate=needs}
   capturedSun.copy(dir);prev.copy(camera.position);rot.copy(camera.quaternion);last=now;prevCamera=camera;projection=pv;
  }
  u.biReflect.value=(1-T.MathUtils.smoothstep(camera.position.distanceTo(center),620,720))*probe.islandPhoto.value;
 }
 return (camera,dir,q,ultra=false)=>{
  if(!release)return update(camera,dir,q,ultra);
  try{return update(camera,dir,q,ultra);}finally{release?.();}
 };
}
