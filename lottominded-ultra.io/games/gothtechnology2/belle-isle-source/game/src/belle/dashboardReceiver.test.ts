import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {keys,dashboardSize,radioKeyAt,receiverFit,receiverGeometry} from './dashboardReceiver.ts';

for(const [car,fit] of Object.entries(receiverFit)){
 test(car+' dashboard rays hit individual switches on the sprung interior',()=>{
  const mesh=new T.Mesh(receiverGeometry(fit),new T.MeshBasicMaterial());
  mesh.position.set(0,fit.y,fit.z);mesh.rotation.y=Math.PI;
  const cabin=new T.Group();cabin.add(mesh);
  cabin.position.set(130,2.24,201);cabin.rotation.set(.11,1.1,-.14);
  cabin.updateMatrixWorld(true);
  const from=cabin.localToWorld(car==='chrysler'?new T.Vector3(.39,1.23,-.34):new T.Vector3(.43,1.23,.19));
  const ray=new T.Raycaster();
  const hit=(u:number,v:number)=>{
   const point=mesh.localToWorld(new T.Vector3((u-.5)*fit.width,(v-.5)*fit.height,.002));
   ray.set(from,point.sub(from).normalize());
   const uv=ray.intersectObject(mesh,false)[0]?.uv;
   assert.ok(uv);
   return radioKeyAt(uv.x,uv.y);
  };
  assert.equal(hit(.5,.76),-1,'tap the display to focus without changing playback');
  assert.deepEqual(keys.map(k=>k.name),['quieter','previous','toggle','next','louder','WDET','WJLB','WWJ','WJR','WXYT']);
  for(const [i,k] of keys.entries())assert.equal(hit(k.x+k.w/2,1-k.y-k.h/2),i,k.name);
  mesh.geometry.dispose();mesh.material.dispose();
 });
 test(car+' radio keeps the road visible and ten large targets between driving controls',()=>{
  for(const [w,h] of [[1140,700],[920,782],[390,844],[844,390],[1366,1024],[390,340]]){
   const {width,height,narrow,short}=dashboardSize(w,h);
   if(!narrow){
    assert.ok(width+(short?62:0)<=w-300);
    assert.ok(height+(short?5:58)<=h*.56);
   }
   assert.ok(width<w&&height<h);
   for(const k of keys){
    assert.ok(k.w*width>=44&&k.h*height>=44);
    assert.ok(k.y+k.h<1&&k.x+k.w<1);
   }
  }
 });
}
