import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {installComparisonLiveness} from './staged-landmark-comparison-liveness.mjs';
import {installLandmarkComparisonObserver} from './landmark-comparison-observer.mjs';

const copy=value=>structuredClone(value),identity=()=>[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];
class DetailEvent extends Event{constructor(detail){super('observe');this.detail=detail;}}
function target(properties={}){
 const listeners=new Map();
 return {...properties,listeners,addEventListener(type,fn,options){const rows=listeners.get(type)??[];rows.push({fn,options});listeners.set(type,rows);},
  emit(type,extra={}){const event={type,target:this,isTrusted:true,statusMessage:'',defaultPrevented:false,cancelable:false,preventDefault(){throw Error('The diagnostic must not prevent an event');},...extra};
   for(const {fn}of listeners.get(type)??[])fn(event);return event;}};
}
/** Uses the actual unchanged render observer with deterministic native-method
 * doubles. This is a forwarding/diagnostic contract, not native Metal evidence. */
function fixture({order='observer-first',setterFailure=null,descriptor=null,throwContext=false,installLiveness=installComparisonLiveness}={}){
 let clock=0,lost=false,scheduled=null,focused=true,contextReads=0;
 const calls=[],scheduler={raf:0,cancel:0,timeouts:0,intervals:0},rootEvents=target();
 const canvas=target({id:'game',width:390,height:844});
 const document=target({hidden:false,visibilityState:'visible',getElementById:id=>id==='game'?canvas:null,hasFocus:()=>focused});
 const gl={isContextLost(){contextReads++;if(throwContext)throw Error('Synthetic context read failure');return lost;}};
 const scene={id:1,uuid:'scene',name:'Original island',type:'Scene',isScene:true,children:[],visible:true};
 const mesh=(id,name)=>({id,uuid:'mesh-'+id,name,type:'Mesh',isMesh:true,visible:true,children:[],parent:scene,
  geometry:{id:id+40,index:{count:6}},material:{id:id+60},position:{x:0,y:0,z:0},matrixWorld:{elements:identity()},layers:{mask:1}});
 scene.children=[mesh(2,'107227742_Aquarium illuminated habitat'),mesh(3,'107310050_Conservatory concrete paving')];
 const camera={id:10,uuid:'camera',name:'Main camera',type:'PerspectiveCamera',isCamera:true,isPerspectiveCamera:true,
  matrixWorld:{elements:identity()},matrixWorldInverse:{elements:identity()},projectionMatrix:{elements:identity()},projectionMatrixInverse:{elements:identity()},
  fov:60,aspect:390/844,near:.1,far:12000,zoom:1};
 const renderer={domElement:canvas,info:{autoReset:true,render:{frame:0,calls:0,triangles:0,lines:0,points:0}},xr:{isPresenting:false},
  getContext(){calls.push({kind:'getContext',receiver:this});return gl;},getRenderTarget:()=>null,
  renderBufferDirect(...args){calls.push({kind:'direct',receiver:this,args});this.info.render.calls++;this.info.render.triangles+=2;},
  render(...args){calls.push({kind:'render',receiver:this,args});this.info.render.frame++;
   Object.assign(this.info.render,{calls:0,triangles:0,lines:0,points:0});
   for(const mesh of scene.children)this.renderBufferDirect(args[1],args[0],mesh.geometry,mesh.material,mesh,null);return 'native-render-return';}};
 const setterReturn={native:'set-return'};
 function originalSet(...args){calls.push({kind:'set',receiver:this,args});if(setterFailure)throw setterFailure;scheduled=args[0];return setterReturn;}
 Object.defineProperty(renderer,'setAnimationLoop',descriptor??{value:originalSet,writable:true,configurable:true,enumerable:true});
 const context=vm.createContext({document,EventTarget,Event,structuredClone,Float32Array,Uint32Array,
  performance:{now:()=>++clock},addEventListener:rootEvents.addEventListener.bind(rootEvents),
  requestAnimationFrame(){scheduler.raf++;return 91;},cancelAnimationFrame(){scheduler.cancel++;},
  setTimeout(){scheduler.timeouts++;return 92;},setInterval(){scheduler.intervals++;return 93;},
  __landmarkComparisonInputs:{phase:'boot'}});
 const install=fn=>vm.runInContext('('+fn.toString()+')()',context);
 if(order==='observer-first'){install(installLandmarkComparisonObserver);install(installLiveness);}
 else{install(installLiveness);install(installLandmarkComparisonObserver);}
 context.__THREE_DEVTOOLS__.dispatchEvent(new DetailEvent(renderer));
 const global=vm.runInContext('globalThis',context);
 return {context,global,renderer,canvas,document,camera,scene,calls,scheduler,setterReturn,originalSet,
  observer:context.__landmarkComparisonObserver,diagnostic:context.__landmarkComparisonLiveness,
  scheduled:()=>scheduled,deliver:(receiver,args)=>Reflect.apply(scheduled,receiver,args),
  draw:()=>renderer.render(scene,camera),phase:name=>{context.__landmarkComparisonInputs.phase=name;},
  lose:value=>{lost=value;},focus:value=>{focused=value;},contextReads:()=>contextReads,
  emitRoot:(type,extra={})=>rootEvents.emit(type,{target:global,...extra}),
  emitElementBlur:()=>rootEvents.emit('blur',{target:canvas}),installAgain:()=>install(installComparisonLiveness)};
}

test('liveness forwarding preserves all registration and callback receivers, arguments, and return identities',()=>{
 const f=fixture(),registerReceiver={sentinel:'register-this'},callbackReceiver={sentinel:'callback-this'},extra={sentinel:'extra'},frame={sentinel:'xr-frame'};
 const returns=[{sentinel:'object'},Promise.resolve('same promise'),undefined];
 for(const result of returns){let invoked=0;
  function callback(...args){invoked++;assert.equal(this,callbackReceiver);assert.deepEqual(args,[123.456,frame,extra]);return result;}
  assert.equal(Reflect.apply(f.renderer.setAnimationLoop,registerReceiver,[callback,extra]),f.setterReturn);
  const call=f.calls.filter(row=>row.kind==='set').at(-1);assert.equal(call.receiver,registerReceiver);assert.equal(call.args.length,2);assert.equal(call.args[1],extra);
  assert.equal(f.deliver(callbackReceiver,[123.456,frame,extra]),result);assert.equal(invoked,1);
 }
 const report=f.diagnostic.snapshot();assert.equal(report.totals.callbacksEntered,3);assert.equal(report.totals.callbacksCompleted,3);
 assert.equal(report.callbacks.at(-1).deliveredTimestamp,123.456);assert.equal(report.callbacks.at(-1).argumentCount,3);
 assert.deepEqual(f.scheduler,{raf:0,cancel:0,timeouts:0,intervals:0});
});

test('null, undefined, omitted and nonfunction registrations retain exact arguments without callbacks or scheduling',()=>{
 const f=fixture(),object={original:'invalid-but-forwarded'},cases=[[],[null],[undefined],[object],[0],[false]];
 for(const args of cases){assert.equal(Reflect.apply(f.renderer.setAnimationLoop,f.renderer,args),f.setterReturn);
  const call=f.calls.filter(row=>row.kind==='set').at(-1);assert.deepEqual(call.args,args);}
 const report=f.diagnostic.snapshot();assert.equal(report.totals.registrationsEntered,cases.length);assert.equal(report.totals.callbacksEntered,0);
 assert.deepEqual(f.scheduler,{raf:0,cancel:0,timeouts:0,intervals:0});
});

test('independent altered receiver, argument, return, invocation, registration and scheduler controls are rejected',()=>{
 function contract(installLiveness){
  const f=fixture({installLiveness}),registrationThis={registration:1},callbackThis={callback:1},extra={extra:1},result={result:1};let calls=0;
  function callback(...args){calls++;assert.equal(this,callbackThis);assert.deepEqual(args,[5,extra]);return result;}
  assert.equal(Reflect.apply(f.renderer.setAnimationLoop,registrationThis,[callback,extra]),f.setterReturn);
  const registration=f.calls.find(row=>row.kind==='set');assert.equal(registration.receiver,registrationThis);assert.equal(registration.args[1],extra);
  assert.equal(f.deliver(callbackThis,[5,extra]),result);assert.equal(calls,1);
  Reflect.apply(f.renderer.setAnimationLoop,registrationThis,[]);assert.equal(f.calls.filter(row=>row.kind==='set').at(-1).args.length,0);
  assert.deepEqual(f.scheduler,{raf:0,cancel:0,timeouts:0,intervals:0});
 }
 contract(installComparisonLiveness);
 const source=installComparisonLiveness.toString();
 for(const [label,before,after]of [
  ['callback receiver','Reflect.apply(original,this,args)','Reflect.apply(original,null,args)'],
  ['callback arguments','Reflect.apply(original,this,args)','Reflect.apply(original,this,args.slice(0,1))'],
  ['callback result','try{return Reflect.apply(original,this,args);}','try{Reflect.apply(original,this,args);return undefined;}'],
  ['duplicate callback','try{return Reflect.apply(original,this,args);}','try{Reflect.apply(original,this,args);return Reflect.apply(original,this,args);}'],
  ['registration receiver','Reflect.apply(original,this,callArgs)','Reflect.apply(original,renderer,callArgs)'],
  ['omitted registration','let row=null,callArgs=args;','let row=null,callArgs=args.length?args:[null];'],
  ['extra scheduler','installedAtMs=now();initialDocument=documentState();','requestAnimationFrame(()=>{});installedAtMs=now();initialDocument=documentState();'],
 ]){
  assert.equal(source.split(before).length-1,1,label+' mutation must be unique');
  const mutant=vm.runInNewContext('('+source.replace(before,after)+')');assert.throws(()=>contract(mutant),undefined,label+' must fail the independent forwarding contract');
 }
});

test('re-registration reuses one wrapper for the same callback and preserves method descriptor flags',()=>{
 const f=fixture(),fn=()=>1,descriptor=Object.getOwnPropertyDescriptor(f.renderer,'setAnimationLoop');
 for(const key of ['writable','configurable','enumerable'])assert.equal(descriptor[key],true);
 f.renderer.setAnimationLoop(fn);const first=f.scheduled();f.renderer.setAnimationLoop(null);f.renderer.setAnimationLoop(fn);
 assert.equal(f.scheduled(),first);f.installAgain();assert.equal(f.renderer.setAnimationLoop,descriptor.value);
 assert.equal(f.calls.filter(row=>row.kind==='set').length,3);assert.equal(f.diagnostic.snapshot().totals.registrationsEntered,3);
});

test('native setter and callback exception objects propagate unchanged, with no recovery or second call',()=>{
 const sentinel={original:'exception'},setting=fixture({setterFailure:sentinel});
 assert.throws(()=>setting.renderer.setAnimationLoop(()=>{}),error=>error===sentinel);
 assert.equal(setting.calls.filter(row=>row.kind==='set').length,1);assert.equal(setting.diagnostic.snapshot().totals.registrationsThrew,1);
 const f=fixture();let entered=0;f.renderer.setAnimationLoop(()=>{entered++;throw sentinel;});
 assert.throws(()=>f.deliver(null,[5]),error=>error===sentinel);assert.equal(entered,1);
 const report=f.diagnostic.snapshot();assert.equal(report.totals.callbacksThrew,1);assert.equal(report.coverage.activeCallbacks,0);assert.equal(report.callbacks[0].threw,true);
 assert.deepEqual(f.scheduler,{raf:0,cancel:0,timeouts:0,intervals:0});
});

test('the unchanged strict observer keeps stale post-arm frames rejected during callback delivery without a render',()=>{
 for(const order of ['observer-first','liveness-first']){
  const f=fixture({order});let render=true;
  f.renderer.setAnimationLoop(()=>{if(render)return f.draw();});f.deliver(f.renderer,[10]);assert.equal(f.observer.ready(),true);
  const arm=f.observer.arm();render=false;f.phase('aquarium-travel-to-entrance');
  for(let i=0;i<10;i++)f.deliver(f.renderer,[20+i]);
  assert.equal(f.observer.frame(),arm.afterSequence);assert.equal(f.observer.ready(),false);assert.equal(f.observer.snapshot().captureInvalidPasses,0);
  const report=f.diagnostic.snapshot(),phase=report.phases.find(row=>row.phase==='aquarium-travel-to-entrance');
  assert.equal(phase.callbacksEntered,10);assert.equal(phase.observerSequenceChanged,0);assert.equal(phase.rendererCounterChanged,0);
  assert.equal(report.currentContextLost,false);assert.equal(report.unavailable.scenePreparing,null);
  render=true;for(let i=0;i<6;i++)f.deliver(f.renderer,[40+i]);
  assert.equal(f.observer.ready(),true);assert(f.observer.snapshot().history.slice(-6).every(row=>row.valid&&row.sequence>arm.afterSequence));
 }
});

test('callback non-delivery stays distinct from delivered no-render and lost-context callbacks',()=>{
 const f=fixture();f.renderer.setAnimationLoop(()=>{if(!f.renderer.getContext().isContextLost())f.draw();});
 f.deliver(null,[1]);f.observer.arm();const before=f.diagnostic.snapshot();f.phase('aquarium-travel-to-entrance');
 const noDelivery=f.diagnostic.snapshot();assert.equal(noDelivery.totals.callbacksEntered,before.totals.callbacksEntered);
 assert.equal(noDelivery.lastCallback.observerSequenceAfter,before.lastCallback.observerSequenceAfter);assert.equal(f.observer.ready(),false);
 f.lose(true);f.canvas.emit('webglcontextlost');for(let i=0;i<5;i++)f.deliver(null,[2+i]);
 const blocked=f.diagnostic.snapshot();assert.equal(blocked.totals.callbacksEntered,before.totals.callbacksEntered+5);
 assert.equal(blocked.totals.contextLostAtEntry,5);assert.equal(blocked.totals.contextLostEvents,1);
 assert.equal(blocked.currentObserverSequence,before.currentObserverSequence);assert.equal(f.observer.ready(),false);
 f.lose(false);f.canvas.emit('webglcontextrestored');f.deliver(null,[8]);assert.equal(f.observer.ready(),true);
 assert.equal(f.diagnostic.snapshot().totals.contextRestoredEvents,1);
});

test('existing later gate wrapper remains the registered body and retains its delivery/scheduling behavior',()=>{
 const f=fixture(),observedSet=f.renderer.setAnimationLoop;let blocked=true,bodyCalls=0;
 // The existing application wraps the constructor-time method later. The
 // diagnostic observes delivery into this gate, not the private body count.
 f.renderer.setAnimationLoop=function(callback){return observedSet.call(this,function(...args){if(!blocked)return Reflect.apply(callback,this,args);});};
 function body(){bodyCalls++;return f.draw();}f.renderer.setAnimationLoop(body);
 for(let i=0;i<5;i++)f.deliver(f.renderer,[i]);assert.equal(bodyCalls,0);
 blocked=false;assert.equal(f.deliver(f.renderer,[6]),'native-render-return');assert.equal(bodyCalls,1);
 const report=f.diagnostic.snapshot();assert.equal(report.totals.callbacksEntered,6);assert.equal(report.totals.observerSequenceChanged,1);
 assert.equal(report.coverage.publicRegistrationStillForwarder,false);assert.equal(report.unavailable.applicationCallbackBodyEntries,null);
 assert.deepEqual(f.scheduler,{raf:0,cancel:0,timeouts:0,intervals:0});
});

test('lifecycle receipts preserve context loss/restoration and window visibility without treating element blur as window blur',()=>{
 const f=fixture();f.emitElementBlur();assert.equal(f.diagnostic.snapshot().totals.lifecycleEvents,0);
 f.focus(false);f.emitRoot('blur');f.document.hidden=true;f.document.visibilityState='hidden';f.document.emit('visibilitychange');
 f.emitRoot('pagehide',{persisted:true});f.document.emit('freeze');f.lose(true);f.canvas.emit('webglcontextlost');
 f.lose(false);f.canvas.emit('webglcontextrestored');f.document.emit('resume');f.emitRoot('pageshow',{persisted:true});
 f.document.hidden=false;f.document.visibilityState='visible';f.document.emit('visibilitychange');f.focus(true);f.emitRoot('focus');
 const report=f.diagnostic.snapshot();assert.equal(report.totals.lifecycleEvents,10);assert.equal(report.totals.contextLostEvents,1);assert.equal(report.totals.contextRestoredEvents,1);
 assert.equal(report.lifecycle[1].document.hidden,true);assert.equal(report.lifecycle[2].persisted,true);assert.equal(report.currentDocument.focused,true);
 for(const host of [f.document,f.canvas])for(const rows of host.listeners.values())for(const {options}of rows)assert.equal(options.passive,true);
 assert.deepEqual(f.scheduler,{raf:0,cancel:0,timeouts:0,intervals:0});
});

test('raw context status and existing cancellation fields are preserved without preventing or recovering an event',()=>{
 const f=fixture(),status='GPU context lost: device reset, \"driver\" detail\n原文 \u0000 tail';
 f.lose(true);f.canvas.emit('webglcontextlost',{statusMessage:status,defaultPrevented:true,cancelable:true});
 const report=f.diagnostic.snapshot(),row=report.lifecycle[0];
 assert.deepEqual(copy(row.contextDetails),{statusMessage:status,statusMessageCodeUnits:status.length,statusMessageRetained:true,defaultPrevented:true,cancelable:true});
 assert.equal(report.contextEventDetailsPassed,true);assert.equal(report.currentContextLost,true);assert.equal(report.totals.contextRestoredEvents,0);
 assert.equal(f.canvas.listeners.get('webglcontextlost')[0].options.passive,true);assert.deepEqual(f.scheduler,{raf:0,cancel:0,timeouts:0,intervals:0});
});

test('oversized context status is an explicit incomplete diagnostic rather than a truncated accepted message',()=>{
 const f=fixture(),status='x'.repeat(8193);let calls=0;f.renderer.setAnimationLoop(()=>++calls);
 f.lose(true);f.canvas.emit('webglcontextlost',{statusMessage:status,cancelable:true});assert.equal(f.deliver(null,[1]),1);
 const report=f.diagnostic.snapshot(),row=report.lifecycle[0];
 assert.equal(row.contextDetails.statusMessage,null);assert.equal(row.contextDetails.statusMessageCodeUnits,status.length);assert.equal(row.contextDetails.statusMessageRetained,false);
 assert.equal(report.dropped.contextStatusMessages,1);assert.equal(report.contextEventDetailsPassed,false);assert.equal(report.errors.length,1);assert.equal(calls,1);
});

test('throwing raw context fields retain the lifecycle event and make diagnostic collection incomplete',()=>{
 const f=fixture();f.lose(true);const event={type:'webglcontextlost',isTrusted:true,cancelable:true,defaultPrevented:true,get statusMessage(){throw Error('Unreadable actual event status');}};
 for(const {fn}of f.canvas.listeners.get('webglcontextlost'))fn(event);
 const report=f.diagnostic.snapshot();assert.equal(report.lifecycle.length,1);assert.equal(report.contextEventDetailErrors,1);assert.equal(report.contextEventDetailsPassed,false);
 assert.equal(report.lifecycle[0].contextDetails.statusMessage,null);assert.equal(report.lifecycle[0].contextDetails.cancelable,true);
 assert.match(report.errors[0].message,/Unreadable actual event status/);assert.equal(report.affectsOriginalVerdict,false);
});

test('histories and phase cardinality stay bounded while lifetime counts and discarded quantities remain explicit',()=>{
 const f=fixture();f.renderer.setAnimationLoop(()=>{});
 for(let i=0;i<250;i++){f.phase('phase-'+i);f.deliver(null,[i]);f.document.emit('visibilitychange');f.renderer.setAnimationLoop(null);f.renderer.setAnimationLoop(()=>{});}
 const report=f.diagnostic.snapshot();assert.equal(report.callbacks.length,64);assert.equal(report.lifecycle.length,64);assert.equal(report.registrations.length,16);assert.equal(report.phases.length,32);
 assert.equal(report.totals.callbacksEntered,250);assert.equal(report.dropped.callbacks,186);assert.equal(report.dropped.lifecycle,186);
 assert.equal(report.dropped.phaseCallbacks,218);assert.equal(report.totals.registrationsEntered,501);assert.equal(report.dropped.registrations,485);
 assert.equal(report.firstCallback.ordinal,1);assert.equal(report.lastCallback.ordinal,250);
 report.totals.callbacksEntered=-1;report.firstCallback.ordinal=-1;assert.equal(f.diagnostic.snapshot().totals.callbacksEntered,250);assert.equal(f.diagnostic.snapshot().firstCallback.ordinal,1);
});

test('unavailable context reads are bounded diagnostic errors and never suppress original callback execution',()=>{
 const f=fixture({throwContext:true});let executed=0;f.renderer.setAnimationLoop(()=>++executed);
 for(let i=0;i<100;i++)assert.equal(f.deliver(null,[i]),i+1);
 const report=f.diagnostic.snapshot();assert.equal(executed,100);assert.equal(report.errors.length,16);assert(report.dropped.errors>0);
 assert.equal(report.totals.contextStateUnavailable,100);assert.equal(report.currentContextLost,null);assert.equal(report.affectsOriginalVerdict,false);
});

test('an unwrappable setter is retained without an application mutation or scheduling fallback',()=>{
 const native=()=>17,f=fixture({descriptor:{value:native,writable:false,configurable:false,enumerable:true}});
 assert.equal(f.renderer.setAnimationLoop,native);assert.equal(f.renderer.setAnimationLoop(()=>{}),17);
 const report=f.diagnostic.snapshot();assert.equal(report.coverage.registrationForwarderInstalled,false);assert.equal(report.errors.length,1);
 assert.deepEqual(f.scheduler,{raf:0,cancel:0,timeouts:0,intervals:0});
});

test('the additive post-verdict read preserves every original #289 read and its five-second collection code byte',async()=>{
 const source=await readFile(new URL('./staged-landmark-comparison-end-state.mjs',import.meta.url),'utf8');
 const line="  liveness:read('bounded callback/lifecycle receipt',()=>globalThis.__landmarkComparisonLiveness?.snapshot()??null),\n";
 assert.equal(source.split(line).length-1,1);
 assert.equal(createHash('sha256').update(source.replace(line,'')).digest('hex'),'a68ebdbbf2cefd76b5c9327cd52fb5467db4b994669259521cc6946ab7e29ccd');
});
