import assert from 'node:assert/strict';
import test from 'node:test';
import {exteriorLegProposals} from './staged-landmark-exterior-stop-checks.mjs';
import {turnEntranceHeading} from './staged-landmark-walk-proof.mjs';

test('Aquarium turn keeps the last pulse bounded after a slow native response',async()=>{
 const actor={x:0,z:0,headingY:.313,onFoot:true,firstPerson:true},receipt={};
 const nativeDeltas=[-.9899950927038321,-.3599842593970465,-.04501211409133465];
 let index=0;
 await turnEntranceHeading({heading:-1.2577963267948964,name:'aquarium-tank-contact-turn',receipt,
  motion:async()=>({actor:{...actor}}),phase:async()=>{},focusCanvas:async()=>{},
  setFirstPerson:async value=>{actor.firstPerson=value;},settleHeading:async()=>({actor:{...actor}}),
  pulse:async(key,ms)=>{
   assert.equal(key,'d');
   actor.headingY+=nativeDeltas[index++]??(-.00155*ms);
  }});
 assert.equal(receipt.maximumCorrections,4);assert.equal(receipt.pulses.length,4);
 assert(receipt.pulses[3].milliseconds<100);assert(receipt.finalErrorRadians<=.15);assert(actor.firstPerson);
});

function sweep(segment,blockRecovery=false){
 const {from,to,maxLateral}=segment,length=Math.hypot(to.x-from.x,to.z-from.z),
  direction={x:(to.x-from.x)/length,y:0,z:(to.z-from.z)/length};
 const clear=maxLateral<.5||(!blockRecovery&&to.x<2.8);
 const samples=Array.from({length:4},(_,i)=>{
  const point=j=>({x:from.x+(to.x-from.x)*j/4,y:2,z:from.z+(to.z-from.z)*j/4});
  return {from:i===0?{...from,y:2}:point(i),to:point(i+1),step:length/4,direction,
   acceptedBeyond:length/4+.27,rayLength:length/4+.3,corridorRadius:.27+maxLateral,
   groundClear:true,bodyHits:[null,null,null],corridorHits:[clear?null:0,null,null],
   headHit:null,corridorHeadHit:null,clear};
 });
 return {...segment,length,bodyRadius:.27,bodyHeights:[.62,1.1,1.58],samples,clear};
}

for(const layout of ['desktop','phone'])test('Conservatory '+layout+' route checks an alternate stop before spending a replan',async()=>{
 const receipt={},actor={x:0,z:0},route={layout,waypoints:[{x:2.5,z:0}]};
 const proposals=exteriorLegProposals({route,label:'conservatory-complete-front-side',receipt,
  motion:async()=>({actor}),phase:async()=>{},queryGround:async points=>points.map(p=>({...p,walkable:true,planningClearance:.7})),
  querySweeps:async segments=>segments.map(s=>sweep(s)),replan:async()=>assert.fail('Replan should not run')});
 const {value}=await proposals.next();
 assert.match(value.name,/-recovery$/);assert(value.clear&&value.sweep.clear&&value.stoppingPlanning.clear);
 assert.equal(value.sweep.maxForward,.75);assert.equal(value.sweep.bodyRadius,.27);
 assert.equal(receipt.rejected[0].nativeWIssued,false);assert.equal(receipt.rejected[0].proposal.stoppingPlanning.clear,false);
 assert.equal(receipt.replans.length,0);assert.equal(receipt.shortcutPlanning.attempts,1);assert.equal(receipt.maximumLegs,80);
 await proposals.return();
});

test('unsafe alternate stops still exhaust only the original four replans',async()=>{
 const receipt={},route={layout:'desktop',waypoints:[{x:2.5,z:0}]};
 const proposals=exteriorLegProposals({route,label:'conservatory-complete-rear-side',receipt,
  motion:async()=>({actor:{x:0,z:0}}),phase:async()=>{},queryGround:async points=>points.map(p=>({...p,walkable:true,planningClearance:.7})),
  querySweeps:async segments=>segments.map(s=>sweep(s,true)),replan:async()=>route});
 await assert.rejects(proposals.next(),/bounded attempts/);
 assert.equal(receipt.replans.length,4);assert.equal(receipt.offeredLegs,0);
 assert(receipt.stopRecovery.length>0&&receipt.stopRecovery.every(r=>r.proposal.clear===false));
 assert(receipt.shortcutPlanning.attempts<=32&&receipt.shortcutPlanning.checkedLegs<=128);
});
