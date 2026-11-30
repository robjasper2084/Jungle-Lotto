import * as T from 'three';

const patched=new WeakSet<T.Material>();

// The authored armor has many vertices bound to one bone. Each zero-weight
// slot otherwise fetches four extra texels in both the color and depth passes.
function patchMaterial(material:T.Material){
 if(patched.has(material))return;
 patched.add(material);
 const compile=material.onBeforeCompile,key=material.customProgramCacheKey();
 material.onBeforeCompile=function(shader,renderer){
  compile.call(this,shader,renderer);
  if(!shader.vertexShader.includes('#include <skinbase_vertex>')||
     !shader.vertexShader.includes('#include <skinning_vertex>'))return;
  const weighted=Array.from('yzw',slot=>
   'if (skinWeight.'+slot+' != 0.0) belleSkin += getBoneMatrix(skinIndex.'+slot+') * skinWeight.'+slot+';'
  ).join('\n');
  shader.vertexShader=shader.vertexShader.replace('#include <skinbase_vertex>',
   '#ifdef USE_SKINNING\nmat4 belleSkin = getBoneMatrix(skinIndex.x) * skinWeight.x;\n'+weighted+'\n#endif')
   .replace('#include <skinnormal_vertex>',`#ifdef USE_SKINNING
     mat4 skinMatrix = bindMatrixInverse * belleSkin * bindMatrix;
     objectNormal = (skinMatrix * vec4(objectNormal,0.)).xyz;
     #ifdef USE_TANGENT
      objectTangent = (skinMatrix * vec4(objectTangent,0.)).xyz;
     #endif
    #endif`)
   .replace('#include <skinning_vertex>',`#ifdef USE_SKINNING
     vec4 skinVertex = bindMatrix * vec4(transformed,1.);
     transformed = (bindMatrixInverse * (belleSkin * skinVertex)).xyz;
    #endif`);
 };
 material.customProgramCacheKey=()=>key+'|belle-weighted-skin-v1';
 material.needsUpdate=true;
}

export function prepareArmoredSkin(root:T.Object3D){
 const body=root.getObjectByName('Armored_Rider_Surface');
 if(!body)return;
 body.traverse(object=>{
  if(!(object instanceof T.SkinnedMesh)||Array.isArray(object.material)||
     !(object.material instanceof T.MeshStandardMaterial))return;
  const material=object.material;
  patchMaterial(material);
  if(object.customDepthMaterial)return;
  const depth=new T.MeshDepthMaterial();
  patchMaterial(depth);object.customDepthMaterial=depth;
  const release=()=>{
   if(object.customDepthMaterial===depth)object.customDepthMaterial=undefined;
   depth.dispose();material.removeEventListener('dispose',release);
  };
  material.addEventListener('dispose',release);
 });
}
