import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {fillMapleLeaves} from './sunsetGarden.ts';

test('packed canopy matches all 228,000 original maple transforms, colors and random calls',()=>{
 const tones=[0xeaae25,0x76933b,0xc28019,0x9f9b2f,0xf1b730,0x658441].map(hex=>new T.Color().setHex(hex));
 const lobes=Array.from({length:10},(_,i)=>new T.Vector3(-4.7*i,15-i,1247+i));
 const random=()=>{let seed=209584;return ()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296;};
 const rand=random(),next=random(),node=new T.Object3D(),color=new T.Color();
 const geo=new T.BufferGeometry(),mat=new T.MeshBasicMaterial();
 const expected=new T.InstancedMesh(geo,mat,7200),actual=new T.InstancedMesh(geo,mat,7200);
 for(let i=0;i<95;i++){
  if(i%3===0)actual.count=expected.count=0;
  const radius=5.2+i*.026;
  for(let j=0;j<2400;j++){
   const c=lobes[j%10],a=rand()*Math.PI*2,v=rand()*2-1,s=Math.sqrt(1-v*v),r=Math.pow(rand(),.48)*radius*.65;
   node.position.set(c.x+Math.cos(a)*s*r,c.y+v*r*.76,c.z+Math.sin(a)*s*r);
   node.rotation.set((rand()-.5)*1.5,rand()*Math.PI*2,(rand()-.5)*1.3);
   node.scale.setScalar(1+rand()*1.2);node.updateMatrix();expected.setMatrixAt(expected.count,node.matrix);
   color.copy(tones[(i+Math.floor(rand()*2.3))%tones.length]).multiplyScalar(.82+rand()*.33);
   expected.setColorAt(expected.count++,color);
  }
  fillMapleLeaves(actual,2400,lobes,radius,tones,i,next);
  assert.equal(actual.count,expected.count);
  assert.deepEqual(actual.instanceMatrix.array,expected.instanceMatrix.array);
  assert.deepEqual(actual.instanceColor!.array,expected.instanceColor!.array);
 }
 assert.equal(next(),rand());
});
