/** Restrict recognition to the visible tray's vocabulary. In particular never
 * forward a transcript, target coordinates or arbitrary event data to the dog. */
export function dogVoiceCommand(transcript:string){
 if(typeof transcript!=='string'||transcript.length>96)return null;
 const phrase=transcript.toLowerCase().replace(/[.!?,]/g,' ').trim().replace(/\s+/g,' ')
  .replace(/^(?:hey )?(?:dog|boerboel|boer boel|buddy|boy) /,'').replace(/^please /,'').replace(/ please$/,'');
 switch(phrase){
  case 'sit':case 'sit down':return 'sit';
  case 'stay':case 'stay here':case 'stay there':case 'wait':return 'stay';
  case 'lay':case 'lie':case 'down':case 'lie down':case 'lay down':return 'down';
  case 'come':case 'come here':case 'come back':case 'come to me':case 'here boy':return 'come';
  case 'follow':case 'follow me':case 'heel':return 'follow';
  case 'bark':case 'speak':return 'bark';
  case 'chase':case 'go chase':return 'chase';
  case 'fetch':case 'go fetch':case 'play fetch':case 'fetch the ball':case 'go get the ball':return 'fetch';
  case 'swim':case 'go swim':case 'swim from beach':return 'swim';
  case 'shore':case 'to shore':case 'return to shore':case 'back to shore':return 'shore';
  default:return null;
 }
}

// Some browsers expose only the prefixed interface, others neither.
type SpeechResult={isFinal:boolean;0?:{transcript:string;confidence?:number}};
interface Recognizer {
 lang:string;continuous:boolean;interimResults:boolean;maxAlternatives:number;
 onstart:(()=>void)|null;
 onend:(()=>void)|null;
 onerror:((e:{error:string})=>void)|null;
 onresult:((e:{resultIndex:number;results:ArrayLike<SpeechResult>})=>void)|null;
 start():void;
 abort():void;
}
type SpeechConstructor=new()=>Recognizer;
const retry='Say one command, like “Fetch” or “Come here”.';
function errorHint(error:string){
 switch(error){
  case 'not-allowed':case 'service-not-allowed':case 'NotAllowedError':case 'SecurityError':
   return 'Voice blocked. Allow microphone and speech access or use the buttons.';
  case 'no-speech':return 'No speech heard. Tap Voice to retry.';
  case 'audio-capture':return 'No microphone available. Use the buttons.';
  case 'network':return 'Speech service offline. Use the buttons or try again.';
  default:return 'Voice unavailable. Use the buttons or try again.';
 }
}

/** One explicit tap per utterance. The owner's existing button handlers retain
 * all availability, movement, recall, chase and Fetch rules. */
export function installDogVoice(commands:HTMLElement):()=>void{
 const doc=commands.ownerDocument;
 const win=doc.defaultView as (Window&typeof globalThis&{SpeechRecognition?:SpeechConstructor;webkitSpeechRecognition?:SpeechConstructor})|null;
 if(!win)return ()=>{};
 const Speech=win.SpeechRecognition??win.webkitSpeechRecognition;
 const row=doc.createElement('div'),button=doc.createElement('button'),label=doc.createElement('span'),note=doc.createElement('span');
 row.className='dog-voice';
 row.style.cssText='display:flex;align-items:center;flex:1 0 100%;flex-wrap:wrap;gap:8px;padding-top:8px;margin-top:2px;border-top:1px solid #8ba69855';
 button.type='button';
 // The mobile Tools dialog normally closes on any nested button click.
 button.dataset.keepMenu='';
 button.style.cssText='display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:44px;min-width:84px';
 button.innerHTML='<svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3M9 22h6"/></svg>';
 button.append(label);
 note.id='dog-voice-status';note.setAttribute('role','status');note.setAttribute('aria-atomic','true');
 note.style.cssText='font-size:12px;line-height:1.35;flex:1 1 114px;color:#d0e5da';
 button.setAttribute('aria-describedby',note.id);
 row.append(button,note);commands.append(row);
 const show=(active:boolean,message:string)=>{
  label.textContent=active?'Cancel':'Voice';
  button.setAttribute('aria-label',active?'Cancel voice command':'Voice command');
  button.style.backgroundColor=active?'#8b3625':'';
  note.textContent=message;
 };
 if(!Speech||win.isSecureContext===false){
  show(false,win.isSecureContext===false?'Voice needs a secure connection. Use the buttons.':'This browser lacks speech recognition. Use the buttons.');
  button.disabled=true;button.style.cursor='default';
  return ()=>row.remove();
 }
 const guide=doc.createElement('span');
 guide.style.cssText='flex:1 0 100%;font-size:12px;line-height:1.45;color:#cde5da;white-space:pre-line';
 const upright=['Sit','Stay','Come','Fetch','Go swim'];
 const more=['Follow','Bark'];
 if(commands.querySelector('button[data-dog="chase"]'))more.push('Chase');
 if(commands.querySelector('button[data-dog="shore"]'))more.push('Return to shore');
 guide.textContent=[upright.join(' · '),'Down / Lay / Lay down / Lie down',more.join(' · ')].join('\n');
 row.append(guide);
 const hint='Say one command. Your browser may send audio for recognition.';
 show(false,hint);
 const available=(b:HTMLButtonElement)=>!doc.hidden&&b.isConnected&&!b.disabled&&
  !b.closest('[hidden],[inert],details:not([open]),dialog:not([open])')&&
  b.getClientRects().length>0&&win.getComputedStyle(b).visibility==='visible';
 let active:Recognizer|undefined;
 let timer:number|undefined;
 let observer:MutationObserver|undefined;
 const cancel=()=>finish(hint);
 const check=()=>{if(active&&!available(button))cancel();};
 const manual=(event:Event)=>{if((event.target as Element).closest('button[data-dog]'))cancel();};
 function finish(message:string){
  if(!active)return;
  const old=active;active=undefined;
  old.onstart=old.onend=old.onresult=old.onerror=null;
  win!.clearTimeout(timer);observer?.disconnect();observer=undefined;
  win!.removeEventListener('blur',cancel);win!.removeEventListener('pagehide',cancel);
  doc.removeEventListener('visibilitychange',check);commands.removeEventListener('click',manual,true);
  try{old.abort();}catch{/* Some engines stop before sending their final result. */}
  show(false,message);
 }
 button.onclick=()=>{
  if(active){cancel();return;}
  if(!available(button))return;
  try{
   const speech=active=new Speech();
   speech.lang='en-US';speech.continuous=false;speech.interimResults=false;speech.maxAlternatives=1;
   speech.onstart=()=>{if(active===speech)show(true,'Listening for one command…');};
   speech.onend=()=>{if(active===speech)finish(retry);};
   speech.onerror=e=>{if(active===speech)finish(errorHint(e.error));};
   speech.onresult=e=>{
    if(active!==speech)return;
    if(!available(button)){cancel();return;}
    const result=e.results[e.resultIndex];
    if(!result?.isFinal)return;
    const best=result[0];
    const command=best&&dogVoiceCommand(best.transcript);
    if(!best||!command||(best.confidence!==undefined&&best.confidence>0&&best.confidence<.45)){finish(retry);return;}
    const target=commands.querySelector<HTMLButtonElement>('button[data-dog="'+command+'"]');
    if(!target||!available(target)){finish('That command is unavailable here. Try another button.');return;}
    // Retire this session before dispatch to reject late or duplicate results.
    finish('Heard “'+target.textContent+'”. Tap Voice to speak again.');
    target.click();
   };
   win.addEventListener('blur',cancel);win.addEventListener('pagehide',cancel);
   doc.addEventListener('visibilitychange',check);commands.addEventListener('click',manual,true);
   observer=new win.MutationObserver(check);
   for(let el:HTMLElement|null=commands;el;el=el.parentElement)
    observer.observe(el,{attributes:true,attributeFilter:['open','hidden','inert','class']});
   timer=win.setTimeout(()=>finish('Listening timed out. Tap Voice to retry.'),12000);
   show(true,'Starting microphone…');
   speech.start();
  }catch(error){
   const message=errorHint(error instanceof Error?error.name:'');
   if(active)finish(message);else show(false,message);
  }
 };
 return ()=>{cancel();button.onclick=null;row.remove();};
}
