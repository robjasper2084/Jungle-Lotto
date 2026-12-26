import {DepthFormat,PCFShadowMap,RedFormat,RGBAFormat,UnsignedByteType,type Camera,type DirectionalLight,type InstancedMesh,type MeshStandardMaterial,type Scene,type WebGLRenderer,type WebGLRenderTarget} from 'three';

/** Reuse the exact depth contribution of the static maple batches when the
 * directional light and the selected instance transforms have not changed. */
export function installMapleShadowReuse(
 renderer:WebGLRenderer,world:Scene,maples:readonly InstancedMesh[],reuseDepth:()=>boolean,
 compactTabletColor?:()=>boolean,
){
 const shadowMap=renderer.shadowMap;
 const nativeRender=shadowMap.render;
 const staticMeshes=new Set<InstancedMesh>();
 let source:WebGLRenderTarget|undefined,cache:WebGLRenderTarget|undefined,key:(number|string)[]|undefined;
 let sameViewCount=0,cacheReady=false,failed=false;
 let scratch:(number|string)[]=[],snapshots=new WeakMap<InstancedMesh,Float32Array>();
 const discardCopy=()=>{
  cache?.dispose();cache=undefined;cacheReady=false;
 };
 const release=()=>{
  source?.removeEventListener('dispose',release);
  discardCopy();source=undefined;key=undefined;
  sameViewCount=0;
  snapshots=new WeakMap();scratch.length=0;
 };
 renderer.domElement.addEventListener('webglcontextlost',release);

 shadowMap.render=function(lights,scene,camera){
  const native=()=>nativeRender.call(shadowMap,lights,scene,camera);
  const light=lights[0] as DirectionalLight|undefined;
  if(scene!==world)return native();
  if(!shadowMap.enabled||shadowMap.type!==PCFShadowMap){
   if(source)release();
   return native();
  }
  if(lights.length!==1||!light?.isDirectionalLight)return native();
  if(source&&source!==light.shadow.map)release();
  // r185 creates the target immediately before its first bind. Keep its
  // exact depth texture, comparison/filter settings and PCF draw sequence.
  // Only the unused RGBA8 attachment becomes R8, including in map.clone().
  if(light.shadow.map===null&&compactTabletColor?.()&&!renderer.xr.isPresenting){
   const bind=renderer.setRenderTarget;
   renderer.setRenderTarget=function(target,face,level){
    if(target&&target===light.shadow.map&&!target.samples&&target.textures.length===1&&
       target.depthTexture?.format===DepthFormat&&!Array.isArray(target.texture)&&
       target.texture.format===RGBAFormat&&target.texture.type===UnsignedByteType){
     target.texture.format=RedFormat;
    }
    bind.call(this,target,face,level);
   };
   try{return native();}finally{renderer.setRenderTarget=bind;}
  }
  // The first bind can still compact the unused color channel when the
  // device needs a single native depth target. Never retain a second
  // target across a transition out of a cacheable quality mode.
  if(!reuseDepth()){
   if(source)release();
   return native();
  }
  if(failed||
     renderer.xr.isPresenting||
     renderer.capabilities.reversedDepthBuffer||renderer.localClippingEnabled||renderer.getRenderTarget()||
     (camera as Camera&{isArrayCamera?:boolean}).isArrayCamera) return native();
  const shadow=light.shadow,map=shadow.map as WebGLRenderTarget|null,depth=map?.depthTexture;
  if(!(shadowMap.autoUpdate||shadowMap.needsUpdate)||!(shadow.autoUpdate||shadow.needsUpdate)||
     !map?.isWebGLRenderTarget||!depth||map.samples||map.width!==shadow.mapSize.x||map.height!==shadow.mapSize.y)return native();

  const next=scratch;
  next.length=0;
  next.push(camera.layers.mask,depth.id,map.width,map.height,light.id,
   ...light.matrixWorld.elements,...light.target.matrixWorld.elements,
   ...shadow.camera.projectionMatrix.elements,shadow.camera.up.x,shadow.camera.up.y,shadow.camera.up.z);
  staticMeshes.clear();
  for(const mesh of maples){
   const visible=mesh.visible&&mesh.castShadow&&mesh.layers.test(camera.layers)&&mesh.count>0;
   next.push(+visible);
   if(!visible)continue;
   const material=mesh.material as MeshStandardMaterial;
   // These batches are direct world children. Custom shadow hooks, morphs,
   // displacement and untracked clipping would require a different cache key.
   if(mesh.parent!==world||mesh.frustumCulled||mesh.customDepthMaterial||mesh.morphTexture||
      Object.hasOwn(mesh,'onBeforeShadow')||Object.hasOwn(mesh,'onAfterShadow')||
      !material.isMeshStandardMaterial||material.displacementMap||material.clippingPlanes?.length)continue;
   const {geometry}=mesh,{position,uv}=geometry.attributes;
   if(!position||!('version' in position)||uv&&!('version' in uv)||
      !(mesh.instanceMatrix.array instanceof Float32Array))continue;
   next.push(mesh.id,mesh.count,geometry.id,geometry.drawRange.start,geometry.drawRange.count,
    geometry.index?.version??-1,position.version,
    uv?.version??-1,material.uuid,material.version,+material.visible,
    material.side,material.shadowSide??-1,+material.wireframe,material.alphaTest,+material.alphaToCoverage,
    material.map?.id??-1,material.map?.version??-1,material.alphaMap?.id??-1,material.alphaMap?.version??-1,
    ...mesh.matrixWorld.elements);
   for(const texture of [material.map,material.alphaMap]){
    if(texture?.matrixAutoUpdate)texture.updateMatrix();
    if(texture)next.push(texture.channel,...texture.matrix.elements);
   }
   staticMeshes.add(mesh);
  }
  if(!staticMeshes.size){
   if(cache&&compactTabletColor?.())discardCopy();
   sameViewCount=0;return native();
  }
  let unchanged=source===map&&key?.length===next.length&&next.every((value,i)=>Object.is(value,key![i]));
  // Check active transforms even when a caller has not marked the attribute
  // dirty. Keep large instance buffers out of the per-refresh metadata key.
  if(unchanged){
   for(const mesh of staticMeshes){
    const saved=snapshots.get(mesh),live=mesh.instanceMatrix.array,length=mesh.count*16;
    if(!saved||saved.length<length){unchanged=false;break;}
    for(let i=0;i<length;i++)if(!Object.is(saved[i],live[i])){unchanged=false;break;}
    if(!unchanged)break;
   }
  }
  if(!unchanged){
   // A moving tablet no longer samples the previous maple depth copy.
   // Give that allocation back before drawing the new view, keeping the
   // primary PCF target and the full native caster pass intact.
   if(cache&&compactTabletColor?.())discardCopy();
   if(source!==map){
    // RenderTarget.setSize disposes in place. Never reuse a depth copy
    // across a resize, even when the renderer keeps the same map object.
    source=map;source.addEventListener('dispose',release);
   }
   for(const mesh of staticMeshes){
    const length=mesh.count*16,live=mesh.instanceMatrix.array as Float32Array;
    let saved=snapshots.get(mesh);
    if(!saved||saved.length<length){saved=new Float32Array(length);snapshots.set(mesh,saved);}
    saved.set(live.subarray(0,length));
   }
   scratch=key??[];key=next;cacheReady=false;sameViewCount=0;
   return native();
  }
  if(++sameViewCount<2)return native();

  const draw=renderer.renderBufferDirect,clear=renderer.clear;
  try{
   if(!cacheReady){
    cache??=map.clone();
    shadow.map=cache;
    renderer.renderBufferDirect=function(a,b,c,d,object,group){
     if(staticMeshes.has(object as InstancedMesh))draw.call(renderer,a,b,c,d,object,group);
    };
    native();
    shadow.map=map;
    shadowMap.needsUpdate=true;shadow.needsUpdate=true;
    cacheReady=true;
   }
   const cachedDepth=cache?.depthTexture;
   if(!cachedDepth)throw Error('Maple shadow depth is unavailable');
   renderer.clear=function(...args){
    clear.apply(renderer,args);
    if(renderer.getRenderTarget()!==map)return;
    renderer.copyTextureToTexture(cachedDepth,depth);
    renderer.setRenderTarget(map);
   };
   renderer.renderBufferDirect=function(a,b,c,d,object,group){
    if(!staticMeshes.has(object as InstancedMesh))draw.call(renderer,a,b,c,d,object,group);
   };
   native();
  }catch{
   // A renderer/driver error leaves the original complete pass in charge.
   failed=true;release();
   shadow.map=map;renderer.clear=clear;renderer.renderBufferDirect=draw;
   renderer.setRenderTarget(null);
   shadowMap.needsUpdate=true;shadow.needsUpdate=true;
   native();
  }finally{
   shadow.map=map;renderer.clear=clear;renderer.renderBufferDirect=draw;
  }
 };
}
