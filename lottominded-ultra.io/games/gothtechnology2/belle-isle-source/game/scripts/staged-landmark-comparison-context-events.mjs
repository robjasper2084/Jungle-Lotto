/** Separate diagnostic receipt for a demonstrated native WebGL context loss.
 * It subscribes to the already-owned page/session before navigation. It does
 * not evaluate application state, enable tracing, inspect remote objects,
 * recover a context, change browser flags, or change an original verdict. */
import {Buffer} from 'node:buffer';

export const CONTEXT_EVENT_LIMITS=Object.freeze({setupDeadlineMs:1000,events:4096,errors:32,
 eventBytes:262144,storedRecordBytes:2097152});
const events=Object.freeze(['Log.entryAdded','Runtime.consoleAPICalled','Inspector.targetCrashed',
 'Inspector.detached','Inspector.targetReloadedAfterCrash']);
const commands=Object.freeze(['Log.enable','Runtime.enable','Inspector.enable']);

export function installComparisonContextEvents({client,page,browser,source,phase,
 now=()=>performance.now(),wall=()=>Date.now(),setTimer=setTimeout,clearTimer=clearTimeout}){
 const receipt={schema:1,diagnosticOnly:true,affectsOriginalVerdict:false,source:{...source},
  scope:'Whole parsed CDP payloads from the existing owned game-page session are reserialized as JSON with emitted fields preserved; these are not original websocket bytes. Owned page/browser crash/disconnect signals are separate. Remote-object descriptions are retained as emitted; object contents are not fetched. Node receipt clocks are not an exact page/GPU clock join.',
  limits:{...CONTEXT_EVENT_LIMITS},setup:{status:'pending',commands:[]},events:[],errors:[],
  totals:{eventsReceived:0,eventsRetained:0,errors:0,storedRecordBytes:0},
  overflow:{events:0,payloadBytes:0,errors:0},listenerRegistrations:[],listenerRemovals:[],
  startedHostMs:null,startedUnixMs:null,stoppedHostMs:null,stoppedUnixMs:null,
  passed:false,status:'collecting',browserProcessSnapshots:null};
 let stopped=false,final=null,timer,cancelSetup;const listeners=[];
 const clock=(read,label)=>{try{const value=read();if(!Number.isFinite(value))throw Error('Nonfinite '+label);return value;}
  catch(error){failure('read '+label,error);return null;}};
 const textError=error=>{try{return String(error?.stack||error?.message||error);}catch{return 'Diagnostic error could not be represented';}};
 function failure(where,error){
  receipt.totals.errors++;
  const row={where,message:textError(error)};const bytes=Buffer.byteLength(JSON.stringify(row));
  if(receipt.errors.length>=CONTEXT_EVENT_LIMITS.errors||bytes>CONTEXT_EVENT_LIMITS.eventBytes||receipt.totals.storedRecordBytes+bytes>CONTEXT_EVENT_LIMITS.storedRecordBytes){receipt.overflow.errors++;return;}
  receipt.errors.push(row);receipt.totals.storedRecordBytes+=bytes;
 }
 function record(event,payload){
  if(stopped)return;
  receipt.totals.eventsReceived++;
  try{
   const serialized=JSON.stringify(payload===undefined?null:payload);
   if(typeof serialized!=='string')throw Error('Notification is not JSON');
   const payloadBytes=Buffer.byteLength(serialized);
   if(receipt.events.length>=CONTEXT_EVENT_LIMITS.events||payloadBytes>CONTEXT_EVENT_LIMITS.eventBytes||receipt.totals.storedRecordBytes+payloadBytes>CONTEXT_EVENT_LIMITS.storedRecordBytes){
    receipt.overflow.events++;receipt.overflow.payloadBytes+=payloadBytes;return;
   }
   const row={sequence:receipt.totals.eventsReceived,event,phase:phase(),
    receivedHostMs:clock(now,'host clock'),receivedUnixMs:clock(wall,'wall clock'),
    parametersPresent:payload!==undefined,raw:JSON.parse(serialized)};
   const bytes=Buffer.byteLength(JSON.stringify(row));
   if(receipt.events.length>=CONTEXT_EVENT_LIMITS.events||bytes>CONTEXT_EVENT_LIMITS.eventBytes||receipt.totals.storedRecordBytes+bytes>CONTEXT_EVENT_LIMITS.storedRecordBytes){
    receipt.overflow.events++;receipt.overflow.payloadBytes+=payloadBytes;return;
   }
   receipt.events.push(row);receipt.totals.eventsRetained++;receipt.totals.storedRecordBytes+=bytes;
  }catch(error){failure('retain '+event,error);}
 }
 function listen(host,event,kind,handler){
  try{host.on(event,handler);listeners.push({host,event,kind,handler});receipt.listenerRegistrations.push({kind,event});}
  catch(error){failure('listen '+kind+' '+event,error);}
 }
 receipt.startedHostMs=clock(now,'host clock');receipt.startedUnixMs=clock(wall,'wall clock');
 for(const event of events)listen(client,event,'owned-page-cdp',payload=>record(event,payload));
 listen(page,'crash','owned-page',()=>record('playwright.page-crash',undefined));
 listen(browser,'disconnected','owned-browser',()=>record('playwright.browser-disconnected',undefined));
 const enable=Promise.all(commands.map(async method=>{
  const row={method,status:'pending',startedHostMs:clock(now,'host clock'),completedHostMs:null};receipt.setup.commands.push(row);
  try{await client.send(method);if(!stopped){row.status='enabled';row.completedHostMs=clock(now,'host clock');}}
  catch(error){if(!stopped){row.status='failed';row.completedHostMs=clock(now,'host clock');failure(method,error);}}
 })).then(()=>true);
 const interrupted=new Promise(resolve=>{cancelSetup=()=>resolve(null);});
 const ready=(async()=>{
  try{
   const timeout=new Promise(resolve=>{timer=setTimer(()=>resolve(false),CONTEXT_EVENT_LIMITS.setupDeadlineMs);});
   const completed=await Promise.race([enable,timeout,interrupted]);
   if(stopped)return;
   if(!completed){receipt.setup.status='timed-out';failure('CDP setup',Error('Context diagnostic setup exceeded its separate1000ms bound within the unchanged original mode budget'));}
   else receipt.setup.status=receipt.setup.commands.every(row=>row.status==='enabled')?'enabled':'failed';
  }catch(error){if(!stopped){receipt.setup.status='failed';failure('CDP setup',error);}}
  finally{try{clearTimer(timer);}catch(error){if(!stopped)failure('clear CDP setup timer',error);}}
 })();
 return Object.freeze({ready,snapshotAndStop(boundary){
  if(final)return structuredClone(final);
  stopped=true;cancelSetup();try{clearTimer(timer);}catch(error){failure('cancel CDP setup timer',error);}
  if(receipt.setup.status==='pending'){receipt.setup.status='stopped-before-setup-completed';failure('CDP setup','The original mode ended before diagnostic setup completed');}
  receipt.stoppedHostMs=clock(now,'host clock');receipt.stoppedUnixMs=clock(wall,'wall clock');receipt.boundary={...boundary};
  for(const {host,event,kind,handler}of listeners){
   try{host.off(event,handler);receipt.listenerRemovals.push({kind,event,removed:true});}
   catch(error){receipt.listenerRemovals.push({kind,event,removed:false});failure('remove '+kind+' '+event,error);}
  }
  receipt.passed=receipt.setup.status==='enabled'&&receipt.totals.errors===0&&receipt.overflow.events===0&&receipt.overflow.errors===0;
  receipt.status=receipt.passed?'complete':'failed';final=structuredClone(receipt);return structuredClone(final);
 }});
}

/** This is an additional diagnostic gate. Original mode/report predicates and
 * their errors remain byte-for-byte unchanged and are never rewritten. */
export function contextDiagnosticPassed(report){
 const liveness=report.endStateDiagnostic?.browser?.liveness;
 return report.contextEventDiagnostic?.passed===true&&report.endStateDiagnostic?.status==='available'&&
  liveness?.contextEventDetailsPassed===true&&liveness?.coverage?.existingContext===true&&
  liveness?.errors?.length===0&&liveness?.dropped?.errors===0;
}
