import {test} from 'node:test';
import assert from 'node:assert/strict';
import {nativeMapPaint} from './nativeMapPaint.ts';
function harness(visible=true){
 let callback,reads=0;
 const target={checkVisibility(){reads++;return visible;}};
 globalThis.ResizeObserver=class{
  constructor(fn){callback=fn;}
  observe(c){assert.equal(c,target);}
 };
 const calls=[],paint=nativeMapPaint(target,(...args)=>calls.push(args));
 return {calls,paint,reads:()=>reads,resize:(size)=>callback([{target,contentRect:{width:size,height:size}}])};
}
test('visible paints stay synchronous at the existing cadence',()=>{
 const h=harness();for(let i=0;i<350;i++)h.paint(i,i*2,i/50,true);
 assert.equal(h.calls.length,350);assert.equal(h.reads(),1);
});
test('initial CSS collapse before any resize notification',()=>{
 const h=harness(false);for(let i=0;i<350;i++)h.paint(i,i*2,i/50,true);
 assert.equal(h.calls.length,0);assert.equal(h.reads(),1);
 h.resize(140);h.resize(150);assert.deepEqual(h.calls,[[349,698,349/50]]);
});
test('restores latest pose after hide and show, no stale pose after online paint',()=>{
 const h=harness();h.resize(180);h.paint(1,2,3,true);h.resize(0);
 h.paint(2,2,2,true);h.paint(4,4,4,true);h.resize(180);
 h.resize(0);h.paint(9,9,9,true);h.paint(7,8,9,false);h.resize(180);
 assert.deepEqual(h.calls,[[1,2,3],[4,4,4],[7,8,9]]);assert.equal(h.reads(),0);
});
test('missing or denied observers never defer',()=>{
 for(const obs of [undefined,class{observe(){throw Error('denied')}disconnect(){}}]){
  globalThis.ResizeObserver=obs;
  let n=0;
  nativeMapPaint({checkVisibility:()=>false},()=>n++)(1,2,3,true);
  assert.equal(n,1);
 }
});
