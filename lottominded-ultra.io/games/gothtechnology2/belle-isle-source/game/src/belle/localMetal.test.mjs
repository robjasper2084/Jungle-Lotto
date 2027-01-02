import test from 'node:test';
import assert from 'node:assert/strict';
import {localMetal} from './localMetal.ts';

const originals=['document','location'].map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]);
test.afterEach(()=>{
 for(const [key,descriptor] of originals){
  if(descriptor)Object.defineProperty(globalThis,key,descriptor);
  else Reflect.deleteProperty(globalThis,key);
 }
});
const loopback='http://127.0.0.1:5555/?profile=1&locationPerf=1&renderTrace=1';
function fixture(m={}){
 globalThis.location=new URL(m.url||loopback);globalThis.document={hidden:false};
 const scene={},view={position:{x:7,z:-14}},gate={active:true};
 const ext={TIME_ELAPSED_EXT:0x88bf,QUERY_COUNTER_BITS_EXT:0x8864,GPU_DISJOINT_EXT:0x8fbb};
 const calls=[],draws=[],allocated=new Set();let serial=0;
 const gpu={CURRENT_QUERY:0x8865,QUERY_RESULT_AVAILABLE:0x8867,QUERY_RESULT:0x8866,current:null,disjoint:false,ready:true,ns:15757603,lost:false,
  getExtension(n){assert.equal(n,'EXT_disjoint_timer_query_webgl2');return m.unsupported?null:ext;},
  getQuery(target,p){assert.equal(target,ext.TIME_ELAPSED_EXT);return p===ext.QUERY_COUNTER_BITS_EXT?('bits' in m?m.bits:64):this.current;},
  getParameter(k){assert.equal(k,ext.GPU_DISJOINT_EXT);const result=this.disjoint;this.disjoint=false;return result;},
  isContextLost(){return this.lost;},
  createQuery(){if(m.noAllocation)return null;const t={id:++serial};allocated.add(t);return t;},
  beginQuery(k,q){assert.equal(this.current,null);assert(allocated.has(q));this.current=q;},
  endQuery(k){assert(this.current);this.current=null;},
  deleteQuery(q){assert.notEqual(q,this.current);assert(allocated.delete(q));},
  getQueryParameter(q,p){assert(allocated.has(q));assert.equal(this.current,null);
   if(p===this.QUERY_RESULT_AVAILABLE)return this.ready;
   assert.equal(p,this.QUERY_RESULT);assert(this.ready);return this.ns;},
 };
 const gl=new Proxy(gpu,{get(obj,k){
  if(typeof obj[k]!=='function')return obj[k];
  return (...args)=>{calls.push([k,...args]);if(m.fail===k)throw Error('fail '+k);return obj[k](...args);};
 }});
 const original=function(s,c){draws.push([this===renderer,s===scene,c===view]);m.render?.();return 'native return';};
 const renderer={domElement:new EventTarget(),info:{render:{calls:425,triangles:1301000}},xr:{isPresenting:false},
  rt:null,scissor:false,getRenderTarget(){return this.rt;},getScissorTest(){return this.scissor;},
  getContext(){calls.push(['context']);return gl;},render:original};
 if(m.direct)renderer.renderBufferDirect=m.direct;
 if(m.frozen)Object.freeze(renderer);
 const observe=()=>localMetal(renderer,scene,view,m.metal??true,m.coarse??false,m.noGate?undefined:gate);
 const api=observe();
 const tally=(k)=>calls.filter(([name])=>name===k).length;
 return {gpu,scene,view,gate,renderer,original,draws,calls,allocated,api,stats:api?.stats,observe,tally,draw:()=>renderer.render(scene,view)};
}

test('diagnostic canopy timers isolate the first contiguous display group between full samples',()=>{
 const seen=[];
 const direct=function(camera,scene,geo,material,object){
  seen.push([object.name,!!f.gpu.current]);
  this.info.render.calls++;this.info.render.triangles+=object.count*2;
 };
 const f=fixture({direct,render(){
  function tree(name,c=f.view,s=f.scene){
   f.renderer.renderBufferDirect(c,s,{},{},{name,count:2400,isInstancedMesh:true},null);
  }
  tree('Sunset Point maple leaves 1',{},null);
  tree('Sunset Point maple leaves 1');tree('Sunset Point maple leaves 2');
  tree('Another material');tree('Sunset Point maple leaves 3');
  tree('Jefferson cottonwood canopy');tree('Jefferson sycamore canopy');tree('Other');
 }});
 f.view.position.x=335;
 for(let i=1;i<=24;i++)f.draw();
 assert.deepEqual(f.stats.rows.map(r=>r.eligibleOrdinal),[1,12,23]);
 assert.deepEqual(f.stats.canopyRows.map(r=>[r.group,r.calls,r.triangles,r.elapsedNs]),[
  ['sunset',2,9600,f.gpu.ns],['jefferson',2,9600,f.gpu.ns]
 ]);
 assert.deepEqual(seen.slice(32,40).map(x=>x[1]),[false,true,true,false,false,false,false,false]);
 assert.equal(seen.length,24*8);
 assert.equal(f.allocated.size,0);
 f.api.dispose();assert.equal(f.renderer.renderBufferDirect,direct);
});

test('unfinished, disjoint or failed tree draws provide no timing and never block the next full query',()=>{
 for(const kind of ['expire','disjoint','error','lost','hidden','otherView','outside','nested']){
  let fail=false;
  const f=fixture({direct(){
   if(kind==='error'&&fail)throw Error('original draw failure');
   if(kind==='lost'&&fail){
    // WebGL invalidates every query on context loss, including active ones.
    assert(f.gpu.current);f.gpu.lost=true;f.gpu.current=null;f.allocated.clear();
    f.renderer.domElement.dispatchEvent(new Event('webglcontextlost'));
   }
   this.info.render.calls++;this.info.render.triangles+=4800;
  },render(){
   if(!fail)return;
   f.renderer.renderBufferDirect(kind==='otherView'?{}:f.view,f.scene,{},{},{name:'Sunset Point maple leaves 1',isInstancedMesh:true},null);
   if(kind==='nested')f.renderer.renderBufferDirect({},null,{},{},{name:'nested'},null);
  }});
  f.view.position.x=kind==='outside'?222:326;
  for(let i=0;i<4;i++)f.draw();
  fail=true;
  if(kind==='hidden')globalThis.document.hidden=true;
  if(kind==='error')assert.throws(f.draw,/original draw failure/);else f.draw();
  fail=false;globalThis.document.hidden=false;
  if(kind==='expire')f.gpu.ready=false;
  if(kind==='disjoint')f.gpu.disjoint=true;
  for(let i=0;i<6;i++)f.draw();
  f.gpu.ready=true;f.draw();f.draw();f.draw();
  assert.equal(f.allocated.size,0,kind);assert.equal(f.gpu.current,null,kind);
  assert.deepEqual(f.stats.canopyRows,[],kind);
  assert.equal(f.stats.rows.length,kind==='lost'?1:2);
 }
});

test('other origins, ordinary profile, GPS, duplicate/manual flags, coarse input and non-Metal get no hook or GL access',()=>{
 for(const m of [{url:loopback.replace('127.0.0.1','example.test')},{url:loopback.replace('127.0.0.1','127.0.0.1.bad')},
   {url:loopback.replace('http:','https:')},{url:loopback.replace('profile=1','profile=manual')},
   {url:loopback+'&other=1'},{url:loopback+'&perfProbe=1'},{metal:false},{coarse:true},{noGate:true},
   ...['profile','locationPerf','renderTrace'].flatMap(k=>[
    {url:loopback+'&'+k+'=1'},{url:loopback.replace(k+'=1','')},{url:loopback.replace(k+'=1',k+'=0')},
    {url:loopback.replace(k+'=1','renderTrace=1&extra=1')}])]){
  const f=fixture(m);assert.equal(f.api,undefined);assert.equal(f.renderer.render,f.original);
  f.draw();assert.equal(f.calls.length,0);assert.equal(f.draws.length,1);
 }
});
test('extension missing or invalid counter does not patch the renderer or create queries',()=>{
 for(const m of [{unsupported:true},{bits:0},{bits:null},{bits:1.5},{bits:65},{bits:NaN},{frozen:true}]){
  const f=fixture(m);assert.equal(f.renderer.render,f.original);assert.notEqual(f.stats.status,'observing');
  f.draw();assert.equal(f.tally('createQuery'),0);
 }
});
test('only primary eligible unscissored display draws count, forwarded exactly once',t=>{
 const stamps=[5,10,21,32,33];
 t.mock.method(performance,'now',()=>stamps.shift());
 const f=fixture();assert.equal(f.observe(),undefined);
 const n=f.calls.length;
 f.gate.active=false;f.draw();f.gate.active=true;
 f.renderer.xr.isPresenting=true;f.draw();f.renderer.xr.isPresenting=false;
 f.renderer.rt={};f.draw();f.renderer.rt=null;
 f.renderer.scissor=true;f.draw();f.renderer.scissor=false;
 globalThis.document.hidden=true;f.draw();globalThis.document.hidden=false;
 f.renderer.render({},f.view);f.renderer.render(f.scene,{});f.renderer.render.call({},f.scene,f.view);
 assert.equal(f.stats.eligible,0);assert.equal(f.calls.length,n);
 assert.equal(f.draw(),'native return');assert.equal(f.draws.length,9);
 assert.equal(f.stats.outstanding,1);assert.equal(f.tally('getQueryParameter'),0);
 f.gpu.ready=false;f.draw();assert.equal(f.tally('getQueryParameter'),1);assert.deepEqual(f.stats.rows,[]);
 f.view.position.x=500;f.gpu.ready=true;f.draw();
 assert.deepEqual(f.stats.rows,[{eligibleOrdinal:1,eyeX:7,eyeZ:-14,calls:425,triangles:1301000,elapsedNs:15757603,
  beginMs:5,endMs:10,lastPendingPollMs:21,firstAvailablePollMs:33}]);
 assert.deepEqual(stamps,[]);assert.match(f.stats.note,/Never join eligibleOrdinal.*external fences/);
 assert.equal(f.allocated.size,0);assert.equal(f.tally('beginQuery'),1);assert.equal(f.tally('endQuery'),1);
 f.api.dispose();assert.equal(f.renderer.render,f.original);
});
test('bounded sampling and polling, no replay or command outside timer API',()=>{
 const f=fixture();for(let i=0;i<4000;i++)f.draw();
 assert.equal(f.draws.length,4000);assert.equal(f.stats.rows.length,160);assert.equal(f.stats.attempts,160);
 assert.equal(f.stats.status,'budget');assert.equal(f.tally('createQuery'),160);assert.equal(f.tally('deleteQuery'),160);
 assert.equal(f.allocated.size,0);assert.equal(f.renderer.render,f.original);
 assert.deepEqual(f.stats.rows.map(x=>x.eligibleOrdinal),Array.from({length:160},(_,i)=>1+i*11));
 assert(!f.calls.some(([n])=>['getError','finish','flush','readPixels','fenceSync','clientWaitSync'].includes(n)));
 const g=fixture();g.gpu.ready=false;for(let i=0;i<4000;i++)g.draw();
 assert.equal(g.tally('getQueryParameter'),6*160);assert.equal(g.stats.expired,160);assert.deepEqual(g.stats.rows,[]);
 assert.equal(g.allocated.size,0);
});
test('busy, disjoint, tiny counter overflow and nonsensical durations yield no time',()=>{
 const f=fixture();f.gpu.current={};f.draw();assert.equal(f.stats.busy,1);assert.equal(f.tally('createQuery'),0);assert.equal(f.tally('endQuery'),0);
 for(const start of [true,false]){
  const g=fixture();g.gpu.disjoint=start;g.draw();g.gpu.disjoint=!start;g.draw();
  assert.equal(g.stats.disjoint,1);assert.equal(g.allocated.size,0);assert.deepEqual(g.stats.rows,[]);
 }
 for(const ns of [NaN,null,0,-1,1.5,2**32]){
  const g=fixture({bits:32});g.draw();g.gpu.ns=ns;g.draw();assert.equal(g.stats.invalid,1);assert.deepEqual(g.stats.rows,[]);
 }
});
test('dispose, cancellation, invalid counters, context loss and late restoration drop rows safely',()=>{
 for(const kind of ['dispose','cancel','invalid','lost','restored']){
  const f=fixture();
  if(kind==='invalid')f.renderer.info.render.calls=0;
  f.draw();
  if(kind==='dispose'){f.api.dispose();f.api.dispose();}
  if(kind==='cancel'){f.gate.active=false;f.draw();}
  if(kind==='lost'||kind==='restored'){
   f.gpu.lost=true;f.allocated.clear();
   f.renderer.domElement.dispatchEvent(new Event('webglcontext'+kind));f.gpu.lost=false;f.draw();
   assert.equal(f.stats.status,'lost');assert.equal(f.tally('deleteQuery'),0);
  }
  assert.equal(f.allocated.size,0);assert.deepEqual(f.stats.rows,[]);assert.equal(f.stats.outstanding,0);
 }
});
test('nested draw, renderer exception, and diagnostic exceptions preserve application behavior',()=>{
 const m={},f=fixture(m);m.render=()=>{delete m.render;f.draw();};
 f.draw();assert.equal(f.draws.length,2);assert.equal(f.tally('beginQuery'),1);assert.equal(f.tally('endQuery'),1);
 const e=Error('draw');
 const g=fixture({render(){throw e;}});assert.throws(g.draw,x=>x===e);assert.equal(g.draws.length,1);assert.equal(g.allocated.size,0);
 for(const cfg of [{noAllocation:true},...['getExtension','getQuery','createQuery','beginQuery','getQueryParameter','endQuery','getParameter'].map(fail=>({fail}))]){
  const h=fixture(cfg);assert.equal(h.draw(),'native return');assert.equal(h.draw(),'native return');
  assert.equal(h.draws.length,2);assert.equal(h.stats.status,'error');assert.equal(h.renderer.render,h.original);
 }
});

test('availability stamps are bounds on page observations, separate from query time',t=>{
 const stamps=[1,3,5,7,11,13];
 t.mock.method(performance,'now',()=>stamps.shift());
 const f=fixture();f.gpu.ready=false;
 f.draw();f.draw();f.draw();f.gpu.ready=true;f.draw();
 assert.equal(f.stats.rows.length,1);
 const [r]=f.stats.rows;
 assert.deepEqual([r.beginMs,r.endMs,r.lastPendingPollMs,r.firstAvailablePollMs],[1,3,7,13]);
 assert.equal(r.elapsedNs,f.gpu.ns);assert.equal(r.eligibleOrdinal,1);
 assert.equal(f.tally('getQueryParameter'),4);
 assert.deepEqual(stamps,[]);
 stamps.push(21,21,31,31);
 const g=fixture();g.draw();g.draw();
 assert.equal(g.stats.rows[0].lastPendingPollMs,null);
 assert.equal(g.stats.rows[0].firstAvailablePollMs,31);
 assert.deepEqual(stamps,[]);
});
test('malformed and regressing performance clocks never become duration rows',t=>{
 const times=[];
 t.mock.method(performance,'now',()=>times.shift());
 for(const seq of [[NaN],[2,1],[1,2,NaN,4],[1,2,3,2],[2,3,1,4],[1,2,3,Infinity]]){
  times.push(...seq);const f=fixture();f.draw();f.draw();
  assert.equal(f.stats.rows.length,0);assert.equal(f.stats.invalid,1);assert.equal(f.allocated.size,0);
  assert.equal(f.draws.length,2);assert.equal(f.gpu.current,null);assert.equal(times.length,0);
 }
});
test('no clock access outside eligible sampled draws and later polls',t=>{
 let calls=0;t.mock.method(performance,'now',()=>++calls);
 const f=fixture();f.gate.active=false;
 for(let i=0;i<80;i++)f.draw();
 assert.equal(calls,0);f.gate.active=true;
 for(let i=0;i<11;i++)f.draw();
 assert.equal(f.stats.rows.length,1);assert.equal(calls,4);
 const g=fixture({unsupported:true});g.draw();assert.equal(calls,4);
});
