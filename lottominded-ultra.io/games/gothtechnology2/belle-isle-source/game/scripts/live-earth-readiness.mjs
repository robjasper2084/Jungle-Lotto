/** The acceptance harness waits for the game's real DOM state.  Terminal
 * failures are receipts, never readiness or a second polling window. */
export const STARTUP_TIMEOUT_MS=180000;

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
