import * as T from 'three';
import {sameStillAtmosphere} from './atmosphereProgramIdentity.ts';
import {shoreStoneBound} from './shoreStone.ts';
import {uploadInstancePrefix} from './instanceUpload.ts';

type Axis={a:readonly number[];b:readonly number[]};
const key='higgsfield-shore-limestone-v3-shore-distance-settle-v1|belle-pbr-v1|belle-height-fog-clouds-v2|belle-local-weather-v1';
type Prepare=(camera:T.Camera,mesh:T.InstancedMesh)=>void;
const prepare=new WeakMap<T.WebGLRenderer,Prepare>();
const originals=new WeakMap<T.InstancedMesh,{g:T.BufferGeometry;source:T.BufferGeometry}>();

export function restoreDeckRocks(mesh:T.InstancedMesh){
 const original=originals.get(mesh);
 if(original){if(mesh.geometry===original.g)mesh.geometry=original.source;originals.delete(mesh);}
}

/** Run before Three's ordinary object upload, after all view-dependent tile choices.
 * Source tiles, picking, the complete combined arrays and all their IDs stay intact. */
export function prepareDeckRocks(owner:T.WebGLRenderer,camera:T.Camera,mesh:T.InstancedMesh){
 prepare.get(owner)?.(camera,mesh);
}

export function riprapCone(axis:Axis){
 const [x,z]=axis.a,dx=axis.b[0]-x,dz=axis.b[1]-z,L=Math.hypot(dx,dz),u=dx/L,v=dz/L;
 const grade=(s:number)=>6+4*Math.sin(Math.PI*s/L);
 let s=0,w=0,y=0;
 function view(cx:number,cy:number,cz:number){
  s=(cx-x)*u+(cz-z)*v;w=(cx-x)*v-(cz-z)*u;y=cy;
  return L>699&&L<701&&s>L*.45&&s<L-1&&Math.abs(w)<6&&y-grade(s)>1.5&&y-grade(s)<3.5;
 }
 function hidden(m:ArrayLike<number>,i:number,radius:number){
  const cx=m[i+12]-x,cy=m[i+13],cz=m[i+14]-z,a=cx*u+cz*v,b=cx*v-cz*u;
  // Bound every effect of the stone's rise, lean and fade by a local sphere.
  // The horizontal Frobenius norm and vertical row length work even for shear.
  const r=radius*Math.sqrt(m[i]**2+m[i+2]**2+m[i+4]**2+m[i+6]**2+m[i+8]**2+m[i+10]**2)+.025;
  const h=radius*Math.sqrt(m[i+1]**2+m[i+5]**2+m[i+9]**2)+.025;
  if(!(r<8&&h<8&&cy>-3&&cy<4&&Math.abs(a-s)<475&&Math.abs(b-w)<180&&m[i+3]===0&&m[i+7]===0&&m[i+11]===0&&m[i+15]===1))return false;
  const ds=a-s,dw=b-w;
  // Move along the ray bundle until an outer bound reaches a deck edge
  // inset by half a metre. Require the entire bundle below the chorded
  // surface here. The maximum grade slope is below .018 m/m.
  let t=.92;
  if(ds+r>0)t=Math.min(t,(L-.5-s)/(ds+r));
  if(ds-r<0)t=Math.min(t,(s-.5)/(r-ds));
  if(dw+r>0)t=Math.min(t,(12.5-w)/(dw+r));
  if(dw-r<0)t=Math.min(t,(12.5+w)/(r-dw));
  return t>.08&&y+t*(cy-y+h+r*.018)<grade(s+t*ds)-.5;
 }
 return {view,hidden};
}

function stream(mesh:T.InstancedMesh,m:T.MeshStandardMaterial,bound:number,removed:()=>void,lifetime?:AbortSignal){
 const source=mesh.geometry,position=source.attributes.position,version=(position as T.BufferAttribute).version;
 const matrices=mesh.instanceMatrix,colors=mesh.instanceColor!,capacity=matrices.count;
 const cropped=new T.InstancedBufferAttribute(new Float32Array(capacity*16),16).setUsage(T.DynamicDrawUsage);
 const tint=new T.InstancedBufferAttribute(new Float32Array(capacity*3),3).setUsage(T.DynamicDrawUsage);
 // A private copy for this combined object lets WebGLObjects upload the
 // alternate attributes before the draw. The material reads no extra inputs.
 const g=source.clone().setAttribute('deckRockTransforms',cropped).setAttribute('deckRockColors',tint);
 const a={g,bound,matrices,colors,cropped,tint,position:g.attributes.position,version:(g.attributes.position as T.BufferAttribute).version,
  source,sourcePosition:position,sourceVersion:version,material:m,compile:m.onBeforeCompile,key:m.customProgramCacheKey,
  view:new T.Matrix4(),indices:new Uint16Array(capacity),camera:undefined as T.Camera|undefined,frame:-1,mc:-1,cc:-1,
  matrixUpload:-1,colorUpload:-1,total:0,used:0,alive:true};
 cropped.onUpload(()=>{a.matrixUpload=cropped.version;});
 tint.onUpload(()=>{a.colorUpload=tint.version;});
 function clear(){
  if(!a.alive)return;
  a.alive=false;
  a.camera=undefined;
  restoreDeckRocks(mesh);
  lifetime?.removeEventListener('abort',release);
  mesh.removeEventListener('dispose',release);
  source.removeEventListener('dispose',release);
  g.removeEventListener('dispose',clear);
  removed();
 }
 function release(){clear();g.dispose();}
 lifetime?.addEventListener('abort',release,{once:true});
 mesh.addEventListener('dispose',release);
 source.addEventListener('dispose',release);
 g.addEventListener('dispose',clear);
 return a;
}

export function installDeckRocks(owner:T.WebGLRenderer,axis:Axis,concrete:T.MeshStandardMaterial,lifetime?:AbortSignal){
 const cone=riprapCone(axis),states=new WeakMap<T.InstancedMesh,ReturnType<typeof stream>>();
 const identity=new T.Matrix4();
 let choices:Uint16Array|undefined;
 const stage:Prepare=(cam,mesh)=>{
  const old=states.get(mesh);if(old)old.camera=undefined;
  restoreDeckRocks(mesh);
  const p=cam.matrixWorld.elements;
  const pos=mesh.geometry.attributes.position;
  if(pos?.count!==960||!cone.view(p[12],p[13],p[14])||mesh.count<128||mesh.count>4096||!mesh.instanceColor||
     mesh.geometry.index||mesh.geometry.groups.length||mesh.geometry.morphAttributes.position||mesh.castShadow||
     !(pos instanceof T.BufferAttribute)||!(pos.array instanceof Float32Array)||pos.itemSize!==3||pos.normalized||
     mesh.instanceMatrix.itemSize!==16||mesh.instanceMatrix.normalized||mesh.instanceMatrix.meshPerAttribute!==1||
     mesh.instanceColor.itemSize!==3||mesh.instanceColor.normalized||mesh.instanceColor.meshPerAttribute!==1||
     mesh.instanceColor.count!==mesh.instanceMatrix.count||mesh.instanceMatrix.count>4096)return;
  const m=mesh.material;
  if(!(m instanceof T.MeshStandardMaterial)||m.name!=='Weathered shoreline limestone'||m.userData.shoreRockSkins!==true||
     !sameStillAtmosphere(m.onBeforeCompile,concrete.onBeforeCompile)||m.customProgramCacheKey()!==key||
     !(mesh.instanceMatrix.array instanceof Float32Array)||!(mesh.instanceColor.array instanceof Float32Array))return;
  const matrices=mesh.instanceMatrix,colors=mesh.instanceColor;
  if(mesh.count>matrices.count||old&&(!old.alive||mesh.geometry!==old.source||matrices!==old.matrices||colors!==old.colors||
    old.g.attributes.position!==old.position||(old.position as T.BufferAttribute).version!==old.version||
    old.source.attributes.position!==old.sourcePosition||(old.sourcePosition as T.BufferAttribute).version!==old.sourceVersion))return;
  // Only the 320-face near stream is eligible. Do not allocate a duplicate
  // geometry or upload transformed data unless at least 38 rocks are hidden.
  const bound=old?.bound??shoreStoneBound(mesh.geometry).radius;
  const chosen=choices??=new Uint16Array(4096);
  let used=0;
  for(let i=0;i<mesh.count;i++)if(!cone.hidden(matrices.array,i*16,bound))chosen[used++]=i;
  if(mesh.count-used<38)return;
  const a=old??stream(mesh,m,bound,()=>states.delete(mesh),lifetime);
  if(!old)states.set(mesh,a);
  const {cropped,tint,indices}=a;
  let first=0;
  if(a.mc===matrices.version&&a.cc===colors.version)
   while(first<used&&first<a.used&&indices[first]===chosen[first])first++;
  if(first<used){
   indices.set(chosen.subarray(first,used),first);
   for(let k=first;k<used;k++){
    const j=indices[k],off=16*j;
    for(let n=0;n<16;n++)cropped.array[k*16+n]=matrices.array[off+n];
    for(let n=0;n<3;n++)tint.array[k*3+n]=colors.array[3*j+n];
   }
   uploadInstancePrefix(cropped,used);uploadInstancePrefix(tint,used);
  }
  a.mc=matrices.version;a.cc=colors.version;a.total=mesh.count;a.used=used;
  originals.set(mesh,a);mesh.geometry=a.g;
  a.camera=cam;a.view.copy(cam.matrixWorld);a.frame=owner.info.render.frame+1;
 };
 // The deck proof cannot resume after context loss or deck disposal.
 // Release staged geometry and stop preparing data for that dead pass.
 if(!lifetime?.aborted)prepare.set(owner,stage);
 lifetime?.addEventListener('abort',()=>{
  choices=undefined;
  if(prepare.get(owner)===stage)prepare.delete(owner);
 },{once:true});
 return function crop(camera:T.Camera,object:T.InstancedMesh,material:T.Material,geometry:T.BufferGeometry,draw:()=>void){
  const a=states.get(object);
  if(!a||!a.alive||a.frame!==owner.info.render.frame||a.camera!==camera||!a.view.equals(camera.matrixWorld)||
     object.geometry!==geometry||a.g!==geometry||geometry.attributes.position!==a.position||(a.position as T.BufferAttribute).version!==a.version||
     geometry.groups.length||geometry.index||geometry.morphAttributes.position||a.position.itemSize!==3||a.position.normalized||
     a.matrices.normalized||a.matrices.meshPerAttribute!==1||a.colors.normalized||a.colors.meshPerAttribute!==1||
     geometry.attributes.deckRockTransforms!==a.cropped||geometry.attributes.deckRockColors!==a.tint||
     object.material!==material||material!==a.material||material.onBeforeCompile!==a.compile||material.customProgramCacheKey!==a.key||
     material.customProgramCacheKey()!==key||!object.matrixWorld.equals(identity)||object.castShadow||object.count!==a.total||
     object.instanceMatrix!==a.matrices||object.instanceColor!==a.colors||a.mc!==a.matrices.version||a.cc!==a.colors.version||
     a.matrixUpload!==a.cropped.version||a.colorUpload!==a.tint.version)return false;
  try{
   object.instanceMatrix=a.cropped;object.instanceColor=a.tint;object.count=a.used;
   if(a.used)draw();
  }finally{object.instanceMatrix=a.matrices;object.instanceColor=a.colors;object.count=a.total;}
  return true;
 };
}
