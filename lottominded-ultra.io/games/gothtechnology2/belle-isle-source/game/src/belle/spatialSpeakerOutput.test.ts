import test from 'node:test';
import assert from 'node:assert/strict';
import {SpatialSpeakerOutput,createSpeakerCheckBuffer,negotiateDestination} from './spatialSpeakerOutput.ts';
class Param{
 value=0;
 cancelScheduledValues(_t:number){}
 setValueAtTime(v:number,_t:number){this.value=v;}
 setTargetAtTime(v:number,_t:number,_tau:number){this.value=v;}
}
class Node{
 links:{node:Node;output:number;input:number}[]=[];
 connect(node:Node,output=0,input=0){this.links.push({node,output,input});return node;}
 disconnect(node?:Node){this.links=node?this.links.filter(x=>x.node!==node):[];}
}
class Gain extends Node{gain=new Param();}
class Destination extends Node{
 maxChannelCount=8;rejectSurround=false;private count=2;channelInterpretation='speakers';
 get channelCount(){return this.count;}
 set channelCount(n:number){if(n>this.maxChannelCount||n===8&&this.rejectSurround)throw Error('channel count rejected');this.count=n;}
}
function fixture(){
 const destination=new Destination(),gains:Gain[]=[],mergers:Node[]=[];
 const c={currentTime:0,sampleRate:8000,destination,createGain(){const g=new Gain();gains.push(g);return g;},createChannelMerger(n:number){assert.equal(n,8);const g=new Node();mergers.push(g);return g;},createBuffer(channels:number,length:number,_rate:number){const data=Array.from({length:channels},()=>new Float32Array(length));return {getChannelData:(ch:number)=>data[ch],numberOfChannels:channels,length};}};
 const stereo=new Gain(),capture=new Node(),input=new Node();stereo.connect(destination);stereo.connect(capture);
 const output=new SpatialSpeakerOutput(c as unknown as AudioContext,stereo as unknown as GainNode);
 const listener={x:0,y:0,z:0,forward:{x:0,y:0,z:-1},up:{x:0,y:1,z:0}};
 const route=(x:number,z:number)=>output.route('bird',input as unknown as AudioNode,.2,listener,{x,y:0,z});
 return {c,destination,gains,mergers,stereo,capture,input,output,route};
}
test('discrete routing directs mono source into exact channel inputs while preserving stereo capture',()=>{
 const f=fixture();f.output.configure('surround');assert.equal(f.destination.channelCount,8);assert.equal(f.destination.channelInterpretation,'discrete');assert.equal(f.output.status.effective,'surround');
 assert.deepEqual(f.stereo.links.map(x=>x.node),[f.capture]);f.route(1,0);
 assert.equal(f.input.links.length,8);assert.deepEqual(f.gains.map(g=>g.links[0].input),[0,1,2,3,4,5,6,7]);assert.ok(Math.abs(f.gains[7].gain.value-.2)<1e-10);assert.equal(f.gains[3].gain.value,0);
 f.route(0,-1);assert.equal(f.gains.length,8);assert.ok(Math.abs(f.gains[2].gain.value-.2)<1e-10);
 f.output.silence();assert.ok(f.gains.every(g=>g.gain.value===0));f.output.dispose();assert.equal(f.input.links.length,0);
 assert.equal(f.stereo.links.filter(x=>x.node===f.destination).length,1);assert.equal(f.stereo.links.filter(x=>x.node===f.capture).length,1);
});
test('hardware removal falls back and reconnecting hardware restores requested surround',()=>{
 const f=fixture();f.output.configure('surround');f.route(1,0);f.destination.maxChannelCount=2;
 assert.equal(f.output.refresh(),true);assert.equal(f.output.status.requested,'surround');assert.equal(f.output.status.effective,'stereo');assert.equal(f.destination.channelCount,2);assert.equal(f.input.links.length,0);
 f.destination.maxChannelCount=8;assert.equal(f.output.refresh(),true);assert.equal(f.output.status.effective,'surround');f.route(1,0);assert.equal(f.input.links.length,8);
 f.output.configure('stereo');assert.equal(f.input.links.length,0);assert.equal(f.stereo.links.filter(x=>x.node===f.destination).length,1);
});
test('rejected eight-channel negotiation leaves usable stereo and no repeated failed allocation',()=>{
 const f=fixture();f.destination.rejectSurround=true;f.output.configure('surround');assert.equal(f.output.status.effective,'stereo');assert.equal(f.destination.channelCount,2);assert.equal(f.mergers.length,0);
 f.output.refresh();f.route(1,0);assert.equal(f.gains.length,0);assert.equal(f.stereo.links.filter(x=>x.node===f.destination).length,1);
 f.destination.rejectSurround=false;f.output.configure('surround');assert.equal(f.output.status.effective,'surround');f.output.dispose();
});
test('speaker check is quiet and exclusive to each numbered slot, including LFE',()=>{
 const f=fixture(),buffer=createSpeakerCheckBuffer(f.c as unknown as BaseAudioContext,8);assert.equal(buffer.numberOfChannels,8);
 const slot=.60*f.c.sampleRate;
 for(let ch=0;ch<8;ch++){const samples=buffer.getChannelData(ch);let peak=0;
  for(let i=0;i<samples.length;i++){const v=samples[i];if(i<ch*slot||i>=(ch+1)*slot)assert.equal(v,0);peak=Math.max(peak,Math.abs(v));}
  assert.ok(peak>.04&&peak<=.055001);
 }
 f.destination.maxChannelCount=1;assert.equal(negotiateDestination(f.destination as unknown as AudioDestinationNode,'surround'),1);assert.equal(f.destination.channelCount,1);
 assert.throws(()=>createSpeakerCheckBuffer(f.c as unknown as BaseAudioContext,6));
});
