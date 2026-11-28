import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {LIMITS} from './identity.mjs';
import {createSampleSupervisor} from './supervisor.mjs';

const flush=async()=>{for(let i=0;i<6;i++)await Promise.resolve();};
function fixture(options={}){
 let at=0,id=0,launches=0;const timers=new Map(),events=[],signals=[];
 const child=new EventEmitter();child.pid=900;child.kill=signal=>{signals.push(signal);return true;};
 const controller=createSampleSupervisor({output:'/synthetic-evidence',latestStartUnixMs:5000},{
  prepare:async()=>({identity:{ids:{gpu:304}}}),launch:()=>{launches++;return child;},finish:async()=>[{file:'sample.txt',bytes:5}],
  emit:value=>events.push(value),now:()=>at,wall:()=>at,
  setTimer:(fn,ms)=>{timers.set(++id,{fn,at:at+ms});return id;},clearTimer:key=>timers.delete(key),...options});
 return {controller,child,events,signals,launches:()=>launches,advance:ms=>{const target=at+ms;for(;;){const row=[...timers].filter(([,v])=>v.at<=target).sort((a,b)=>a[1].at-b[1].at)[0];if(!row)break;at=row[1].at;timers.delete(row[0]);row[1].fn();}at=target;}};
}

test('sampler command is one exact owned PID at50seconds/10ms with an independent fixed deadline',async()=>{
 const f=fixture(),done=f.controller.start();await flush();assert.equal(f.launches(),1);
 assert.deepEqual(f.controller.receipt.sample,{command:'/usr/bin/sample',args:['304','50','10','-f','/synthetic-evidence/sample.txt'],startMs:0,startUnixMs:0});
 f.advance(50000);f.child.emit('close',0,null);const receipt=await done;assert.equal(receipt.status,'completed');assert.deepEqual(f.signals,[]);
 assert.equal(f.events.filter(row=>row.kind==='sample-start').length,1);assert.equal(f.events.filter(row=>row.kind==='sample-close').length,1);
});

test('independent supervisor terminates then kills only its sampler handle at the hard bound',async()=>{
 const f=fixture(),done=f.controller.start();await flush();f.advance(LIMITS.supervisorDeadlineMs);assert.deepEqual(f.signals,['SIGTERM']);
 f.advance(LIMITS.killGraceMs);assert.deepEqual(f.signals,['SIGTERM','SIGKILL']);f.child.emit('close',null,'SIGKILL');
 const receipt=await done;assert.equal(receipt.status,'unavailable');assert.equal(receipt.stops[0].reason,'supervisor-deadline');
});

test('parent stop during pending preparation resolves unavailable and cannot later launch',async()=>{
 let ready;const f=fixture({prepare:()=>new Promise(resolve=>{ready=resolve;})});const done=f.controller.start();f.controller.stop('original-W-up');
 assert.equal((await done).status,'unavailable');ready({identity:{ids:{gpu:304}}});await flush();assert.equal(f.launches(),0);assert.deepEqual(f.signals,[]);
});

test('denied tool access, start expiry and original child failure are retained without fallback targets',async()=>{
 for(const options of [{prepare:async()=>{throw Error('operation not permitted');}},{wall:()=>6000}]){
  const f=fixture(options),receipt=await f.controller.start();assert.equal(receipt.status,'unavailable');assert.equal(f.launches(),0);assert(receipt.errors.length);
 }
 const f=fixture(),done=f.controller.start();await flush();f.child.emit('error',Error('sample unavailable'));f.child.emit('close',1,null);
 const result=await done;assert.equal(result.status,'unavailable');assert.equal(f.launches(),1);assert.equal(f.events.filter(row=>row.kind==='sample-close').length,1);
});

test('a live-child error and failed termination retain kill coverage until the actual close event',async()=>{
 const f=fixture(),done=f.controller.start();let settled=false;done.then(()=>{settled=true;});await flush();
 f.child.kill=signal=>{f.signals.push(signal);f.child.emit('error',Error('synthetic failed '+signal));return false;};
 f.child.emit('error',Error('synthetic live-child error'));await flush();
 assert.deepEqual(f.signals,['SIGTERM']);assert.equal(settled,false);
 assert.equal(f.events.filter(row=>row.kind==='sample-close').length,0);assert.equal(f.controller.receipt.closedMs,undefined);
 f.advance(LIMITS.killGraceMs);await flush();assert.deepEqual(f.signals,['SIGTERM','SIGKILL']);assert.equal(settled,false);
 assert.equal(f.events.filter(row=>row.kind==='sample-close').length,0);
 f.advance(LIMITS.supervisorDeadlineMs-LIMITS.killGraceMs);await flush();
 assert(f.controller.receipt.stops.some(row=>row.reason==='supervisor-deadline'));assert.equal(settled,false);
 f.child.emit('close',null,'SIGKILL');const receipt=await done;assert.equal(receipt.status,'unavailable');
 assert.equal(f.events.filter(row=>row.kind==='sample-close').length,1);assert.equal(receipt.errors.length,3);
});

test('stopping before startup never starts a tool and repeated starts never resample',async()=>{
 const f=fixture();f.controller.stop('parent-disconnected');await f.controller.start();assert.equal(f.launches(),0);
 const one=fixture(),first=one.controller.start(),second=one.controller.start();assert.equal(first,second);await flush();assert.equal(one.launches(),1);one.child.emit('close',0,null);await first;
});

test('bounded output watchdog retains the failure and terminates only the owned sampler',async()=>{
 const f=fixture({measure:async()=>LIMITS.maximumOutputBytes+1}),done=f.controller.start();await flush();f.advance(1000);await flush();
 assert.deepEqual(f.signals,['SIGTERM']);assert.equal(f.controller.receipt.stops[0].reason,'output-budget');f.child.emit('close',null,'SIGTERM');
 assert.equal((await done).status,'unavailable');
});
