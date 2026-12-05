import test from 'node:test';
import assert from 'node:assert/strict';
import {ISLAND_FLEET_KINDS,ISLAND_FLEET_LIMIT,planIslandFleet,createTrafficFleetManager} from './roadFleetManager.mjs';
const makeRoute=(length,z=0,name='Belle Isle Drive',loop=true)=>{
 const edge={r:{name}},base={y:2,z,dx:1,dz:0,pitch:0,limit:11,e:edge};
 return {length,loop,events:[],p:[{...base,x:0,s:0},{...base,x:length,s:length}]};
};
test('exactly ten traffic slots include two Cadillacs and eight Chrysler 300s',()=>{
 const fleet=planIslandFleet([makeRoute(2400)]);
 assert.equal(fleet.length,ISLAND_FLEET_LIMIT);
 assert.deepEqual(fleet.map(v=>v.kind),ISLAND_FLEET_KINDS);
 assert.equal(new Set(fleet.map(v=>v.id)).size,10);
 assert(fleet.every((v,i)=>i===0||v.activateAfter>fleet[i-1].activateAfter));
 for(let i=0;i<fleet.length;i++)for(let j=0;j<i;j++)
  assert(Math.hypot(fleet[i].pose.x-fleet[j].pose.x,fleet[i].pose.z-fleet[j].pose.z)>=16);
});
test('primary island paths take precedence over Jefferson through traffic',()=>{
 const fleet=planIslandFleet([makeRoute(4000,12,'East Jefferson Avenue'),makeRoute(2000,220,'Belle Isle Drive')]);
 assert.equal(fleet.length,10);
 assert(fleet.every(v=>v.pose.z===220));
 assert.equal(planIslandFleet([makeRoute(2000)],50).length,10);
 assert.equal(planIslandFleet([makeRoute(2000)],0).length,0);
});
test('staggered launch never occupies another moving car or the player',()=>{
 const fleet=planIslandFleet([makeRoute(2400)]),manager=createTrafficFleetManager(fleet);
 manager.update(100,[{x:fleet[1].pose.x,z:fleet[1].pose.z}]);
 assert.equal(manager.stats().active,1);
 manager.update(103,[{x:fleet[1].pose.x,z:fleet[1].pose.z}]);
 assert.equal(fleet[1].state,'staged');
 manager.update(104,[]);
 assert.equal(fleet[1].state,'driving');
 manager.update(122,[]);
 assert.equal(manager.stats().total,10);
 assert.equal(manager.stats().active,10);
});
test('critical density parks at most two and releases only when clear',()=>{
 const cars=Array.from({length:10},(_,i)=>({id:String(i),pose:{x:i*10,z:0},state:'driving',speed:4,activateAfter:0,parkedUntil:0}));
 const manager=createTrafficFleetManager(cars);
 manager.update(0,[]);
 assert.equal(manager.stats().total,10);
 assert.equal(manager.stats().parked,1);
 assert.equal(manager.stats().critical,true);
 manager.update(1.5,[]);
 assert(manager.stats().parked<=2);
 cars.forEach((v,i)=>{v.pose={x:i*100,z:0};});
 manager.update(15,[{x:cars.find(v=>v.state==='parked').pose.x,z:0}]);
 assert(manager.stats().parked>=1,'blocked park release must not put a car on top of the player');
 manager.update(17,[]);
 assert.equal(manager.stats().parked,0);
 assert.equal(manager.stats().total,10);
});
