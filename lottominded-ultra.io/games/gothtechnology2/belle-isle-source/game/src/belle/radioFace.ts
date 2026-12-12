import type {Signal,Track} from './detroitRadio.ts';

const identities:Record<string,string>={
 cadillac:'Fleetwood','hydraulic-cadillac':'Lowrider',chrysler:'300C',car:'Motor City',
 hoverbike:'Hoverbike',jetson:'Jetson ONE',red:'Z · 21',silver:'Explorer',boat:'Marine',hydroplane:'Hydrofest',
};

// The station readout is the disclosure control, including in compact touch layouts.
// Sample the existing audio graph only while playing. No additional animation loop.
export class RadioFace{
 readonly summary=document.createElement('summary');
 private name=document.createElement('span');
 private line=document.createElement('span');
 private state=document.createElement('span');
 private bars:HTMLElement[]=[];
 readonly levels=new Uint8Array(7);
 private bins=new Uint8Array(128);
 private analyser?:AnalyserNode;
 private motion=window.matchMedia('(prefers-reduced-motion: reduce)');
 private next=0;
 private vehicle='';
 private root:HTMLElement;
 constructor(root:HTMLElement){
  this.root=root;
  this.summary.title='Open radio presets and volume';
  const heading=document.createElement('span'),meter=document.createElement('span');
  heading.className='receiver-id';this.line.className='receiver-station';
  this.state.className='receiver-signal';meter.className='receiver-meter';meter.ariaHidden='true';
  heading.append('RADIO',this.name,this.state);
  for(let i=0;i<7;i++){
   const bar=document.createElement('i');this.bars.push(bar);meter.append(bar);
  }
  this.summary.append(heading,this.line,meter);
 }
 connect(context:AudioContext,gain:GainNode){
  this.analyser=context.createAnalyser();this.analyser.fftSize=256;
  this.analyser.smoothingTimeConstant=.64;this.analyser.maxDecibels=-25;
  gain.connect(this.analyser);
 }
 sync(track:Track,signal:Signal){
  this.line.textContent=track.name;
  this.state.textContent=signal==='Ready'?'':signal==='Playing'?'On':signal==='Signal lost'?'Lost':signal==='Press Play'?'Play':signal==='File unavailable'?'Error':signal;
  this.root.dataset.signal=signal;
  this.summary.setAttribute('aria-label','Radio · '+track.name+' · '+signal+' · Presets and volume');
  if(signal!=='Live'&&signal!=='Playing')for(const bar of this.bars)bar.style.transform='';
 }
 update(vehicle:string,playing:boolean){
  if(vehicle!==this.vehicle){
   this.vehicle=vehicle;this.root.dataset.receiver=vehicle;
   this.name.textContent=identities[vehicle]??'Detroit';
  }
  if(!playing||!this.analyser||this.motion.matches||this.root.hidden){
   if(this.levels.some(Boolean))this.levels.fill(0);
   return;
  }
  const now=performance.now();if(now<this.next)return;this.next=now+80;
  this.analyser.getByteFrequencyData(this.bins);
  let start=0;
  for(let i=0;i<this.bars.length;i++){
   const end=1<<i;let peak=0;
   for(;start<end;start++)peak=Math.max(peak,this.bins[start]);
   this.levels[i]=peak;
   this.bars[i].style.transform='scaleY('+(.12+.88*peak/255).toFixed(2)+')';
  }
 }
 dispose(){this.analyser?.disconnect();}
}
