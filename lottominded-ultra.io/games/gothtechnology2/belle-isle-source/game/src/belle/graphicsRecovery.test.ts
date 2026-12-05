import test,{type TestContext} from 'node:test';
import assert from 'node:assert/strict';
import {getEventListeners} from 'node:events';
import {GraphicsRecovery} from './graphicsRecovery.ts';
import {captureStartupContext,checkStartupContext} from './startupWork.ts';
const realTimeout=setTimeout;
const flush=()=>new Promise<void>(resolve=>realTimeout(resolve,0));
const microtasks=async()=>{for(let i=0;i<8;i++)await Promise.resolve();};
function deferred(){let resolve!:()=>void,reject!:(error:Error)=>void;const promise=new Promise<void>((ok,no)=>{resolve=ok;reject=no;});return{promise,resolve,reject};}
function fixture(t:TestContext,restore: (signal:AbortSignal)=>Promise<void>=async()=>{}){
 let lost=false,hidden=false,suspended=0,resumed=0;
 const canvas=new EventTarget(),gl={isContextLost:()=>lost};
 const states:ReturnType<GraphicsRecovery['snapshot']>[]=[];
 const recovery=new GraphicsRecovery(canvas,state=>states.push(state),()=>hidden);
 recovery.connect({context:()=>gl,suspend:()=>suspended++,restore,resume:()=>resumed++});
 t.after(()=>recovery.dispose());
 return{canvas,gl,recovery,states,get suspended(){return suspended;},get resumed(){return resumed;},
  lose(){lost=true;const event=new Event('webglcontextlost',{cancelable:true});canvas.dispatchEvent(event);assert.equal(event.defaultPrevented,true);},
  restore(){lost=false;canvas.dispatchEvent(new Event('webglcontextrestored'));},
  hidden(value:boolean){hidden=value;recovery.visibilityChanged();}};
}
test('temporary context loss keeps rendering blocked until owned resources finish',async t=>{
 const work=deferred(),f=fixture(t,()=>work.promise);
 f.lose();assert.equal(f.recovery.check(f.gl),false);assert.equal(f.suspended,1);
 f.restore();await flush();assert.equal(f.recovery.snapshot().phase,'restoring');assert.equal(f.resumed,0);
 work.resolve();await flush();assert.equal(f.recovery.check(f.gl),true);assert.equal(f.resumed,1);
 assert.equal(f.recovery.snapshot().recoveries,1);
 assert.deepEqual(f.recovery.snapshot().events.map(e=>e.phase),['lost','restoring','ready']);
});
test('Three restoration listeners installed later run before resource work',async t=>{
 let rendererReset=false;
 const f=fixture(t,async()=>{assert.equal(rendererReset,true);});
 f.canvas.addEventListener('webglcontextrestored',()=>{rendererReset=true;});
 f.lose();f.restore();await flush();assert.equal(f.resumed,1);
});
test('native restored-listener microtask checkpoints cannot start recovery before Three and the epoch observer',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const canvas=new EventTarget();let lost=false,rendererReset=false,calls=0,resumed=0,preparedGeneration:number|undefined;
 const gl={isContextLost:()=>lost};
 const renderer={domElement:canvas,getContext:()=>gl} as unknown as Parameters<typeof captureStartupContext>[0];
 const recovery=new GraphicsRecovery(canvas,()=>{},()=>false);t.after(()=>recovery.dispose());
 recovery.connect({context:()=>gl,suspend(){},restore:async()=>{
  calls++;assert.equal(rendererReset,true,'Three must finish its restored listener before resource work');
  const stamp=captureStartupContext(renderer);preparedGeneration=stamp.generation;
  await Promise.resolve();checkStartupContext(renderer,stamp,'graphics restoration');
 },resume(){resumed++;}});
 canvas.addEventListener('webglcontextrestored',()=>{rendererReset=true;});
 captureStartupContext(renderer);
 lost=true;canvas.dispatchEvent(new Event('webglcontextlost',{cancelable:true}));lost=false;
 // UA event dispatch can checkpoint microtasks after each native callback.
 // Synchronous dispatchEvent() would hide this ordering bug from the test.
 for(const listener of getEventListeners(canvas,'webglcontextrestored')){
  listener.call(canvas,new Event('webglcontextrestored'));await microtasks();
  assert.equal(calls,0,'GPU restoration must wait for the next task, not a listener microtask');
 }
 t.mock.timers.tick(0);await microtasks();
 assert.equal(calls,1);assert.equal(resumed,1);assert.equal(preparedGeneration,2);
 assert.equal(recovery.snapshot().phase,'ready');assert.equal(recovery.snapshot().losses,1);assert.equal(recovery.snapshot().recoveries,1);
});
test('second loss drains old work and cannot accept stale completion',async t=>{
 const first=deferred(),second=deferred(),signals:AbortSignal[]=[];
 const f=fixture(t,signal=>{signals.push(signal);return signals.length===1?first.promise:second.promise;});
 f.lose();f.restore();await flush();assert.equal(signals.length,1);
 f.lose();assert.equal(signals[0].aborted,true);f.restore();await flush();
 assert.equal(signals.length,1,'replacement must not overlap old owner cleanup');
 first.resolve();await flush();assert.equal(signals.length,2);assert.equal(f.resumed,0);
 second.resolve();await flush();assert.equal(f.resumed,1);assert.equal(f.recovery.snapshot().losses,2);
});
test('failed owner work stays blocked and an explicit retry can recover',async t=>{
 let attempts=0;
 const f=fixture(t,async()=>{if(++attempts===1)throw Error('PMREM reconstruction failed');});
 f.lose();f.restore();await flush();assert.equal(f.recovery.snapshot().phase,'failed');
 assert.equal(f.recovery.check(f.gl),false);assert.equal(f.recovery.canRetry,true);assert.equal(f.resumed,0);
 f.recovery.retry();await flush();assert.equal(f.resumed,1);assert.equal(attempts,2);
});
test('hidden restored tabs defer GPU reconstruction until visible',async t=>{
 let calls=0;const f=fixture(t,async()=>{calls++;});
 f.hidden(true);f.lose();f.restore();await flush();assert.equal(calls,0);
 f.hidden(false);await flush();assert.equal(calls,1);assert.equal(f.resumed,1);
});
test('a lost context that does not return times out without retry loops or reload',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const f=fixture(t);f.lose();t.mock.timers.tick(12000);await flush();
 assert.equal(f.recovery.snapshot().phase,'failed');assert.equal(f.recovery.canRetry,false);
 for(let i=0;i<100;i++)assert.equal(f.recovery.check(f.gl),false);
 assert.equal(f.recovery.snapshot().losses,1);assert.equal(f.suspended,1);
 f.restore();t.mock.timers.tick(0);await flush();assert.equal(f.resumed,1,'late genuine restoration is still allowed');
});
test('hiding during reconstruction cancels it and defers resumption until foreground',async t=>{
 const first=deferred();let attempts=0,signal:AbortSignal|undefined;
 const f=fixture(t,s=>{signal=s;return ++attempts===1?first.promise:Promise.resolve();});
 f.lose();f.restore();await flush();f.hidden(true);assert.equal(signal!.aborted,true);
 first.resolve();await flush();assert.equal(f.resumed,0);assert.equal(f.recovery.blocked,true);
 f.hidden(false);await flush();assert.equal(f.resumed,1);assert.equal(attempts,2);assert.equal(f.recovery.snapshot().losses,1);
});
test('restoration timeout cannot overlap an uncooperative owner or accept its success',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const work=deferred();let calls=0;
 const f=fixture(t,()=>{calls++;return work.promise;});
 f.lose();f.restore();t.mock.timers.tick(0);await flush();t.mock.timers.tick(90000);await flush();
 assert.equal(f.recovery.snapshot().phase,'failed');f.recovery.retry();t.mock.timers.tick(0);await flush();assert.equal(calls,1);
 work.resolve();await flush();assert.equal(calls,2);assert.equal(f.resumed,1);
 assert.equal(f.recovery.snapshot().recoveries,1);
});
test('creation errors remain actionable failures and never certify a partial renderer',async t=>{
 const f=fixture(t);f.canvas.dispatchEvent(new Event('webglcontextcreationerror'));
 assert.equal(f.recovery.snapshot().phase,'unavailable');f.restore();await flush();
 assert.equal(f.recovery.check(f.gl),false);assert.equal(f.resumed,0);assert.equal(f.recovery.canRetry,false);
});
test('interrupted incomplete boot is not replayed or marked ready',async t=>{
 const f=fixture(t);f.lose();f.recovery.startupFailed(Error('world construction interrupted'));f.restore();await flush();
 assert.equal(f.recovery.snapshot().phase,'failed');assert.equal(f.resumed,0);assert.equal(f.recovery.canRetry,false);
});
test('restore before boot hooks connect waits for resource owners',async t=>{
 const canvas=new EventTarget();let lost=true,calls=0;
 const recovery=new GraphicsRecovery(canvas,()=>{},()=>false);t.after(()=>recovery.dispose());
 canvas.dispatchEvent(new Event('webglcontextlost',{cancelable:true}));lost=false;
 canvas.dispatchEvent(new Event('webglcontextrestored'));await flush();assert.equal(recovery.blocked,true);
 recovery.connect({context:()=>({isContextLost:()=>lost}),suspend(){},restore:async()=>{calls++;},resume(){}});
 await flush();assert.equal(calls,1);assert.equal(recovery.blocked,false);
});
test('disposal removes listeners and aborts pending work without a late resume',async t=>{
 const work=deferred();let signal:AbortSignal|undefined;
 const f=fixture(t,s=>{signal=s;return work.promise;});f.lose();f.restore();await flush();f.recovery.dispose();
 assert.equal(signal!.aborted,true);
 for(const event of ['webglcontextlost','webglcontextrestored','webglcontextcreationerror'])assert.equal(getEventListeners(f.canvas,event).length,0);
 work.resolve();await flush();assert.equal(f.resumed,0);
});
test('disposal cancels a queued restoration task before any owner work begins',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});let calls=0;
 const f=fixture(t,async()=>{calls++;});f.lose();f.restore();f.recovery.dispose();
 t.mock.timers.tick(0);await microtasks();assert.equal(calls,0);assert.equal(f.resumed,0);
 assert.equal(getEventListeners(f.canvas,'webglcontextrestored').length,0);
});
test('a loss in the restored dispatch keeps the obsolete recovery from starting',async t=>{
 let called=0;const f=fixture(t,async()=>{called++;});
 f.lose();f.canvas.addEventListener('webglcontextrestored',()=>f.lose(),{once:true});
 f.restore();await flush();assert.equal(called,0);assert.equal(f.recovery.blocked,true);
 f.restore();await flush();assert.equal(called,1);
});
