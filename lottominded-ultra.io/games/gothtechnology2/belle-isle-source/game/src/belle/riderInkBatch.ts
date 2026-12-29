import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

/** Let earlier shadow and color draws finish reading their bone texture while
 * Three uploads the next pose. All slots read the same current CPU matrices. */
class BufferedRiderSkeleton extends T.Skeleton {
 private slots:T.DataTexture[]=[];
 private nextSlot=0;
 private paletteWords:Uint32Array|null=null;
 private previousPose:Uint32Array|null=null;
 private poseTexture:T.DataTexture|null=null;
 private poseSource:T.DataTexture['source']|null=null;
 private poseImage:T.DataTexture['image']|null=null;
 private poseVersion=-1;
 private poseSourceVersion=-1;

 prepare(renderer:Pick<T.WebGLRenderer,'initTexture'>){
  this.update();
  this.computeBoneTexture();
  for(const texture of this.slots)renderer.initTexture(texture);
 }

 override computeBoneTexture(){
  this.dispose();
  super.computeBoneTexture();
  const first=this.boneTexture!;
  const {data,width,height}=first.image;
  this.slots.push(first);
  while(this.slots.length<3){
   // Texture.clone() would share the Source and thus the GPU allocation.
   const slot=new T.DataTexture(data,width,height,T.RGBAFormat,T.FloatType);
   slot.needsUpdate=true;
   this.slots.push(slot);
  }
  return this;
 }

 override update(){
  if(!this.slots.length){super.update();return;}
  // Keep Three's exact palette math, including changed inverse bind matrices.
  // Repeated shadow/color preparations need no upload when those bytes agree.
  const texture=this.boneTexture;
  this.boneTexture=null;
  try{super.update();}finally{this.boneTexture=texture;}
  // Skeleton construction and our owned texture slots have initialized it.
  const matrices=this.boneMatrices!;
  let words=this.paletteWords;
  if(!words||words.buffer!==matrices.buffer||words.byteOffset!==matrices.byteOffset||words.length!==matrices.length){
   words=this.paletteWords=new Uint32Array(matrices.buffer,matrices.byteOffset,matrices.length);
  }
  const previous=this.previousPose;
  let unchanged=previous?.length===words.length&&texture===this.poseTexture&&texture?.source===this.poseSource&&
   texture?.image===this.poseImage&&texture?.image.data===matrices&&texture?.version===this.poseVersion&&texture?.source.version===this.poseSourceVersion;
  if(unchanged)for(let i=0;i<words.length;i++)if(words[i]!==previous![i]){unchanged=false;break;}
  if(unchanged)return;
  this.boneTexture=this.slots[this.nextSlot];
  this.nextSlot=(this.nextSlot+1)%this.slots.length;
  this.boneTexture.needsUpdate=true;
  if(previous?.length===words.length)previous.set(words);
  else this.previousPose=words.slice();
  this.poseTexture=this.boneTexture;
  this.poseSource=this.boneTexture.source;this.poseImage=this.boneTexture.image;
  this.poseVersion=this.boneTexture.version;this.poseSourceVersion=this.boneTexture.source.version;
 }

 override dispose(){
  for(const texture of this.slots)if(texture!==this.boneTexture)texture.dispose();
  this.slots.length=0;this.nextSlot=0;
  this.paletteWords=null;this.previousPose=null;this.poseTexture=null;
  this.poseSource=null;this.poseImage=null;this.poseVersion=-1;this.poseSourceVersion=-1;
  super.dispose();
 }
}

// SkeletonUtils.clone gives each skinned primitive a separate palette even
// when its GLTF skin lists exactly the same bones and inverse bind matrices.
export function shareRiderPalettes(meshes:readonly T.Mesh[],renderer?:Pick<T.WebGLRenderer,'initTexture'>){
 const palettes:T.Skeleton[]=[];
 for(const mesh of meshes){
  if(!(mesh instanceof T.SkinnedMesh))continue;
  const skin=mesh.skeleton;
  const same=palettes.find(other=>other.boneInverses===skin.boneInverses&&other.bones.length===skin.bones.length&&other.bones.every((bone,i)=>bone===skin.bones[i]));
  if(same)mesh.skeleton=same;
  else if(renderer&&skin.boneTexture===null&&!(skin instanceof BufferedRiderSkeleton)){
   const buffered=new BufferedRiderSkeleton(skin.bones,skin.boneInverses);
   buffered.prepare(renderer);
   mesh.skeleton=buffered;palettes.push(buffered);
  }
  else palettes.push(skin);
 }
}

/** Render sibling armor silhouettes with one bone palette and one index list.
 * Originals stay in the scene with their own geometry, names and picking.
 * Toggle a source mesh or its outline and the display follows on this draw. */
export function batchArmoredInk(root:T.Object3D,actor:T.Object3D){
 const armor=root.getObjectByName('Armored_Rider_Surface');
 if(!armor)return;
 const identity=new T.Matrix4();
 const pieces=armor.children.flatMap(source=>{
  const outline=source.children.find(o=>o.userData.referenceInk);
  if(!(source instanceof T.SkinnedMesh)||!(outline instanceof T.SkinnedMesh)||Array.isArray(outline.material))return [];
  source.updateMatrix();outline.updateMatrix();
  const geo=outline.geometry;
  if(!source.matrix.equals(identity)||!outline.matrix.equals(identity)||!geo.index||Object.keys(geo.morphAttributes).length||
     geo.drawRange.start!==0||geo.drawRange.count<geo.index.count||
     !['position','normal','skinIndex','skinWeight'].every(name=>geo.hasAttribute(name)))return [];
  return [{source,outline,material:outline.material}];
 });
 if(pieces.length<2)return;
 const first=pieces[0].outline;
 if(pieces.some(({outline})=>outline.skeleton!==first.skeleton||outline.bindMode!==first.bindMode||
    !outline.bindMatrix.equals(first.bindMatrix)||outline.renderOrder!==first.renderOrder||outline.layers.mask!==first.layers.mask))return;
 const inputs=pieces.map(({outline})=>{
  const geo=new T.BufferGeometry();geo.setIndex(outline.geometry.index);
  for(const name of ['position','normal','skinIndex','skinWeight'])geo.setAttribute(name,outline.geometry.getAttribute(name));
  return geo;
 });
 const geometry=mergeGeometries(inputs,false);
 if(!geometry)return;
 const batch=new T.SkinnedMesh(geometry,pieces[0].material);
 batch.name='Anime ink · armored rider';batch.userData.referenceInk=true;batch.userData.presentationOnly=true;
 batch.bindMode=first.bindMode;batch.bind(first.skeleton,first.bindMatrix);batch.frustumCulled=false;
 batch.renderOrder=first.renderOrder;batch.layers.mask=first.layers.mask;
 batch.raycast=()=>{}; // The individual originals return the original face and object.
 const hidden=new T.MeshBasicMaterial({side:T.BackSide});hidden.visible=false;
 for(const piece of pieces)piece.outline.material=hidden;
 const index=geometry.getIndex()!,visible=pieces.map(()=>true);
 let full:typeof index.array|undefined;
 batch.onBeforeRender=(_renderer,_scene,camera)=>{
  let changed=false;
  for(let i=0;i<pieces.length;i++){
   const {source,outline}=pieces[i],shown=source.parent===armor&&source.visible&&outline.visible&&outline.layers.test(camera.layers);
   if(visible[i]!==shown){visible[i]=shown;changed=true;}
  }
  if(!changed)return;
  full??=index.array.slice();
  let src=0,dst=0;
  for(let i=0;i<pieces.length;i++){
   const n=pieces[i].outline.geometry.index!.count;
   if(visible[i]){index.array.set(full.subarray(src,src+n),dst);dst+=n;}
   src+=n;
  }
  geometry.setDrawRange(0,dst);index.clearUpdateRanges();
  if(dst)index.addUpdateRange(0,dst);
  index.needsUpdate=true;
 };
 armor.add(batch);
 const release=()=>{
  actor.removeEventListener('removed',release);
  for(const piece of pieces)piece.outline.material=piece.material;
  batch.removeFromParent();geometry.dispose();hidden.dispose();
 };
 actor.addEventListener('removed',release);
}
