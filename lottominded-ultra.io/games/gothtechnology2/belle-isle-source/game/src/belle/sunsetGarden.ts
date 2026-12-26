import * as T from 'three';
import {mergeGardenFittings} from './gardenFittings.ts';
import {limitGroundDrawRange} from './groundDrawRange.ts';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import type {ParkMap,ParkTerrain} from './terrain.ts';
import {yieldStartupTask} from './startupWork.ts';
import {roadIndex} from './streetPlan.ts';
import {mapleDetail,mapleOutline,useDistantMaple} from './distantMaple.ts';
import {trimOffscreenInstanceRows} from './instanceRowCulling.ts';
import {cacheStaticLocalTransform} from './staticLocalTransform.ts';
import {inSunsetGarden,SUNSET_GARDEN} from './sunsetReferencePolicy.ts';

/** Fill a contiguous tile run directly. Keep the renderer’s XYZ Euler to
 * quaternion conversion and matrix composition, with one float32 rounding
 * per component. No scene node changes or callbacks for individual leaves. */
export function fillMapleLeaves(batch:T.InstancedMesh,count:number,lobes:T.Vector3[],radius:number,tones:T.Color[],index:number,rand:()=>number){
 const matrices=batch.instanceMatrix.array;
 if(!batch.instanceColor)batch.setColorAt(0,tones[0]);
 const colors=batch.instanceColor!.array;
 const rotation=new T.Euler(),q=new T.Quaternion(),pose=new T.Matrix4(),position=new T.Vector3(),scale=new T.Vector3();
 for(let j=0;j<count;j++){
  const c=lobes[j%lobes.length],a=rand()*Math.PI*2,vy=rand()*2-1,s=Math.sqrt(1-vy*vy),r=Math.pow(rand(),.48)*radius*.65;
  position.set(c.x+Math.cos(a)*s*r,c.y+vy*r*.76,c.z+Math.sin(a)*s*r);
  rotation.set((rand()-.5)*1.5,rand()*Math.PI*2,(rand()-.5)*1.3);
  q.setFromEuler(rotation,false);
  scale.setScalar(1+rand()*1.2);
  pose.compose(position,q,scale).toArray(matrices,batch.count*16);
  const tone=tones[(index+Math.floor(rand()*2.3))%tones.length],tint=.82+rand()*.33,k=batch.count++*3;
  colors[k]=tone.r*tint;colors[k+1]=tone.g*tint;colors[k+2]=tone.b*tint;
 }
}
/** Original bounded scenery, kept clear of mapped roads, paths and buildings. */
export async function addSunsetGarden(scene:T.Scene,map:ParkMap,terrain:ParkTerrain,options?:{name:string;x:number;z:number;radius:number;trees:number;seed:number;shore:boolean},occupied=roadIndex(map.roads,true)){
 const center=options??SUNSET_GARDEN,inside=(x:number,z:number)=>Math.hypot(x-center.x,z-center.z)<center.radius&&(!options||!inSunsetGarden(x,z));
 const root=new T.Group();root.name=(options?.name??'Sunset Point')+' reference garden';
 let seed=options?.seed??209584;const rand=()=>{seed=Math.imul(seed,1664525)+1013904223|0;return(seed>>>0)/4294967296;};
 const dummy=new T.Object3D(),color=new T.Color();
 const standard=(name:string,value:number,roughness=.85)=>new T.MeshStandardMaterial({name,color:value,roughness});
 const bark=standard('Reference warm oak bark',0x73503c),stone=standard('Reference shoreline limestone',0xb9a190),wood=standard('Reference cedar bench',0x81503a),metal=standard('Reference bronze park fittings',0x293239,.50),leafMat=standard('Reference autumn leaves',0xffffff);
 leafMat.side=T.DoubleSide;leafMat.emissive.set(0xa84e0e);leafMat.emissiveIntensity=.02;
 const glow=new T.MeshStandardMaterial({name:'Reference lantern glass',color:0xffdc8b,emissive:0xffad49,emissiveIntensity:1.8,roughness:.4});
 const staticParts=new T.Group();root.add(staticParts);
 const mesh=(parent:T.Object3D,g:T.BufferGeometry,m:T.Material,p:T.Vector3)=>{const o=new T.Mesh(g,m);o.position.copy(p);o.castShadow=true;o.receiveShadow=true;parent.add(o);return o;};
 function rod(a:T.Vector3,b:T.Vector3,r1:number,r2:number,m=bark,parent:T.Object3D=staticParts){const o=mesh(parent,new T.CylinderGeometry(r2,r1,a.distanceTo(b),7),m,a.clone().add(b).multiplyScalar(.5));o.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),b.clone().sub(a).normalize());return o;}
 const roads=map.roads.flatMap(r=>r.points.slice(1).map((b,i)=>({a:r.points[i],b,width:r.width,foot:r.foot})));
 const clear=(x:number,z:number,pad=3)=>terrain.land(x,z)&&!terrain.obstructed(x,z,1.6)&&!occupied(x,z,null,pad);
 const sites:{x:number;z:number;h:number;r:number}[]=[];
 for(let i=0;i<6000&&sites.length<(options?.trees??95);i++){
  const x=-170+rand()*490,z=1220+rand()*450;
  if(!inside(x,z)||!clear(x,z,3.5)||sites.some(p=>Math.hypot(x-p.x,z-p.z)<11))continue;
  if(x<-130&&Math.abs(z-1491)<65)continue;
  sites.push({x,z,h:11+rand()*7,r:5.2+rand()*2.5});
 }
 const leafShape=new T.Shape();mapleOutline.forEach(([x,y],i)=>i?leafShape.lineTo(x,y):leafShape.moveTo(x,y));leafShape.closePath();const leafGeo=new T.ShapeGeometry(leafShape);leafGeo.rotateX(-Math.PI/2);const pos=leafGeo.attributes.position;for(let i=0;i<pos.count;i++)pos.setY(i,Math.abs(pos.getX(i))*.13);leafGeo.computeVertexNormals();
 // Each tile has its own conservative instance bounds. Colour and shadow
 // cameras can then reject whole groves without uploading or drawing them.
 const perTree=2400,leaves=new T.Group();leaves.name='Reference full autumn maple canopies';root.add(leaves);
 const leafTileKey=(p:{x:number;z:number})=>Math.floor(p.x/32)+','+Math.floor(p.z/32);
 const tileKey=(p:{x:number;z:number})=>Math.floor(p.x/64)+','+Math.floor(p.z/64);
 const leafTileSizes=new Map<string,number>(),crownTileSizes=new Map<string,number>();
 for(const site of sites){
  const leafKey=leafTileKey(site),crownKey=tileKey(site);
  leafTileSizes.set(leafKey,(leafTileSizes.get(leafKey)??0)+perTree);
  crownTileSizes.set(crownKey,(crownTileSizes.get(crownKey)??0)+10);
 }
 const canopyDetail=leafTileSizes.size?mapleDetail(leafGeo):null;
 const crownGeometry=new T.IcosahedronGeometry(1,2);
 const distantCrown=new T.IcosahedronGeometry(1,1);
 const distantStone=new T.IcosahedronGeometry(1,0);
 const detailTiles:{mesh:T.InstancedMesh;near:T.BufferGeometry;far:T.BufferGeometry}[]=[];
 const crownMaterial=standard('Reference shaded inner canopy',0xffffff);
 const leafTiles=new Map<string,T.InstancedMesh>(),crownTiles=new Map<string,T.InstancedMesh>();
 for(const [key,size] of leafTileSizes){
  const batch=new T.InstancedMesh(canopyDetail!.geometry,leafMat,size);
  useDistantMaple(batch,canopyDetail!);
  batch.name='Sunset Point maple leaves '+key;batch.castShadow=true;batch.receiveShadow=true;batch.count=0;
  leafTiles.set(key,batch);leaves.add(batch);
 }
 // Keep the inexpensive inner crowns in their original, larger batches.
 for(const [key,size] of crownTileSizes){
  const crown=new T.InstancedMesh(crownGeometry,crownMaterial,size);
  crown.castShadow=true;crown.receiveShadow=true;crown.count=0;
  crownTiles.set(key,crown);root.add(crown);
 }
 const tones=[0xeaae25,0x76933b,0xc28019,0x9f9b2f,0xf1b730,0x658441].map(hex=>new T.Color().setHex(hex));let leafCount=0;
 let leafStart=performance.now();
 for(const [index,p] of sites.entries()){
  if(index===0||performance.now()-leafStart>16){await yieldStartupTask();leafStart=performance.now();}
  const leafBatch=leafTiles.get(leafTileKey(p))!,crown=crownTiles.get(tileKey(p))!;
  const y=terrain.height(p.x,p.z),base=new T.Vector3(p.x,y,p.z),tip=base.clone().add(new T.Vector3((rand()-.5)*.8,p.h*.85,(rand()-.5)*.8));rod(base,tip,.32,.10);
  terrain.flightSolids.add({x:p.x,z:p.z,bottom:y,top:y+p.h,radius:.35,kind:'tree'});
  const lobes:T.Vector3[]=[];
  for(let j=0;j<9;j++){const a=j/9*Math.PI*2+index*.8,c=base.clone().add(new T.Vector3(Math.cos(a)*p.r*.54,p.h*.67+rand()*p.h*.24,Math.sin(a)*p.r*.54));lobes.push(c);rod(base.clone().lerp(tip,.42+j*.035),c,.12,.025);}
  lobes.push(base.clone().add(new T.Vector3(0,p.h*.94,0)));
  for(const c of lobes){dummy.position.copy(c);dummy.rotation.set(rand(),rand()*6,rand());dummy.scale.set(p.r*.33,p.r*.29,p.r*.33);dummy.updateMatrix();crown.setMatrixAt(crown.count,dummy.matrix);crown.setColorAt(crown.count++,color.copy(tones[index%tones.length]).multiplyScalar(.50));}
  fillMapleLeaves(leafBatch,perTree,lobes,p.r,tones,index,rand);leafCount+=perTree;
 }
 for(const batch of leafTiles.values())batch.computeBoundingSphere();
 for(const crown of crownTiles.values()){
  crown.computeBoundingSphere();
  detailTiles.push({mesh:crown,near:crownGeometry,far:distantCrown});
 }
 // Natural rock revetment follows the actual island perimeter.
 const rockTiles=new Map<string,{matrix:T.Matrix4;lightness:number}[]>();
 // Keep generating the same placements and tints in shoreline order. Group
 // afterward so a single rock inside the view doesn't draw the entire shore.
 const rocks:T.Matrix4[]=[];
 for(let j=1;j<map.island.length;j++){
  const a=map.island[j-1],b=map.island[j],length=Math.hypot(b[0]-a[0],b[1]-a[1]);
  for(let d=0;d<length;d+=1.7){const t=d/length,x=a[0]+(b[0]-a[0])*t,z=a[1]+(b[1]-a[1])*t;if(options?.shore===false||Math.hypot(x-center.x,z-center.z)>center.radius+80||options&&inSunsetGarden(x,z))continue;
   for(let k=0;k<2;k++){dummy.position.set(x+(rand()-.5)*2,.5+rand()*.8,z+(rand()-.5)*2);dummy.scale.set(.65+rand()*.8,.45+rand()*.55,.6+rand()*.9);dummy.rotation.set(rand(),rand()*6,rand());dummy.updateMatrix();rocks.push(dummy.matrix.clone());}
  }
 }
 for(const matrix of rocks){
  const key=tileKey({x:matrix.elements[12],z:matrix.elements[14]});
  const tile=rockTiles.get(key)??[];
  tile.push({matrix,lightness:.52+rand()*.22});
  rockTiles.set(key,tile);
 }
 const shoreGeometry=new T.IcosahedronGeometry(1,1);
 for(const tile of rockTiles.values()){
  const shore=new T.InstancedMesh(shoreGeometry,stone,tile.length);
  tile.forEach(({matrix,lightness},i)=>{shore.setMatrixAt(i,matrix);shore.setColorAt(i,color.setHSL(.075,.13,lightness));});
  shore.receiveShadow=true;shore.computeBoundingSphere();root.add(shore);
  detailTiles.push({mesh:shore,near:shoreGeometry,far:distantStone});
 }
 // Benches and lamps are offset from route shoulders, never across travel space.
 const decor:{x:number;z:number}[]=[];const flowers:{x:number;y:number;z:number}[]=[];
 const fittings:{matrix:T.Matrix4;bench:boolean}[]=[];
 const placement=new T.Object3D();
 // The same local models serve every placement in this garden. The two
 // templates stay detached so no shader or visibility observer sees them.
 const lampTemplate=new T.Group(),benchTemplate=new T.Group();
 rod(new T.Vector3(0,0,0),new T.Vector3(0,3.3,0),.065,.045,metal,lampTemplate);
 mesh(lampTemplate,new T.CylinderGeometry(.13,.22,.18,8),metal,new T.Vector3(0,.09,0));
 mesh(lampTemplate,new T.BoxGeometry(.25,.40,.25),glow,new T.Vector3(0,3.4,0));
 mesh(lampTemplate,new T.ConeGeometry(.27,.2,4),metal,new T.Vector3(0,3.7,0)).rotation.y=Math.PI/4;
 for(const dx of[-.14,.14])for(const dz of[-.14,.14])
  rod(new T.Vector3(dx,3.18,dz),new T.Vector3(dx,3.63,dz),.014,.014,metal,lampTemplate);
 for(let k=0;k<5;k++){
  mesh(benchTemplate,new T.BoxGeometry(1.8,.07,.075),wood,new T.Vector3(2,.48,k*.09-.18));
  mesh(benchTemplate,new T.BoxGeometry(1.8,.085,.05),wood,new T.Vector3(2,.69+k*.1,-.24));
 }
 for(const dx of[1.28,2.72]){
  rod(new T.Vector3(dx,0,-.16),new T.Vector3(dx,1.08,-.26),.027,.027,metal,benchTemplate);
  rod(new T.Vector3(dx,0,.16),new T.Vector3(dx,.48,.16),.027,.027,metal,benchTemplate);
 }
 lampTemplate.updateMatrixWorld(true);benchTemplate.updateMatrixWorld(true);
 let sliceStart=performance.now();
 for(const r of roads){
  if(performance.now()-sliceStart>16){await yieldStartupTask();sliceStart=performance.now();}
  const length=Math.hypot(r.b[0]-r.a[0],r.b[1]-r.a[1]);if(length<5)continue;const nx=-(r.b[1]-r.a[1])/length,nz=(r.b[0]-r.a[0])/length;
  for(let d=6;d<length;d+=42){const t=d/length,cx=r.a[0]+(r.b[0]-r.a[0])*t,cz=r.a[1]+(r.b[1]-r.a[1])*t;if(!inside(cx,cz))continue;
   for(const sign of[-1,1]){const x=cx+nx*(r.width*.5+2.5)*sign,z=cz+nz*(r.width*.5+2.5)*sign;if(!clear(x,z,1.7)||decor.some(p=>Math.hypot(x-p.x,z-p.z)<25))continue;decor.push({x,z});const y=terrain.height(x,z);terrain.flightSolids.add({x,z,bottom:y,top:y+3.8,radius:.22,kind:'lamp'});
    const angle=Math.atan2(nx*sign,nz*sign);
    placement.position.set(x,y,z);placement.rotation.y=angle;placement.updateMatrix();
    const fitting={matrix:placement.matrix.clone(),bench:false};fittings.push(fitting);
    if(decor.length%2===0&&clear(x+Math.cos(angle)*2,z-Math.sin(angle)*2,1.2)){terrain.flightSolids.add({x:x+Math.cos(angle)*2,z:z-Math.sin(angle)*2,bottom:y,top:y+1.15,radius:.95,kind:'rock'});fitting.bench=true;}
    // One footprint covers the 2.5 m scatter and 1.6 m clearance. Infinity
    // selects the deck just as land(x,z) does without a reference altitude.
    const nearby=terrain.footprintClearance?.(x,z,4.2);
    for(let n=0;n<22;n++){
     const fx=x+(rand()-.5)*5,fz=z+(rand()-.5)*5;
     if(nearby?!occupied(fx,fz,null,.7)&&nearby(fx,fz,Infinity,1.6):clear(fx,fz,.7))
      flowers.push({x:fx,y:terrain.height(fx,fz),z:fz});
    }
   }
  }
 }
 const flowerGeo=new T.SphereGeometry(1,7,4),flowerMat=standard('Reference late-summer flower heads',0xffcf54);const blooms=new T.InstancedMesh(flowerGeo,flowerMat,flowers.length*5);const stemMat=standard('Reference flower stems',0x58662e);const stems=new T.InstancedMesh(new T.CylinderGeometry(.009,.015,1,4),stemMat,flowers.length);
 flowers.forEach((p,i)=>{const h=.25+rand()*.25;dummy.position.set(p.x,p.y+h*.5,p.z);dummy.rotation.set(0,0,0);dummy.scale.set(1,h,1);dummy.updateMatrix();stems.setMatrixAt(i,dummy.matrix);for(let k=0;k<5;k++){const a=k/5*Math.PI*2;dummy.position.set(p.x+Math.cos(a)*.065,p.y+h,p.z+Math.sin(a)*.065);dummy.scale.set(.065,.025,.055);dummy.rotation.y=a;dummy.updateMatrix();blooms.setMatrixAt(i*5+k,dummy.matrix);blooms.setColorAt(i*5+k,color.setHex(i%4===0?0xffe5b5:0xffbf28));}});root.add(blooms,stems);
 stems.geometry.computeBoundingBox();
 trimOffscreenFlowerRows(stems,stems.geometry.boundingBox!);
 const updateFlowers=prepareFlowerDetail(root,blooms,stems,flowers);
 // Small fallen leaves create a readable path edge without expensive particles.
 const litter=new T.InstancedMesh(leafGeo,new T.MeshStandardMaterial({color:0xffb54a,roughness:1,side:T.DoubleSide}),sites.length*12);
 let count=0;sites.forEach(p=>{for(let i=0;i<12;i++){const x=p.x+(rand()-.5)*p.r*2,z=p.z+(rand()-.5)*p.r*2;if(!terrain.land(x,z))continue;dummy.position.set(x,terrain.height(x,z)+.045,z);dummy.rotation.set(0,rand()*6,0);dummy.scale.setScalar(.32+rand()*.22);dummy.updateMatrix();litter.setMatrixAt(count++,dummy.matrix);}});litter.count=count;root.add(litter);
 // Each temporary fitting owns its geometry. Transform it in place before merging.
 staticParts.updateMatrixWorld(true);const batches=new Map<T.Material,T.BufferGeometry[]>();staticParts.traverse(o=>{if(!(o instanceof T.Mesh))return;const g=o.geometry.applyMatrix4(o.matrixWorld),m=o.material as T.Material;const list=batches.get(m)||[];list.push(g);batches.set(m,list);});staticParts.clear();for(const [m,parts]of batches){const g=mergeGeometries(parts);if(g)mesh(staticParts,g,m,new T.Vector3());for(const p of parts)p.dispose();}
 for(const [material,{geometry,ranges}] of mergeGardenFittings(lampTemplate,benchTemplate,fittings)){
  const fitting=mesh(staticParts,geometry,material,new T.Vector3());
  limitGroundDrawRange(fitting,ranges);
 }
 for(const template of [lampTemplate,benchTemplate])template.traverse(o=>{if(o instanceof T.Mesh)o.geometry.dispose();});
 // All garden motion is selection between prepared instance buffers.
 // Cache local transforms while retaining the normal parent-world updates.
 root.traverse(cacheStaticLocalTransform);
 // Publish the completed subtree once: scene shader observers must see late
 // road fittings and flowers even when construction yielded before they existed.
 scene.add(root);
 return{setQuality(q:string){leaves.visible=q!=='smooth';},stats:{trees:sites.length,leaves:leafCount,rocks:rocks.length,lamps:decor.length,flowers:flowers.length},update(x:number,z:number,eyeX=x,eyeZ=z){
  root.visible=Math.hypot(x-center.x,z-center.z)<center.radius+610;
  if(root.visible){
   updateFlowers(eyeX,eyeZ);
   // Select by the closest possible point in each tile. Keep the original
   // bounds for both meshes so a distant approximation cannot cull a near one.
   for(const {mesh,near,far} of detailTiles){
    const bound=mesh.boundingSphere!;
    const distance=Math.hypot(eyeX-bound.center.x,eyeZ-bound.center.z)-bound.radius;
    if(distance>190)mesh.geometry=far;
    else if(distance<165)mesh.geometry=near;
   }
  }
 },root};
}

/** The fixed instance buffers follow the paths through the garden. Skip
 * trailing rows outside this camera without uploading or reordering instances. */
export function trimOffscreenFlowerRows(mesh:T.InstancedMesh,instanceBox:T.Box3){
 const rowSize=128,total=mesh.count;
 if(total<=rowSize)return;
 const rows:T.Box3[]=[],matrix=new T.Matrix4(),box=new T.Box3();
 for(let i=0;i<total;i++){
  if(i%rowSize===0)rows.push(new T.Box3());
  mesh.getMatrixAt(i,matrix);
  rows[rows.length-1].union(box.copy(instanceBox).applyMatrix4(matrix));
 }
 // Allow for float32 evaluation of the static instance positions on the GPU.
 for(const row of rows)row.expandByScalar(.02);
 trimOffscreenInstanceRows(mesh,rows.map((box,i)=>({box,end:Math.min(total,(i+1)*rowSize)})));
}

/** Keep a single draw for a uniformly near or distant garden. On its approach,
 * the nearest flower bed only selects the detailed petals in its own area. */
function prepareFlowerDetail(root:T.Group,whole:T.InstancedMesh<T.SphereGeometry,T.MeshStandardMaterial>,wholeStems:T.InstancedMesh,flowers:readonly {x:number;z:number}[]){
 const near=whole.geometry,far=new T.SphereGeometry(1,4,2);
 // Both unit spheres fit the same bound, including their different equator vertices.
 near.boundingSphere=new T.Sphere(new T.Vector3(),1);
 far.boundingSphere=near.boundingSphere.clone();
 whole.computeBoundingSphere();wholeStems.computeBoundingSphere();
 const beds=new Map<string,number[]>();
 flowers.forEach(({x,z},i)=>{
  const key=Math.floor(x/128)+','+Math.floor(z/128);
  const bed=beds.get(key);
  if(bed)bed.push(i);else beds.set(key,[i]);
 });
 const detail=new T.Group(),matrix=new T.Matrix4(),tint=new T.Color(),eye=new T.Vector2(),gardenBounds=new T.Box2();
 const unitPetal=new T.Box3(new T.Vector3(-1,-1,-1),new T.Vector3(1,1,1));
 trimOffscreenFlowerRows(whole,unitPetal);
 detail.visible=false;root.add(detail);
 const tiles=Array.from(beds.values(),indices=>{
  const mesh=new T.InstancedMesh(near,whole.material,indices.length*5),bounds=new T.Box2();
  const stems=new T.InstancedMesh(wholeStems.geometry,wholeStems.material,indices.length);
  for(const [slot,index] of indices.entries()){
   const p=flowers[index];
   bounds.expandByPoint(eye.set(p.x,p.z));
   wholeStems.getMatrixAt(index,matrix);stems.setMatrixAt(slot,matrix);
   for(let petal=0;petal<5;petal++){
    whole.getMatrixAt(index*5+petal,matrix);mesh.setMatrixAt(slot*5+petal,matrix);
    whole.getColorAt(index*5+petal,tint);mesh.setColorAt(slot*5+petal,tint);
   }
  }
  mesh.computeBoundingSphere();stems.computeBoundingSphere();
  trimOffscreenFlowerRows(mesh,unitPetal);
  trimOffscreenFlowerRows(stems,wholeStems.geometry.boundingBox!);
  detail.add(mesh,stems);
  gardenBounds.union(bounds);
  return {mesh,bounds};
 });
 return (x:number,z:number)=>{
  eye.set(x,z);
  if(whole.visible&&whole.geometry===far&&gardenBounds.distanceToPoint(eye)>200)return;
  let nearBeds=0;
  for(const {mesh,bounds} of tiles){
   const distance=bounds.distanceToPoint(eye);
   if(distance>200)mesh.geometry=far;
   else if(distance<170)mesh.geometry=near;
   if(mesh.geometry===near)nearBeds++;
  }
  detail.visible=nearBeds>0&&nearBeds<tiles.length;
  if(detail.visible&&!detail.parent)root.add(detail);
  if(!detail.visible&&detail.parent)detail.removeFromParent();
  whole.visible=!detail.visible;
  wholeStems.visible=whole.visible;
  whole.geometry=nearBeds?near:far;
 };
}
