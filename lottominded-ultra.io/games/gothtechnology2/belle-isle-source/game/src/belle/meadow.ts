import {REFERENCE_STYLE} from './sunsetReferencePolicy.ts';
import * as T from 'three';
import {trimOffscreenInstanceRows,type InstanceRow} from './instanceRowCulling.ts';
import {loadStartupBytes} from './startupAssets.ts';
import {cacheStaticLocalTransform} from './staticLocalTransform.ts';
import {meadowBudget,meadowRandom,type MeadowCell,type MeadowPlan} from './meadowPlan.ts';

const meadowTiles=new WeakSet<T.InstancedMesh>();

/** On the last covered desktop view, let Three allocate the spare tiles'
 * matrix, colour and wind buffers. r185 uploads before the draw and skips
 * drawElementsInstanced when count is zero. Keep all live tiles as-is. */
export function stageSpareMeadowBuffers(scene:T.Scene){
 const spare:T.InstancedMesh[]=[];
 const restore=()=>{for(const mesh of spare){mesh.visible=false;mesh.frustumCulled=true;}};
 try{
  for(const mesh of scene.children){
   if(!(mesh instanceof T.InstancedMesh)||!meadowTiles.has(mesh)||mesh.visible||
      mesh.count!==0||!mesh.frustumCulled||mesh.children.length||mesh.castShadow)continue;
   spare.push(mesh);
   mesh.frustumCulled=false;mesh.visible=true;
  }
  return restore;
 }catch(error){restore();throw error;}
}

export function withSpareMeadowBuffers(scene:T.Scene,draw:()=>void){
 const restore=stageSpareMeadowBuffers(scene);
 try{draw();}finally{restore();}
}

const tabletFlightMeadow={tufts:3400,radius:33};

function seedMeadowCell([cx,cz,ground,zone]:MeadowCell,size:number,dummy:T.Object3D,color:T.Color){
 const count=zone===2?70:zone===0?96:124;
 const points=new Float64Array(count*2),matrices=new Float32Array(count*16),colors=new Float32Array(count*3),windPhases=new Float32Array(count*4);
 for(let i=0;i<count;i++){
  const px=(cx+meadowRandom(cx,cz,i*5)-.5)*size,pz=(cz+meadowRandom(cx,cz,i*5+1)-.5)*size;
  const patch=.5+.5*Math.sin(px*.15+Math.cos(pz*.13));
  const heightSeed=meadowRandom(cx,cz,i*5+2);
  const h=zone===0?.13+heightSeed*.25:zone===2?.22+heightSeed*.34:.28+heightSeed*.50;
  dummy.position.set(px,ground-.018,pz);dummy.rotation.set(0,meadowRandom(cx,cz,i*5+3)*Math.PI*2,0);
  dummy.scale.set(.85+patch*.45,h*(.78+patch*.22)*(REFERENCE_STYLE?(zone===2?.80:.45+patch*.20):1),.85+patch*.45);
  dummy.updateMatrix();dummy.matrix.toArray(matrices,i*16);
  const x=matrices[i*16+12],z=matrices[i*16+14];
  const gust=x*.17+z*.11,ripple=z*.43;
  windPhases[i*4]=Math.sin(gust);windPhases[i*4+1]=Math.cos(gust);
  windPhases[i*4+2]=Math.sin(ripple);windPhases[i*4+3]=Math.cos(ripple);
  color.setHSL(.20+meadowRandom(cx,cz,i*5+4)*.035,.18+patch*.13,.61+heightSeed*.22).toArray(colors,i*3);
  points[i*2]=px;points[i*2+1]=pz;
 }
 // Two extra metres cover every curved blade tip, wind and rider displacement.
 const half=size*.5+2;
 const box=new T.Box3(new T.Vector3(cx*size-half,ground-1,cz*size-half),new T.Vector3(cx*size+half,ground+1,cz*size+half));
 return {count,points,matrices,colors,windPhases,box};
}

function uploadMeadowRange(attribute:T.InstancedBufferAttribute,first:number,end:number){
 let start=first*attribute.itemSize,limit=end*attribute.itemSize;
 for(const pending of attribute.updateRanges){start=Math.min(start,pending.start);limit=Math.max(limit,pending.start+pending.count);}
 attribute.clearUpdateRanges();attribute.addUpdateRange(start,limit-start);attribute.needsUpdate=true;
}

/** Stream a fixed pool of real blade geometry around the rider; no runtime map scans. */
export async function addMeadow(scene:T.Scene){
 const bytes=await loadStartupBytes('./belle/nature/meadow.json');
 const plan=JSON.parse(new TextDecoder().decode(bytes)) as MeadowPlan,cells=new Map(plan.cells.map(c=>[c[0]*65536+c[1],c]));
 const positions:number[]=[],normals:number[]=[],colors:number[]=[],indices:number[]=[],distantIndices:number[]=[];
 // Narrow curved ribbons, with varied bends and visible grass tips instead of flat cards.
 for(let blade=0;blade<14;blade++){
  const angle=meadowRandom(blade,17)*Math.PI*2,reach=meadowRandom(blade,31)*.42;
  const x=Math.sin(angle)*reach,z=Math.cos(angle)*reach,h=.65+meadowRandom(blade,42)*.35;
  const width=.016+meadowRandom(blade,54)*.024,bend=.08+meadowRandom(blade,69)*.16,base=positions.length/3;
  for(let level=0;level<3;level++){
   const t=level*.5,w=width*(1-t*.94),curve=bend*t*t;
   for(const side of [-1,1]){positions.push(x+Math.sin(angle)*curve+Math.cos(angle)*w*side,h*t,z+Math.cos(angle)*curve-Math.sin(angle)*w*side);normals.push(Math.sin(angle)*.28,.92,Math.cos(angle)*.28);const shade=.44+t*.56;colors.push(shade*.85,shade,shade*.63);}
  }
  indices.push(base,base+2,base+1,base+1,base+2,base+3,base+2,base+4,base+3,base+3,base+4,base+5);
  distantIndices.push(...indices.slice(-12,-3));
 }
 const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));geometry.setAttribute('normal',new T.Float32BufferAttribute(normals,3));geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));geometry.setIndex([...indices,...distantIndices]);geometry.setDrawRange(0,indices.length);
 const material=new T.MeshStandardMaterial({name:'Meadow grass blades',color:0x9aa879,vertexColors:true,roughness:.94,side:T.DoubleSide});
 const wind={value:new T.Vector4()},rider={value:new T.Vector3()},range={value:38};
 material.onBeforeCompile=shader=>{
  Object.assign(shader.uniforms,{meadowWindTime:wind,meadowRider:rider,meadowRange:range});
  // Both faces use the upward blade normal: card backs must not turn black.
  shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_begin>','#include <normal_fragment_begin>\n#ifdef DOUBLE_SIDED\nnormal *= faceDirection;\n#endif');
  shader.vertexShader='attribute vec4 meadowWindPhase;uniform vec4 meadowWindTime;uniform vec3 meadowRider;uniform float meadowRange;\n'+shader.vertexShader;
  shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
 vec3 meadowOrigin=(instanceMatrix*vec4(0.,0.,0.,1.)).xyz;
 float meadowDistance=length(meadowOrigin.xz-meadowRider.xz);
 float meadowFade=1.-smoothstep(meadowRange*.72,meadowRange,meadowDistance);
 float meadowTip=position.y*position.y;
 float meadowWind=dot(meadowWindPhase,meadowWindTime);
 float meadowBend=(1.-smoothstep(.35,2.,meadowDistance))*(1.-smoothstep(1.8,3.,abs(meadowRider.y-meadowOrigin.y)));
 vec2 meadowAway=(meadowOrigin.xz-meadowRider.xz)/max(meadowDistance,.1);
 transformed.xz+=vec2(meadowWind,meadowWind*.42)*meadowTip+meadowAway*.38*meadowBend*meadowTip;
 transformed.y*=meadowFade*(1.-meadowBend*.55);`);
 };
 material.customProgramCacheKey=()=> 'meadow-blades-wind-phase-v2';
 // A single island-wide draw sends every selected blade through the vertex
 // shader, even when its entire cell is behind the camera. Three can cull a
 // tile separately for each camera, including reflections and split views.
 const cellsPerTile=2,maxPerCell=124;
 type Tile={mesh:T.InstancedMesh;rows:InstanceRow[];windPhase:T.InstancedBufferAttribute;seeds:Float64Array;firstDirty:number;endDirty:number};
 const tiles:Tile[]=[],free:Tile[]=[],tileForCell=new Map<number,Tile>();
 let seeded=new Map<MeadowCell,ReturnType<typeof seedMeadowCell>>();
 const clipBounds=new T.Sphere(),pixels=new T.Vector2();
 function allocateTile(){
  const capacity=cellsPerTile*cellsPerTile*maxPerCell;
  const display=new T.BufferGeometry();
  for(const [name,attribute] of Object.entries(geometry.attributes))display.setAttribute(name,attribute);
  display.setIndex(geometry.index);display.setDrawRange(0,indices.length);
  const windPhase=new T.InstancedBufferAttribute(new Float32Array(capacity*4),4).setUsage(T.DynamicDrawUsage);
  display.setAttribute('meadowWindPhase',windPhase);
  const mesh=new T.InstancedMesh(display,material,capacity);
  mesh.name='Living meadow grass';mesh.count=0;mesh.receiveShadow=true;
  mesh.setColorAt(0,new T.Color(0xffffff));mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  mesh.instanceColor!.setUsage(T.DynamicDrawUsage);mesh.boundingBox=new T.Box3();mesh.boundingSphere=new T.Sphere();
  // The last triangle spans the blade's two tip vertices, at most 6.24 mm
  // apart after scaling. Keep it whenever that separation can exceed a pixel.
  mesh.onBeforeRender=(renderer,_scene,camera)=>{
   if(!(camera as T.PerspectiveCamera).isPerspectiveCamera||renderer.xr.isPresenting||renderer.getRenderTarget())return;
   clipBounds.copy(mesh.boundingSphere!).applyMatrix4(mesh.matrixWorld).applyMatrix4(camera.matrixWorldInverse);
   const near=-clipBounds.center.z-clipBounds.radius;
   const error=.00624*mesh.matrixWorld.getMaxScaleOnAxis();
   if(near<=error)return;
   renderer.getDrawingBufferSize(pixels);
   const p=camera.projectionMatrix.elements;
   const projected=.5*Math.max(pixels.x*Math.hypot(p[0],1+Math.abs(p[8])),pixels.y*Math.hypot(p[5],1+Math.abs(p[9])));
   if(error*projected<near-error)display.setDrawRange(indices.length,distantIndices.length);
  };
  mesh.onAfterRender=()=>display.setDrawRange(0,indices.length);
  const rows:InstanceRow[]=[];trimOffscreenInstanceRows(mesh,rows);
  const tile={mesh,rows,windPhase,seeds:new Float64Array(mesh.instanceMatrix.count),firstDirty:Infinity,endDirty:0};
  meadowTiles.add(mesh);tiles.push(tile);scene.add(cacheStaticLocalTransform(mesh));return tile;
 }
 free.push(allocateTile()); // Include this material and its instance colours in initial shader preparation.
 const dummy=new T.Object3D(),color=new T.Color();let quality:keyof typeof meadowBudget='automatic',lastX=Infinity,lastZ=Infinity;
 let reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;const motion=document.getElementById('motion') as HTMLInputElement|null;motion?.addEventListener('change',()=>reduced=motion.checked);
 const stats={cells:plan.cells.length,tufts:0,trianglesPerTuft:56};
 let tabletFlightActive=false;
 function update(time:number,x:number,z:number,y=2){
  // The original meadow plan predates the Detroit streets and the cemetery DEM.
  if(x<-450&&z<=1550){
   if(lastX!==Infinity||stats.tufts){for(const tile of tiles)tile.mesh.visible=false;}
   stats.tufts=0;lastX=Infinity;return;
  }
  const t=reduced?0:time;
  wind.value.set(Math.cos(t*1.7)*.075,Math.sin(t*1.7)*.075,Math.cos(t*2.8)*.025,Math.sin(t*2.8)*.025);
  rider.value.set(x,y,z);
  const tabletFlight=scene.userData.tabletFlightView===true;
  if(tabletFlight!==tabletFlightActive){tabletFlightActive=tabletFlight;lastX=Infinity;}
  const budget=tabletFlight?tabletFlightMeadow:meadowBudget[quality];
  if(Math.hypot(x-lastX,z-lastZ)<3)return;lastX=x;lastZ=z;
  const ix=Math.round(x/plan.cellSize),iz=Math.round(z/plan.cellSize),r=Math.ceil(budget.radius/plan.cellSize)+1;
  const nearby=[];for(let dx=-r;dx<=r;dx++)for(let dz=-r;dz<=r;dz++){const cell=cells.get((ix+dx)*65536+iz+dz);if(cell&&Math.hypot(cell[0]*plan.cellSize-x,cell[1]*plan.cellSize-z)<budget.radius+plan.cellSize)nearby.push(cell);}
  nearby.sort((a,b)=>(a[0]*plan.cellSize-x)**2+(a[1]*plan.cellSize-z)**2-((b[0]*plan.cellSize-x)**2+(b[1]*plan.cellSize-z)**2));
  const nextSeeded=new Map<MeadowCell,ReturnType<typeof seedMeadowCell>>();
  for(const tile of tiles){tile.mesh.count=0;tile.mesh.boundingBox!.makeEmpty();tile.rows.length=0;tile.firstDirty=Infinity;tile.endDirty=0;}
  let count=0,edge=budget.radius;for(const cell of nearby){
   if(count>=budget.tufts){edge=Math.min(budget.radius,Math.hypot(cell[0]*plan.cellSize-x,cell[1]*plan.cellSize-z)-plan.cellSize*.75);break;}
   const [cx,cz]=cell,source=seeded.get(cell)??seedMeadowCell(cell,plan.cellSize,dummy,color);
   nextSeeded.set(cell,source);
   const key=Math.floor(cx/cellsPerTile)*65536+Math.floor(cz/cellsPerTile);
   let tile=tileForCell.get(key);
   if(!tile){tile=free.pop()??allocateTile();tileForCell.set(key,tile);}
   const mesh=tile.mesh,seedBase=(cx*65536+cz)*128+1;
   mesh.boundingBox!.union(source.box);
   const firstInCell=mesh.count;
   const radius=plan.cellSize*.5;
   const allInside=Math.hypot(Math.abs(cx*plan.cellSize-x)+radius,Math.abs(cz*plan.cellSize-z)+radius)<=budget.radius;
   if(allInside){
    // A full cell is a contiguous prefix even when the population limit
    // cuts off the final cell. The upload already spans first through last
    // changed slot, so copying identical interior values is safe.
    const n=Math.min(source.count,budget.tufts-count),seeds=tile.seeds;
    let first=0,limit=n;
    while(first<n&&seeds[firstInCell+first]===seedBase+first)first++;
    if(first<n){
     while(seeds[firstInCell+limit-1]===seedBase+limit-1)limit--;
     const dest=firstInCell+first;
     for(let j=first;j<limit;j++)seeds[firstInCell+j]=seedBase+j;
     tile.firstDirty=Math.min(tile.firstDirty,dest);tile.endDirty=firstInCell+limit;
     mesh.instanceMatrix.array.set(source.matrices.subarray(first*16,limit*16),dest*16);
     mesh.instanceColor!.array.set(source.colors.subarray(first*3,limit*3),dest*3);
     tile.windPhase.array.set(source.windPhases.subarray(first*4,limit*4),dest*4);
    }
    mesh.count+=n;count+=n;
    tile.rows.push({box:source.box,end:mesh.count});
    continue;
   }
   // Copy consecutive changed tufts together. A clipped or unchanged tuft
   // ends a run, as does reaching the per-view population limit.
   let from=-1;
   for(let i=0;;i++){
    const done=i===source.count||count>=budget.tufts;
    const inside=!done&&Math.hypot(source.points[i*2]-x,source.points[i*2+1]-z)<=budget.radius;
    const slot=mesh.count;
    if(inside&&tile.seeds[slot]!==seedBase+i){
     if(from<0)from=i;
     tile.seeds[slot]=seedBase+i;
    }else if(from>=0){
     const dest=slot-(i-from);
     tile.firstDirty=Math.min(tile.firstDirty,dest);tile.endDirty=slot;
     mesh.instanceMatrix.array.set(source.matrices.subarray(from*16,i*16),dest*16);
     mesh.instanceColor!.array.set(source.colors.subarray(from*3,i*3),dest*3);
     tile.windPhase.array.set(source.windPhases.subarray(from*4,i*4),dest*4);
     from=-1;
    }
    if(done)break;
    if(inside){mesh.count++;count++;}
   }
   if(mesh.count>firstInCell)tile.rows.push({box:source.box,end:mesh.count});
  }
  range.value=Math.max(12,edge);stats.tufts=count;
  seeded=nextSeeded;
  for(const [key,tile] of tileForCell){
   const mesh=tile.mesh;
   mesh.visible=mesh.count>0;
   if(!mesh.visible){tileForCell.delete(key);free.push(tile);continue;}
   mesh.boundingBox!.getBoundingSphere(mesh.boundingSphere!);
   if(tile.endDirty){
    uploadMeadowRange(mesh.instanceMatrix,tile.firstDirty,tile.endDirty);
    uploadMeadowRange(mesh.instanceColor!,tile.firstDirty,tile.endDirty);
    uploadMeadowRange(tile.windPhase,tile.firstDirty,tile.endDirty);
   }
  }
 }
 return{stats,update,setQuality(value:string){quality=value in meadowBudget?value as keyof typeof meadowBudget:'automatic';lastX=Infinity;}};
}
