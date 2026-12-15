import test from 'node:test';
import assert from 'node:assert/strict';
import {SpatialNatureAudio} from './spatialNatureAudio.ts';
import type {BiomeEmitter,SpatialListener} from './spatialAudioPolicy.ts';
class Param{
 value=0;events:{kind:string;value:number;time:number}[]=[];
 setValueAtTime(value:number,time:number){this.value=value;this.events.push({kind:'set',value,time});}
 setTargetAtTime(value:number,time:number,_tau:number){this.value=value;this.events.push({kind:'target',value,time});}
 cancelScheduledValues(time:number){this.events.push({kind:'cancel',value:this.value,time});}
}
class GraphNode{
 connections:GraphNode[]=[];disconnected=false;
 connect(next:GraphNode){this.connections.push(next);return next;}
 disconnect(){this.disconnected=true;this.connections=[];}
}
class Source extends GraphNode{started=0;stopped=0;start(){this.started++;}stop(){this.stopped++;}}
class Gain extends GraphNode{gain=new Param();}
class Filter extends GraphNode{frequency=new Param();}
class Position extends GraphNode{positionX=new Param();positionY=new Param();positionZ=new Param();}
class Listener extends Position{forwardX=new Param();forwardY=new Param();forwardZ=new Param();upX=new Param();upY=new Param();upZ=new Param();}
function fixture(){
 const sources:Source[]=[],gains:Gain[]=[],panners:Position[]=[],filters:Filter[]=[];
 const c={sampleRate:8000,currentTime:0,state:'running',destination:Object.assign(new GraphNode(),{maxChannelCount:8}),listener:new Listener(),
  createChannelMerger:()=>new GraphNode(),
  createGain(){const x=new Gain();gains.push(x);return x;},createBufferSource(){const x=new Source();sources.push(x);return x;},
  createBiquadFilter(){const x=new Filter();filters.push(x);return x;},createPanner(){const x=new Position();panners.push(x);return x;},
  createBuffer(_channels:number,length:number,_rate:number){const data=new Float32Array(length);return {getChannelData:()=>data};}};
 let reads=0,rays=0;let emitters:BiomeEmitter[]=[{id:'a',kind:'birds',x:4,y:3,z:0},{id:'b',kind:'woodland',x:6,y:4,z:0},{id:'c',kind:'water',x:7,y:1,z:0},{id:'d',kind:'insects',x:2,y:1,z:0}];
 const field={emitters:()=>{reads++;return emitters;},occlusion:()=>{rays++;return .5;}};
 const audio=new SpatialNatureAudio(c as unknown as AudioContext,field);
 const pose:SpatialListener={x:0,y:2,z:0,forward:{x:0,y:0,z:-1},up:{x:0,y:1,z:0}};
 const update=(hour=7,active=true,indoors=false)=>audio.update(pose,hour,7,1,1,active,indoors);
 return {audio,c,pose,update,sources,gains,panners,filters,get reads(){return reads;},get rays(){return rays;},setEmitters(v:BiomeEmitter[]){emitters=v;}};
}
test('muting birds between habitat scans cuts stereo and surround calls but preserves water',()=>{
 const f=fixture();f.audio.configureOutput('surround');f.update();
 assert.equal(f.audio.diagnostics.outputChannels,8);
 const bird=f.gains[1].gain,channels=f.gains.slice(5,13),water=f.gains[3].gain;
 assert(bird.value>0&&channels.some(g=>g.gain.value>0)&&water.value>0);
 f.c.currentTime=.01;f.audio.update(f.pose,7,7,1,0,true,false);
 assert.equal(f.reads,1);assert.equal(bird.value,0);assert.equal(bird.events.at(-1)?.kind,'set');
 f.c.currentTime=.07;f.audio.setListener(f.pose);
 assert(channels.every(g=>g.gain.value===0));assert(water.value>0);
 f.c.currentTime=.3;f.audio.update(f.pose,7,7,1,0,true,false);
 assert.equal(bird.value,0);assert(channels.every(g=>g.gain.value===0));
 f.c.currentTime=.6;f.update();assert(bird.value>0&&channels.some(g=>g.gain.value>0));
 f.audio.dispose();
});
test('four reusable voices, listener movement independent of the four-ray search',()=>{
 const f=fixture();f.update();assert.equal(f.sources.length,4);assert.equal(f.reads,1);assert.equal(f.rays,4);
 f.c.currentTime=.02;f.pose.forward.x=1;f.audio.setListener(f.pose);assert.equal(f.c.listener.forwardX.value,0);
 f.c.currentTime=.04;f.audio.setListener(f.pose);assert.equal(f.c.listener.forwardX.value,1);
 f.c.currentTime=.10;f.update();assert.equal(f.reads,1);assert.equal(f.rays,4);
 f.c.currentTime=.26;f.update();assert.equal(f.reads,2);assert.equal(f.rays,8);
 assert.equal(f.sources.length,4);assert.equal(f.audio.diagnostics.deviceMaxChannels,8);assert.equal(f.audio.diagnostics.outputChannels,2);
 f.audio.dispose();
});
test('source reassignment resets gain and snaps panner; retained source smooths motion',()=>{
 const f=fixture();f.update();const bird=f.panners[0].positionX;
 assert.equal(bird.events.at(-1)?.kind,'set');assert.equal(bird.value,4);
 f.setEmitters([{id:'a',kind:'birds',x:5,y:3,z:0}]);f.c.currentTime=.3;f.update();assert.equal(bird.events.at(-1)?.kind,'target');
 f.setEmitters([{id:'new',kind:'birds',x:-7,y:3,z:0}]);f.c.currentTime=.6;f.update();assert.equal(bird.events.at(-1)?.kind,'set');assert.equal(bird.value,-7);
 assert.deepEqual(f.gains[1].gain.events.slice(-3).map(e=>e.kind),['cancel','set','target']);f.audio.dispose();
});
test('mute, interiors, invalid listener, and disposal stop the supplementary mix',()=>{
 const f=fixture();f.update();assert.ok(f.gains.slice(1).some(g=>g.gain.value>0));
 f.update(7,false);assert.ok(f.gains.slice(1).every(g=>g.gain.value===0));const reads=f.reads;
 f.c.currentTime=.4;f.update(7,true,true);assert.equal(f.reads,reads);
 f.pose.x=NaN;f.update();assert.equal(f.reads,reads);f.pose.x=0;
 f.c.currentTime=.5;f.update();assert.ok(f.gains.slice(1).some(g=>g.gain.value>0));
 f.audio.dispose();f.audio.dispose();assert.ok(f.sources.every(s=>s.started===1&&s.stopped===1&&s.disconnected));
 assert.ok(f.gains.every(g=>g.disconnected));f.c.currentTime=1;f.update();assert.equal(f.audio.diagnostics.active,0);
});
