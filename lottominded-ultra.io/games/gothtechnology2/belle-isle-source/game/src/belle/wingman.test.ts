import test from 'node:test';
import assert from 'node:assert/strict';
import {WingmanLink,WINGMAN,parseWingmanSnapshot,wingmanDraftStrength,type WingmanRider} from './wingman.ts';
import {HoverController,type HoverInput} from './hoverController.ts';
import {HOVER_TOP_SPEED} from './speedUnits.ts';
import type {ParkTerrain} from './terrain.ts';

function pair():[WingmanRider,WingmanRider]{return [12,0].map((z,i)=>({id:'pilot-'+i,x:0,y:10,z,heading:0,speed:18,airborne:true,active:true,connected:true,requestBoost:false,brake:false,throttle:1})) as [WingmanRider,WingmanRider];}
function run(link:WingmanLink,seconds:number,riders:readonly WingmanRider[],hz=120){for(let i=0;i<Math.round(seconds*hz);i++)link.advance(1/hz,riders);return link.snapshot();}
function charged(){const link=new WingmanLink();run(link,5,pair());return link;}
const requests=(riders=pair())=>riders.map(r=>({...r,requestBoost:true}));

test('trailing flight earns a capped shared reserve with a real leader and follower',()=>{
 const link=new WingmanLink(),riders=pair();assert.equal(wingmanDraftStrength(riders[1],riders[0]),1);
 const half=run(link,4,riders);assert(half.energy>.4&&half.energy<.6);assert.equal(half.drafting,'pilot-1');assert.equal(half.leader,'pilot-0');assert(half.ready);
 assert.equal(run(link,20,riders).energy,1);assert.equal(link.snapshot().boost,0);
});

test('side by side, opposing, distant, high, stationary, braking or blocked riders cannot draft',()=>{
 for(const change of [{x:8},{z:16},{z:-40},{heading:Math.PI},{y:14},{speed:0},{speed:40},{brake:true},{airborne:false},{active:false},{connected:false},{collision:true}]){
  const riders=pair();riders[1]={...riders[1],...change};const link=new WingmanLink();
  assert.equal(run(link,2,riders).energy,0,JSON.stringify(change));
 }
 const link=new WingmanLink();for(let i=0;i<240;i++)link.advance(1/120,pair(),false,()=>false);assert.equal(link.snapshot().energy,0,'scenery blocks the wake');
});

test('both pilots must coordinate a fresh request before the pool supplies a smooth boost',()=>{
 const link=charged(),riders=pair();riders[0]={...riders[0],requestBoost:true};
 const waiting=run(link,.2,riders);assert(waiting.waitingForPartner);assert.equal(waiting.boost,0);
 const before=waiting.energy,first=link.advance(1/120,requests());assert(first.engaged);assert(first.boost>0&&first.boost<.02,'combined thrust eases in');
 const full=run(link,.5,requests());assert(full.boost>.95);assert(full.energy<before);
 const released=link.advance(1/120,pair());assert(!released.engaged);assert(released.boost>0&&released.boost<full.boost,'ordinary release eases out');
 assert.equal(run(link,.75,pair()).boost,0);
});

test('a stale held request cannot activate with a much later teammate press',()=>{
 const link=charged(),riders=pair();riders[0]={...riders[0],requestBoost:true};run(link,1,riders);
 const late=run(link,.5,requests());assert.equal(late.boost,0);assert(!late.engaged);
 run(link,1,pair());assert(link.advance(1/120,requests()).engaged);
});

test('shared boost has a finite energy budget and cannot recharge itself while held',()=>{
 const link=charged(),before=link.snapshot().energy;let impulse=0;
 for(let i=0;i<1200;i++){const state=link.advance(1/120,requests());impulse+=state.boost/120;assert(state.energy>=0&&state.energy<=1);assert(state.boost>=0&&state.boost<=1);}
 assert.equal(link.snapshot().energy,0);assert.equal(link.snapshot().boost,0);assert(!link.snapshot().engaged);
 assert(impulse*WINGMAN.drainPerSecond<=before+1e-9,'thrust cannot exceed earned charge');
});

test('pause, disconnect, changed teammate and recovery cannot replay a charged request',()=>{
 const link=charged();run(link,.3,requests());const energy=link.snapshot().energy;
 const paused=link.advance(10,requests(),true);assert.equal(paused.energy,energy);assert.equal(paused.boost,0);assert.equal(paused.draftStrength,0);assert(!paused.ready);
 assert.equal(run(link,.5,requests()).boost,0,'held buttons cannot rearm after pause');
 run(link,1,pair());assert(link.advance(1/120,requests()).engaged);
 const gone=pair();gone[1]={...gone[1],connected:false};assert.equal(link.advance(1/120,gone).energy,0);
 run(link,4,pair());const replacement=pair();replacement[1]={...replacement[1],id:'new-pilot'};assert(link.advance(1/120,replacement).energy<.002);
 link.reset();assert.deepEqual(link.snapshot(),new WingmanLink().snapshot());
});

test('unsafe flight cancels the shared boost for both pilots immediately',()=>{
 for(const change of [{brake:true},{collision:true},{airborne:false},{active:false},{throttle:-1},{x:80},{heading:Math.PI}]){
  const link=charged();run(link,.3,requests());const riders=requests();riders[1]={...riders[1],...change};
  const state=link.advance(1/120,riders);assert.equal(state.boost,0,JSON.stringify(change));assert(!state.engaged);assert.equal(state.draftStrength,0);
 }
});

test('pool accounting and coordinated envelopes are stable at different render rates',()=>{
 const simulate=(hz:number)=>{const link=new WingmanLink();run(link,4,pair(),hz);run(link,.5,requests(),hz);run(link,.5,pair(),hz);return link.snapshot();};
 const baseline=simulate(120);for(const hz of [30,60,90,144])assert.deepEqual(simulate(hz),baseline);
});

test('bad time, malformed poses and untrusted extra energy fields cannot create charge',()=>{
 const link=new WingmanLink();for(const seconds of [-1,NaN,Infinity])assert.throws(()=>link.advance(seconds,pair()));
 const invalid=pair();invalid[0]={...invalid[0],x:NaN};assert.equal(link.advance(.25,invalid).energy,0);
 const spoofed=pair().map(r=>({...r,speed:0,energy:1,boost:1,requestBoost:true}));assert.equal(run(link,2,spoofed).boost,0);assert.equal(link.snapshot().energy,0);
 assert(link.advance(100,pair()).energy<=.031,'stalls cannot award unbounded catch-up charge');
 const exposed=link.snapshot() as {energy:number};exposed.energy=1;assert(link.snapshot().energy<.031);
});

test('display snapshots validate numbers, teammate identities and isolated copied state',()=>{
 const state=charged().snapshot(),decoded=parseWingmanSnapshot(state);assert.deepEqual(decoded,state);
 for(const change of [{energy:4},{boost:NaN},{cooldown:Infinity},{pair:['a','a']},{leader:'outsider'},{drafting:null},{version:2},{ready:'yes'}])assert.equal(parseWingmanSnapshot({...state,...change}),null);
 assert.equal(parseWingmanSnapshot(null),null);
});

const terrain={height:()=>2,land:()=>true,obstructed:()=>false,raycastFlight:()=>null} as unknown as ParkTerrain;
const idle:HoverInput={throttle:0,steer:0,lift:0,brake:false,boost:false};
function flight(){const c=new HoverController(terrain,{x:0,z:0,heading:0});assert(c.startFlight({x:0,y:10,z:0,heading:0}));return c;}
function fly(c:HoverController,seconds:number,input:HoverInput){for(let i=0;i<Math.round(seconds*120);i++)c.advance(1/120,input);}

test('shared thrust stays inside the existing hover boost and speed limits without stacking',()=>{
 const personal=flight(),shared=flight(),both=flight();
 for(const c of [personal,shared,both])fly(c,1.5,{...idle,throttle:1});
 for(let i=0;i<480;i++){
  personal.advance(1/120,{...idle,throttle:1,boost:true});shared.advance(1/120,{...idle,throttle:1,wingmanBoost:1});both.advance(1/120,{...idle,throttle:1,boost:true,wingmanBoost:1});
  assert.deepEqual(both.pose,personal.pose);assert.deepEqual(shared.pose,personal.pose);
 }
 fly(shared,20,{...idle,throttle:1,wingmanBoost:500});assert(shared.pose.speed<=HOVER_TOP_SPEED+1e-9);
 const speed=shared.pose.speed;shared.advance(.1,{...idle,throttle:1,brake:true,wingmanBoost:1});assert(shared.pose.speed<=speed-1.79);assert.equal(shared.wingmanBoost,0);
 shared.stop();assert.equal(shared.wingmanBoost,0);assert.equal(shared.pose.speed,0);
});

test('shared boost cannot defeat neutral, clutch, reverse or the obstacle sweep',()=>{
 for(const extra of [{throttle:0},{throttle:-1},{clutch:1},{wingmanBoost:NaN}]){
  const c=flight();c.advance(.1,{...idle,throttle:1,wingmanBoost:1,...extra});assert.equal(c.wingmanBoost,0);
 }
 const wall={...terrain,raycastFlight:(o:{z:number},d:{z:number},max:number)=>d.z>0&&o.z+max>=12?Math.max(0,12-o.z):null} as unknown as ParkTerrain;
 const c=new HoverController(wall,{x:0,z:0,heading:0});assert(c.startFlight({x:0,y:10,z:0,heading:0}));
 fly(c,5,{...idle,throttle:1,wingmanBoost:1});assert(c.pose.z+1.3<=12.001);assert.equal(c.pose.speed,0);assert(c.collision);assert.equal(c.wingmanBoost,0);
});
