import * as T from 'three';

/** Every visible companion owns these material copies. The loaded GLB, cabin
 * dog, and other players retain their original dry material and shared maps. */
export function installDogWetCoat(root:T.Object3D){
 const wet={value:0},copies=new Map<T.Material,T.Material>(),originals:{mesh:T.Mesh;material:T.Material|T.Material[]}[]=[];
 function clone(original:T.Material){
  const prior=copies.get(original);if(prior)return prior;
  const material=original.clone(),compile=original.onBeforeCompile,key=original.customProgramCacheKey();
  material.name=original.name+' · wet companion coat';
  material.onBeforeCompile=(shader,renderer)=>{
   compile.call(original,shader,renderer);shader.uniforms.dogWetness=wet;
   shader.fragmentShader='uniform float dogWetness;\n'+shader.fragmentShader
    .replace('#include <color_fragment>','#include <color_fragment>\ndiffuseColor.rgb *= mix(1.0, .70, dogWetness);')
    .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, max(.20, roughnessFactor*.38), dogWetness);');
  };
  material.customProgramCacheKey=()=>key+'-wet-dog-coat-v1';copies.set(original,material);return material;
 }
 root.traverse(o=>{const mesh=o as T.Mesh;if(!mesh.isMesh)return;originals.push({mesh,material:mesh.material});mesh.material=Array.isArray(mesh.material)?mesh.material.map(clone):clone(mesh.material);});
 let disposed=false;
 return{update(value:number){wet.value=Number.isFinite(value)?Math.max(0,Math.min(1,value)):0;},get wetness(){return wet.value;},
  dispose(){if(disposed)return;disposed=true;for(const item of originals)item.mesh.material=item.material;for(const material of copies.values())material.dispose();copies.clear();}};
}
