import {weatherUnit,type WeatherSettings,type WeatherSnapshot,type WeatherSample} from './weatherState.ts';
export type WeatherAudioSource={getSettings():WeatherSettings;getSnapshot():WeatherSnapshot;sample(x:number,y:number,z:number,out?:WeatherSample):WeatherSample;getListener?():{x:number;y:number;z:number;forwardX:number;forwardZ:number};createAudio?(context:AudioContext,noise:AudioBuffer):WeatherAudio};
export type WeatherListener={x:number;y:number;z:number;forwardX:number;forwardZ:number};
/** Weather is another gated layer of NatureAudio, never an independent autoplay owner. */
export function weatherAudioMix(frame:WeatherSnapshot,local:WeatherSample,settings:WeatherSettings,enabled:boolean,volume:number,indoors:boolean){
 const active=enabled&&frame.running&&!indoors,master=active?weatherUnit(volume):0;
 return{rain:master*local.rain*.23,wind:master*Math.min(1,Math.hypot(local.windX,local.windZ)/20)*.095,thunder:active&&settings.thunder&&frame.mode==='storm'&&master>0,master};
}
export function thunderSpatial(frame:WeatherSnapshot,listener:WeatherListener){
 const dx=frame.lightningX-listener.x,dz=frame.lightningZ-listener.z,distance=Math.hypot(dx,frame.lightningY-listener.y,dz);
 const horizontal=Math.hypot(dx,dz),rightX=-listener.forwardZ,rightZ=listener.forwardX;
 return{distance,delay:Math.min(7,distance/343),gain:weatherUnit(1-distance/2400)**2,pan:horizontal>0?Math.max(-1,Math.min(1,(dx*rightX+dz*rightZ)/horizontal)):0};
}
type Voice={source:AudioBufferSourceNode;gain:GainNode;filter:BiquadFilterNode;pan:StereoPannerNode};
export class WeatherAudio{
 private context:AudioContext;private noise:AudioBuffer;
 readonly output:GainNode;
 private rain:GainNode;private wind:GainNode;private loops:AudioBufferSourceNode[]=[];private voices=new Set<Voice>();private lastEvent=0;private disposed=false;
 constructor(context:AudioContext,noise:AudioBuffer){
  this.context=context;this.noise=noise;
  this.output=context.createGain();this.output.gain.value=1;this.output.connect(context.destination);
  const loop=(frequency:number,type:BiquadFilterType,rate:number)=>{
   const source=context.createBufferSource(),filter=context.createBiquadFilter(),gain=context.createGain();source.buffer=noise;source.loop=true;source.playbackRate.value=rate;filter.type=type;filter.frequency.value=frequency;gain.gain.value=0;
   source.connect(filter).connect(gain).connect(this.output);source.start();this.loops.push(source);return gain;
  };
  this.rain=loop(3300,'highpass',2.1);this.wind=loop(440,'lowpass',.65);
 }
 update(source:WeatherAudioSource|undefined,listener:WeatherListener,enabled:boolean,volume:number,indoors:boolean){
  if(this.disposed)return;
  if(!source){this.silence();return;}
  const frame=source.getSnapshot(),settings=source.getSettings(),local=source.sample(listener.x,listener.y,listener.z),mix=weatherAudioMix(frame,local,settings,enabled,volume,indoors),now=this.context.currentTime;
  this.rain.gain.setTargetAtTime(mix.rain,now,.2);this.wind.gain.setTargetAtTime(mix.wind,now,.25);
  const fresh=frame.lightningEventId>this.lastEvent;this.lastEvent=frame.lightningEventId;
  if(!mix.master||!mix.thunder){this.stopVoices();return;}
  if(!fresh||this.voices.size>=2||this.context.state!=='running')return;
  const spatial=thunderSpatial(frame,listener);if(spatial.gain<.002)return;
  const voice:Voice={source:this.context.createBufferSource(),gain:this.context.createGain(),filter:this.context.createBiquadFilter(),pan:this.context.createStereoPanner()};
  voice.source.buffer=this.noise;voice.source.playbackRate.value=.55+(frame.lightningEventId%3)*.07;voice.filter.type='lowpass';voice.filter.frequency.value=130+Math.max(0,1-spatial.distance/2400)*200;voice.filter.Q.value=.7;voice.pan.pan.value=spatial.pan;
  voice.source.connect(voice.filter).connect(voice.gain).connect(voice.pan).connect(this.output);
  const start=now+spatial.delay,level=mix.master*spatial.gain*.36;
  voice.gain.gain.setValueAtTime(0,now);voice.gain.gain.setValueAtTime(0,start);voice.gain.gain.linearRampToValueAtTime(level,start+.12);voice.gain.gain.exponentialRampToValueAtTime(.0001,start+4.3);
  voice.source.onended=()=>this.release(voice);this.voices.add(voice);voice.source.start(start);voice.source.stop(start+4.4);
 }
 private release(voice:Voice){if(!this.voices.delete(voice))return;voice.source.onended=null;voice.source.disconnect();voice.filter.disconnect();voice.gain.disconnect();voice.pan.disconnect();}
 private stopVoices(){for(const voice of [...this.voices]){try{voice.source.stop();}catch{/* An already-finished voice needs only disconnection. */}this.release(voice);}}
 silence(){if(this.disposed)return;const now=this.context.currentTime;this.rain.gain.cancelScheduledValues(now);this.wind.gain.cancelScheduledValues(now);this.rain.gain.setValueAtTime(0,now);this.wind.gain.setValueAtTime(0,now);this.stopVoices();}
 get diagnostics(){return{voices:this.voices.size,maxVoices:2,contextOwned:false};}
 dispose(){if(this.disposed)return;this.silence();this.disposed=true;for(const loop of this.loops){loop.stop();loop.disconnect();}this.rain.disconnect();this.wind.disconnect();this.output.disconnect();}
}
