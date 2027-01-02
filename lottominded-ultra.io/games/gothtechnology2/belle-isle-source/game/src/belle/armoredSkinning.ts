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

export function prepareArmoredSkin(root:T.Object3D,desktopMetal=false){
 const body=root.getObjectByName('Armored_Rider_Surface');
 if(!body)return;
 body.traverse(object=>{
  if(!(object instanceof T.SkinnedMesh)||Array.isArray(object.material)||
     !(object.material instanceof T.MeshStandardMaterial))return;
  const material=object.material;
  patchMaterial(material);
  if(object.customDepthMaterial)return;
  const depth=new T.MeshDepthMaterial();
  const stock=depth.onBeforeCompile===T.Material.prototype.onBeforeCompile&&
   depth.customProgramCacheKey===T.Material.prototype.customProgramCacheKey;
  patchMaterial(depth);object.customDepthMaterial=depth;
  if(desktopMetal&&stock)prepareSunIndex(object,material,depth);
  const release=()=>{
   if(object.customDepthMaterial===depth)object.customDepthMaterial=undefined;
   depth.dispose();material.removeEventListener('dispose',release);
  };
  material.addEventListener('dispose',release);
 });
}

const sunIndices=new WeakMap<T.Object3D,(g:T.BufferGeometry,depth:T.MeshDepthMaterial)=>T.BufferAttribute|undefined>();

// The caller selects only the world's directional PCF map. Keep the private
// order local to that draw. The original geometry still owns every other pass.
export function armoredSunIndex(object:T.Object3D,geometry:T.BufferGeometry,depth:T.MeshDepthMaterial){
 return sunIndices.get(object)?.(geometry,depth);
}

function opaque(m:T.MeshStandardMaterial|T.MeshDepthMaterial){
 return !m.transparent&&!m.wireframe&&!m.map&&!m.alphaMap&&!m.alphaHash&&!m.alphaTest&&!m.alphaToCoverage&&
  !m.displacementMap&&!m.clippingPlanes?.length&&!m.clipShadows;
}

// Called only with the newly created weighted depth material above. Its
// untextured position depends on position, joint indices and weights. Compare
// every bit, even signed zero and unused joint lanes. Never weld the color mesh.
function prepareSunIndex(mesh:T.SkinnedMesh,material:T.MeshStandardMaterial,depth:T.MeshDepthMaterial){
 const geometry=mesh.geometry,{index,attributes:{position,skinIndex,skinWeight}}=geometry;
 if(T.REVISION!=='185'||mesh.constructor!==T.SkinnedMesh||geometry.constructor!==T.BufferGeometry||
    !index||index.constructor!==T.BufferAttribute||!(position instanceof T.BufferAttribute)||!(skinIndex instanceof T.BufferAttribute)||
    !(skinWeight instanceof T.BufferAttribute)||position.constructor!==T.BufferAttribute||
    skinIndex.constructor!==T.BufferAttribute||skinWeight.constructor!==T.BufferAttribute||
    !(position.array instanceof Float32Array)||
    !(skinIndex.array instanceof Uint8Array)||skinIndex.array.byteOffset%4||
    !(skinWeight.array instanceof Float32Array)||!(index.array instanceof Uint16Array)||
    !position.count||position.count>65535||!index.count||index.count%3)return;
 const p=position.array,j=skinIndex.array,w=skinWeight.array,source=index.array;
 const n=position.count,pv=position.version,jv=skinIndex.version,wv=skinWeight.version,iv=index.version;
 const compile=depth.onBeforeCompile,key=depth.customProgramCacheKey,version=depth.version;
 function hasMorphs(){for(const _ in geometry.morphAttributes)return true;return false;}
 const valid=()=>mesh.geometry===geometry&&mesh.material===material&&mesh.customDepthMaterial===depth&&
  mesh.onBeforeShadow===T.Object3D.prototype.onBeforeShadow&&mesh.onAfterShadow===T.Object3D.prototype.onAfterShadow&&
  depth.constructor===T.MeshDepthMaterial&&depth.type==='MeshDepthMaterial'&&depth.isMeshDepthMaterial&&
  depth.onBeforeCompile===compile&&depth.customProgramCacheKey===key&&
  depth.version===version&&depth.onBeforeRender===T.Material.prototype.onBeforeRender&&!('defines' in depth)&&
  opaque(material)&&opaque(depth)&&!geometry.groups.length&&!hasMorphs()&&
  position.gpuType===T.FloatType&&skinIndex.gpuType===T.FloatType&&skinWeight.gpuType===T.FloatType&&
  geometry.index===index&&index.array===source&&index.version===iv&&index.itemSize===1&&!index.normalized&&
  index.usage===T.StaticDrawUsage&&index.count===source.length&&
  geometry.attributes.position===position&&position.array===p&&position.version===pv&&position.count===n&&
  position.itemSize===3&&position.usage===T.StaticDrawUsage&&!position.normalized&&
  geometry.attributes.skinIndex===skinIndex&&skinIndex.array===j&&skinIndex.version===jv&&skinIndex.count===n&&
  skinIndex.itemSize===4&&skinIndex.usage===T.StaticDrawUsage&&!skinIndex.normalized&&
  geometry.attributes.skinWeight===skinWeight&&skinWeight.array===w&&skinWeight.version===wv&&skinWeight.count===n&&
  skinWeight.itemSize===4&&skinWeight.usage===T.StaticDrawUsage&&!skinWeight.normalized;
 if(!valid()||p.length!==3*n||j.length!==4*n||w.length!==4*n)return;
 const xyz=new Uint32Array(p.buffer,p.byteOffset,3*n),bones=new Uint32Array(j.buffer,j.byteOffset,n);
 const weights=new Uint32Array(w.buffer,w.byteOffset,4*n);
 // Limit probing on pathological inputs. A full bucket only loses a reuse
 // opportunity. Each stored representative is verified against all eight words.
 const size=1<<Math.ceil(Math.log2(2*n)),slots=new Uint16Array(size),map=new Uint16Array(n);
 for(let i=0;i<n;i++){
  const a=3*i,b=4*i;
  let hash=Math.imul(xyz[a],31)^Math.imul(xyz[a+1],101)^xyz[a+2]^bones[i]^weights[b];
  hash=Math.imul(hash^(hash>>>16),0x45d9f3b);
  let k=(hash^(hash>>>16))&(size-1);
  map[i]=i;
  for(let probes=0;probes<64;probes++,k=(k+1)&(size-1)){
   const other=slots[k]-1;
   if(other<0){slots[k]=i+1;break;}
   const c=3*other,d=4*other;
   if(bones[i]===bones[other]&&xyz[a]===xyz[c]&&xyz[a+1]===xyz[c+1]&&xyz[a+2]===xyz[c+2]&&
      weights[b]===weights[d]&&weights[b+1]===weights[d+1]&&weights[b+2]===weights[d+2]&&weights[b+3]===weights[d+3]){
    map[i]=other;break;
   }
  }
 }
 const order=source.slice();
 let changed=false;
 for(let i=0;i<source.length;i++){
  const vertex=source[i];
  if(vertex>=n)return;
  order[i]=map[vertex];
  if(order[i]!==vertex)changed=true;
 }
 if(!changed)return;
 const shadow=new T.BufferAttribute(order,1);
 sunIndices.set(mesh,(g,d)=>g===geometry&&d===depth&&valid()?shadow:undefined);
 function release(){
  sunIndices.delete(mesh);
  geometry.removeEventListener('dispose',release);
  depth.removeEventListener('dispose',release);
 }
 geometry.addEventListener('dispose',release);
 depth.addEventListener('dispose',release);
}
