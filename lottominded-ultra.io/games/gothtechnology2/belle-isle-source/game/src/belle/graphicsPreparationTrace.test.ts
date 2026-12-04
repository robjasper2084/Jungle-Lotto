import test from 'node:test';
import assert from 'node:assert/strict';
import {createGraphicsPreparationTrace} from './graphicsPreparationTrace.ts';

function deferred<T>(){let resolve!:(value:T)=>void,reject!:(reason:unknown)=>void;const promise=new Promise<T>((a,b)=>{resolve=a;reject=b;});return{promise,resolve,reject};}

test('disabled preparation tracing never reads a clock and preserves owner results and failures',async()=>{
 const trace=createGraphicsPreparationTrace(false,()=>{throw Error('Disabled diagnostics read the clock');});
 const value={prepared:true},failure=Error('owner failed');
 assert.equal(await trace.run('sky',2,()=>value),value);
 await assert.rejects(trace.run('sky',2,()=>{throw failure;}),error=>error===failure);
 assert.deepEqual(trace.read(),{version:1,enabled:false,limit:128,totalEvents:0,droppedEvents:0,truncated:false,events:[]});
});

test('enabled tracing records preparation boundaries without replacing owner results or exceptions',async()=>{
 let time=10;const trace=createGraphicsPreparationTrace(true,()=>time++),value={texture:57},failure=Error('interrupted');
 assert.equal(await trace.run('textures',4,()=>value),value);
 await assert.rejects(trace.run('sky',4,()=>Promise.reject(failure)),error=>error===failure);
 const snapshot=trace.read();
 assert.deepEqual(snapshot.events,[
  {sequence:1,operation:1,stage:'textures',generation:4,phase:'begin',atMs:10},
  {sequence:2,operation:1,stage:'textures',generation:4,phase:'end',atMs:11},
  {sequence:3,operation:2,stage:'sky',generation:4,phase:'begin',atMs:12},
  {sequence:4,operation:2,stage:'sky',generation:4,phase:'error',atMs:13,error:'interrupted'},
 ]);
 assert.equal(snapshot.totalEvents,4);assert.equal(snapshot.truncated,false);
});

test('a late old-generation owner cannot overwrite the replacement generation trace',async()=>{
 let time=0;const trace=createGraphicsPreparationTrace(true,()=>time++),old=deferred<void>(),fresh=deferred<void>();
 const stale=trace.run('sky',2,()=>old.promise),replacement=trace.run('sky',4,()=>fresh.promise);
 fresh.resolve();await replacement;const rejected=assert.rejects(stale,/old work canceled/);old.reject(Error('old work canceled'));await rejected;
 assert.deepEqual(trace.read().events.map(({operation,generation,phase})=>({operation,generation,phase})),[
  {operation:1,generation:2,phase:'begin'},{operation:2,generation:4,phase:'begin'},
  {operation:2,generation:4,phase:'end'},{operation:1,generation:2,phase:'error'},
 ]);
});

test('only the latest 128 detached events are retained and omitted history remains explicit',async()=>{
 let time=0;const trace=createGraphicsPreparationTrace(true,()=>time++);
 for(let generation=0;generation<70;generation++)await trace.run('owner',generation,()=>{});
 const snapshot=trace.read();
 assert.equal(snapshot.totalEvents,140);assert.equal(snapshot.events.length,128);assert.equal(snapshot.droppedEvents,12);assert.equal(snapshot.truncated,true);
 assert.equal(snapshot.events[0].sequence,13);assert.equal(snapshot.events.at(-1)?.sequence,140);
 snapshot.events[0].stage='mutated';snapshot.events.length=0;snapshot.totalEvents=0;
 const reread=trace.read();assert.equal(reread.totalEvents,140);assert.equal(reread.events[0].stage,'owner');assert.equal(reread.events.length,128);
});

test('diagnostic clock and error formatting failures cannot change a resource-owner rejection',async()=>{
 const trace=createGraphicsPreparationTrace(true,()=>{throw Error('clock unavailable');});
 const failure={toString(){throw Error('error formatter failed');}};
 await assert.rejects(trace.run('x'.repeat(500),2,()=>{throw failure;}),error=>error===failure);
 const rows=trace.read().events;assert.equal(rows[0].atMs,null);assert.equal(rows[0].stage.length,120);assert.equal(rows[1].error,'[Unprintable error]');
 const invalid=createGraphicsPreparationTrace(true,()=>Number.NaN);await invalid.run('sky',2,()=>{});assert.equal(invalid.read().events[1].atMs,null);
});

test('long owner messages are bounded without retaining owner objects',async()=>{
 const trace=createGraphicsPreparationTrace(true,()=>1),failure=Error('z'.repeat(2000));
 await assert.rejects(trace.run('waves',2,()=>{throw failure;}),error=>error===failure);
 assert.equal(trace.read().events[1].error,'z'.repeat(500));assert.doesNotThrow(()=>JSON.stringify(trace.read()));
});
