import * as T from 'three';
import {riverWaveGLSL} from './riverWaves.ts';
import {RIVER_PATCH_SIZE as size,RIVER_PATCH_SEGMENTS as n} from './riverPatch.ts';
import type {DisplayedWaterFrame} from './displayedWater.ts';
import {captureStartupContext,checkStartupContext,checkStartupAbort} from './startupWork.ts';

const liveWaveFields=new WeakMap<T.WebGLRenderer,Set<(signal?:AbortSignal)=>void>>();
export function recoverWaveFields(renderer:T.WebGLRenderer,signal?:AbortSignal){
 const stamp=captureStartupContext(renderer);
 for(const recover of liveWaveFields.get(renderer)??[]){
  checkStartupAbort(signal);checkStartupContext(renderer,stamp,'river height recovery');recover(signal);
 }
 checkStartupAbort(signal);checkStartupContext(renderer,stamp,'river height recovery');
}

// RG8 packs elevation within 4 microns without a float-target extension.
export const waveReadGL=`
uniform sampler2D heightBI;
uniform float gridScale;
float vertexBI(vec2 i){
 vec2 rg=texture2D(heightBI,(i+.5)/${n+1}.).rg;
 return (dot(rg,vec2(256.,1.))/257.-.5)*.5;
}
vec2 gridBI(vec2 p){return (p-riverCentre)/gridScale*${n/size}+${n/2}.;}
float surfaceBI(vec2 p){
 vec2 grid=gridBI(p),i=floor(grid),f=fract(grid);
 vec2 d=vec2(1,0);
 if(f.x+f.y>1.){i+=1.;d=-d;f=1.-f;}
 return vertexBI(i)*(1.-f.x-f.y)+vertexBI(i+d)*f.x+vertexBI(i+d.yx)*f.y;
}
`;
export function waveField(renderer:T.WebGLRenderer){
 const target=new T.WebGLRenderTarget(n+1,n+1,{depthBuffer:false,minFilter:T.NearestFilter,magFilter:T.NearestFilter});
 const gridScale={value:1},time={value:0},centre={value:new T.Vector2()},camera=new T.Camera();
 const pass=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
  depthTest:false,depthWrite:false,uniforms:{gridScale,riverTime:time,riverCentre:centre},
  vertexShader:'void main(){gl_Position=vec4(position.xy,0.,1.);}',
  fragmentShader:`uniform float riverTime,gridScale;uniform vec2 riverCentre;
  void main(){
   vec2 offset=(gl_FragCoord.xy-${n/2+.5})*${size/n},wp=offset*gridScale+riverCentre;
   float h=(${riverWaveGLSL})*(1.-smoothstep(165.,195.,max(abs(offset.x),abs(offset.y))));
   float bits=floor((h*2.+.5)*65535.+.5);
   gl_FragColor=vec4(floor(bits/256.)/255.,mod(bits,256.)/255.,0.,1.);
  }`
 }));
 pass.name='River displacement pass';pass.frustumCulled=false;
 let previous:DisplayedWaterFrame|undefined,lastFrame:DisplayedWaterFrame|undefined,generation=0,disposed=false;
 let resourcesRetired=false;
 const retireResources=()=>{if(resourcesRetired)return;resourcesRetired=true;target.dispose();pass.geometry.dispose();pass.material.dispose();};
 // The CPU frame may remain unchanged while its GPU height field is lost.
 // Invalidate without rendering from an event listener; the next owned water
 // pass repopulates the original target before the river samples it.
 const invalidate=()=>{generation++;previous=undefined;if(renderer.getContext().isContextLost())retireResources();};
 renderer.domElement.addEventListener('webglcontextlost',invalidate);
 renderer.domElement.addEventListener('webglcontextrestored',invalidate);
 function update(f:DisplayedWaterFrame){
  if(disposed)return;
  if(renderer.getContext().isContextLost()){previous=undefined;return;}
  if(f.flat||previous&&previous.scale===f.scale&&previous.time===f.time&&previous.centreX===f.centreX&&previous.centreZ===f.centreZ){lastFrame=f;return;}
  const epoch=generation;
  gridScale.value=f.scale??1;time.value=f.time;centre.value.set(f.centreX,f.centreZ);
  const old=renderer.getRenderTarget(),face=renderer.getActiveCubeFace(),level=renderer.getActiveMipmapLevel(),shadow=renderer.shadowMap.needsUpdate;
  const xr=renderer.xr.enabled;
  try{resourcesRetired=false;renderer.xr.enabled=false;renderer.setRenderTarget(target);renderer.render(pass,camera);previous=epoch===generation&&!renderer.getContext().isContextLost()?f:undefined;if(previous)lastFrame=f;}
  finally{renderer.setRenderTarget(old,face,level);renderer.xr.enabled=xr;renderer.shadowMap.needsUpdate=shadow;}
 }
 const recover=(signal?:AbortSignal)=>{
  if(disposed||!lastFrame)return;
  const stamp=captureStartupContext(renderer);checkStartupAbort(signal);checkStartupContext(renderer,stamp,'river height owner recovery');
  previous=undefined;retireResources();update(lastFrame);
  checkStartupAbort(signal);checkStartupContext(renderer,stamp,'river height owner recovery');
 };
 let owners=liveWaveFields.get(renderer);if(!owners){owners=new Set();liveWaveFields.set(renderer,owners);}owners.add(recover);
 return {gridScale,texture:target.texture,update,dispose(){
  if(disposed)return;disposed=true;owners.delete(recover);if(!owners.size)liveWaveFields.delete(renderer);
  renderer.domElement.removeEventListener('webglcontextlost',invalidate);renderer.domElement.removeEventListener('webglcontextrestored',invalidate);
  retireResources();
 }};
}
