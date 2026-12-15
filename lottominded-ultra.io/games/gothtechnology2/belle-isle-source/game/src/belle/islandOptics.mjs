import {riverSkyGL,dayRiver} from './riverDay.mjs';
import {spanGL,spanLight} from './circuit/span.mjs';
import * as T from 'three';
import {ultraSurfaceUniform} from './ultraSurfacePolicy.ts';
import {flowTexture} from './zDetail.mjs';

// Distance to the mapped shoreline is used only for surface tint. Never bathymetry.
export function shoreField(map){
 const n=512,a=new Uint8Array(n*n),toX=x=>(x+1900)/16-.5,toZ=z=>(z+3600)/16-.5;
 const loops=[map.island,map.mainland,...(map.outerIslets??[]).map(m=>m.points)];
 for(const ps of loops){
  for(let i=0;i<(ps?.length??0);i++){
   const A=ps[i],B=ps[(i+1)%ps.length],x=toX(A[0]),z=toZ(A[1]),X=toX(B[0]),Z=toZ(B[1]);
   const dx=X-x,dz=Z-z,len2=dx*dx+dz*dz;
   if(!len2)continue;
   for(let j=Math.max(0,Math.ceil(Math.min(z,Z)-6));j<=Math.min(n-1,Math.max(z,Z)+6);j++)
    for(let k=Math.max(0,Math.ceil(Math.min(x,X)-6));k<=Math.min(n-1,Math.max(x,X)+6);k++){
     const t=Math.min(1,Math.max(0,((k-x)*dx+(j-z)*dz)/len2));
     const proximity=Math.max(0,1-Math.hypot(k-x-dx*t,j-z-dz*t)/6);
     a[j*n+k]=Math.max(a[j*n+k],Math.round(255*proximity*proximity));
    }
  }
 }
 const tex=new T.DataTexture(a,n,n,T.RedFormat);tex.minFilter=T.LinearMipmapLinearFilter;
 tex.generateMipmaps=true;tex.magFilter=T.LinearFilter;tex.needsUpdate=true;return tex;
}
export const surfaceGLSL=`
uniform sampler2D biFlow,biBank;
float bankBI(vec2 p){
 vec2 uv=(p+vec2(1900.,3600.))/8192.;
 vec2 boundary=min(uv,1.-uv);
 return texture2D(biBank,uv).r*smoothstep(0.,.015,min(boundary.x,boundary.y));
}
vec3 tintBI(float shore){
 return mix(vec3(.31,.53,.91),vec3(.43,1.29,1.04),shore);
}
vec4 flowBI(vec2 p,float t){
 vec4 a=texture2D(biFlow,p*.053+vec2(-.012,.003)*t);
 vec4 b=texture2D(biFlow,p.yx*.34+vec2(.012,.019)*t+.034*a.gr);
 return vec4(.23*(a.rg-.5)+.15*(b.gr-.5),b.b,a.a);
}
`;
// Hydrofest V2 uses a separate HDR reflection shader and six animated hulls.
export function raceOptics(water,map,renderer){
 const aniso=Math.min(16,renderer.capabilities.getMaxAnisotropy()||1);
 water.uniforms.biFlow={value:flowTexture(aniso)};
 water.uniforms.biBank={value:shoreField(map)};
 water.uniforms.detail.value.anisotropy=aniso;water.uniforms.detail.value.needsUpdate=true;
 const normals='vec3 normal=normalize',tint='vec3(.01,.104,.139)';
 if(!water.fragmentShader.includes(normals)||!water.fragmentShader.includes(tint))
   throw Error('Unexpected Hydrofest water shader');
 water.fragmentShader=surfaceGLSL+water.fragmentShader.replace(normals,`
  float microBI=1.-smoothstep(90.,360.,length(world-cameraPosition.xz));
  n+=flowBI(world,clock).rg*microBI;
  for(int j=0;j<6;j++){
   vec2 offset=world-boats[j].xy;
   if(dot(offset,offset)>3600.)continue;
   vec2 f=vec2(sin(boats[j].z),cos(boats[j].z)),side=vec2(f.y,-f.x);
   float aft=-dot(offset,f),w=dot(offset,side);
   if(aft<=0.)continue;
   float crest=abs(w)-1.7-.095*aft;
   n+=side*sign(w)*.24*boats[j].w*cos(3.3*crest-clock*2.)*
     exp(-.66*abs(crest)-.05*aft)*smoothstep(0.,2.,aft)*(1.-smoothstep(45.,60.,aft));
  }
  `+normals).replace(tint,'vec3(.025,.132,.176)*tintBI(bankBI(world))');
 water.needsUpdate=true;
}
export function spectrum(aniso){
 const size=256,pixels=size*size,dx=new Float32Array(pixels),dz=new Float32Array(pixels);
 const rgba=new Uint8Array(4*pixels),sine=Array.from({length:size},(_,i)=>Math.sin(i*Math.PI/128));
 let seed=944;const rnd=()=>((seed=seed*16807%2147483647)/2147483647);
 for(let j=0;j<128;j++){
  const theta=(rnd()+rnd()-1)*2.25-.58,f=3*27**rnd();
  const a=Math.round(f*Math.cos(theta)),b=Math.round(f*Math.sin(theta)),phase=rnd()*size|0;
  for(let i=0;i<pixels;i++){
   const w=sine[((i&255)*a+(i>>8)*b+phase)&255]/f;
   dx[i]+=w*a;dz[i]+=w*b;
  }
 }
 for(let i=0;i<pixels;i++){
  rgba[4*i]=Math.min(255,Math.max(0,128+dx[i]*5));rgba[4*i+1]=Math.min(255,Math.max(0,128+dz[i]*5));
  rgba[4*i+2]=rnd()*255;rgba[4*i+3]=255;
 }
 const tex=new T.DataTexture(rgba,size,size);
 tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.minFilter=T.LinearMipMapLinearFilter;tex.magFilter=T.LinearFilter;
 tex.generateMipmaps=true;tex.anisotropy=aniso;tex.needsUpdate=true;return tex;
}
const owners=new WeakMap();
export function wetDetail(scene,material,kind){owners.get(scene)?.(material,kind)}
export function prepareOptics(scene,renderer,map,clock,light,sun){
 const aniso=Math.min(16,renderer.capabilities?.getMaxAnisotropy?.()||1);
 const helm=scene.userData.waterHelm=new T.Vector4(0,0,0,0);
 const uniforms={...scene.userData.dayProbe,biHelm:{value:helm},biSpectrum:{value:spectrum(aniso)},biFlow:{value:flowTexture(aniso)},biBank:{value:shoreField(map)},
    biClock:clock,biLight:light,biSun:sun};
 const seen=new WeakSet();
 const attach=(material,kind)=>{
  if(Array.isArray(material)){for(const m of material)attach(m,kind);return}
  if(seen.has(material))return;seen.add(material);
  const prior=material.onBeforeCompile,key=material.customProgramCacheKey();
  const bed=kind==='bed'||kind==='shoal',river=kind==='river'||kind==='calm';
  material.customProgramCacheKey=()=>key+'/belle-optics-1/'+kind;
  material.onBeforeCompile=function(sh,r){
   prior.call(this,sh,r);Object.assign(sh.uniforms,uniforms,{belleUltraOptics:ultraSurfaceUniform(r)});
   sh.vertexShader='varying vec3 biP;\n'+sh.vertexShader.replace('#include <project_vertex>',`#include <project_vertex>
    vec4 biLocal=vec4(transformed,1.);
    #ifdef USE_INSTANCING
     biLocal=instanceMatrix*biLocal;
    #endif
    biP=(modelMatrix*biLocal).xyz;`);
   sh.fragmentShader=sh.fragmentShader.replace(/if\(hoverWash\.z!=0\.\)\{(?=\s*vec2 delta=p-)/,`
    // All views use the same continuous weather clock. Broad migrating gusts
    // bend independent wave trains instead of sliding three aligned tiles.
    vec2 gustBI=sin(mat2(.034,.013,-.016,.028)*p+vec2(.0741,-.1037)*biClock);
    vec2 crossBI=sin(mat2(.058,-.041,.026,.036)*p+gustBI.yx*.71+vec2(-.0617,.0973)*biClock);
    vec2 driftBI0=p+2.17*gustBI+.83*crossBI;
    mat2 turnBI=mat2(.846,.533,-.533,.846),backBI=mat2(.846,-.533,.533,.846);
    vec2 swellBI=texture2D(biSpectrum,(driftBI0+vec2(.919,-.367)*biClock)/67.31).rg-.502;
    vec2 chopPBI=p+.78*gustBI-.53*crossBI+1.24*swellBI;
    vec2 chopBI=backBI*(texture2D(biSpectrum,turnBI*(chopPBI+vec2(.387,.136)*biClock)/13.817).rg-.502);
    vec2 capPBI=p+.30*crossBI+.31*swellBI+.074*chopBI;
    vec2 fineBI=turnBI*(texture2D(biSpectrum,backBI*(capPBI+vec2(-.091,-.177)*biClock)/4.813).rg-.502);
    float windBI=.97+.17*gustBI.x+.11*crossBI.y;
    wave=.13*wave+(${river?'1.':'.46'})*(.228*swellBI+windBI*(.307*chopBI+.163*fineBI));
    ${kind==='river'?'wave+=.69*swellSlope*riverNormalVisibility;':''}
    if(hoverWash.z!=0.){`);
   if(!bed)sh.fragmentShader=sh.fragmentShader.replace('#include <clipping_planes_fragment>',`
    #include <clipping_planes_fragment>
    if(dot(biHelm.zw,biHelm.zw)>.1){
     vec2 rel=biP.xz-biHelm.xy;
     vec2 cabin=vec2((dot(rel,biHelm.zw)-.48)/1.93,dot(rel,biHelm.wz*vec2(1.,-1.))/.81);
     if(dot(cabin,cabin)<1.)discard;
    }
   `);
   const intro='uniform vec4 biHelm;uniform sampler2D biSpectrum; varying vec3 biP; uniform float biClock,biLight,belleUltraOptics; uniform vec3 biSun;\n';
   const stage=kind==='calm'?'#include <opaque_fragment>':'#include <lights_physical_fragment>';
   let code=bed?`
    float levelBI=${kind==='bed'?'1.05':'0.'};
    float depthBI=max(0.,levelBI-biP.y);
    vec2 rayBI=biP.xz+biSun.xz*.75*depthBI/max(.35,biSun.y);
    vec4 driftBI=flowBI(rayBI,biClock);
    vec2 rippleBI=rayBI+.65*driftBI.rg;
    float webBI=texture2D(biFlow,rippleBI*.16+biClock*.014).b;
    float web2BI=texture2D(biFlow,rippleBI.yx*.21-biClock*.011).b;
    float focusBI=(.8*webBI+.4*web2BI+2.*min(webBI,web2BI))*clamp(biSun.y*biLight,0.,1.);
    vec3 eyeBI=normalize(cameraPosition-biP);
    float pathBI=depthBI/sqrt(.438+.562*eyeBI.y*eyeBI.y);
    vec3 transBI=exp(-vec3(.46,.165,.10)*pathBI);
    vec3 litBI=diffuseColor.rgb*(.78+.45*driftBI.a)+vec3(.32,.51,.42)*focusBI;
    diffuseColor.rgb=mix(diffuseColor.rgb,litBI*transBI+vec3(.035,.176,.235)*(1.-transBI),smoothstep(.02,.31,depthBI));
   `:kind==='calm'?`
    float grazingBI=1.-abs(normalize(cameraPosition-biP).y);
    vec2 waveBI=texture2D(biFlow,biP.xz*.046+vec2(.008,-.009)*biClock).rg-.5;
    outgoingLight*=mix(tintBI(bankBI(biP.xz)),vec3(.96,1.05,1.18),grazingBI*.38)
       *(1.+.27*dot(waveBI,biSun.xz));
   `:`
    vec4 driftBI=flowBI(biP.xz,biClock);
    float rangeBI=distance(cameraPosition,biP);
    float strengthBI=${river?'1.':'.51'}*(1.-smoothstep(80.,360.,rangeBI));
    normal=normalize(normal+mat3(viewMatrix)*vec3(driftBI.x,0.,driftBI.y)*strengthBI*.18);
    float bankMixBI=${river?'bankBI(biP.xz)':'1.'};
    float grazingBI=1.-abs(dot(normalize(vViewPosition),normal));
    diffuseColor.rgb*=mix(tintBI(bankMixBI),vec3(.82,.94,1.10),.37*grazingBI);
    diffuseColor.rgb+=vec3(.005,.042,.041)*bankMixBI*(.45+.55*clamp(biSun.y,0.,1.));
    roughnessFactor=clamp(roughnessFactor-.055*strengthBI,.085,1.);
    // Sharper water highlights near the rider, from existing wave and light data.
    if(belleUltraOptics>.5){
     roughnessFactor=max(.085,roughnessFactor-.035*strengthBI);
     normal=normalize(normal+mat3(viewMatrix)*vec3(driftBI.x,0.,driftBI.y)*strengthBI*.035);
    }
   `;
   if(kind==='river'&&map.bridge&&sh.fragmentShader.includes('vec2 wave=')){
    Object.assign(sh.uniforms,scene.userData.bridgeReflection);
    sh.fragmentShader=riverSkyGL+spanGL+sh.fragmentShader.replace('#include <opaque_fragment>',dayRiver+spanLight+`
    // Short-lived, broken capillary highlights on exposed crests. Reuse
    // filtered slopes so distant wind lanes never turn into pixel noise.
    float crestBI=smoothstep(.061,.156,biP.y);
    outgoingLight*=clamp(1.+.63*dot(wave,biSun.xz)+.48*biP.y,.78,1.22);
    float tipsBI=crestBI*smoothstep(.93,1.17,windBI)*smoothstep(.06,.20,chopBI.x+.52*fineBI.y);
    outgoingLight+=vec3(.21,.32,.33)*tipsBI*biLight;
    #include <opaque_fragment>`);
   }
   sh.fragmentShader=intro+surfaceGLSL+sh.fragmentShader.replace(stage,code+'\n'+stage);
  };
  material.userData.belleOptics=kind;
  material.needsUpdate=true;
 };
 owners.set(scene,attach);
 return {attach,aniso};
}
