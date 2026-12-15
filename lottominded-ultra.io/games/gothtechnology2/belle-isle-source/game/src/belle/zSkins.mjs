import {hullArt} from './hullArt.mjs';
import * as T from 'three';
// The dive craft share the release media base and load on demand.
const wraps={
 'Sea Creature':hullArt('sea-creature.webp'),
 'Detroit Rise':hullArt('detroit-rise.webp')
};
const assets=new Map(),patched=new WeakSet();
export const skinMix={value:1};
export const skinsReady=()=>[...assets.keys()].filter(k=>assets.get(k).ready.value===1).join(' ');
export const skinStatus=()=>Array.from(assets,([name,a])=>({name,status:a.status}));
export function retryFailedSkins(){for(const [name,a] of assets)if(a.status==='failed')fetchSkin(name,a);}
function fetchSkin(name,a){
 if(a.status==='loading')return;
 a.status='loading';a.ready.value=0;
 Promise.resolve().then(async()=>{
  const image=new Image();image.crossOrigin='anonymous';image.src=wraps[name]??import.meta.env.VITE_REEL_BASE+name+'.webp';await image.decode();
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
// The old name was painted into the racing atlas on both flanks.
// In hull coordinates the side graphic reads correctly on either side.
let numberPanel;
function raceMark(){
 if(numberPanel)return numberPanel;
 const c=document.createElement('canvas');c.width=1024;c.height=192;
 const ctx=c.getContext('2d');
 ctx.strokeStyle='#021122';ctx.lineWidth=15;ctx.lineJoin='round';
 ctx.font='italic 900 102px Arial';ctx.textAlign='center';
 ctx.strokeText('SEA CREATURE',432,130,769);
 ctx.fillStyle='#e8feff';ctx.fillText('SEA CREATURE',432,130,769);
 ctx.font='italic 900 155px Arial';ctx.lineWidth=13;ctx.strokeStyle='#6bf9ff';
 ctx.strokeText('21',909,146,167);ctx.fillStyle='#081932';ctx.fillText('21',909,146,167);
 numberPanel=new T.CanvasTexture(c);numberPanel.colorSpace=T.SRGBColorSpace;numberPanel.anisotropy=8;
 return numberPanel;
}
export function skin(m,name,axis='z',anatomy=false){
 if(typeof Image==='undefined'||patched.has(m))return;
 const {tex,ready}=load(name);
 patched.add(m);
 const old=m.onBeforeCompile,key=m.customProgramCacheKey();
 const fish=name==='Perch',creature=name==='Sea Creature',flank=creature&&/Race enamel/.test(m.name);
 m.customProgramCacheKey=()=>key+'/hull-v3/'+name+axis+anatomy+flank;
 m.onBeforeCompile=function(s,r){
  old.call(this,s,r);
  if(flank)s.uniforms.raceNumber={value:raceMark()};
  s.uniforms.skinTile={value:tex};s.uniforms.skinActive=ready;s.uniforms.skinLevel=skinMix;
  s.vertexShader='varying vec3 bodySkin;\n'+s.vertexShader.replace('#include <begin_vertex>',
   '#include <begin_vertex>\n bodySkin=position;');
  // Undeformed local coordinates travel with swimming instances and control surfaces.
  const uv=fish?
    'vec2(bodySkin.'+axis+',bodySkin.y+.38*abs(bodySkin.'+(axis==='x'?'z':'x')+'))*3.35+.5':
    // Compress the face lengthwise to keep its eye round under the narrow canopy.
    flank?'vec2(.49+.163*bodySkin.z+.168*smoothstep(.865,1.33,bodySkin.z),clamp(.5+(bodySkin.y-.014)*mix(1.88,3.9,smoothstep(.41,2.22,bodySkin.z)),.003,.997))':
    creature?'vec2(.25+.087*bodySkin.z,.42+.31*bodySkin.y)':
    'vec2(.5+.194*bodySkin.z,.5+.85*bodySkin.y)';
  const mask=fish?(anatomy?'(1.-abs(part-1.))*(1.-.76*smoothstep(.21,.37,bodySkin.x))':'1.'):creature?'1.':
    'smoothstep(.09,.3,min(diffuseColor.r,diffuseColor.b))';
  const coat=fish?'clamp(vec3(.43)+pigment*vec3(1.66,1.78,2.19),.49,1.66)':
    creature?'pigment*1.38+vec3(.001,.006,.018)':'pigment*1.32+vec3(.012,.018,.026)';
  s.fragmentShader=(flank?'uniform sampler2D raceNumber;':'')+'varying vec3 bodySkin;uniform sampler2D skinTile;uniform float skinActive,skinLevel;\n'+
    s.fragmentShader.replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
     vec3 pigment=texture2D(skinTile,${uv}).rgb;
     float coverage=skinActive*skinLevel*${mask};
     diffuseColor.rgb=mix(diffuseColor.rgb,${fish?'diffuseColor.rgb*':''}${coat},coverage);
     ${flank?`
     vec2 inkUV=vec2(.5-sign(bodySkin.x)*(bodySkin.z+.36)/1.05,
       .5+(bodySkin.y-.036-.03*bodySkin.z)/.205);
     vec4 ink=texture2D(raceNumber,inkUV);
     if(abs(bodySkin.x)>.426&&max(abs(inkUV.x-.5),abs(inkUV.y-.5))<.5){
      diffuseColor.rgb=mix(diffuseColor.rgb,ink.rgb,ink.a*coverage);
     }`:''}
     ${creature?'totalEmissiveRadiance+=coverage*pigment*(.08+.42*smoothstep(.16,.8,max(pigment.g,pigment.r)));':''}
     roughnessFactor=clamp(roughnessFactor+coverage*(.45-pigment.r)*.155,.075,1.);
    `);
 };
 m.userData.skinTile=name;m.needsUpdate=true;
}
