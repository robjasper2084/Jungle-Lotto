import * as T from 'three';
const assets=new Map(),patched=new WeakSet();
export const skinMix={value:1};
export const skinsReady=()=>[...assets.keys()].filter(k=>assets.get(k).ready.value===1).join(' ');
export const skinStatus=()=>Array.from(assets,([name,a])=>({name,status:a.status}));
export function retryFailedSkins(){for(const [name,a] of assets)if(a.status==='failed')fetchSkin(name,a);}
function fetchSkin(name,a){
 if(a.status==='loading')return;
 a.status='loading';a.ready.value=0;
 Promise.resolve().then(async()=>{
  const image=new Image();image.crossOrigin='anonymous';image.src=import.meta.env.VITE_REEL_BASE+name+'.webp';await image.decode();
  a.tex.image=image;a.tex.needsUpdate=true;a.ready.value=1;a.status='ready';
 }).catch(e=>{a.status='failed';console.error('Skin unavailable',name,e)});
}
function load(name){
 if(!assets.has(name)){
  const tex=new T.Texture(),ready={value:0};
  tex.name='Belle Isle · '+name;tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=16;
  tex.wrapT=tex.wrapS=T.MirroredRepeatWrapping;const asset={tex,ready,status:'idle'};assets.set(name,asset);fetchSkin(name,asset);
 }
 return assets.get(name);
}
export function skin(m,name,axis='z',anatomy=false){
 if(typeof Image==='undefined'||patched.has(m))return;
 const {tex,ready}=load(name);
 patched.add(m);
 const old=m.onBeforeCompile,key=m.customProgramCacheKey();
 const fish=name==='Perch',red=name==='Rosso';
 m.customProgramCacheKey=()=>key+'/higgsfield-v1/'+name+axis+anatomy;
 m.onBeforeCompile=function(s,r){
  old.call(this,s,r);
  s.uniforms.skinTile={value:tex};s.uniforms.skinActive=ready;s.uniforms.skinLevel=skinMix;
  s.vertexShader='varying vec3 bodySkin;\n'+s.vertexShader.replace('#include <begin_vertex>',
   '#include <begin_vertex>\n bodySkin=position;');
  // Undeformed local coordinates travel with swimming instances and control surfaces.
  const uv=fish?
    'vec2(bodySkin.'+axis+',bodySkin.y+.38*abs(bodySkin.'+(axis==='x'?'z':'x')+'))*3.35+.5':
    'vec2(.5+.192*bodySkin.z,.48+.78*(bodySkin.y-.32*abs(bodySkin.x)))';
  const mask=fish?(anatomy?'(1.-abs(part-1.))*(1.-.76*smoothstep(.21,.37,bodySkin.x))':'1.'):red?'smoothstep(.026,.27,diffuseColor.r-max(diffuseColor.b,diffuseColor.g))':
    'smoothstep(.09,.3,min(diffuseColor.r,diffuseColor.b))';
  const coat=fish?'clamp(vec3(.43)+pigment*vec3(1.66,1.78,2.19),.49,1.66)':
    red?'vec3(.27+1.18*pigment.r)':'vec3(.19)+pigment*1.52';
  s.fragmentShader='varying vec3 bodySkin;uniform sampler2D skinTile;uniform float skinActive,skinLevel;\n'+
    s.fragmentShader.replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
     vec3 pigment=texture2D(skinTile,${uv}).rgb;
     float coverage=skinActive*skinLevel*${mask};
     diffuseColor.rgb*=mix(vec3(1.),${coat},coverage);
     roughnessFactor=clamp(roughnessFactor+coverage*(.45-pigment.r)*.155,.075,1.);
    `);
 };
 m.userData.skinTile=name;m.needsUpdate=true;
}
