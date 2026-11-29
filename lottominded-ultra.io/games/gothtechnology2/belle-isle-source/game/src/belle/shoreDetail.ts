import * as T from 'three';
import {cacheStaticLocalTransform} from './staticLocalTransform.ts';
import {NatureSpatialIndex} from './natureSpatialIndex.ts';
import {prepareColoredDetailPool} from './sceneWarmup.ts';
import {SHORE_BUDGETS,environmentQuality,type EnvironmentQuality} from './environmentDetail.ts';

export type ShoreInstance={x:number;y:number;z:number;yaw:number;sx:number;sy:number;sz:number;color:number};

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
export function createShoreDetailPool(scene:T.Scene,geometry:T.BufferGeometry,material:T.MeshStandardMaterial,instances:readonly ShoreInstance[],kind:'rocks'|'plants',name:string,tileDetail?:{near:T.BufferGeometry;distant:T.BufferGeometry}){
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
 function place(target:T.InstancedMesh,item:ShoreInstance,slot:number){
  dummy.position.set(item.x,item.y,item.z);dummy.rotation.set(tileHigh?.25*Math.sin(item.x*.78+item.z):0,item.yaw,tileHigh?.31*Math.sin(item.z*.83-item.x):0,'YXZ');dummy.scale.set(item.sx,item.sy,item.sz);dummy.updateMatrix();
  target.setMatrixAt(slot,dummy.matrix);target.setColorAt(slot,tint.setHex(item.color));
 }
 const tiles:{mesh:T.InstancedMesh;minX:number;maxX:number;minZ:number;maxZ:number}[]=[];
 if(tileHigh){
  const cells=new Map<string,ShoreInstance[]>();
  for(const item of instances){
   const key=Math.floor(item.x/110)+','+Math.floor(item.z/110);
   const cell=cells.get(key);
   if(cell)cell.push(item);else cells.set(key,[item]);
  }
  for(const cell of cells.values()){
   const tile=new T.InstancedMesh(geometry,material,cell.length);
   tile.name=name+' High';tile.visible=false;tile.receiveShadow=true;
   let minX=Infinity,maxX=-Infinity,minZ=Infinity,maxZ=-Infinity;
   cell.forEach((item,i)=>{
    place(tile,item,i);
    const reach=Math.max(item.sx,item.sy,item.sz)*2;
    minX=Math.min(minX,item.x-reach);maxX=Math.max(maxX,item.x+reach);
    minZ=Math.min(minZ,item.z-reach);maxZ=Math.max(maxZ,item.z+reach);
   });
   tile.computeBoundingSphere();
   tile.boundingSphere!.radius+=2; // retain the shader-deformed outer faces
   scene.add(cacheStaticLocalTransform(tile));tiles.push({mesh:tile,minX,maxX,minZ,maxZ});
  }
 }
 let quality:EnvironmentQuality='automatic',lastX=Infinity,lastZ=Infinity;
 const selected=new Set<number>(),bufferedSlots:number[]=[];
 const stats={total:instances.length,visible:0,limit:0,range:0,maxDraws:Math.max(1,tiles.length)};
 function budget(){const b=SHORE_BUDGETS[quality];stats.limit=quality==='high'&&tileHigh?instances.length:b[kind];stats.range=kind==='rocks'?b.rockRange:b.plantRange;range.value=stats.range;}
 budget();
 return {stats,
  setQuality(value:string){quality=environmentQuality(value);budget();lastX=Infinity;if(quality!=='high')for(const tile of tiles)tile.mesh.visible=false;},
  update(x:number,z:number){
   viewer.value.set(x,z);
   if(Math.hypot(x-lastX,z-lastZ)<8)return;
   lastX=x;lastZ=z;
   if(tileDetail&&quality==='high'){
    mesh.visible=false;stats.visible=0;
    for(const {mesh:tile,minX,maxX,minZ,maxZ} of tiles){
     const {center,radius}=tile.boundingSphere!;
     const distance=Math.hypot(x-center.x,z-center.z);
     tile.visible=distance<stats.range+radius+8;
     if(!tile.visible)continue;
     // Thin banks occupy only part of a tile. Choose detail from the closest
     // edge of the rocks, leaving eight metres for the next viewer update.
     const nearest=Math.hypot(Math.max(minX-x,0,x-maxX),Math.max(minZ-z,0,z-maxZ));
     tile.geometry=nearest<64?tileDetail.near:nearest>=220?tileDetail.distant:geometry;
     stats.visible+=tile.count;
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
   selected.clear();mesh.count=candidates.length;mesh.visible=mesh.count>0;stats.visible=mesh.count;
   let buffersChanged=false;
   candidates.forEach(({index},slot)=>{
    selected.add(index);
    // Unchanged static placements keep their existing transform and tint.
    if(bufferedSlots[slot]===index)return;
    bufferedSlots[slot]=index;
    buffersChanged=true;
    place(mesh,instances[index],slot);
   });
   if(buffersChanged){
    mesh.instanceMatrix.needsUpdate=true;
    if(mesh.instanceColor){mesh.instanceColor.setUsage(T.DynamicDrawUsage);mesh.instanceColor.needsUpdate=true;}
   }
  }
 };
}
