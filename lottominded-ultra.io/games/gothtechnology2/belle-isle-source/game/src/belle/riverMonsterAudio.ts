export type RiverMonsterAudioFrame={
 playing:boolean;underwater:boolean;signal:number;serial:number;
 distance:number;pan:number;x:number;z:number;
};
export type RiverMonsterAudioSource={audioFrame():Readonly<RiverMonsterAudioFrame>};
const unit=(n:number)=>Number.isFinite(n)?Math.max(0,Math.min(1,n)):0;

/** A quiet, bounded layer on the existing gesture-unlocked Nature audio bus.
 * No extra AudioContext, network audio, autoplay, or perpetual audible drone. */
export class RiverMonsterAudio{
 readonly output:GainNode;
 private thrum:GainNode;private panner:StereoPannerNode;private filter:BiquadFilterNode;
 private oscillators:OscillatorNode[]=[];private clicks=new Set<AudioBufferSourceNode>();
 private click:AudioBuffer;private serial=-1;private disposed=false;
 private context:AudioContext;
 constructor(context:AudioContext){
  this.context=context;
  const c=context;this.output=c.createGain();this.output.gain.value=0;this.output.connect(c.destination);
  this.panner=c.createStereoPanner();this.filter=c.createBiquadFilter();this.filter.type='lowpass';
  this.filter.frequency.value=380;this.filter.Q.value=.35;
  this.thrum=c.createGain();this.thrum.gain.value=.22;
  this.thrum.connect(this.filter);this.filter.connect(this.panner);this.panner.connect(this.output);
  for(const frequency of [43,67]){const osc=c.createOscillator();osc.type='sine';osc.frequency.value=frequency;
   osc.connect(this.thrum);osc.start();this.oscillators.push(osc);}
  this.click=c.createBuffer(1,Math.ceil(c.sampleRate*.11),c.sampleRate);
  const channel=this.click.getChannelData(0);
  for(let i=0;i<channel.length;i++){const t=i/c.sampleRate;
   channel[i]=.24*Math.sin(2*Math.PI*(220*t-420*t*t))*Math.exp(-t*62)*Math.min(1,t/.006);}
 }
 update(frame:Readonly<RiverMonsterAudioFrame>|undefined,enabled:boolean,volume:number){
  if(this.disposed)return;
  const c=this.context,active=!!frame&&enabled&&frame.playing&&frame.underwater&&c.state==='running';
  const distance=frame&&Number.isFinite(frame.distance)?Math.max(0,frame.distance):Infinity;
  const signal=active?unit(frame!.signal)*unit(1-distance/110)**2:0;
  this.output.gain.setTargetAtTime(signal*unit(volume)*.045,c.currentTime,signal>0?.22:.025);
  this.panner.pan.setTargetAtTime(frame&&Number.isFinite(frame.pan)?Math.max(-.85,Math.min(.85,frame.pan)):0,c.currentTime,.2);
  if(!signal){this.stopClicks();return;}
  if(frame!.serial===this.serial)return;
  this.serial=frame!.serial;
  for(const offset of [0,.37,.92]){const click=c.createBufferSource();click.buffer=this.click;
   click.connect(this.filter);click.onended=()=>{click.disconnect();this.clicks.delete(click);};
   this.clicks.add(click);click.start(c.currentTime+offset);}
 }
 private stopClicks(){for(const click of this.clicks){click.onended=null;try{click.stop();}catch{}click.disconnect();}this.clicks.clear();}
 dispose(){if(this.disposed)return;this.disposed=true;this.stopClicks();
  for(const osc of this.oscillators){osc.stop();osc.disconnect();}
  this.thrum.disconnect();this.filter.disconnect();this.panner.disconnect();this.output.disconnect();}
}
