import {takeSpanMirrorCopies} from './spanMirror.mjs';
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

/** Each bridge finish spans the whole crossing in one mesh. Keep that single
 * draw but order its opaque triangles by span, so a camera halfway across can
 * skip spans behind it. A span's bounds include all three triangle vertices. */
export function cullMacArthurSpans(root:T.Object3D,shadowUvReceipts?:ReadonlyMap<T.Mesh,MacArthurUvReceipt>,mirrorCopies?:ReadonlyMap<T.Mesh,T.Mesh>){
 const linked=takeSpanMirrorCopies(root);
 mirrorCopies??=linked;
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
  const spans=Array.from({length:spanCount},()=>({bounds:new T.Box3(),start:0,count:0}));
  // Reflections retain authored order, including on GLB meshes whose
  // main display indices below are regrouped by position.
  const copy=mirrorCopies?.get(mesh);
  const reflect=copy&&copy.geometry===authored&&copy.material===material&&
   material instanceof T.MeshStandardMaterial&&!material.wireframe&&!material.displacementMap&&
   !Object.keys(authored.morphAttributes).length&&!('isInstancedMesh' in mesh)&&!('isSkinnedMesh' in mesh);
  const blocks=reflect&&!orderedBlocks?Array.from({length:Math.ceil(index.count/indicesPerBlock)},(_,i)=>{
   const start=i*indicesPerBlock;
   return {bounds:new T.Box3(),start,count:Math.min(indicesPerBlock,index.count-start)};
  }):null;
  const which=new Uint8Array(index.count/3),a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3();
  for(let i=0;i<index.count;i+=3){
   a.fromBufferAttribute(pos,index.getX(i));b.fromBufferAttribute(pos,index.getX(i+1));c.fromBufferAttribute(pos,index.getX(i+2));
   const center=alongX?(a.x+b.x+c.x)/3:(a.z+b.z+c.z)/3;
   const slot=orderedBlocks?Math.floor(i/indicesPerBlock):Math.max(0,Math.min(spanCount-1,Math.floor((center-start)*spanCount/length)));
   which[i/3]=slot;
   const span=spans[slot];span.bounds.expandByPoint(a).expandByPoint(b).expandByPoint(c);span.count+=3;
   if(blocks)blocks[Math.floor(i/indicesPerBlock)].bounds.expandByPoint(a).expandByPoint(b).expandByPoint(c);
  }
  let offset=0;
  for(const span of spans){span.start=offset;offset+=span.count;span.bounds.expandByScalar(.01);}
  const next=spans.map(span=>span.start),ordered=index.array.slice();
  for(let i=0;i<index.count;i+=3){
   const slot=which[i/3],to=next[slot];next[slot]+=3;
   ordered[to]=index.getX(i);ordered[to+1]=index.getX(i+1);ordered[to+2]=index.getX(i+2);
  }
  const display=new T.BufferGeometry();
  for(const [name,attribute] of Object.entries(source.attributes))display.setAttribute(name,attribute);
  // These four opaque source shaders do not consume UVs. Give their display
  // geometry the mapped shadow program's existing layout without changing the
  // original raycast geometry, authored attributes or any material/shadow hook.
  if(canAddShadowUv(mesh,source,material,shadowUvReceipts?.get(mesh)))
   display.setAttribute('uv',new T.BufferAttribute(new Float32Array(pos.count*2),2));
  display.setIndex(new T.BufferAttribute(ordered,1));
  display.boundingSphere=source.boundingSphere;display.boundingBox=source.boundingBox;
  mesh.geometry=display;
  const raycast=mesh.raycast,before=mesh.onBeforeRender,after=mesh.onAfterRender;
  const beforeShadow=mesh.onBeforeShadow,afterShadow=mesh.onAfterShadow;
  mesh.raycast=function(ray,hits){
   const active=this.geometry;this.geometry=authored;
   try{raycast.call(this,ray,hits);}finally{this.geometry=active;}
  };
  function selectSpans(camera:T.Camera,geometry=display,world=mesh.matrixWorld,ranges=spans){
   const frustum=localViewFrustum(camera,world);
   let first=0,last=ranges.length-1;
   while(first<=last&&(!ranges[first].count||!frustum.intersectsBox(ranges[first].bounds)))first++;
   while(last>=first&&(!ranges[last].count||!frustum.intersectsBox(ranges[last].bounds)))last--;
   if(first>last)geometry.setDrawRange(0,0);
   else geometry.setDrawRange(ranges[first].start,ranges[last].start+ranges[last].count-ranges[first].start);
  }
  if(reflect){
   if(blocks)for(const block of blocks)block.bounds.expandByScalar(.01);
   // Share immutable buffers, never the rider's or shadow camera's range.
   const mirror=new T.BufferGeometry();
   const input=orderedBlocks?display:authored;
   for(const [name,attribute] of Object.entries(input.attributes))mirror.setAttribute(name,attribute);
   mirror.setIndex(input.index);
   mirror.boundingBox=input.boundingBox;mirror.boundingSphere=input.boundingSphere;
   copy.geometry=mirror;
   copy.onBeforeRender=function(renderer,_scene,camera,geometry,active){
    mirror.setDrawRange(0,Infinity);
    if(geometry===mirror&&active===material&&!material.displacementMap&&!material.wireframe&&
       !renderer.xr.isPresenting&&renderer.getRenderTarget())selectSpans(camera,mirror,this.matrixWorld,blocks??spans);
   };
   copy.onAfterRender=()=>mirror.setDrawRange(0,Infinity);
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
 });
}
