import test from 'node:test';
import assert from 'node:assert/strict';
import {dogWaterFollowAnchor} from './dogFollowAnchor.ts';
import {companionAnchor} from './companionSafety.ts';
import type {DogWaterEnvironment} from './dogSwimming.ts';

const dry={x:-3,z:0,headingY:0,speed:0};
const environment:DogWaterEnvironment={sample(x,z){if(x<0)return{floor:2,surface:0,wet:false,dx:0,dz:0,tag:'Ground'};if(x>15)return null;return{floor:-2,surface:.12,wet:true,dx:0,dz:0,tag:'Water-Surface'};},clear:()=>true};
test('Follow accepts the same immersed authoritative hero pose used by Come, without extending a flyover into water',()=>{
 for(const y of [-1.8,-.7,0,.12]){
  const rider={x:4,y,z:1,headingY:.4,speed:1.2},shore=companionAnchor(dry,rider,false,-2);
  assert.deepEqual(dogWaterFollowAnchor(shore,rider,environment),{x:4,z:1,headingY:.4,speed:1.2});
 }
 for(const y of [.3,2,14,-3,NaN]){
  const rider={x:4,y,z:1,headingY:.4,speed:1.2};assert.equal(dogWaterFollowAnchor(dry,rider,environment),dry);
 }
 const swimmer={x:4,y:-.7,z:1,headingY:.4,speed:1.2};assert.equal(dogWaterFollowAnchor(dry,swimmer,environment,true),dry,'A vehicle transfer retains the dry anchor');
 assert.equal(dogWaterFollowAnchor(dry,{...swimmer,x:30},environment),dry,'No water entry outside an authored route');
 const land={x:-4,y:2,z:1,headingY:.4,speed:1.2},anchor=companionAnchor(dry,land,true,2);assert.equal(dogWaterFollowAnchor(anchor,land,environment),anchor,'Ordinary land follow remains unchanged');
});
