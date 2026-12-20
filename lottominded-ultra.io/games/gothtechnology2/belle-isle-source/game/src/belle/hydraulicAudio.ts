import {VehicleLoop} from './vehicleSamples.ts';
import type {HydraulicSoundFrame} from './cadillacHydraulics.ts';

const unit=(value:number)=>Number.isFinite(value)?Math.min(1,Math.max(0,value)):0;
function envelope(gain:GainNode,target:number,now:number,decay:number){
  gain.gain.cancelScheduledValues(now);
  gain.gain.setTargetAtTime(target,now,target?.016:decay);
  // A stalled animation frame must never leave a motor running indefinitely.
  if(target)gain.gain.setTargetAtTime(0,now+.17,.04);
}
function pulse(node:GainNode,level:number,now:number,decay:number){
  node.gain.cancelScheduledValues(now);
  node.gain.setTargetAtTime(level,now,.002);
  node.gain.setTargetAtTime(0,now+.009,decay);
}

// The red car reports actual pump flow, return flow and tire contact.
// Drive both resonances from the existing noise bed. No per-hop audio sources.
class RamResonance {
  private readonly body:GainNode;
  private readonly spring:GainNode;
  private readonly surge:GainNode;
  private pumping=false;
  private dumping=false;
  private landingActive=false;
  private contactTime=-Infinity;
  constructor(c:BaseAudioContext,noise:AudioBufferSourceNode,valve:BiquadFilterNode,output:GainNode){
    const tap=(source:AudioNode)=>{
      const gain=c.createGain();gain.gain.value=0;
      source.connect(gain);gain.connect(output);return gain;
    };
    const mode=(type:BiquadFilterType,hz:number,q:number)=>{
      const filter=c.createBiquadFilter();
      filter.type=type;filter.frequency.value=hz;filter.Q.value=q;
      noise.connect(filter);return tap(filter);
    };
    this.body=mode('lowpass',112,13);
    this.spring=mode('bandpass',1620,8);
    this.surge=tap(valve);
  }
  update(now:number,flow:number,dump:number,landing:number){
    // The contactor closes as the pump starts moving fluid.
    if(!this.pumping&&flow>.06){
      this.pumping=true;
      pulse(this.spring,1.58,now,.012);
    }else if(this.pumping&&flow<.02){
      this.pumping=false;
      pulse(this.spring,1.05,now,.012);
    }
    // Hysteresis avoids re-triggering a surge as the valve trickles shut.
    if(!this.dumping&&dump>.08){
      this.dumping=true;
      pulse(this.surge,.07+.13*dump,now,.019);
    }else if(dump<.02)this.dumping=false;
    if(!this.landingActive&&landing>0){
      this.contactTime=now;
      // Tire strike, then a pair of short metal knocks as the ram settles.
      pulse(this.body,1.72*landing,now,.036);
      pulse(this.spring,1.72*landing,now+.019,.016);
      pulse(this.spring,1.27*landing,now+.088,.021);
    }
    this.landingActive=landing>0;
    return now-this.contactTime<.23 ? .24 : 1;
  }
  silence(now:number){
    this.pumping=this.dumping=this.landingActive=false;
    this.contactTime=-Infinity;
    for(const gain of [this.body,this.spring,this.surge]){
      gain.gain.cancelScheduledValues(now);gain.gain.setValueAtTime(0,now);
    }
  }
}

/** One shared Web Audio clock for pump spooling and valve release.
 * The mixer is created only for an audible hydraulic car. */
export class HydraulicAudio {
  private pump:VehicleLoop;
  private release:VehicleLoop;
  private readonly output:GainNode;
  private readonly motor:OscillatorNode;
  private readonly motorGain:GainNode;
  private readonly whine:OscillatorNode;
  private readonly whineGain:GainNode;
  private readonly noise:AudioBufferSourceNode;
  private readonly valve:BiquadFilterNode;
  private readonly hiss:GainNode;
  private active=false;
  private disposed=false;
  private resonance?:RamResonance;
  private volume=0;
  private readonly c:BaseAudioContext;
  constructor(c:BaseAudioContext){
    this.c=c;
    this.output=c.createGain();this.output.gain.value=0;this.output.connect(c.destination);
    this.pump=new VehicleLoop(c,new URL('./audio/pump.mp3',import.meta.url).href,this.output);
    this.release=new VehicleLoop(c,new URL('./audio/valve.mp3',import.meta.url).href,this.output);
    const gain=()=>{const g=c.createGain();g.gain.value=0;g.connect(this.output);return g;};
    this.motorGain=gain();this.whineGain=gain();this.hiss=gain();
    this.motor=c.createOscillator();this.motor.frequency.value=96;
    const harmonics=new Float32Array([0,1,.43,.27,.18,.43,.21,.08,.18,.26,.22,.13,.07,.12]);
    this.motor.setPeriodicWave(c.createPeriodicWave(new Float32Array(harmonics.length),harmonics));
    this.motor.connect(this.motorGain);this.motor.start();
    this.whine=c.createOscillator();this.whine.frequency.value=490;
    this.whine.type='triangle';this.whine.connect(this.whineGain);this.whine.start();
    this.valve=c.createBiquadFilter();this.valve.type='bandpass';this.valve.Q.value=1.25;
    const buffer=c.createBuffer(1,c.sampleRate,c.sampleRate),samples=buffer.getChannelData(0);
    let seed=429;
    for(let i=0;i<samples.length;i++){
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      samples[i]=seed/2147483648-1;
    }
    this.noise=c.createBufferSource();this.noise.buffer=buffer;this.noise.loop=true;
    this.noise.connect(this.valve);this.valve.connect(this.hiss);this.noise.start();
  }
  update(frame:HydraulicSoundFrame,volume:number){
    if(this.disposed)return;
    const now=this.c.currentTime;
    volume=unit(volume);
    if(!volume){this.silence();return;}
    if(volume!==this.volume){
      this.output.gain.setValueAtTime(volume,now);
      this.volume=volume;
    }
    const detailed=frame.flow!==undefined||frame.valve!==undefined||frame.landing!==undefined;
    const load=unit(frame.pressure);
    const flow=unit(frame.flow??load);
    let release=unit(frame.valve??-frame.pressure);
    if(detailed){
      const resonance=this.resonance??=new RamResonance(this.c,this.noise,this.valve,this.output);
      release*=resonance.update(now,flow,release,unit(frame.landing??0));
    }else if(this.resonance)this.resonance.update(now,0,0,0);
    if(!this.active&&!flow&&!release)return;
    this.active=!!(flow||release);
    // The motor spins up with flow and pulls down under load. Trapped
    // pressure at a stationary ram makes no sound. Preserve the silver mix.
    const power=detailed&&flow ? .65*flow+.35*load : flow;
    const hz=flow?(detailed?108+104*flow-27*load:132+power*60):107;
    this.pump.update((detailed ? .32 : .31)*power,detailed ? .91*hz/155 : .82+power*.28,detailed ? .046 : .09);
    this.release.update((detailed ? .15 : .35)*release,.95+release*.12);
    this.motor.frequency.setTargetAtTime(hz,now,flow?.032:.065);
    this.whine.frequency.setTargetAtTime((detailed?8.25:6.97)*hz+31,now,detailed?.06:.032);
    this.valve.frequency.setTargetAtTime(release?1680+release*1250:1420+power*910,now,.025);
    envelope(this.motorGain,detailed?.063*power:power?.079+.075*power:0,now,.042);
    envelope(this.whineGain,detailed?.088*power:power?.021+power*.052:0,now,.027);
    envelope(this.hiss,detailed?power*.092+release*.17:power*.152+release*.24,now,.053);
  }
  silence(){
    this.pump.silence();this.release.silence();
    const now=this.c.currentTime;
    this.resonance?.silence(now);
    this.output.gain.setValueAtTime(0,now);this.volume=0;this.active=false;
    for(const node of [this.hiss,this.motorGain,this.whineGain]){
      node.gain.cancelScheduledValues(now);node.gain.setValueAtTime(0,now);
    }
  }
  dispose(){
    if(this.disposed)return;
    this.disposed=true;
    this.pump.dispose();this.release.dispose();
    this.silence();
    for(const source of [this.motor,this.whine,this.noise]){source.stop();source.disconnect();}
    this.valve.disconnect();this.output.disconnect();
  }
}
