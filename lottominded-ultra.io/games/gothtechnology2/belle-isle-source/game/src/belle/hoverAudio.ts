import {sample} from './vehicleSamples.ts';
export class HoverAudio {
 private jetson=false;
 private switchRotor(){
  if(!this.context||!this.motor)return;
  const buffer=this.buffers.get(this.jetson?'jetson':'rotor-loop')??this.buffers.get('rotor-loop');
  if(!buffer||buffer===this.rotor?.buffer)return;
  this.rotor?.stop();this.rotor?.disconnect();
  this.rotor=this.context.createBufferSource();this.rotor.buffer=buffer;
  this.rotor.loop=true;this.rotor.connect(this.motor);this.rotor.start();
 }
 enabled=localStorage.getItem('belle-hover-sound')!=='off';
 private lastWarning=0;private lastImpact=0;private utterance?:SpeechSynthesisUtterance;voiceEnabled=localStorage.getItem('belle-hazard-voice')!=='off';
 private context:AudioContext|undefined;private master:GainNode|undefined;private rotor:AudioBufferSourceNode|undefined;private motor:GainNode|undefined;private wind:GainNode|undefined;private buffers=new Map<string,AudioBuffer>();private pending:Promise<void>|undefined;private voices=new Set<AudioBufferSourceNode>();private lastBrake=false;private lastFlying=false;private lastLanded=true;
 async unlock(){
  if(!this.context){this.context=new AudioContext();this.master=this.context.createGain();this.master.gain.value=0;const limiter=this.context.createDynamicsCompressor();limiter.threshold.value=-12;limiter.ratio.value=8;this.master.connect(limiter);limiter.connect(this.context.destination);}
  await this.context.resume();
  if(!this.pending)this.pending=this.load().catch(e=>{this.pending=undefined;console.warn('Hover audio unavailable',e);});await this.pending;
 }
 private async load(){
  const c=this.context!,master=this.master!;
  const clips={
   'rotor-loop':new URL('./audio/hoverbike.mp3',import.meta.url),
   jetson:new URL('./audio/jetson.mp3',import.meta.url),
   takeoff:new URL('./audio/lift.mp3',import.meta.url),
   landing:new URL('./audio/touchdown.mp3',import.meta.url),
   airbrake:new URL('./audio/brake.mp3',import.meta.url)
  };
  await Promise.allSettled(Object.entries(clips).map(async ([key,url])=>{
   const audio=await sample(c,url.href).catch(()=>sample(c,'./belle/vehicles/audio/'+(key==='jetson'?'rotor-loop':key)+'.wav'));
   this.buffers.set(key,audio);
  }));
  this.motor=c.createGain();this.motor.gain.value=0;this.motor.connect(master);this.switchRotor();
  const noise=c.createBuffer(1,c.sampleRate*2,c.sampleRate),channel=noise.getChannelData(0);let brown=0;for(let i=0;i<channel.length;i++){brown=(brown+(Math.random()*2-1)*.035)/1.025;channel[i]=brown*4;}const source=c.createBufferSource();source.buffer=noise;source.loop=true;const filter=c.createBiquadFilter();filter.type='bandpass';filter.frequency.value=600;filter.Q.value=.6;this.wind=c.createGain();this.wind.gain.value=0;source.connect(filter);filter.connect(this.wind);this.wind.connect(master);source.start();
 }
 toggle(){this.enabled=!this.enabled;localStorage.setItem('belle-hover-sound',this.enabled?'on':'off');if(this.enabled)void this.unlock();else this.silence();}
 private play(name:string,volume:number){if(!this.enabled||!this.context||!this.master||!this.buffers.has(name))return;const source=this.context.createBufferSource(),gain=this.context.createGain();source.buffer=this.buffers.get(name)!;gain.gain.value=volume;source.connect(gain);gain.connect(this.master);this.voices.add(source);source.onended=()=>{this.voices.delete(source);source.disconnect();gain.disconnect();};source.start();}
 update(rpm:number,speed:number,lift:number,flying:boolean,landed:boolean,brake:boolean,running:boolean,jetson=false){
  if(this.jetson!==jetson){this.jetson=jetson;this.switchRotor();}
  if(!running)this.stopIntro();
  if(running&&flying&&!this.lastFlying)this.play('takeoff',.48);if(running&&landed&&!this.lastLanded)this.play('landing',.55);if(running&&brake&&!this.lastBrake&&Math.abs(speed)>2)this.play('airbrake',.32);this.lastFlying=flying;this.lastLanded=landed;this.lastBrake=brake;
  if(!this.context||!this.master)return;const t=this.context.currentTime;this.master.gain.setTargetAtTime(this.enabled&&running?.7:0,t,.08);this.motor?.gain.setTargetAtTime(Math.min(1,rpm)*(.25+Math.abs(speed)*.007+Math.abs(lift)*.009),t,.2);this.rotor?.playbackRate.setTargetAtTime(.68+rpm*.28+Math.abs(speed)*.008,t,.15);this.wind?.gain.setTargetAtTime(Math.min(.2,Math.abs(speed)*.006),t,.3);
 }
 setVoice(enabled:boolean){if(!enabled)this.stopIntro();this.voiceEnabled=enabled;localStorage.setItem('belle-hazard-voice',enabled?'on':'off');if(!enabled&&this.utterance&&'speechSynthesis' in window){speechSynthesis.cancel();this.utterance=undefined;}}
 private introduced=false;
 private intro?:HTMLAudioElement;
 private stopIntro(){
  this.intro?.pause();
  this.intro=undefined;
 }
 introduce(){
  if(this.introduced||!this.voiceEnabled||!this.enabled||typeof Audio==='undefined')return;
  const clip=this.intro=new Audio(new URL('./audio/jasper.mp3',import.meta.url).href);
  clip.volume=.85;
  this.introduced=true;
  clip.onended=()=>{if(this.intro===clip)this.intro=undefined;};
  void clip.play().catch(()=>{
   if(this.intro!==clip)return;
   this.intro=undefined;
   this.announce("Detroit, this is Jasper. Systems online. From the river to the skyline, I’ve got your back. Let’s fly.");
  });
 }
 /** Browser-native, interruptible JASPER alerts. No network, speech download or
  * extra audio buffers. Only urgent contact announcements preempt speech. */
 announce(text:string,priority:'info'|'warning'|'critical'='info'){
  if(this.intro){if(priority==='info')return;this.stopIntro();}
  if(!this.enabled||!this.voiceEnabled||!('speechSynthesis' in window)||typeof SpeechSynthesisUtterance==='undefined')return;
  if(!text||text.length>150)return;
  if(speechSynthesis.speaking){
   if(priority!=='critical')return;
   speechSynthesis.cancel();
  }
  const voice=new SpeechSynthesisUtterance(text);
  voice.rate=1.08;voice.volume=.68;
  voice.onend=()=>{if(this.utterance===voice)this.utterance=undefined;};
  voice.onerror=()=>{if(this.utterance===voice)this.utterance=undefined;};
  this.utterance=voice;speechSynthesis.speak(voice);
 }
 warn(impact:number,hazard:boolean){if(!this.enabled)return;const now=performance.now();if(impact>.65&&now-this.lastImpact>2000){this.lastImpact=now;this.lastWarning=now;this.play('airbrake',Math.min(.5,.15+impact*.01));this.announce('Jasper. Contact. Stabilizing.','warning');}else if(hazard&&now-this.lastWarning>6500){this.lastWarning=now;this.announce('Jasper. Caution. Obstacle ahead.','warning');}}
 capture(){const c=this.context,master=this.master;if(!c||!master)return;const output=c.createMediaStreamDestination();master.connect(output);return{stream:output.stream,release:()=>{master.disconnect(output);output.stream.getTracks().forEach(t=>t.stop());}};}
 silence(){this.stopIntro();if(this.utterance&&'speechSynthesis' in window){speechSynthesis.cancel();this.utterance=undefined;}if(this.master&&this.context)this.master.gain.setTargetAtTime(0,this.context.currentTime,.035);for(const voice of this.voices){try{voice.stop();}catch{}}this.voices.clear();}
}
