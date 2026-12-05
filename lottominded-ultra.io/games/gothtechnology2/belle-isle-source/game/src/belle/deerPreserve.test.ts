import test from 'node:test';
import assert from 'node:assert/strict';
import {planDeerPreserve,createDeerHerd,insideDeerPreserve,moveWithinPreserve,stepDeer,deerPreserveFenceBoxes,DEER_BODY_RADIUS,type DeerPreserve} from './deerPreserve.ts';
const landmarks=[{id:'368859182',name:'Nature Center',kind:'zoo',x:3127.02,z:-9.59}];
const preserve=planDeerPreserve({landmarks},()=>true)!;

test('preserve is tied to mapped Nature Center and fails closed on blocked interior cells',()=>{
 assert(preserve);assert.equal(preserve.minX,3095);assert.equal(preserve.maxZ,90);assert(preserve.gate.closed);
 assert.equal(planDeerPreserve({landmarks:[]},()=>true),null);
 assert.equal(planDeerPreserve({landmarks},(x,z)=>x!==3110||z!==80),null);
 assert.match(preserve.provenance,/not a surveyed enclosure/);
});
test('continuous full-body motion stops at first fence contact even on long corner steps',()=>{
 const center=preserve.center;
 for(const [dx,dz] of [[1000,1],[-1,1000],[-1000,-1000],[1000,-1000],[0,1000],[0,-1000]]){
  const moved=moveWithinPreserve(preserve,center,dx,dz);assert(moved.blocked);assert(insideDeerPreserve(preserve,moved.x,moved.z));assert(moved.fraction<1);
  for(let k=0;k<=100;k++)assert(insideDeerPreserve(preserve,center.x+(moved.x-center.x)*k/100,center.z+(moved.z-center.z)*k/100));
 }
 const invalid=moveWithinPreserve(preserve,{x:0,z:0},10,10);assert.equal(invalid.fraction,0);assert.equal(invalid.x,0);
 assert.equal(moveWithinPreserve(preserve,center,NaN,0).fraction,0);
});
test('deer FSM grazes, raises alert posture, flees, and settles after threat leaves',()=>{
 const deer=createDeerHerd(preserve)[1];deer.mode='idle';deer.age=0;
 for(let i=0;i<180;i++)stepDeer(deer,preserve,1/30,[],[],i/30);assert.equal(deer.mode,'grazing');assert(deer.head>.1);
 stepDeer(deer,preserve,1/30,[{x:deer.x+10,z:deer.z}]);assert.equal(deer.mode,'alert');
 const close={x:deer.x+2,z:deer.z};for(let i=0;i<30;i++)stepDeer(deer,preserve,1/30,[close]);assert.equal(deer.mode,'fleeing');assert(deer.speed>1);assert(deer.tail>.8);
 for(let i=0;i<240;i++)stepDeer(deer,preserve,1/30,[]);assert(['idle','grazing'].includes(deer.mode));assert(deer.tail<.01);
});
test('90-second herd chase cannot escape the closed preserve or invalidate body margins',()=>{
 const herd=createDeerHerd(preserve);for(let i=0;i<2700;i++){
  const angle=i*.03,threat={x:preserve.center.x+Math.sin(angle)*15,z:preserve.center.z+Math.cos(angle)*10};
  for(const deer of herd){stepDeer(deer,preserve,1/30,[threat],herd,i/30);assert(insideDeerPreserve(preserve,deer.x,deer.z));assert([deer.heading,deer.speed,deer.head,deer.tail].every(Number.isFinite));assert(deer.speed>=0&&deer.speed<3.71);}
 }
});
test('fence collision boxes cover each wall and the visibly closed gate',()=>{
 const boxes=deerPreserveFenceBoxes(preserve,()=>2);assert.equal(boxes.length,4);
 for(const p of [{x:preserve.minX,z:80},{x:preserve.maxX,z:80},{x:3110,z:90},preserve.gate])assert(boxes.some(b=>p.x>=b.minX&&p.x<=b.maxX&&p.z>=b.minZ&&p.z<=b.maxZ));
 for(const b of boxes){assert.equal(b.base,2);assert.equal(b.height,preserve.fenceHeight);}
 assert(DEER_BODY_RADIUS>1.1);
});

test('deer navigation uses swept expanded trunk volumes instead of tunneling through preserve trees',()=>{
 const obstacle={x:preserve.center.x+4,z:preserve.center.z,radius:.45};
 const move=moveWithinPreserve(preserve,preserve.center,20,0,DEER_BODY_RADIUS,[obstacle]);assert(move.blocked);assert(Math.hypot(move.x-obstacle.x,move.z-obstacle.z)>=DEER_BODY_RADIUS+obstacle.radius);
 const deer=createDeerHerd(preserve)[0];for(let i=0;i<1800;i++){stepDeer(deer,preserve,1/30,[{x:deer.x-1,z:deer.z}],[],i/30,[obstacle]);assert(Math.hypot(deer.x-obstacle.x,deer.z-obstacle.z)>=DEER_BODY_RADIUS+obstacle.radius);assert(insideDeerPreserve(preserve,deer.x,deer.z));}
});
