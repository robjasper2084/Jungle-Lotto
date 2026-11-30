import test from 'node:test';
import assert from 'node:assert/strict';
import {phoneExteriorRouteObjective} from './staged-landmark-exterior-route-policy.mjs';
const aquarium={id:'107227742',target:{min:[1345.4098449882,2,1127.7273441438022],max:[1382.1501550118,11.822516441345215,1205.8886281462787],center:[1363.78,6.911258220672607,1166.8079861450406]}},conservatory={id:'107310050',target:{min:[1309.7413963424447,2,1134.1169007121584],max:[1355.2156806327953,27.875,1215.9966598702301],center:[1332.47853848762,14.9375,1175.0567802911942]}};
const front=Math.atan2(-Math.cos(.313),Math.sin(.313))+Math.PI/4;
test('phone priorities match the studied site geometry and the existing reviewed Conservatory sectors only',()=>{
 const original=structuredClone({aquarium,conservatory});
 for(const bearing of [front,front+Math.PI]){
  assert.equal(phoneExteriorRouteObjective(conservatory,'phone',bearing),'distance-then-turns');
  assert.equal(phoneExteriorRouteObjective(aquarium,'phone',bearing),'turns');
 }
 assert.deepEqual({aquarium,conservatory},original);
 for(const site of [aquarium,conservatory]){
  assert.equal(phoneExteriorRouteObjective(site,'desktop',front),null);
  assert.equal(phoneExteriorRouteObjective({...site,id:'other'},'phone',front),null);
  for(const key of ['min','max','center'])for(let i=0;i<3;i++){
   const changed=structuredClone(site);changed.target[key][i]+=1e-9;assert.equal(phoneExteriorRouteObjective(changed,'phone',front),null);
  }
 }
 for(const observation of [null,undefined,{}, {id:'107227742'}, {id:'107310050',target:{}}])assert.equal(phoneExteriorRouteObjective(observation,'phone',front),null);
 assert.equal(phoneExteriorRouteObjective(conservatory,'phone',front+.1),null);
});

test('sparse and inherited target coordinates fail closed to the original route objective',()=>{
 for(const site of [aquarium,conservatory])for(const key of ['min','max','center'])for(const inherited of [false,true]){
  const changed=structuredClone(site),values=new Array(3);
  if(inherited)Object.setPrototypeOf(values,Object.assign(Object.create(Array.prototype),{0:site.target[key][0],1:site.target[key][1],2:site.target[key][2]}));
  changed.target[key]=values;assert.equal(phoneExteriorRouteObjective(changed,'phone',front),null);
 }
});
