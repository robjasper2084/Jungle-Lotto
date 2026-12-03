import type * as T from 'three';

type SkyPassRenderer=Pick<T.WebGLRenderer,'setRenderTarget'|'render'>;

/** Bind a target-local rectangle in physical texels. Three's renderer-level
 * setViewport/setScissor multiply by the canvas pixel ratio, even when an
 * offscreen render target is bound. Target-owned rectangles are not scaled.
 * Do not change the canvas viewport, canvas scissor, or pixel ratio here. */
export function renderSkyTarget(renderer:SkyPassRenderer,target:T.WebGLRenderTarget,scene:T.Scene,camera:T.Camera,row?:number){
 target.viewport.set(0,0,target.width,target.height);
 target.scissor.set(0,row??0,target.width,row===undefined?target.height:1);
 target.scissorTest=row!==undefined;
 renderer.setRenderTarget(target);
 renderer.render(scene,camera);
}

/** Keep the existing lower/upper hemisphere pairing and progressive budget. */
export function renderSkyPanoramaRows(renderer:SkyPassRenderer,target:T.WebGLRenderTarget,scene:T.Scene,camera:T.Camera,row:number){
 renderSkyTarget(renderer,target,scene,camera,row);
 renderSkyTarget(renderer,target,scene,camera,row+target.height/2);
}
