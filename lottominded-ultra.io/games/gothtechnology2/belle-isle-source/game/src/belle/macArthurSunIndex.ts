import * as T from 'three';

const registered=new WeakMap<T.Object3D,(geometry:T.BufferGeometry,depth:T.MeshDepthMaterial)=>T.BufferAttribute|undefined>();

/** Registered only for the audited unmapped bridge finishes. r185's stock
 * depth pass uses position alone here. Share exact positions across hard
 * edges without touching the colour index, span offsets or triangle order. */
export function prepareMacArthurSunIndex(mesh:T.Mesh){
 const {geometry,material,onBeforeShadow,onAfterShadow}=mesh;
 const {index}=geometry,position=geometry.attributes.position;
 if(mesh.constructor!==T.Mesh||!index||index.itemSize!==1||index.normalized||index.usage!==T.StaticDrawUsage||
    !(index.array instanceof Uint16Array||index.array instanceof Uint32Array)||
    !(position instanceof T.BufferAttribute)||!(position.array instanceof Float32Array)||
    position.itemSize!==3||position.normalized||position.usage!==T.StaticDrawUsage)return;
 const source=index.array,xyz=position.array,pv=position.version,iv=index.version;
 const bits=new Uint32Array(xyz.buffer,xyz.byteOffset,xyz.length),order=source.slice();
 // A collision only evicts an opportunity. Even the sign of zero must match.
 const recent=new Uint32Array(4096);
 let changed=false;
 for(let i=0;i<source.length;i++){
  const vertex=source[i],a=3*vertex;
  if(vertex>=position.count)return;
  const hash=Math.imul(bits[a],31)^bits[a+1]^bits[a+2];
  const slot=(hash^(hash>>>16))&(recent.length-1),other=recent[slot]-1,b=3*other;
  if(other>=0&&bits[a]===bits[b]&&bits[a+1]===bits[b+1]&&bits[a+2]===bits[b+2]){
   order[i]=other;
   if(other!==vertex)changed=true;
  }else recent[slot]=vertex+1;
 }
 if(!changed)return;
 const shadow=new T.BufferAttribute(order,1);
 registered.set(mesh,(g,depth)=>{
  if(g!==geometry||mesh.geometry!==g||mesh.material!==material||g.groups.length||
     mesh.customDepthMaterial||mesh.customDistanceMaterial||mesh.onBeforeShadow!==onBeforeShadow||
     mesh.onAfterShadow!==onAfterShadow||Object.keys(g.morphAttributes).length||
     g.index!==index||index.array!==source||index.version!==iv||index.itemSize!==1||index.normalized||
     g.attributes.position!==position||position.array!==xyz||position.version!==pv||position.itemSize!==3||position.normalized||
     depth.constructor!==T.MeshDepthMaterial||depth.onBeforeCompile!==T.Material.prototype.onBeforeCompile||
     depth.customProgramCacheKey!==T.Material.prototype.customProgramCacheKey||'defines' in depth||
     depth.displacementMap||depth.map||depth.alphaMap||depth.alphaTest||depth.alphaHash||depth.alphaToCoverage)return;
  return shadow;
 });
 function release(){registered.delete(mesh);geometry.removeEventListener('dispose',release);}
 geometry.addEventListener('dispose',release);
}

export function macArthurSunIndex(object:T.Object3D,geometry:T.BufferGeometry,depth:T.MeshDepthMaterial){
 return registered.get(object)?.(geometry,depth);
}
