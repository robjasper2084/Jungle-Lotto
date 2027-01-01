import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { EventEmitter } from 'node:events';
import { setImmediate as settle } from 'node:timers/promises';
import {collectThreads,browserSlice} from './desktop-compositor.mjs';
const ok = { dataLossOccurred: false };
const secret = 'PRIVATE_SENTINEL_8773';
const meta = (role='CrRendererMain',tid=1,pid=17) => ({
  ph:'M', name:'thread_name', tid,pid, args:{name:role, private:secret}
});
const span = (name,tid,ts,dur,tdur,pid=17) => ({
  ph:'X',name,pid,tid,ts,dur,tdur, args:{stack:[secret],url:secret}
});
const frame = (ts,dur=1000,tid=1,pid=17) => span('ProxyMain::BeginMainFrame',tid,ts,dur,undefined,pid);
const gpu = (ts,dur,tdur) => span('WebGL',2,ts,dur,tdur);
const good = () => [meta(),frame(0),frame(51000),meta('CrGpuMain',2),gpu(1000,51000)];
function collect(events,info=ok) {
  const collector=collectThreads();
  collector.receive({value:events});
  return collector.finish(info);
}
function untrusted(r) {
  assert.notEqual(r.status,'complete');
  assert.equal(r.longGapMs?.count??0,0);
  assert.equal(r.totalLongGapMs??0,0);
  for(const t of r.threads??[]) {
    assert.equal(t.totalOverlapMs,0);
    assert.equal(t.longGapOverlapMs?.count??0,0);
  }
}
test('unsorted chunks, late metadata, 50 ms boundary, union and clipping across multiple windows',()=>{
  const c=collectThreads();
  // Gaps [1,51], [52,112], [113,162.999] ms. Only the first two qualify.
  c.receive({value:[frame(112000),gpu(25000,50000),gpu(0,30000,1000),frame(162999)]});
  c.receive({value:[frame(51000),frame(0),gpu(1000,5000),gpu(75000,50000,4000),meta(),meta('CrGpuMain',2)]});
  const r=c.finish(ok),row=r.threads.find(t=>t.name==='WebGL');
  assert.equal(r.status,'complete');
  assert.deepEqual(r.longGapMs,{count:2,p50:50,p95:60,max:60});
  assert.equal(r.totalLongGapMs,110);
  assert.equal(row.unionMs,125);
  assert.equal(row.totalOverlapMs,110);
  assert.deepEqual(row.longGapOverlapMs,r.longGapMs);
  assert.deepEqual(row.threadCpuMs,{count:2,p50:1,p95:4,max:4});
  assert.equal(r.threads.find(t=>t.name==='ProxyMain::BeginMainFrame').totalOverlapMs,0);
});
test('no arguments, script, page fields, metadata names outside the allowlist, raw IDs or durations escape',()=>{
  const events=[...good(),meta(secret,5),span(secret,1,0,12345),span('WebGL',1,0,1000)];
  // Duration args are not needed, including on allowlisted events.
  for(const e of events)if(e.ph==='X')Object.defineProperty(e,'args',{get(){throw Error('read args')}});
  const r=collect(events,{...ok,stream:secret});
  assert.equal(r.status,'complete');
  assert.deepEqual(r.threads.map(t=>t.name).sort(),['ProxyMain::BeginMainFrame','WebGL']);
  assert.doesNotMatch(JSON.stringify(r),/PRIVATE_SENTINEL|"args"|"pid"|"tid"|"values"|"stack"|"url"|"stream"|"ts"|"dur"/);
});
test('multiple processes sharing a tid and missing/positive loss status refuse to attribute gaps',()=>{
  untrusted(collect([...good(),meta('CrRendererMain',1,18),frame(21000,1000,1,18)]));
  for(const status of [{},{dataLossOccurred:true},{dataLossOccurred:null}])untrusted(collect(good(),status));
  untrusted(collect([]));
  untrusted(collect([frame(0),frame(51000)]));
});
test('a single main frame has insufficient timing evidence',()=>{
  untrusted(collect([meta(),frame(0)]));
});
test('nested main frames suppress all gap attribution including earlier valid-looking gaps',()=>{
  untrusted(collect([meta(),frame(0),frame(60000,90000),frame(70000,2000),frame(160000),meta('CrGpuMain',2),gpu(0,170000)]));
});
test('a second main frame thread without metadata makes a join ambiguous',()=>{
  untrusted(collect([...good(),frame(27000,1000,2,18)]));
});
test('an invalid intermediate main frame cannot silently inflate a gap',()=>{
  for(const dur of [-1,NaN,undefined])untrusted(collect([...good(),{...frame(22000),dur}]));
});
test('malformed chunks cannot throw in a CDP listener or allow partial gap reporting',()=>{
  for(const broken of [{value:[null]},null,{}, {value:{}}]){
    const c=collectThreads();
    c.receive({value:good()}); c.receive(broken);
    untrusted(c.finish(ok));
  }
});
test('loss status is limited to a boolean or null',()=>{
  const r=collect(good(),{dataLossOccurred:{text:secret}});
  untrusted(r);
  assert.doesNotMatch(JSON.stringify(r),/PRIVATE_SENTINEL/);
});
test('both thread and event limits fail closed',()=>{
  untrusted(collect([...good(),...Array.from({length:51},(_,i)=>meta('Compositor',10+i))]));
  untrusted(collect([...good(),...Array(100001).fill(gpu(0,1))]));
});
const data='Tracing.dataCollected',done='Tracing.tracingComplete',start='Tracing.start',stop='Tracing.end';
function fixture(t,behaviour={}) {
  t.mock.timers.enable({apis:['setTimeout']});
  const s=new EventEmitter(), saved=[],calls=[];
  let sessions=0,detaches=0;
  const browser={async newBrowserCDPSession(){
    sessions++;
    if(behaviour.connect)await behaviour.connect();
    return s;
  }};
  s.detach=async()=>{detaches++};
  s.send=async method=>{
    calls.push(method);
    if(method===start)return behaviour.start?.(s);
    if(method===stop)return behaviour.stop?.(s);
    assert.fail('unexpected command '+method);
  };
  const control=browserSlice(browser,r=>saved.push(r),100,200);
  const tick=async ms=>{t.mock.timers.tick(ms);await settle()};
  const emit=()=>{s.emit(data,{value:good()});s.emit(done,ok)};
  async function closed(success=false){
    control(false);control(true);emit();
    await tick(60000);
    assert.equal(saved.length,1);
    if(success)assert.equal(saved[0].status,'complete');
    else untrusted(saved[0]);
    assert.equal(saved[0].diagnosticOnly,true);
    assert.equal(detaches,sessions);
    for(const event of [data,done])assert.equal(s.listenerCount(event),0);
    assert.doesNotMatch(JSON.stringify(saved),/PRIVATE_SENTINEL/);
    assert.ok(calls.filter(c=>c===stop).length<=1);
  }
  return {s,control,calls,saved,tick,emit,closed};
}
test('delayed start, repeated active notifications, full duration after start acknowledgement',async t=>{
  const gate=Promise.withResolvers();
  const f=fixture(t,{start:()=>gate.promise});
  f.control(true);f.control(true);await f.tick(99);
  assert.deepEqual(f.calls,[]);
  await f.tick(1);await f.tick(250);assert.deepEqual(f.calls,[start]);
  gate.resolve();await settle();
  await f.tick(199);assert.deepEqual(f.calls,[start]);
  await f.tick(1);assert.deepEqual(f.calls,[start,stop]);
  await f.tick(250);assert.equal(f.saved.length,0);
  f.emit();await f.closed(true);
  assert.equal(f.saved[0].totalLongGapMs,50);
});
test('synchronous chunks and tracingComplete inside Tracing.end are observed once',async t=>{
  const f=fixture(t,{stop:s=>{s.emit(data,{value:good()});s.emit(done,ok)}});
  f.control(true);await f.tick(100);await f.tick(200);
  await f.closed(true);assert.deepEqual(f.calls,[start,stop]);
});
test('cancel before delay never creates a session',async t=>{
  const f=fixture(t);f.control(true);await f.tick(99);f.control(false);
  await f.closed();assert.deepEqual(f.calls,[]);
});
for(const phase of ['connect','start']){
  test('cancel during pending '+phase+' releases late resources without publishing partial data',async t=>{
    const gate=Promise.withResolvers(),f=fixture(t,{[phase]:()=>gate.promise});
    f.control(true);await f.tick(100);f.control(false);
    gate.resolve();await settle();f.emit();await f.closed();
    assert.deepEqual(f.calls,phase==='start'?[start,stop]:[]);
  });
}
test('cancel during active recording requests exactly one end and drops partial results',async t=>{
  const f=fixture(t);f.control(true);await f.tick(100);
  f.control(false);f.emit();await f.closed();assert.deepEqual(f.calls,[start,stop]);
});
test('cancel during drain refuses late complete and data events',async t=>{
  const f=fixture(t);f.control(true);await f.tick(100);await f.tick(200);
  f.s.emit(data,{value:good()});f.control(false);f.emit();
  await f.closed();assert.deepEqual(f.calls,[start,stop]);
});
test('unexpected completion before the requested end cannot report success',async t=>{
  const f=fixture(t);f.control(true);await f.tick(100);f.emit();
  await f.tick(200);await f.closed();
});
test('end accepted but no completion times out exactly once and ignores late complete',async t=>{
  const f=fixture(t);f.control(true);await f.tick(100);await f.tick(200);
  f.s.emit(data,{value:good()});await f.tick(30000);
  assert.equal(f.saved.length,1);
  f.emit();await f.closed();
});
for(const phase of ['start','stop']){
  test('failed '+phase+' removes listeners, never ends an unowned trace, and redacts thrown errors',async t=>{
    const f=fixture(t,{[phase]:()=>{throw Error(secret)}});
    f.control(true);await f.tick(100);await f.tick(200);
    await f.closed();assert.deepEqual(f.calls,phase==='start'?[start]:[start,stop]);
  });
}
test('pending start cannot import foreign trace data into a completed slice',async t=>{
  const gate=Promise.withResolvers(),f=fixture(t,{start:()=>gate.promise});
  f.control(true);await f.tick(100);
  f.s.emit(data,{value:[meta(),frame(110000),frame(165000)]});
  gate.resolve();await settle();await f.tick(200);f.emit();
  assert.equal(f.saved.length,1);
  if(f.saved[0].status==='complete'){
    assert.equal(f.saved[0].longGapMs.count,1);
    assert.equal(f.saved[0].totalLongGapMs,50);
  }else untrusted(f.saved[0]);
  await f.closed(f.saved[0].status==='complete');
});
test('an end RPC still waiting after timeout cannot permit late publication',async t=>{
  const gate=Promise.withResolvers(),f=fixture(t,{stop:()=>gate.promise});
  f.control(true);await f.tick(100);await f.tick(200);await f.tick(30000);
  assert.equal(f.saved.length,1);
  gate.resolve();await settle();f.emit();await f.closed();
});
for(const phase of ['connect','start']){
  test('a stalled '+phase+' cannot suppress the result indefinitely; late resolution releases the session',async t=>{
    const gate=Promise.withResolvers(),f=fixture(t,{[phase]:()=>gate.promise});
    f.control(true);await f.tick(100);await f.tick(60000);
    const duringWait=f.saved.length;
    gate.resolve();await settle();f.emit();await f.closed();
    assert.equal(duringWait,1);
  });
}
test('deterministic fragmented traces match an independent per-millisecond overlap oracle',()=>{
  let seed=371;
  function rand(limit){seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed%limit}
  for(let trial=0;trial<60;trial++){
    const occupancy=new Set(),events=[meta(),meta('CrGpuMain',2)];
    const windows=[];
    let start=0;
    for(let i=0;i<10;i++){
      const dur=rand(20)+1,wait=rand(100);
      events.push(frame(start*1000,dur*1000));
      if(i<9&&wait>=50)windows.push([start+dur,start+dur+wait]);
      start+=dur+wait;
    }
    for(let i=0;i<40;i++){
      const a=rand(start),b=a+rand(70);
      events.push(gpu(a*1000,(b-a)*1000));
      for(let t=a;t<b;t++)occupancy.add(t);
    }
    const overlaps=windows.map(([a,b])=>[...occupancy].filter(t=>t>=a&&t<b).length);
    const r=collect(events.reverse()),row=r.threads.find(t=>t.name==='WebGL');
    assert.equal(r.status,'complete');
    assert.equal(row.unionMs,occupancy.size);
    assert.equal(row.longGapOverlapMs.count,overlaps.length);
    assert.equal(row.totalOverlapMs,overlaps.reduce((sum,v)=>sum+v,0));
    assert.equal(row.longGapOverlapMs.max,overlaps.length?Math.max(...overlaps):null);
  }
});
for(const phase of ['connect','start']){
  test('cancellation while '+phase+' stalls keeps a finite fallback for the result',async t=>{
    const gate=Promise.withResolvers(),f=fixture(t,{[phase]:()=>gate.promise});
    f.control(true);await f.tick(100);f.control(false);await f.tick(60000);
    const duringWait=f.saved.length;
    gate.resolve();await settle();f.emit();await f.closed();
    assert.equal(duringWait,1);
  });
}
test('partial main task slices cannot create an apparent idle interval',()=>{
  for(const ph of ['B','E'])untrusted(collect([...good(),{...frame(30000),ph}]));
});
test('Chrome flow arrows and clipped boundary tasks do not replace or invalidate complete spans',()=>{
 const events=[...good(),{...frame(0),ph:'E'},{...frame(56000),ph:'B'}];
 for(const ph of ['s','t','f'])events.push({...frame(30000),ph});
 const r=collect(events);
 assert.equal(r.status,'complete');
 assert.equal(r.totalLongGapMs,50);
 assert.equal(r.threads.find(x=>x.name==='ProxyMain::BeginMainFrame').durationMs.count,2);
});
