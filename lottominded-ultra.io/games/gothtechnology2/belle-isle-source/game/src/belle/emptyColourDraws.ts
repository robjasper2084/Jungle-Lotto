import {staticDrawSelector,prepareStaticDrawBounds} from './groundDrawRange.ts';
import {armoredSunIndex} from './armoredSkinning.ts';
import {macArthurSunIndex} from './macArthurSunIndex.ts';
import {jeffersonShadowRange} from './jeffersonShadowRange.ts';
import * as T from 'three';
import {nearTreeDepthPrefix} from './farTreeVisibility.ts';

/** r185 resolves instance counts in the object's pre-render hook, before the
 * direct draw. Only elide shader setup for a known-empty, already warmed
 * colour draw, or a warmed depth draw with no vertices in the world shadow pass. */
export function skipEmptyColourDraws(renderer:T.WebGLRenderer,scene:T.Scene,playing:()=>boolean,shadowPlaying?:()=>boolean,staticBounds=false){
 const direct=renderer.renderBufferDirect;
 if(T.REVISION!=='185'||!renderer.properties?.get)return;
 if(staticBounds)prepareStaticDrawBounds(scene);
 const sun=shadowPlaying?scene.children.find((o):o is T.DirectionalLight=>o instanceof T.DirectionalLight&&o.castShadow):undefined;
 const wrapped:T.WebGLRenderer['renderBufferDirect']=function(this:T.WebGLRenderer,camera,world,geometry,material,object,group){
  const instances=object as T.InstancedMesh;
  const batch=object as T.BatchedMesh&{_multiDrawCount?:number};
  const select=staticBounds&&world===scene&&group==null?staticDrawSelector(object):undefined;
  if(world===scene&&this===renderer&&
    (((object as T.Mesh).isMesh===true&&!batch.isBatchedMesh&&
       (geometry.drawRange.count===0||select))||
     (instances.isInstancedMesh===true&&instances.count===0)||
     (batch.isBatchedMesh===true&&batch._multiDrawCount===0))&&
    playing()&&!scene.overrideMaterial&&!renderer.xr.isPresenting&&
    renderer.getRenderTarget()===null&&camera instanceof T.PerspectiveCamera&&!(camera instanceof T.ArrayCamera)){
   const state=renderer.properties.get(material) as {currentProgram?:unknown;__version?:number};
   if(state?.currentProgram&&state.__version===material.version){
    if(!select||geometry.drawRange.count===0)return;
    const cut=select(geometry,material,camera);
    if(cut===null)return;
    if(cut){
     const original=geometry.index;
     geometry.index=cut.index;geometry.setDrawRange(0,cut.count);
     try{return direct.call(this,camera,world,geometry,material,object,group);}
     finally{geometry.index=original;geometry.setDrawRange(0,Infinity);}
    }
   }
  }

  // r185 passes a null scene for depth submissions after the object's shadow
  // callback. Keep the original callback and skip only this world shadow map.
  if(world===null&&this===renderer&&sun?.parent===scene&&sun.castShadow&&camera===sun.shadow.camera&&
    sun.shadow.map&&renderer.getRenderTarget()===sun.shadow.map&&!scene.overrideMaterial&&!renderer.xr.isPresenting&&
    material instanceof T.MeshDepthMaterial&&!material.wireframe&&!material.transparent&&
    (object as T.Mesh).isMesh===true&&object.castShadow){
   // Keep the same index for the covered depth warmup and gameplay. r185
   // binds the selected index in the direct draw, after span selection.
   if(group===null&&geometry.drawRange.count!==0&&renderer.shadowMap?.type===T.PCFShadowMap){
    const shadow=macArthurSunIndex(object,geometry,material)??armoredSunIndex(object,geometry,material);
    if(shadow){
     const original=geometry.index;
     geometry.index=shadow;
     try{return direct.call(this,camera,world,geometry,material,object,group);}
     finally{geometry.index=original;}
    }
   }
   // BatchedMesh.onBeforeShadow rebuilds commands for this light. Its
   // geometry drawRange is unrelated. r185 issues no GL call for zero
   // commands, but normally sets up the program, uniforms and VAO first.
   const empty=batch.isBatchedMesh
    ?batch._multiDrawCount===0&&batch.geometry===geometry&&group===null&&
      batch.onBeforeShadow===T.BatchedMesh.prototype.onBeforeShadow&&!batch.customDepthMaterial
    :geometry.drawRange.count===0||(instances.isInstancedMesh===true&&instances.count===0);
   const treeCandidate=instances.isInstancedMesh===true&&instances.count>0&&geometry===instances.geometry&&group===null&&
     renderer.shadowMap?.type===T.PCFShadowMap&&!material.displacementMap;
   const district=!batch.isBatchedMesh&&!instances.isInstancedMesh&&group===null&&
     geometry.attributes.districtFinish&&renderer.shadowMap?.type===T.PCFShadowMap&&!material.displacementMap;
   if((empty||treeCandidate||district)&&shadowPlaying?.()){
    const state=renderer.properties.get(material) as {currentProgram?:unknown;__version?:number;batching?:boolean};
    if(state?.currentProgram&&state.__version===material.version){
     if(empty&&(!batch.isBatchedMesh||state.batching===true))return;
     if(district){
      const range=jeffersonShadowRange(object as T.Mesh,geometry,camera);
      if(range){
       if(range.count===0)return;
       geometry.setDrawRange(range.start,range.count);
       try{return direct.call(this,camera,world,geometry,material,object,group);}
       finally{geometry.setDrawRange(0,Infinity);}
      }
     }
     if(treeCandidate){
      const original=instances.count,end=nearTreeDepthPrefix(instances,camera);
      if(end===0)return;
      if(end<original){
       instances.count=end;
       try{return direct.call(this,camera,world,geometry,material,object,group);}
       finally{instances.count=original;}
      }
     }
    }
   }
  }
  return direct.call(this,camera,world,geometry,material,object,group);
 };
 renderer.renderBufferDirect=wrapped;
 return ()=>{if(renderer.renderBufferDirect===wrapped)renderer.renderBufferDirect=direct;};
}
