import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {spanMirror} from './spanMirror.mjs';
import {addMacArthurSpandrels} from './macArthurSpandrels.ts';

// Use Three's real Reflector with a CPU renderer that inspects each submitted
// range. Independently test the original triangles in homogeneous clip space.
function checkOmissions(g,clip,begin,end){
 const p=g.attributes.position.array,index=g.index?.array,point=new T.Vector4();
 for(let i=begin;i<end;i+=3){
  let mask=15;
  for(let j=i;j<i+3;j++){
   const k=(index?index[j]:j)*3;
   const {x,y,w}=point.set(p[k],p[k+1],p[k+2],1).applyMatrix4(clip);
   mask&=(x>w?1:0)|(x< -w?2:0)|(y>w?4:0)|(y< -w?8:0);
  }
  if(!mask)assert.fail('Potentially visible reflection triangle removed at '+i);
 }
}
function harness(bridge){
 const world=new T.Scene(),sun=new T.Vector3(.1,.8,.3);
 world.userData.dayProbe={islandPhoto:{value:1}};
 const inputs=[];
 bridge.traverse(o=>{if(o.isMesh&&/^MacArthur[ _]/i.test(o.name)&&!/rail|lamp/i.test(o.name))inputs.push(o);});
 let target=null,width,hook=()=>{},renders=0;
 const renderer={
  xr:{enabled:true,isPresenting:false},shadowMap:{autoUpdate:true,needsUpdate:true},
  capabilities:{maxTextureSize:4096},domElement:new EventTarget(),state:{buffers:{depth:{setMask(){}}}},
  getClearAlpha:()=>1,setClearAlpha(){},getRenderTarget:()=>target,setRenderTarget(t){target=t;},
  render(scene,camera){
   assert.equal(target.width,width);assert.equal(target.height,width/2);
   scene.updateMatrixWorld();renders++;
   const meshes=scene.children.filter(o=>o.isMesh);
   assert.equal(meshes.length,inputs.length);
   for(const [i,obj] of meshes.entries()){
    const g=obj.geometry,m=obj.material;
    obj.onBeforeRender(this,scene,camera,g,m,null);
    hook(obj,camera,inputs[i]);
    obj.onAfterRender(this,scene,camera,g,m,null);
    assert.deepEqual(g.drawRange,{start:0,count:Infinity});
   }
  }
 };
 const mirror=spanMirror(world,bridge,renderer);
 return {renderer,draw(cam,ultra,observe){
  width=ultra?1536:768;hook=observe;const previous=renders;
  mirror(cam,sun,'high',ultra);
  assert.equal(renderer.shadowMap.needsUpdate,true);assert.equal(renderer.shadowMap.autoUpdate,true);
  assert.equal(renderer.xr.enabled,true);assert.equal(target,null);
  return renders-previous;
 }};
}
test('the reflected MacArthur spans keep every potentially visible triangle in authored order at High and Ultra',async()=>{
 const loader=new GLTFLoader();
 loader.register(()=>({name:'structural-image-skip',loadTexture:()=>Promise.resolve(new T.Texture())}));
 const bytes=readFileSync(new URL('../../public/belle/landmarks.glb',import.meta.url));
 const {scene}=await loader.parseAsync(Uint8Array.from(bytes).buffer,'');
 const data=JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url)));
 addMacArthurSpandrels(scene,data.bridge);
 const {draw}=harness(scene);
 for(const ultra of [false,true]){
  let skipped=0,examined=0;
  for(const [x,y,z,dx,dy,dz] of [[45,10,81,4,-1.7,7.225],[250,13,452,4,-1.7,7.225],
   [405,12,731,4,-1.7,7.225],[414,12,748,-4,-1.7,-7],[320,63,399,-72,-60,28],
   [292,2,486,-42,4,-30],[166,28,429,35,2,-7],[307,38,630,0,32,-11]]){
   const camera=new T.PerspectiveCamera(60,1194/740,.08,22000);
   camera.position.set(x,y,z);camera.lookAt(x+dx,y+dy,z+dz);
   const calls=draw(camera,ultra,(mesh,reflected,original)=>{
    const g=mesh.geometry,source=original.geometry;
    assert.notEqual(g,source);assert.equal(g.index,source.index);
    for(const [key,attribute] of Object.entries(source.attributes))assert.equal(g.attributes[key],attribute);
    assert.equal(mesh.material,original.material);
    assert.deepEqual(source.drawRange,{start:0,count:Infinity});
    const size=g.index?.count??g.attributes.position.count;
    const {start,count}=g.drawRange;
    assert.ok(start>=0&&count>=0&&start+count<=size&&start%3===0&&count%3===0);
    const clip=new T.Matrix4().multiplyMatrices(reflected.projectionMatrix,reflected.matrixWorldInverse).multiply(mesh.matrixWorld);
    checkOmissions(source,clip,0,start);checkOmissions(source,clip,start+count,size);
    skipped+=size-count;examined+=size;
   });
   assert.equal(calls,1);
  }
  assert.equal(examined,8*168200*3);assert.ok(skipped>0);
 }
});
test('a changed surface or buffer restores full reflection submission and XR skips as before',()=>{
 const group=new T.Group(),source=new T.BufferGeometry(),material=new T.MeshStandardMaterial();
 const pos=new T.BufferAttribute(new Float32Array(3*768),3);
 for(let i=0;i<768;i++)pos.setXYZ(i,110,6,185);
 source.setAttribute('position',pos);
 const mesh=new T.Mesh(source,material);mesh.name='MacArthur_Patinated_bronze';group.add(mesh);
 const {draw,renderer}=harness(group);
 function shot(expected){
  const cam=new T.PerspectiveCamera(60,1,.1,5000);
  cam.position.set(300,10,550);cam.lookAt(304,9,558);
  return draw(cam,false,copy=>assert.equal(copy.geometry.drawRange.count,expected));
 }
 assert.equal(shot(0),1);
 material.displacementMap=new T.Texture();assert.equal(shot(Infinity),1);
 material.displacementMap=null;pos.needsUpdate=true;assert.equal(shot(Infinity),1);
 renderer.xr.isPresenting=true;assert.equal(shot(0),0);
});

test('interior gaps preserve every clip-space candidate and the original material at both mirror sizes',async()=>{
 const loader=new GLTFLoader();
 loader.register(()=>({name:'structural-image-skip',loadTexture:()=>Promise.resolve(new T.Texture())}));
 const bytes=readFileSync(new URL('../../public/belle/landmarks.glb',import.meta.url));
 const {scene}=await loader.parseAsync(Uint8Array.from(bytes).buffer,'');
 const data=JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url)));
 addMacArthurSpandrels(scene,data.bridge);
 const {draw,renderer}=harness(scene);
 const intervals=new Map();
 renderer.renderBufferDirect=(camera,root,g,m,mesh,group)=>{
  assert.equal(root,mesh.parent);assert.equal(g,mesh.geometry);assert.equal(m,mesh.material);assert.equal(group,null);
  const log=intervals.get(mesh);
  assert.equal(camera,log.camera);
  log.ranges.push({...g.drawRange});
 };
 for(const ultra of [false,true]){
  let splits=0,inside=0;
  for(const [x,y,z,dx,dy,dz] of [[45,10,81,4,-1.7,7.225],[154,12,278,4,-1.7,7.225],[298,13,539,4,-1.7,7.225],
   [394,10,712,4,-1.7,7.225],[414,12,748,-4,-1.7,-7],[292,2,486,-42,4,-30],[307,38,630,0,32,-11]]){
   const camera=new T.PerspectiveCamera(60,1440/900,.08,22000);
   camera.position.set(x,y,z);camera.lookAt(x+dx,y+dy,z+dz);intervals.clear();
   assert.equal(draw(camera,ultra,(mesh,view,source)=>{
    assert.equal(mesh.material,source.material);
    intervals.set(mesh,{camera:view,ranges:[{...mesh.geometry.drawRange}]});
   }),1);
   for(const [mesh,{camera:view,ranges}] of intervals){
    const g=mesh.geometry,size=g.index?.count??g.attributes.position.count;
    const clip=new T.Matrix4().multiplyMatrices(view.projectionMatrix,view.matrixWorldInverse).multiply(mesh.matrixWorld);
    assert.ok(ranges.length<=4);
    let end=0;
    for(const [i,{start,count}] of ranges.entries()){
     assert.ok(start>=end&&count>=0&&start+count<=size&&start%3===0&&count%3===0);
     checkOmissions(g,clip,end,start);
     if(i>0){assert.ok(start-end>=2048*3);inside+=start-end;splits++;}
     end=start+count;
    }
    checkOmissions(g,clip,end,size);
   }
  }
  assert.ok(splits>0&&inside>0);
 }
});

test('a failed extra reflection draw always restores its private range',()=>{
 const root=new T.Group(),g=new T.BufferGeometry(),m=new T.MeshStandardMaterial();
 const pos=new T.Float32BufferAttribute(new Float32Array(96*66*3),3);
 for(let i=0;i<pos.count;i++)pos.setXYZ(i,200,6,i<96||i>=96*65?445:250);
 g.setAttribute('position',pos);
 const mesh=new T.Mesh(g,m);mesh.name='MacArthur_Patinated_bronze';root.add(mesh);
 const {renderer,draw}=harness(root);
 const camera=new T.PerspectiveCamera(60,1,.08,22000);
 camera.position.set(200,10,350);camera.lookAt(200,6,445);
 let copy;
 renderer.renderBufferDirect=()=>{throw Error('interrupted reflection');};
 assert.throws(()=>draw(camera,false,obj=>{copy=obj;}),/interrupted reflection/);
 assert.deepEqual(copy.geometry.drawRange,{start:0,count:Infinity});
 assert.deepEqual(mesh.geometry.drawRange,{start:0,count:Infinity});
});

test('limited reflection splits omit the three largest clipped intervals in source order, preferring earlier ties',()=>{
 // One in-view block separates each pair of offscreen intervals. End with
 // a partial block so the last split must retain the final triangle.
 for(const sizes of [[64,65,66,240],[180,64,81,68,98,80],[63,64,64,64,64],[67,65,66,82,66,84,68,99,70]]){
  const root=new T.Group(),g=new T.BufferGeometry(),m=new T.MeshStandardMaterial();
  const step=96,blocks=sizes.reduce((sum,n)=>sum+n+1,0);
  const pos=new T.Float32BufferAttribute(new Float32Array((blocks*step+3)*3),3);
  const gaps=[];
  let at=0;
  for(const n of sizes){
   const start=at+step,end=start+n*step;
   for(;at<end;at++)pos.setXYZ(at,200+(at%3)*.1,6+(at%2)*.1,at<start?445:250);
   gaps.push({start,end});
  }
  for(;at<pos.count;at++)pos.setXYZ(at,200+(at%3)*.1,6+(at%2)*.1,445);
  g.setAttribute('position',pos);
  const mesh=new T.Mesh(g,m);mesh.name='MacArthur_Patinated_bronze';root.add(mesh);
  const {renderer,draw}=harness(root),camera=new T.PerspectiveCamera(60,1,.08,22000);
  camera.position.set(200,10,350);camera.lookAt(200,6,445);
  const chosen=gaps.filter(gap=>gap.end-gap.start>=64*step)
   .sort((a,b)=>(b.end-b.start)-(a.end-a.start)).slice(0,3).sort((a,b)=>a.start-b.start);
  const expected=[];let start=0;
  for(const gap of chosen){expected.push({start,count:gap.start-start});start=gap.end;}
  expected.push({start,count:pos.count-start});
  const ranges=[];
  renderer.renderBufferDirect=(_camera,_scene,geometry)=>ranges.push({...geometry.drawRange});
  assert.equal(draw(camera,true,obj=>ranges.push({...obj.geometry.drawRange})),1);
  assert.deepEqual(ranges,expected);
  assert.deepEqual(g.drawRange,{start:0,count:Infinity});
 }
});
