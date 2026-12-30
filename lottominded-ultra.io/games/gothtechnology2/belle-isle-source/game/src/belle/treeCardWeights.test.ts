import test from 'node:test';
import assert from 'node:assert/strict';
import {refreshCardWeights,treeCardRange,treeCardWeight} from './treeCardRange.ts';

test('card refresh preserves camera and horizon boundaries and signals only actual Float32 changes',()=>{
 for(const [split,flight,ultra] of [[false,false,false],[true,false,false],[false,true,false],[false,false,true]]){
  const range=treeCardRange(7,split,false,false,flight,ultra)!;
  for(const horizon of [850,1300,1550,2100,Infinity]){
   const plants=[0,range.start,range.end,(range.start+range.end)/2,Number.isFinite(horizon)?horizon:5000]
    .flatMap(r=>[-1,-1e-8,0,1e-8,1].flatMap(delta=>[{x:r+delta,z:0},{x:0,z:r+delta}]));
   const weights=new Float32Array(plants.length);
   for(const [x,z] of [[0,0],[0,0],[222,401],[307,555],[265,467],[602,1087],[-120,512],[0,0]]){
    const expected=Float32Array.from(plants,p=>treeCardWeight(Math.sqrt((p.x-x)**2+(p.z-z)**2),range,horizon));
    const changed=expected.some((value,i)=>value!==weights[i]);
    assert.equal(refreshCardWeights(weights,plants,x,z,range,horizon),changed);
    assert.deepEqual(new Uint32Array(weights.buffer),new Uint32Array(expected.buffer));
    assert.equal(refreshCardWeights(weights,plants,x,z,range,horizon),false);
   }
  }
 }
});
