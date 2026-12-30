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
 const select=renderer.setRenderTarget;
 renderer.setRenderTarget=function(next,face,level){
  if(next===null&&this===renderer&&!renderer.xr.isPresenting&&enabled()){
   const pass=renderer.getRenderTarget();
   if(pass?.isWebGLRenderTarget&&pass.textures.length===1&&pass.samples===0&&pass.depthBuffer&&
      !pass.stencilBuffer&&!pass.scissorTest&&renderer.getActiveCubeFace()===0&&renderer.getActiveMipmapLevel()===0){
    if(sun?.parent===scene&&sun.castShadow&&pass===sun.shadow.map&&renderer.shadowMap.enabled&&
       renderer.shadowMap.type===T.PCFShadowMap&&pass.texture.format===T.RGBAFormat&&
       pass.depthTexture?.format===T.DepthFormat&&pass.depthTexture.compareFunction===T.LessEqualCompare){
     gl.invalidateFramebuffer(gl.FRAMEBUFFER,colour);
    }else if(pass.depthTexture===null&&pass.texture.type===T.HalfFloatType&&
       pass.texture===scene.userData.bridgeReflection?.biMirror?.value){
     gl.invalidateFramebuffer(gl.FRAMEBUFFER,depth);
    }
   }
  }
  select.call(this,next,face,level);
 };
}
