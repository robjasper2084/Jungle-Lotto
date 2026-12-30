import assert from 'node:assert/strict';
import test from 'node:test';
import {scrollToRide} from './ride-preview-scroll.mjs';

// Real picker measurements at 1100×800 and 390×700. A wheel command can
// finish before the next composite. Deliver events together on the nth tick.
function fixture({center=464.5,height=290,batch=1,partial=false,rounding=0,newLimit=Infinity}={}){
 let tick=0,offset=700,pending=0;
 const commands=[],top=121;
 const panel={get scrollTop(){return offset;},clientHeight:height,get scrollHeight(){return tick?Math.min(2200,newLimit+height):2200;},
  getBoundingClientRect:()=>({left:24,right:614,top,bottom:top+height})};
 const card={getBoundingClientRect:()=>({top:top+center-92,bottom:top+center+92})};
 const input={closest:selector=>{assert.equal(selector,'label');return card;}};
 const page={
  locator(selector){
   assert.equal(selector,'input[value="jetson"]');
   return {evaluate(fn){
    // No browser or wall-clock dependence. Install only for this synchronous read.
    const previous=globalThis.document;
    try{
     globalThis.document={querySelector:selector=>{assert.equal(selector,'.cinema-ride-picker');return panel;}};
     return fn(input);
    }finally{if(previous===undefined)delete globalThis.document;else globalThis.document=previous;}
   }};
  },
  mouse:{
   move(x,y){assert.equal(x,319);assert.equal(y,top+height/2);},
   wheel(x,y){assert.equal(x,0);assert(Math.abs(y)<=180);commands.push(y);pending+=y;}
  },
  waitForTimeout(ms){
   assert.equal(ms,80);
   if(++tick%batch===0){
    const movement=partial&&Math.abs(pending)>90?Math.sign(pending)*90:pending;
    const actual=Math.min(panel.scrollHeight-height-offset,movement+(movement?rounding:0));
    offset+=actual;center-=actual;pending-=movement;
   }
  }
 };
 return {page,commands,get tick(){return tick;},get pending(){return pending;},get center(){return center;}};
}
test('a delayed desktop scroll cannot skip Jetson and expose the Cadillac row',async()=>{
 for(const batch of [3,4,5]){
  const p=fixture({batch});await scrollToRide(p.page,'jetson');
  assert(p.center>15&&p.center<275);assert.equal(p.pending,0);assert.equal(p.commands.length,2);
 }
});
test('top and bottom exclusion margins always move toward the card',async()=>{
 for(const center of [-50,0,7,15,275,282,290,335]){
  const p=fixture({center});await scrollToRide(p.page,'jetson');
  assert.equal(p.commands.length,1);assert(p.center>15&&p.center<275);
 }
});
test('partially composited movement is consumed before another wheel',async()=>{
 const p=fixture({partial:true});await scrollToRide(p.page,'jetson');
 assert.equal(p.commands.length,2);assert.equal(p.pending,0);assert(p.center>15&&p.center<275);
});
test('mobile-sized picker can reach Jetson with delayed input',async()=>{
 const p=fixture({center:406.5,height:255,batch:3});await scrollToRide(p.page,'jetson');
 assert.equal(p.commands.length,1);assert(p.center>15&&p.center<240);assert.equal(p.pending,0);
});
test('visible card needs no wheel or timer',async()=>{
 const p=fixture({center:174.5});await scrollToRide(p.page,'jetson');
 assert.equal(p.commands.length,0);assert.equal(p.tick,0);
});
test('a blocked picker fails within the original budget',async()=>{
 const p=fixture({batch:Infinity});
 await assert.rejects(scrollToRide(p.page,'jetson'),/Native scrolling did not reveal jetson/);
 assert(p.tick<=12);assert(p.tick>0);assert.equal(p.commands.length,1);
});

test('native rounding of one CSS pixel still acknowledges a completed wheel',async()=>{
 for(const rounding of [-1,1]){
  const p=fixture({center:406.5,height:255,rounding});
  await scrollToRide(p.page,'jetson');
  assert(p.center>15&&p.center<240);assert.deepEqual(p.commands,[180]);assert.equal(p.pending,0);
 }
});
test('delivery on the last permitted wait is observed without a thirteenth wheel or wait',async()=>{
 const p=fixture({batch:6});await scrollToRide(p.page,'jetson');
 assert.equal(p.tick,12);assert.equal(p.pending,0);assert.equal(p.commands.length,2);
 assert(p.center>15&&p.center<275);
});
test('a shrinking panel clamps the pending position to its new limit',async()=>{
 const p=fixture({center:310,newLimit:840});await scrollToRide(p.page,'jetson');
 assert.equal(p.center,170);assert.equal(p.tick,1);assert.equal(p.commands.length,1);assert.equal(p.pending,0);
});
