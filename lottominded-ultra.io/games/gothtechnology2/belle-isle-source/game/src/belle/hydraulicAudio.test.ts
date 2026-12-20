import assert from 'node:assert/strict';
import test from 'node:test';
import {HydraulicAudio} from './hydraulicAudio.ts';

function rig(){
 const events=()=>({
   value:0,targets:[] as {value:number;at:number;response:number}[],
   setValueAtTime(value:number){this.value=value;},
   setTargetAtTime(value:number,at:number,response:number){
    assert(Number.isFinite(value)&&Number.isFinite(at)&&response>0);
    this.targets.push({value,at,response});
   },
   cancelScheduledValues(now:number){this.targets=this.targets.filter(t=>t.at<now);}
 });
 const gains:ReturnType<typeof events>[]=[],tones:typeof gains=[],filters:{frequency:ReturnType<typeof events>;type:string}[]=[];
 let starts=0,stops=0;
 const node=()=>({connect(){},disconnect(){},start(){starts++;},stop(){stops++;}});
 const c={
  currentTime:1,sampleRate:8000,destination:{},
  createGain(){const gain=events();gains.push(gain);return {...node(),gain};},
  createOscillator(){const frequency=events();tones.push(frequency);return {...node(),frequency,setPeriodicWave(){}};},
  createPeriodicWave(){},
  createBuffer(){return {getChannelData:()=>new Float32Array(c.sampleRate)};},
  createBufferSource:node,
  createBiquadFilter(){
   const filter={...node(),type:'',Q:events(),frequency:events()};
   filters.push(filter);return filter;
  }
 };
 const mixer=new HydraulicAudio(c as unknown as BaseAudioContext);
 const frame={pressure:0,flow:0,landing:0,valve:0};
 const tick=(change:Partial<typeof frame>)=>{
  c.currentTime+=1/60;
  mixer.update(Object.assign(frame,change),.7);
 };
 return {mixer,c,gains,tones,filters,tick,voices:()=>({starts,stops})};
}
test('red hydraulic pump spins faster with flow, loads down and quiets at a locked ram',()=>{
 const {tick,tones,gains,mixer}=rig();
 const hz=()=>tones[0].targets.at(-1)!.value;
 tick({pressure:.4,flow:.34});
 const low=hz();
 tick({flow:.85});
 const high=hz();assert.ok(high>low);
 tick({pressure:1});assert.ok(hz()<high);
 assert.ok(tones[1].targets.at(-1)!.value>hz()*6);
 for(const gain of gains.slice(1,4))assert.equal(gain.targets.at(-1)!.value,0,'stalled display fades the mix');
 tick({flow:0});
 for(const gain of gains.slice(1,4))assert.equal(gain.targets.at(-1)!.value,0);
 const count=tones[0].targets.length;
 tick({pressure:.75});assert.equal(tones[0].targets.length,count);
 mixer.dispose();
});
test('release hiss follows the return valve with a single opening surge and no switch samples',()=>{
 const {tick,filters,gains,c,voices,mixer}=rig();
 tick({pressure:-.6,valve:.6});
 const surge=gains[6],openings=()=>surge.targets.filter(t=>t.value>0).length;
 assert.equal(openings(),1);
 assert.ok(filters[0].frequency.targets.at(-1)!.value>2000);
 assert.equal(gains[1].targets.at(-1)!.value,0);
 for(let i=0;i<120;i++)tick({valve:.09+(i%4)*.04});
 assert.equal(openings(),1);
 tick({valve:0});tick({valve:.8});
 assert.equal(openings(),2);
 assert.equal(surge.targets.at(-1)!.value,0);
 assert.ok(surge.targets.at(-1)!.at<c.currentTime+.02);
 assert.deepEqual(voices(),{starts:3,stops:0});
 mixer.dispose();
});
test('tire contact rings the chassis before the spring and only once per impact',()=>{
 const {tick,gains,filters,mixer,voices}=rig();
 tick({landing:.45});
 const [body,spring]=gains.slice(4,6);
 assert.equal(filters[1].type,'lowpass');
 assert.ok(filters[1].frequency.value<filters[2].frequency.value);
 assert.ok(body.targets[0].at<spring.targets[0].at);
 assert.equal(spring.targets.length,4);
 assert.ok(spring.targets[2].at-spring.targets[0].at>.04);
 assert.ok(spring.targets[2].value<spring.targets[0].value);
 assert.ok(spring.targets[3].response<.03);
 for(let i=0;i<90;i++)tick({});
 assert.equal(body.targets.length,2);
 assert.equal(spring.targets.length,4);
 tick({landing:0});tick({landing:1});
 assert.ok(body.targets[2].value>body.targets[0].value);
 assert.equal(gains.length,7);assert.equal(filters.length,3);
 mixer.silence();
 for(const g of gains)assert.equal(g.value,0);
 assert.equal(spring.targets.length,4,'cancel the pending ring on mute');
 mixer.dispose();mixer.dispose();tick({landing:1});
 assert.deepEqual(voices(),{starts:3,stops:3});
 assert.equal(gains[0].value,0);
});
test('nonfinite telemetry and volume do not latch sound or allocate a second graph',()=>{
 const {tick,gains,voices,mixer}=rig();
 tick({flow:Infinity,valve:NaN,landing:-1,pressure:NaN});
 for(const gain of gains.slice(1))assert.equal(gain.targets.length,0);
 tick({flow:.9,valve:.1,landing:1});
 mixer.update({pressure:1,flow:1},NaN);
 assert.equal(gains[0].value,0);
 assert.deepEqual(voices(),{starts:3,stops:0});
 mixer.dispose();
});
test('the silver car keeps the original two oscillators, pump tuning and idle graph',()=>{
 const {mixer,gains,filters,tones,voices}=rig();
 mixer.update({pressure:.5},.5);
 assert.equal(tones[0].targets[0].value,162);
 assert.equal(gains.length,4);assert.equal(filters.length,1);
 assert.deepEqual(voices(),{starts:3,stops:0});
 mixer.dispose();
});
