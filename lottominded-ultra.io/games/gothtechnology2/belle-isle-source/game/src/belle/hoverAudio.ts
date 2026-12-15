import {JasperSpeech} from './jasperSpeech.ts';
import {jasperLines,type JasperLine} from './jasperLines.ts';
import type {JasperPriority} from './jasperAvionics.ts';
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
 private lastWarning=0;private lastImpact=0;private speech?:JasperSpeech;voiceEnabled=localStorage.getItem('belle-hazard-voice')!=='off';
 private context:AudioContext|undefined;private master:GainNode|undefined;private rotor:AudioBufferSourceNode|undefined;private motor:GainNode|undefined;private wind:GainNode|undefined;private buffers=new Map<string,AudioBuffer>();private pending:Promise<void>|undefined;private voices=new Set<AudioBufferSourceNode>();private lastBrake=false;private lastFlying=false;private lastLanded=true;
 async unlock(){
  if(!this.context){this.context=new AudioContext();this.master=this.context.createGain();this.master.gain.value=0;const limiter=this.context.createDynamicsCompressor();limiter.threshold.value=-12;limiter.ratio.value=8;this.master.connect(limiter);limiter.connect(this.context.destination);}
  if(!this.speech&&this.master){
   this.speech=new JasperSpeech(this.context,this.master);
   if(this.voiceEnabled&&this.enabled)this.speech.warm();
  }
  await this.context.resume();
  if(!this.pending)this.pending=this.load().catch(e=>{this.pending=undefined;console.warn('Hover audio unavailable',e);});await this.pending;
 }
 private async load(){
  const c=this.context!,master=this.master!;
  const clips={
   'rotor-loop':new URL('./audio/motors/hoverbike.mp3',import.meta.url),
   jetson:new URL('./audio/motors/jetson.mp3',import.meta.url),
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
 private play(name:string,volume:number){
  const buffer=this.buffers.get(name);
  if(!this.enabled||!this.context||!this.master||!buffer)return;
  const source=this.context.createBufferSource(),gain=this.context.createGain();
  source.buffer=buffer;gain.gain.value=volume;
  // Leave a short wash underneath the spool-up, without the high whistle.
  if(name==='takeoff'){
   const wash=this.context.createBiquadFilter();
   wash.type='lowpass';wash.frequency.value=720;
   source.connect(wash);wash.connect(gain);
  }else source.connect(gain);
  gain.connect(this.master);this.voices.add(source);
  source.onended=()=>{this.voices.delete(source);source.disconnect();gain.disconnect();};
  source.start();
 }
 update(rpm:number,speed:number,lift:number,flying:boolean,landed:boolean,brake:boolean,running:boolean,jetson=false,rotorRpm?:number){
  if(this.jetson!==jetson){this.jetson=jetson;this.switchRotor();}
  if(!running)this.speech?.stop();
  if(running&&flying&&!this.lastFlying)this.play('takeoff',.09);
  if(running&&landed&&!this.lastLanded)this.play('landing',.55);
  if(running&&brake&&!this.lastBrake&&Math.abs(speed)>2)this.play('airbrake',.32);
  this.lastFlying=flying;this.lastLanded=landed;this.lastBrake=brake;
  if(!this.context||!this.master)return;
  const t=this.context.currentTime;
  const cruise=Math.min(1,Math.abs(speed)/35),climb=Math.max(-1,Math.min(1,lift/8));
  // The Jetson clip is tuned to a two-blade pass at 46.6 Hz. Follow the
  // mean of all eight shafts, including spin-up and coast after landing.
  const measured=jetson&&rotorRpm!==undefined;
  const power=measured?rotorRpm/1398:rpm;
  const rate=measured?power:.38+.62*Math.min(1,power)+.48*Math.max(0,power-1)+.1*cruise+.065*climb;
  const level=Math.min(1,Math.max(0,power))*(.42+.1*cruise+.07*Math.abs(climb)+.16*Math.max(0,power-1));
  const duck=this.speech?.speaking ? .48 : 1;
  this.master.gain.setTargetAtTime(this.enabled&&running ? .7 : 0,t,.08);
  this.motor?.gain.setTargetAtTime(duck*level,t,.105);
  this.rotor?.playbackRate.setTargetAtTime(Math.max(.34,Math.min(1.75,rate)),t,measured ? .065 : .125);
  this.wind?.gain.setTargetAtTime(duck*.16*cruise,t,.25);
 }
 setVoice(enabled:boolean){
  this.voiceEnabled=enabled;
  if(!enabled)this.speech?.stop();
  else if(this.enabled)this.speech?.warm();
  localStorage.setItem('belle-hazard-voice',enabled?'on':'off');
 }
 introduce(){if(this.enabled&&this.voiceEnabled)this.speech?.introduce();}
 announce(text:JasperLine,priority:JasperPriority){
  if(this.enabled&&this.voiceEnabled)this.speech?.announce(text,priority);
 }
 warn(impact:number,hazard:boolean){
  if(!this.enabled)return;
  const now=performance.now();
  if(impact>.65&&now-this.lastImpact>2000){
   this.lastImpact=now;this.lastWarning=now;
   this.play('airbrake',Math.min(.5,.15+impact*.01));
   this.announce(jasperLines.stabilizing,'critical');
  }else if(hazard&&now-this.lastWarning>6500){
   this.lastWarning=now;
   this.announce(jasperLines.caution,'warning');
  }
 }
 capture(){const c=this.context,master=this.master;if(!c||!master)return;const output=c.createMediaStreamDestination();master.connect(output);return{stream:output.stream,release:()=>{master.disconnect(output);output.stream.getTracks().forEach(t=>t.stop());}};}
 silence(){this.speech?.stop();if(this.master&&this.context)this.master.gain.setTargetAtTime(0,this.context.currentTime,.035);for(const voice of this.voices){try{voice.stop();}catch{}}this.voices.clear();}
}
