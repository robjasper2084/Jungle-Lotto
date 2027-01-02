import * as T from 'three';
import {orderedPaneShader} from './orderedPaneShader.ts';

const layout=new Map<string,number>([
 ['PalmHouseDomeGlazing__glass',960],['PalmHouseDrumGlass__glass',120],
 ['ShowHouseEndGlazing__greenGlass',120],['ShowHouseSlopedRoofGlass__glass',12],
 ['VestibuleDoorHeader__steel',36],['VestibuleTransparentRoof__glass',144],
 ['VestibuleWestFacadePiers__steel',288],['WingsCurvedRoofGlass__glass',960],
 ['WingsEndGlazing__greenGlass',72],['WingsSideGlass__greenGlass',240],
]);
const installations=new WeakSet<T.WebGLRenderer>();

/** Only the desktop Metal main screen. Leave the original objects, material,
 * callbacks, sort, culling and both r185 side transitions entirely in place. */
export function installOrderedPanes(renderer:T.WebGLRenderer,scene:T.Scene,desktopMetal:boolean,eligibleView:(camera:T.Camera)=>boolean){
 if(desktopMetal!==true||T.REVISION!=='185'||!renderer.renderLists?.get||installations.has(renderer))return;
 const lod=scene.getObjectByName('107310050_STAGED_LODS'),root=lod?.getObjectByName('107310050_STAGED_LOD2');
 if(!(lod instanceof T.LOD)||!root||lod.levels[2]?.object!==root||root.parent!==lod)return;
 const panes=root.children.filter((o):o is T.Mesh=>Object.getPrototypeOf(o)===T.Mesh.prototype&&layout.has(o.name));
 if(panes.length!==10||new Set(panes.map(o=>o.name)).size!==10)return;
 const candidate=panes[0].material;
 if(!(candidate instanceof T.MeshStandardMaterial))return;
 const source=candidate;
 if(Object.getPrototypeOf(source)!==T.MeshStandardMaterial.prototype||
    source.name!=='Conservatory clear panes'||source.side!==T.DoubleSide)return;
 const compile=source.onBeforeCompile,key=source.customProgramCacheKey,identity=key.call(source);
 if(identity!=='conservatory-glazing-and-evening-lights-v3')return;
 const material=orderedPaneShader(source);
 function intact(m:T.MeshStandardMaterial){
  return m.defines?.STANDARD===''&&Object.keys(m.defines).length===1&&
   m.visible&&m.transparent&&m.depthTest&&!m.depthWrite&&m.colorWrite&&!m.forceSinglePass&&
   !m.stencilWrite&&!m.alphaToCoverage&&!m.alphaHash&&!m.alphaTest&&!m.polygonOffset&&!m.wireframe&&
   !m.flatShading&&!m.vertexColors&&!m.clippingPlanes&&!m.clipShadows&&!m.premultipliedAlpha&&
   m.blending===T.NormalBlending&&m.depthFunc===material.depthFunc&&m.fog===material.fog&&
   !m.map&&!m.normalMap&&!m.bumpMap&&!m.displacementMap&&!m.alphaMap&&!m.lightMap&&!m.aoMap&&
   !m.metalnessMap&&!m.roughnessMap&&!m.emissiveMap&&!m.envMap&&m.precision===material.precision&&
   m.opacity===material.opacity&&m.color.equals(material.color)&&m.emissive.equals(material.emissive)&&
   m.emissiveIntensity===material.emissiveIntensity&&m.envMapIntensity===material.envMapIntensity&&
   m.roughness===material.roughness&&m.metalness===material.metalness&&m.toneMapped===material.toneMapped&&
   m.dithering===material.dithering&&m.onBeforeRender===T.Material.prototype.onBeforeRender&&
   m.onBeforeCompile===compile&&m.customProgramCacheKey===key&&m.customProgramCacheKey()===identity;
 }
 if(!intact(source))return;
 const position=new Float32Array(5904*3),normal=new Float32Array(5904*3),back=new Uint8Array(5904);
 function record(mesh:T.Mesh,start:number){
  const {geometry:g,name}=mesh,p=g.attributes.position,n=g.attributes.normal;
  if(!(p instanceof T.BufferAttribute)||!(n instanceof T.BufferAttribute)||
     p.count!==layout.get(name)||p.count!==n.count||p.itemSize!==3||n.itemSize!==3||
     !(p.array instanceof Float32Array)||!(n.array instanceof Float32Array)||p.normalized||n.normalized)return;
  const pv=p.version,nv=n.version,pa=p.array,na=n.array;
  const current=()=>mesh.parent===root&&mesh.name===name&&mesh.geometry===g&&mesh.material===source&&
   mesh.onBeforeRender===T.Object3D.prototype.onBeforeRender&&mesh.onAfterRender===T.Object3D.prototype.onAfterRender&&
   !mesh.castShadow&&mesh.receiveShadow&&!g.index&&!g.groups.length&&g.drawRange.start===0&&g.drawRange.count===Infinity&&
   Object.keys(g.attributes).length===2&&!Object.keys(g.morphAttributes).length&&g.attributes.position===p&&g.attributes.normal===n&&
   p.count===layout.get(name)&&n.count===p.count&&p.version===pv&&n.version===nv&&p.array===pa&&n.array===na&&p.itemSize===3&&n.itemSize===3&&!p.normalized&&!n.normalized;
  if(!current())return;
  for(const i of [start,start+p.count]){position.set(pa,i*3);normal.set(na,i*3);}
  back.fill(1,start,start+p.count);
  return {mesh,start,count:2*p.count,current};
 }
 type Part=NonNullable<ReturnType<typeof record>>;
 const parts=new Map<T.Object3D,Part>();
 let offset=0;
 for(const mesh of panes){
  const part=record(mesh,offset);if(!part)return;
  parts.set(mesh,part);offset+=part.count;
 }
 if(offset!==5904)return;
 // projectObject updates private attributes before testing material.visible.
 // Only the order index changes after sorting. r185 uploads it at direct bind.
 const geometry=new T.BufferGeometry(),hidden=new T.MeshBasicMaterial({visible:false});
 const packet=new T.Mesh(geometry,hidden);
 packet.name='Conservatory pane upload';packet.frustumCulled=false;packet.raycast=()=>{};
 packet.matrixAutoUpdate=false;packet.receiveShadow=true;packet.layers.mask=panes[0].layers.mask;
 const index=new T.BufferAttribute(new Uint16Array(offset),1).setUsage(T.DynamicDrawUsage);
 geometry.setIndex(index);
 const attrs:ReadonlyArray<readonly [string,T.BufferAttribute]>=[
  ['position',new T.BufferAttribute(position,3)],['normal',new T.BufferAttribute(normal,3)],['paneBack',new T.BufferAttribute(back,1)],
 ];
 let uploaded=0,lists=renderer.renderLists;
 for(const [slot,[name,attr]] of attrs.entries()){
  attr.onUpload(()=>{if(lists!==renderer.renderLists){lists=renderer.renderLists;uploaded=0;}uploaded|=1<<slot;});
  geometry.setAttribute(name,attr);
 }
 geometry.computeBoundingSphere();scene.add(packet);
 const order:Part[]=[],last:Part[]=[];
 function prepare(first:T.Object3D,view:T.Camera){
  if(uploaded!==7||lists!==renderer.renderLists||packet.parent!==scene||!packet.visible||packet.frustumCulled||
     packet.castShadow||!packet.receiveShadow||!packet.layers.test(view.layers)||packet.geometry!==geometry||packet.material!==hidden||hidden.visible||
     attrs.some(([name,attr])=>geometry.attributes[name]!==attr||attr.version!==0)||
     geometry.index!==index||geometry.drawRange.start!==0||geometry.drawRange.count!==Infinity||
     !root?.visible||root.parent!==lod||!lod?.visible||scene.overrideMaterial||!intact(source))return false;
  const objects=lists.get(scene,0).transparent;
  let start=-1;
  order.length=0;
  for(let i=0;i<objects.length;i++){
   const item=objects[i],part=parts.get(item.object);
   if(!part)continue;
   if(start<0){if(item.object!==first)return false;start=i;}
   const mesh=part.mesh;
   if(i!==start+order.length||order.includes(part)||item.material!==source||item.group!==null||
      item.geometry!==mesh.geometry||!mesh.visible||!mesh.layers.test(view.layers)||
      !mesh.matrixWorld.equals(first.matrixWorld)||!part.current())return false;
   order.push(part);
  }
  if(order.length!==10)return false;
  if(order.some((part,i)=>last[i]!==part)){
   let dest=0;
   for(const part of order)for(let i=0;i<part.count;i++)index.array[dest++]=part.start+i;
   index.needsUpdate=true;last.splice(0,last.length,...order);
  }
  packet.matrixWorld.copy(first.matrixWorld);packet.modelViewMatrix.copy(first.modelViewMatrix);packet.normalMatrix.copy(first.normalMatrix);
  return true;
 }
 const disconnect=bindPaneDraws(renderer,{scene,source,parts,order,prepare,geometry,material,packet,eligibleView});
 let disposed=false;
 installations.add(renderer);
 // r185 attaches GPU buffer cleanup to each geometry. Retire this context's
 // private handles before another context can re-register the same geometry.
 // The retained CPU attributes upload again through projectObject on restore.
 function releaseGpu(){
  uploaded=0;last.length=0;
  geometry.dispose();material.dispose();hidden.dispose();
 }
 const canvas=renderer.domElement;
 canvas?.addEventListener?.('webglcontextlost',releaseGpu);
 function dispose(){
  if(disposed)return;disposed=true;
  disconnect();
  installations.delete(renderer);source.removeEventListener('dispose',dispose);
  lod?.removeEventListener('removed',dispose);canvas?.removeEventListener?.('webglcontextlost',releaseGpu);
  packet.removeFromParent();releaseGpu();
 }
 source.addEventListener('dispose',dispose);lod.addEventListener('removed',dispose);
 return {dispose};
}

// Other passes can wrap the renderer later. On rollback they may still hold
// these functions, so detach the pane state even if we cannot unwrap them.
function bindPaneDraws(renderer:T.WebGLRenderer,state:{
 scene:T.Scene;source:T.MeshStandardMaterial;parts:ReadonlyMap<T.Object3D,unknown>;
 order:readonly {mesh:T.Mesh}[];prepare:(o:T.Object3D,c:T.Camera)=>boolean;
 geometry:T.BufferGeometry;material:T.MeshStandardMaterial;packet:T.Mesh;eligibleView:(c:T.Camera)=>boolean;
}|undefined){
 // A render bracket excludes subpasses, stale render lists and a pre-existing
 // single-sided source. The first native BackSide call occurs after both hooks.
 const render=renderer.render,direct=renderer.renderBufferDirect;
 let view:T.Camera|undefined,step=0,depth=0;
 const draw:T.WebGLRenderer['renderBufferDirect']=function(this:T.WebGLRenderer,camera,world,g,m,o,group){
  if(view===camera&&state&&world===state.scene&&this===renderer&&m===state.source&&group===null&&state.parts.has(o)&&
     depth===1&&renderer.getRenderTarget()===null&&!renderer.xr.isPresenting){
   if(step>0&&step<20&&o===state.order[step>>1].mesh&&g===state.order[step>>1].mesh.geometry&&m.side===((step&1)?T.FrontSide:T.BackSide)){
    step++;return;
   }
   if(step===0&&m.side===T.BackSide&&g===(o as T.Mesh).geometry&&state.prepare(o,camera)){
    step=1;return direct.call(this,camera,world,state.geometry,state.material,state.packet,group);
   }
   step=-1;
  }
  return direct.call(this,camera,world,g,m,o,group);
 };
 const rendering:T.WebGLRenderer['render']=function(this:T.WebGLRenderer,world,camera){
  depth++;
  try{
   if(state&&depth===1&&this===renderer&&world===state.scene&&!state.scene.overrideMaterial&&renderer.sortObjects&&
      camera instanceof T.PerspectiveCamera&&!(camera instanceof T.ArrayCamera)&&!renderer.xr.isPresenting&&
      state.source.side===T.DoubleSide&&renderer.getRenderTarget()===null&&state.eligibleView(camera)){view=camera;step=0;}
   return render.call(this,world,camera);
  }finally{if(--depth===0){view=undefined;step=0;}}
 };
 renderer.renderBufferDirect=draw;renderer.render=rendering;
 return ()=>{
  state=undefined;
  if(renderer.renderBufferDirect===draw)renderer.renderBufferDirect=direct;
  if(renderer.render===rendering)renderer.render=render;
 };
}
