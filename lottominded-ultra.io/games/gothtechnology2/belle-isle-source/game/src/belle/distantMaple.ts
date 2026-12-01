import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

export const mapleOutline=[[-.04,-.28],[-.09,-.12],[-.29,-.18],[-.20,-.015],[-.37,.08],[-.19,.12],[-.22,.31],[-.08,.23],[0,.43],[.09,.23],[.24,.31],[.19,.12],[.37,.08],[.20,-.015],[.29,-.18],[.09,-.12],[.04,-.28]] as const;
export const mapleOutlineError=.124;

const maskWidth=.76,maskHeight=.73,maskBottom=-.29;
const maskSize=64;
const maskedMaterials=new WeakSet<T.Material>();
const multisampledRenderers=new WeakMap<T.WebGLRenderer,boolean>();
let mapleMask:T.DataTexture|undefined;

function insideMaple(x:number,y:number){
 let inside=false;
 for(let i=0,j=mapleOutline.length-1;i<mapleOutline.length;j=i++){
  const [ax,ay]=mapleOutline[i],[bx,by]=mapleOutline[j];
  if((ay>y)!==(by>y)&&x<(bx-ax)*(y-ay)/(by-ay)+ax)inside=!inside;
 }
 return inside;
}

function mapleSilhouette(){
 if(mapleMask)return mapleMask;
 const pixels=new Uint8Array(maskSize*maskSize);
 for(let y=0;y<maskSize;y++)for(let x=0;x<maskSize;x++){
  let coverage=0;
  for(const dx of [.25,.75])for(const dy of [.25,.75]){
   if(insideMaple(((x+dx)/maskSize-.5)*maskWidth,maskBottom+(y+dy)/maskSize*maskHeight))coverage++;
  }
  pixels[y*maskSize+x]=Math.round(coverage*255/4);
 }
 mapleMask=new T.DataTexture(pixels,maskSize,maskSize,T.RedFormat);
 mapleMask.magFilter=T.LinearFilter;
 mapleMask.minFilter=T.LinearMipmapLinearFilter;
 mapleMask.generateMipmaps=true;
 mapleMask.needsUpdate=true;
 return mapleMask;
}

export function prepareMapleSilhouette(material:T.MeshStandardMaterial){
 if(maskedMaterials.has(material))return;
 const previousCompile=material.onBeforeCompile,previousKey=material.customProgramCacheKey();
 const mask={value:mapleSilhouette()};
 material.alphaToCoverage=true;
 material.onBeforeCompile=(shader,renderer)=>{
  previousCompile.call(material,shader,renderer);
  shader.uniforms.mapleSilhouette=mask;
  shader.vertexShader='attribute float mapleMasked; varying float vMapleMasked; varying vec2 vMapleUV;\n'+
   shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvMapleMasked=mapleMasked; vMapleUV=uv;');
  shader.fragmentShader='uniform sampler2D mapleSilhouette; varying float vMapleMasked; varying vec2 vMapleUV;\n'+
   shader.fragmentShader.replace('#include <alphatest_fragment>',`#include <alphatest_fragment>
   if(vMapleMasked>.5)diffuseColor.a*=texture2D(mapleSilhouette,vMapleUV).r;`);
 };
 material.customProgramCacheKey=()=>previousKey+'-maple-silhouette-v3';
 material.needsUpdate=true;
 maskedMaterials.add(material);
}

function leafGeometry(corners:readonly (readonly number[])[],index:number[],masked:boolean){
 const leaf=new T.BufferGeometry();
 leaf.setAttribute('position',new T.Float32BufferAttribute(corners.flatMap(([x,y])=>[x,Math.abs(x)*.13,-y]),3));
 leaf.setAttribute('uv',new T.Float32BufferAttribute(corners.flatMap(([x,y])=>[x/maskWidth+.5,(y-maskBottom)/maskHeight]),2));
 leaf.setAttribute('mapleMasked',new T.Float32BufferAttribute(new Float32Array(corners.length).fill(masked?1:0),1));
 leaf.setIndex(index);leaf.computeVertexNormals();
 return leaf;
}

export function mapleDetail(original:T.BufferGeometry){
 // At the greatest distances, two triangles match the original leaf's
 // projected area and central crease without sampling an alpha texture.
 const halfWidth=.227/.71,waist=3*.04842290749-.43+.28;
 const far=leafGeometry([[0,-.28],[-halfWidth,waist],[0,.43],[halfWidth,waist]],[0,2,1,0,3,2],false);
 // The middle range uses two folded rectangles and a stencil made from the
 // original outline. Its only geometric deviation is across the centre fold.
 const halfMask=maskWidth/2,maskTop=maskBottom+maskHeight;
 const middle=leafGeometry([[-halfMask,maskBottom],[0,maskBottom],[-halfMask,maskTop],[0,maskTop],
  [0,maskBottom],[halfMask,maskBottom],[0,maskTop],[halfMask,maskTop]],[0,1,2,2,1,3,4,5,6,6,5,7],true);
 const near=original.clone();
 near.setAttribute('mapleMasked',new T.Float32BufferAttribute(new Float32Array(near.attributes.position.count),1));
 const geometry=mergeGeometries([near,far,middle])!;
 const originalCount=near.index!.count,farCount=far.index!.count,middleCount=middle.index!.count;
 geometry.setDrawRange(0,originalCount);
 original.computeBoundingSphere();
 // Bounds include the mask's small transparent border for both grove culling
 // and the camera-space projection error calculation.
 geometry.computeBoundingSphere();
 near.dispose();far.dispose();middle.dispose();
 return {geometry,originalCount,farCount,middleCount};
}

function supportsMapleMask(renderer:T.WebGLRenderer){
 let supported=multisampledRenderers.get(renderer);
 if(supported===undefined){
  supported=renderer.getContext().getContextAttributes()?.antialias===true;
  multisampledRenderers.set(renderer,supported);
 }
 return supported;
}

export function useDistantMaple(mesh:T.InstancedMesh,detail:ReturnType<typeof mapleDetail>){
 if(mesh.material instanceof T.MeshStandardMaterial)prepareMapleSilhouette(mesh.material);
 const pixels=new T.Vector2(),bounds=new T.Sphere();
 mesh.onBeforeRender=(renderer,_scene,camera)=>{
  const perspective=camera as T.PerspectiveCamera;
  if(!perspective.isPerspectiveCamera||renderer.xr.isPresenting||renderer.getRenderTarget()||!mesh.boundingSphere)return;
  renderer.getDrawingBufferSize(pixels);
  const p=camera.projectionMatrix.elements;
  bounds.copy(mesh.boundingSphere).applyMatrix4(mesh.matrixWorld).applyMatrix4(camera.matrixWorldInverse);
  const near=-bounds.center.z-bounds.radius;
  const scale=2.2*mesh.matrixWorld.getMaxScaleOnAxis();
  if(near<=.15*scale)return;
  const slopeX=Math.min((1+Math.abs(p[8]))/Math.abs(p[0]),(Math.abs(bounds.center.x)+bounds.radius)/near);
  const slopeY=Math.min((1+Math.abs(p[9]))/Math.abs(p[5]),(Math.abs(bounds.center.y)+bounds.radius)/near);
  const projectionBound=Math.max(Math.abs(p[0])*pixels.x*Math.hypot(1,slopeX),
   Math.abs(p[5])*pixels.y*Math.hypot(1,slopeY))*.5;
  // Preserve the half-pixel error bound. The masked crease can differ by
  // 4.81 cm from the triangulated original. Reserve another 1.69 cm for mask
  // texel sampling before applying the largest authored instance scale.
  const farError=.15*scale,middleError=.065*scale;
  if(farError*projectionBound<(near-farError)*.5)
   detail.geometry.setDrawRange(detail.originalCount,detail.farCount);
  else if(!Array.isArray(mesh.material)&&maskedMaterials.has(mesh.material)&&middleError*projectionBound<(near-middleError)*.5&&supportsMapleMask(renderer))
   detail.geometry.setDrawRange(detail.originalCount+detail.farCount,detail.middleCount);
 };
 // Only the colour draw changes detail. Picking, shadow maps and later views
 // still start with the complete source geometry.
 mesh.onAfterRender=()=>detail.geometry.setDrawRange(0,detail.originalCount);
}
