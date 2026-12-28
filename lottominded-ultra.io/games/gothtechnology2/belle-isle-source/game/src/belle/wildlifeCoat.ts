import * as T from 'three';

// Four linear detail masks, from the same light setup. Keep the authored GLB
// colour, mask and eye highlights. Only vary their local fibre contrast.
let atlas:T.Texture|undefined;
const ready={value:0};
function hairAtlas(){
 if(!atlas){
  atlas=new T.TextureLoader().load('./belle/wildlife/coats.webp',()=>{ready.value=1;});
  atlas.name='Belle Isle · fawn / sable / deer / guard hairs';
  atlas.anisotropy=4;
 }
 return atlas;
}

export function wildlifeCoat(material:T.Material,kind:'dog'|'deer'|'small'){
 if(typeof Image==='undefined')return;
 const map=hairAtlas(),prior=material.onBeforeCompile,key=material.customProgramCacheKey();
 // Use bind-space positions. Articulating a joint must carry its markings
 // along with it. Mirrored repeats stay inside each padded sampling region.
 material.onBeforeCompile=(shader,renderer)=>{
  prior.call(material,shader,renderer);
  shader.uniforms.coatAtlas={value:map};
  shader.uniforms.coatReady=ready;
  shader.vertexShader='varying vec3 coatPoint;\n'+shader.vertexShader.replace('#include <begin_vertex>',
   '#include <begin_vertex>\ncoatPoint=position;');
  shader.fragmentShader='varying vec3 coatPoint; uniform sampler2D coatAtlas; uniform float coatReady;\n'+shader.fragmentShader
   .replace('#include <color_fragment>',`#include <color_fragment>
   vec2 strands=vec2(.91*coatPoint.z+.64*abs(coatPoint.x),coatPoint.y+.24*coatPoint.z)*${kind==='small'?'7.2':kind==='dog'?'4.3':'3.4'};
   vec2 repeatHair=.5-abs(fract(.5*strands)-.5);
   vec2 hairUV=.016+.936*repeatHair;
   float detail=coatReady*(1.-smoothstep(.024,.13,max(fwidth(strands.x),fwidth(strands.y))));
   ${kind==='dog'?`
    float mask=1.-smoothstep(.035,.135,dot(diffuseColor.rgb,vec3(.299,.587,.114)));
    float dark=smoothstep(.38,.56,coatPoint.z)*mask;
    // Protect the nose leather and the glossy eye line.
    detail*=(1.-smoothstep(.58,.65,coatPoint.z))*(1.-mask*smoothstep(.775,.83,coatPoint.y));
    vec3 tawny=texture2D(coatAtlas,hairUV+vec2(0.,.5)).rgb;
    vec3 sable=texture2D(coatAtlas,hairUV+vec2(.5,.5)).rgb;
    float fibre=mix(dot(tawny,vec3(.299,.587,.114))-.45,dot(sable,vec3(.299,.587,.114))-.16,dark);
    diffuseColor.rgb*=mix(vec3(1.),vec3(1.,.955,.9),detail*(1.-mask)*.7);
   `:`
    vec3 pelt=texture2D(coatAtlas,hairUV+vec2(${kind==='small'?'.5':'0.'},0.)).rgb;
    float fibre=dot(pelt,vec3(.299,.587,.114))-${kind==='small'?'.342':'.366'};
   `}
   diffuseColor.rgb*=1.+clamp(fibre*${kind==='dog'?'1.46':'1.7'},-.42,.42)*detail;
   `).replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
    roughnessFactor=clamp(roughnessFactor-fibre*.26*detail,.09,1.);`);
 };
 material.customProgramCacheKey=()=>key+'|hair-v1-'+kind;
 material.needsUpdate=true;
}

export function fitBoerboelCoat(root:T.Object3D){
 const done=new Set<T.Material>();
 root.traverse(o=>{
  if(!(o instanceof T.SkinnedMesh)||o.name!=='Boerboel_Body')return;
  for(const mat of Array.isArray(o.material)?o.material:[o.material]){
   if(mat instanceof T.MeshStandardMaterial&&!done.has(mat)){wildlifeCoat(mat,'dog');done.add(mat);}
  }
 });
}
