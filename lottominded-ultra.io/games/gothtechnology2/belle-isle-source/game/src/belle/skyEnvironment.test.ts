import test from 'node:test';
import assert from 'node:assert/strict';
import {DEFAULT_SKY,cloudShape} from './skyModel.ts';
import {createSkyEnvironment,parseSkyEnvironment,SharedSkyEnvironment,sharedCloudClock,skyCircuitHazard,SKY_WIND_MAX_ACCELERATION,SKY_HAZARD_WARNING_SECONDS} from './skyEnvironment.ts';
import type {TrialCourse,TrialPoint} from './trialRules.ts';

function circuit(laps=3,lapSeconds=180):TrialCourse{
 const path=Array.from({length:121},(_,i)=>({x:200*Math.sin(i/120*Math.PI*2),y:30,z:200*Math.cos(i/120*Math.PI*2)}));path[120]={...path[0]};
 const gates=Array.from({length:24},(_,i)=>({...path[(i+1)*5],heading:Math.PI/2+(i+1)/24*Math.PI*2,radius:10,halfHeight:4}));
 return{id:'sky-environment-test-v1',vehicle:'hoverbike',name:'Test',description:'Closed test',distance:Math.PI*400*laps,start:{...path[0],heading:Math.PI/2},
  gates:Array.from({length:laps},()=>gates.map(g=>({...g}))).flat(),path:[path[0],...Array.from({length:laps},()=>path.slice(1).map(p=>({...p}))).flat()],
  color:'#fff',maxSpeed:35,laps,gatesPerLap:24,finishAtStart:true,targetSeconds:lapSeconds*laps};
}
const environment=createSkyEnvironment(0x7238,DEFAULT_SKY),origin={x:0,y:30,z:0};
function firstZone(course:TrialCourse){
 for(let time=0;time<course.targetSeconds!;time+=.01){const frame=skyCircuitHazard(course,time,origin,environment);if(frame.phase==='warning')return{time,center:frame.zone!.center,radius:frame.zone!.radius};}
 throw Error('No warned zone');
}

test('shared environment packets are compact, deterministic, normalized and deeply copied',()=>{
 const a=createSkyEnvironment(713,DEFAULT_SKY),b=createSkyEnvironment(713,DEFAULT_SKY);assert.deepEqual(a,b);assert.notDeepEqual(a,createSkyEnvironment(714,DEFAULT_SKY));
 assert(JSON.stringify(a).length<700);const packet={...a,settings:{...a.settings,hour:3},assets:['https://untrusted.invalid/large.glb']};
 const parsed=parseSkyEnvironment(packet);assert(parsed);assert.equal(parsed.settings.hour,3);assert(!('assets' in parsed));
 parsed.settings.clouds='clear';parsed.hulls.hydroplane.wear=1;
 assert.equal(packet.settings.clouds,DEFAULT_SKY.clouds);assert.notEqual(packet.hulls.hydroplane.wear,1);
 assert.equal(createSkyEnvironment(-1,DEFAULT_SKY).seed,0xffffffff);assert.equal(createSkyEnvironment(NaN,DEFAULT_SKY).seed,0);
 assert.equal(createSkyEnvironment(0,{...DEFAULT_SKY,hour:27}).settings.hour,3,'local settings normalize before being put on the wire');
 for(const bad of [null,[],{}, {...a,version:2},{...a,seed:-1},{...a,seed:2**32},{...a,seed:1.1},{...a,storm:NaN},{...a,storm:1.01},{...a,cloudClock:86401},{...a,cloudClock:-1},{...a,hulls:{hydroplane:a.hulls.hydroplane}},{...a,hulls:{...a.hulls,offshore:{...a.hulls.offshore,livery:'https://bad.invalid'}}}])assert.equal(parseSkyEnvironment(bad),null);
 for(const settings of [{},[],null,{...a.settings,hour:NaN},{...a.settings,hour:Infinity},{...a.settings,hour:-1},{...a.settings,hour:24},{...a.settings,hour:27},{...a.settings,cycle:1},{...a.settings,dayMinutes:Infinity},{...a.settings,dayMinutes:1},{...a.settings,clouds:'unknown'}])assert.equal(parseSkyEnvironment({...a,settings}),null,'invalid host sky settings are rejected, not silently replaced by defaults');
});

test('shared sky is a reversible presentation override with paused and reduced-motion cloud freezing',()=>{
 const sky=new SharedSkyEnvironment(),solo={...DEFAULT_SKY,hour:8,clouds:'clear' as const};
 assert.equal(sky.active,false);
 const expected={hour:8,cloudClock:12,shape:cloudShape('clear',8)};
 assert.deepEqual(sky.frame(solo.hour,12,solo.clouds),expected);
 const packet=createSkyEnvironment(123,{...DEFAULT_SKY,hour:19});sky.synchronize(packet);
 assert.equal(sky.active,true);
 const shared=sky.frame(solo.hour,12,solo.clouds);assert.equal(shared.hour,19);assert.equal(shared.cloudClock,sharedCloudClock(packet));
 packet.settings.hour=4;assert.equal(sky.hour(8),19,'packet mutation cannot change the owned snapshot');
 sky.tick(1,true,true);sky.synchronize({...packet,cloudClock:1000});assert.equal(sky.frame(8,12,'clear').cloudClock,shared.cloudClock);assert.equal(sky.hour(8),19);
 sky.tick(1,false,false);sky.synchronize({...packet,cloudClock:2000});assert.equal(sky.frame(8,12,'clear').cloudClock,shared.cloudClock);assert.equal(sky.hour(8),19);
 sky.tick(.1,true,false);assert(sky.frame(8,12,'clear').cloudClock>shared.cloudClock);assert(sky.frame(8,12,'clear').cloudClock<=shared.cloudClock+.15+1e-9);
 const clearShared=sky.frame(8,12,'clear');sky.setCircuitCloudDensity(.7);
 assert(sky.frame(8,12,'clear').shape.coverage>clearShared.shape.coverage);sky.setCircuitCloudDensity(0);assert.deepEqual(sky.frame(8,12,'clear'),clearShared);
 sky.synchronize(null);assert.equal(sky.active,false);assert.deepEqual(sky.frame(solo.hour,12,solo.clouds),expected);assert.equal(solo.hour,8);assert.equal(solo.clouds,'clear');
 sky.setCircuitCloudDensity(4);assert.equal(sky.circuitCloudDensity,1);sky.setCircuitCloudDensity(NaN);assert.deepEqual(sky.frame(8,12,'clear'),expected);
});

test('one-second host snapshots drive continuous cloud and sun motion with bounded late correction',()=>{
 const sky=new SharedSkyEnvironment(),packet={...createSkyEnvironment(12,DEFAULT_SKY),cloudClock:100};sky.synchronize(packet);
 const initial=sky.frame(8,0,'clear');let previous=initial;
 for(let frame=1;frame<=60;frame++){
  sky.tick(1/60,true,false);const next=sky.frame(8,0,'clear');
  assert(Math.abs(next.cloudClock-previous.cloudClock-1/60)<1e-9,'clouds advance between packets');assert(next.hour>previous.hour);previous=next;
 }
 assert(Math.abs(previous.cloudClock-initial.cloudClock-1)<1e-9);
 sky.synchronize({...packet,cloudClock:101.25,settings:{...packet.settings,hour:packet.settings.hour+.025}});
 assert.deepEqual(sky.frame(8,0,'clear'),previous,'a later snapshot cannot jump the displayed frame');
 sky.tick(1/60,true,false);const corrected=sky.frame(8,0,'clear');
 assert(corrected.cloudClock>previous.cloudClock);assert(corrected.cloudClock-previous.cloudClock<=1.5/60+1e-9);
 sky.synchronize({...packet,cloudClock:100.5,settings:{...packet.settings,hour:packet.settings.hour-.01}});
 const delayed=sky.frame(8,0,'clear');assert.deepEqual(delayed,corrected);
 sky.tick(1/60,true,false);assert(sky.frame(8,0,'clear').cloudClock>delayed.cloudClock,'delayed packets slow correction instead of reversing cloud motion');
 const frozen=sky.frame(8,0,'clear');sky.tick(100,false,false);sky.tick(100,true,true);sky.tick(NaN,true,false);assert.deepEqual(sky.frame(8,0,'clear'),frozen);
});

test('every event warns for five seconds before bounded smoothly eased wind, including short laps',()=>{
 for(const seconds of [30,120,180,660]){
  const course=circuit(1,seconds),zone=firstZone(course);let warningAt:number|null=null,firstWind:number|null=null,events=0,previous='clear';
  for(let time=0;time<seconds;time+=.01){
   const global=skyCircuitHazard(course,time,origin,environment),frame=skyCircuitHazard(course,time,global.zone?.center??zone.center,environment);
   if(frame.phase==='warning'&&previous==='clear'){warningAt=time;firstWind=null;events++;}
   if(frame.active&&firstWind===null){firstWind=time;assert(warningAt!==null&&time-warningAt>=SKY_HAZARD_WARNING_SECONDS-.02);}
   assert(Math.hypot(frame.wind.x,frame.wind.z)<=SKY_WIND_MAX_ACCELERATION+1e-12);assert(frame.strength>=0&&frame.strength<=1);assert(frame.cloudDensity>=0&&frame.cloudDensity<=1);
   previous=frame.phase;
  }
  assert.equal(events,seconds>=150?2:1);
  let before=skyCircuitHazard(course,zone.time-.02,zone.center,environment);
  for(let time=zone.time-.015;time<zone.time+16.1;time+=.005){
   const now=skyCircuitHazard(course,time,zone.center,environment);
   assert(Math.hypot(now.wind.x-before.wind.x,now.wind.z-before.wind.z)<.003,'wind has no onset/release step');
   assert(Math.abs(now.cloudDensity-before.cloudDensity)<.003,'cloud opacity has no onset/release step');before=now;
  }
 }
});

test('host elapsed selects identical zones and direction while final-lap strength grows and space bounds effects',()=>{
 const course=circuit(),zone=firstZone(course),time=zone.time+9;
 const first=skyCircuitHazard(course,time,zone.center,environment),final=skyCircuitHazard(course,time+360,zone.center,environment);
 assert(first.active&&final.active);assert(final.strength>first.strength);assert.deepEqual(first.zone,final.zone);
 const guest=skyCircuitHazard(structuredClone(course),time+360,zone.center,parseSkyEnvironment(JSON.parse(JSON.stringify(environment))));
 assert.deepEqual(final,guest,'host and guest evaluate exactly the same snapshot, independent of local lap counters');
 const far=skyCircuitHazard(course,time+360,{...zone.center,x:zone.center.x+zone.radius+1},environment);
 assert.equal(far.active,false);assert.deepEqual(far.wind,{x:0,z:0});assert.equal(far.cloudDensity,0);assert.deepEqual(far.zone,final.zone);
 assert.equal(skyCircuitHazard(course,time+360,course.start,environment).strength,0,'start/finish remains outside the late-course zones');
 const changed=skyCircuitHazard(course,time+360,zone.center,{...environment,seed:environment.seed+1});assert.notDeepEqual(changed.zone,final.zone);
});

test('invalid, inactive and finished attempts have no wind and cadence does not alter the schedule',()=>{
 const course=circuit(),zone=firstZone(course);
 for(const sample of [skyCircuitHazard(null,100,origin,environment),skyCircuitHazard(course,100,null,environment),skyCircuitHazard(course,NaN,origin,environment),skyCircuitHazard(course,-1,origin,environment),skyCircuitHazard(course,540,origin,environment),skyCircuitHazard(course,100,origin,null),skyCircuitHazard(course,100,origin,{...environment,storm:0}),skyCircuitHazard({...course,vehicle:'onewheel'},100,origin,environment)]){
  assert.equal(sample.active,false);assert.equal(sample.strength,0);assert.equal(sample.warning,'');assert.deepEqual(sample.wind,{x:0,z:0});
 }
 const integrate=(hz:number)=>{const sum={x:0,z:0};for(let frame=0;frame<180*hz;frame++){const a=skyCircuitHazard(course,frame/hz,zone.center,environment),b=skyCircuitHazard(course,(frame+1)/hz,zone.center,environment);sum.x+=(a.wind.x+b.wind.x)/(2*hz);sum.z+=(a.wind.z+b.wind.z)/(2*hz);}return sum;};
 const slow=integrate(30),fast=integrate(120);assert(Math.hypot(slow.x-fast.x,slow.z-fast.z)<.0001);
});
