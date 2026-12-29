import * as T from 'three';

/** r185 resolves instance counts in the object's pre-render hook, before the
 * direct draw. Only elide shader setup for a known-empty, already warmed
 * colour draw, or a warmed depth draw with no vertices in the world shadow pass. */
export function skipEmptyColourDraws(renderer:T.WebGLRenderer,scene:T.Scene,playing:()=>boolean,shadowPlaying?:()=>boolean){
 const direct=renderer.renderBufferDirect;
 if(T.REVISION!=='185'||!renderer.properties?.get)return;
 const sun=shadowPlaying?scene.children.find((o):o is T.DirectionalLight=>o instanceof T.DirectionalLight&&o.castShadow):undefined;
 const wrapped:T.WebGLRenderer['renderBufferDirect']=function(this:T.WebGLRenderer,camera,world,geometry,material,object,group){
  const instances=object as T.InstancedMesh;
  const batch=object as T.BatchedMesh&{_multiDrawCount?:number};
  if(world===scene&&this===renderer&&
    (((object as T.Mesh).isMesh===true&&!batch.isBatchedMesh&&geometry.drawRange.count===0)||
     (instances.isInstancedMesh===true&&instances.count===0)||
     (batch.isBatchedMesh===true&&batch._multiDrawCount===0))&&
    playing()&&!scene.overrideMaterial&&!renderer.xr.isPresenting&&
    renderer.getRenderTarget()===null&&camera instanceof T.PerspectiveCamera&&!(camera instanceof T.ArrayCamera)){
   const state=renderer.properties.get(material) as {currentProgram?:unknown;__version?:number};
   if(state?.currentProgram&&state.__version===material.version)return;
  }

  // r185 passes a null scene for depth submissions after the object's shadow
  // callback. Keep the original callback and skip only this world shadow map.
  if(world===null&&this===renderer&&sun?.parent===scene&&sun.castShadow&&camera===sun.shadow.camera&&
    sun.shadow.map&&renderer.getRenderTarget()===sun.shadow.map&&!scene.overrideMaterial&&!renderer.xr.isPresenting&&
    material instanceof T.MeshDepthMaterial&&!material.wireframe&&!material.transparent&&
    (object as T.Mesh).isMesh===true&&!batch.isBatchedMesh&&object.castShadow&&
    (geometry.drawRange.count===0||(instances.isInstancedMesh===true&&instances.count===0))&&shadowPlaying?.()){
   const state=renderer.properties.get(material) as {currentProgram?:unknown;__version?:number};
   if(state?.currentProgram&&state.__version===material.version)return;
  }
  return direct.call(this,camera,world,geometry,material,object,group);
 };
 renderer.renderBufferDirect=wrapped;
 return ()=>{if(renderer.renderBufferDirect===wrapped)renderer.renderBufferDirect=direct;};
}
