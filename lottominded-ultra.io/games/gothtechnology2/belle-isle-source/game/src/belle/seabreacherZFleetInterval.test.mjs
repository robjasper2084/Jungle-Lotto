import {test} from 'node:test';
import assert from 'node:assert/strict';
import {routeOriginBounds,encloseFleetInterval} from './seabreacherZFleetInterval.mjs';
const route={length:512,samples:Array.from({length:513},(_,i)=>({x:i,z:i===256?90:0}))};
const bounds={min:[-1,-2,-3],max:[1,4,3]};
const vessel={id:'fixture',length:6.5,width:2.5,speed:4,phase:0,route};
test('intermediate route knot included despite clear endpoints',()=>{
 const b=routeOriginBounds(route,255.2,256.8);assert.ok(b.maxZ>=90);
});
test('open route wrapping includes both ends without assuming continuity',()=>{
 const b=routeOriginBounds(route,511.9,512.1);assert.ok(b.minX<=0&&b.maxX>=512);
});
test('whole route span encloses every knot',()=>{
 const b=routeOriginBounds(route,900,1500);assert.ok(b.minX<=0&&b.maxX>=512&&b.maxZ>=90);
});
test('stationary interval contains the exact route origin',()=>{
 const b=routeOriginBounds(route,10.5,10.5);assert.ok(b.minX<=10.5&&b.maxX>=10.5);
});
test('unknown and reversed intervals are rejected',()=>{
 assert.throws(()=>routeOriginBounds(route,2,1));assert.throws(()=>routeOriginBounds({length:512,samples:[]},1,2));assert.throws(()=>encloseFleetInterval(vessel,bounds,0,2));
});
test('water and attitude range preserves all sampled rotated model corners',()=>{
 const b=encloseFleetInterval(vessel,bounds,0,1);
 for(const pitch of [-.2364,0,.2364])for(const roll of [-.558,0,.558])for(const yaw of [0,.7,1.5,3.14,5])for(const h of [-.2,0,1.05])for(const x of [-1,1])for(const y of [-2,4])for(const z of [-3,3]){
  const x1=Math.cos(roll)*x-Math.sin(roll)*y,y1=Math.sin(roll)*x+Math.cos(roll)*y;
  const y2=Math.cos(pitch)*y1-Math.sin(pitch)*z,z2=Math.sin(pitch)*y1+Math.cos(pitch)*z;
  const p=[2+Math.cos(yaw)*x1+Math.sin(yaw)*z2,h+y2,-Math.sin(yaw)*x1+Math.cos(yaw)*z2];
  assert.ok(p.every((v,i)=>v>=b.min[i]&&v<=b.max[i]));
 }
});
