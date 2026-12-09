import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {SeabreacherZController} from './seabreacherZController.mjs';
import {SEABREACHER_PORPOISING_CONFIG as C,impactResponse} from './seabreacherZPorpoising.mjs';
import {createTrainingBasin,SEABREACHER_TRAINING_BASIN as B} from './seabreacherZTrainingBasin.mjs';
import {zSurfaceState} from './seabreacherZSurface.mjs';
import {createSeabreacherZVisual,createSeabreacherBreachEffects} from './seabreacherZVisual.mjs';
const make=(rate=60,cinematic=false,x=0,z=-14)=>{
 const controller=new SeabreacherZController(x,z,0,{porpoising:true}),env=createTrainingBasin();let waterTime=0;
 const step=input=>{const before=controller.snapshot(),state={...zSurfaceState(waterTime,before),simulationTime:before.porpoising.clock,enabled:cinematic,reduced:false};env.setSurfaceState(state);const s=controller.advance(1/rate,input,env);waterTime+=1/rate;env.setSurfaceState({...state,time:waterTime,simulationTime:s.porpoising.clock});return s;};
 const run=(seconds,input)=>{let s=controller.snapshot();for(let i=0;i<Math.round(seconds*rate);i++)s=step(input);return s;};
 return {controller,env,step,run,rate};
};
function dive(f,seconds=10){const s=f.run(seconds,{dive:1});assert(s.pose.depth>seconds*.8-.15);return s;}
function launch(f){for(let i=0;i<f.rate*4;i++){const s=f.step({breach:true});if(s.porpoising.state==='Airborne')return s;}assert.fail('Normal held B never launched');}

test('porpoising is opt-in and the default controller ignores B without changing original telemetry',()=>{
 const a=new SeabreacherZController(),b=new SeabreacherZController(),env=createTrainingBasin();
 for(let i=0;i<900;i++){a.advance(1/60,{dive:i<600?1:0,breach:true},env);b.advance(1/60,{dive:i<600?1:0},env);}
 assert.deepEqual(a.snapshot(),b.snapshot());assert.equal(a.snapshot().porpoising,undefined);
});

test('normal Q then held B completes a bounded launch, ballistic apex, impact and recovery at 30/60/120Hz',()=>{
 const runs=[];
 for(const rate of [30,60,120]){
  const f=make(rate);dive(f);let maxAltitude=0,firstAir=null,impactStart=null,recoveryEnd=null,previous=null;const states=new Set(['Surface']),samples=[];
  for(let i=0;i<rate*7;i++){
   const s=f.step({breach:true}),p=s.porpoising;states.add(p.state);maxAltitude=Math.max(maxAltitude,p.altitude);
   assert(s.pose.depth>=0&&s.pose.depth<=12);assert(Math.abs(s.pose.x)<=B.halfWidth-B.hullRadius&&Math.abs(s.pose.z)<=B.halfLength-B.hullRadius);
   if(p.state==='Airborne'){
    firstAir??=s;assert(p.exitSpeed>=8&&p.exitVerticalSpeed>=8);assert(s.pose.depth===0);assert(Math.abs(p.velocity.z-4)<1e-10);
    if(p.velocity.y<.5)assert(s.pitch<0,'Nose turns down approaching the apex');
    if(previous?.porpoising.state==='Airborne'){const prev=previous.porpoising;assert(Math.abs(p.worldHeight-(prev.worldHeight+prev.velocity.y/rate-.5*C.gravity/(rate*rate)))<1e-7);}
   }
   if(p.state==='Impact')impactStart??=p.clock;if(impactStart&&p.state!=='Impact'&&recoveryEnd===null)recoveryEnd=p.clock;
   if((i+1)%(rate/10)===0)samples.push([s.pose.z,p.worldHeight,p.state]);previous=s;
  }
  for(const state of ['Submerged','Breaching','Airborne','Impact'])assert(states.has(state),state);
  assert(firstAir);assert(maxAltitude>6&&maxAltitude<7);assert(recoveryEnd-impactStart>=.5-1/rate-.0001&&recoveryEnd-impactStart<=.5+1/rate);
  const final=f.controller.snapshot();assert.equal(final.porpoising.breaches,1);assert.equal(final.porpoising.impacts,1);assert.equal(final.emergency,null);runs.push({maxAltitude,samples,final});
 }
 for(const run of runs.slice(1)){assert(Math.abs(run.maxAltitude-runs[0].maxAltitude)<.005);for(let i=0;i<run.samples.length;i++){assert(Math.abs(run.samples[i][0]-runs[0].samples[i][0])<1e-7);assert(Math.abs(run.samples[i][1]-runs[0].samples[i][1])<1e-7);assert.equal(run.samples[i][2],runs[0].samples[i][2]);}}
});

test('the 8m/s threshold rejects a shallow charge and ordinary slow ascent never breaches',()=>{
 const shallow=make();dive(shallow,2);const a=shallow.run(4,{breach:true});assert.equal(a.porpoising.breaches,0);assert.equal(a.porpoising.altitude,0);assert(a.pose.depth<.1);
 const regular=make();dive(regular);const b=regular.run(15,{dive:-1});assert.equal(b.porpoising.breaches,0);assert.equal(b.porpoising.state,'Surface');
});

test('predicted aerial bounds, blocked water hulls, unknown authority and fault flags fail closed',()=>{
 for(const variant of ['missing-air','air-wall','water-wall','unknown','surface-block','pressure','hull','oxygen','depth','battery','co2']){
  const f=make();dive(f);const originalSample=f.env.sample;
  if(variant==='missing-air')delete f.env.aerialSweep;
  if(variant==='air-wall')f.env.aerialSweep=()=>false;
  if(variant==='water-wall')f.env.sweep=()=>false;
  if(variant==='unknown')f.env.sample=()=>undefined;
  if(variant==='surface-block')f.env.sample=(...args)=>({...originalSample(...args),surfaceClear:false});
  if(['pressure','hull','oxygen'].includes(variant))f.env.sample=(...args)=>({...originalSample(...args),[variant+'Fault']:true});
  if(variant==='battery')f.controller.battery=.1;if(variant==='co2')f.controller.co2=.9;
  if(variant==='depth')f.env.sample=(...args)=>({...originalSample(...args),bottomDepth:3});
  const before=f.controller.snapshot(),s=f.run(4,{breach:true});assert.equal(s.porpoising.breaches,0,variant);assert.equal(s.porpoising.altitude,0,variant);assert(s.pose.depth>=0);
  if(['missing-air','air-wall','water-wall','unknown','surface-block'].includes(variant))assert(s.pose.z-before.pose.z<3.3,variant);
 }
 const edge=make(60,false,0,32);dive(edge);const s=edge.run(4,{breach:true});assert.equal(s.porpoising.breaches,0);assert(s.pose.z<=37);assert.equal(s.porpoising.blockedReason,'Dive deeper before breach');
});

test('release, manual emergency, dead-man, environmental loss and runtime aerial obstruction never freeze gravity',()=>{
 for(const fault of ['release','manual','dead-man','unknown','air-wall']){
  const f=make();dive(f);const launchState=launch(f);let previous=launchState,airFrames=0;
  if(fault==='unknown')f.env.sample=()=>undefined;if(fault==='air-wall')f.env.aerialSweep=()=>false;
  for(let i=0;i<240;i++){
   const s=f.step(fault==='manual'?{emergency:true}:fault==='dead-man'?{deadMan:true}:{});
   if(s.porpoising.state==='Airborne'&&previous.porpoising.state==='Airborne'){assert(s.porpoising.velocity.y<previous.porpoising.velocity.y);airFrames++;}
   previous=s;
  }
  assert(airFrames>60,fault);assert.equal(previous.porpoising.impacts,1,fault);assert.equal(previous.porpoising.altitude,0,fault);
  if(fault!=='release')assert(previous.emergency,fault);
  assert.notEqual(previous.porpoising.state,'Impact',fault+' recovery cannot remain frozen');assert.equal(previous.porpoising.recovery,0);
 }
});

test('repeated normal-input breaches have one event each and reset clears transient flight state',()=>{
 const f=make();dive(f);f.run(7,{breach:true});assert.equal(f.controller.snapshot().porpoising.impacts,1);
 dive(f);f.run(7,{breach:true});const p=f.controller.snapshot().porpoising;assert.equal(p.breaches,2);assert.equal(p.impacts,2);assert.equal(p.event.sequence,4);
 f.controller.reset(0,-14,0);const reset=f.controller.snapshot();assert.equal(reset.porpoising.state,'Surface');assert.equal(reset.porpoising.altitude,0);assert.equal(reset.porpoising.event,null);assert.equal(reset.porpoising.breaches,0);
 const shallow=impactResponse(9,2),steep=impactResponse(3,11);assert(!shallow.steep&&steep.steep);assert(steep.horizontalSpeed/3<shallow.horizontalSpeed/9);assert(steep.downwardSpeed<11&&shallow.downwardSpeed<2);
});

test('cinematic breaches use the same evolving mesh height/normal as rendering and remain bounded at every tested rate',()=>{
 for(const rate of [30,60,120]){
  const f=make(rate,true);dive(f);let maxHeight=0,sawImpact=false;
  for(let i=0;i<rate*6;i++){
   const s=f.step({breach:true}),p=s.porpoising,water=f.env.surface(s.pose.x,s.pose.z,p.clock);
   assert.equal(water.kind,'authored-training-wave-mesh');
   if(p.state==='Airborne'){
    assert.equal(p.surfaceDatum,'authored-training-wave-mesh');assert(Math.abs(p.surfaceHeight-water.height)<2e-6);assert(Math.abs(p.altitude-(p.worldHeight-water.height))<2e-6);assert(p.exitSpeed>=8&&p.exitVerticalSpeed>=8);maxHeight=Math.max(maxHeight,p.altitude);
   }
   if(p.state==='Impact')sawImpact=true;
  }
  assert(maxHeight>6&&maxHeight<7.2);assert(sawImpact);assert.equal(f.controller.snapshot().emergency,null);
 }
});

test('pooled sheeting/splash events and vessel height follow the live flight with stable pause and bounded resources',()=>{
 const scene=new T.Scene(),visual=createSeabreacherZVisual(),effects=createSeabreacherBreachEffects(scene),f=make();scene.add(visual.root);dive(f);let s=launch(f);
 visual.apply(s,0);effects.update(s);assert.equal(visual.root.position.y,s.porpoising.worldHeight);assert(effects.snapshot().visibleDroplets>0);assert(effects.snapshot().visibleSheets>0);assert(effects.snapshot().drawCalls<=2);
 const drops=scene.getObjectByName('Pooled breach splash droplets'),before=Array.from(drops.instanceMatrix.array);effects.update(s);assert.deepEqual(Array.from(drops.instanceMatrix.array),before);
 effects.update(s,true);assert(effects.snapshot().visibleDroplets<=12&&effects.snapshot().visibleSheets<=2);
 for(let i=0;i<240;i++){s=f.step({});effects.update(s);}assert.equal(effects.snapshot().eventsSeen,2);assert.equal(effects.snapshot().poolCapacity,108);assert.equal(s.porpoising.impacts,1);
 effects.dispose();visual.dispose();assert.equal(scene.children.length,0);
});

test('impact smoothly restores control over half a second and emergency keeps it suppressed',()=>{
 const f=make(120);dive(f);launch(f);let entry;
 for(let i=0;i<480;i++){const s=f.step({});if(s.porpoising.state==='Impact'){entry=s;break;}}
 assert(entry);let previous=entry,early=0,late=0,weights=[];
 for(let i=0;i<60;i++){
  const s=f.step({steer:1,throttle:1,dive:1}),delta=s.pose.heading-previous.pose.heading;
  if(i<12)early+=delta;if(i>=48)late+=delta;weights.push(s.porpoising.controlBlend);previous=s;
 }
 assert(early>0&&late>early*5,'Input response must rise smoothly instead of locking out then switching on');
 const heading=previous.pose.heading-entry.pose.heading;assert(heading>.14&&heading<.20,'Only the gradually restored steering authority applies');
 assert(previous.targetDepth>.15&&previous.targetDepth<.25,'Dive input is restored with the same bounded blend');
 for(let i=1;i<weights.length;i++)assert(weights[i]>=weights[i-1]);assert.equal(weights.at(-1),1);
 const emergency=make(120);dive(emergency);launch(emergency);let impact;
 for(let i=0;i<480;i++){const s=emergency.step({emergency:true});if(s.porpoising.state==='Impact'){impact=s;break;}}
 assert(impact);const stopped=emergency.run(.5,{throttle:1,steer:1,dive:1});assert.equal(stopped.pose.heading,impact.pose.heading);assert.equal(stopped.targetDepth,0);assert(stopped.speed<=impact.speed);assert.equal(stopped.porpoising.controlBlend,0);
});


test('environment-denied impact expires its recovery and pooled effects without moving in unknown water',()=>{
 const f=make(),scene=new T.Scene(),effects=createSeabreacherBreachEffects(scene);dive(f);effects.update(launch(f));f.env.sample=()=>undefined;
 let contact=null,previous=f.controller.snapshot();
 for(let i=0;i<360;i++){
  const s=f.step({});effects.update(s);if(s.porpoising.impacts&&!contact)contact={...s.pose};if(contact)assert.deepEqual(s.pose,contact);previous=s;
 }
 assert(contact);assert.equal(previous.mode,'emergency-hold');assert.equal(previous.porpoising.state,'Surface');assert.equal(previous.porpoising.recovery,0);assert.equal(effects.snapshot().visibleDroplets,0);assert.equal(effects.snapshot().visibleSheets,0);effects.dispose();
});
