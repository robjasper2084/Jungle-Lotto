import {prepareMacArthurSunIndex} from './macArthurSunIndex.ts';
import {indexedSurfaceGeometry} from './indexedSurfaceGeometry.ts';
import {localViewFrustum} from './localViewFrustum.ts';
import * as T from 'three';

/** Supplied only by the audited landmark construction path after its final
 * surface decorators. This is an explicit caller contract, not shader inference. */
export type MacArthurUvReceipt={
 geometry:T.BufferGeometry;material:T.Material;
 compile:T.Material['onBeforeCompile'];key:T.Material['customProgramCacheKey'];
};

function canAddShadowUv(mesh:T.Mesh,source:T.BufferGeometry,material:T.Material,receipt?:MacArthurUvReceipt){
 if(!receipt||receipt.geometry!==source||receipt.material!==material||
  receipt.compile!==material.onBeforeCompile||receipt.key!==material.customProgramCacheKey)return false;
 if(!(material instanceof T.MeshStandardMaterial)||material.constructor!==T.MeshStandardMaterial||
  material.side!==T.DoubleSide||material.shadowSide!==null||material.transparent||material.opacity!==1||
  material.alphaTest!==0||material.alphaHash||material.alphaToCoverage||material.wireframe||material.clippingPlanes!==null||
  'defaultAttributeValues' in material||mesh.customDepthMaterial||mesh.customDistanceMaterial||
  'isSkinnedMesh' in mesh||'isInstancedMesh' in mesh||'isBatchedMesh' in mesh||Object.keys(source.morphAttributes).length)return false;
 if(!material.defines||typeof material.defines!=='object'||Array.isArray(material.defines)||
  ['uv','uv1','uv2','uv3'].some(name=>source.hasAttribute(name))||
  Object.keys(material.defines).length!==1||material.defines.STANDARD!=='')return false;
 for(const name of ['map','alphaMap','aoMap','lightMap','bumpMap','normalMap','displacementMap','emissiveMap','metalnessMap','roughnessMap'] as const)
  if(material[name])return false;
 return material.onBeforeRender===T.Material.prototype.onBeforeRender&&
  mesh.onBeforeRender===T.Object3D.prototype.onBeforeRender&&mesh.onAfterRender===T.Object3D.prototype.onAfterRender&&
  mesh.onBeforeShadow===T.Object3D.prototype.onBeforeShadow&&mesh.onAfterShadow===T.Object3D.prototype.onAfterShadow;
}

// These two static exports repeat vertices within adjacent rail sections.
// Their approved materials read position, normal and a constant zero UV.
// Rewrite only the private span index, once. A hash collision may lose reuse
// but never joins distinct inputs, even at hard edges or signed zero.
function reuseRailVertices(name:string,source:T.BufferGeometry,ordered:T.TypedArray){
 if((name!=='MacArthur_MacArthur_galvanized_crash_barrier'&&name!=='MacArthur_Painted_steel_glazing_bars')||
    !(ordered instanceof Uint16Array)||source.index?.array===ordered||Object.keys(source.attributes).length!==2)return;
 const {position,normal}=source.attributes;
 if(!(position instanceof T.BufferAttribute)||!(normal instanceof T.BufferAttribute)||position.count!==normal.count||
    position.count>=65535||![position,normal].every(a=>a.itemSize===3&&a.array instanceof Float32Array&&
      !a.normalized&&a.usage===T.StaticDrawUsage))return;
 const p=new Uint32Array(position.array.buffer,position.array.byteOffset,position.array.length);
 const n=new Uint32Array(normal.array.buffer,normal.array.byteOffset,normal.array.length);
 const recent=new Uint16Array(1024);
 for(let i=0;i<ordered.length;i++){
  const vertex=ordered[i],a=3*vertex;
  const hash=Math.imul(p[a],31)^p[a+1]^p[a+2]^n[a]^n[a+1]^n[a+2];
  const slot=(hash^(hash>>>16))&(recent.length-1),other=recent[slot]-1,b=3*other;
  if(other>=0&&p[a]===p[b]&&p[a+1]===p[b+1]&&p[a+2]===p[b+2]&&
     n[a]===n[b]&&n[a+1]===n[b+1]&&n[a+2]===n[b+2])ordered[i]=other;
  else recent[slot]=vertex+1;
 }
}

/** Each bridge finish spans the whole crossing in one mesh. Keep that single
 * draw but order its opaque triangles by span, so a camera halfway across can
 * skip spans behind it. A span's bounds include all three triangle vertices. */
export function cullMacArthurSpans(root:T.Object3D,shadowUvReceipts?:ReadonlyMap<T.Mesh,MacArthurUvReceipt>){
 // The static landmark batches are enabled for desktop Metal and some
 // tablet views. Keep touch input on the current layout.
 const reuseRails=root.parent instanceof T.Scene&&root.parent.userData.batchOpaqueLandmarks===true&&
  typeof matchMedia==='function'&&!matchMedia('(pointer:coarse)').matches;
 root.traverse(object=>{
  if(!(object instanceof T.Mesh)||!/^MacArthur[ _]/.test(object.name))return;
  const mesh:T.Mesh=object,authored=mesh.geometry,material=mesh.material;
  if(Array.isArray(material)||material.transparent||authored.groups.length||
   authored.drawRange.start!==0||authored.drawRange.count!==Infinity||authored.morphAttributes.position||
   ('displacementMap' in material&&material.displacementMap))return;
  let source=authored;
  if(!authored.index){
   if(mesh.name!=='MacArthur outer spandrel arches and cutwaters'||mesh.customDepthMaterial||mesh.customDistanceMaterial||
    Object.keys(authored.morphAttributes).length)return;
   const {position,normal,uv}=authored.attributes;
   if(Object.keys(authored.attributes).length!==3||
    !(position instanceof T.BufferAttribute)||!(normal instanceof T.BufferAttribute)||!(uv instanceof T.BufferAttribute)||
    position.itemSize!==3||normal.itemSize!==3||uv.itemSize!==2||position.count!==normal.count||position.count!==uv.count||
    ![position,normal,uv].every(a=>a.array instanceof Float32Array&&!a.normalized))return;
   source=indexedSurfaceGeometry(position.array,normal.array,uv.array);
  }
  const index=source.index!;
  const pos=source.getAttribute('position');
  if(!source.boundingBox)source.computeBoundingBox();
  const {min,max}=source.boundingBox!,alongX=max.x-min.x>max.z-min.z;
  const start=alongX?min.x:min.z,length=alongX?max.x-min.x:max.z-min.z;
  if(length<100||!Number.isFinite(length))return;
  // Keep the procedural arches and cutwaters in authored triangle order. Trim
  // only contiguous blocks entirely outside this colour or shadow camera.
  const orderedBlocks=source!==authored,indicesPerBlock=192;
  const spanCount=orderedBlocks?Math.ceil(index.count/indicesPerBlock):Math.min(64,Math.ceil(length/20));
  type Range={bounds:T.Box3;start:number;count:number};
  const spans=Array.from({length:spanCount},()=>({bounds:new T.Box3(),start:0,count:0,parts:[] as Range[]}));
  // The compacted spandrel index already has the right order. Never put its
  // block numbers through the 8-bit table used by the <=64 spatial spans.
  const ordered=orderedBlocks?index.array:index.array.slice();
  if(orderedBlocks){
   for(let i=0;i<spanCount;i++){
    spans[i].start=i*indicesPerBlock;
    spans[i].count=Math.min(indicesPerBlock,index.count-spans[i].start);
   }
  }else{
   const which=new Uint8Array(index.count/3);
   const coord=(i:number)=>alongX?pos.getX(index.getX(i)):pos.getZ(index.getX(i));
   for(let i=0;i<index.count;i+=3){
    const center=(coord(i)+coord(i+1)+coord(i+2))/3;
    const slot=Math.max(0,Math.min(spanCount-1,Math.floor((center-start)*spanCount/length)));
    which[i/3]=slot;spans[slot].count+=3;
   }
   let offset=0;
   for(const span of spans){span.start=offset;offset+=span.count;}
   const next=spans.map(span=>span.start);
   for(let i=0;i<index.count;i+=3){
    const slot=which[i/3],to=next[slot];next[slot]+=3;
    ordered[to]=index.getX(i);ordered[to+1]=index.getX(i+1);ordered[to+2]=index.getX(i+2);
   }
  }
  // A diagonal span's box can overlap the view when its entire surface
  // is behind the camera. Refine only the two edges of the submitted range.
  const point=new T.Vector3(),step=3*32;
  for(const span of spans){
   const end=span.start+span.count;
   for(let i=span.start;i<end;i+=step){
    const bounds=new T.Box3(),limit=Math.min(i+step,end);
    for(let j=i;j<limit;j++)bounds.expandByPoint(point.fromBufferAttribute(pos,ordered[j]));
    bounds.expandByScalar(.01);
    span.parts.push({bounds,start:i,count:limit-i});
    span.bounds.union(bounds);
   }
  }
  const display=new T.BufferGeometry();
  for(const [name,attribute] of Object.entries(source.attributes))display.setAttribute(name,attribute);
  // These four opaque source shaders do not consume UVs. Give their display
  // geometry the mapped shadow program's existing layout without changing the
  // original raycast geometry, authored attributes or any material/shadow hook.
  const approved=canAddShadowUv(mesh,source,material,shadowUvReceipts?.get(mesh));
  if(approved){
   if(reuseRails)reuseRailVertices(mesh.name,source,ordered);
   display.setAttribute('uv',new T.BufferAttribute(new Float32Array(pos.count*2),2));
  }
  display.setIndex(new T.BufferAttribute(ordered,1));
  display.boundingSphere=source.boundingSphere;display.boundingBox=source.boundingBox;
  mesh.geometry=display;
  const raycast=mesh.raycast,before=mesh.onBeforeRender,after=mesh.onAfterRender;
  const beforeShadow=mesh.onBeforeShadow,afterShadow=mesh.onAfterShadow;
  mesh.raycast=function(ray,hits){
   const active=this.geometry;this.geometry=authored;
   try{raycast.call(this,ray,hits);}finally{this.geometry=active;}
  };
  function selectSpans(camera:T.Camera){
   const frustum=localViewFrustum(camera,mesh.matrixWorld);
   const first=edge(frustum,1);
   if(!first){display.setDrawRange(0,0);return;}
   const last=edge(frustum,-1)!;
   display.setDrawRange(first.start,last.start+last.count-first.start);
  }
  function edge(frustum:T.Frustum,direction:1|-1){
   for(let i=direction===1?0:spans.length-1;i>=0&&i<spans.length;i+=direction){
    const span=spans[i];
    if(!span.count||!frustum.intersectsBox(span.bounds))continue;
    const parts=span.parts;
    for(let j=direction===1?0:parts.length-1;j>=0&&j<parts.length;j+=direction){
     if(frustum.intersectsBox(parts[j].bounds))return parts[j];
    }
   }
   return undefined;
  }
  mesh.onBeforeRender=function(...args){
   before.apply(this,args);
   const [renderer,,camera,geometry]=args;
   if(geometry===display&&!renderer.xr.isPresenting&&!renderer.getRenderTarget())selectSpans(camera);
  };
  mesh.onAfterRender=function(...args){display.setDrawRange(0,Infinity);after.apply(this,args);};
  mesh.onBeforeShadow=function(...args){
   beforeShadow.apply(this,args);
   const [renderer,,,shadowCamera,geometry,depthMaterial]=args;
   // Use the light's view, which can include casters off-screen to the rider.
   // The authored bounds cannot account for vertex displacement.
   if(geometry===display&&!renderer.xr.isPresenting&&
      !('displacementMap' in depthMaterial&&depthMaterial.displacementMap)&&!this.customDepthMaterial&&!this.customDistanceMaterial)
    selectSpans(shadowCamera);
  };
  mesh.onAfterShadow=function(...args){display.setDrawRange(0,Infinity);afterShadow.apply(this,args);};
  if(reuseRails&&approved)prepareMacArthurSunIndex(mesh);
 });
}
