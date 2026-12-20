/** The acceptance harness waits for the game's real DOM state.  Terminal
 * failures are receipts, never readiness or a second polling window. */
export const STARTUP_TIMEOUT_MS=180000;

// Serialized by Playwright before the game creates its canvas. Observe the
// original event during capture, before the game replaces the loading text.
// Do not create a context, call GL, add a frame callback or prevent recovery.
export function observeGraphicsStartup(){
 if(window!==window.top)return;
 const types=['webglcontextcreationerror','webglcontextlost','webglcontextrestored'];
 let count=0;
 const record=event=>{
  // Send at most one event beyond the runner's limit to signal truncation.
  if(event.target?.id!=='game'||count>=17)return;
  count++;
  const loading=document.getElementById('loading')?.textContent??'';
  console.debug('[Live Earth canvas] '+JSON.stringify({
   event:event.type,canvas:event.target.id,timeOrigin:performance.timeOrigin,ms:performance.now(),
   state:document.getElementById('welcome')?.dataset.state??null,
   loading:loading.trim().slice(0,240),status:String(event.statusMessage??'').slice(0,240)
  }));
 };
 for(const type of types)document.addEventListener(type,record,{capture:true,passive:true});
 window.__stopLiveEarthCanvasTrace=()=>{
  for(const type of types)document.removeEventListener(type,record,true);
  delete window.__stopLiveEarthCanvasTrace;
 };
}

// Retain events in the runner so an automatic reload cannot erase the first
// failure. Stop listening before any measured flight or sky capture.
export async function traceGraphicsStartup(page,receipt,setup){
 const prefix='[Live Earth canvas] ';
 const events=receipt.canvasEvents=[],timeouts=receipt.gpuTimeouts=[];
 const timeoutPrefix='BELLE_WARMUP_TIMEOUT ';
 const collect=message=>{
  // Capture the engine receipt before a failed flight restores the launch
  // view. This listener is removed before measurement and never retries.
  if(message.type()==='error'&&message.text().startsWith(timeoutPrefix)){
   if(timeouts.length>=2){receipt.timeoutTraceTruncated=true;return;}
   const detail=message.text().slice(timeoutPrefix.length);
   if(detail.length>16384){receipt.timeoutTraceTruncated=true;return;}
   try{timeouts.push(JSON.parse(detail));}
   catch{receipt.timeoutTraceMalformed=true;}
   return;
  }
  if(message.type()!=='debug'||!message.text().startsWith(prefix))return;
  if(events.length>=16){receipt.canvasTraceTruncated=true;return;}
  try{events.push(JSON.parse(message.text().slice(prefix.length)));}
  catch{receipt.canvasTraceMalformed=true;}
 };
 page.on('console',collect);
 try{
  await page.addInitScript(observeGraphicsStartup);
  return await setup();
 }finally{
  page.off('console',collect);
  await page.evaluate(()=>window.__stopLiveEarthCanvasTrace?.()).catch(()=>{receipt.canvasTraceUnavailable=true;});
 }
}

// Playwright serializes this function into the real page, so it deliberately
// has no dependencies outside its arguments and the page's document.
export function startupTerminalReceipt(stage,doc=globalThis.document){
 const welcome=doc?.getElementById('welcome');
 if(!welcome)return null;
 const start=doc.getElementById('start'),label=doc.getElementById('start-label');
 const hud=doc.getElementById('hover-hud');
 const state=welcome.dataset.state??null;
 const startLabel=label?.textContent?.trim()??null;
 const startDisabled=start?.disabled??null;
 const atStart=doc.body?.classList.contains('at-start')??true;
 const mount=hud?{...hud.dataset}:null;
 let outcome=null,reason=null;
 if(state==='error'){outcome='failed';reason='welcome-error';}
 else if(stage==='welcome'){
  if(state==='ready'){outcome='ready';reason='welcome-ready';}
 }else if(stage==='ride'||stage==='mount'){
  // createStartup.retryRide() retains welcome's ready state and restores
  // this actionable label after a failed selected-ride preparation.
  if(atStart&&state==='ready'&&startDisabled===false&&startLabel==='Try starting again'){
   outcome='failed';reason='selected-ride-retry';
  }else if(stage==='ride'){
   if(!atStart){outcome='ready';reason='ride-entered';}
  }else if(['ready','failed','blocked','cancelled'].includes(mount?.mountState)){
   outcome=mount.mountState==='ready'?'ready':'failed';reason='mount-'+mount.mountState;
  }
 }
 if(outcome===null)return null;
 return {stage,outcome,reason,state,startLabel,startDisabled,atStart,
  loading:doc.getElementById('loading')?.textContent?.trim()??null,
  hint:doc.getElementById('start-hint')?.textContent?.trim()??null,
  mount};
}

export async function waitForStartup(page,stage,receipts){
 const handle=await page.waitForFunction(startupTerminalReceipt,stage,{timeout:STARTUP_TIMEOUT_MS});
 let terminal;
 try{terminal=await handle.jsonValue();}
 finally{await handle.dispose().catch(()=>{});}
 receipts.push(terminal);
 if(terminal?.outcome!=='ready')throw Error('Live Earth '+stage+' readiness did not commit: '+JSON.stringify(terminal));
 return terminal;
}
