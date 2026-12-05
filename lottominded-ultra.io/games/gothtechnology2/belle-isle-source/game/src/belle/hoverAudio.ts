import {readJasperPreference,writeJasperPreference} from './jasperPreferences.ts';
/** Jasper VUI uses browser-native speech. These existing nonverbal warning
 * effects retain their real file paths while gaining stable Jasper metadata. */
export const JASPER_VUI_CLIPS=Object.freeze({
 hazard:{id:'jasper-hazard',path:'./belle/vehicles/audio/hazard-warning.wav'},
 impact:{id:'jasper-impact',path:'./belle/vehicles/audio/impact-warning.wav'},
});
export class HoverAudio {
 enabled=localStorage.getItem('belle-hover-sound')!=='off';
 private lastWarning=0;private lastImpact=0;private utterance?:SpeechSynthesisUtterance;voiceEnabled=readJasperPreference(localStorage,'voice',true);
 private context:AudioContext|undefined;private master:GainNode|undefined;private rotor:AudioBufferSourceNode|undefined;private motor:GainNode|undefined;private wind:GainNode|undefined;private buffers=new Map<string,AudioBuffer>();private pending:Promise<void>|undefined;private voices=new Set<AudioBufferSourceNode>();private lastBrake=false;private lastFlying=false;private lastLanded=true;
 async unlock(){
  if(!this.context){this.context=new AudioContext();this.master=this.context.createGain();this.master.gain.value=0;const limiter=this.context.createDynamicsCompressor();limiter.threshold.value=-12;limiter.ratio.value=8;this.master.connect(limiter);limiter.connect(this.context.destination);}
  await this.context.resume();
  if(!this.pending)this.pending=this.load().catch(e=>{this.pending=undefined;console.warn('Hover audio unavailable',e);});await this.pending;
 }
 private async load(){
  const c=this.context!,master=this.master!;
  await Promise.all(['rotor-loop','takeoff','landing','airbrake','hazard-warning','impact-warning'].map(async name=>{const response=await fetch(name==='hazard-warning'?JASPER_VUI_CLIPS.hazard.path:name==='impact-warning'?JASPER_VUI_CLIPS.impact.path:'./belle/vehicles/audio/'+name+'.wav');if(!response.ok)throw Error('Audio '+name+' unavailable');this.buffers.set(name,await c.decodeAudioData(await response.arrayBuffer()));}));
  this.motor=c.createGain();this.motor.gain.value=0;this.motor.connect(master);this.rotor=c.createBufferSource();this.rotor.buffer=this.buffers.get('rotor-loop')!;this.rotor.loop=true;this.rotor.connect(this.motor);this.rotor.start();
  const noise=c.createBuffer(1,c.sampleRate*2,c.sampleRate),channel=noise.getChannelData(0);let brown=0;for(let i=0;i<channel.length;i++){brown=(brown+(Math.random()*2-1)*.035)/1.025;channel[i]=brown*4;}const source=c.createBufferSource();source.buffer=noise;source.loop=true;const filter=c.createBiquadFilter();filter.type='bandpass';filter.frequency.value=600;filter.Q.value=.6;this.wind=c.createGain();this.wind.gain.value=0;source.connect(filter);filter.connect(this.wind);this.wind.connect(master);source.start();
 }
 toggle(){this.enabled=!this.enabled;localStorage.setItem('belle-hover-sound',this.enabled?'on':'off');if(this.enabled)void this.unlock();else this.silence();}
 private play(name:string,volume:number){if(!this.enabled||!this.context||!this.master||!this.buffers.has(name))return;const source=this.context.createBufferSource(),gain=this.context.createGain();source.buffer=this.buffers.get(name)!;gain.gain.value=volume;source.connect(gain);gain.connect(this.master);this.voices.add(source);source.onended=()=>{this.voices.delete(source);source.disconnect();gain.disconnect();};source.start();}
 update(rpm:number,speed:number,lift:number,flying:boolean,landed:boolean,brake:boolean,running:boolean){
  if(flying&&!this.lastFlying)this.play('takeoff',.48);if(landed&&!this.lastLanded)this.play('landing',.55);if(brake&&!this.lastBrake&&Math.abs(speed)>2)this.play('airbrake',.32);this.lastFlying=flying;this.lastLanded=landed;this.lastBrake=brake;
  if(!this.context||!this.master)return;const t=this.context.currentTime;this.master.gain.setTargetAtTime(this.enabled&&running?.7:0,t,.08);this.motor?.gain.setTargetAtTime(Math.min(1,rpm)*(.25+Math.abs(speed)*.007+Math.abs(lift)*.009),t,.2);this.rotor?.playbackRate.setTargetAtTime(.68+rpm*.28+Math.abs(speed)*.008,t,.15);this.wind?.gain.setTargetAtTime(Math.min(.2,Math.abs(speed)*.006),t,.3);
 }
 setVoice(enabled:boolean){this.voiceEnabled=enabled;writeJasperPreference(localStorage,'voice',enabled);if(!enabled&&this.utterance&&'speechSynthesis' in window){speechSynthesis.cancel();this.utterance=undefined;}}
 /** Browser-native, interruptible JASPER alerts. No network, speech download or
  * extra audio buffers. Only urgent contact announcements preempt speech. */
 announce(text:string,priority:'info'|'warning'|'critical'='info'){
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
 /** Spoken advisories and acknowledgments use this same bounded TTS lane. */
 acknowledge(command:'takeoff'|'landing'){
  this.announce('Jasper. Yes, sir. '+(command==='takeoff'?'Takeoff':'Landing')+' command received.','info');
 }
 private speak(text:string){const clip=text.startsWith('Contact')?'impact-warning':'hazard-warning';if(this.voiceEnabled&&this.buffers.has(clip)){this.play(clip,.85);return;}if(!this.voiceEnabled||!('speechSynthesis' in window)||speechSynthesis.speaking)return;const voice=new SpeechSynthesisUtterance(text);voice.rate=1.08;voice.volume=.7;this.utterance=voice;speechSynthesis.speak(voice);}
 warn(impact:number,hazard:boolean){if(!this.enabled)return;const now=performance.now();if(impact>.65&&now-this.lastImpact>2000){this.lastImpact=now;this.lastWarning=now;this.play('airbrake',Math.min(.5,.15+impact*.01));this.speak('Contact. Stabilizing.');}else if(hazard&&now-this.lastWarning>6500){this.lastWarning=now;this.speak('Caution. Obstacle ahead.');}}
 capture(){const c=this.context,master=this.master;if(!c||!master)return;const output=c.createMediaStreamDestination();master.connect(output);return{stream:output.stream,release:()=>{master.disconnect(output);output.stream.getTracks().forEach(t=>t.stop());}};}
 silence(){if(this.utterance&&'speechSynthesis' in window){speechSynthesis.cancel();this.utterance=undefined;}if(this.master&&this.context)this.master.gain.setTargetAtTime(0,this.context.currentTime,.035);for(const voice of this.voices){try{voice.stop();}catch{}}this.voices.clear();}
}
