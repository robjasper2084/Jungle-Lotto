import * as T from 'three';

/** r185 resolves instance counts in the object's pre-render hook, before the
 * direct draw. Only elide shader setup for a known-empty, already warmed
 * colour draw. Never change scene visibility, callbacks or instance data. */
export function skipEmptyColourDraws(renderer:T.WebGLRenderer,scene:T.Scene,playing:()=>boolean){
 const direct=renderer.renderBufferDirect;
 if(T.REVISION!=='185'||!renderer.properties?.get)return;
 const wrapped:T.WebGLRenderer['renderBufferDirect']=function(this:T.WebGLRenderer,camera,world,geometry,material,object,group){
  const instances=object as T.InstancedMesh;
  const batch=object as T.BatchedMesh&{_multiDrawCount?:number};
  if(world===scene&&this===renderer&&
    ((instances.isInstancedMesh===true&&instances.count===0)||
     (batch.isBatchedMesh===true&&batch._multiDrawCount===0))&&
    playing()&&!scene.overrideMaterial&&!renderer.xr.isPresenting&&
    renderer.getRenderTarget()===null&&camera instanceof T.PerspectiveCamera&&!(camera instanceof T.ArrayCamera)){
   const state=renderer.properties.get(material) as {currentProgram?:unknown;__version?:number};
   if(state?.currentProgram&&state.__version===material.version)return;
  }
  return direct.call(this,camera,world,geometry,material,object,group);
 };
 renderer.renderBufferDirect=wrapped;
 return ()=>{if(renderer.renderBufferDirect===wrapped)renderer.renderBufferDirect=direct;};
}
