import {outputChannelCount,surroundWeights,type OutputMode,type ListenerPose,type AudioPoint} from './mediaPresentationPolicy.ts';
export type OutputStatus={requested:OutputMode;effective:'stereo'|'surround'|'locked';maximum:number;message:string};
export function lockedOutput(requested:OutputMode):OutputStatus{return {requested,effective:'locked',maximum:0,message:requested==='surround'?'7.1 requested. Start audio or run Speaker Check to detect the output.':'Binaural stereo selected. Audio is not yet unlocked.'};}
export function negotiateDestination(destination:AudioDestinationNode,requested:OutputMode){
 const maximum=destination.maxChannelCount;
 if(outputChannelCount(requested,maximum)===8){
  try{destination.channelCount=8;destination.channelInterpretation='discrete';if(destination.channelCount===8&&destination.channelInterpretation==='discrete')return 8;}catch{/* Browser or device rejected eight channels. */}
 }
 try{destination.channelCount=maximum===1?1:2;destination.channelInterpretation='speakers';}catch{/* Leave the browser's usable fallback. */}
 return maximum===1?1:2;
}
/** Test pulses occupy only their numbered channel; no surround upmix. */
export function createSpeakerCheckBuffer(c:BaseAudioContext,channels:number){
 if(![1,2,8].includes(channels))throw Error('Unsupported speaker-check layout');
 const slot=.60,rate=c.sampleRate,b=c.createBuffer(channels,Math.ceil(rate*slot*channels),rate);
 for(let ch=0;ch<channels;ch++){const data=b.getChannelData(ch),hz=channels===8&&ch===3?65:440+ch*35;
  for(let i=0;i<Math.floor(rate*.34);i++){const t=i/rate,env=Math.min(1,t/.035,(.34-t)/.055);data[Math.floor(ch*slot*rate)+i]=.055*Math.max(0,env)*Math.sin(2*Math.PI*hz*t);}
 }
 return b;
}
type Route={input:AudioNode;gains:GainNode[]};
/** Routes mono spatial nature voices to discrete outputs. Other audio contexts stay unchanged.
 * HRTF remains the independent stereo capture mix, never a simulated eight-channel upmix.
 */
export class SpatialSpeakerOutput{
 private requested:OutputMode='stereo';private c:AudioContext;private stereo:GainNode;
 private merger?:ChannelMergerNode;private routes=new Map<string,Route>();private connected=true;private attemptedMaximum=-1;
 status:OutputStatus=lockedOutput('stereo');
 constructor(context:AudioContext,stereo:GainNode){this.c=context;this.stereo=stereo;}
 get active(){return !!this.merger;}
 configure(mode:OutputMode){this.requested=mode;this.attemptedMaximum=-1;this.refresh();}
 refresh(){
  const max=this.c.destination.maxChannelCount,previous=this.active;
  if(max!==this.status.maximum)this.attemptedMaximum=-1;
  if(this.requested==='stereo'){
   if(this.merger)this.fallback();
   this.status={requested:this.requested,effective:'stereo',maximum:max,message:max===1?'Stereo mix selected; the device reports mono output.':'Binaural stereo selected.'};return previous!==this.active;
  }
  if(this.merger&&(max<8||this.c.destination.channelCount!==8||this.c.destination.channelInterpretation!=='discrete')){this.fallback();this.attemptedMaximum=max;}
  if(!this.merger&&max>=8&&this.attemptedMaximum!==max){
   this.attemptedMaximum=max;
   let merger:ChannelMergerNode|undefined;
   try{
    if(negotiateDestination(this.c.destination,'surround')!==8)throw Error('Eight-channel destination rejected');
    merger=this.c.createChannelMerger(8);merger.connect(this.c.destination);
    this.stereo.disconnect(this.c.destination);this.connected=false;this.merger=merger;
   }catch{merger?.disconnect();this.fallback();}
  }
  this.status={requested:this.requested,effective:this.active?'surround':'stereo',maximum:max,message:this.active?'Discrete 8-channel spatial nature output. Run Speaker Check to confirm the physical speaker mapping.':max<8?'7.1 requested; fewer than eight channels reported. Using stereo.':'7.1 requested; browser rejected eight-channel routing. Using stereo.'};
  return previous!==this.active;
 }
 route(id:string,input:AudioNode,level:number,listener:ListenerPose,point:AudioPoint,immediate=false){
  const merger=this.merger;if(!merger)return;
  let route=this.routes.get(id);
  try{
   if(!route){route={input,gains:[]};this.routes.set(id,route);
    for(let i=0;i<8;i++){const gain=this.c.createGain();gain.gain.value=0;route.gains.push(gain);input.connect(gain);gain.connect(merger,0,i);}
   }
   const w=surroundWeights(listener,point),t=this.c.currentTime;
   for(let i=0;i<8;i++){const g=route.gains[i].gain;if(immediate){g.cancelScheduledValues(t);g.setValueAtTime(0,t);}g.setTargetAtTime(Math.max(0,Math.min(1,Number.isFinite(level)?level:0))*w[i],t,.045);}
  }catch{this.fallback();this.refresh();}
 }
 silence(id?:string){const t=this.c.currentTime;for(const [key,r] of this.routes){if(id!==undefined&&key!==id)continue;for(const g of r.gains){g.gain.cancelScheduledValues(t);g.gain.setValueAtTime(0,t);}}}
 private fallback(){
  this.silence();for(const r of this.routes.values())for(const g of r.gains){try{r.input.disconnect(g);}catch{}g.disconnect();}this.routes.clear();
  this.merger?.disconnect();this.merger=undefined;
  negotiateDestination(this.c.destination,'stereo');
  if(!this.connected){this.stereo.connect(this.c.destination);this.connected=true;}
 }
 dispose(){this.fallback();}
}
