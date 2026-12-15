// One coat binding for every deer in a habitat and both LODs. Surface roles and fawn
// markings belong to vertex data, so they do not create material variants.
import {registerSharedGeometryShader} from './sharedGeometryBuffers.ts';
import {inheritAtmosphereProgram} from './atmosphereProgramIdentity.ts';
import {startupResource} from './startupWork.ts';
import {retrySurfaceTexture} from './surfaceRetry.ts';

let pendingSkin;
// The first habitat to enter preparation loads one image for all five.
// Vite fingerprints the asset and resolves it relative to the deer chunk.
export function loadDeerSkin(T){
 if(!pendingSkin){
  const loader=new T.TextureLoader(),signal=new AbortController().signal;
  const url=new URL('./deerWhitetail.webp',import.meta.url);
  pendingSkin=retrySurfaceTexture(attempt=>startupResource(
   loader.loadAsync(url.href+(attempt?'?retry='+attempt:'')),10000,'White-tailed deer skin',t=>t.dispose(),signal
  ),signal).then(texture=>{
   texture.colorSpace=T.SRGBColorSpace;
   texture.name='White-tailed deer • head, ear and summer pelage';
   return texture;
  }).catch(error=>{
   pendingSkin=undefined;
   console.warn('Deer skin unavailable. Using vertex coat.',error);
   return undefined;
  });
 }
 return pendingSkin;
}

// Each quadrant is sampled in its own local, top-down image coordinates.
// Mirrored profiles and a frontal projection meet between the eye and the
// bridge. All coordinates are in the original rest pose, before skinning.
const markings=`
vec3 p=vDeerModelPosition;
float part=vDeerPatch.z;
float white=vDeerPatch.w;
float lateral=abs(p.z);
vec3 pigment=diffuseColor.rgb;
// Blend two projections of the same flank swatch at the shoulder. Blending
// coordinates instead stretches hairs into lines on the round neck.
if(part>.1&&part<.4){
 float upright=smoothstep(1.02,1.24,p.y)+1.-smoothstep(.49,.72,p.y);
 vec2 flank=vec2(p.x,p.y-.47*lateral);
 vec2 neck=vec2(p.y-.21*p.x,p.x-.88*lateral);
 vec2 flanks=abs(fract(flank*vec2(1.73,2.65))*2.-1.);
 vec2 necks=abs(fract(neck*vec2(1.91,2.22))*2.-1.);
 vec3 coat=mix(texture2D(skinColor,.0125+.475*flanks).rgb,
  texture2D(skinColor,.0125+.475*necks).rgb,upright);
 float fiber=clamp(dot(coat,vec3(.26,.62,.12))/.20,.4,1.7);
 pigment*=mix(1.,fiber,skinFade*mix(.71,.34,white));
}
if(part>.83){
 vec2 earUV=vec2(.5+.5*vDeerPatch.x,.5-.5*vDeerPatch.y);
 vec3 ear=texture2D(skinColor,earUV).rgb;
 vec3 pale=vec3(.20,.115,.11)+ear*vec3(1.09,1.01,.96);
 pigment=mix(pigment,mix(ear,pale,white),smoothstep(.88,.99,part));
}else if(part>.1&&p.y>1.18){
 float mask=smoothstep(.452,.551,p.x)*smoothstep(1.254,1.341,p.y+max(p.x-.561,0.)*.82);
 float eyeHeight=1.438-p.y;
 vec2 sideUV=vec2(.327+(p.x-.600)*3.48,.311+eyeHeight*2.86);
 vec2 frontUV=vec2(.521+p.z*3.48,.253+eyeHeight*mix(2.32,3.45,smoothstep(-.03,.03,eyeHeight)));
 float profile=smoothstep(.022,.055,lateral);
 if(part>.65){
  // Wrap the iris over the projecting cornea, including its front corner.
  sideUV.x=.327+dot(vec2(p.x-.600,lateral-.067),vec2(.86,-.51))*2.66;
  sideUV.y=.311+eyeHeight*2.93;
  profile=1.;
 }else if(part>.4){
  frontUV=vec2(.548+p.z*3.40,.764+(1.306-p.y)*3.62);
  sideUV=vec2(.935+(p.x-.767)*1.95,.704+(1.307-p.y)*2.53);
  profile=.80*smoothstep(.031,.041,lateral);
 }else{
  // Keep the second projection away from the opposite eye socket.
  frontUV.x=.521+p.z*(2.45+smoothstep(.07,.19,abs(frontUV.y-.25)));
  // The front of the muzzle only reaches down to the white band. Use
  // the profile on the underside so the nose cannot repeat on the jaw.
  frontUV.y-=1.1*smoothstep(1.49,1.53,p.y)*(p.x-.53);
  frontUV.y=min(frontUV.y,.61+.35*(p.x-.73));
  profile=mix(profile,1.,smoothstep(.012,.042,eyeHeight-(p.x-.62)*.78));
  float cheekSpan=max(.600-p.x,0.);
  sideUV.x+=9.6*cheekSpan*cheekSpan;
  sideUV.y-=.05*smoothstep(.115,.195,eyeHeight)*(1.-smoothstep(.64,.72,p.x));
  sideUV.y=min(sideUV.y,.795+.036*smoothstep(.645,.71,p.x));
 }
 vec3 sideFur=texture2D(skinColor,vec2(0.,1.)+.5*clamp(sideUV,.018,.979)*vec2(1.,-1.)).rgb;
 vec3 faceFur=texture2D(skinColor,vec2(.5,1.)+.5*clamp(frontUV,.018,.979)*vec2(1.,-1.)).rgb;
 vec3 detail=mix(faceFur,sideFur,profile);
 float tone=dot(detail,vec3(.26,.62,.12));
 vec3 ivory=vec3(.94,.91,.86)*(.44+.84*tone);
 float jaw=1.28+.40*max(.715-p.x,0.);
 float lip=1.279+.045*abs(p.x-.721)+.002*cos((p.x-.67)*67.);
 float mouth=smoothstep(.669,.705,p.x)*(1.-smoothstep(.0008,.0033,abs(p.y-lip)));
 if(part<.4){
  float chin=(1.-smoothstep(jaw-.003,jaw+.012,p.y))*smoothstep(.595,.688,p.x);
  detail=mix(detail,vec3(.82,.75,.62)*(.65+tone),.91*chin);
  detail*=1.-.78*mouth;
  ivory*=1.-.53*mouth;
  // Soft white eye ring above the orbital ridge and a dark lash line.
  vec2 socket=vec2(p.x-.60,p.y-1.438+(p.x-.60)*.15);
  float orbit=length(socket*vec2(41.,60.));
  float lid=(1.-smoothstep(.92,1.24,orbit))*smoothstep(.044,.055,lateral);
  float brow=smoothstep(1.06,1.6,orbit)*(1.-smoothstep(1.56,2.1,orbit));
  detail=mix(detail,vec3(.88,.78,.64)*(.5+tone),brow*.31);
  detail*=1.-.57*lid;
  ivory*=1.-.71*lid;
  float cheek=(1.-smoothstep(.023,.069,lateral))*smoothstep(1.273,1.32,p.y)*(1.-smoothstep(1.35,1.39,p.y))*smoothstep(.690,.752,p.x);
  detail=mix(detail,vec3(.84,.78,.70)*(.66+tone),.52*cheek);
 }
 if(part>.65)ivory=detail*vec3(1.2,1.,.96)+vec3(.014,.004,.004);
 else if(part>.4){
  ivory=vec3(.46,.29,.30)*(.22+2.5*tone);
  float nostril=length(vec2((lateral-.031+(p.y-1.306)*.14)/.0065,(p.y-1.306)/.012));
  float opening=(1.-smoothstep(.62,1.33,nostril))*smoothstep(.767,.775,p.x);
  detail=mix(detail,vec3(.004,.002,.002),opening);
  ivory=mix(ivory,vec3(.031,.012,.013),opening);
 }
 pigment=mix(pigment,mix(detail,ivory,white),mask);
}
diffuseColor.rgb=pigment;
`;

export function createDeerCoat(T,dressFur,atlas){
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
 // Let the existing GPU preparation queue discover and warm this texture.
 if(atlas)coat.deerSkin=atlas;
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
  if(shader.uniforms.skinProfile?.value){shader.uniforms.skinProfile.value.x=3;shader.uniforms.skinProfile.value.z=atlas ? .001 : .003;}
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
  if(atlas&&shader.uniforms.skinColor&&shader.uniforms.skinProfile){
   // The fur profile has zero base-pigment blend. Reuse its unused color
   // slot while retaining the normal/roughness detail and sampler count.
   shader.uniforms.skinColor.value=atlas;
   shader.vertexShader='attribute vec4 deerPatch;varying vec4 vDeerPatch;\n'+
    replace(shader.vertexShader,'#include <begin_vertex>','vDeerPatch=deerPatch;');
   shader.fragmentShader='varying vec4 vDeerPatch;\n'+
    replace(shader.fragmentShader,'#include <color_fragment>','{'+markings+'}');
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
 coat.customProgramCacheKey=()=>previousKey+(atlas?'|belle-deer-whitetail-v1':'|belle-deer-surface-v2');
 coat.needsUpdate=true;
 return coat;
}
