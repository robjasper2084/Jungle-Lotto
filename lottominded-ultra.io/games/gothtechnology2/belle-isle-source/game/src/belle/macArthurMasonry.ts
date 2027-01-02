import * as T from 'three';
import {installDeckRocks} from './macArthurRiprap.ts';
import {sameStillAtmosphere} from './atmosphereProgramIdentity.ts';

type Axis={a:readonly number[];b:readonly number[]};

// A proof belongs to one renderer, bridge, top-level pass and unchanged
// camera. It is valid only after all 300 triangles reach the depth buffer.
const deckPass=new WeakMap<T.WebGLRenderer,(camera:T.Camera,deck:T.Mesh,axis:Axis)=>boolean>();
export function hasDeckDepth(owner:T.WebGLRenderer,camera:T.Camera,deck:T.Mesh,axis:Axis){
 return deckPass.get(owner)?.(camera,deck,axis)===true;
}

/** Validate the actual 26 m strip, including every triangle and its winding.
 * Unrecognized or mutable geometry uses the full, existing span selection. */
export function masonryIndex(deck:T.BufferGeometry,stone:T.BufferGeometry,axis:Axis){
 const [x,z]=axis.a,dx=axis.b[0]-x,dz=axis.b[1]-z,length=Math.hypot(dx,dz);
 if(!(length>699&&length<701))return;
 const u=dx/length,v=dz/length;
 const grade=(s:number)=>6+4*Math.sin(Math.PI*s/length);
 const dp=deck.attributes.position,di=deck.index,p=stone.attributes.position,i=stone.index;
 if(!di||!i||!(dp instanceof T.BufferAttribute)||!(p instanceof T.BufferAttribute)||
    dp.count!==302||di.count!==900||p.count!==85024||i.count!==142992||
    !(dp.array instanceof Float32Array)||!(p.array instanceof Float32Array)||
    !(di.array instanceof Uint16Array)||!(i.array instanceof Uint32Array))return;
 const xyz=p.array,dxyz=dp.array,source=i.array,dorder=di.array;
 const pv=p.version,iv=i.version,dv=dp.version,idv=di.version;
 const stable=()=>deck.attributes.position===dp&&deck.index===di&&stone.attributes.position===p&&stone.index===i&&
  p.array===xyz&&dp.array===dxyz&&i.array===source&&di.array===dorder&&
  p.version===pv&&i.version===iv&&dp.version===dv&&di.version===idv&&
  !dp.normalized&&!p.normalized&&!di.normalized&&!i.normalized&&dp.itemSize===3&&p.itemSize===3&&
  di.itemSize===1&&i.itemSize===1&&!deck.groups.length&&!stone.groups.length&&
  !deck.morphAttributes.position&&!stone.morphAttributes.position;
 if(!stable())return;
 const quad=[0,2,1,2,3,1];
 for(let j=0;j<di.count;j++)if(dorder[j]!==2*Math.floor(j/6)+quad[j%6])return;
 for(let j=0;j<dp.count;j++){
  const s=Math.floor(j/2)*length/150,w=j%2?13:-13;
  if(!(Math.abs(dp.getX(j)-(x+s*u+w*v))<.0002&&Math.abs(dp.getZ(j)-(z+s*v-w*u))<.0002&&
      Math.abs(dp.getY(j)-(grade(s)+.015))<.0002))return;
 }
 // The sine grade is concave along the entire bridge. A triangle whose
 // vertices lie below it by 39.9 mm stays that far below it throughout.
 // The deck chords stay at least 14 mm above grade, including rounding.
 const buried=new Uint8Array(p.count);
 for(let j=0;j<p.count;j++){
  const a=p.getX(j)-x,b=p.getZ(j)-z,s=a*u+b*v,w=a*v-b*u,y=p.getY(j);
  if(s>.5&&s<length-.5&&Math.abs(w)<13.0001&&y>=-.51&&y<grade(s)-.0399)buried[j]=1;
 }
 // Remap any contiguous span without changing the order, vertices, normals,
 // shadow index or original CPU geometry. No per-frame compaction or uploads.
 const offsets=new Uint32Array(i.count/3+1),dest=new Uint32Array(i.count);
 let n=0;
 for(let j=0;j<source.length;j+=3){
  const a=source[j],b=source[j+1],c=source[j+2];
  if(a>=p.count||b>=p.count||c>=p.count)return;
  if(!(buried[a]&&buried[b]&&buried[c])){dest[n++]=a;dest[n++]=b;dest[n++]=c;}
  offsets[j/3+1]=n;
 }
 if(!n||n===i.count)return;
 const order=new T.BufferAttribute(dest.slice(0,n),1);
 function eye(ex:number,ey:number,ez:number){
  const a=ex-x,b=ez-z,s=a*u+b*v,w=a*v-b*u,rise=ey-grade(s);
  // The line from this eye to any buried sample crosses the deck before
  // the sample, with clearance on every side. See the interval test for
  // the subpixel margins, depth separation and near-plane assumptions.
  return s>1&&s<length-1&&Math.abs(w)<6&&rise>1.5&&rise<3.5;
 }
 return {order,offsets,stable,eye,n};
}

/** Installed only by the desktop Metal deck pass. The scene and the renderer
 * are owned by the game. No interleaved raw GL calls or custom depth writes. */
export function bindMasonry(owner:T.WebGLRenderer,scene:T.Scene,base:T.Mesh,axis:Axis){
 if(T.REVISION!=='185'||!owner.getContext||!owner.getCurrentViewport||!owner.info?.render||!owner.clear)return;
 const name='MacArthur_Higgsfield_•_warm_limestone';
 let found:T.Mesh|undefined,duplicate=false;
 scene.traverse(o=>{if(o.name===name&&o instanceof T.Mesh){if(found)duplicate=true;found=o;}});
 const mesh=found;
 if(!mesh||duplicate||scene.constructor!==T.Scene||mesh.constructor!==T.Mesh||mesh.type!=='Mesh'||
    base.constructor!==T.Mesh||base.type!=='Mesh')return;
 const finish=mesh.material,concrete=base.material,g=mesh.geometry,deck=base.geometry;
 if(!(finish instanceof T.MeshStandardMaterial)||!(concrete instanceof T.MeshStandardMaterial)||
    !finish.name.includes('MacArthur masonry')||concrete.name!=='MacArthur aged concrete')return;
 // Only these audited decorators use the unchanged vertex position and
 // opaque fragment path. A cache key alone does not establish identity.
 const key=T.Material.prototype.onBeforeCompile.toString()+
  '-belle-bridge-weather-v3-aged-concrete|belle-pbr-v1|belle-height-fog-clouds-v2|belle-local-weather-v1-higgsfield-surface-v5';
 if(!sameStillAtmosphere(finish.onBeforeCompile,concrete.onBeforeCompile)||
    finish.constructor!==T.MeshStandardMaterial||concrete.constructor!==T.MeshStandardMaterial||
    finish.customProgramCacheKey()!==key||concrete.customProgramCacheKey()!==key||
    finish.onBeforeRender!==T.Material.prototype.onBeforeRender||concrete.onBeforeRender!==T.Material.prototype.onBeforeRender)return;
 const gl=owner.getContext() as WebGL2RenderingContext;
 if(owner.capabilities.precision!=='highp'||owner.getRenderTarget()||!gl.getParameter||!(gl.getParameter(gl.DEPTH_BITS)>=24)||
    !(gl.getParameter(gl.SUBPIXEL_BITS)>=4)||owner.capabilities.reversedDepthBuffer||owner.capabilities.logarithmicDepthBuffer)return;
 const index=masonryIndex(deck,g,axis);
 if(!index)return;
 const fm=finish.onBeforeCompile,cm=concrete.onBeforeCompile,before=mesh.onBeforeRender,after=mesh.onAfterRender;
 const fk=finish.customProgramCacheKey,ck=concrete.customProgramCacheKey;
 const expected=new T.Matrix4(),inverse=new T.Matrix4(),parent=mesh.parent;
 const lifetime=new AbortController();
 let live=true;
 function release(){live=false;lifetime.abort();}
 deck.addEventListener('dispose',release);g.addEventListener('dispose',release);
 owner.domElement?.addEventListener('webglcontextlost',release,{once:true});
 const identity=new T.Matrix4(),view=new T.Matrix4(),projection=new T.Matrix4(),eye=new T.Vector3(),cameraWorld=new T.Matrix4();
 const viewport=new T.Vector4(),current=new T.Vector4();
 const safe=(m:T.MeshStandardMaterial)=>m.visible&&m.colorWrite&&m.depthWrite&&m.depthTest&&m.depthFunc===T.LessEqualDepth&&
  (!m.precision||m.precision==='highp')&&!m.transparent&&!m.wireframe&&!m.polygonOffset&&!m.stencilWrite&&
  !m.alphaTest&&!m.alphaHash&&!m.alphaToCoverage&&!m.displacementMap&&!m.clippingPlanes?.length&&
  m.onBeforeRender===T.Material.prototype.onBeforeRender&&(m.blending===T.NormalBlending||m.blending===T.NoBlending);
 type Cover=(camera:T.PerspectiveCamera,width:number,height:number,draw:()=>void)=>void;
 let armed:T.PerspectiveCamera|undefined,ready:T.Camera|undefined,cover:Cover|undefined;
 let replayCalls=0,replayFrame=0;
 let epoch=0;
 function reset(){cover=undefined;armed=ready=undefined;epoch++;}
 function stockView(camera:T.PerspectiveCamera){
  const top=.08*Math.tan(Math.PI/6),right=top*camera.aspect;
  expected.makePerspective(-right,right,top,-top,.08,22000);
  const p=camera.projectionMatrix.elements,w=camera.matrixWorld.elements;
  for(let i=0;i<16;i++)if(!(Math.abs(p[i]-expected.elements[i])<1e-10))return false;
  // Camera-space distance and near-plane bounds assume a rigid view.
  if(w[3]!==0||w[7]!==0||w[11]!==0||w[15]!==1||!(Math.abs(camera.matrixWorld.determinant()-1)<1e-8))return false;
  for(let i=0;i<12;i+=4)for(let j=0;j<=i;j+=4){
   const dot=w[i]*w[j]+w[i+1]*w[j+1]+w[i+2]*w[j+2];
   if(!(Math.abs(dot-(i===j?1:0))<1e-8))return false;
  }
  inverse.copy(camera.matrixWorld).invert();
  return inverse.elements.every((v,i)=>Math.abs(v-camera.matrixWorldInverse.elements[i])<1e-7);
 }
 function viewportMatches(camera:T.Camera){
  return !owner.getRenderTarget()&&!owner.getScissorTest()&&!owner.xr.isPresenting&&!scene.overrideMaterial&&
   !owner.clippingPlanes.length&&owner.getCurrentViewport(current).equals(viewport)&&
   camera.matrixWorld.equals(cameraWorld)&&camera.matrixWorldInverse.equals(view)&&camera.projectionMatrix.equals(projection);
 }
 const arm=(camera:T.Camera,crop?:Cover)=>{
  if(!live||!(camera instanceof T.PerspectiveCamera)||camera.constructor!==T.PerspectiveCamera||camera.view?.enabled||
     camera.near!==.08||camera.far!==22000||camera.fov!==60||camera.zoom!==1||
     !(camera.aspect>0&&camera.aspect<=2)||camera.filmOffset!==0||camera.reversedDepth||!stockView(camera))return;
  eye.setFromMatrixPosition(camera.matrixWorld);
  if(!index.eye(eye.x,eye.y,eye.z))return;
  const list=owner.renderLists.get(scene,0).opaque;
  let once=false;
  for(const item of list)if(item.object===mesh){
   if(once||item.geometry!==g||item.material!==finish||item.group)return;
   once=true;
  }
  if(!once||base.parent!==scene||mesh.parent!==parent||!base.visible||!mesh.visible||!base.layers.test(camera.layers)||!mesh.layers.test(camera.layers)||
     !base.matrixWorld.equals(identity)||!mesh.matrixWorld.equals(identity)||mesh.onBeforeRender!==before||mesh.onAfterRender!==after||
     !index.stable()||!safe(concrete)||concrete.side!==T.FrontSide||!safe(finish)||finish.onBeforeCompile!==fm||concrete.onBeforeCompile!==cm||
     finish.customProgramCacheKey!==fk||concrete.customProgramCacheKey!==ck||owner.clippingPlanes.length||
     owner.getScissorTest()||owner.getRenderTarget()||scene.overrideMaterial||owner.xr.isPresenting)return;
  owner.getCurrentViewport(viewport);
  if(viewport.x||viewport.y||viewport.w<900||viewport.z<900||viewport.z!==gl.drawingBufferWidth||viewport.w!==gl.drawingBufferHeight||
     Math.abs(viewport.z-camera.aspect*viewport.w)>2)return;
  cameraWorld.copy(camera.matrixWorld);view.copy(camera.matrixWorldInverse);projection.copy(camera.projectionMatrix);armed=camera;
  cover=crop;replayCalls=owner.info.render.calls;replayFrame=owner.info.render.frame;
 };
 // Three r185 forwards clearDepth() to clear(false,true,false).
 const clear=owner.clear;
 owner.clear=function(color,depth,stencil){
  if(depth!==false)reset();
  return clear.call(this,color,depth,stencil);
 };
 deckPass.set(owner,(camera,surface,route)=>ready===camera&&surface===base&&route===axis&&live&&
  base.parent===scene&&base.geometry===deck&&base.material===concrete&&base.matrixWorld.equals(identity)&&
  viewportMatches(camera)&&index.stable());
 const rocks=installDeckRocks(owner,axis,concrete,lifetime.signal);
 const direct=owner.renderBufferDirect;
 owner.renderBufferDirect=function(camera,world,geometry,material,object,group){
  if(ready&&(camera!==ready||world!==scene||material.depthWrite&&(!material.depthTest||
      material.depthFunc!==T.LessEqualDepth&&material.depthFunc!==T.LessDepth)))reset();
  if(this===owner&&armed===camera&&object===base&&world===scene&&geometry===deck&&material===concrete&&
     base.geometry===deck&&base.material===concrete&&safe(concrete)&&concrete.side===T.FrontSide&&concrete.onBeforeCompile===cm&&
     concrete.customProgramCacheKey===ck&&base.matrixWorld.equals(identity)&&viewportMatches(camera)&&
     !group&&deck.drawRange.start===0&&deck.drawRange.count===Infinity){
   const view=armed,crop=cover;
   armed=undefined;cover=undefined;
   const span=epoch,calls=owner.info.render.calls,triangles=owner.info.render.triangles;
   const submit=()=>direct.call(this,camera,world,geometry,material,object,group);
   // The preceding depth draw fills every omitted sample closer than
   // concrete. Together both strips still cover the entire deck.
   const result=crop&&calls===replayCalls&&owner.info.render.frame===replayFrame&&index.stable()&&
      concrete.defines?.STANDARD===''&&Object.keys(concrete.defines).length===1&&
      (!concrete.precision||concrete.precision==='highp')?crop(view,viewport.z,viewport.w,submit):submit();
   if(epoch===span&&owner.info.render.calls===calls+1&&owner.info.render.triangles===triangles+300)ready=camera;
   return result;
  }
  if(this===owner&&ready===camera&&world===scene&&object instanceof T.InstancedMesh&&!group&&
     material instanceof T.MeshStandardMaterial&&material.userData.shoreRockSkins===true&&live&&viewportMatches(camera)&&
     base.matrixWorld.equals(identity)&&index.stable()&&safe(material)&&
     rocks(camera,object,material,geometry,()=>direct.call(this,camera,world,geometry,material,object,group)))return;
  if(this===owner&&ready===camera&&object===mesh&&world===scene&&geometry===g&&material===finish&&!group){
   ready=undefined;
   const {start,count}=g.drawRange,end=start+count;
   if(count>0&&start>=0&&end<=index.offsets.length*3-3&&start%3===0&&count%3===0&&
      live&&viewportMatches(camera)&&mesh.matrixWorld.equals(identity)&&base.matrixWorld.equals(identity)&&index.stable()&&
      mesh.geometry===g&&mesh.material===finish&&mesh.parent===parent&&base.parent===scene&&
      finish.onBeforeCompile===fm&&finish.customProgramCacheKey===fk&&safe(finish)){
    const old=g.index,first=index.offsets[start/3],last=index.offsets[end/3];
    try{
     g.index=index.order;g.setDrawRange(first,last-first);
     return direct.call(this,camera,world,geometry,material,object,group);
    }finally{g.index=old;g.setDrawRange(start,count);}
   }
  }
  return direct.call(this,camera,world,geometry,material,object,group);
 };
 return {arm,reset,get epoch(){return epoch;}};
}
