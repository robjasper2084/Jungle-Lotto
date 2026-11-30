import * as T from 'three';
import {cacheStaticLocalTransform} from './staticLocalTransform.ts';
import {NatureSpatialIndex} from './natureSpatialIndex.ts';
import {prepareColoredDetailPool} from './sceneWarmup.ts';
import {SHORE_BUDGETS,environmentQuality,type EnvironmentQuality} from './environmentDetail.ts';
import {TreeInstanceVisibility} from './farTreeVisibility.ts';

export type ShoreInstance={x:number;y:number;z:number;yaw:number;sx:number;sy:number;sz:number;color:number};
type RockTile={mesh:T.InstancedMesh;bounds:T.Box2;visibility?:TreeInstanceVisibility};
type ShoreDetailGeometry=T.Sphere|{near:T.BufferGeometry;distant:T.BufferGeometry;viewBound?:T.Sphere}|Partial<Record<EnvironmentQuality,T.BufferGeometry>>;
const rockTileSize=110;
const rockDetailTileSize=rockTileSize/3;

/** Shared low-poly blades: opaque geometry, with neither alpha cards nor wind. */
export function bankGrassGeometry(){
 const vertices:number[]=[];
 for(let i=0;i<7;i++){
  const a=i*2.4,r=.1+(i%3)*.045,x=Math.cos(a)*r,z=Math.sin(a)*r,h=.65+(i%4)*.1;
  vertices.push(x-.022,0,z,x+.022,0,z,x*1.8,h,z*1.8);
 }
 const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3));geometry.computeVertexNormals();return geometry;
}

/** Nearby pooled detail fades over the outer third of its viewing range. High
 * rock tiles keep a static instance buffer and can be culled per render camera. */
export function createShoreDetailPool(scene:T.Scene,geometry:T.BufferGeometry,material:T.MeshStandardMaterial,instances:readonly ShoreInstance[],kind:'rocks'|'plants',name:string,detail?:ShoreDetailGeometry){
 const tileDetail=detail&&'near' in detail?detail:undefined;
 const geometryByQuality=detail&&!(detail instanceof T.Sphere)&&!('near' in detail)?detail:undefined;
 const viewBound=detail instanceof T.Sphere?detail:tileDetail?.viewBound;
 const tileHigh=!!tileDetail;
 const viewer={value:new T.Vector2()},range={value:1},oldCompile=material.onBeforeCompile,oldKey=material.customProgramCacheKey();
 material.onBeforeCompile=(shader,renderer)=>{
  oldCompile(shader,renderer);shader.uniforms.shoreViewer=viewer;shader.uniforms.shoreRange=range;
  shader.vertexShader='uniform vec2 shoreViewer;uniform float shoreRange;\n'+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
   #ifdef USE_INSTANCING
    vec3 shoreCentre=(modelMatrix*instanceMatrix*vec4(0.,0.,0.,1.)).xyz;
    float shoreScale=1.-smoothstep(shoreRange*.68,shoreRange,length(shoreCentre.xz-shoreViewer));
    transformed*=shoreScale;
   #endif
  `);
 };material.customProgramCacheKey=()=>oldKey+'-shore-distance-settle-v1';
 const spatial=new NatureSpatialIndex(instances);
 const capacity=Math.min(instances.length,(tileHigh?SHORE_BUDGETS.automatic:SHORE_BUDGETS.high)[kind]),mesh=new T.InstancedMesh(geometry,material,capacity),dummy=new T.Object3D(),tint=new T.Color();
 if(instances.length)prepareColoredDetailPool(mesh);
 mesh.name=name;mesh.count=0;mesh.visible=false;mesh.frustumCulled=false;mesh.receiveShadow=kind==='rocks';mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);scene.add(mesh);
 const visibility=viewBound?new TreeInstanceVisibility([mesh],undefined,'near',undefined,false,viewBound):undefined;
 if(visibility){
  const before=scene.onBeforeRender;
  scene.onBeforeRender=function(...args){
   before.apply(this,args);
   if(mesh.visible)visibility.render(args[2]);
  };
 }
 function place(target:T.InstancedMesh,item:ShoreInstance,slot:number){
  dummy.position.set(item.x,item.y,item.z);dummy.rotation.set(tileHigh?.25*Math.sin(item.x*.78+item.z):0,item.yaw,tileHigh?.31*Math.sin(item.z*.83-item.x):0,'YXZ');dummy.scale.set(item.sx,item.sy,item.sz);dummy.updateMatrix();
  target.setMatrixAt(slot,dummy.matrix);target.setColorAt(slot,tint.setHex(item.color));
 }
 const tiles:{whole:RockTile;parts:RockTile[];detailRoot?:T.Group}[]=[];
 const tileRoot=new T.Group();
 const visibleTiles=new Set<RockTile>(),tileProjection=new T.Matrix4(),tileFrustum=new T.Frustum(),tileWorldBound=new T.Sphere();
 if(tileDetail&&viewBound){
  const before=scene.onBeforeRender;
  scene.onBeforeRender=function(...args){
   before.apply(this,args);
   const [renderer,,camera]=args;
   const multipleViews=!!renderer.xr?.isPresenting||!!(camera as T.ArrayCamera).isArrayCamera;
   if(!multipleViews)tileFrustum.setFromProjectionMatrix(
    tileProjection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse),T.WebGLCoordinateSystem,camera.reversedDepth,
   );
   // Three already rejects whole tiles. Compact only the tiles crossing the
   // camera frustum, using the shader-expanded bounds of each source stone.
   for(const tile of visibleTiles){
    tileWorldBound.copy(tile.mesh.boundingSphere!).applyMatrix4(tile.mesh.matrixWorld);
    if(multipleViews||tileFrustum.intersectsSphere(tileWorldBound))tile.visibility?.render(camera,multipleViews);
   }
  };
 }
 function cells(items:readonly ShoreInstance[],size:number){
  const result=new Map<string,ShoreInstance[]>();
  for(const item of items){
   const key=Math.floor(item.x/size)+','+Math.floor(item.z/size);
   const cell=result.get(key);
   if(cell)cell.push(item);else result.set(key,[item]);
  }
  return result.values();
 }
 function createTile(cell:ShoreInstance[]):RockTile{
   const tile=new T.InstancedMesh(geometry,material,cell.length);
   tile.name=name+' High';tile.visible=false;tile.receiveShadow=true;
   const bounds=new T.Box2();
   cell.forEach((item,i)=>{
    place(tile,item,i);
    const reach=Math.max(item.sx,item.sy,item.sz)*2;
    bounds.min.set(Math.min(bounds.min.x,item.x-reach),Math.min(bounds.min.y,item.z-reach));
    bounds.max.set(Math.max(bounds.max.x,item.x+reach),Math.max(bounds.max.y,item.z+reach));
   });
   tile.computeBoundingSphere();
   tile.boundingSphere!.radius+=2; // retain the shader-deformed outer faces
   const visibility=viewBound?new TreeInstanceVisibility([tile],undefined,'near',undefined,false,viewBound):undefined;
   visibility?.capture();
   return {mesh:cacheStaticLocalTransform(tile),bounds,visibility};
 }
 function prepareTiles(){
  for(const cell of cells(instances,rockTileSize)){
   const detailCells=[...cells(cell,rockDetailTileSize)];
   const parts=detailCells.length>1?detailCells.map(createTile):[];
   const detailRoot=parts.length?cacheStaticLocalTransform(new T.Group()):undefined;
   if(detailRoot)for(const part of parts)detailRoot.add(part.mesh);
   const whole=createTile(cell);
   tileRoot.add(whole.mesh);
   tiles.push({whole,parts,detailRoot});
  }
 }
 let quality:EnvironmentQuality='automatic',lastX=Infinity,lastZ=Infinity;
 const selected=new Set<number>(),bufferedSlots:number[]=[];
 const stats={total:instances.length,visible:0,limit:0,range:0,maxDraws:1};
 const nearest=({bounds:{min,max}}:RockTile,x:number,z:number)=>
  Math.hypot(Math.max(min.x-x,0,x-max.x),Math.max(min.y-z,0,z-max.y));
 function budget(){
  mesh.geometry=geometryByQuality?.[quality]??geometry;
  const b=SHORE_BUDGETS[quality];
  stats.limit=quality==='high'&&tileHigh?instances.length:b[kind];
  stats.range=kind==='rocks'?b.rockRange:b.plantRange;
  range.value=stats.range;
 }
 budget();
 return {stats,
  setQuality(value:string){
   quality=environmentQuality(value);budget();lastX=Infinity;
   if(tileHigh&&quality==='high'){
    if(!tiles.length)prepareTiles();
    if(!tileRoot.parent)scene.add(tileRoot);
    stats.maxDraws=Math.max(1,tiles.reduce((count,{parts})=>count+Math.max(1,parts.length),0));
   }else{
    tileRoot.removeFromParent();
    visibleTiles.clear();
    stats.maxDraws=1;
   }
  },
  update(x:number,z:number){
   viewer.value.set(x,z);
   if(Math.hypot(x-lastX,z-lastZ)<8)return;
   lastX=x;lastZ=z;
   if(tileDetail&&quality==='high'){
    mesh.visible=false;stats.visible=0;visibleTiles.clear();
    for(const {whole,parts,detailRoot} of tiles){
     const distance=nearest(whole,x,z);
     // Keep one draw for a distant tile. Split nearby tiles so a small part
     // of a thin bank cannot promote its whole 110 m span to the 320-face mesh.
     // Each threshold has room for eight metres of travel before the next update.
     const detailed=distance<64&&!!detailRoot;
     whole.mesh.visible=!detailed&&distance<stats.range+8;
     if(whole.mesh.visible){
      if(!whole.mesh.parent)tileRoot.add(whole.mesh);
      whole.mesh.geometry=distance<64?tileDetail.near:distance>=220?tileDetail.distant:geometry;
      if(whole.visibility)visibleTiles.add(whole);
      stats.visible+=whole.mesh.instanceMatrix.count;
     }else if(whole.mesh.parent)whole.mesh.removeFromParent();
     if(!detailRoot)continue;
     if(!detailed){detailRoot.removeFromParent();continue;}
     if(!detailRoot.parent)tileRoot.add(detailRoot);
     for(const part of parts){
      part.mesh.visible=true;
      part.mesh.geometry=nearest(part,x,z)<64?tileDetail.near:geometry;
      if(part.visibility)visibleTiles.add(part);
      stats.visible+=part.mesh.instanceMatrix.count;
     }
    }
    return;
   }
   // Keep a fully faded guard band, plus a small preference for existing
   // selections, so crossing a pool boundary does not flicker nearby details.
   const candidates:{index:number;score:number}[]=[];
   spatial.visitWithin(x,z,stats.range+20,(index,d)=>{
    candidates.push({index,score:Math.sqrt(d)-(selected.has(index)?12:0)});
   });
   if(candidates.length>stats.limit){
    candidates.sort((a,b)=>a.score-b.score||a.index-b.index);
    candidates.length=stats.limit;
   }
   // A camera-compacted mesh can keep its current GPU buffers while the
   // source selection is identical. Rebuild from all source slots on change.
   if(visibility&&mesh.visible&&stats.visible===candidates.length&&candidates.every(({index},slot)=>index===bufferedSlots[slot]))return;
   selected.clear();mesh.count=candidates.length;mesh.visible=mesh.count>0;stats.visible=mesh.count;
   let buffersChanged=false;
   candidates.forEach(({index},slot)=>{
    selected.add(index);
    // The source placements are static, so a reused slot still holds the same transform and tint.
    if(!visibility&&bufferedSlots[slot]===index)return;
    bufferedSlots[slot]=index;
    buffersChanged=true;
    place(mesh,instances[index],slot);
   });
   if(buffersChanged){
    mesh.instanceMatrix.needsUpdate=true;
    if(mesh.instanceColor){mesh.instanceColor.setUsage(T.DynamicDrawUsage);mesh.instanceColor.needsUpdate=true;}
   }
   visibility?.capture(bufferedSlots);
  }
 };
}
