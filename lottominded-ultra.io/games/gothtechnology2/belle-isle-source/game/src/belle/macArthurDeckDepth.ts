import * as T from 'three';
import {hasAsphaltFinish,sameStillAtmosphere} from './atmosphereProgramIdentity.ts';
import {bridgeRoadKey,roadCover} from './macArthurAsphaltCover.ts';
import {bindMasonry} from './macArthurMasonry.ts';
import {selectPavementDepth} from './groundDrawRange.ts';

type Axis={a:readonly number[];b:readonly number[]};

// Identify the two surviving road strips once, after static batching. The
// original road generator writes signed width and distance for each pair.
// A renamed, rebatched or ambiguous strip must use the original draw path.
export function bindMacArthurDeckDepth(owner:T.WebGLRenderer,scene:T.Scene,axis:Axis,mainlandDepth=false,coverEnabled=()=>true){
 const length=Math.hypot(axis.b[0]-axis.a[0],axis.b[1]-axis.a[1]);
 if(!Number.isFinite(length)||length<=0)return;
 let base:T.Mesh|undefined,road:T.Mesh|undefined;
 for(const mesh of scene.children){
  if(!(mesh instanceof T.Mesh)||!(mesh.material instanceof T.MeshStandardMaterial))continue;
  const half=mesh.material.name==='MacArthur aged concrete'?13:mesh.material.name==='Island asphalt'?10:0;
  if(!half||mesh.type!=='Mesh'||mesh.position.lengthSq()||mesh.quaternion.w!==1||
     mesh.scale.x!==1||mesh.scale.y!==1||mesh.scale.z!==1)continue;
  const g=mesh.geometry,route=g.getAttribute('routeCoord');
  if(!route||route.itemSize!==2||route.count!==302||g.getAttribute('position')?.count!==302||
     g.index?.count!==900||g.groups.length)continue;
  let matched=true;
  for(let i=0;i<302;i++){
   if(route.getX(i)!==(i%2?half:-half)||!(Math.abs(route.getY(i)-Math.floor(i/2)*length/150)<.001)){
    matched=false;break;
   }
  }
  if(!matched)continue;
  if(half===13){if(base)return;base=mesh;}
  else{if(road)return;road=mesh;}
 }
 if(base&&road)installMacArthurDeckDepth(owner,scene,base,road,axis,mainlandDepth,coverEnabled);
}

function plain(m:T.MeshStandardMaterial){
 return m.visible&&m.colorWrite&&m.depthWrite&&m.depthTest&&m.depthFunc===T.LessEqualDepth&&
  m.side===T.FrontSide&&!m.transparent&&!m.wireframe&&!m.polygonOffset&&!m.stencilWrite&&
  !m.alphaTest&&!m.alphaHash&&!m.alphaToCoverage&&!m.displacementMap&&!m.clippingPlanes?.length&&
  (m.blending===T.NormalBlending||m.blending===T.NoBlending);
}

/** The 20 m asphalt strip covers the middle of the 26 m concrete deck.
 * Use its own vertex program and depth before shading concrete. The original
 * LEQUAL colour passes still run in order, including at shared depth values. */
export function installMacArthurDeckDepth(owner:T.WebGLRenderer,scene:T.Scene,base:T.Mesh,road:T.Mesh,axis:Axis,mainlandDepth=false,coverEnabled=()=>true){
 if(T.REVISION!=='185')return;
 const concrete=base.material,asphalt=road.material,bg=base.geometry,rg=road.geometry;
 if(!(asphalt instanceof T.MeshStandardMaterial)||!(concrete instanceof T.MeshStandardMaterial)||
    concrete===asphalt||base.parent!==scene||road.parent!==scene||base.onBeforeRender!==T.Object3D.prototype.onBeforeRender)return;
 const [x,z]=axis.a,dx=axis.b[0]-x,dz=axis.b[1]-z,length=Math.hypot(dx,dz);
 if(!(length>0))return;
 const depth={value:false};
 function addDepthBranch(m:T.MeshStandardMaterial){
  const old=m.onBeforeCompile,key=m.customProgramCacheKey();
  const compile:typeof old=function(shader,renderer){
   old.call(m,shader,renderer);
   shader.uniforms.belleDeckDepth=depth;
   shader.fragmentShader='uniform bool belleDeckDepth;\n'+shader.fragmentShader.replace(
    /void\s+main\s*\(\s*\)\s*\{/,main=>main+'\n if(belleDeckDepth){gl_FragColor=vec4(0.);return;}\n');
  };
  m.onBeforeCompile=compile;
  m.customProgramCacheKey=()=>key+'-macarthur-deck-depth-v1';
  m.needsUpdate=true;
  return compile;
 }
 const audited=mainlandDepth&&hasAsphaltFinish(asphalt.onBeforeCompile)&&
  sameStillAtmosphere(asphalt.onBeforeCompile,concrete.onBeforeCompile)&&asphalt.customProgramCacheKey()===bridgeRoadKey;
 const compile=addDepthBranch(asphalt);
 // The bridge and the mainland share a finish name but may have distinct
 // weather and texture hooks. Keep the vertex and fragment program of each.
 function joined(name:string,finishName:string){
  const surface=scene.getObjectByName(name);
  if(!(surface instanceof T.Mesh)||surface.type!=='Mesh'||surface.parent!==scene)return;
  const finish=surface.material;
  if(!(finish instanceof T.MeshStandardMaterial)||finish.name!==finishName||finish===concrete||!plain(finish))return;
  return {surface,finish,name,compile:finish===asphalt?compile:addDepthBranch(finish)};
 }
 const masonry=mainlandDepth?bindMasonry(owner,scene,base,axis):undefined;
 const cover=masonry&&audited?roadCover(owner,scene,road,axis,plain):undefined;
 const viewBefore=new T.Matrix4(),projectionBefore=new T.Matrix4(),previousViewport=new T.Vector4(),currentViewport=new T.Vector4();
 const street=mainlandDepth?joined('Joined island pavement · asphalt','Island asphalt'):undefined;
 // r185 keeps a separate queue for nested render calls. Never use the
 // top-level queue to infer which meshes a secondary camera can see.
 const draw=owner.render;
 let level=0,view:T.Camera|undefined;
 owner.render=function(root,camera){
  masonry?.reset();
  if(++level===1&&root===scene)view=camera;
  try{draw.call(owner,root,camera);}
  finally{masonry?.reset();if(--level===0)view=undefined;}
 };
 const eye=new T.Vector3();
 base.onBeforeRender=function(renderer,world,camera,geometry,material,group){
  if(level!==1||renderer!==owner||camera!==view||world!==scene||geometry!==bg||material!==concrete||group||depth.value||scene.overrideMaterial||
    !(camera instanceof T.PerspectiveCamera)||camera instanceof T.ArrayCamera||renderer.xr.isPresenting||
    renderer.getRenderTarget()||renderer.clippingPlanes.length)return;
  eye.setFromMatrixPosition(camera.matrixWorld);
  const u=eye.x-x,v=eye.z-z,t=(u*dx+v*dz)/(length*length);
  const cross=Math.abs(u*dz-v*dx);
  const approach=street&&t<=0&&t*length> -240&&cross<30*length&&eye.y>2&&eye.y<22;
  if(!approach&&!(t>0&&t<1&&cross<10*length&&eye.y<22&&eye.y>6.06+4*Math.sin(Math.PI*t)))return;
  if(base.material!==concrete||road.material!==asphalt||base.geometry!==bg||road.geometry!==rg||
    base.parent!==scene||road.parent!==scene||!road.visible||!road.layers.test(camera.layers)||
    !plain(asphalt)||!plain(concrete)||asphalt.onBeforeCompile!==compile||
    road.onBeforeRender!==T.Object3D.prototype.onBeforeRender||asphalt.onBeforeRender!==T.Material.prototype.onBeforeRender||
    concrete.onBeforeRender!==T.Material.prototype.onBeforeRender||base.onAfterRender!==T.Object3D.prototype.onAfterRender||
    rg.drawRange.start!==0||rg.drawRange.count!==Infinity||bg.drawRange.start!==0||bg.drawRange.count!==Infinity)return;
  // Only replay a queued, ungrouped pair. Distinct neighbouring materials
  // make Three refresh the uniform for both asphalt draws.
  const {opaque}=renderer.renderLists.get(scene,0);
  const a=opaque[1],b=opaque[2];
  if(!b||opaque[0].material===asphalt||a.object!==base||b.object!==road||a.group||b.group||
     a.geometry!==bg||b.geometry!==rg||a.material!==concrete||b.material!==asphalt)return;
  // Use the same queued finish, vertex program and colour range for
  // each replay. The deck concrete separates these from any colour draw.
  function replay(surface:T.Mesh,finish:T.MeshStandardMaterial){
   const g=surface.geometry;
   try{
    if(g.drawRange.count===0)return;
    surface.modelViewMatrix.multiplyMatrices(camera.matrixWorldInverse,surface.matrixWorld);
    surface.normalMatrix.getNormalMatrix(surface.modelViewMatrix);
    depth.value=true;finish.colorWrite=false;
    renderer.renderBufferDirect(camera,scene,g,finish,surface,null!);
   }finally{
    finish.colorWrite=true;depth.value=false;
    if(approach)g.setDrawRange(0,Infinity);
   }
  }
  if(!approach){
   const full=cover&&coverEnabled()&&!renderer.getScissorTest(),info=renderer.info?.render;
   if(full){
    viewBefore.copy(camera.matrixWorldInverse);projectionBefore.copy(camera.projectionMatrix);
    renderer.getCurrentViewport(previousViewport);
   }
   const calls=info?.calls,triangles=info?.triangles,frame=info?.frame,epoch=masonry?.epoch;
   replay(road,asphalt);
   if(masonry&&epoch===masonry.epoch&&frame===info.frame){
    const unchanged=full&&info.calls===calls+1&&info.triangles===triangles+300&&
     viewBefore.equals(camera.matrixWorldInverse)&&projectionBefore.equals(camera.projectionMatrix)&&
     road.modelViewMatrix.equals(viewBefore)&&previousViewport.equals(renderer.getCurrentViewport(currentViewport));
    masonry.arm(camera,unchanged?cover:undefined);
   }
   return;
  }
  function pavement({surface,finish,name,compile}:NonNullable<typeof street>){
   if(surface.name!==name||surface.parent!==scene||!surface.visible||!surface.layers.test(camera.layers)||
      surface.morphTargetInfluences||surface.material!==finish||!plain(finish)||finish.onBeforeCompile!==compile||
      finish.onBeforeRender!==T.Material.prototype.onBeforeRender||opaque[0].material===finish)return false;
   const item=opaque.find(entry=>entry.object===surface);
   if(!item||item.group||item.material!==finish||item.geometry!==surface.geometry||
      !selectPavementDepth(surface,camera,true))return false;
   replay(surface,finish);
   return true;
  }
  if(street)pavement(street);
 };
}
