import {wheelAudioTargets,boatAudioTargets,type BoatAudioPose,type AudioPreferences,type WheelAudioPose} from './belleAudioPolicy.ts';
import {TireAudio} from './tireAudio.ts';
import {HydraulicAudio} from './hydraulicAudio.ts';
import type {HydraulicSoundFrame} from './cadillacHydraulics.ts';
/** Original Swoop synthesis: sine motor, 1560 Hz warning, filtered metal scrape.
 * Resource count is constant during riding; no effects are allocated per frame. */
import {VehicleLoop,CarCues,CarEngine,type CarSound} from './vehicleSamples.ts';
export class BelleWheelAudio {
 private engine=new CarEngine();
 private tires?:TireAudio;
 private noise?:AudioBufferSourceNode;
 private cues=new CarCues();
 private wheel?:VehicleLoop;
 private concrete?:VehicleLoop;
 horn(cadillac:boolean,volume:number){
  if(this.context&&this.ready&&!this.disposed)this.cues.horn(this.context,cadillac,volume);
 }
 private hydraulics?:HydraulicAudio;
 private context?:AudioContext;private master?:GainNode;
 private motor?:OscillatorNode;private motorGain?:GainNode;
 private wind?:GainNode;private windFilter?:BiquadFilterNode;
 private beep?:GainNode;private scrape?:GainNode;private scrapeFilter?:BiquadFilterNode;private brake?:GainNode;
 private sources:(OscillatorNode|AudioBufferSourceNode)[]=[];
 private disposed=false;private ready=false;
 private readonly create:()=>AudioContext|undefined;
 constructor(create:()=>AudioContext|undefined=()=>{
  const scope=globalThis as typeof globalThis & {webkitAudioContext?:typeof AudioContext};
  const C=scope.AudioContext??scope.webkitAudioContext;return C?new C():undefined;
 }){this.create=create;}
 async unlock(){
  if(this.disposed)return false;
  try{
   if(!this.context){
    const c=this.context=this.create();if(!c)return false;
    const master=this.master=c.createGain();master.gain.value=0;master.connect(c.destination);
    const voice=(type:OscillatorType,hz:number)=>{
     const tone=c.createOscillator(),gain=c.createGain();tone.type=type;tone.frequency.value=hz;gain.gain.value=0;
     tone.connect(gain);gain.connect(master);tone.start();this.sources.push(tone);return {tone,gain};
    };
    const motor=voice('sine',55);this.motor=motor.tone;this.motorGain=motor.gain;this.beep=voice('square',1560).gain;
    const buffer=c.createBuffer(1,c.sampleRate,c.sampleRate),samples=buffer.getChannelData(0);let seed=719;
    for(let i=0;i<samples.length;i++){seed=(Math.imul(seed,1664525)+1013904223)|0;samples[i]=(seed>>>0)/2147483648-1;}
    const noise=this.noise=c.createBufferSource();noise.buffer=buffer;noise.loop=true;
    const filter=(type:BiquadFilterType,hz:number)=>{const f=c.createBiquadFilter(),g=c.createGain();f.type=type;f.frequency.value=hz;f.Q.value=.7;g.gain.value=0;noise.connect(f);f.connect(g);g.connect(master);return{filter:f,gain:g};};
    const metal=filter('bandpass',450);this.scrape=metal.gain;this.scrapeFilter=metal.filter;
    const wind=filter('lowpass',180);this.wind=wind.gain;this.windFilter=wind.filter;
    this.brake=filter('bandpass',700).gain;noise.start();this.sources.push(noise);
   }
   const context=this.context;if(!context)return false;if(context.state!=='running')await context.resume();
   this.ready=!this.disposed&&context.state==='running';return this.ready;
  }catch{
   this.ready=false;const context=this.context;this.context=undefined;
   for(const source of this.sources){try{source.stop();source.disconnect();}catch{}}
   this.sources=[];
   if(context&&context.state!=='closed')void context.close().catch(()=>{});
   return false;
  }
 }
 update(p:WheelAudioPose,active:boolean,prefs:AudioPreferences,boat?:BoatAudioPose,car?:CarSound){
  const c=this.context;if(!c||!this.ready||this.disposed)return;
  const volume=prefs.effects?prefs.effectsVolume:0;
  this.engine.update(c,car,volume);
  if(car&&volume){
   (this.tires??=new TireAudio(this.noise!)).update(car,volume);
  }else if(this.tires){
   this.tires.silence();
  }
  if(car&&prefs.effects)this.cues.signal(c,car.signal,prefs.effectsVolume);
  else this.cues.silence();
  const t=c.currentTime,v=boat?boatAudioTargets(boat,true,prefs):wheelAudioTargets(p,active,prefs);
  this.master!.gain.setTargetAtTime(active||boat?1:0,t,.012);
  if(active&&!boat&&prefs.effects&&prefs.effectsVolume){
   this.wheel??=new VehicleLoop(c,new URL('./audio/wheel.mp3',import.meta.url).href,this.master!);
   this.concrete??=new VehicleLoop(c,new URL('./audio/scrape.mp3',import.meta.url).href,this.master!);
  }
  this.wheel?.update(boat?0:v.motorGain*7,.63+v.motorHz/235);
  this.concrete?.update(v.scrapeGain*4,p.scrapeHard>0?1.14:.89);
  this.motor!.frequency.setTargetAtTime(v.motorHz,t,.08);this.motorGain!.gain.setTargetAtTime(v.motorGain,t,.08);
  this.wind!.gain.setTargetAtTime(v.windGain,t,.14);this.windFilter!.frequency.setTargetAtTime(v.windHz,t,.14);
  this.beep!.gain.setTargetAtTime(v.beepGain,t,.004);
  this.scrape!.gain.setTargetAtTime(v.scrapeGain,t,.012);this.scrapeFilter!.frequency.setTargetAtTime(v.scrapeHz,t,.025);
  this.brake!.gain.setTargetAtTime(v.brakeGain,t,.012);
 }
 hydraulicFrame(frame:HydraulicSoundFrame|undefined,prefs:AudioPreferences){
  if(!frame||!prefs.effects||!prefs.effectsVolume){
   if(this.hydraulics){this.hydraulics.dispose();this.hydraulics=undefined;}
   return;
  }
  if(!this.context||!this.ready||this.disposed)return;
  (this.hydraulics??=new HydraulicAudio(this.context)).update(frame,prefs.effectsVolume);
 }
 silence(){
  this.engine.silence();this.tires?.silence();this.cues.silence();this.wheel?.silence();this.concrete?.silence();this.hydraulics?.silence();
  if(!this.context||!this.master)return;
  const t=this.context.currentTime;this.master.gain.cancelScheduledValues(t);this.master.gain.setValueAtTime(0,t);
 }
 async dispose(){
  if(this.disposed)return;this.disposed=true;this.silence();
  this.engine.dispose();this.wheel?.dispose();this.concrete?.dispose();this.hydraulics?.dispose();this.hydraulics=undefined;
  for(const source of this.sources){try{source.stop();source.disconnect();}catch{/* Already stopped. */}}
  this.sources=[];const c=this.context;this.context=undefined;this.ready=false;
  if(c&&c.state!=='closed'){try{await c.close();}catch{/* Page teardown. */}}
 }
}
