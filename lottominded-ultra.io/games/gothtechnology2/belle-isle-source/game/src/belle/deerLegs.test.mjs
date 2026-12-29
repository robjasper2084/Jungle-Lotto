import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {makeHerd} from './deerHerd.mjs';
import {legProfile,poseLegs,prepareHooves,soleRadius} from './deerLegs.mjs';

test('the same four joints support each deer and all 24 cloven hooves meet the meadow',()=>{
 const scene=new T.Scene(),herd=makeHerd({scene,T,mergeGeometries,terrain:{height:()=>2}});
 herd.pose(0);
 scene.updateMatrixWorld(true);
 const point=new T.Vector3(),animals=herd.group.children.filter(child=>child.isSkinnedMesh);
 assert.equal(animals.length,6);
 for(const animal of animals){
  const {position,skinIndex,deerSurface}=animal.geometry.attributes;
  for(const id of [4,6,8,10]){
   const bone=animal.skeleton.bones[id];
   const profile=legProfile(id===6||id===10,id<7?-1:1);
   assert.deepEqual(bone.position.clone().add(bone.parent.position).toArray(),profile.joint);
   const claws=new Set();
   for(let i=0;i<position.count;i++){
    if(skinIndex.getX(i)!==id||deerSurface.getX(i)!==0||position.getY(i)>.001)continue;
    animal.getVertexPosition(i,point);
    assert(Math.abs(point.x-profile.sole[0])<=soleRadius+.00001);
    claws.add(Math.sign(point.z-profile.sole[2]));
    assert(Math.abs(point.applyMatrix4(animal.matrixWorld).y-2)<.00001);
   }
   assert.deepEqual([...claws].sort(),[-1,1]);
  }
 }
});

test('walking and bounding plant each foot, flex the right way and settle without drift',()=>{
 const point=new T.Vector3();
 for(const speed of [1.1,5.4])for(const s of [.57,1.05]){
  const legs=[];
  for(const side of [-1,1])for(const front of [false,true]){
   const profile=legProfile(front,side),hip=new T.Bone(),lower=new T.Bone();
   hip.position.fromArray(profile.hip);lower.position.fromArray(profile.joint).sub(hip.position);hip.add(lower);
   legs.push({profile,hip,lower,contact:0,lift:0});
  }
  const animal={legs,s,speed,stride:0,gait:0,lastStride:0};
  for(let frame=0;frame<480;frame++){
   animal.stride=speed*frame/240;
   const bob=poseLegs(animal);
   for(const leg of legs){
    const {profile,hip,lower}=leg;
    hip.updateMatrixWorld(true);
    point.fromArray(profile.sole).sub(new T.Vector3().fromArray(profile.joint)).applyMatrix4(lower.matrixWorld);
    const height=point.y+bob-soleRadius*Math.abs(Math.sin(hip.rotation.z+lower.rotation.z));
    assert(height>=-1e-8);
    if(height<1e-8){
     const x=animal.stride+s*point.x;
     if(leg.lastX!==undefined)assert(Math.abs(x-leg.lastX)<1e-7,'A planted foot slid');
     leg.lastX=x;leg.contact++;
    }else{
     leg.lastX=undefined;
     if(height>.07){
      assert(profile.front ? lower.rotation.z<0 : lower.rotation.z>0);
      leg.lift++;
     }
    }
   }
  }
  animal.speed=0;
  assert.equal(poseLegs(animal),0);
  for(const {hip,lower,profile,contact,lift} of legs){
   assert(contact>0&&lift>0);
   assert.equal(hip.rotation.z,0);assert.equal(lower.rotation.z,0);
   assert.deepEqual(hip.position.toArray(),profile.hip);
  }
 }
});

test('both claws pivot on the same planted tips, lift, and return to the exact meadow bind pose',t=>{
 const scene=new T.Scene(),herd=makeHerd({scene,T,mergeGeometries,terrain:{height:()=>0}});
 const p=new T.Vector3();
 let drift=0,roll=Infinity,flight=Infinity,feet=0,largestUpload=0;
 for(const root of herd.group.children.filter(o=>o.isSkinnedMesh)){
  const s=root.scale.x,{position,normal,skinIndex,deerSurface}=root.geometry.attributes;
  const start=position.array.slice(),normals=normal.array.slice();
  const legs=[4,6,8,10].map(id=>{
   const lower=root.skeleton.bones[id],hip=lower.parent;
   const profile=legProfile(id===6||id===10,id<7?-1:1),toe=[],heel=[],pad=[];
   for(let i=0;i<position.count;i++){
    if(skinIndex.getX(i)!==id||deerSurface.getX(i)!==0)continue;
    pad.push(i);
    if(position.getY(i)>.001)continue;
    const x=position.getX(i)-profile.sole[0];
    if(x>soleRadius-.001)toe.push(i);
    if(x<.001-soleRadius)heel.push(i);
   }
   assert.equal(toe.length,2);assert.equal(heel.length,2);
   return {profile,hip,lower,toe,heel,pad};
  });
  const articulate=prepareHooves(root,legs);
  root.rotation.y=0;
  const world=i=>root.getVertexPosition(i,p).applyMatrix4(root.matrixWorld);
  for(const [speed,length,duty] of [[1.1,.83,.58],[5.4,2.3,.235]]){
   const animal={s,speed,legs,stride:0,lastStride:0,gait:0};
   const anchors=new Map(),lifted=new Set(),rolling=new Set();
   let maxAir=0;
   for(let i=0;i<=240;i++){
    animal.stride=i/240*length*s;
    root.position.set(animal.stride,poseLegs(animal)*s,0);
    articulate();root.updateMatrixWorld(true);
    largestUpload=Math.max(largestUpload,position.updateRanges.reduce((n,r)=>n+r.count,0)/position.array.length);
    let floor=Infinity;
    for(const {profile,hip,lower,roll:angle,toe,heel,pad} of legs){
     const offset=(profile.front?(speed>2?.39:.25):0)+(profile.side>0?(speed>2?.085:.5):0);
     const phase=(i/240+1-offset)%1;
     assert(Math.abs(angle)<.55,'Pastern bent too far');
     assert(Math.abs(hip.position.y-profile.hip[1])<.095,'Leg separated from the torso');
     for(const j of pad)floor=Math.min(floor,world(j).y);
     for(let k=0;k<2;k++){
      const tip=toe[k],{x,y}=world(tip);
      if(phase>duty+.00001){
       anchors.delete(tip);
       if(y>.07*s)lifted.add(tip);
       continue;
      }
      assert(Math.abs(y)<.00001,'Toe floated during support');
      if(anchors.has(tip))drift=Math.max(drift,Math.abs(anchors.get(tip)-x));
      else anchors.set(tip,x);
      if(phase>duty*.95){
       roll=Math.min(roll,(world(heel[k]).y-y)/s);
       rolling.add(tip);
      }
     }
    }
    assert(floor>=-.00001,'A hoof penetrated the meadow');
    maxAir=Math.max(maxAir,floor/s);
   }
   if(speed>2)flight=Math.min(flight,maxAir);
   assert.equal(rolling.size,8);assert.equal(lifted.size,8);
   animal.speed=0;poseLegs(animal);articulate();
   assert.deepEqual(position.array,start);assert.deepEqual(normal.array,normals);
  }
  feet+=legs.length;
 }
 t.diagnostic(JSON.stringify({feet,drift,roll,flight,largestUpload}));
 assert.equal(feet,24);assert(drift<.00001);assert(roll>.02);
 assert(flight>.08);assert(largestUpload<.25);
});
