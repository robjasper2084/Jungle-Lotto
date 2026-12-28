import * as T from 'three';
import {getDisplayedWater,type DisplayedWaterSurface} from './displayedWater.ts';
import {DETROIT_RIVER_IOR,DETROIT_RIVER_REALISM_ENABLED} from './detroitRiverEnvironment.ts';
import {createDetroitRiverUnderwater,DETROIT_RIVER_UNDERWATER_GLSL} from './detroitRiverUnderwater.ts';

export const HERO_WATER_IOR=DETROIT_RIVER_IOR;
export const HERO_WATER_ABSORPTION=Object.freeze([.19,.085,.035] as const);
type Point={x:number;y:number;z:number};
/** Length of the visible ray inside a locally sampled water plane. Camera
 * pitch changes the ray; body locomotion does not enable camera submersion. */
export function waterRayLength(cameraDepth:number,normalDotRay:number,sceneDistance:number){
 if(![cameraDepth,normalDotRay,sceneDistance].every(Number.isFinite)||sceneDistance<=0)return 0;
 if(cameraDepth>=0){
  if(normalDotRay>1e-7)return Math.max(0,Math.min(sceneDistance,cameraDepth/normalDotRay));
  return sceneDistance;
 }
 if(normalDotRay>=-1e-7)return 0;
 return Math.max(0,sceneDistance-cameraDepth/normalDotRay);
}
export function waterCameraContact(surface:DisplayedWaterSurface,point:Point){
 if(![point.x,point.y,point.z].every(Number.isFinite)||!surface.isWater(point.x,point.z))return null;
 const water=surface.sample(point.x,point.z),normal=new T.Vector3(-water.dx,1,-water.dz).normalize();
 const depth=(water.height-point.y)*normal.y;
 return {height:water.height,normal,depth,enabled:depth>-.25,inland:water.inland};
}

const vertexShader=`varying vec2 waterUv;
void main(){waterUv=uv;gl_Position=vec4(position.xy,0.,1.);}`;
const fragmentHeader=`
uniform sampler2D waterColor,waterDepth;
uniform mat4 sourceInverseProjection,sourceWorld,sourceView,sourceProjection;
uniform vec3 cameraWorld,waterNormal,absorption,shallowColor,deepColor;
uniform float cameraDepth,waterTime,waterIOR;
varying vec2 waterUv;
vec3 worldPoint(vec2 uv,float depth){
 vec4 view=sourceInverseProjection*vec4(uv*2.-1.,depth*2.-1.,1.);
 view/=view.w;
 return (sourceWorld*view).xyz;
}
float waterPath(vec3 delta){
 float distance=max(.0001,length(delta));
 float direction=dot(waterNormal,delta/distance),path=0.;
 if(cameraDepth>=0.)path=direction>.000001?clamp(cameraDepth/direction,0.,distance):distance;
 else if(direction<-.000001)path=max(0.,distance-cameraDepth/direction);
 return min(path,45.);
}`;
const fragmentSample=`
void main(){
 float depth=texture2D(waterDepth,waterUv).r;
 vec3 world=worldPoint(waterUv,min(depth,.99999));
 vec3 delta=world-cameraWorld;float distance=max(.0001,length(delta));vec3 ray=delta/distance;
 float path=waterPath(delta);
 float wet=smoothstep(.005,.18,path);
 // Screen-space Snell distortion is bounded to retain edge detail. Pixels
 // outside this frame cannot be reconstructed by a screen-space effect.
 vec3 refracted=refract(ray,cameraDepth>=0.?-waterNormal:waterNormal,cameraDepth>=0.?waterIOR:1./waterIOR);
 vec2 optical=vec2(0.);
 if(dot(refracted,refracted)>.001){
  vec4 projected=sourceProjection*sourceView*vec4(refracted,0.);
  if(projected.w>.001)optical=clamp(projected.xy/projected.w*.5+.5-waterUv,vec2(-.025),vec2(.025));
 }
 vec2 ripple=vec2(sin(waterUv.y*79.+waterTime*1.7),cos(waterUv.x*67.-waterTime*1.3));
 vec2 uv=clamp(waterUv+wet*(optical*.28+ripple*(1.-1./waterIOR)*.006),vec2(.001),vec2(.999));
 vec3 color=texture2D(waterColor,uv).rgb;
 // The refracted scene color and its occluder share one bounded screen
 // coordinate. Reconstruct that ray so nearby rocks cannot inherit the
 // absorption distance of the background pixel before displacement.
 float sampledDepth=texture2D(waterDepth,uv).r;`;
const fragmentOutput=`
 gl_FragColor=vec4(color,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`;
const fragmentShader=`${fragmentHeader}${fragmentSample}
 path=waterPath(worldPoint(uv,min(sampledDepth,.99999))-cameraWorld);
 wet=smoothstep(.005,.18,path);
 vec3 transmission=exp(-absorption*path);
 float indigo=1.-exp(-max(max(cameraDepth,0.),path*.20)*.20);
 vec3 scatter=mix(shallowColor,deepColor,indigo);
 color=mix(color,color*transmission+scatter*(vec3(1.)-transmission)*.70,wet);${fragmentOutput}`;
const riverFragmentShader=`${fragmentHeader}${DETROIT_RIVER_UNDERWATER_GLSL}${fragmentSample}
 vec3 sampledDelta=worldPoint(uv,min(sampledDepth,.99999))-cameraWorld;
 path=waterPath(sampledDelta);
 wet=smoothstep(.005,.18,path);
 color=detroitRiverUnderwater(color,sampledDelta,path,wet);${fragmentOutput}`;

/** One full-resolution color/depth capture and one sharp refraction pass,
 * allocated only near/under a supported water surface. There is no blur/DOF.
 * Scene draws are counted with the post pass, and all renderer state is restored.
 */
export function createHeroWaterOptics(scene:T.Scene,{riverRealism=DETROIT_RIVER_REALISM_ENABLED,inlandOptics=true}:{riverRealism?:boolean;inlandOptics?:boolean}={}){
 const surface=getDisplayedWater(scene);if(!surface)throw Error('Water optics require displayed water');
 const cameraPosition=new T.Vector3(),size=new T.Vector2();
 const uniforms={waterColor:{value:null as T.Texture|null},waterDepth:{value:null as T.Texture|null},
  sourceInverseProjection:{value:new T.Matrix4()},sourceWorld:{value:new T.Matrix4()},sourceView:{value:new T.Matrix4()},sourceProjection:{value:new T.Matrix4()},
  cameraWorld:{value:new T.Vector3()},waterNormal:{value:new T.Vector3(0,1,0)},cameraDepth:{value:0},waterTime:{value:0},waterIOR:{value:HERO_WATER_IOR},
  absorption:{value:new T.Vector3(...HERO_WATER_ABSORPTION)},shallowColor:{value:new T.Color(0x235c59)},deepColor:{value:new T.Color(0x172c52)}};
 const material=new T.ShaderMaterial({uniforms,vertexShader,fragmentShader,depthTest:false,depthWrite:false});
 const underwater=riverRealism?createDetroitRiverUnderwater(scene):null;
 const riverMaterial=underwater?new T.ShaderMaterial({uniforms:{...uniforms,...underwater.uniforms},vertexShader,fragmentShader:riverFragmentShader,depthTest:false,depthWrite:false}):null;
 const quad=new T.Mesh(new T.PlaneGeometry(2,2),material),postScene=new T.Scene(),postCamera=new T.OrthographicCamera(-1,1,1,-1,0,1);quad.frustumCulled=false;postScene.add(quad);
 const preparationRoot=riverMaterial?new T.Scene():null;
 if(preparationRoot&&riverMaterial){
  // Match the lightless render scene's program layout without moving the quad.
  const prepareRiver=quad.clone(false);prepareRiver.material=riverMaterial;preparationRoot.add(prepareRiver);
  if(inlandOptics)preparationRoot.add(quad.clone(false));
 }
 let target:T.WebGLRenderTarget|null=null,disposed=false;
 const evidence={enabled:false,depth:0,width:0,height:0,passes:0,ior:HERO_WATER_IOR,blur:false,sceneDepth:true};
 function release(){target?.dispose();target=null;uniforms.waterColor.value=uniforms.waterDepth.value=null;}
 function captureTarget(renderer:T.WebGLRenderer){
  renderer.getDrawingBufferSize(size);
  const width=Math.max(1,Math.floor(size.x)),height=Math.max(1,Math.floor(size.y));
  if(!target||target.width!==width||target.height!==height){
   release();target=new T.WebGLRenderTarget(width,height,{type:renderer.extensions.has('EXT_color_buffer_float')?T.HalfFloatType:T.UnsignedByteType,depthBuffer:true,stencilBuffer:false,generateMipmaps:false});
   target.samples=renderer.getContext().getContextAttributes()?.antialias?Math.min(4,renderer.capabilities.maxSamples):0;
   target.depthTexture=new T.DepthTexture(width,height,T.UnsignedIntType);target.texture.name='Swimming scene color';target.depthTexture.name='Swimming scene depth';
   uniforms.waterColor.value=target.texture;uniforms.waterDepth.value=target.depthTexture;
  }
  return target;
 }
 return {
  preparationRoot,preparationCamera:postCamera,
  prepareCapture(renderer:T.WebGLRenderer,transient=false){
   if(disposed)throw Error('Water optics have been disposed');
   if(renderer.getRenderTarget()!==null)throw Error('River optics preparation requires the gameplay display target.');
   const viewport=renderer.getViewport(new T.Vector4()),scissor=renderer.getScissor(new T.Vector4()),scissorTest=renderer.getScissorTest();
   const previous=target;
   let prepared:T.WebGLRenderTarget|null=null;
   const restore=()=>{
    try{
     renderer.setRenderTarget(null);renderer.setViewport(viewport);renderer.setScissor(scissor);renderer.setScissorTest(scissorTest);
    }finally{
     // A tablet starting on land needs the full linear shader variants, but
     // not an idle multisampled underwater buffer throughout shadow warmup.
     // Never discard a live water view or a subsequent replacement target.
     if(transient&&prepared!==previous&&target===prepared)release();
    }
   };
   try{prepared=captureTarget(renderer);renderer.setRenderTarget(prepared);}
   catch(error){try{restore();}finally{release();}throw error;}
   return restore;
  },
  render(renderer:T.WebGLRenderer,camera:T.Camera,drawWorld:()=>void,survey?:{left:T.Object3D,right:T.Object3D,body:T.Object3D,power:number}){
   if(disposed)throw Error('Water optics have been disposed');
   // getWorldPosition() would update the same camera/parent hierarchy again.
   // Keep Camera.updateWorldMatrix (including its inverse), then read the
   // exact position from the already-current matrix used by both water passes.
   camera.updateWorldMatrix(true,false);cameraPosition.setFromMatrixPosition(camera.matrixWorld);
   const contact=waterCameraContact(surface,cameraPosition);
   evidence.enabled=!!contact?.enabled&&(!contact.inland||inlandOptics)&&!renderer.xr.isPresenting;evidence.depth=contact?.depth??0;
   // Reuse the bounded target across waterline crossings; no framebuffer
   // allocation churn when a wave moves the camera just above the surface.
   if(!evidence.enabled){evidence.passes=0;drawWorld();return;}
   const capture=captureTarget(renderer);
   uniforms.sourceInverseProjection.value.copy(camera.projectionMatrixInverse);uniforms.sourceWorld.value.copy(camera.matrixWorld);uniforms.sourceView.value.copy(camera.matrixWorldInverse);uniforms.sourceProjection.value.copy(camera.projectionMatrix);
   uniforms.cameraWorld.value.copy(cameraPosition);uniforms.waterNormal.value.copy(contact!.normal);uniforms.cameraDepth.value=contact!.depth;
   const frame=surface.snapshot();if(!frame.reducedMotion)uniforms.waterTime.value=frame.time;
   if(underwater&&riverMaterial){
    quad.material=contact!.inland?material:riverMaterial;
    if(quad.material===riverMaterial)underwater.update(survey);
   }
   const originalTarget=renderer.getRenderTarget(),viewport=renderer.getViewport(new T.Vector4()),scissor=renderer.getScissor(new T.Vector4()),scissorTest=renderer.getScissorTest(),autoClear=renderer.autoClear,autoReset=renderer.info.autoReset;
   try{
    if(autoReset)renderer.info.reset();renderer.info.autoReset=false;renderer.autoClear=true;
    // setRenderTarget installs its viewport in physical pixels. setViewport
    // takes logical pixels and would multiply this size by device pixel ratio
    // again, cropping color/depth capture on Retina and scaled displays.
    renderer.setRenderTarget(capture);renderer.setScissorTest(false);drawWorld();
    renderer.setRenderTarget(originalTarget);renderer.setViewport(viewport);renderer.setScissor(scissor);renderer.setScissorTest(scissorTest);renderer.render(postScene,postCamera);
    evidence.width=capture.width;evidence.height=capture.height;evidence.passes=2;
   }finally{
    renderer.setRenderTarget(originalTarget);renderer.setViewport(viewport);renderer.setScissor(scissor);renderer.setScissorTest(scissorTest);renderer.autoClear=autoClear;renderer.info.autoReset=autoReset;
   }
  },
  snapshot(){return Object.freeze({...evidence});},
  dispose(){if(disposed)return;disposed=true;release();quad.geometry.dispose();material.dispose();riverMaterial?.dispose();postScene.clear();preparationRoot?.clear();}
 };
}
