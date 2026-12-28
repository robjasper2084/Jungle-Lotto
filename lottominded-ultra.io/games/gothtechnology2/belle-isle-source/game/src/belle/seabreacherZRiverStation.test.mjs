import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {BOAT_CLUB,clubWorld} from './boatClubPlan.ts';
import {mappedExclusions,polygonTouchesRect} from './seabreacherZGeography.mjs';
import {RiverHullMotion} from './riverHullMotion.mjs';
import {nearbyFish} from './seabreacherZObservatory.mjs';
import {createUnifiedRiverVolume} from './unifiedRiverVolume.mjs';
import {RiverExpedition,RIVER_DOCK,RIVER_DOME,stationClear,stationContact,stationAvailable,canLatch,serviceVessel} from './seabreacherZRiverStation.mjs';

const map=JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8'));
const excluded=mappedExclusions({...map,outerIslets:map.outerIslets??[],landPolygons:map.landPolygons??[]});
const fixture=(extra={})=>createUnifiedRiverVolume({wet:()=>true,bed:()=>5.49,
 excluded:b=>excluded.some(p=>p.bounds.minX<=b.maxX&&p.bounds.maxX>=b.minX&&p.bounds.minZ<=b.maxZ&&p.bounds.maxZ>=b.minZ&&polygonTouchesRect(p.ring,b)),
 solidRay:()=>null,trafficRay:()=>null,surfaceSweep:()=>true,...extra});
const neutral={throttle:0,steer:0,heave:0,side:0,roll:0};
function model(offset=0,volume=fixture()){
 const start=clubWorld(23+offset,44.8);
 const h=new RiverHullMotion(start.x,start.z,BOAT_CLUB.heading,{x:.1,y:.32});
 const exp=new RiverExpedition(volume);
 let blocked=false;
 function tick(dt=1/60,input=neutral){
  const prev=h.alt,cmd=exp.helm(h.snapshot(),input,dt,false);
  const s=h.advance(dt,cmd,{sample:volume.sample,dock:()=>RIVER_DOCK,
   sweep:(a,b)=>!blocked&&stationClear(a,b,prev,h.alt,h.pitch,h.sweepExtent)&&volume.sweep(a,b,prev,h.alt,h.pitch,h.sweepExtent)});
  if(cmd.brake&&!h.alt)h.speed*=Math.exp(-3*dt);
  exp.after(s,s.collision);return s;
 }
 return {h,exp,tick,block:v=>blocked=v};
}
for(const offset of [-2.49,2.49])for(const hz of [60,120]){
 test('normal berth approach, standoff, walking, release and recovery '+offset+' at '+hz+' Hz',()=>{
  const {h,exp,tick}=model(offset);assert.equal(exp.available,true);
  exp.visit(h.snapshot());assert.equal(exp.walk,null);
  exp.request(h.snapshot());
  for(let i=0;i<hz*50&&!h.docked;i++){
   const s=tick(1/hz);assert.equal(s.collision,false);
   assert(s.pose.depth<=s.depthLimit);
  }
  assert.equal(h.docked,RIVER_DOCK.id,JSON.stringify(h.snapshot()));
  const p={...h.pose};exp.visit(h.snapshot());
  for(let i=0;i<hz*3;i++)tick(1/hz,{...neutral,throttle:1});
  assert.equal(exp.walk.z,1);assert.deepEqual(h.pose,p);
  exp.visit(h.snapshot());exp.request(h.snapshot());tick();
  assert.equal(h.docked,null);assert.equal(exp.walk,null);
  for(let i=0;i<420;i++)tick(1/60,{...neutral,emergency:true});
  assert.equal(h.mode,'emergency-surface');assert(h.pose.depth<.009);
 });
}
test('hull, camera and aerial clearance use the station footprint without blocking surface travel',()=>{
 const a={...clubWorld(12,62),depth:3.25},b={...clubWorld(12,90),depth:3.25};
 assert(!stationClear(a,b,0,0,0));assert(stationClear(a,RIVER_DOCK,0,0,0));
 assert(stationClear({...a,depth:0},{...b,depth:0},0,0,0));
 assert(!stationClear({...a,depth:0},{...b,depth:0},0,0,0,3));
 assert(stationContact({...a,y:-3},{...b,y:-3},.18,.18)>0);
 assert.equal(stationContact({...a,y:0},{...b,y:0},.18,.18),null);
 assert(!stationClear({...RIVER_DOME,depth:0},RIVER_DOME,0,0,0));
});
test('no placement over unknown or excluded water, and a moving obstruction cancels guidance',()=>{
 for(const volume of [fixture({bed:()=>null}),fixture({excluded:()=>true}),fixture({bed:()=>4}),fixture({bed:()=>16})]){
  assert(!stationAvailable(volume));const {exp,h}=model(0,volume);exp.request(h.snapshot());assert(!exp.guide);
 }
 const {exp,h,tick,block}=model();exp.request(h.snapshot());tick();const p={...h.pose};block(true);
 assert(tick().collision);assert(!exp.guide);assert.equal(h.docked,null);assert.deepEqual(h.pose,p);
});
test('manual override and faults preempt assist, hold, trim and station entry',()=>{
 const {h,exp,tick}=model();exp.request(h.snapshot());tick();tick(1/60,{...neutral,steer:.4});assert(!exp.guide);
 exp.request(h.snapshot());tick(1/60,{...neutral,deadMan:true});assert(!exp.guide);assert(h.emergency);
 const s={...h.snapshot(),pose:{...RIVER_DOCK},emergency:null,speed:0,verticalSpeed:0};
 assert(canLatch(s));assert(!canLatch({...s,sideSpeed:.6}));assert(!canLatch({...s,stunt:true}));
 assert(!canLatch({...s,pose:{...s.pose,heading:0}}));assert(!canLatch({...s,emergency:'manual'}));
 exp.visit({...s,docked:'another-dock',mode:'docked'});assert(!exp.walk);
});
test('hold uses controlled heave and differential trim, releases to the original controls',()=>{
 const {h,exp,tick}=model();tick();exp.hover=2.7;exp.trim=.9;
 for(let i=0;i<540;i++)tick();
 assert(Math.abs(h.pose.depth-2.7)<.02);assert(h.foreBallast>h.aftBallast&&h.pitch<0);
 exp.trim=-1;for(let i=0;i<180;i++)tick();assert(h.foreBallast<h.aftBallast&&h.pitch>0);
 exp.hover=null;exp.trim=0;
 // Compare the released helm directly to the ordinary unassisted pilot.
 const reference=new RiverHullMotion(h.pose.x,h.pose.z,h.pose.heading,h.current);
 reference.pose.depth=h.pose.depth;reference.verticalSpeed=h.verticalSpeed;
 reference.pitch=h.pitch;reference.plane=h.plane;
 const volume=fixture();
 for(let i=0;i<150;i++){
  const input={...neutral,heave:-1};
  tick(1/60,input);reference.advance(1/60,input,volume);
  assert.equal(h.pose.depth,reference.pose.depth);
 }
 assert(h.pose.depth<1.5);
});
test('life support service is bounded and never clears an active fault underwater',()=>{
 const {h}=model();Object.assign(h,{battery:.1,oxygen:.15,co2:.86,emergency:'battery',mode:'emergency-hold'});
 h.pose.depth=2;serviceVessel(h,20);assert.equal(h.battery,.1);assert.equal(h.emergency,'battery');
 h.pose.depth=0;h.mode='emergency-surface';serviceVessel(h,8);assert.equal(h.emergency,null);
 h.pose.depth=3.25;h.docked=RIVER_DOCK.id;h.mode='docked';serviceVessel(h,10);
 assert.deepEqual([h.battery,h.oxygen,h.co2],[1,1,0]);
});
test('only visible, active instances within seven metres dim the observation lamps',()=>{
 const p={x:5,z:30,depth:3},array=new Float32Array(48);
 const pool={visible:true,count:1,instanceMatrix:{array}},pools=new Set([pool]);
 array.set([5,-3,37.1],12);array.set([5,-3,37],28);
 assert(!nearbyFish(undefined,p));assert(!nearbyFish(pools,p));
 pool.count=2;assert(nearbyFish(pools,p));
 pool.visible=false;assert(!nearbyFish(pools,p));pool.visible=true;
 array[29]=-5;assert(!nearbyFish(pools,p));
 const {exp,h,tick}=model();exp.observe=true;tick();assert.equal(h.light,'survey');
 exp.observe=false;tick();assert.equal(h.light,'off');
});
test('emergency from the habitat exits walk mode and holds under blocked traffic until clear',()=>{
 const {h,exp,tick,block}=model();Object.assign(h.pose,RIVER_DOCK);h.pose.depth=3.25;
 exp.request(h.snapshot());tick();exp.visit(h.snapshot());assert(exp.walk);
 exp.observe=true;block(true);tick(1/60,{...neutral,emergency:true});
 assert(!exp.walk);assert(!h.docked);assert.equal(h.mode,'emergency-hold');
 assert.equal(h.light,'off');assert.equal(h.pose.depth,3.25);assert(h.distress);
 block(false);for(let i=0;i<380;i++)tick();
 assert.equal(h.mode,'emergency-surface');assert(h.pose.depth<.009);
});
test('an obstruction in the final alignment segment prevents a latch',()=>{
 const {exp,h,tick}=model(0,fixture({trafficRay:(_o,_d,length)=>length>.2?.15:null}));
 Object.assign(h.pose,{...RIVER_DOCK,x:RIVER_DOCK.x-.4});
 assert(canLatch(h.snapshot()));exp.request(h.snapshot());tick();
 assert.equal(h.docked,null);assert.equal(h.pose.x,RIVER_DOCK.x-.4);
});
test('guidance is limited to nearby water and yields to an explicit leap',()=>{
 const {exp,h}=model();const s=h.snapshot();s.pose.z+=200;exp.request(s);assert(!exp.guide);
 exp.request(h.snapshot());assert(exp.guide);exp.helm(h.snapshot(),neutral,1/60,true);assert(!exp.guide);
});
