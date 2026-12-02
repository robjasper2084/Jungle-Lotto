import * as T from 'three';
import {seasonLook} from './seasonModel.ts';
export function seasonalMaterial(source:T.Material,leaf:boolean,far:boolean,evergreen:boolean,month:{value:number},referenceStyle=false,card=false){
 const material=source.clone() as T.MeshStandardMaterial;material.side=T.DoubleSide;material.transparent=false;material.alphaTest=leaf?(far?.34:.36):0;material.alphaToCoverage=leaf;material.roughness=.88;
 const referenceLeaf=referenceStyle&&leaf;
 const density={value:1},autumn={value:0},spring={value:0};
 material.onBeforeCompile=s=>{
  Object.assign(s.uniforms,{leafDensity:density,autumn,spring});
  const canopy=leaf?'varying float treeCanopyDensity;\n':'';
  const varyings='varying float treeWeight;varying vec3 localTreePos;\n'+canopy;
  s.vertexShader='attribute float lodWeight;\n'+(leaf?'attribute float canopyDensity;\n':'')+varyings+s.vertexShader;
  s.vertexShader=s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ntreeWeight=lodWeight;localTreePos=position;'+(leaf?'treeCanopyDensity=canopyDensity;':''));
  s.fragmentShader=varyings+'uniform float leafDensity,autumn,spring;\n'+s.fragmentShader;
  // Use the unanimated tree coordinates in both LODs so the pattern moves
  // with the tree while the camera pans or the leaves sway.
  const coverage=`
   if(treeWeight<=0.0)discard;
   if(treeWeight<1.0){
    vec3 lodCell=floor(localTreePos*6.0);
    float lodSeed=fract(52.9829189*fract(dot(lodCell,vec3(.06711056,.00583715,.02383154))));
    if(${far?'lodSeed<1.0-treeWeight':'lodSeed>=treeWeight'})discard;
   }`;
  const seasons=leaf?`

   float coverage=clamp(leafDensity*treeCanopyDensity,0.,1.);
   if(coverage<1.0){
    float leafSeed=fract(sin(dot(floor(localTreePos*1.8),vec3(12.4,53.7,21.1)))*43758.54);
    if(leafSeed>coverage)discard;
   }
   if(autumn>0.0){
    float luma=dot(diffuseColor.rgb,vec3(.2126,.7152,.0722));
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(luma*2.0,luma*.85,luma*.16),autumn*${referenceLeaf?'.62':'.92'});
   }
   if(spring>0.0){
    diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(1.15,1.15,.72),spring*.4);
   }`:'';
  // The portrait contains bark as well as foliage. Apply the authored autumn
  // palette only to leafy pixels. Keep the near and distant species in season.
  const cardColor=card?`
   float greenery=smoothstep(0.,.12,diffuseColor.g-max(diffuseColor.r,diffuseColor.b));
   float luma=dot(diffuseColor.rgb,vec3(.2126,.7152,.0722));
   diffuseColor.rgb=mix(diffuseColor.rgb,vec3(luma*2.0,luma*.85,luma*.16),greenery*autumn*.92);`:'';
  s.fragmentShader=s.fragmentShader.replace('#include <alphatest_fragment>', '#include <alphatest_fragment>'+coverage+seasons+cardColor);
  if(card)s.vertexShader=s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nif(lodWeight<=0.0)gl_Position=vec4(2.,2.,2.,1.);');
 };
 // Species vary these uniforms independently while sharing the same GLSL.
 material.customProgramCacheKey=()=>card?'seasonal-crown-portrait':referenceLeaf?'reference-seasonal-v2-'+far:'seasonal-tree-v2-'+leaf+'-'+far;
 return{material,update(){const look=seasonLook(month.value,evergreen);density.value=look.density;autumn.value=look.autumn;spring.value=look.spring;}};
}
