import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {rideFrameSlot} from './frameBudget.ts';

// Execute the actual main-loop branch, with a recording renderer boundary.
// These deterministic callbacks test scheduling and clock ownership, not GPU FPS.
const main=readFileSync(new URL('./main.ts',import.meta.url),'utf8');
const start=main.indexOf('  if(wintergarden?.active){');
const end=main.indexOf(' // Keep the actual first island frame.',start);
assert(start>=0&&end>start,'Missing Wintergarden integration branch');
const branch=main.slice(start,end);

function fixture(cap=90,overrides={}){
 const draws=[],outside=[];
 const state={
  cap,previous:0,lastRender:0,lastInteriorFrame:0,lastMeasurementEligible:true,
  resetFrameClock:false,document:{hidden:false},renderFocused:true,reduced:false,
  first:false,cadillac:undefined,blocked:()=>false,photo:undefined,
  dashboardRadio:{sync(car,inside){assert.equal(car,undefined);assert.equal(inside,false);}},
  renderer:{},world:{sky:{nightAmount:{value:.4}}},rideFrameSlot,seabreacherReview:undefined,
  wintergarden:{active:true,frame(renderer,dt,night,reduced){
   draws.push({now:state.now,renderer,dt,night,reduced});
  }},
  exterior(now){outside.push(now);},...overrides,
 };
 const context=vm.createContext(state);
 const frame=vm.runInContext(`(function frame(now){${branch}\nexterior(now);})`,context);
 return {state,draws,outside,tick(now){state.now=now;frame(now);}};
}

test('the real interior branch delivers each cap across display callback rates',()=>{
 for(const cap of [30,60,90])for(const hz of [60,90,120,144]){
  const f=fixture(cap);
  for(let tick=1;tick<=hz*10;tick++)f.tick(tick*1000/hz);
  assert.equal(f.draws.length,Math.min(cap,hz)*10,`${cap} cap on ${hz} Hz`);
  assert(Math.abs(f.draws.reduce((sum,d)=>sum+d.dt,0)-10)<1e-9,'elapsed simulation time stays ten seconds');
  assert.equal(f.state.lastInteriorFrame,10_000);
  assert.equal(f.state.lastMeasurementEligible,false);
  assert.equal(f.outside.length,0);
 }
});

test('90 on 120 Hz uses actual render intervals rather than scheduled slots for movement',()=>{
 const f=fixture();
 for(let tick=1;tick<=120;tick++)f.tick(tick*1000/120);
 let previous=0;
 for(const draw of f.draws){
  assert.equal(draw.dt,(draw.now-previous)/1000);
  assert.strictEqual(draw.renderer,f.state.renderer);
  assert.equal(draw.night,.4);
  assert.equal(draw.reduced,false);
  previous=draw.now;
 }
 assert.equal(f.draws.length,90);
 assert.deepEqual([...new Set(f.draws.map(draw=>Math.round(draw.dt*1e6)))].sort((a,b)=>a-b),[8333,16667]);
});

test('a long gap renders once with the existing movement clamp and no catch-up burst',()=>{
 const f=fixture();
 f.tick(20);
 f.tick(1_000);
 assert.equal(f.draws.length,2);
 assert.equal(f.draws[1].dt,.05);
 assert.equal(f.state.lastRender,1_000);
 f.tick(1_000);f.tick(1_001);
 assert.equal(f.draws.length,2);
 f.tick(1_012);
 assert.equal(f.draws.length,3);
 assert.equal(f.draws[2].dt,.012);
});

test('hidden and unfocused interiors do not render or consume a pending clock reset',()=>{
 for(const condition of ['hidden','unfocused']){
  const f=fixture(90,{resetFrameClock:true});
  if(condition==='hidden')f.state.document.hidden=true;
  else f.state.renderFocused=false;
  f.tick(1_000);
  assert.equal(f.draws.length,0);
  assert.equal(f.state.previous,1_000);
  assert.equal(f.state.lastRender,0);
  assert.equal(f.state.lastInteriorFrame,0);
  assert.equal(f.state.resetFrameClock,true);
  assert.equal(f.state.lastMeasurementEligible,false);
 }
});

test('resuming after suspended callbacks resets movement time before drawing',()=>{
 const f=fixture();
 f.tick(20);
 f.state.resetFrameClock=true;
 // No hidden RAF callback is assumed: browsers can suspend them completely.
 f.tick(60_000);
 assert.equal(f.draws.length,2);
 assert.equal(f.draws[1].dt,0,'background time cannot advance walking or the elevator');
 assert.equal(f.state.previous,60_000);
 assert.equal(f.state.lastInteriorFrame,60_000);
 assert.equal(f.state.resetFrameClock,false);
 f.tick(60_012);
 assert.equal(f.draws[2].dt,.012);
});

test('reduced motion and day/night input reach the same interior render boundary',()=>{
 const f=fixture(60,{reduced:true});
 f.state.world.sky.nightAmount.value=.83;
 f.tick(17);
 assert.equal(f.draws.length,1);
 assert.equal(f.draws[0].reduced,true);
 assert.equal(f.draws[0].night,.83);
});

test('leaving the interior preserves the exterior clock reset and measurement boundary',()=>{
 const f=fixture();
 f.tick(20);
 f.state.wintergarden.active=false;
 f.state.resetFrameClock=true;
 const previous=f.state.previous,lastRender=f.state.lastRender,lastInteriorFrame=f.state.lastInteriorFrame;
 f.tick(40);
 assert.deepEqual(f.outside,[40]);
 assert.equal(f.draws.length,1);
 assert.equal(f.state.previous,previous);
 assert.equal(f.state.lastRender,lastRender);
 assert.equal(f.state.lastInteriorFrame,lastInteriorFrame);
 assert.equal(f.state.resetFrameClock,true);
 assert.equal(f.state.lastMeasurementEligible,false);
});

test('switching between the supported caps keeps actual elapsed time and stays bounded',()=>{
 const f=fixture(90);
 let previous=0;
 for(let tick=1;tick<=360;tick++){
  if(tick===121)f.state.cap=30;
  if(tick===241)f.state.cap=60;
  f.tick(tick*1000/120);
 }
 for(const draw of f.draws){
  assert.equal(draw.dt,(draw.now-previous)/1000);
  assert(draw.dt>0&&draw.dt<=.05);
  previous=draw.now;
 }
 assert.equal(f.draws.filter(d=>d.now<=1_000).length,90);
 assert.equal(f.draws.filter(d=>d.now>1_000&&d.now<=2_000).length,30);
 assert.equal(f.draws.filter(d=>d.now>2_000).length,60);
 assert(Math.abs(f.draws.reduce((sum,d)=>sum+d.dt,0)-3)<1e-9);
});
