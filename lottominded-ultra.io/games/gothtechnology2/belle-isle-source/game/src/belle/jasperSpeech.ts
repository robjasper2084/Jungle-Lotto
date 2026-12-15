import {sample} from './vehicleSamples.ts';
import type {JasperPriority} from './jasperAvionics.ts';
import {jasperLines,type JasperLine} from './jasperLines.ts';

const clips:Record<JasperLine,URL>={
 [jasperLines.impact]:new URL('./audio/jasper-impact.mp3',import.meta.url),
 [jasperLines.obstacle]:new URL('./audio/jasper-obstacle.mp3',import.meta.url),
 [jasperLines.terrain]:new URL('./audio/jasper-terrain.mp3',import.meta.url),
 [jasperLines.clear]:new URL('./audio/jasper-clear.mp3',import.meta.url),
 [jasperLines.stabilizing]:new URL('./audio/jasper-stabilizing.mp3',import.meta.url),
 [jasperLines.caution]:new URL('./audio/jasper-caution.mp3',import.meta.url),
};
const levels={info:1,warning:2,critical:3};

/** At most one line may play or wait for decoding. A cancelled load cannot
 * speak after dismount, pause, or a more urgent alert. */
export class JasperSpeech {
 get speaking(){return !!this.active?.voice;}
 private active?:{level:number;voice?:AudioBufferSourceNode};
 private greeted=false;
 private context:AudioContext;
 private output:AudioNode;
 constructor(context:AudioContext,output:AudioNode){
  this.context=context;
  this.output=output;
 }
 warm(){
  for(const url of Object.values(clips))void sample(this.context,url.href).catch(()=>{});
 }
 introduce(){
  if(this.greeted||this.active)return;
  this.greeted=true;
  void this.play(new URL('./audio/jasper.mp3',import.meta.url),0);
 }
 announce(text:JasperLine,priority:JasperPriority){
  const level=levels[priority];
  if(this.active&&(this.active.level>=level||priority==='info'))return;
  this.stop();
  void this.play(clips[text],level);
 }
 private async play(url:URL,level:number){
  const request:{level:number;voice?:AudioBufferSourceNode}={level};
  this.active=request;
  try{
   const buffer=await sample(this.context,url.href);
   if(this.active!==request)return;
   const voice=request.voice=this.context.createBufferSource();
   voice.buffer=buffer;
   voice.connect(this.output);
   voice.onended=()=>{
    voice.disconnect();
    if(this.active===request)this.active=undefined;
   };
   voice.start();
  }catch{
   // The cockpit still shows the alert if audio is unavailable.
   request.voice?.disconnect();
   if(this.active===request)this.active=undefined;
  }
 }
 stop(){
  const prior=this.active;
  this.active=undefined;
  prior?.voice?.stop();
 }
}
