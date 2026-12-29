import test from 'node:test';
import assert from 'node:assert/strict';
import {collectShipWakes,createFishWakeBridge,sampleAuthoredWaterCurrent,type PhysicalShipWake} from './aquaticEnvironment.ts';

const wake=(x:number):PhysicalShipWake=>({x,z:0,dx:0,dz:1,length:9,width:2,power:.7});
test('bounded wake collection equals the original array selection and preserves source identities',()=>{
 const player=wake(1),traffic=[wake(2),wake(3),wake(4),wake(5),wake(6)],out:PhysicalShipWake[]=[];
 for(const fleet of [undefined,null,[],[wake(7)],[wake(7),wake(8),wake(9),wake(10),wake(11)]])for(const p of [null,player]){
  const expected=[...(fleet??(p?[p]:[])),...traffic].slice(0,4);
  assert.equal(collectShipWakes(out,p,fleet,traffic),out);
  assert.deepEqual(out,expected);for(let i=0;i<expected.length;i++)assert.equal(out[i],expected[i]);
 }
 assert.equal(collectShipWakes(out,null,undefined,[]).length,0);
});
test('fish consume actual wake positions, water bodies and submersible source depth with reused storage',()=>{
 const bridge=createFishWakeBridge(x=>x<0?1.05:0),source=[wake(1),wake(-1),{...wake(2),waterY:0,y:-6}];
 const first=bridge.update(source),slots=first.slice();
 assert.deepEqual(first.map(w=>[w.waterY,w.y]),[[0,0],[1.05,1.05],[0,-6]]);
 source[0].x=12;bridge.update(source);assert.equal(first[0],slots[0]);assert.equal(first[0].x,12);
 bridge.update([source[2]]);assert.equal(first.length,1);assert.equal(first[0].y,-6);
 bridge.update([source[0]]);assert.equal(first[0].y,0,'a former submarine slot cannot retain stale depth');
 bridge.update([]);assert.equal(first.length,0);
 assert.equal(bridge.update(Array.from({length:8},(_,i)=>wake(i))).length,4);
});
test('the shared authored current is bounded and leaves inland or invalid datums still',()=>{
 const out={x:99,z:99};assert.equal(sampleAuthoredWaterCurrent(0,out),out);assert(Math.hypot(out.x,out.z)<.15);
 for(const y of [1.05,NaN,Infinity]){sampleAuthoredWaterCurrent(y,out);assert.deepEqual(out,{x:0,z:0});}
});
