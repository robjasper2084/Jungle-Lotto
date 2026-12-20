const unit=(n:number)=>Number.isFinite(n)?Math.min(1,Math.max(0,n)):0;

// A flexible panel only touches its stops when the sub moves far enough.
// A shallow return on the other side makes the two impacts sound different.
const stops=new Float32Array(2049);
for(let i=0;i<stops.length;i++){
 const x=(i-1024)/1024;
 const travel=x>0?x-.032:-x-.048;
 stops[i]=travel<=0?0:x>0?unit(travel*55):-.72*unit(travel*45);
}

/** Follow the soundtrack itself. Only the filtered music drives the meter.
 * The panel sound joins the spatial path downstream, never the meter. */
export class TrunkBass {
 private readonly input:AudioNode;
 private readonly high:BiquadFilterNode;
 private readonly low:BiquadFilterNode;
 private readonly sub:BiquadFilterNode;
 private readonly meter:AnalyserNode;
 private readonly stops:WaveShaperNode;
 private readonly panel:BiquadFilterNode;
 private readonly output:GainNode;
 private readonly samples:Float32Array<ArrayBuffer>;
 private running=false;
 private last=-Infinity;
 private energy=0;
 private gain=0;
 constructor(c:AudioContext,input:AudioNode,spatial:AudioNode){
  this.input=input;
  const filter=(type:BiquadFilterType,hz:number,q:number)=>{
   const f=c.createBiquadFilter();f.type=type;f.frequency.value=hz;f.Q.value=q;return f;
  };
  this.high=filter('highpass',27,-3);
  this.low=filter('lowpass',105,-3);
  this.sub=filter('lowpass',105,-3);
  this.meter=c.createAnalyser();this.meter.fftSize=c.sampleRate>64000?4096:2048;
  this.samples=new Float32Array(this.meter.fftSize);
  this.stops=c.createWaveShaper();this.stops.curve=stops;
  this.panel=filter('highpass',245,5);
  this.output=c.createGain();this.output.gain.value=0;
  this.high.connect(this.low);this.low.connect(this.sub);this.sub.connect(this.meter);
  this.sub.connect(this.stops);this.stops.connect(this.panel);this.panel.connect(this.output);
  this.output.connect(spatial);
 }
 sample(time:number,inside:boolean,open:number,effects:number){
  if(!this.running){this.input.connect(this.high);this.running=true;}
  // Keep the panel quiet when unlatched and damp the higher frequencies inside.
  const gain=unit(effects)*(inside ? .035 : .075)*(1-.7*unit(open));
  if(gain!==this.gain){
   this.gain=gain;
   this.output.gain.cancelScheduledValues(time);
   if(gain)this.output.gain.setTargetAtTime(gain,time,.012);
   else this.output.gain.setValueAtTime(0,time);
  }
  const dt=time-this.last;
  if(dt<1/60)return this.energy;
  this.last=time;
  this.meter.getFloatTimeDomainData(this.samples);
  let sum=0;
  for(let i=0;i<this.samples.length;i++)sum+=this.samples[i]*this.samples[i];
  const target=unit((Math.sqrt(sum/this.samples.length)-.008)/.072);
  this.energy+=(target-this.energy)*(1-Math.exp(-dt/(target>this.energy ? .012 : .073)));
  if(this.energy<.001)this.energy=0;
  return this.energy;
 }
 stop(time:number){
  if(!this.running)return;
  this.running=false;this.energy=this.gain=0;this.last=-Infinity;
  this.output.gain.cancelScheduledValues(time);this.output.gain.setValueAtTime(0,time);
  this.input.disconnect(this.high);
 }
 dispose(time:number){
  this.stop(time);
  for(const node of [this.high,this.low,this.sub,this.meter,this.stops,this.panel,this.output])node.disconnect();
 }
}
