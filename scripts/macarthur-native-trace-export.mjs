/** Diagnostic transport only. No renderer or release acceptance changes. */
export const TRACE_FLUSH_MS=180000;
export const TRACE_CATEGORIES=Object.freeze(['toplevel','devtools.timeline','blink.user_timing','renderer.scheduler','gpu','viz','cc','disabled-by-default-gpu.service']);
export async function stopNativeTrace(session,send,receipt,timeoutMs=TRACE_FLUSH_MS){
 if(!Number.isFinite(timeoutMs)||timeoutMs<=0||timeoutMs>TRACE_FLUSH_MS)throw Error('Invalid bounded trace flush deadline');
 receipt.endRequestedWallMs=Date.now();receipt.status='awaiting-completion';
 let resolveEvent,timer;
 const completed=new Promise(resolve=>{resolveEvent=resolve;});
 const onComplete=value=>{receipt.completeEventWallMs=Date.now();resolveEvent(value);};
 session.once('Tracing.tracingComplete',onComplete);
 try{
  const deadline=new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Native trace flush timeout after '+timeoutMs+' ms')),timeoutMs);});
  const ack=Promise.resolve().then(()=>send(session,'Tracing.end')).then(value=>{receipt.endAckWallMs=Date.now();return value;});
  const [,event]=await Promise.race([Promise.all([ack,completed]),deadline]);
  if(!event||typeof event.stream!=='string'||!event.stream)throw Error('Trace completed without raw stream');
  receipt.status='completion-received';return event;
 }catch(error){receipt.status='failed';receipt.error=String(error);throw error;}
 finally{clearTimeout(timer);session.off('Tracing.tracingComplete',onComplete);receipt.finishedWallMs=Date.now();}
}
// Page-event proof is independent; native clock correlation is still mandatory.
export function trustedRideReceipt(evidence){
 const rows=evidence?.markers;
 if(!Array.isArray(rows)||rows.length!==3||evidence.droppedMarkers!==0||!Array.isArray(evidence.errors)||evidence.errors.length!==0)return false;
 const [start,down,up]=rows;
 if(start?.label!=='profile-start-click'||down?.label!=='first-w-keydown'||up?.label!=='w-keyup')return false;
 const clocks=[start.atMs,down.atMs,up.atMs];
 if(!clocks.every(Number.isFinite)||clocks[0]<0||clocks[0]>clocks[1]||clocks[2]-clocks[1]<90000)return false;
 const i=evidence.input;
 return Number.isSafeInteger(i?.wDown)&&i.wDown>=1&&i.wUp===1&&i.untrustedMovement===0&&i.windowBlurs===0&&i.hiddenTransitions===0;
}
