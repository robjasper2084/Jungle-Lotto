import * as T from 'three';
import {cacheStaticLocalTransform} from './staticLocalTransform.ts';
import {uploadChangedPlacements,uploadInstancePrefix} from './instanceUpload.ts';
import {NatureSpatialIndex} from './natureSpatialIndex.ts';
import {prepareColoredDetailPool} from './sceneWarmup.ts';
import {SHORE_BUDGETS,environmentQuality,type EnvironmentQuality} from './environmentDetail.ts';
import {TreeCameraVisibility,TreeInstanceVisibility} from './farTreeVisibility.ts';

export type ShoreInstance={x:number;y:number;z:number;yaw:number;sx:number;sy:number;sz:number;color:number};
type RockTile={mesh:T.InstancedMesh;bounds:T.Box2;visibility?:TreeInstanceVisibility};
type RockDrawSource={mesh:T.InstancedMesh;count:number;matrixVersion:number;colorVersion:number};
type RockDraw={mesh?:T.InstancedMesh;previous:RockDrawSource[];sources:RockDrawSource[]};

function markChangedRockRun(attribute:T.BufferAttribute,start:number,end:number){
 if(end<=start)return;
 // Preserve writes queued by another view before a context has uploaded them.
 for(const pending of attribute.updateRanges){
  start=Math.min(start,pending.start);
  end=Math.max(end,pending.start+pending.count);
 }
 attribute.clearUpdateRanges();
 attribute.addUpdateRange(start,end-start);
 attribute.needsUpdate=true;
}

function updateRockDraw(root:T.Group,geometry:T.BufferGeometry,material:T.MeshStandardMaterial,name:string,draw:RockDraw){
 const {sources,previous}=draw;
 const count=sources.reduce((sum,source)=>sum+source.count,0);
 if(!draw.mesh||draw.mesh.instanceMatrix.count<count){
  if(draw.mesh){draw.mesh.removeFromParent();draw.mesh.dispose();}
  const capacity=2**Math.ceil(Math.log2(count));
  const mesh=draw.mesh=new T.InstancedMesh(geometry,material,capacity);
  mesh.name=name+' Combined';
  mesh.frustumCulled=false;
  mesh.receiveShadow=true;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  prepareColoredDetailPool(mesh);
  mesh.instanceColor!.setUsage(T.DynamicDrawUsage);
  mesh.raycast=()=>{};
  root.add(cacheStaticLocalTransform(mesh));
  previous.length=0;
 }
 const mesh=draw.mesh;
 if(previous.length!==sources.length||sources.some((source,i)=>{
  const old=previous[i];
  return source.mesh!==old.mesh||source.count!==old.count||source.matrixVersion!==old.matrixVersion||source.colorVersion!==old.colorVersion;
 })){
  // Three only uploads the live prefix. Preserve each source's existing slot
  // order and leave the destination data untouched when a run is unchanged.
  const matrices=mesh.instanceMatrix,colors=mesh.instanceColor!;
  let offset=0,previousOffset=0;
  let matrixFirst=Infinity,matrixEnd=0,colorFirst=Infinity,colorEnd=0;
  for(let i=0;i<sources.length;i++){
   const source=sources[i],old=previous[i];
   const end=offset+source.count;
   const sameSlots=offset===previousOffset&&source.mesh===old?.mesh;
   if(!sameSlots||source.count>old.count||source.matrixVersion!==old.matrixVersion){
    matrices.array.set(source.mesh.instanceMatrix.array.subarray(0,source.count*16),offset*16);
    matrixFirst=Math.min(matrixFirst,offset*16);matrixEnd=end*16;
   }
   if(!sameSlots||source.count>old.count||source.colorVersion!==old.colorVersion){
    colors.array.set(source.mesh.instanceColor!.array.subarray(0,source.count*3),offset*3);
    colorFirst=Math.min(colorFirst,offset*3);colorEnd=end*3;
   }
   offset=end;
   previousOffset+=old?.count??0;
  }
  markChangedRockRun(matrices,matrixFirst,matrixEnd);
  markChangedRockRun(colors,colorFirst,colorEnd);
  draw.previous=sources.slice();
 }
 mesh.count=count;
 mesh.visible=true;
}

function insideRockView(frustum:T.Frustum,sphere:T.Sphere){
 if(!Number.isFinite(sphere.radius)||sphere.radius<0)return false;
 for(const plane of frustum.planes){
  if(!(plane.distanceToPoint(sphere.center)>sphere.radius))return false;
 }
 return true;
}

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
export function createShoreDetailPool(scene:T.Scene,geometry:T.BufferGeometry,material:T.MeshStandardMaterial,instances:readonly ShoreInstance[],kind:'rocks'|'plants',name:string,detail?:T.Sphere|{near:T.BufferGeometry;distant:T.BufferGeometry;viewBound?:T.Sphere}){
 const tileDetail=detail instanceof T.Sphere?undefined:detail;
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
 const rockCameraVisibility=new TreeCameraVisibility();
 const rockDraws=new Map<T.BufferGeometry,RockDraw>(),identity=new T.Matrix4(),hiddenTiles:T.InstancedMesh[]=[];
 function restoreRockTiles(){
  for(const tile of hiddenTiles)tile.visible=true;
  hiddenTiles.length=0;
  for(const {mesh} of rockDraws.values())if(mesh)mesh.visible=false;
 }
 if(tileDetail&&viewBound){
  const before=scene.onBeforeRender,after=scene.onAfterRender;
  scene.onAfterRender=function(...args){restoreRockTiles();after.apply(this,args);};
  scene.onBeforeRender=function(...args){
   restoreRockTiles();
   before.apply(this,args);
   const [renderer,,camera]=args;
   const multipleViews=!!renderer.xr?.isPresenting||!!(camera as T.ArrayCamera).isArrayCamera;
   if(!multipleViews)tileFrustum.setFromProjectionMatrix(
    tileProjection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse),T.WebGLCoordinateSystem,camera.reversedDepth,
   );
   // Three already rejects whole tiles. Compact only the tiles crossing the
   // camera frustum, using the shader-expanded bounds of each source stone.
   // Batch the original color draws after tile and instance culling. Keep the
   // source meshes for picking and for render paths with different cameras.
   const combine=!multipleViews&&renderer.getRenderTarget?.()===null&&scene.overrideMaterial===null&&
    renderer.shadowMap.type===T.PCFShadowMap&&(camera as T.PerspectiveCamera).isPerspectiveCamera&&camera.layers.mask===1&&
    material.depthTest&&material.depthWrite&&!material.transparent&&tileRoot.matrixWorld.equals(identity);
   if(combine)for(const group of rockDraws.values())group.sources.length=0;
   const cameraView=rockCameraVisibility.read(camera);
   for(const tile of visibleTiles){
    const source=tile.mesh;
    tileWorldBound.copy(source.boundingSphere!).applyMatrix4(source.matrixWorld);
    if(!multipleViews&&!tileFrustum.intersectsSphere(tileWorldBound))continue;
    // The captured sphere contains every stone, including shader deformation.
    // An already complete, untransformed tile strictly inside this view needs
    // neither compaction nor a new scan. Always restore a clipped prefix first.
    if(multipleViews||!cameraView.canCull||source.count!==source.instanceMatrix.count||
       !source.matrixWorld.equals(identity)||!insideRockView(tileFrustum,tileWorldBound)){
     tile.visibility?.render(camera,multipleViews,cameraView);
    }
    if(!combine||!source.visible||source.material!==material||source.layers.mask!==1||
       source.castShadow||!source.matrixWorld.equals(identity)||!source.instanceColor)continue;
    // Camera compaction can leave a visible node with zero instances. Three
    // prepares its buffers and vertex array before the zero-count color draw.
    // Keep it out of this view and restore the original picking state afterward.
    if(source.count===0){
     source.visible=false;
     hiddenTiles.push(source);
     continue;
    }
    let group=rockDraws.get(source.geometry);
    if(!group){group={previous:[],sources:[]};rockDraws.set(source.geometry,group);}
    group.sources.push({mesh:source,count:source.count,matrixVersion:source.instanceMatrix.version,colorVersion:source.instanceColor.version});
   }
   if(combine)for(const [rockGeometry,group] of rockDraws){
    if(group.sources.length<2)continue;
    updateRockDraw(tileRoot,rockGeometry,material,name+' High',group);
    for(const {mesh} of group.sources){mesh.visible=false;hiddenTiles.push(mesh);}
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
 function createTile(cell:ShoreInstance[],original?:{mesh:T.InstancedMesh;slots:Map<ShoreInstance,number>}):RockTile{
   const tile=new T.InstancedMesh(geometry,material,cell.length);
   tile.name=name+' High';tile.visible=false;tile.receiveShadow=true;
   const bounds=new T.Box2();
   cell.forEach((item,i)=>{
    if(original){
     const from=original.slots.get(item)!;
     tile.instanceMatrix.array.set(original.mesh.instanceMatrix.array.subarray(from*16,from*16+16),i*16);
     if(!tile.instanceColor)tile.setColorAt(0,tint);
     tile.instanceColor!.array.set(original.mesh.instanceColor!.array.subarray(from*3,from*3+3),i*3);
    }else place(tile,item,i);
    const reach=Math.max(item.sx,item.sy,item.sz)*2;
    bounds.min.set(Math.min(bounds.min.x,item.x-reach),Math.min(bounds.min.y,item.z-reach));
    bounds.max.set(Math.max(bounds.max.x,item.x+reach),Math.max(bounds.max.y,item.z+reach));
   });
   const visibility=viewBound?new TreeInstanceVisibility([tile],undefined,'near',undefined,false,viewBound):undefined;
   // Capture already computes the full picking sphere over the selected
   // sources. Keep the original fallback when the streams cannot be captured.
   visibility?.capture();
   if(!tile.boundingSphere){tile.computeBoundingSphere();tile.boundingSphere!.radius+=2;}
   return {mesh:cacheStaticLocalTransform(tile),bounds,visibility};
 }
 function prepareTiles(){
  for(const cell of cells(instances,rockTileSize)){
   const detailCells=[...cells(cell,rockDetailTileSize)];
   // Near and whole tiles contain the same immutable source rows. Compose
   // the rotation, scale and linear color once, before any view compacts them.
   const whole=createTile(cell);
   const original=detailCells.length>1?{mesh:whole.mesh,slots:new Map(cell.map((stone,i)=>[stone,i]))}:undefined;
   const parts=original?detailCells.map(subset=>createTile(subset,original)):[];
   const detailRoot=parts.length?cacheStaticLocalTransform(new T.Group()):undefined;
   if(detailRoot)for(const part of parts)detailRoot.add(part.mesh);
   tileRoot.add(whole.mesh);
   tiles.push({whole,parts,detailRoot});
  }
 }
 let quality:EnvironmentQuality='automatic',lastX=Infinity,lastZ=Infinity;
 const selected=new Set<number>(),bufferedSlots:number[]=[];
 const stats={total:instances.length,visible:0,limit:0,range:0,maxDraws:1};
 const nearest=({bounds:{min,max}}:RockTile,x:number,z:number)=>
  Math.hypot(Math.max(min.x-x,0,x-max.x),Math.max(min.y-z,0,z-max.y));
 function budget(){const b=SHORE_BUDGETS[quality];stats.limit=quality==='high'&&tileHigh?instances.length:b[kind];stats.range=kind==='rocks'?b.rockRange:b.plantRange;range.value=stats.range;}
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
   let firstChanged=candidates.length,endChanged=0;
   candidates.forEach(({index},slot)=>{
    selected.add(index);
    // The source placements are static, so a reused slot still holds the same transform and tint.
    if(!visibility&&bufferedSlots[slot]===index)return;
    bufferedSlots[slot]=index;
    firstChanged=Math.min(firstChanged,slot);endChanged=slot+1;
    place(mesh,instances[index],slot);
   });
   uploadChangedPlacements(mesh,firstChanged,endChanged);
   visibility?.capture(bufferedSlots);
  }
 };
}
