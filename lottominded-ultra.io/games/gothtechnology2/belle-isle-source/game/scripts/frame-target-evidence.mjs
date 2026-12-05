import assert from 'node:assert/strict';

/** Serialize this self-contained observer with page.addInitScript. It never
 * replaces app hooks or RAF. read() returns detached copies of every receipt:
 * {version, events, errors, windows:[{label,startedAtMs,endedAtMs,baseline,
 * rafTimestamps,frames:[{scene,position,lastInteriorFrame,sampledAtMs}]}]}.
 * Wall/sample/event times use the page's performance.now() clock; RAF timestamps
 * are retained unchanged. An existing interior baseline is the first frame. */
export function installFrameTargetObserver(){
 if(Object.hasOwn(window,'__belleFrameTargetEvidence'))return;
 const data={version:1,events:[],windows:[],errors:[]};let active=null,lastFrame=null;
 const copy=value=>JSON.parse(JSON.stringify(value));
 const camera=()=>{
  try{
   if(typeof window.__gdsCamera!=='function')return null;
   const value=window.__gdsCamera();if(!value||value.unavailable)return null;
   return {scene:value.scene,position:Array.isArray(value.position)?[...value.position]:null,lastInteriorFrame:value.lastInteriorFrame};
  }catch(error){data.errors.push({atMs:performance.now(),error:String(error)});return null;}
 };
 const record=(type,event)=>data.events.push({type,atMs:performance.now(),trusted:event.isTrusted===true,
  hidden:document.hidden,focused:document.hasFocus(),camera:camera()});
 window.addEventListener('blur',event=>record('blur',event));
 window.addEventListener('focus',event=>record('focus',event));
 document.addEventListener('visibilitychange',event=>record('visibilitychange',event));
 const api=Object.freeze({
  begin(label){
   if(active)throw Error('A frame observation window is already active');
   if(typeof label!=='string'||!label.trim())throw Error('Missing observation label');
   const startedAtMs=performance.now(),baseline=camera();
   active={label,startedAtMs,endedAtMs:null,baseline,rafTimestamps:[],frames:[]};
   lastFrame=baseline?.lastInteriorFrame??null;
   if(baseline?.scene==='wintergarden')active.frames.push({...baseline,sampledAtMs:startedAtMs});
   data.windows.push(active);return copy(active);
  },
  end(){if(!active)return null;active.endedAtMs=performance.now();const result=copy(active);active=null;lastFrame=null;return result;},
  read(){return copy(data);},
 });
 Object.defineProperty(window,'__belleFrameTargetEvidence',{get:()=>api,configurable:false});
 function poll(atMs){
  if(active){
   active.rafTimestamps.push(atMs);const value=camera();
   if(value?.scene==='wintergarden'&&value.lastInteriorFrame!==lastFrame){
    active.frames.push({...value,sampledAtMs:performance.now()});lastFrame=value.lastInteriorFrame;
   }
  }
  requestAnimationFrame(poll);
 }
 requestAnimationFrame(poll);
}

const finite=value=>typeof value==='number'&&Number.isFinite(value);
function interior(camera){
 assert.equal(camera?.scene,'wintergarden','Missing actual interior view');
 assert(finite(camera.lastInteriorFrame)&&camera.lastInteriorFrame>0,'Missing interior frame timestamp');
 assert(Array.isArray(camera.position)&&camera.position.length===3&&camera.position.every(finite),'Invalid camera position');
}
export function assertGraphicsState(state,cap,{runtime=true}={}){
 assert([30,60,90].includes(cap),'Unsupported numeric frame target');
 assert.equal(state.ui?.quality,'high');assert.equal(state.ui?.cap,String(cap));
 assert.equal(state.saved?.quality,'high');assert.equal(state.saved?.cap,cap,'Saved cap must be the selected numeric value');
 assert.equal(state.hidden,false);assert.equal(state.focused,true);
 assert(Number.isSafeInteger(state.canvas?.width)&&state.canvas.width>0&&Number.isSafeInteger(state.canvas?.height)&&state.canvas.height>0,'Missing active canvas');
 if(runtime){
  assert.equal(state.runtime?.quality,'high');assert.equal(state.runtime?.effectiveQuality,'high');
  assert.equal(state.runtime?.frameCap,String(cap));assert.equal(Number(state.runtime?.adaptiveScale),1);
  assert(finite(Number(state.runtime?.pixelRatio))&&Number(state.runtime.pixelRatio)>0,'Invalid render pixel ratio');
 }
 return {selectedTarget:cap,quality:'high',nativePerformanceAccepted:false};
}
export function assertFreshInterior(before,after){
 assert(finite(before?.lastInteriorFrame)&&before.lastInteriorFrame>=0,'Missing pre-entry timestamp');interior(after);
 assert(after.lastInteriorFrame>before.lastInteriorFrame,'Entry must produce a fresh interior frame');return after;
}
export function summarizeFrames(window){
 assert(finite(window.startedAtMs)&&finite(window.endedAtMs)&&window.endedAtMs>=window.startedAtMs,'Incomplete observation window');
 assert(Array.isArray(window.rafTimestamps)&&window.rafTimestamps.length>0,'Missing raw RAF observations');
 for(let i=0;i<window.rafTimestamps.length;i++)assert(finite(window.rafTimestamps[i])&&(i===0||window.rafTimestamps[i]>window.rafTimestamps[i-1]),'Invalid RAF chronology');
 assert(Array.isArray(window.frames)&&window.frames.length>=2,'Missing distinct frame observations');
 const intervalsMs=[];
 for(let i=0;i<window.frames.length;i++){
  const frame=window.frames[i];interior(frame);assert(finite(frame.sampledAtMs),'Missing sample timestamp');
  if(i){const previous=window.frames[i-1],dt=frame.lastInteriorFrame-previous.lastInteriorFrame;
   assert(dt>0&&frame.sampledAtMs>=previous.sampledAtMs,'Invalid frame chronology');intervalsMs.push(dt);}
 }
 const sorted=[...intervalsMs].sort((a,b)=>a-b),quantile=p=>sorted[Math.max(0,Math.ceil(sorted.length*p)-1)];
 const totalMs=intervalsMs.reduce((sum,value)=>sum+value,0);
 return {frameCount:window.frames.length,samples:intervalsMs.length,intervalsMs,p50Ms:quantile(.5),p95Ms:quantile(.95),
  p99Ms:quantile(.99),maxMs:sorted.at(-1),intervalsOver250Ms:intervalsMs.filter(value=>value>250).length,
  observedFps:intervalsMs.length*1000/totalMs,nativePerformanceAccepted:false};
}
export function assertFocusRoundTrip({events,beforeHidden,afterHidden,resumed}){
 for(const state of [beforeHidden,afterHidden,resumed]){
  assert(finite(state.atMs)&&typeof state.hidden==='boolean'&&typeof state.focused==='boolean','Missing observed foreground state');interior(state.camera);
 }
 assert(beforeHidden.atMs<afterHidden.atMs&&afterHidden.atMs<resumed.atMs,'Invalid foreground observation order');
 for(const state of [beforeHidden,afterHidden])assert(state.hidden||!state.focused,'Background observation was actually foreground');
 assert.equal(resumed.hidden,false);assert.equal(resumed.focused,true);
 assert.deepEqual(beforeHidden.camera,afterHidden.camera,'Interior camera or frame advanced while backgrounded');
 assertFreshInterior(afterHidden.camera,resumed.camera);
 assert(Array.isArray(events)&&events.length>0,'Missing native foreground events');
 for(let i=0;i<events.length;i++){
  const event=events[i];assert(['blur','focus','visibilitychange'].includes(event.type)&&event.trusted===true,'Synthetic or unknown foreground event');
  assert(finite(event.atMs)&&(i===0||event.atMs>=events[i-1].atMs),'Invalid event chronology');
  assert(typeof event.hidden==='boolean'&&typeof event.focused==='boolean','Missing event foreground state');
 }
 const loss=events.findLast(event=>event.type==='blur'&&event.atMs<=beforeHidden.atMs&&!event.focused);
 const returned=events.find(event=>event.type==='focus'&&event.atMs>afterHidden.atMs&&event.atMs<=resumed.atMs&&event.focused);
 assert(loss&&returned,'Missing genuine loss and return focus events');
 assert(!events.some(event=>event.atMs>loss.atMs&&event.atMs<=afterHidden.atMs&&!event.hidden&&event.focused),'Foreground interruption during background evidence');
 assert(!events.some(event=>event.atMs>returned.atMs&&event.atMs<=resumed.atMs&&(event.hidden||!event.focused)),'Focus was lost again before resumed evidence');
 if(beforeHidden.hidden||afterHidden.hidden){
  const hidden=events.findLast(event=>event.type==='visibilitychange'&&event.hidden&&event.atMs<=beforeHidden.atMs);
  const visible=events.find(event=>event.type==='visibilitychange'&&!event.hidden&&event.atMs>afterHidden.atMs&&event.atMs<=resumed.atMs);
  assert(hidden&&visible,'Missing genuine hide and show events');
  assert(!events.some(event=>event.type==='visibilitychange'&&!event.hidden&&event.atMs>hidden.atMs&&event.atMs<=afterHidden.atMs),'Page became visible during hidden evidence');
 }
 return {integrationPassed:true,nativePerformanceAccepted:false,exactNativeFirstDtVerified:false};
}
