import * as T from 'three';
const tiles={Perch:()=>import('./tilePerch.mjs'),Rosso:()=>import('./tileRosso.mjs'),Silver:()=>import('./tileSilver.mjs')};
const assets=new Map(),patched=new WeakSet();
export const skinMix={value:1};
export const skinsReady=()=>[...assets.keys()].filter(k=>assets.get(k).ready.value===1).join(' ');
function load(name){
 if(!assets.has(name)){
  const tex=new T.Texture(),ready={value:0};
  tex.name='Belle Isle · '+name;tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=16;
  tex.wrapT=tex.wrapS=T.MirroredRepeatWrapping;assets.set(name,{tex,ready});
  tiles[name]().then(async asset=>{
   const image=new Image();image.src=asset.default;await image.decode();
   tex.image=image;tex.needsUpdate=true;ready.value=1;
  }).catch(e=>console.error('Skin unavailable',name,e));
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
