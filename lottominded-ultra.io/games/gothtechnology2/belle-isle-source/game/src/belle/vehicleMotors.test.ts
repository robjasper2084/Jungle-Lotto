import assert from 'node:assert/strict';
import test from 'node:test';
import {CarController} from './carController.ts';
import {CarEngine,type CarSound} from './vehicleSamples.ts';
import {HoverAudio} from './hoverAudio.ts';

function mixer(){
 const param=()=>({
  value:0,
  setTargetAtTime(value:number,time:number){if(time===0)this.value=value;},
  setValueAtTime(value:number){this.value=value;},cancelScheduledValues(){}
 });
 const node=()=>({connect(){},disconnect(){},gain:param(),frequency:param(),Q:param(),threshold:param(),ratio:param()});
 const voice=()=>({
  ...node(),playbackRate:param(),loopStart:0,offset:-1,stopped:false,
  start(_time=0,offset=0){this.offset=offset;},stop(){this.stopped=true;}
 });
 const sources:ReturnType<typeof voice>[]=[],gains:ReturnType<typeof node>[]=[];
 const output={...node(),curve:new Float32Array(0),disconnected:false,disconnect(){this.disconnected=true;}};
 const context={
  createWaveShaper:()=>output,
  currentTime:0,sampleRate:128,resume:async()=>{},destination:{},
  createBuffer:()=>({getChannelData:()=>new Float32Array(256)}),
  createGain(){const g=node();gains.push(g);return g;},
  createBufferSource(){const v=voice();sources.push(v);return v;},
  createBiquadFilter:node,createDynamicsCompressor:node,
  decodeAudioData:async()=>({duration:5.75})
 } as unknown as AudioContext;
 return {sources,gains,context,output};
}
const frame=()=>new Promise(resolve=>setTimeout(resolve,0));
const audio=async()=>new Response(new Uint8Array([1]));

test('V8 cranks only on ignition, keeps the starter out of the idle loop and responds to shifts and throttle',async t=>{
 t.mock.method(globalThis,'fetch',audio);
 const {context,sources}=mixer(),motor=new CarEngine();
 const car={cadillac:true,engine:true,speed:0,throttle:0,signal:0,ignition:Symbol()};
 const drive=(volume=.7)=>motor.update(context,car,volume);
 drive();await frame();drive();
 assert.equal(sources[0].offset,0);
 assert.equal(sources[0].loopStart,1.25);
 assert.equal(sources[0].playbackRate.value,1);
 car.speed=8;car.throttle=1;drive();
 const first=sources[0].playbackRate.value;
 car.speed=9.2;drive();
 assert.ok(sources[0].playbackRate.value<first);
 const pull=sources[0].playbackRate.value;
 car.throttle=0;drive();assert.ok(sources[0].playbackRate.value<pull);
 car.speed=0;drive(0);drive();await frame();
 assert.ok(sources[0].stopped);assert.equal(sources[1].offset,1.25);
 motor.update(context,undefined,.7);drive();await frame();
 assert.equal(sources[2].offset,1.25);
 car.engine=false;drive();car.engine=true;drive();await frame();
 assert.equal(sources[3].offset,0);
 car.ignition=Symbol();drive();await frame();
 assert.equal(sources[4].offset,0);
 car.cadillac=false;drive();await frame();drive();
 assert.equal(sources[5].loopStart,0);
 assert.equal(sources[5].playbackRate.value,.68);
 motor.dispose();
});

test('Jetson follows its actual shafts, bike follows thrust, switching stops the previous sound and Jasper ducks both',async t=>{
 t.mock.method(globalThis,'fetch',audio);
 const {context,sources,gains}=mixer();
 const saved=['localStorage','AudioContext'].map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)] as const);
 try{
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:()=>null}});
  Object.defineProperty(globalThis,'AudioContext',{configurable:true,value:function(){return context;}});
  const flight=new HoverAudio();await flight.unlock();
  const bike=(power:number)=>flight.update(power,0,0,false,true,false,true);
  bike(1);assert.equal(sources[0].playbackRate.value,1);
  bike(1.5);assert.ok(sources[0].playbackRate.value>1);
  const fans=(rpm:number)=>flight.update(1,0,0,false,true,false,true,true,rpm);
  fans(0);assert.ok(sources[0].stopped);assert.equal(gains[1].gain.value,0);
  const jet=sources.at(-1)!;
  fans(1398);assert.equal(jet.playbackRate.value,1);
  fans(2300);assert.ok(jet.playbackRate.value>1.6);
  fans(1398);const hover=gains[1].gain.value;
  flight.introduce();await frame();fans(1398);
  assert.ok(gains[1].gain.value>0&&gains[1].gain.value<hover);
  bike(1);assert.ok(jet.stopped);assert.ok(gains[1].gain.value<hover);
  flight.silence();assert.equal(gains[0].gain.value,0);
 }finally{
  for(const [key,descriptor] of saved){
   if(descriptor)Object.defineProperty(globalThis,key,descriptor);
   else Reflect.deleteProperty(globalThis,key);
  }
 }
});

test('300S cranks once, blends load, shifts with hysteresis and releases both loops',async t=>{
 const requests:string[]=[];
 t.mock.method(globalThis,'fetch',async(url:string)=>{requests.push(url);return audio();});
 const {context,sources,gains}=mixer(),motor=new CarEngine();
 const car:CarSound={cadillac:false,chrysler:true,engine:true,speed:0,throttle:0,signal:0,gear:'D',ignition:Symbol()};
 const drive=(volume=.7)=>motor.update(context,car,volume);
 drive();await frame();drive();
 assert.deepEqual(requests.map(r=>r.split('/').at(-1)),['chrysler-idle.mp3','chrysler-pull.mp3']);
 const [idle,pull]=sources;
 assert.equal(idle.offset,0);assert.equal(idle.loopStart,1.6);
 assert.equal(pull.loopStart,0);assert.equal(idle.playbackRate.value,1);
 car.speed=10;car.throttle=1;drive();
 const first=pull.playbackRate.value;
 car.speed=10.5;drive();const second=pull.playbackRate.value;
 assert.ok(second<first*.8);
 car.speed=10;drive();assert.ok(pull.playbackRate.value<first*.8);
 car.throttle=0;drive();assert.ok(pull.playbackRate.value<second);
 car.gear='N';drive();assert.equal(idle.playbackRate.value,1);
 car.throttle=1;drive();assert.ok(pull.playbackRate.value>1.5);
 car.gear='R';car.speed=-5;drive();assert.ok(pull.playbackRate.value<1);
 assert.equal(sources.length,2);
 motor.silence();assert.ok(gains.every(g=>g.gain.value===0));
 car.speed=0;drive(0);assert.ok(idle.stopped&&pull.stopped);
 drive();await frame();assert.equal(sources[2].offset,1.6);
 motor.update(context,undefined,.7);drive();await frame();
 assert.equal(sources[4].offset,1.6);
 car.engine=false;drive();car.engine=true;drive();await frame();
 assert.equal(sources[6].offset,0);
 car.chrysler=false;car.cadillac=true;drive();await frame();
 assert.ok(sources[6].stopped&&sources[7].stopped);
 assert.equal(sources[8].loopStart,1.25);
 motor.dispose();
});

test('300S boosts idle and loaded exhaust, bounds peaks and respects the effects slider',async t=>{
 t.mock.method(globalThis,'fetch',audio);
 const {context,gains,output}=mixer(),motor=new CarEngine();
 const car:CarSound={cadillac:false,chrysler:true,engine:true,speed:0,throttle:0,signal:0,gear:'D'};
 const drive=(volume:number)=>motor.update(context,car,volume);
 drive(1);await frame();drive(1);
 const [idle,pull]=gains;
 assert.equal(idle.gain.value,1.35);assert.equal(pull.gain.value,0);
 car.speed=8;car.throttle=1;drive(1);
 assert.equal(pull.gain.value,1.54);assert.ok(idle.gain.value>0);
 drive(.5);assert.equal(pull.gain.value,.77);
 const curve=output.curve,mid=(curve.length-1)/2;
 assert.ok(curve.length>1);
 for(let i=0;i<curve.length;i++){
  assert.ok(Math.abs(curve[i])<=.75);
  if(i>0)assert.ok(curve[i]>=curve[i-1]);
  if(Math.abs(i-mid)<=mid/2)assert.equal(curve[i],(i-mid)/mid);
 }
 drive(0);assert.ok(output.disconnected);
});

test('300S engine load follows automatic reverse and cruise even without pedal input',()=>{
 const sim=new CarController({height:()=>0,land:()=>true,obstructed:()=>false,
  bridge:()=>({active:false,t:0,side:0}),raycastObstacle:()=>null},{x:0,z:0,heading:0});
 sim.engine=true;sim.selectGear('D');
 const input={gas:0,brake:1,steer:0,handbrake:false};
 for(let i=0;i<20;i++)sim.advance(1/30,input);
 assert.equal(sim.gear,'R');assert.equal(sim.engineLoad,1);
 sim.reset(0,0,0);sim.selectGear('D');sim.pose.speed=8;sim.toggleCruise();
 sim.advance(1/30,{...input,brake:0});
 assert.ok(sim.engineLoad>0&&sim.engineLoad<.2);
 sim.toggleEngine();sim.advance(1/30,{...input,brake:0});
 assert.equal(sim.engineLoad,0);
});
