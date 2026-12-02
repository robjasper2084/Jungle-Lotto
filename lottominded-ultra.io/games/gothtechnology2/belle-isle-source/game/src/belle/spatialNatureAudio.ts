import {BIOME_KINDS,seasonalBiomeMix,spatialVoiceTargets,type BiomeKind,type SpatialListener,type SoundPoint} from './spatialAudioPolicy.ts';
import type {SpatialField} from './islandSoundField.ts';
type Voice={kind:BiomeKind;source:AudioBufferSourceNode;filter:BiquadFilterNode;panner:PannerNode;gain:GainNode;id:string};
/** Procedural placeholders: no field-recorded or licensed species recordings are implied. */
function ambienceBuffer(c:AudioContext,kind:BiomeKind){
 const rate=c.sampleRate,length=rate*8,buffer=c.createBuffer(1,length,rate),data=buffer.getChannelData(0);
 let seed=9281+BIOME_KINDS.indexOf(kind)*1847,low=0,phase=0;
 for(let i=0;i<length;i++){
  const t=i/rate;seed=(Math.imul(seed,1664525)+1013904223)>>>0;const white=seed/2147483648-1;low+=(white-low)*.045;
  let sample=0;
  if(kind==='birds'){
   const age=t%2.7,env=age<.22?Math.sin(Math.PI*age/.22)**2:0;
   phase+=2*Math.PI*(2150+900*Math.sin(age*19))/rate;sample=Math.sin(phase)*env*.7;
  }else if(kind==='woodland'){
   const age=t%3.4,tap=age<.48?Math.exp(-(age%.085)*95):0;
   sample=low*(.35+.18*Math.sin(t*.75))+white*tap*.22;
  }else if(kind==='water')sample=(low*.7+white*.09)*(.65+.35*Math.sin(t*2.5)**2);
  else {const env=Math.max(0,Math.sin(t*13))**4;sample=(Math.sin(t*2*Math.PI*3900)*.45+white*.09)*env;}
  const edge=Math.min(1,t/.035,(8-t)/.035);data[i]=sample*edge;
 }
 return buffer;
}
function setPoint(target:AudioListener|PannerNode,p:SoundPoint,t:number){
 if(target.positionX){target.positionX.setTargetAtTime(p.x,t,.045);target.positionY.setTargetAtTime(p.y,t,.045);target.positionZ.setTargetAtTime(p.z,t,.045);}
 else target.setPosition(p.x,p.y,p.z);
}
/** Shares NatureAudio's context, gesture, focus, mute and capture lifecycle. */
export class SpatialNatureAudio{
 readonly output:GainNode;private voices:Voice[]=[];private last=-Infinity;private disposed=false;private silent=true;
 readonly diagnostics={active:0,maxVoices:4,maxRaysPerUpdate:4,intervalMs:250,mode:'HRTF stereo preview',outputChannels:2,deviceMaxChannels:0};
 constructor(private readonly c:AudioContext,private readonly field:SpatialField){
  this.output=c.createGain();this.output.gain.value=1;this.output.connect(c.destination);
  this.diagnostics.deviceMaxChannels=c.destination.maxChannelCount;
  try{
   for(const kind of BIOME_KINDS){
    const source=c.createBufferSource(),filter=c.createBiquadFilter(),panner=c.createPanner(),gain=c.createGain();
    source.buffer=ambienceBuffer(c,kind);source.loop=true;filter.type='lowpass';filter.frequency.value=12000;
    try{panner.panningModel='HRTF';}catch{panner.panningModel='equalpower';this.diagnostics.mode='equalpower stereo fallback';}
    panner.distanceModel='inverse';panner.refDistance=1;panner.maxDistance=120;panner.rolloffFactor=0;panner.coneInnerAngle=360;panner.coneOuterAngle=360;
    gain.gain.value=0;source.connect(filter).connect(panner).connect(gain).connect(this.output);
    this.voices.push({kind,source,filter,panner,gain,id:''});source.start();
   }
  }catch(error){this.dispose();throw error;}
 }
 update(listener:SpatialListener|undefined,hour:number,month:number,volume:number,birds:number,active:boolean,indoors:boolean){
  if(this.disposed)return;
  if(!listener||![listener.x,listener.y,listener.z,listener.forward.x,listener.forward.y,listener.forward.z,listener.up.x,listener.up.y,listener.up.z,volume].every(Number.isFinite)||!active||indoors||volume<=0||this.c.state!=='running'){this.silence();return;}
  const t=this.c.currentTime;
  if(t-this.last<.25)return;this.last=t;this.silent=false;
  const l=this.c.listener;setPoint(l,listener,t);
  const f=listener.forward,u=listener.up;
  if(l.forwardX){l.forwardX.setTargetAtTime(f.x,t,.045);l.forwardY.setTargetAtTime(f.y,t,.045);l.forwardZ.setTargetAtTime(f.z,t,.045);l.upX.setTargetAtTime(u.x,t,.045);l.upY.setTargetAtTime(u.y,t,.045);l.upZ.setTargetAtTime(u.z,t,.045);}
  else l.setOrientation(f.x,f.y,f.z,u.x,u.y,u.z);
  const emitters=this.field.emitters(listener),activity=seasonalBiomeMix(hour,month);this.diagnostics.active=0;
  for(const v of this.voices){
   const e=emitters.find(s=>s.kind===v.kind);
   if(!e){v.gain.gain.setTargetAtTime(0,t,.08);v.id='';continue;}
   if(v.id!==e.id){v.gain.gain.cancelScheduledValues(t);v.gain.gain.setValueAtTime(0,t);v.id=e.id;}
   const d=Math.hypot(e.x-listener.x,e.y-listener.y,e.z-listener.z);
   const target=spatialVoiceTargets(v.kind,d,this.field.occlusion(listener,e),activity[v.kind],volume,birds);
   setPoint(v.panner,e,t);v.filter.frequency.setTargetAtTime(target.cutoff,t,.1);v.gain.gain.setTargetAtTime(target.gain,t,.12);
   if(target.gain>.001)this.diagnostics.active++;
  }
 }
 silence(){
  if(this.disposed||this.silent)return;this.silent=true;const t=this.c.currentTime;this.last=-Infinity;this.diagnostics.active=0;
  for(const v of this.voices){v.gain.gain.cancelScheduledValues(t);v.gain.gain.setValueAtTime(0,t);v.id='';}
 }
 dispose(){
  if(this.disposed)return;this.silence();this.disposed=true;
  for(const v of this.voices){try{v.source.stop();}catch{}v.source.disconnect();v.filter.disconnect();v.panner.disconnect();v.gain.disconnect();}
  this.voices=[];this.output.disconnect();
 }
}
