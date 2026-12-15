import type {CarSound} from './vehicleSamples.ts';

// Excite the tire resonances with the existing road noise. Unlike a fixed
// recording, brake rub, the stop chirp and tire scrub track the two axles.
export class TireAudio {
 private rub;
 private tread;
 private squeal;
 private stop;
 private armed=false;
 private ignition?:symbol;
 private readonly context:BaseAudioContext;
 constructor(noise:AudioBufferSourceNode){
  const c=this.context=noise.context;
  const band=(q:number)=>{
   const filter=c.createBiquadFilter(),gain=c.createGain();
   filter.type='bandpass';filter.Q.value=q;gain.gain.value=0;
   noise.connect(filter);filter.connect(gain);gain.connect(c.destination);
   return {frequency:filter.frequency,gain:gain.gain};
  };
  this.rub=band(1.1);this.tread=band(7);this.squeal=band(35);this.stop=band(19);
 }
 update(car:CarSound|undefined,volume:number){
  if(!car||!volume){this.silence();return;}
  if(this.ignition!==car.ignition){this.silence();this.ignition=car.ignition;}
  const t=this.context.currentTime,speed=Math.abs(car.speed);
  const skid=car.skid??0,brake=car.braking?Math.min(1,speed/4):0;
  const pitch=car.cadillac?.87:1;
  if(speed>1.4)this.armed=true;
  if(this.armed&&speed<.18){
   this.armed=false;
   if(car.braking&&skid<.2){
    const {frequency,gain}=this.stop;
    frequency.cancelScheduledValues(t);frequency.setValueAtTime(1040*pitch,t);
    frequency.setTargetAtTime(320*pitch,t+.025,.047);
    gain.cancelScheduledValues(t);gain.setTargetAtTime(volume*1.18,t,.008);
    gain.setTargetAtTime(0,t+.058,.04);
   }
  }
  const run=(band:typeof this.rub,hz:number,level:number)=>{
   band.frequency.setTargetAtTime(hz,t,.03);
   band.gain.cancelScheduledValues(t);
   band.gain.setTargetAtTime(volume*level,t,.024);
   if(level)band.gain.setTargetAtTime(0,t+.18,.05);
  };
  // Unequal pitch fluctuations keep sustained rubber slip from sounding
  // like a steady warning tone. The heavier Cadillac scrubs lower.
  const flutter=39*Math.sin(29*t)+22*Math.sin(67*t);
  run(this.rub,480+speed*36,.21*brake+.28*skid);
  run(this.tread,(620+speed*13+flutter)*pitch,.45*skid+.09*brake);
  run(this.squeal,(1020+speed*15+220*skid-flutter)*pitch,1.24*skid+.1*brake);
 }
 silence(){
  const t=this.context.currentTime;
  for(const band of [this.rub,this.tread,this.squeal,this.stop]){
   band.gain.cancelScheduledValues(t);band.gain.setValueAtTime(0,t);
  }
  this.armed=false;
 }
}
