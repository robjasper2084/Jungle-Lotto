import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {stopNativeTrace,trustedRideReceipt,TRACE_CATEGORIES,TRACE_FLUSH_MS} from './macarthur-native-trace-export.mjs';
test('completion before acknowledgement',async()=>{
 const c=new EventEmitter(),receipt={};
 const event=await stopNativeTrace(c,async(session,method)=>{assert.equal(method,'Tracing.end');assert.equal(session.listenerCount('Tracing.tracingComplete'),1);session.emit('Tracing.tracingComplete',{stream:'raw',dataLossOccurred:false});await Promise.resolve();},receipt,100);
 assert.equal(event.stream,'raw');assert.equal(receipt.status,'completion-received');assert.ok(Number.isFinite(receipt.endAckWallMs)&&Number.isFinite(receipt.completeEventWallMs));assert.equal(c.listenerCount('Tracing.tracingComplete'),0);
});
test('completion after acknowledgement',async()=>{
 const c=new EventEmitter(),receipt={};
 const event=await stopNativeTrace(c,async()=>{setImmediate(()=>c.emit('Tracing.tracingComplete',{stream:'late'}));},receipt,100);
 assert.equal(event.stream,'late');assert.equal(c.listenerCount('Tracing.tracingComplete'),0);
});
test('missing completion is a bounded failure',async()=>{
 const c=new EventEmitter(),receipt={};await assert.rejects(stopNativeTrace(c,async()=>{},receipt,15),/timeout/);
 assert.equal(receipt.status,'failed');assert.ok(Number.isFinite(receipt.endAckWallMs));assert.equal(receipt.completeEventWallMs,undefined);assert.equal(c.listenerCount('Tracing.tracingComplete'),0);
});
test('command rejection removes listener',async()=>{
 const c=new EventEmitter(),receipt={};await assert.rejects(stopNativeTrace(c,async()=>{throw Error('CDP end failed');},receipt,100),/CDP end failed/);assert.equal(receipt.status,'failed');assert.equal(c.listenerCount('Tracing.tracingComplete'),0);
});
test('completion without stream rejected',async()=>{
 const c=new EventEmitter(),receipt={};await assert.rejects(stopNativeTrace(c,async()=>{c.emit('Tracing.tracingComplete',{});},receipt,100),/without raw stream/);assert.equal(c.listenerCount('Tracing.tracingComplete'),0);
});
test('trusted page receipt rejects shortened or untrusted input',()=>{
 const e={markers:[{label:'profile-start-click',atMs:100},{label:'first-w-keydown',atMs:200},{label:'w-keyup',atMs:90200}],errors:[],droppedMarkers:0,input:{wDown:191,wUp:1,untrustedMovement:0,windowBlurs:0,hiddenTransitions:0}};
 assert.equal(trustedRideReceipt(e),true);
 for(const k of ['untrustedMovement','windowBlurs','hiddenTransitions'])assert.equal(trustedRideReceipt({...e,input:{...e.input,[k]:1}}),false);
 assert.equal(trustedRideReceipt({...e,markers:e.markers.map((x,i)=>i===2?{...x,atMs:90199}:x)}),false);
 assert.equal(trustedRideReceipt({...e,droppedMarkers:1}),false);assert.equal(trustedRideReceipt({...e,markers:[...e.markers,e.markers[2]]}),false);
});
test('narrow trace retains required categories',()=>{
 for(const k of ['gpu','disabled-by-default-gpu.service','renderer.scheduler','blink.user_timing','devtools.timeline'])assert.ok(TRACE_CATEGORIES.includes(k));
 assert.equal(TRACE_FLUSH_MS,180000);
});
