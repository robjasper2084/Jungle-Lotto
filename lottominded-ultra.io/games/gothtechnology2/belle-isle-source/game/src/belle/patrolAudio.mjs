// Sirens require an explicit gesture. This never enables music or other effects.
const voices=new Map();
let ctx,wave,muted=false,volume=.65,listen=false;
function settings(){
 try{const s=JSON.parse(localStorage.getItem('belle-isle-swoop-audio-v1')||'{}');
 volume=Number.isFinite(s.effectsVolume)?Math.max(0,Math.min(1,s.effectsVolume)):.65;listen=!!s.effects
 }catch{}
}
function stop(key){
 const v=voices.get(key);if(!v)return;
 voices.delete(key);clearTimeout(v.timer);
 const t=ctx.currentTime;v.g.gain.cancelScheduledValues(t);v.g.gain.setTargetAtTime(0,t,.018);
 v.o.stop(t+.09);v.lfo.stop(t+.09)
}
function silence(){for(const key of voices.keys())stop(key)}
export function armSiren(explicit=true){
 settings();if(!explicit&&!listen)return;
 if(explicit)muted=false;
 const Audio=globalThis.AudioContext||globalThis.webkitAudioContext;
 if(!Audio)return;
 try{
  if(!ctx){
   ctx=new Audio();
   wave=ctx.createPeriodicWave(new Float32Array(6),new Float32Array([0,.89,.18,.25,.06,.05]));
  }
  if(ctx.state!=='running')ctx.resume().catch(()=>{})
 }catch{}
}
if(typeof window!=='undefined'){
 settings();
 window.addEventListener('pagehide',silence);window.addEventListener('blur',silence);
 document.addEventListener('visibilitychange',()=>{if(document.hidden)silence()});
 const reset=()=>{settings();if(!listen||!volume){muted=true;silence()}};
 window.addEventListener('storage',e=>{if(e.key==='belle-isle-swoop-audio-v1')reset()});
 document.addEventListener('click',e=>{
  if(e.target.closest?.('#belle-audio-mute')){muted=true;silence()}
  else if(!ctx&&e.isTrusted)armSiren(false)
 });
 document.addEventListener('input',e=>{if(e.target.id==='belle-effects-volume'){settings();if(!volume)silence()}});
 document.addEventListener('change',e=>{if(e.target.id==='belle-effects'){reset();if(listen)armSiren()}});
 if(new URLSearchParams(location.search).has('check'))window.patrolAudio=()=>({voices:voices.size,state:ctx?.state,muted,volume});
}
export function sirenSound(key,mode,distance=0,remote=false){
 if(!mode||!ctx||!volume||muted||(remote&&!listen)||distance>=220||document.hidden||!document.hasFocus()||document.querySelector('dialog[open]')){
  stop(key);return
 }
 let v=voices.get(key);const t=ctx.currentTime;
 if(!v){
  const o=ctx.createOscillator(),lfo=ctx.createOscillator(),swing=ctx.createGain(),g=ctx.createGain();
  o.setPeriodicWave(wave);o.frequency.value=930;
  lfo.type='triangle';lfo.frequency.value=mode===2?1.96:.33;swing.gain.value=361;
  lfo.connect(swing).connect(o.frequency);o.connect(g).connect(ctx.destination);
  g.gain.value=0;lfo.start();o.start();
  o.onended=()=>{for(const n of [o,lfo,g,swing])n.disconnect()};
  v={o,lfo,g,renew:-1};voices.set(key,v)
 }
 if(mode!==v.mode){v.mode=mode;v.lfo.frequency.setTargetAtTime(mode===2?1.96:.33,t,.05)}
 if(t>=v.renew){
  // Audio-thread timeout also fades sound when rendering is suspended.
  v.renew=t+.09;
  v.g.gain.cancelScheduledValues(t);
  v.g.gain.setTargetAtTime(.087*volume/(1+(distance/35)**2)/Math.sqrt(voices.size),t,.04);
  v.g.gain.setTargetAtTime(0,t+.34,.035);
  clearTimeout(v.timer);v.timer=setTimeout(()=>stop(key),500)
 }
}
export const sirenMuted=()=>muted;
