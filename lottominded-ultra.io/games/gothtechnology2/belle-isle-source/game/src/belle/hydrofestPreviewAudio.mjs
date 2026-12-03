import {hydrofestSoundFrame} from './hydrofestRacePresentation.mjs';
// Procedural turbine and crowd layers, NOT recorded Lycoming turbine or PA audio.
export class HydrofestPreviewAudio{
 #ctx=null;#master=null;#engines=[];#crowds=[];#enabled=false;#pending=false;#spoken=false;#lastUpdate=-Infinity;#silent=true;
 get enabled(){return this.#enabled;}
 get pending(){return this.#pending;}
 get speechAvailable(){return typeof globalThis.speechSynthesis!=='undefined'&&typeof globalThis.SpeechSynthesisUtterance==='function';}
 setSpeech(value){this.#spoken=!!value&&this.speechAvailable;if(!this.#spoken)this.cancelSpeech();}
 #panner(c,ref){
  const p=c.createPanner();p.panningModel='HRTF';p.distanceModel='inverse';p.refDistance=ref;p.maxDistance=2400;p.rolloffFactor=1.6;return p;
 }
 #create(){
  const Audio=globalThis.AudioContext??globalThis.webkitAudioContext;if(!Audio)throw Error('Web Audio unavailable');
  const c=new Audio(),master=c.createGain(),compressor=c.createDynamicsCompressor();
  this.#ctx=c;this.#master=master;master.gain.value=0;master.connect(compressor);compressor.threshold.value=-18;compressor.ratio.value=4;compressor.connect(c.destination);
  for(let i=0;i<6;i++){
   const low=c.createOscillator(),high=c.createOscillator(),tone=c.createGain(),gain=c.createGain(),p=this.#panner(c,18);
   low.type='triangle';high.type='sine';tone.gain.value=.24;gain.gain.value=0;low.connect(gain);high.connect(tone);tone.connect(gain);gain.connect(p);p.connect(master);low.start();high.start();this.#engines.push({low,high,gain,p});
  }
  const buffer=c.createBuffer(1,c.sampleRate*2,c.sampleRate),samples=buffer.getChannelData(0);let seed=123456789;
  for(let i=0;i<samples.length;i++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;samples[i]=(seed/4294967296*2-1)*.45;}
  for(let i=0;i<4;i++){
   const node=c.createBufferSource(),filter=c.createBiquadFilter(),gain=c.createGain(),p=this.#panner(c,100);
   node.buffer=buffer;node.loop=true;filter.type='bandpass';filter.frequency.value=580+i*80;filter.Q.value=.55;gain.gain.value=0;node.connect(filter);filter.connect(gain);gain.connect(p);p.connect(master);node.start(i*.17);this.#crowds.push({node,gain,p});
  }
 }
 async enable(){
  if(this.#enabled||this.#pending)return;this.#pending=true;
  try{if(!this.#ctx)this.#create();await this.#ctx.resume();if(this.#ctx.state!=='running')throw Error('Audio is locked by the browser');this.#enabled=true;this.#master.gain.setTargetAtTime(.45,this.#ctx.currentTime,.04);}finally{this.#pending=false;}
 }
 disable(){this.#enabled=false;this.cancelSpeech();this.silence();if(this.#master){const t=this.#ctx.currentTime;this.#master.gain.cancelScheduledValues(t);this.#master.gain.setValueAtTime(0,t);}}
 cancelSpeech(){if(this.speechAvailable)globalThis.speechSynthesis.cancel();}
 speak(call){
  if(!this.#enabled||!this.#spoken||!call||!this.speechAvailable)return;
  if(globalThis.speechSynthesis.speaking&&!call.urgent)return;
  if(call.urgent)this.cancelSpeech();
  const utterance=new SpeechSynthesisUtterance(call.message);utterance.rate=1.03;utterance.volume=.65;globalThis.speechSynthesis.speak(utterance);
 }
 silence(){if(!this.#ctx||this.#silent)return;this.#silent=true;const t=this.#ctx.currentTime;for(const voice of [...this.#engines,...this.#crowds]){voice.gain.gain.cancelScheduledValues(t);voice.gain.gain.setValueAtTime(0,t);}this.#lastUpdate=-Infinity;}
 update(s,sites,listener,forward,now){
  if(!this.#enabled||!this.#ctx)return;
  if(s.paused||s.session.state!=='open'){if(!this.#silent&&s.session.state==='open')this.cancelSpeech();this.silence();return;}
  if(now-this.#lastUpdate<50)return;this.#lastUpdate=now;this.#silent=false;
  const frame=hydrofestSoundFrame(s,sites),c=this.#ctx,t=c.currentTime;
  const set=(param,value)=>param.setTargetAtTime(value,t,.045);
  const place=(node,p)=>{set(node.positionX,p.x);set(node.positionY,p.y);set(node.positionZ,p.z);};
  place(c.listener,listener);
  set(c.listener.forwardX,forward.x);set(c.listener.forwardY,forward.y);set(c.listener.forwardZ,forward.z);set(c.listener.upX,0);set(c.listener.upY,1);set(c.listener.upZ,0);
  for(let i=0;i<this.#engines.length;i++){const voice=this.#engines[i],e=frame.engines[i];set(voice.gain.gain,e?.gain??0);if(e){place(voice.p,e);set(voice.low.frequency,e.frequency);set(voice.high.frequency,e.whine);}}
  for(let i=0;i<this.#crowds.length;i++){const voice=this.#crowds[i],e=frame.crowd[i];set(voice.gain.gain,e?.gain??0);if(e)place(voice.p,e);}
 }
 dispose(){this.disable();if(this.#ctx)void this.#ctx.close();this.#ctx=null;this.#master=null;this.#engines=[];this.#crowds=[];}
}
