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
export type CarSound={cadillac:boolean;speed:number;throttle:number;signal:number;engine:boolean};
export class VehicleLoop {
 private source?:AudioBufferSourceNode;
 private gain?:GainNode;
 private closed=false;
 private c:BaseAudioContext;
 constructor(c:BaseAudioContext,url:string,output:AudioNode){
  this.c=c;
  if(typeof c.decodeAudioData!=='function')return;
  void sample(c,url).then(buffer=>{
   if(this.closed)return;
   const source=this.source=c.createBufferSource(),gain=this.gain=c.createGain();
   source.buffer=buffer;source.loop=true;gain.gain.value=0;
   source.connect(gain);gain.connect(output);source.start();
  }).catch(()=>{/* Retain the existing synthesized layers if a sample fails. */});
 }
 update(volume:number,rate:number){
  if(!this.gain||!this.source)return;
  const t=this.c.currentTime,g=this.gain.gain;
  this.source.playbackRate.setTargetAtTime(rate,t,.09);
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
export class CarEngine {
 private loop?:VehicleLoop;
 private cadillac?:boolean;
 update(c:BaseAudioContext,car:CarSound|undefined,volume:number){
  if(!car?.engine||!volume){this.dispose();return;}
  if(!this.loop||this.cadillac!==car.cadillac){
   this.dispose();this.cadillac=car.cadillac;
   const url=car.cadillac?new URL('./audio/v8.mp3',import.meta.url):new URL('./audio/sport.mp3',import.meta.url);
   this.loop=new VehicleLoop(c,url.href,c.destination);
  }
  const speed=Math.min(1,Math.abs(car.speed)/36),load=Math.min(1,Math.max(0,car.throttle));
  this.loop.update(volume*(car.cadillac?1:.45)*(.27+.32*speed+.35*load),.68+.83*speed+.23*load);
 }
 silence(){this.loop?.silence();}
 dispose(){this.loop?.dispose();this.loop=undefined;}
}
