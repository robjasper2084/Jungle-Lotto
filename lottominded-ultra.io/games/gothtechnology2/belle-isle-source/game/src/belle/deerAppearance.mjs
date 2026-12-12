// One coat binding for every meadow deer and LOD. Surface roles and fawn
// markings belong to vertex data, so they do not create material variants.
import {registerSharedGeometryShader} from './sharedGeometryBuffers.ts';
import {inheritAtmosphereProgram} from './atmosphereProgramIdentity.ts';
export function createDeerCoat(T,dressFur){
 const original=new T.MeshStandardMaterial({name:'White-tailed deer fur coat',vertexColors:true,side:T.DoubleSide,roughness:.88,metalness:0});
 const geometry=new T.BufferGeometry(),proxy=new T.Mesh(geometry,original);
 proxy.name='White-tailed deer fur surface';
 let coat;
 try{
  dressFur?.(proxy);
  coat=proxy.material;
  if(Array.isArray(coat)||!coat?.isMeshStandardMaterial)throw Error('Deer fur dressing must retain one standard material');
 }catch(error){
  const materials=Array.isArray(proxy.material)?proxy.material:[proxy.material];
  for(const material of new Set([original,...materials]))material?.dispose?.();
  throw error;
 }finally{geometry.dispose();}
 if(coat!==original)original.dispose();
 coat.name='White-tailed deer fur coat';coat.vertexColors=true;coat.side=T.DoubleSide;coat.roughness=.88;coat.metalness=0;
 const previousCompile=coat.onBeforeCompile;
 // Capture before wrapping: Three's default key reads this.onBeforeCompile.
 const previousKey=coat.customProgramCacheKey();
 const replace=(source,anchor,addition)=>{
  if(source.split(anchor).length!==2)throw Error('Deer surface shader anchor changed: '+anchor);
  return source.replace(anchor,anchor+'\n'+addition);
 };
 coat.onBeforeCompile=function(shader,renderer){
  previousCompile.call(this,shader,renderer);
  // This coat uses the existing short-fur detail at a readable physical scale.
  // Its palette stays authored, including the rare albino animals.
  if(shader.uniforms.skinProfile?.value){shader.uniforms.skinProfile.value.x=3;shader.uniforms.skinProfile.value.z=.003;}
  const modelPosition=/\battribute\s+vec3\s+originalSurfacePosition\s*;/.test(shader.vertexShader)
   ?`#ifdef BELLE_ORIGINAL_SURFACE_COORDS
vDeerModelPosition=originalSurfacePosition;
#else
vDeerModelPosition=position;
#endif`
   :'vDeerModelPosition=position;';
  shader.vertexShader='attribute vec3 deerSurface;varying vec3 vDeerSurface;varying vec3 vDeerModelPosition;\n'+
   replace(shader.vertexShader,'#include <begin_vertex>','vDeerSurface=deerSurface;\n'+modelPosition);
  shader.fragmentShader='varying vec3 vDeerSurface;varying vec3 vDeerModelPosition;\n'+shader.fragmentShader;
  // Reuse the existing photographic fur binding and its original model-space
  // coordinates. Suppress its grain, roughness detail and relief on hard parts.
  if(/\bskinFade\b/.test(shader.fragmentShader)){
   const fade=/\bfloat\s+skinFade\s*=\s*[^;]+;/g;
   if([...shader.fragmentShader.matchAll(fade)].length!==1)throw Error('Deer fur fade shader anchor changed');
   shader.fragmentShader=shader.fragmentShader.replace(fade,match=>match+'\nskinFade*=clamp(vDeerSurface.x,0.,1.);');
  }
  // The dressing appends its fur microvariation after this standard chunk.
  // Set the per-part base first, preserving that subsequent modulation.
  shader.fragmentShader=replace(shader.fragmentShader,'#include <roughnessmap_fragment>',
   'roughnessFactor=clamp(vDeerSurface.y,.04,1.);');
  shader.fragmentShader=replace(shader.fragmentShader,'#include <color_fragment>',`
// Bind-space coordinates keep the markings fixed through skinning and pause.
vec2 deerSpotUV=vDeerModelPosition.xy*vec2(12.,18.);
float deerSpotFootprint=max(length(dFdx(deerSpotUV)),length(dFdy(deerSpotUV)));
if(vDeerSurface.z>.5){
 vec2 deerCell=floor(deerSpotUV);
 float deerSeed=fract(sin(dot(deerCell,vec2(127.1,311.7))+step(0.,vDeerModelPosition.z)*74.7)*43758.5453);
 vec2 deerJitter=(fract(vec2(deerSeed*37.17,deerSeed*91.73))-.5)*.52;
 vec2 deerDot=(fract(deerSpotUV)-.5-deerJitter)*vec2(1.,1.18);
 float deerRadius=mix(.12,.20,fract(deerSeed*23.41));
 float deerEdge=max(.025,deerSpotFootprint*.55);
 float deerMark=1.-smoothstep(deerRadius-deerEdge,deerRadius+deerEdge,length(deerDot));
 float deerUpper=smoothstep(.78,.90,vDeerModelPosition.y)*(1.-smoothstep(1.13,1.20,vDeerModelPosition.y));
 float deerFlank=smoothstep(.115,.18,abs(vDeerModelPosition.z));
 float deerTrunk=smoothstep(-.64,-.50,vDeerModelPosition.x)*(1.-smoothstep(.32,.50,vDeerModelPosition.x));
 deerMark*=step(.42,deerSeed)*deerUpper*deerFlank*deerTrunk*(1.-smoothstep(.20,.55,deerSpotFootprint));
 // Markings lighten the original albedo; they never darken an albino coat.
 diffuseColor.rgb=mix(diffuseColor.rgb,max(diffuseColor.rgb,vec3(.78,.72,.60)),deerMark*.86);
}`);
 };
 // This additive surface wrapper preserves its predecessor's vertex output,
 // bindings and atmosphere. Keep the existing static-geometry reuse eligible.
 registerSharedGeometryShader(coat,previousCompile);
 inheritAtmosphereProgram(coat,previousCompile);
 coat.customProgramCacheKey=()=>previousKey+'|belle-deer-surface-v2';
 coat.needsUpdate=true;
 return coat;
}
