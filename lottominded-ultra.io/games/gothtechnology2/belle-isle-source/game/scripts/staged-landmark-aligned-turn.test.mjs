import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import vm from 'node:vm';
import {turnExteriorHeading} from './staged-landmark-exterior-proof.mjs';
import {selectExteriorTurn} from './staged-landmark-aligned-turn.mjs';

const source=await readFile(new URL('./staged-landmark-exterior-proof.mjs',import.meta.url),'utf8');
const start=source.indexOf('function headingAllowance('),end=source.indexOf('export async function turnExteriorHeading',start);
assert(start>=0&&end>start);
// Use the actual unchanged helper, including its native cadence validation.
const allowance=vm.runInNewContext('('+source.slice(start,end).trim()+')',{assert,Math,Number});
const fixtureBytes=await readFile(new URL('./staged-landmark-aligned-turn-fixture.json',import.meta.url));
const fixture=JSON.parse(fixtureBytes);
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const radians=value=>Math.atan2(Math.sin(value),Math.cos(value));

test('desktop holds a missed native turn through a slow frame at the same heading tolerance',async()=>{
 const cadence={intervals:Array.from({length:4},()=>({frames:1,seconds:.065})),meanFrameSeconds:.065,maximumHeadingDifference:0};
 const pulses=[],modes=[],receipt={};
 let actualHeading=0,firstPerson=true;
 const observation=async()=>({actor:{x:0,y:2,z:0,headingY:actualHeading,firstPerson,onFoot:true},headingSettlement:cadence});
 const options={heading:.074,name:'slow-desktop-turn',legLength:2.5,maxLateral:.41,maxForward:.75,receipt,
  motion:observation,settleHeading:observation,phase:async()=>{},focusCanvas:async()=>{},
  setFirstPerson:async value=>{modes.push(value);firstPerson=value;},
  pulse:async(key,milliseconds)=>{
   pulses.push({key,milliseconds});
   if(milliseconds>=65)actualHeading=.135;
  }};
 await selectExteriorTurn('desktop',turnExteriorHeading,allowance)(options);
 assert.deepEqual(modes,[false,true]);
 assert.equal(pulses.length,2);
 assert.equal(pulses[0].key,'a');
 assert(pulses[0].milliseconds<65);
 assert.deepEqual(pulses[1],{key:'a',milliseconds:65});
 assert.equal(receipt.pulses[0].noObservedHeadingChange,true);
 assert.equal(receipt.pulses[1].requestedMilliseconds,pulses[0].milliseconds);
 assert.equal(receipt.pulses[1].milliseconds,pulses[1].milliseconds);
 assert.equal(receipt.tolerance,allowance(receipt.geometry,cadence));
 assert.equal(receipt.complete,true);
});

test('all 239 retained native turns replay; only the 149 already aligned records avoid camera toggles',async()=>{
 assert.equal(hash(fixtureBytes),'433db6594c1bec931ca59a5958863dad1030c4a2ff14b487e93a27bffe5f5319');
 assert.equal(fixture.source,'28ca0a857cc114a976c86fd0bd6fc86c93747e62');
 assert.equal(fixture.artifact.sha256,'8cf0c05d22838456572b2a09427c62f51603d52df30e51c8b50d1279d77c7d4c');
 assert.equal(fixture.reportSha256,'976d8ca865826c9fbbc1ada345a24dff0a3e363ac7060c74c4d497b5df9bedc5');
 assert.equal(fixture.turns.length,239);
 let aligned=0,original=0;
 for(const turn of fixture.turns){
  const receipt={},modes=[],pulses=[],settlements=[];
  const candidate=selectExteriorTurn('phone',turnExteriorHeading,allowance);
  const recordedSettlement=async name=>{
   if(name===turn.name+'-initial-settled'||name===turn.name+'-aligned-initial-settled')return turn.pulses[0]?.before??turn.after;
   if(name===turn.name+'-final-settled')return turn.after;
   const pulse=turn.pulses.find(p=>name===p.name+'-settled');assert(pulse,name);return pulse.after;
  };
  // This is a playback decision/control test. The zero-pulse case uses the
  // archived final FPP stationary row as a hypothetical fresh observation;
  // it is not an observed run of this new wrapper or a native timing result.
  const options={heading:turn.heading,name:turn.name,receipt,...turn.geometry,
   motion:async()=>turn.before,phase:async()=>{},focusCanvas:async()=>{},
   setFirstPerson:async value=>modes.push(value),pulse:async(key,milliseconds)=>pulses.push({key,milliseconds}),
   settleHeading:async name=>{settlements.push(name);return recordedSettlement(name);}};
  await candidate(options);
  assert.equal(receipt.complete,true,turn.name);
  if(turn.pulses.length===0){
   aligned++;assert.deepEqual(modes,[]);assert.deepEqual(pulses,[]);
   assert.deepEqual(settlements,[turn.name+'-aligned-initial-settled',turn.name+'-final-settled']);
   assert(receipt.finalErrorRadians<=Math.min(.04,receipt.tolerance));
   assert.equal(receipt.cadenceAllowanceUsed,false);
   assert.equal(receipt.alignedTurn.initial,turn.after);
  }else{
   original++;assert.deepEqual(modes,[false,true]);
   // atan2-derived observations can differ by one ULP between native macOS
   // and this runtime. Keep the archived inputs exact and compare against the
   // original helper executing those same inputs in this process; no rounding
   // or acceptance tolerance is introduced into either receipt or fixture.
   const reference={};
   await turnExteriorHeading({...options,receipt:reference,setFirstPerson:async()=>{},pulse:async()=>{},settleHeading:recordedSettlement});
   assert.deepEqual(receipt,reference,'Fallback differs from the unchanged original helper: '+turn.name);
   assert.deepEqual(receipt.before,turn.before);assert.deepEqual(receipt.after,turn.after);assert.deepEqual(receipt.acceptanceCadence,turn.acceptanceCadence);
   assert.deepEqual(pulses,turn.pulses.map(({key,milliseconds})=>({key,milliseconds})));
  }
 }
 assert.equal(aligned,149);assert.equal(original,90);
});

function control({heading=0,beforeHeading=0,initialHeading=beforeHeading,finalHeading=initialHeading,
 beforeMode=true,initialMode=beforeMode,finalMode=initialMode,beforeOnFoot=true,initialOnFoot=beforeOnFoot,finalOnFoot=initialOnFoot,
 initialX=0,finalX=initialX,legLength=12,maxLateral=1.96,maxForward=.75,cadenceHz=60,badCadence=false,failAt=null}={}){
 const calls={original:0,motion:0,focus:0,phases:[],settlements:[],modes:[],pulses:[]},receipt={};
 const error=new Error('recorded observation failure');
 const cadence=()=>({firstFrame:1,lastFrame:13,timeSpan:12/cadenceHz,
  intervals:Array.from({length:12},()=>({frames:1,seconds:1/cadenceHz})),meanFrameSeconds:1/cadenceHz,maximumHeadingDifference:badCadence?.002:0});
 const row=(h,mode,onFoot,x=0)=>({frames:13,time:12/cadenceHz,actor:{x,y:2,z:0,headingY:h,firstPerson:mode,onFoot},headingSettlement:cadence()});
 const before=row(beforeHeading,beforeMode,beforeOnFoot),initial=row(initialHeading,initialMode,initialOnFoot,initialX),final=row(finalHeading,finalMode,finalOnFoot,finalX);
 const original=async options=>{calls.original++;assert.equal(options.receipt,receipt);return{original:true};};
 const selected=selectExteriorTurn('phone',original,allowance);
 const options={heading,name:'fresh-native-turn',receipt,legLength,maxLateral,maxForward,
  motion:async()=>{calls.motion++;if(failAt==='motion')throw error;return before;},
  phase:async name=>{calls.phases.push(name);if(failAt==='phase')throw error;},
  focusCanvas:async()=>{calls.focus++;if(failAt==='focus')throw error;},
  setFirstPerson:async value=>calls.modes.push(value),pulse:async(...value)=>calls.pulses.push(value),
  settleHeading:async name=>{calls.settlements.push(name);if(failAt===calls.settlements.length)throw error;return calls.settlements.length===1?initial:final;}};
 return{calls,receipt,error,options,run:()=>selected(options)};
}

test('fresh strict alignment keeps both stationary observations and emits no V or steering input',async()=>{
 for(const options of [{},{heading:-3.13,beforeHeading:3.13},{heading:.039},{heading:.01,cadenceHz:30}]){
  const h=control(options);await h.run();assert.equal(h.calls.original,0);assert.equal(h.calls.focus,1);
  assert.deepEqual(h.calls.settlements,['fresh-native-turn-aligned-initial-settled','fresh-native-turn-final-settled']);
  assert.deepEqual(h.calls.modes,[]);assert.deepEqual(h.calls.pulses,[]);assert.equal(h.receipt.complete,true);
  assert(Math.abs(radians(h.receipt.heading-h.receipt.after.actor.headingY))<=.04);
 }
});

test('fresh alignment is required even when the entry snapshot was aligned',async()=>{
 for(const options of [{initialHeading:.041},{initialMode:false},{initialOnFoot:false}]){
  const h=control(options);assert.deepEqual(await h.run(),{original:true});assert.equal(h.calls.original,1);
  assert.equal(h.calls.settlements.length,1);assert.notEqual(h.receipt.complete,true);
 }
});

test('a failed fresh probe cannot reuse its stationary trace in the original fallback',async()=>{
 const phases=[],modes=[],receipt={};let headingY=0,firstPerson=true,frames=1;
 const row=()=>({frames,time:frames/60,actor:{x:0,y:2,z:0,headingY,firstPerson,onFoot:true}});
 const candidate=selectExteriorTurn('phone',turnExteriorHeading,allowance);
 await candidate({heading:0,name:'drifted-probe',receipt,legLength:12,maxLateral:1.96,maxForward:.75,
  motion:async()=>row(),phase:async()=>{},focusCanvas:async()=>{},setFirstPerson:async wanted=>{firstPerson=wanted;modes.push(wanted);},
  pulse:async key=>{assert.equal(key,'d');headingY=0;},
  settleHeading:async name=>{
   assert(!phases.includes(name),'A fallback reused pre-toggle stationary rows');phases.push(name);
   if(name==='drifted-probe-aligned-initial-settled'){assert.equal(firstPerson,true);headingY=.08;}
   if(name==='drifted-probe-initial-settled')assert.equal(firstPerson,false);
   const firstFrame=frames;frames+=12;
   return{...row(),headingSettlement:{phase:name,firstFrame,lastFrame:frames,timeSpan:.2,
    intervals:Array.from({length:12},()=>({frames:1,seconds:1/60})),meanFrameSeconds:1/60,maximumHeadingDifference:0}};
  }});
 assert.deepEqual(phases,['drifted-probe-aligned-initial-settled','drifted-probe-initial-settled','drifted-probe-pulse-0-settled','drifted-probe-final-settled']);
 assert.deepEqual(modes,[false,true]);assert.equal(receipt.complete,true);assert.equal(receipt.alignedTurn,undefined);
});

test('misaligned, third-person and off-foot entry snapshots retain the complete original helper',async()=>{
 for(const options of [{beforeHeading:.041},{beforeHeading:.043,cadenceHz:30},{beforeMode:false},{beforeOnFoot:false},
  {beforeHeading:.02,maxLateral:.015+Math.tan(.01)*12.75}]){
  const h=control(options);assert.deepEqual(await h.run(),{original:true});assert.equal(h.calls.original,1);
  assert.equal(h.calls.settlements.length,0);assert.equal(h.calls.focus,0);
 }
});

test('the final fresh state cannot waive alignment, mode, stationary reserve or corridor bounds',async()=>{
 for(const [options,message] of [
  [{finalHeading:.040001},/heading changed/],
  [{finalHeading:.02,maxLateral:.015+Math.tan(.01)*12.75},/heading changed/],
  [{finalMode:false},/real walking camera/],[{finalOnFoot:false},/real walking camera/],
  [{initialX:.015},/stationary exterior turn/],[{finalX:.015},/stationary exterior turn/],
  [{badCadence:true},/Invalid actual settled-frame cadence/],
 ]){
  const h=control(options);await assert.rejects(h.run(),message);assert.notEqual(h.receipt.complete,true);
  assert.equal(h.calls.original,0);assert.deepEqual(h.calls.modes,[]);assert.deepEqual(h.calls.pulses,[]);
 }
});

test('observation and budget failures propagate without synthesizing acceptance or trying a second route',async()=>{
 for(const failAt of ['motion','phase','focus',1,2]){
  const h=control({failAt});await assert.rejects(h.run(),error=>error===h.error);
  assert.equal(h.calls.original,0);assert.notEqual(h.receipt.complete,true);
 }
});

test('invalid geometry cannot reach an alignment shortcut',async()=>{
 for(const changes of [{heading:NaN},{legLength:.4},{maxLateral:.015},{maxForward:-1}]){
  const h=control(changes);await assert.rejects(h.run(),/Invalid native turn geometry/);
  assert.equal(h.calls.motion,0);assert.equal(h.calls.original,0);
 }
});
