import * as T from 'three';
import {CONSERVATORY_SIGN} from './conservatoryGardenPlan.ts';

/** Physically restrained restoration glazing/plant finish. Render materials
 * only: layout, navigable aisles, opaque framing and collisions stay authored. */
export function tuneConservatoryMaterial(material:T.MeshStandardMaterial){
 if(material.name==='Conservatory clear panes'){
  material.transparent=true;material.opacity=.40;
  material.color.setRGB(.73,.81,.79);material.roughness=.13;material.metalness=.04;
  material.envMapIntensity=.85;material.depthWrite=false;material.side=T.DoubleSide;
  // Each pane picks up more sky at a grazing angle. Straight ahead the plants
  // remain visible through the old iron-and-glass envelope.
  material.onBeforeCompile=shader=>{
   shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
    float glassRim=1.-abs(dot(normal,normalize(vViewPosition)));
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.57,.72,.82),glassRim*glassRim*.32);
    diffuseColor.a=clamp(diffuseColor.a-.105+.27*glassRim*glassRim,.18,.62);
   `);
  };
  material.customProgramCacheKey=()=>'conservatory-restoration-glass-v2';
  material.needsUpdate=true;
  return 'glazing';
 }
 if(material.name.startsWith('Conservatory leaf')){
  material.side=T.DoubleSide;material.roughness=Math.max(.78,material.roughness);
  material.metalness=0;material.needsUpdate=true;
  return 'foliage';
 }
 return null;
}

export function letterFormalGardenSign(garden:T.Object3D){
 const canvas=document.createElement('canvas'); canvas.width=768;canvas.height=320;
 const ctx=canvas.getContext('2d')!;
 ctx.fillStyle='#e7e3ce';ctx.fillRect(0,0,768,320);
 ctx.strokeStyle='#b7b19c';ctx.strokeRect(9,9,750,302);
 ctx.textAlign='center';ctx.fillStyle='#6f3432';
 ctx.font='bold 34px Georgia';ctx.fillText('ANNA SCRIPPS WHITCOMB',384,59,680);
 ctx.font='bold 76px Georgia';ctx.fillText('CONSERVATORY',384,150,720);
 ctx.font='bold 36px Georgia';ctx.fillText('FORMAL',198,245);ctx.fillText('GARDENS',571,245);
 ctx.fillStyle='#c4dcd7';ctx.beginPath();ctx.arc(384,231,56,0,2*Math.PI);ctx.fill();
 ctx.fillStyle='#536867';ctx.beginPath();
 ctx.moveTo(341,260);ctx.lineTo(427,260);ctx.lineTo(420,253);ctx.lineTo(397,250);
 ctx.lineTo(394,234);ctx.quadraticCurveTo(415,231,415,222);ctx.lineTo(354,222);
 ctx.quadraticCurveTo(356,231,375,234);ctx.lineTo(372,250);ctx.lineTo(347,253);ctx.fill();
 ctx.fillRect(380,214,8,10);ctx.fillRect(370,211,28,4);
 const paint=new T.CanvasTexture(canvas);paint.colorSpace=T.SRGBColorSpace;
 const face=new T.Mesh(new T.PlaneGeometry(2.14,.87),new T.MeshStandardMaterial({map:paint,roughness:.88}));
 face.name='Anna Scripps Whitcomb Conservatory formal gardens sign';
 face.rotation.y=-Math.PI/2;face.position.set(CONSERVATORY_SIGN.u-.059,1.05,-CONSERVATORY_SIGN.v);
 garden.add(face);face.updateMatrixWorld(true);face.matrixAutoUpdate=false;
}

// The same sky uniform drives the island lamps. The glass gets a different
// wash in the palm house and wings, with the ironwork silhouetted between panes.
export function lightConservatoryAtNight(root:T.Object3D,night:{value:number},cfg:{center:number[];yaw:number}){
 const frame={value:new T.Vector4(cfg.center[0],cfg.center[1],Math.cos(cfg.yaw),Math.sin(cfg.yaw))};
 const decorated=new Set<T.MeshStandardMaterial>();
 root.traverse(o=>{
  if(!(o instanceof T.Mesh))return;
  const m=o.material as T.MeshStandardMaterial;
  // All three study levels share the authored glazing. Install its shader once.
  if(decorated.has(m))return;
  if(m.name==='Conservatory restored gray steel'){
   m.color.setRGB(.63,.67,.65);m.roughness=.54;m.metalness=.24;
  }
  if(m.name!=='Conservatory clear panes')return;
  decorated.add(m);
  const original=m.onBeforeCompile;
  m.onBeforeCompile=(shader,renderer)=>{
   original.call(m,shader,renderer);
   shader.uniforms.glasshouseFrame=frame;shader.uniforms.glasshouseNight=night;
   shader.vertexShader='uniform vec4 glasshouseFrame;varying vec3 housePos;\n'+shader.vertexShader.replace('#include <worldpos_vertex>',`#include <worldpos_vertex>
    vec3 hp=(modelMatrix*vec4(transformed,1.)).xyz;
    vec2 delta=hp.xz-glasshouseFrame.xy;
    housePos=vec3(dot(delta,vec2(glasshouseFrame.z,-glasshouseFrame.w)),hp.y-2.,-dot(delta,glasshouseFrame.wz));`);
   shader.fragmentShader='varying vec3 housePos;uniform float glasshouseNight;\n'+shader.fragmentShader.replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
    float radial=length(housePos.xz);
    bool dome=radial<11.5 && housePos.y>5.4;
    bool westFacade=housePos.x < -15.5 && abs(housePos.z)<5.6;
    vec2 grid=vec2(dome?atan(housePos.z,housePos.x)*11.45916:westFacade||abs(housePos.z)>11.?housePos.z/.86:housePos.x/.91,housePos.y/.83);
    vec2 cell=abs(fract(grid+.5)-.5);
    // Filter subpixel mullions to their average coverage in long views.
    vec2 footprint=min(fwidth(grid),vec2(1.));
    vec2 bars=(1.-smoothstep(vec2(.013),vec2(.034)+footprint*.5,cell))*(1.-smoothstep(vec2(.14),vec2(.52),footprint));
    float iron=max(bars.x,bars.y);
    vec2 id=floor(grid);
    float paneTone=fract(sin(dot(id,vec2(23.19,18.27)))*892.37);
    float variation=(paneTone-.5)*(1.-smoothstep(.15,.65,max(footprint.x,footprint.y)));
    diffuseColor.rgb*=1.+variation*.10;
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.65,.68,.65),iron*.73);
    diffuseColor.a=mix(diffuseColor.a,.87,iron);
    float palm=1.-smoothstep(8.,15.,radial);
    vec3 light=mix(vec3(.81,.49,.24),vec3(.43,.73,.62),palm);
    float lightLevel=(.66+.20*cos(housePos.z*.38)+variation*.24)*(1.-.47*smoothstep(4.,17.,housePos.y));
    totalEmissiveRadiance+=light*glasshouseNight*lightLevel*(1.-.83*iron);
   `);
  };
  m.customProgramCacheKey=()=>'conservatory-glazing-and-evening-lights-v3';
  m.needsUpdate=true;
 });
}
