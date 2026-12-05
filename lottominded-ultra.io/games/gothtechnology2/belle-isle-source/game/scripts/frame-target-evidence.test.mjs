import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {installFrameTargetObserver,assertGraphicsState,assertFreshInterior,summarizeFrames,assertFocusRoundTrip} from './frame-target-evidence.mjs';

const camera=(lastInteriorFrame=100)=>({scene:'wintergarden',position:[0,1.63,15],lastInteriorFrame});
const state=cap=>({ui:{quality:'high',cap:String(cap)},saved:{quality:'high',cap},
 runtime:{quality:'high',effectiveQuality:'high',frameCap:String(cap),adaptiveScale:'1',pixelRatio:'1.000'},
 canvas:{width:1440,height:900},hidden:false,focused:true});
const frames=times=>({label:'native interval observation',startedAtMs:100,endedAtMs:times.at(-1)+1,
 baseline:camera(times[0]),rafTimestamps:times,frames:times.map(t=>({...camera(t),sampledAtMs:t+.5}))});
function focus(){
 const event=(type,atMs,hidden,focused)=>({type,atMs,hidden,focused,trusted:true,camera:camera()});
 return {events:[event('blur',200,true,false),event('visibilitychange',201,true,false),event('visibilitychange',500,false,false),event('focus',501,false,true)],
  beforeHidden:{atMs:210,hidden:true,focused:false,camera:camera()},afterHidden:{atMs:490,hidden:true,focused:false,camera:camera()},
  resumed:{atMs:520,hidden:false,focused:true,camera:camera(510)}};
}
test('all numeric targets restore High and runtime scale without certifying FPS',()=>{
 for(const cap of [30,60,90])assert.equal(assertGraphicsState(state(cap),cap).nativePerformanceAccepted,false);
 assert.doesNotThrow(()=>assertGraphicsState({...state(90),runtime:undefined},90,{runtime:false}));
});
test('wrong numeric/string caps and automatic quality reductions cannot pass',()=>{
 for(const mutate of [s=>s.saved.cap='90',s=>s.saved.cap=60,s=>s.ui.cap='60',s=>s.runtime.frameCap='60',
  s=>s.saved.quality='automatic',s=>s.runtime.effectiveQuality='smooth',s=>s.runtime.adaptiveScale='.65',s=>s.hidden=true,s=>s.canvas.width=0]){
  const value=state(90);mutate(value);assert.throws(()=>assertGraphicsState(value,90));
 }
 assert.throws(()=>assertGraphicsState(state(90),'90'));
});
test('entry rejects stale timestamps, wrong scenes and nonfinite camera data',()=>{
 assertFreshInterior(camera(),camera(101));
 for(const value of [camera(),camera(99),{...camera(101),scene:'exterior'},{...camera(101),position:[0,NaN,0]}])assert.throws(()=>assertFreshInterior(camera(),value));
});
test('60 observed FPS remains integration evidence only even when 90 is selected',()=>{
 const report=summarizeFrames(frames(Array.from({length:181},(_,i)=>100+i*1000/60)));
 assert.equal(report.samples,180);assert(Math.abs(report.observedFps-60)<1e-10);assert.equal(report.nativePerformanceAccepted,false);
 assert.equal(assertGraphicsState(state(90),90).nativePerformanceAccepted,false);
});
test('all long stalls remain in raw intervals, percentiles, maximum and observed rate',()=>{
 const report=summarizeFrames(frames([100,116,516,766,1067]));
 assert.deepEqual(report.intervalsMs,[16,400,250,301]);assert.equal(report.samples,4);
 assert.equal(report.intervalsOver250Ms,2);assert.equal(report.maxMs,400);assert.equal(report.p95Ms,400);
 assert.equal(report.observedFps,4000/967);assert.equal(report.nativePerformanceAccepted,false);
});
test('duplicate/reversed/nonfinite frames and incomplete windows fail',()=>{
 for(const value of [frames([100,100]),frames([100,99]),frames([100,Infinity]),{...frames([100,117]),endedAtMs:null},
  {...frames([100,117]),rafTimestamps:[]}])assert.throws(()=>summarizeFrames(value));
});
test('genuine focus cycle proves continuity but never exact native reset dt or FPS',()=>{
 const report=assertFocusRoundTrip(focus());assert.equal(report.integrationPassed,true);
 assert.equal(report.exactNativeFirstDtVerified,false);assert.equal(report.nativePerformanceAccepted,false);
});
test('a genuine focus event may precede the visible event on return',()=>{
 const value=focus();value.events[2]={...value.events[2],type:'focus',hidden:true,focused:true};
 value.events[3]={...value.events[3],type:'visibilitychange'};assertFocusRoundTrip(value);
});
test('synthetic/missing events, background movement, stale return and lost focus fail',()=>{
 for(const mutate of [v=>v.events[0].trusted=false,v=>v.events=v.events.filter(e=>e.type!=='focus'),
  v=>v.events=v.events.filter(e=>e.type!=='visibilitychange'),v=>v.afterHidden.camera.lastInteriorFrame++,
  v=>v.afterHidden.camera.position[0]++,v=>v.resumed.camera.lastInteriorFrame=100,v=>v.resumed.focused=false,
  v=>v.events[2].atMs=300]){const value=focus();mutate(value);assert.throws(()=>assertFocusRoundTrip(value));}
});

function observerFixture(){
 let now=100,reads=0,next=null,current=camera();const listeners={};
 const window={__gdsCamera:()=>{reads++;return current;},addEventListener:(name,fn)=>listeners[name]=fn};
 const document={hidden:false,hasFocus:()=>!document.hidden,addEventListener:(name,fn)=>listeners[name]=fn};
 const raf=fn=>{next=fn;};
 const context=vm.createContext({window,document,performance:{now:()=>now},requestAnimationFrame:raf});
 vm.runInContext('('+installFrameTargetObserver.toString()+')()',context);
 return {api:window.__belleFrameTargetEvidence,window,document,reads:()=>reads,
  tick(at,frame=at){now=at;current=camera(frame);const fn=next;next=null;fn(at);},
  event(type,trusted=true){listeners[type]({isTrusted:trusted});},setCamera(value){current=value;},
  hook:window.__gdsCamera,raf};
}
test('serialized observer preserves app hooks, raw RAFs, distinct frames and detached receipts',()=>{
 const f=observerFixture();f.tick(101);assert.equal(f.reads(),0,'inactive RAF must not read the camera');
 f.api.begin('cap90');f.tick(110,101);f.tick(120,117);f.tick(130,117);f.tick(450,450);
 const ended=f.api.end(),data=f.api.read();assert.equal(data.windows.length,1);
 assert.deepEqual([...ended.rafTimestamps],[110,120,130,450]);assert.deepEqual(Array.from(ended.frames,x=>x.lastInteriorFrame),[101,117,450]);
 assert.equal(summarizeFrames(JSON.parse(JSON.stringify(ended))).intervalsOver250Ms,1);
 data.windows[0].frames.length=0;assert.equal(f.api.read().windows[0].frames.length,3);
 const reads=f.reads();f.tick(500);assert.equal(f.reads(),reads);assert.strictEqual(f.window.__gdsCamera,f.hook);
 assert.equal(Object.getOwnPropertyDescriptor(f.window,'__belleFrameTargetEvidence').set,undefined);
 assert.equal(Object.getOwnPropertyDescriptor(f.window,'__belleFrameTargetEvidence').configurable,false);
});
test('observer records real event flags and camera without fabricating trust or losing raw regressions',()=>{
 const f=observerFixture();f.api.begin('focus');f.document.hidden=true;f.event('blur');f.event('visibilitychange',false);
 f.tick(120,90);f.api.end();const data=JSON.parse(JSON.stringify(f.api.read()));
 assert.equal(data.events[0].trusted,true);assert.equal(data.events[1].trusted,false);
 assert.equal(data.events[0].hidden,true);assert.equal(data.events[0].focused,false);
 assert.equal(data.events[0].camera.lastInteriorFrame,100);assert.equal(data.windows[0].frames[1].lastInteriorFrame,90);
 assert.throws(()=>summarizeFrames(data.windows[0]));assert.equal(data.errors.length,0);
});
