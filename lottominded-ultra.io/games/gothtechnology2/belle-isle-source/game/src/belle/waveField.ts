import * as T from 'three';
import {riverWaveGLSL} from './riverWaves.ts';
import {RIVER_PATCH_SIZE as size,RIVER_PATCH_SEGMENTS as n} from './riverPatch.ts';
import type {DisplayedWaterFrame} from './displayedWater.ts';
import {preparationEpoch} from './gpuPreparationEpoch.ts';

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
 let previous:DisplayedWaterFrame|undefined,epoch=preparationEpoch(renderer);
 return {gridScale,texture:target.texture,update(f:DisplayedWaterFrame){
  if(f.flat)return;
  // A restored renderer has no displacement pixels, even at the same
  // clock and camera. Check the existing signal without polling GL per frame.
  if(epoch.aborted){previous=undefined;epoch=preparationEpoch(renderer);epoch.throwIfAborted();}
  if(previous&&previous.scale===f.scale&&previous.time===f.time&&previous.centreX===f.centreX&&previous.centreZ===f.centreZ)return;
  // Both views share the same uniforms and target. A partial overwrite
  // invalidates the old view before the new one is safe to reuse.
  previous=undefined;
  gridScale.value=f.scale??1;time.value=f.time;centre.value.set(f.centreX,f.centreZ);
  const old=renderer.getRenderTarget(),face=renderer.getActiveCubeFace(),level=renderer.getActiveMipmapLevel(),shadow=renderer.shadowMap.needsUpdate;
  const xr=renderer.xr.enabled;
  try{renderer.xr.enabled=false;renderer.setRenderTarget(target);renderer.render(pass,camera);}
  finally{
   try{renderer.setRenderTarget(old,face,level);}
   finally{renderer.xr.enabled=xr;renderer.shadowMap.needsUpdate=shadow;}
  }
  epoch.throwIfAborted();
  previous=f;
 }};
}
