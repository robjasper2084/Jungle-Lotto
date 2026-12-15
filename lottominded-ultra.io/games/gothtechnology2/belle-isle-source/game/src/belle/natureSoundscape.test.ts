import {test} from 'node:test';
import assert from 'node:assert/strict';
import {birdActivity,natureShouldPlay,shoreSoundLevel} from './natureSoundscape.ts';
import {NatureAudio} from './natureAudio.ts';

test('sub cabins and dives mute recorded and generated birds even during preview and delayed decoding',async t=>{
 class Param{
  value=0;cuts=0;
  cancelScheduledValues(){this.cuts++;}
  setValueAtTime(value:number){this.value=value;}
  setTargetAtTime(value:number){this.value=value;}
  linearRampToValueAtTime(){} exponentialRampToValueAtTime(){}
 }
 class AudioNodeStub{
  gain=new Param();frequency=new Param();Q=new Param();pan=new Param();playbackRate=new Param();
  connect(next:AudioNodeStub){return next;}
  disconnect(){} start(){} stop(){}
 }
 let calls=0,tick=()=>{},decode!:()=>void;
 const gains:Param[]=[];
 class Context{
  state='running';currentTime=1;sampleRate=8000;destination=new AudioNodeStub();
  createGain(){const n=new AudioNodeStub();gains.push(n.gain);return n;}
  createBuffer(){return {getChannelData:()=>new Float32Array(32)};}
  createOscillator(){calls++;return new AudioNodeStub();}
  createBufferSource(){return new AudioNodeStub();}
  createBiquadFilter(){return new AudioNodeStub();}
  createStereoPanner(){return new AudioNodeStub();}
  decodeAudioData(){return new Promise<void>(resolve=>{decode=resolve;});}
  async resume(){} async close(){}
 }
 const c=new Context();
 const globals={
  document:Object.assign(new EventTarget(),{hidden:false,hasFocus:()=>true}),
  window:Object.assign(new EventTarget(),{AudioContext:class{constructor(){return c;}}}),
  localStorage:{getItem:()=>null,setItem:()=>{}},
  setInterval:(callback:()=>void)=>{tick=callback;},
  fetch:async (url:string)=>({ok:url.endsWith('park-birdsong.mp3'),arrayBuffer:async()=>new ArrayBuffer(1)})
 };
 for(const [key,value] of Object.entries(globals)){
  const old=Object.getOwnPropertyDescriptor(globalThis,key);
  Object.defineProperty(globalThis,key,{configurable:true,value});
  t.after(()=>{if(old)Object.defineProperty(globalThis,key,old);else Reflect.deleteProperty(globalThis,key);});
 }
 const audio=new NatureAudio([],()=>{},[[[0,0],[100,0]]]);
 try{
  audio.unlock();audio.update(10,0,false,true,8);
  await new Promise(resolve=>setImmediate(resolve));
  const [wind,water,birds]=gains;
  tick();assert(calls>=2);assert(birds.value>0);
  const before=calls;
  audio.update(10,0,false,true,8,true);
  assert.equal(birds.value,0);assert.equal(birds.cuts,1);
  c.currentTime+=10;tick();assert.equal(calls,before);
  audio.configure(true,.5,.6);audio.preview();decode();
  await new Promise(resolve=>setImmediate(resolve));
  tick();assert.equal(birds.value,0);assert(water.value>0&&wind.value>0);
  audio.update(10,0,false,true,8,false);
  assert.equal(birds.value,.3);assert.equal(audio.birdVolume,.6);
  const frame={playing:true,underwater:true,signal:0,serial:1,distance:0,pan:0,x:10,z:0};
  audio.setRiverExploration({audioFrame:()=>frame});
  audio.update(10,0,false,true,8);assert.equal(birds.value,0);
  frame.underwater=false;audio.update(10,0,false,true,8);assert.equal(birds.value,.3);
 }finally{audio.dispose();}
});
test('nature audio follows explicit ride/preview and focus, mute, volume gates',()=>{
 assert.equal(natureShouldPlay(true,.6,true,true,true,false),true);
 assert.equal(natureShouldPlay(true,.6,false,true,true,false),false);
 assert.equal(natureShouldPlay(true,.6,false,true,true,true),true);
 for(const preview of [true,false]){
  assert.equal(natureShouldPlay(false,.6,true,true,true,preview),false);
  assert.equal(natureShouldPlay(true,0,true,true,true,preview),false);
  assert.equal(natureShouldPlay(true,NaN,true,true,true,preview),false);
  assert.equal(natureShouldPlay(true,.6,true,false,true,preview),false);
  assert.equal(natureShouldPlay(true,.6,true,true,false,preview),false);
 }
});
test('birdsong is strongest in the morning, quiet at night, and wraps clock',()=>{
 assert.ok(birdActivity(8)>birdActivity(12));assert.ok(birdActivity(12)>birdActivity(22)*10);
 assert.equal(birdActivity(-2),birdActivity(22));assert.equal(birdActivity(32),birdActivity(8));
 for(let hour=0;hour<24;hour+=.1)assert.ok(birdActivity(hour)>=0&&birdActivity(hour)<=1);
 assert.ok(Number.isFinite(birdActivity(NaN)));
});
test('shore water fades by actual shore distance with no sound away from water',()=>{
 const shore:[number,number][][]=[[[0,0],[100,0]]];
 assert.equal(shoreSoundLevel(shore,50,0),1);assert.equal(shoreSoundLevel(shore,50,45),0);
 assert.ok(shoreSoundLevel(shore,50,10)>shoreSoundLevel(shore,50,30));
 assert.equal(shoreSoundLevel([],0,0),0);assert.equal(shoreSoundLevel([[[0,0],[0,0]]],0,0),1);
});
