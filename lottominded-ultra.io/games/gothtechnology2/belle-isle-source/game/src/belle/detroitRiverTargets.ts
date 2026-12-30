import * as T from 'three';

/** Three r185 reads only the depth texture of a PCF map and only the colour
 * texture of Reflector. At the return to the display, the outgoing framebuffer
 * is still bound. Allow Metal to skip storing its unused attachment. */
export function releaseRiverPassStorage(renderer:T.WebGLRenderer,scene:T.Scene,enabled:()=>boolean){
 if(T.REVISION!=='185')return;
 const gl=renderer.getContext();
 if(!('invalidateFramebuffer' in gl)||typeof gl.invalidateFramebuffer!=='function')return;
 const colour=[gl.COLOR_ATTACHMENT0],depth=[gl.DEPTH_ATTACHMENT];
 const sun=scene.children.find((o):o is T.DirectionalLight=>o instanceof T.DirectionalLight&&o.castShadow);
 function singlePass(pass:T.WebGLRenderTarget){
  return pass.isWebGLRenderTarget&&pass.textures.length===1&&pass.samples===0&&pass.depthBuffer&&
   !pass.stencilBuffer&&!pass.scissorTest&&renderer.getActiveCubeFace()===0&&renderer.getActiveMipmapLevel()===0;
 }
 function sunDepth(pass:T.WebGLRenderTarget){
  return sun?.parent===scene&&sun.castShadow&&pass===sun.shadow.map&&renderer.shadowMap.enabled&&
   renderer.shadowMap.type===T.PCFShadowMap&&pass.texture.format===T.RGBAFormat&&
   pass.depthTexture?.format===T.DepthFormat&&pass.depthTexture.compareFunction===T.LessEqualCompare;
 }
 // Keep r185's colour mask cached between consecutive shadow submissions.
 // Restore it before changing targets, falling back or leaving the pass.
 let masked=false;
 function restoreColour(){
  if(masked){masked=false;renderer.state.buffers.color.setMask(true);}
 }
 const select=renderer.setRenderTarget;
 renderer.setRenderTarget=function(next,face,level){
  if(this===renderer)restoreColour();
  if(next===null&&this===renderer&&!renderer.xr.isPresenting&&enabled()){
   const pass=renderer.getRenderTarget();
   if(pass&&singlePass(pass)){
    if(sunDepth(pass)){
     gl.invalidateFramebuffer(gl.FRAMEBUFFER,colour);
    }else if(pass.depthTexture===null&&pass.texture.type===T.HalfFloatType&&
       pass.texture===scene.userData.bridgeReflection?.biMirror?.value){
     gl.invalidateFramebuffer(gl.FRAMEBUFFER,depth);
    }
   }
  }
  select.call(this,next,face,level);
 };

 // In the stock directional PCF pass r185 samples only the depth texture.
 // Leave the shader, alpha tests, clipping, custom depths and geometry intact.
 const shadows=renderer.shadowMap,render=shadows.render;
 if(!sun||typeof render!=='function'||typeof renderer.renderBufferDirect!=='function'||
    typeof renderer.state?.buffers?.color?.setMask!=='function')return;
 shadows.render=function(lights,root,view){
  if(this!==shadows||!shadows.enabled||(shadows.autoUpdate===false&&shadows.needsUpdate===false)||
     root!==scene||lights.length!==1||lights[0]!==sun||scene.overrideMaterial||
     shadows.type!==T.PCFShadowMap||renderer.xr.isPresenting||
     renderer.getRenderTarget()||!enabled())return render.call(this,lights,root,view);
  const direct=renderer.renderBufferDirect;
  renderer.renderBufferDirect=function(camera,world,geometry,material,object,group){
   const target=renderer.getRenderTarget();
   if(world===null&&this===renderer&&camera===sun.shadow.camera&&target&&target===sun.shadow.map&&
      !scene.overrideMaterial&&!renderer.xr.isPresenting&&singlePass(target)&&sunDepth(target)&&
      Object.getPrototypeOf(material)===T.MeshDepthMaterial.prototype&&material.onBeforeCompile===T.Material.prototype.onBeforeCompile&&
      material.depthTest&&material.depthWrite&&material.colorWrite&&!material.alphaToCoverage&&
      !material.transparent&&!object.customDepthMaterial&&object.castShadow){
    masked=true;
    material.colorWrite=false;
    try{return direct.call(this,camera,world,geometry,material,object,group);}
    finally{material.colorWrite=true;}
   }
   restoreColour();
   return direct.call(this,camera,world,geometry,material,object,group);
  };
  try{return render.call(this,lights,root,view);}
  finally{renderer.renderBufferDirect=direct;restoreColour();}
 };
}
