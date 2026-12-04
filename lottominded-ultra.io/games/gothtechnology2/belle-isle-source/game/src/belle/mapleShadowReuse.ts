import {PCFShadowMap,type Camera,type DirectionalLight,type InstancedMesh,type MeshStandardMaterial,type Scene,type WebGLRenderer,type WebGLRenderTarget} from 'three';

/** Reuse the exact depth contribution of the static maple batches when the
 * directional light and the selected instance transforms have not changed. */
export function installMapleShadowReuse(
 renderer:WebGLRenderer,world:Scene,maples:readonly InstancedMesh[],enabled:()=>boolean,
){
 let shadowMap=renderer.shadowMap;
 let nativeRender=shadowMap.render;
 const staticMeshes=new Set<InstancedMesh>();
 let source:WebGLRenderTarget|undefined,cache:WebGLRenderTarget|undefined,key:(number|string)[]|undefined;
 let sameViewCount=0,cacheReady=false,failed=false;
 const release=()=>{
  cache?.dispose();cache=undefined;source=undefined;key=undefined;
  sameViewCount=0;cacheReady=false;
 };
 renderer.domElement.addEventListener('webglcontextlost',release);

 const render:WebGLRenderer['shadowMap']['render']=function(lights,scene,camera){
  const native=()=>nativeRender.call(shadowMap,lights,scene,camera);
  const light=lights[0] as DirectionalLight|undefined;
  if(scene!==world||failed||!enabled()||lights.length!==1||!light?.isDirectionalLight||
     !shadowMap.enabled||shadowMap.type!==PCFShadowMap||renderer.xr.isPresenting||
     renderer.capabilities.reversedDepthBuffer||renderer.localClippingEnabled||renderer.getRenderTarget()||
     (camera as Camera&{isArrayCamera?:boolean}).isArrayCamera) return native();
  const shadow=light.shadow,map=shadow.map as WebGLRenderTarget|null,depth=map?.depthTexture;
  if(!(shadowMap.autoUpdate||shadowMap.needsUpdate)||!(shadow.autoUpdate||shadow.needsUpdate)||
     !map?.isWebGLRenderTarget||!depth||map.samples||map.width!==shadow.mapSize.x||map.height!==shadow.mapSize.y)return native();

  const next:(number|string)[]=[camera.layers.mask,depth.id,map.width,map.height,light.id,
   ...light.matrixWorld.elements,...light.target.matrixWorld.elements,
   ...shadow.camera.projectionMatrix.elements,...shadow.camera.up.toArray()];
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
   if(!position||!('version' in position)||uv&&!('version' in uv))continue;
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
   for(let i=0;i<mesh.count*16;i++)next.push(mesh.instanceMatrix.array[i]);
   staticMeshes.add(mesh);
  }
  if(!staticMeshes.size){sameViewCount=0;return native();}
  const unchanged=source===map&&key?.length===next.length&&next.every((value,i)=>Object.is(value,key![i]));
  if(!unchanged){
   if(source!==map){release();source=map;}
   key=next;cacheReady=false;sameViewCount=0;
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
 shadowMap.render=render;
 // Three replaces the shadow-map owner when its context is restored. The
 // lost listener already retired the old depth target; bind the optimization
 // to the new native pass and build its cache from fresh rendered depths.
 renderer.domElement.addEventListener('webglcontextrestored',()=>{
  if(renderer.shadowMap===shadowMap)return;
  if(shadowMap.render===render)shadowMap.render=nativeRender;
  shadowMap=renderer.shadowMap;nativeRender=shadowMap.render;failed=false;
  shadowMap.render=render;
 });
}
