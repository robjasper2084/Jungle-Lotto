import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from 'three';
import {addMacArthurSpandrels} from './macArthurSpandrels.ts';
import {cullMacArthurSpans} from './macArthurSpanCulling.ts';

test('spandrel run rejection keeps exact colour and shadow draw ranges with fewer box tests',()=>{
 const {bridge}=JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8'));
 const root=new T.Scene();
 addMacArthurSpandrels(root,bridge);
 const mesh=root.children[0],source=mesh.geometry,position=source.getAttribute('position');
 assert.equal(source.index,null);
 const count=position.count,blockSize=192;
 const boxes=Array.from({length:Math.ceil(count/blockSize)},()=>new T.Box3());
 const v=new T.Vector3();
 for(let i=0;i<count;i++)boxes[Math.floor(i/blockSize)].expandByPoint(v.fromBufferAttribute(position,i));
 for(const box of boxes)box.expandByScalar(.01);
 assert(boxes.length>64,'fixture must exercise procedural arch/cutwater block ordering');
 cullMacArthurSpans(root);const display=mesh.geometry;
 assert.notEqual(display,source);assert.equal(display.index.count,count);
 // Compare every authored index tuple, not only the aggregate triangle count.
 for(const name of ['position','normal','uv']){
  const before=source.getAttribute(name),after=display.getAttribute(name);
  for(let i=0;i<before.count;i++)for(let c=0;c<before.itemSize;c++)
   assert.equal(after.array[display.index.getX(i)*after.itemSize+c],before.array[i*before.itemSize+c]);
 }
 const renderer={xr:{isPresenting:false},getRenderTarget:()=>null};
 const eye=new T.PerspectiveCamera(65,16/9,.05,4200);
 const light=new T.OrthographicCamera(-55,55,55,-55,.1,450),depth=new T.MeshDepthMaterial();
 const along=new T.Vector3(bridge.b[0]-bridge.a[0],0,bridge.b[1]-bridge.a[1]).normalize();
 const across=new T.Vector3(along.z,0,-along.x);
 const authoredMesh=new T.Mesh(source,mesh.material);
 let rayHits=0;
 const comparePicking=()=>{
  authoredMesh.position.copy(mesh.position);authoredMesh.quaternion.copy(mesh.quaternion);authoredMesh.updateMatrixWorld(true);
  for(const fraction of [.16,.4,.62,.85]){
   const point=new T.Vector3(bridge.a[0],7,bridge.a[1]).addScaledVector(along,bridge.length*fraction).applyMatrix4(mesh.matrixWorld);
   const side=across.clone().transformDirection(mesh.matrixWorld);
   const ray=new T.Raycaster(point.clone().addScaledVector(side,40),side.clone().negate());
   const expected=ray.intersectObject(authoredMesh).map(hit=>[hit.distance,hit.faceIndex]);
   assert.deepEqual(ray.intersectObject(mesh).map(hit=>[hit.distance,hit.faceIndex]),expected);
   rayHits+=expected.length;
   assert.equal(mesh.geometry,display);
  }
 };
 let referenceTests=0,actualTests=0,queries=0,zero=0;
 const compare=(camera,shadow)=>{
  camera.updateMatrixWorld();
  const frustum=new T.Frustum().setFromProjectionMatrix(new T.Matrix4()
   .multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).multiply(mesh.matrixWorld),
   camera.coordinateSystem,camera.reversedDepth);
  let first=0,last=boxes.length-1;
  const intersects=box=>{referenceTests++;return frustum.intersectsBox(box)};
  while(first<=last&&!intersects(boxes[first]))first++;
  while(last>=first&&!intersects(boxes[last]))last--;
  const expected=first>last?{start:0,count:0}:{start:first*blockSize,count:Math.min(count,(last+1)*blockSize)-first*blockSize};
  if(!expected.count)zero++;
  // Count only the exact production hook calls. Always restore the prototype.
  const original=T.Frustum.prototype.intersectsBox;
  T.Frustum.prototype.intersectsBox=function(box){actualTests++;return original.call(this,box)};
  try{
   if(shadow)mesh.onBeforeShadow(renderer,root,eye,camera,display,depth,null);
   else mesh.onBeforeRender(renderer,root,camera,display,mesh.material,null);
  }finally{T.Frustum.prototype.intersectsBox=original;}
  assert.deepEqual(display.drawRange,expected);
  if(queries===21||queries===227){comparePicking();assert.deepEqual(display.drawRange,expected);}
  if(shadow)mesh.onAfterShadow(renderer,root,eye,camera,display,depth,null);
  else mesh.onAfterRender(renderer,root,camera,display,mesh.material,null);
  assert.deepEqual(display.drawRange,{start:0,count:Infinity});
  queries++;
 };
 for(const rotation of [0,.17]){
  mesh.rotation.y=rotation;mesh.position.set(rotation*70,0,-rotation*90);root.updateMatrixWorld(true);
  comparePicking();
  for(let i=0;i<=40;i++){
   const distance=-80+(bridge.length+160)*i/40;
   const p=new T.Vector3(bridge.a[0],12,bridge.a[1]).addScaledVector(along,distance);
   // Both directions and a side-on photo inspect actual authored span boxes.
   for(const heading of [0,Math.PI,.9,-.9]){
    eye.position.copy(p).addScaledVector(across,2);
    const direction=along.clone().applyAxisAngle(new T.Vector3(0,1,0),heading);direction.y=-.08;
    eye.lookAt(eye.position.clone().add(direction));compare(eye,false);
   }
   light.position.copy(p).add(new T.Vector3(-70,160,95));light.lookAt(p);compare(light,true);
  }
 }
 eye.position.set(10000,30,10000);eye.lookAt(11000,30,11000);compare(eye,false);
 assert(queries>400&&zero>0&&rayHits>0);
 // Reflection and XR continue using the full draw exactly as before.
 renderer.getRenderTarget=()=>({});mesh.onBeforeRender(renderer,root,eye,display,mesh.material,null);
 assert.deepEqual(display.drawRange,{start:0,count:Infinity});renderer.getRenderTarget=()=>null;
 renderer.xr.isPresenting=true;mesh.onBeforeRender(renderer,root,eye,display,mesh.material,null);
 assert.deepEqual(display.drawRange,{start:0,count:Infinity});
 mesh.onBeforeShadow(renderer,root,eye,light,display,depth,null);assert.deepEqual(display.drawRange,{start:0,count:Infinity});
 renderer.xr.isPresenting=false;mesh.customDepthMaterial=depth;
 mesh.onBeforeShadow(renderer,root,eye,light,display,depth,null);assert.deepEqual(display.drawRange,{start:0,count:Infinity});
 mesh.customDepthMaterial=undefined;depth.displacementMap=new T.Texture();
 mesh.onBeforeShadow(renderer,root,eye,light,display,depth,null);assert.deepEqual(display.drawRange,{start:0,count:Infinity});
 console.log(`exact draw-range queries: ${queries}; linear box tests: ${referenceTests}; actual box tests: ${actualTests}`);
 assert(actualTests<referenceTests*.8,'conservative runs must eliminate at least 20% of box tests for this authored fixture');
});
