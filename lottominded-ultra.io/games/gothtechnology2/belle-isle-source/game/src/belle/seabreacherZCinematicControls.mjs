// Explicit review-only quality selection. Never change the ordinary world's quality.
export function installZCinematicControls(dialog,prefix,make){
 const native=dialog.querySelector('#'+prefix+'-cinematic'),four=dialog.querySelector('#'+prefix+'-4k'),status=dialog.querySelector('#'+prefix+'-optics-status');
 if(!native||!four||!status)throw Error('Cinematic review controls missing');
 const evidence=new URLSearchParams(location.search).get('z-cinematic-evidence')==='1';
 let wanted='baseline',eligible=true,effect=null,last='';
 function setStatus(message){if(last!==message){last=message;status.textContent=message;}}
 function release(){if(effect){effect.dispose();effect=null;}}
 function paint(){native.disabled=four.disabled=!eligible;native.setAttribute('aria-pressed',String(wanted==='cinematic-native'));four.setAttribute('aria-pressed',String(wanted==='cinematic-4k'));}
 function reset(message='Original review quality'){
  wanted='baseline';release();paint();dialog.dataset.cinematicMode='baseline';delete dialog.dataset.cinematicReceipt;setStatus(message);
 }
 function request(mode){if(!eligible)return;delete dialog.dataset.cinematicError;if(wanted===mode){reset();return;}wanted=mode;paint();setStatus('Preparing '+(mode==='cinematic-4k'?'fixed 4K HDR review':'cinematic water')+'…');}
 native.onclick=()=>request('cinematic-native');four.onclick=()=>request('cinematic-4k');
 reset();
 return {get active(){return eligible&&wanted!=='baseline';},get mode(){return wanted;},setEligible(ok){if(eligible===ok)return;eligible=ok;if(!ok)reset('Cinematic optics available in submerged survey inspection');else reset();},
 reset,
 frame(renderer,options,baseline){
  if(!eligible||wanted==='baseline'){release();baseline();return null;}
  try{
   effect??=make();
   const receipt=effect.render(renderer,{...options,force4k:wanted==='cinematic-4k'});
   dialog.dataset.cinematicMode=receipt.mode;
   if(evidence)dialog.dataset.cinematicReceipt=JSON.stringify(receipt);
   setStatus((receipt.mode==='cinematic-4k'?'4K internal HDR · ':'Cinematic · ')+receipt.width+' × '+receipt.height+' · AF '+receipt.anisotropy+'x · shadows '+receipt.shadowSize+(receipt.mode==='cinematic-4k'?' · stress review':''));
   return receipt;
  }catch(error){
   // Explicit visible failure; never pretend lower resolution is 4K.
   const reason=String(error?.message??error);dialog.dataset.cinematicError=reason;reset('Cinematic request rejected: '+reason);baseline();return null;
  }
 },dispose(){native.onclick=four.onclick=null;release();}};
}
