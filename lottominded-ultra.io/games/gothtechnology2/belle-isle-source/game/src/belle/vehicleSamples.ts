import type {CarGear} from './carController.ts';

// Keep only decoded clips for the lifetime of their audio context.
const decoded=new WeakMap<BaseAudioContext,Map<string,Promise<AudioBuffer>>>();
export function sample(context:BaseAudioContext,url:string){
 let clips=decoded.get(context);
 if(!clips){clips=new Map();decoded.set(context,clips);}
 let result=clips.get(url);
 if(!result){
  result=fetch(url).then(async response=>{
   if(!response.ok)throw Error('Unavailable sound '+response.status);
   return context.decodeAudioData(await response.arrayBuffer());
  }).catch(error=>{clips.delete(url);throw error;});
  clips.set(url,result);
 }
 return result;
}
export type CarSound={cadillac:boolean;chrysler?:boolean;gear?:CarGear;speed:number;throttle:number;signal:number;engine:boolean;braking?:boolean;skid?:number;spin?:number;ignition?:symbol};
export class VehicleLoop {
 private source?:AudioBufferSourceNode;
 private gain?:GainNode;
 private closed=false;
 private c:BaseAudioContext;
 constructor(c:BaseAudioContext,url:string,output:AudioNode,loopStart=0,skipIntro=false){
  this.c=c;
  if(typeof c.decodeAudioData!=='function')return;
  void sample(c,url).then(buffer=>{
   if(this.closed)return;
   const source=this.source=c.createBufferSource(),gain=this.gain=c.createGain();
   source.buffer=buffer;source.loop=true;gain.gain.value=0;
   source.loopStart=loopStart;
   source.connect(gain);gain.connect(output);
   source.start(0,skipIntro?loopStart:0);
  }).catch(()=>{/* Retain the existing synthesized layers if a sample fails. */});
 }
 update(volume:number,rate:number,response=.09){
  if(!this.gain||!this.source)return;
  const t=this.c.currentTime,g=this.gain.gain;
  this.source.playbackRate.setTargetAtTime(rate,t,response);
  g.cancelScheduledValues(t);
  g.setTargetAtTime(volume,t,.025);
  // Fade if the rendering loop stops without a visibility event.
  if(volume)g.setTargetAtTime(0,t+.18,.05);
 }
 silence(){
  const t=this.c.currentTime;
  this.gain?.gain.cancelScheduledValues(t);
  this.gain?.gain.setValueAtTime(0,t);
 }
 dispose(){
  this.closed=true;this.silence();
  this.source?.stop();this.source?.disconnect();this.gain?.disconnect();
  this.source=undefined;this.gain=undefined;
 }
}
export class CarCues {
 private tick=0;
 private epoch=0;
 private hornRequest=0;
 private sources=new Set<AudioBufferSourceNode>();
 private async play(c:BaseAudioContext,url:URL,volume:number,rate:number){
  const id=this.epoch;
  const buffer=await sample(c,url.href).catch(()=>undefined);
  if(!buffer||id!==this.epoch||this.sources.size>=4)return;
  const voice=c.createBufferSource(),gain=c.createGain();
  voice.buffer=buffer;voice.playbackRate.value=rate;gain.gain.value=volume;
  voice.connect(gain);gain.connect(c.destination);this.sources.add(voice);
  voice.onended=()=>{this.sources.delete(voice);voice.disconnect();gain.disconnect();};
  voice.start();
 }
 horn(c:BaseAudioContext,cadillac:boolean,volume:number){
  const now=performance.now();
  if(now<this.hornRequest||volume<=0)return;
  this.hornRequest=now+350;
  const url=cadillac?new URL('./audio/caddy-horn.mp3',import.meta.url):new URL('./audio/road-horn.mp3',import.meta.url);
  void this.play(c,url,volume*.74,1);
 }
 signal(c:BaseAudioContext,phase:number,volume:number){
  if(phase===this.tick)return;
  this.tick=phase;
  if(phase&&volume)void this.play(c,new URL('./audio/signal.mp3',import.meta.url),volume*.48,phase>0?1:.78);
 }
 silence(){
  this.epoch++;this.tick=0;
  for(const source of this.sources)source.stop();
  this.sources.clear();
 }
}
// The 300 has separate recordings for idle and exhaust under load. The
// ratios and shift points are audio tuning for the game's 28 m/s speed cap.
const upshift=[6.5,9.5,13,16.5,19.8,23.4,26.2];
const ratio=[4.71,3.14,2.11,1.67,1.29,1,.84,.67];
// Leave quieter detail linear and round only the loudest V8 peaks so
// there is headroom for braking, tire squeal and other simultaneous cues.
function v8Output(c:BaseAudioContext){
 const output=c.createWaveShaper();
 output.curve=Float32Array.from({length:1025},(_,i)=>{
  const x=i/512-1;
  return Math.abs(x)<=.5?x:Math.sign(x)*(.5+.25*Math.tanh((Math.abs(x)-.5)*4));
 });
 output.connect(c.destination);
 return output;
}
class ChryslerV8 {
 private idle:VehicleLoop;
 private pull:VehicleLoop;
 private gear=0;
 constructor(c:BaseAudioContext,skipIntro:boolean,output:AudioNode){
  this.idle=new VehicleLoop(c,new URL('./audio/motors/chrysler-idle.mp3',import.meta.url).href,output,1.6,skipIntro);
  this.pull=new VehicleLoop(c,new URL('./audio/motors/chrysler-pull.mp3',import.meta.url).href,output);
 }
 update(car:CarSound,volume:number,load:number){
  const speed=Math.abs(car.speed),shiftSpeed=speed/(1+.59*load);
  // Leave room between upshifts and downshifts to prevent hunting.
  while(this.gear<upshift.length&&shiftSpeed>=upshift[this.gear])this.gear++;
  while(this.gear>0&&shiftSpeed<upshift[this.gear-1]-1.25)this.gear--;
  const free=car.gear==='P'||car.gear==='N';
  const drive=car.gear==='R'?3.3:ratio[this.gear];
  const coupled=Math.max(675+load*800,speed*drive*76+load*315);
  const rpm=free?675+load*3525:Math.min(5450,coupled+3100*(car.spin??0));
  const blend=Math.min(1,(rpm-675)/1620+.48*load);
  // Lift idle and light cruising more than the already louder full-throttle exhaust.
  this.idle.update(volume*(1.35-1.17*blend),Math.min(3.4,rpm/675),.145);
  this.pull.update(volume*blend*(.97+.57*load),rpm/2700,load>.1 ? .11 : .21);
 }
 silence(){this.idle.silence();this.pull.silence();}
 dispose(){this.idle.dispose();this.pull.dispose();}
}

// First 1.25 s contain the key, starter and catch. Loop just the idle tail.
const v8Intro=1.25;
export class CarEngine {
 private ignition?:symbol;
 private wasOn=false;
 private loop?:VehicleLoop;
 private chrysler?:ChryslerV8;
 private output?:WaveShaperNode;
 private kind?:'cadillac'|'chrysler'|'sport';
 update(c:BaseAudioContext,car:CarSound|undefined,volume:number){
  // Photo mode removes the pose temporarily. Only a fresh mount or a real
  // engine restart should crank again, even if effects were muted.
  if(!car){this.dispose();return;}
  const kind=car.cadillac?'cadillac':car.chrysler?'chrysler':'sport';
  const start=!this.wasOn||this.ignition!==car.ignition||this.kind!==kind;
  this.wasOn=car.engine;this.ignition=car.ignition;this.kind=kind;
  if(!car.engine||!volume){this.dispose();return;}
  if(start)this.dispose();
  const load=Math.min(1,Math.max(0,car.throttle));
  const skipIntro=!start||Math.abs(car.speed)>.5;
  const output=kind==='sport'?c.destination:(this.output??=v8Output(c));
  if(kind==='chrysler'){
   this.chrysler??=new ChryslerV8(c,skipIntro,output);
   this.chrysler.update(car,volume,load);
   return;
  }
  if(!this.loop){
   const url=car.cadillac?new URL('./audio/motors/v8.mp3',import.meta.url):new URL('./audio/sport.mp3',import.meta.url);
   this.loop=new VehicleLoop(c,url.href,output,car.cadillac?v8Intro:0,skipIntro);
  }
  const speed=Math.min(1,Math.abs(car.speed)/36);
  if(car.cadillac){
   // Represent the automatic transmission in sound only. Each upshift
   // drops engine speed, then the next ratio pulls from a lower register.
   const v=Math.min(30,Math.abs(car.speed));
   const revs=v<9?v*.14:v<18?.65+(v-9)*.093:v<25?.94+(v-18)*.089:1.08+(v-25)*.076;
   this.loop.update(volume*(1.14+.28*speed+.49*load),1+revs+.53*load+1.72*(car.spin??0),.17);
  }else this.loop.update(volume*.45*(.27+.32*speed+.35*load),.68+.83*speed+.23*load);
 }
 silence(){this.loop?.silence();this.chrysler?.silence();}
 dispose(){
  this.loop?.dispose();this.loop=undefined;
  this.chrysler?.dispose();this.chrysler=undefined;
  this.output?.disconnect();this.output=undefined;
 }
}
