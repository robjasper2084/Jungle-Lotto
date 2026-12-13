import {VehicleLoop} from './vehicleSamples.ts';
import type {HydraulicSoundFrame} from './cadillacHydraulics.ts';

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
    const now=this.c.currentTime;
    if(!volume){this.silence();return;}
    if(volume!==this.volume){
      this.output.gain.setValueAtTime(volume,now);
      this.volume=volume;
    }
    const power=Math.max(0,frame.pressure),release=Math.max(0,-frame.pressure);
    if(!this.active&&!power&&!release)return;
    this.active=!!frame.pressure;
    this.pump.update(.31*power,.82+power*.28);
    this.release.update(.35*release,.95+release*.12);
    const hz=power?132+power*60:107;
    this.motor.frequency.setTargetAtTime(hz,now,power?.032:.065);
    this.whine.frequency.setTargetAtTime(6.97*hz+31,now,.032);
    this.valve.frequency.setTargetAtTime(release?1680+release*1250:1420+power*910,now,.025);
    const envelope=(gain:GainNode,target:number,decay:number)=>{
      gain.gain.cancelScheduledValues(now);
      gain.gain.setTargetAtTime(target,now,target?.016:decay);
      // A stalled animation frame must never leave a motor running indefinitely.
      if(target)gain.gain.setTargetAtTime(0,now+.17,.04);
    };
    envelope(this.motorGain,power?.079+.075*power:0,.042);
    envelope(this.whineGain,power?.021+power*.052:0,.027);
    envelope(this.hiss,power*.152+release*.24,.053);
  }
  silence(){
    this.pump.silence();this.release.silence();
    const now=this.c.currentTime;
    this.output.gain.setValueAtTime(0,now);this.volume=0;this.active=false;
    for(const node of [this.hiss,this.motorGain,this.whineGain]){
      node.gain.cancelScheduledValues(now);node.gain.setValueAtTime(0,now);
    }
  }
  dispose(){
    this.pump.dispose();this.release.dispose();
    this.silence();
    for(const source of [this.motor,this.whine,this.noise]){source.stop();source.disconnect();}
    this.output.disconnect();
  }
}
