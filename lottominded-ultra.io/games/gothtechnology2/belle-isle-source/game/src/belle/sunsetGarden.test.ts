import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from 'three';
import {ParkTerrain,segment,type ParkMap} from './terrain.ts';
import {addSunsetGarden,trimOffscreenFlowerRows} from './sunsetGarden.ts';
import {mapleDetail,mapleOutline,mapleOutlineError,prepareMapleSilhouette,useDistantMaple} from './distantMaple.ts';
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
 const canopy= garden.root.getObjectByName('Reference full autumn maple canopies')!;
 const tiles=canopy.children as T.InstancedMesh[];
 assert(tiles.length>1);
 assert.equal(tiles.reduce((total,tile)=>total+tile.count,0),garden.stats.leaves);
 for(const tile of tiles){assert(tile.frustumCulled&&tile.castShadow&&tile.receiveShadow);assert(tile.boundingSphere!.radius<65);}
 const tile=tiles[0],geo=tile.geometry,range=geo.drawRange.count;
 const renderer={xr:{isPresenting:false},getRenderTarget:()=>null,getContext:()=>({getContextAttributes:()=>({antialias:true})}),getDrawingBufferSize:(v:T.Vector2)=>v.set(1440,900)} as unknown as T.WebGLRenderer;
 const camera=new T.PerspectiveCamera(60,1440/900,.1,8000);
 const view=(distance:number,offsetX=0)=>{
  camera.position.copy(tile.boundingSphere!.center);camera.position.z+=distance;
  camera.position.x+=offsetX;
  camera.updateMatrixWorld();tile.onBeforeRender(renderer,scene,camera,geo,tile.material as T.Material,null!);
 };
 view(80);assert.deepEqual(geo.drawRange,{start:0,count:range});
 view(630,540);assert.deepEqual(geo.drawRange,{start:range+6,count:12});
 tile.onAfterRender(renderer,scene,camera,geo,tile.material as T.Material,null!);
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

test('the same maple uses the half-pixel criterion at the center and edge of the view',()=>{
 const d=makeMapleDetail(),mesh=new T.InstancedMesh(d.geometry,new T.MeshStandardMaterial(),1);
 const renderer={xr:{isPresenting:false},getRenderTarget:()=>null,getContext:()=>({getContextAttributes:()=>({antialias:false})}),getDrawingBufferSize:(v:T.Vector2)=>v.set(1440,900)} as unknown as T.WebGLRenderer;
 const camera=new T.PerspectiveCamera(60,1440/900,.1,8000),scene=new T.Scene();
 useDistantMaple(mesh,d);
 for(const [x,z,count] of [[0,-600,6],[450,-600,d.originalCount],[0,-100,d.originalCount]]){
  mesh.boundingSphere=new T.Sphere(new T.Vector3(x,0,z),5);
  mesh.onBeforeRender(renderer,scene,camera,d.geometry,mesh.material as T.Material,null!);
  assert.equal(d.geometry.drawRange.count,count);
  mesh.onAfterRender(renderer,scene,camera,d.geometry,mesh.material as T.Material,null!);
  assert.deepEqual(d.geometry.drawRange,{start:0,count:d.originalCount});
 }
});

test('the masked maple folds retain the authored leaf at close range and in render targets',()=>{
 const detail=makeMapleDetail(),material=new T.MeshStandardMaterial();
 prepareMapleSilhouette(material);
 const shader={uniforms:{},vertexShader:T.ShaderLib.standard.vertexShader,fragmentShader:T.ShaderLib.standard.fragmentShader} as Parameters<T.Material['onBeforeCompile']>[0];
 const renderer={xr:{isPresenting:false},getRenderTarget:()=>offscreen,getContext:()=>({getContextAttributes:()=>({antialias:true})}),getDrawingBufferSize:(v:T.Vector2)=>v.set(1440,900)} as unknown as T.WebGLRenderer;
 material.onBeforeCompile(shader,renderer);
 assert.match(shader.vertexShader,/vMapleMasked=mapleMasked; vMapleUV=uv/);
 assert.match(shader.fragmentShader,/if\(vMapleMasked>\.5\)diffuseColor\.a\*=texture2D/);
 const mask=shader.uniforms.mapleSilhouette.value as T.DataTexture;
 const samples=mask.image.data as Uint8Array,width=mask.image.width,height=mask.image.height;
 assert.equal(samples[0],0,'the padded corner stays clear');
 assert.equal(samples[Math.floor(height/2)*width+Math.floor(width/2)],255,'the leaf centre stays opaque');
 assert(samples.some(value=>value>0&&value<255),'rasterized leaf edges retain fractional coverage');

 const camera=new T.PerspectiveCamera(60,1440/900,.1,8000),scene=new T.Scene();
 const mesh=new T.InstancedMesh(detail.geometry,material,1);
 useDistantMaple(mesh,detail);
 let offscreen:T.WebGLRenderTarget|null=null;
 const expectRange=(depth:number,start:number,count:number)=>{
  mesh.boundingSphere=new T.Sphere(new T.Vector3(0,0,-depth),5);
  mesh.onBeforeRender(renderer,scene,camera,detail.geometry,material,null!);
  assert.deepEqual(detail.geometry.drawRange,{start,count});
  mesh.onAfterRender(renderer,scene,camera,detail.geometry,material,null!);
  assert.deepEqual(detail.geometry.drawRange,{start:0,count:detail.originalCount});
 };
 assert.equal(detail.middleCount,12);
 expectRange(100,0,detail.originalCount);
 expectRange(300,detail.originalCount+detail.farCount,detail.middleCount);
 expectRange(600,detail.originalCount,detail.farCount);
 offscreen=new T.WebGLRenderTarget(32,32);
 expectRange(300,0,detail.originalCount);
 offscreen.dispose();
});
