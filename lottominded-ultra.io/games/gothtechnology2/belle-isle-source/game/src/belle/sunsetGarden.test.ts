import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from 'three';
import {installGardenPackets} from './gardenPackets.ts';
import {ParkTerrain,segment,type ParkMap} from './terrain.ts';
import {addSunsetGarden,trimOffscreenFlowerRows} from './sunsetGarden.ts';
import {mapleDetail,mapleOutline,mapleOutlineError,useDistantMaple} from './distantMaple.ts';
import {referenceSpawn,SUNSET_GARDEN} from './sunsetReferencePolicy.ts';
import type {Solid} from './flightCollision.ts';
const map:ParkMap=JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8'));
test('flower draws skip only complete offscreen rows and restore every instance between cameras',()=>{
 const scene=new T.Scene(),geometry=new T.SphereGeometry(1,7,4),material=new T.MeshStandardMaterial();
 const flowers=new T.InstancedMesh(geometry,material,301),matrix=new T.Matrix4();
 for(let i=0;i<flowers.count;i++){
  const x=i<128?0:i<256?25:120;
  flowers.setMatrixAt(i,matrix.makeTranslation(x,0,-15));
 }
 flowers.position.set(6,0,-2);scene.add(flowers);scene.updateMatrixWorld(true);
 trimOffscreenFlowerRows(flowers,new T.Box3(new T.Vector3(-1,-1,-1),new T.Vector3(1,1,1)));
 const renderer={xr:{isPresenting:false}} as T.WebGLRenderer;
 const camera=new T.OrthographicCamera(-5,5,5,-5,.1,40);
 function draw(x:number,expected:number){
  camera.position.x=x;camera.updateMatrixWorld(true);
  flowers.onBeforeRender(renderer,scene,camera,geometry,material,null!);
  assert.equal(flowers.count,expected);
  const frustum=new T.Frustum().setFromProjectionMatrix(camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse));
  for(let i=flowers.count;i<301;i++){
   flowers.getMatrixAt(i,matrix);
   const sphere=new T.Sphere(new T.Vector3(),1).applyMatrix4(matrix).applyMatrix4(flowers.matrixWorld);
   assert.equal(frustum.intersectsSphere(sphere),false);
  }
  flowers.onAfterRender(renderer,scene,camera,geometry,material,null!);assert.equal(flowers.count,301);
 }
 draw(6,128);draw(31,256);draw(126,301);draw(-20,0);
 renderer.xr.isPresenting=true;
 flowers.onBeforeRender(renderer,scene,camera,geometry,material,null!);
 assert.equal(flowers.count,301);
});
test('one visible planting does not submit offscreen flowers from the same 128-instance row',()=>{
 const view=new T.OrthographicCamera(-4,4,4,-4,.1,45);
 const xr={isPresenting:false},renderer={xr} as T.WebGLRenderer;
 const scene=new T.Scene(),matrix=new T.Matrix4();
 for(const perFlower of [1,5]){
  const geometry=perFlower===1?new T.CylinderGeometry(.009,.015,1,4):new T.SphereGeometry(1,7,4);
  const material=new T.MeshStandardMaterial({name:perFlower===1?'Reference flower stems':'Reference late-summer flower heads'}),total=173*perFlower;
  const flowers=new T.InstancedMesh(geometry,material,total);
  const bedAt=(i:number)=>Math.floor(i/(19*perFlower));
  for(let i=0;i<total;i++){
   matrix.makeScale(.1,.34,.12).setPosition(31*bedAt(i),.25,-14);
   flowers.setMatrixAt(i,matrix);
   if(perFlower===5)flowers.setColorAt(i,new T.Color(i/total,1,.42));
  }
  scene.add(flowers);flowers.position.set(3,0,-1);scene.updateMatrixWorld(true);
  const matrices=flowers.instanceMatrix.array.slice(),colors=flowers.instanceColor?.array.slice();
  const box=new T.Box3(new T.Vector3(-1,-1,-1),new T.Vector3(1,1,1));
  geometry.computeBoundingBox();
  trimOffscreenFlowerRows(flowers,box);
  for(const bed of [0,1,6,2,9,-1,0]){
   view.position.x=3+31*bed;view.updateMatrixWorld(true);
   const frustum=new T.Frustum().setFromProjectionMatrix(view.projectionMatrix.clone().multiply(view.matrixWorldInverse));
   flowers.onBeforeRender(renderer,scene,view,geometry,material,null!);
   assert.equal(flowers.count,Math.min(total,(bed+1)*19*perFlower));
   for(let i=flowers.count;i<total;i++){
    flowers.getMatrixAt(i,matrix);
    assert.ok(!frustum.intersectsBox(box.clone().applyMatrix4(matrix).applyMatrix4(flowers.matrixWorld)));
   }
   flowers.onAfterRender(renderer,scene,view,geometry,material,null!);
   assert.equal(flowers.count,total);
  }
  xr.isPresenting=true;
  flowers.onBeforeRender(renderer,scene,view,geometry,material,null!);
  assert.equal(flowers.count,total);
  flowers.onAfterRender(renderer,scene,view,geometry,material,null!);
  xr.isPresenting=false;
  assert.deepEqual(flowers.instanceMatrix.array,matrices);
  assert.deepEqual(flowers.instanceColor?.array,colors);
 }
});

test('Fountain garden keeps every petal but only uses close detail around the camera',async()=>{
 const garden=await addSunsetGarden(new T.Scene(),map,new ParkTerrain(map),{
  name:'Fountain & Casino',x:440,z:1300,radius:250,trees:0,seed:209585,shore:true
 });
 const x=578.058,z=1044.11;
 function petals(eyeX:number,eyeZ:number){
  garden.update(x,z,eyeX,eyeZ);
  const placements:string[]=[];
  let near=0,draws=0,triangles=0;
  garden.root.traverseVisible(object=>{
   if(!(object instanceof T.InstancedMesh)||object.material.name!=='Reference late-summer flower heads')return;
   draws++;
   const full=object.geometry.parameters.widthSegments===7;
   triangles+=object.geometry.index!.count/3*object.count;
   const transform=new T.Matrix4(),color=new T.Color();
   for(let i=0;i<object.count;i++){
    object.getMatrixAt(i,transform);object.getColorAt(i,color);
    placements.push([...transform.elements,...color.toArray()].join(','));
    if(full)near++;
    else assert(Math.hypot(transform.elements[12]-eyeX,transform.elements[14]-eyeZ)>169.9);
   }
  });
  return {placements:placements.sort(),near,draws,triangles};
 }
 const far=petals(3000,3000),mixed=petals(x,z);
 assert.equal(far.draws,1);
 assert.equal(far.near,0);
 assert.equal(far.placements.length,garden.stats.flowers*5);
 assert.deepEqual(mixed.placements,far.placements);
 assert(mixed.near>0&&mixed.triangles<far.placements.length*42*.6);
 assert.deepEqual(petals(3000,3000),far);
});
test('reference spawn stays on a clear motor road facing the point',()=>{const p=referenceSpawn(map),terrain=new ParkTerrain(map);assert(terrain.land(p.x,p.z));assert(!terrain.obstructed(p.x,p.z,2));assert(Math.sin(p.heading)<-.8);assert(map.roads.some(r=>!r.foot&&r.points.some((b,i)=>i>0&&segment(p.x,p.z,r.points[i-1],b).d<.1)));});
test('scenery geometry and collision remain bounded and keep route shoulders clear',async()=>{
 const scene=new T.Scene(),terrain=new ParkTerrain(map),solids:Solid[]=[];const add=terrain.flightSolids.add.bind(terrain.flightSolids);terrain.flightSolids.add=s=>{solids.push(s);add(s);};const garden=await addSunsetGarden(scene,map,terrain);
 assert(garden.stats.trees>30&&garden.stats.trees<=95);assert(garden.stats.leaves<=95*2400);
 for(const materialName of ['Reference shaded inner canopy','Reference shoreline limestone']){
  const piece=garden.root.children.find(o=>o instanceof T.InstancedMesh&&o.material.name===materialName) as T.InstancedMesh;
  assert(piece);
  const bound=piece.boundingSphere!,x=bound.center.x,z=bound.center.z;
  const view=(fromTile:number)=>garden.update(x,z,x+bound.radius+fromTile,z);
  view(0);const original=piece.geometry;
  view(200);const distant=piece.geometry;
  assert(distant.getAttribute('position').count<original.getAttribute('position').count);
  view(175);assert.equal(piece.geometry,distant);
  view(150);assert.equal(piece.geometry,original);
  view(175);assert.equal(piece.geometry,original);
  assert.equal(piece.boundingSphere,bound);
 }
 const canopy= garden.root.getObjectByName('Reference full autumn maple canopies')!;
 const tiles=canopy.children as T.InstancedMesh[];
 assert(tiles.length>1);
 assert.equal(tiles.reduce((total,tile)=>total+tile.count,0),garden.stats.leaves);
 for(const tile of tiles){assert(tile.frustumCulled&&tile.castShadow&&tile.receiveShadow);assert(tile.boundingSphere!.radius<65);}
 const tile=tiles[0],geo=tile.geometry,range=geo.drawRange.count;
 const renderer={xr:{isPresenting:false},getRenderTarget:()=>null,getDrawingBufferSize:(v:T.Vector2)=>v.set(1440,900)} as unknown as T.WebGLRenderer;
 const camera=new T.PerspectiveCamera(60,1440/900,.1,8000);
 const view=(distance:number,offsetX=0)=>{
  camera.position.copy(tile.boundingSphere!.center);camera.position.z+=distance;
  camera.position.x+=offsetX;
  camera.updateMatrixWorld();tile.onBeforeRender(renderer,scene,camera,geo,tile.material as T.Material,null!);
 };
 view(80);assert.deepEqual(geo.drawRange,{start:0,count:range});
 view(300,240);assert.deepEqual(geo.drawRange,{start:0,count:range});
 view(630);assert.deepEqual(geo.drawRange,{start:range,count:6});
 tile.onAfterRender(renderer,scene,camera,geo,tile.material as T.Material,null!);
 view(600);assert.deepEqual(geo.drawRange,{start:range,count:6});
 tile.onAfterRender(renderer,scene,camera,geo,tile.material as T.Material,null!);
 view(1600);assert.deepEqual(geo.drawRange,{start:range,count:6});
 tile.onAfterRender(renderer,scene,camera,geo,tile.material as T.Material,null!);
 assert.deepEqual(geo.drawRange,{start:0,count:range});assert.equal(range,45);
 const p=geo.attributes.position,ix=geo.index!;const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3();
 const flatArea=(start:number,end:number)=>{
  let total=0;
  for(let i=start;i<end;i+=3){a.fromBufferAttribute(p,ix.getX(i));b.fromBufferAttribute(p,ix.getX(i+1));c.fromBufferAttribute(p,ix.getX(i+2));
   total+=Math.abs((b.x-a.x)*(c.z-a.z)-(b.z-a.z)*(c.x-a.x))/2;}
  return total;
 };
 assert(Math.abs(flatArea(0,range)-flatArea(range,range+6))<1e-6);
 function visibleBeds(name:string){
  const result:T.InstancedMesh[]=[];
  garden.root.traverseVisible(o=>{if(o instanceof T.InstancedMesh&&o.material.name===name)result.push(o);});
  return result;
 }
 const bloomsName='Reference late-summer flower heads',stemsName='Reference flower stems';
 const firstFlower=new T.Vector3().fromArray(visibleBeds(bloomsName)[0].instanceMatrix.array,12);
 garden.update(SUNSET_GARDEN.x,SUNSET_GARDEN.z,firstFlower.x,firstFlower.z);
 const flowers=visibleBeds(bloomsName),stems=visibleBeds(stemsName);
 assert(flowers.length>1&&flowers.length===stems.length);
 assert.equal(flowers.reduce((count,bed)=>count+bed.count,0),garden.stats.flowers*5);
 assert.equal(stems.reduce((count,bed)=>count+bed.count,0),garden.stats.flowers);
 assert(flowers.some(bed=>bed.geometry.index!.count/3===42));
 garden.update(SUNSET_GARDEN.x,SUNSET_GARDEN.z,3000,3000);
 const distant=visibleBeds(bloomsName);
 assert.equal(distant.length,1);assert.equal(distant[0].count,garden.stats.flowers*5);
 assert(distant[0].geometry.index!.count/3===8&&distant[0].boundingSphere);
 assert.equal(visibleBeds(stemsName).length,1);assert.equal(visibleBeds(stemsName)[0].count,garden.stats.flowers);
 const routes=map.roads.flatMap(r=>r.points.slice(1).map((b,i)=>({a:r.points[i],b,w:r.width})));
 for(const s of solids){assert(terrain.land(s.x,s.z));assert(Math.hypot(s.x-SUNSET_GARDEN.x,s.z-SUNSET_GARDEN.z)<345);const clearance=Math.min(...routes.map(r=>segment(s.x,s.z,r.a,r.b).d-r.w*.5));assert(clearance>s.radius+.15,`${s.kind} overlaps route at ${s.x},${s.z}`);}
 garden.root.traverse(o=>{if(o instanceof T.Mesh){const p=o.geometry.getAttribute('position');for(let i=0;i<p.count;i++)assert(Number.isFinite(p.getX(i))&&Number.isFinite(p.getY(i))&&Number.isFinite(p.getZ(i)));}});
 garden.setQuality('smooth');assert.equal(garden.root.getObjectByName('Reference full autumn maple canopies')!.visible,false);garden.setQuality('high');assert.equal(garden.root.getObjectByName('Reference full autumn maple canopies')!.visible,true);
 garden.update(3000,3000);assert.equal(garden.root.visible,false);garden.update(0,1450);assert.equal(garden.root.visible,true);
});

function makeMapleDetail(){
 const shape=new T.Shape(mapleOutline.map(([x,y])=>new T.Vector2(x,y)));
 return mapleDetail(new T.ShapeGeometry(shape).rotateX(-Math.PI/2));
}

test('flower beds preserve one stem and five petals per plant and select detail independently',async()=>{
 const scene=new T.Scene(),terrain=new ParkTerrain(map);
 const {root,stats,update}=await addSunsetGarden(scene,map,terrain);
 const flowers=root.children.filter((o):o is T.InstancedMesh=>o instanceof T.InstancedMesh&&
  (o.material as T.Material).name==='Reference late-summer flower heads');
 const stems=root.children.filter((o):o is T.InstancedMesh=>o instanceof T.InstancedMesh&&
  (o.material as T.Material).name==='Reference flower stems');
 assert.equal(flowers.reduce((n,mesh)=>n+mesh.count,0),stats.flowers*5);
 assert.equal(stems.reduce((n,mesh)=>n+mesh.count,0),stats.flowers);
 const matrix=new T.Matrix4();stems[0].getMatrixAt(0,matrix);
 const [x,,z]=new T.Vector3().setFromMatrixPosition(matrix).toArray();
 const full=flowers[0].geometry;
 update(x,z);
 const visibleFlowers:T.InstancedMesh[]=[],visibleStems:T.InstancedMesh[]=[];
 root.traverseVisible(object=>{
  if(!(object instanceof T.InstancedMesh))return;
  const name=(object.material as T.Material).name;
  if(name==='Reference late-summer flower heads')visibleFlowers.push(object);
  if(name==='Reference flower stems')visibleStems.push(object);
 });
 assert.equal(visibleFlowers.reduce((n,mesh)=>n+mesh.count,0),stats.flowers*5);
 assert.equal(visibleStems.reduce((n,mesh)=>n+mesh.count,0),stats.flowers);
 assert.equal(visibleFlowers[0].geometry,full);
 assert(visibleFlowers.some(mesh=>mesh.geometry!==full));
 for(const mesh of visibleFlowers)assert(mesh.frustumCulled&&mesh.boundingSphere&&mesh.boundingSphere.radius<100);
});

test('the folded maple outline stays within its world-space display error bound',()=>{
 const {geometry,originalCount}=makeMapleDetail(),positions=geometry.getAttribute('position'),index=geometry.getIndex()!;
 const corner=(i:number)=>new T.Vector3().fromBufferAttribute(positions,index.getX(originalCount+i));
 const diamond=[corner(0),corner(2),corner(1),corner(4),corner(0)];
 for(let side=0;side<4;side++){
  const edge=new T.Line3(diamond[side],diamond[side+1]);
  let before=0;
  for(let i=0;i<=4;i++){
   const [x,y]=mapleOutline[4*side+i],point=new T.Vector3(x,Math.abs(x)*.13,-y);
   const t=i===0?0:i===4?1:edge.closestPointToPointParameter(point,true);
   // Monotone paired endpoints cover both entire edges by interpolation.
   assert(t>=before);before=t;
   assert(edge.at(t,new T.Vector3()).distanceTo(point)<mapleOutlineError);
  }
 }
 // The two endpoints of the short bottom edge both map to the stem.
 assert(Math.hypot(.04,.04*.13)<mapleOutlineError);
});

test('maple outline detail accounts for projection and stays stable near the transition',()=>{
 const d=makeMapleDetail(),mesh=new T.InstancedMesh(d.geometry,new T.MeshStandardMaterial(),1);
 const renderer={xr:{isPresenting:false},getRenderTarget:()=>null,getDrawingBufferSize:(v:T.Vector2)=>v.set(1440,900)} as unknown as T.WebGLRenderer;
 const camera=new T.PerspectiveCamera(60,1440/900,.1,8000),scene=new T.Scene();
 useDistantMaple(mesh,d);
 for(const [x,z,count] of [
  [0,-100,d.originalCount],[0,-280,d.originalCount],[0,-330,6],
  [0,-280,6],[0,-245,d.originalCount],[250,-330,d.originalCount],[0,-330,6],
 ]){
  mesh.boundingSphere=new T.Sphere(new T.Vector3(x,0,z),5);
  mesh.onBeforeRender(renderer,scene,camera,d.geometry,mesh.material as T.Material,null!);
  assert.equal(d.geometry.drawRange.count,count);
  mesh.onAfterRender(renderer,scene,camera,d.geometry,mesh.material as T.Material,null!);
  assert.deepEqual(d.geometry.drawRange,{start:0,count:d.originalCount});
 }
});

test('garden crown packets preserve every original corner, seam and pick at each detail',async()=>{
 const scene=new T.Scene(),garden=await addSunsetGarden(scene,map,new ParkTerrain(map));
 const crowns=garden.root.children.filter(o=>o instanceof T.InstancedMesh&&o.material.name==='Reference shaded inner canopy') as T.InstancedMesh<T.BufferGeometry,T.MeshStandardMaterial>[];
 const tile=crowns[0],camera=new T.PerspectiveCamera();
 const {center,radius}=tile.boundingSphere!;
 const matrix=new T.Matrix4();tile.getMatrixAt(0,matrix);
 const ray=new T.Raycaster(new T.Vector3().setFromMatrixPosition(matrix).add(new T.Vector3(0,20,0)),new T.Vector3(0,-1,0));
 const hits=()=>ray.intersectObject(tile).map(h=>[h.instanceId,h.faceIndex,h.distance,h.point,h.normal,h.uv]);
 const draws:T.BufferGeometry[]=[];
 const opaque=()=>crowns.filter(o=>o.geometry===tile.geometry).map(object=>({object,geometry:object.geometry,material:object.material,group:null}));
 const mock={info:{render:{frame:0}},xr:{isPresenting:false},getRenderTarget:()=>null,
  renderLists:{get:()=>({opaque:opaque()})},
  renderBufferDirect(_c:unknown,_s:unknown,g:T.BufferGeometry){draws.push(g);}
 };
 const renderer=mock as unknown as T.WebGLRenderer;
 const draw=()=>{
  mock.info.render.frame++;draws.length=0;
  for(const item of opaque())renderer.renderBufferDirect(camera,scene,item.geometry,item.material,item.object,null!);
 };
 installGardenPackets(renderer,scene,()=>true);
 for(const quality of ['high','ultra']){
  garden.setQuality(quality);
  for(const far of [false,true]){
   garden.update(center.x,center.z,center.x+radius+(far?2000:0),center.z);
   const source=tile.geometry;
   assert(source instanceof T.IcosahedronGeometry);assert.equal(source.index,null);
   assert.equal(source.parameters.detail,far?1:2);assert(opaque().length>=3);
   const expected=hits();assert(expected.some(h=>h[0]===0));
   draw();draw();assert.equal(draws.length,1);
   const display=draws[0];
   assert(display.index);
   assert.equal(display.index.count,source.attributes.position.count);
   assert(display.attributes.position.count<source.attributes.position.count/3);
   const expanded=display.toNonIndexed();
   for(const key of ['position','normal','uv']){
    const bytes=(geometry:T.BufferGeometry)=>new Uint8Array(geometry.attributes[key].array.buffer);
    assert.deepEqual(bytes(expanded),bytes(source));
   }
   source.computeBoundingSphere();display.computeBoundingSphere();
   assert.deepEqual(display.boundingSphere,source.boundingSphere);
   assert.equal(tile.geometry,source);assert.equal(source.index,null);assert.deepEqual(hits(),expected);
  }
 }
 tile.geometry.setDrawRange(0,3);draw();assert.equal(draws.length,opaque().length);
 tile.geometry.setDrawRange(0,Infinity);draw();assert.equal(draws.length,1);
 tile.geometry.attributes.normal.needsUpdate=true;draw();
 assert.equal(draws.length,opaque().length);assert(draws.every(g=>g===tile.geometry));
});
