import * as T from 'three';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {waves,terrain,composite} from './zOptics.mjs';
import {flowTexture,addSilt,detailCraft,plantBasin} from './zDetail.mjs';
import {captureStartupContext,checkStartupContext,checkStartupAbort,yieldStartupTask} from './startupWork.ts';

const liveWaterRenderers=new WeakMap();
/** The game recovery boundary owns when these passes may submit GPU work. */
export async function recoverWaterRenderers(renderer,signal){
 const stamp=captureStartupContext(renderer),check=()=>{checkStartupAbort(signal);checkStartupContext(renderer,stamp,'submerged water recovery');};
 check();
 for(const recover of [...(liveWaterRenderers.get(renderer)??[])]){
  check();await recover(signal);check();
 }
}

export function waterRenderer(renderer,scene,sun,dialog,basin=false,shared=false){
 const swell=s=>shared?('uniform sampler2D windZ;\n'+s).replace('texture2D(noiseZ,p*.058','texture2D(windZ,p*.058').replace('texture2D(noiseZ,p.yx*.37','texture2D(windZ,p.yx*.37').replace('vec2(.8,.32)','vec2(.184,.087)').replace('vec2(-.56,1.25)','vec2(-.136,.303)'):s;
 let W=3840,H=2160;
 const gl=renderer.getContext(),canvas=renderer.domElement;
 if(Math.min(gl.getParameter(gl.MAX_RENDERBUFFER_SIZE),renderer.capabilities.maxTextureSize)<4096)
  throw Error('A 4096-pixel render target is required for this preview.');
 const saved=renderer.getSize(new T.Vector2()),ratio=renderer.getPixelRatio(),fit=canvas.style.objectFit;
 const oldShadow=[renderer.shadowMap.enabled,renderer.shadowMap.type,renderer.shadowMap.autoUpdate];
 const aniso=Math.min(16,renderer.capabilities.getMaxAnisotropy()||1),noise=flowTexture(aniso);
 const target=new T.WebGLRenderTarget(W,H,{type:gl.getExtension('EXT_color_buffer_float')?T.HalfFloatType:T.UnsignedByteType,depthTexture:new T.DepthTexture(W,H,T.UnsignedIntType)});
 const U={windZ:{value:shared?.texture||noise},sourceZ:{value:target.texture},depthZ:{value:target.depthTexture},noiseZ:{value:noise},invP:{value:null},worldCam:{value:null},
  eye:{value:null},clockZ:{value:0},glass:{value:0},velocity:{value:0},headingZ:{value:new T.Vector2()},ar:{value:W/H},
  craftZ:{value:new T.Vector3()},lightZ:{value:sun.position.clone().normalize()}};
 const post=new T.Scene(),cam=new T.OrthographicCamera(),quad=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({uniforms:U,
  vertexShader:'varying vec2 coord;void main(){coord=uv;gl_Position=vec4(position.xy,0.,1.);}',fragmentShader:swell(composite),depthTest:false,depthWrite:false}));
 quad.frustumCulled=false;post.add(quad);
 const env=new RoomEnvironment(),pmrem=new T.PMREMGenerator(renderer);let probe=pmrem.fromScene(env,.065);
 pmrem.dispose();env.dispose();scene.environment=probe.texture;scene.environmentIntensity=.6;
 const removeMotes=addSilt(scene,U.clockZ);
 if(basin)plantBasin(scene);
 const installed=new Set();let paint,craft,lastFrame,disposed=false;
 let resourcesRetired=false;
 function retireResources(){
  if(resourcesRetired)return;resourcesRetired=true;
  target.dispose();quad.geometry.dispose();quad.material.dispose();probe.dispose();noise.dispose();
  sun.shadow.map?.dispose();sun.shadow.mapPass?.dispose();
 }
 const lose=()=>{if(renderer.getContext().isContextLost())retireResources();};
 canvas.addEventListener('webglcontextlost',lose);
 sun.castShadow=true;sun.shadow.mapSize.set(4096,4096);
 Object.assign(sun.shadow.camera,{left:-15,right:15,top:15,bottom:-15,near:.1,far:105});sun.shadow.camera.updateProjectionMatrix();
 sun.shadow.bias=-.00008;sun.shadow.normalBias=.008;scene.add(sun.target);
 const fog=scene.fog,background=scene.background,originalSun=sun.position.clone();
 const css=document.createElement('style');css.textContent='dialog[id*="z-"]::backdrop,#seabreacher-review::backdrop,dialog[id*="geographic"]::backdrop{background:transparent!important;backdrop-filter:none!important}';
 document.head.append(css);dialog.style.backdropFilter='none';
 function bed(m){
  if(installed.has(m))return;
  installed.add(m);
  m.onBeforeCompile=s=>{
   Object.assign(s.uniforms,U);
   s.vertexShader='varying vec3 bedWorld;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n bedWorld=(modelMatrix*vec4(position,1.)).xyz;');
   s.fragmentShader='varying vec3 bedWorld;\n'+swell(waves)+s.fragmentShader.replace('#include <color_fragment>','#include <color_fragment>\n'+terrain);
  };
  m.needsUpdate=true;
 }
 function frame(camera,time,vessel,snapshot,cockpit=false,viewport){
  if(disposed||renderer.getContext().isContextLost())return;
  const vertical=canvas.clientHeight>canvas.clientWidth;
  const ww=viewport?.[2]??(vertical?2160:3840),hh=viewport?.[3]??(vertical?3840:2160);
  if(W!==ww||H!==hh){W=ww;H=hh;target.setSize(W,H);U.ar.value=W/H;}
  if(!shared){
  if(canvas.width!==W||canvas.height!==H||renderer.getPixelRatio()!==1)renderer.setDrawingBufferSize(W,H,1);
  if(gl.drawingBufferWidth!==W||gl.drawingBufferHeight!==H)throw Error('Native 4K unavailable on this device');
  canvas.style.objectFit=vertical?'cover':'contain';
  }
  const authored=camera.fov;
  if(vertical&&!shared){
   const aspect=Math.min(W/H,canvas.clientWidth/Math.max(1,canvas.clientHeight));
   const width=cockpit?.96:authored<50?1.52:.98;
   camera.fov=Math.min(124,2*Math.atan(Math.tan(authored*Math.PI/360)*width/aspect)*180/Math.PI);
  }
  if(!shared)camera.aspect=W/H;camera.updateProjectionMatrix();camera.fov=authored;
  scene.fog=null;scene.background=new T.Color(0x0b2b47);
  if(vessel!==craft){paint?.dispose();craft=vessel;paint=!shared&&craft&&!craft.userData.raceZ?detailCraft(craft):null;}
  paint?.update();
  scene.traverse(o=>{if(o.name==='Training basin bed'||o.name==='Survey riverbed chunk'){o.receiveShadow=true;bed(o.material)}});
  U.clockZ.value=time;U.glass.value=Number(cockpit);U.velocity.value=snapshot?.speed||0;
  U.eye.value=camera.position;U.worldCam.value=camera.matrixWorld;U.invP.value=camera.projectionMatrixInverse;
  const heading=snapshot?.pose.heading||0;U.headingZ.value.set(Math.sin(heading),Math.cos(heading));
  U.craftZ.value.copy(craft?.position||camera.position);
  U.lightZ.value.copy(sun.position).sub(sun.target.position).normalize();
  sun.target.position.copy(U.craftZ.value);sun.position.copy(sun.target.position).addScaledVector(U.lightZ.value,45);
  const shadows=renderer.shadowMap;shadows.enabled=true;shadows.type=T.PCFShadowMap;shadows.autoUpdate=true;
  const previous=renderer.getRenderTarget(),auto=renderer.autoClear;renderer.autoClear=true;
  try{
   resourcesRetired=false;
   renderer.setRenderTarget(target);renderer.render(scene,camera);
   renderer.setRenderTarget(previous);
   if(viewport){renderer.setViewport(...viewport);renderer.setScissor(...viewport);renderer.setScissorTest(true)}
   renderer.render(post,cam);
   Object.assign(dialog.dataset,{width:String(gl.drawingBufferWidth),height:String(gl.drawingBufferHeight),shadow:String(sun.shadow.map?.width||0),anisotropy:String(aniso),cockpitLens:String(cockpit)});
   if(!renderer.getContext().isContextLost())lastFrame={camera,time,vessel,snapshot:snapshot?{speed:snapshot.speed,pose:{heading:snapshot.pose?.heading}}:undefined,cockpit,viewport:viewport?.slice()};
  }finally{renderer.setRenderTarget(previous);renderer.autoClear=auto;}
 }
 async function recover(signal){
  if(disposed)return;
  const stamp=captureStartupContext(renderer),check=()=>{checkStartupAbort(signal);checkStartupContext(renderer,stamp,'submerged water owner recovery');if(disposed)throw Error('Water renderer was disposed during graphics recovery');};
  check();
  retireResources();
  const environment=new RoomEnvironment(),generator=new T.PMREMGenerator(renderer);let next;
  try{
   next=generator.fromScene(environment,.065);check();
   probe=next;next=undefined;resourcesRetired=false;scene.environment=probe.texture;
  }finally{
   let current=true;try{checkStartupContext(renderer,stamp);}catch{current=renderer.getContext().isContextLost();}
   if(current){next?.dispose();generator.dispose();environment.dispose();}
  }
  sun.shadow.needsUpdate=true;renderer.shadowMap.needsUpdate=true;
  // Refill the same color/depth targets and native 4K post pass with the last
  // displayed camera and simulation snapshot, without advancing the vehicle.
  if(lastFrame){
   await yieldStartupTask();check();
   const last=lastFrame;frame(last.camera,last.time,last.vessel,last.snapshot,last.cockpit,last.viewport);check();
  }
 }
 let owners=liveWaterRenderers.get(renderer);if(!owners){owners=new Set();liveWaterRenderers.set(renderer,owners);}owners.add(recover);
 function dispose(){
  if(disposed)return;disposed=true;owners.delete(recover);if(!owners.size)liveWaterRenderers.delete(renderer);
  canvas.removeEventListener('webglcontextlost',lose);
  css.remove();paint?.dispose();removeMotes();retireResources();
  scene.environment=null;scene.fog=fog;scene.background=background;
  for(const m of installed){delete m.onBeforeCompile;m.needsUpdate=true}
  sun.shadow.dispose();sun.shadow.map=null;sun.castShadow=false;sun.target.removeFromParent();sun.target.position.set(0,0,0);sun.position.copy(originalSun);
  [renderer.shadowMap.enabled,renderer.shadowMap.type,renderer.shadowMap.autoUpdate]=oldShadow;
  renderer.setDrawingBufferSize(saved.x,saved.y,ratio);canvas.style.objectFit=fit;
 }
 return {frame,dispose};
}
