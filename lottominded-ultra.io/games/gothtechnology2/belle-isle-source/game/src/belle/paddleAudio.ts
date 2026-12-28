import type {PaddlePhysics} from './paddlePhysics.ts';
import type {PaddleFishingSession} from './paddleFishing.ts';

const clip=new URL('./assets/paddle-splash.mp3',import.meta.url).href;

/** This graph belongs to a single paddle outing. No decoder or running
 * nodes are needed at boot, on shore, or in any of the other vehicles. */
function createGraph(c:AudioContext){
 const bus=c.createGain(),wash=c.createGain(),motor=c.createGain();
 bus.gain.value=wash.gain.value=motor.gain.value=0;
 bus.connect(c.destination);
 const noise=c.createBuffer(1,Math.ceil(c.sampleRate*2.5),c.sampleRate);
 const data=noise.getChannelData(0);
 for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1;
 const water=c.createBufferSource(),filter=c.createBiquadFilter();
 water.buffer=noise;water.loop=true;filter.type='bandpass';filter.Q.value=.58;
 water.connect(filter).connect(wash).connect(bus);water.start();
 const shaft=c.createOscillator(),whine=c.createOscillator(),harmonic=c.createGain();
 harmonic.gain.value=.19;
 shaft.connect(motor).connect(bus);whine.connect(harmonic).connect(motor);
 shaft.start();whine.start();
 return {c,bus,wash,motor,filter,shaft,whine,water,noise};
}
export class PaddleAudio{
 private graph?:ReturnType<typeof createGraph>;
 private sample?:AudioBuffer;
 private phase='';
 private surge=false;
 private clickAt=0;
 private lastTwitch=0;
 private live=false;
 constructor(private level:()=>number){}
 private unlock=()=>{
  if(!this.live||!this.level())return;
  try{
   if(!this.graph){
    const Ctor=window.AudioContext??(window as unknown as {webkitAudioContext:typeof AudioContext}).webkitAudioContext;
    if(!Ctor)return;
    const c=new Ctor();
    this.graph=createGraph(c);
    if(!this.sample)void fetch(clip).then(r=>r.arrayBuffer()).then(b=>c.decodeAudioData(b)).then(sample=>{this.sample=sample;}).catch(()=>{});
   }
   if(this.graph.c.state!=='running')void this.graph.c.resume().catch(()=>{});
  }catch{/* A blocked audio device must never block the ride. */}
 };
 enable(){this.unlock();}
 start(){
  if(typeof window==='undefined')return;
  this.live=true;this.unlock();
  window.addEventListener('pointerdown',this.unlock,true);
  window.addEventListener('keydown',this.unlock,true);
  window.addEventListener('blur',this.silence);
  document.addEventListener('visibilitychange',this.silence);
 }
 silence=()=>{
  if(!this.graph)return;
  const {c,bus}=this.graph;
  bus.gain.cancelScheduledValues(c.currentTime);bus.gain.setValueAtTime(0,c.currentTime);
 };
 stop(){
  if(!this.live)return;
  this.live=false;this.silence();
  window.removeEventListener('pointerdown',this.unlock,true);
  window.removeEventListener('keydown',this.unlock,true);
  window.removeEventListener('blur',this.silence);
  document.removeEventListener('visibilitychange',this.silence);
  const g=this.graph;
  if(g){g.shaft.stop();g.whine.stop();g.water.stop();void g.c.close().catch(()=>{});}
  this.graph=undefined;this.clickAt=this.lastTwitch=0;this.surge=false;this.phase='';
 }
 private hit(hz:number,length:number,volume:number,pan=0,splash=false,soft=false){
  const g=this.graph;if(!g)return;
  const {c,bus,noise}=g,t=c.currentTime;
  const source=c.createBufferSource(),gain=c.createGain(),filter=c.createBiquadFilter(),stereo=c.createStereoPanner();
  source.buffer=splash&&this.sample?this.sample:noise;
  source.playbackRate.value=.91+Math.random()*.18;
  stereo.pan.value=pan;
  filter.type=splash?'lowpass':'bandpass';filter.Q.value=splash?.5:3.5;
  filter.frequency.setValueAtTime(hz,t);
  filter.frequency.exponentialRampToValueAtTime(hz*.42,t+length);
  gain.gain.setValueAtTime(0,t);gain.gain.linearRampToValueAtTime(volume,t+.004);
  gain.gain.exponentialRampToValueAtTime(.0001,t+length);
  source.connect(filter).connect(gain).connect(stereo).connect(bus);
  source.start(t,soft?1.03:0);source.stop(t+length+.01);
 }
 update(sim:PaddlePhysics,entry:boolean,side:number,s?:PaddleFishingSession,reel=false){
  const g=this.graph;if(!g)return;
  const {c,bus,shaft,motor,whine,wash,filter}=g,t=c.currentTime;
  const volume=document.hidden||!document.hasFocus()?0:this.level();
  if(!volume){this.silence();return;}
  const speed=Math.min(1,sim.waterSpeed/5.65),rpm=Math.abs(sim.motorEffort);
  bus.gain.setTargetAtTime(volume,t,.025);
  wash.gain.setTargetAtTime(speed*(.125+.022*Math.sin(4.3*t)+.015*Math.sin(9*t)),t,.08);
  filter.frequency.setTargetAtTime(360+speed*1570,t,.08);
  motor.gain.setTargetAtTime(.052*rpm,t,.08);
  shaft.frequency.setTargetAtTime(53+rpm*93,t,.06);whine.frequency.setTargetAtTime(204+rpm*359,t,.06);
  if(entry)this.hit(7600,1.14,.93,side*.57,true,side<0);
  const phase=s?.phase??'';
  if(this.phase!==phase){
   if(phase==='casting')this.hit(4200,.53,.23,.25);
   if(phase==='waiting')this.hit(5400,.75,.52,0,true,true);
   if(phase==='bite'||phase==='caught')this.hit(8250,1.22,1.35,0,true);
   if(phase==='reeling')this.hit(2600,.21,.54);
   if(phase==='lost')this.hit(5100,.19,.36);
   this.phase=phase;
  }
  if(s?.running&&!this.surge)this.hit(5200,1.25,1.23,.21,true);
  this.surge=!!s?.running;
  if(s&&s.twitchCount!==this.lastTwitch&&s.twitchCount)this.hit(3300,.2,.35);
  this.lastTwitch=s?.twitchCount??0;
  if(s&&phase==='reeling'&&(reel||s.running)&&t>=this.clickAt){
   this.hit(1350+3050*s.tension,.041,.2,.23);
   this.clickAt=t+(s.running?.055:.106);
  }
 }
}
