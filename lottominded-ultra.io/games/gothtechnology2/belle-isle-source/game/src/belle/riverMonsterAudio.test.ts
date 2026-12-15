import test from 'node:test';
import assert from 'node:assert/strict';
import {RiverMonsterAudio,type RiverMonsterAudioFrame} from './riverMonsterAudio.ts';

class Param{
 value=0;
 events:{value:number;time:number;tau:number}[]=[];
 setTargetAtTime(value:number,time:number,tau:number){this.value=value;this.events.push({value,time,tau});}
}
class Node{
 connections:Node[]=[];disconnects=0;
 connect(target:Node){this.connections.push(target);return target;}
 disconnect(){this.disconnects++;this.connections=[];}
}
class Gain extends Node{gain=new Param();}
class Panner extends Node{pan=new Param();}
class Filter extends Node{frequency=new Param();Q=new Param();type='';}
class Source extends Node{
 starts:number[]=[];stops=0;buffer:unknown;onended:(()=>void)|null=null;
 start(time=0){this.starts.push(time);}
 stop(){this.stops++;}
}
class Oscillator extends Source{frequency=new Param();type='';}
function fixture(state='running'){
 const gains:Gain[]=[],sources:Source[]=[],oscillators:Oscillator[]=[],panners:Panner[]=[],filters:Filter[]=[];
 const buffers:Float32Array[]=[];
 const c={sampleRate:8000,currentTime:7,state,destination:new Node(),resumeCalls:0,suspendCalls:0,closeCalls:0,
  resume(){this.resumeCalls++;return Promise.resolve();},suspend(){this.suspendCalls++;return Promise.resolve();},close(){this.closeCalls++;return Promise.resolve();},
  createGain(){const n=new Gain();gains.push(n);return n;},
  createStereoPanner(){const n=new Panner();panners.push(n);return n;},
  createBiquadFilter(){const n=new Filter();filters.push(n);return n;},
  createOscillator(){const n=new Oscillator();oscillators.push(n);return n;},
  createBufferSource(){const n=new Source();sources.push(n);return n;},
  createBuffer(channels:number,length:number,rate:number){assert.equal(channels,1);assert.equal(rate,this.sampleRate);const data=new Float32Array(length);buffers.push(data);return{getChannelData:()=>data};}
 };
 const audio=new RiverMonsterAudio(c as unknown as AudioContext);
 return{c,audio,gains,sources,oscillators,panners,filters,buffers};
}
const frame=(changes:Partial<RiverMonsterAudioFrame>={}):RiverMonsterAudioFrame=>({playing:true,underwater:true,signal:1,serial:1,distance:0,pan:0,x:0,z:0,...changes});

test('river cues cannot unlock, resume or replace the existing user-gesture audio context',()=>{
 const f=fixture('suspended');
 assert.equal(f.gains[0].gain.value,0);
 for(let i=0;i<60;i++)f.audio.update(frame(),true,1);
 assert.equal(f.gains[0].gain.value,0);assert.equal(f.sources.length,0);
 assert.equal(f.c.resumeCalls,0);assert.equal(f.c.suspendCalls,0);assert.equal(f.c.closeCalls,0);
 // NatureAudio owns the user gesture and changes the shared context state.
 f.c.state='running';f.audio.update(frame(),true,1);
 assert(f.gains[0].gain.value>0);assert.equal(f.sources.length,3);assert.equal(f.c.resumeCalls,0);
 f.audio.dispose();assert.equal(f.c.closeCalls,0);
});

test('disabled, paused, reduced-motion, above-water and absent frames silence and cancel all pending clicks',()=>{
 const cases:[string,Readonly<RiverMonsterAudioFrame>|undefined,boolean][]=[
  ['disabled',frame(),false],['paused',frame({playing:false}),true],
  // Exploration presents reduced motion through its existing silent frame contract.
  ['reduced motion',frame({playing:false,signal:0}),true],
  ['above water',frame({underwater:false}),true],['missing source',undefined,true],
  ['no creature signal',frame({signal:0}),true],['outside hearing range',frame({distance:110}),true]
 ];
 for(const [reason,next,enabled] of cases){
  const f=fixture();f.audio.update(frame(),true,.75);assert.equal(f.sources.length,3);
  f.c.currentTime+=.1;f.audio.update(next,enabled,.75);
  assert.equal(f.gains[0].gain.value,0,reason);assert(f.sources.every(n=>n.stops===1&&n.disconnects===1&&n.onended===null),reason);
  assert.equal(f.gains[0].gain.events.at(-1)?.tau,.025,reason);
  f.audio.dispose();assert(f.sources.every(n=>n.stops===1),reason+' disposal must not stop canceled clicks twice');
 }
});

test('suspending an already audible context zeros the mix and cancels its scheduled phrase',()=>{
 const f=fixture();f.audio.update(frame(),true,1);f.c.state='suspended';f.audio.update(frame(),true,1);
 assert.equal(f.gains[0].gain.value,0);assert(f.sources.every(n=>n.stops===1&&n.disconnects===1));
 f.c.state='running';f.audio.update(frame(),true,1);
 assert.equal(f.sources.length,3,'Returning to the same encounter must not replay the canceled click phrase');
 assert(f.gains[0].gain.value>0);f.audio.dispose();
});

test('one encounter schedules exactly three sub-second clicks and repeated render frames do not multiply voices',()=>{
 const f=fixture();f.audio.update(frame(),true,1);
 assert.deepEqual(f.sources.map(n=>n.starts),[[7],[7.37],[7.92]]);
 assert(f.sources.every(n=>n.buffer===f.sources[0].buffer));
 for(let i=0;i<240;i++){f.c.currentTime=7+i/120;f.audio.update(frame(),true,1);}
 assert.equal(f.sources.length,3);assert.equal(f.oscillators.length,2);assert(f.oscillators.every(n=>n.starts.length===1));
 for(const source of f.sources)source.onended?.();
 assert(f.sources.every(n=>n.disconnects===1));
 f.c.currentTime=400;f.audio.update(frame({serial:2}),true,1);assert.equal(f.sources.length,6);
 f.audio.dispose();assert(f.sources.slice(0,3).every(n=>n.stops===0),'Completed voices should have left the active set');
 assert(f.sources.slice(3).every(n=>n.stops===1&&n.disconnects===1));
});

test('distance, volume, invalid inputs and pan remain quiet, finite and bounded',()=>{
 const f=fixture();f.audio.update(frame(),true,1);const near=f.gains[0].gain.value;assert.equal(near,.045);
 f.audio.update(frame({distance:55}),true,1);assert.equal(f.gains[0].gain.value,near*.25);
 f.audio.update(frame({signal:8,pan:20}),true,8);assert.equal(f.gains[0].gain.value,near);assert.equal(f.panners[0].pan.value,.85);
 f.audio.update(frame({pan:-20}),true,.5);assert.equal(f.gains[0].gain.value,near*.5);assert.equal(f.panners[0].pan.value,-.85);
 for(const volume of [0,-1,NaN,Infinity]){f.audio.update(frame(),true,volume);assert.equal(f.gains[0].gain.value,0);}
 f.audio.update(frame({distance:NaN,pan:NaN}),true,1);assert.equal(f.gains[0].gain.value,0);assert.equal(f.panners[0].pan.value,0);
 f.audio.update(frame({signal:NaN}),true,1);assert.equal(f.gains[0].gain.value,0);
 assert(f.gains[0].gain.events.every(e=>Number.isFinite(e.value)&&e.value>=0&&e.value<=.045));
 assert.equal(f.buffers.length,1);assert.equal(f.buffers[0].length,Math.ceil(f.c.sampleRate*.11));
 assert(f.buffers[0].every(v=>Number.isFinite(v)&&Math.abs(v)<=.24));f.audio.dispose();
});

test('disposal is idempotent, releases every owned node and permanently ignores later frames',()=>{
 const f=fixture();f.audio.update(frame(),true,1);f.audio.dispose();f.audio.dispose();
 assert(f.oscillators.every(n=>n.stops===1&&n.disconnects===1));
 assert(f.sources.every(n=>n.stops===1&&n.disconnects===1&&n.onended===null));
 assert([...f.gains,...f.filters,...f.panners].every(n=>n.disconnects===1));
 const scheduled=f.sources.length,events=f.gains[0].gain.events.length;
 f.audio.update(frame({serial:99}),true,1);assert.equal(f.sources.length,scheduled);assert.equal(f.gains[0].gain.events.length,events);
 assert.equal(f.c.closeCalls,0,'The shared Nature audio context belongs to its original owner');
});
