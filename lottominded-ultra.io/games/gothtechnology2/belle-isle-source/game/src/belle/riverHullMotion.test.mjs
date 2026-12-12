import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import * as T from 'three';
import {RiverHullMotion} from './riverHullMotion.mjs';
import {RiverLeapInput} from './unifiedRiverHydro.mjs';
import {surfaced} from './zFloat.mjs';
import {createRiverSpray} from './riverSpray.mjs';
import {createUnifiedRiverVolume} from './unifiedRiverVolume.mjs';
import {registerDisplayedWater,selectRiverHullView} from './displayedWater.ts';
import {updateDetroitRiverPresentation} from './detroitRiverEnvironment.ts';

const pilot=()=>new RiverHullMotion(0,0,0,new T.Vector2(-.34,.44));
const volume=createUnifiedRiverVolume({wet:()=>true,bed:()=>5.49,excluded:()=>false,solidRay:()=>null,trafficRay:()=>null,surfaceSweep:()=>true});
const step=(h,input={},hz=60)=>{
 const alt=h.alt;
 return h.advance(1/hz,input,{sample:volume.sample,breachClearance:volume.breachClearance,
  sweep:(a,b)=>volume.sweep(a,b,alt,h.alt,h.pitch,h.sweepExtent)});
};
const run=(h,input,seconds,hz=60)=>{
 for(let i=0;i<seconds*hz;i++)step(h,input,hz);
 return h.snapshot();
};
const throttle={throttle:1};

test('launch warmup uses the remaining moored lights and restores the island on failure',async()=>{
 // Exercise the actual preparation callback without importing the DOM or
 // the GLTF loader. The scene owns both berths and their original visibility.
 const source=readFileSync(new URL('./zHost.mjs',import.meta.url),'utf8');
 const begin=source.indexOf('launchPreparations.set(scene,');
 const end=source.indexOf('\n });',begin);
 assert(begin>=0&&end>begin);
 const scene=new T.Scene(),view=new T.PerspectiveCamera(),launchPreparations=new WeakMap();
 const slots=[0,1].map(()=>({group:new T.Group(),dock:{crafts:[{root:new T.Group()},{root:new T.Group()}]}}));
 for(const slot of slots){
  scene.add(slot.group);
  for(const {root} of slot.dock.crafts){root.add(new T.SpotLight(),new T.SpotLight());slot.group.add(root);}
 }
 slots[1].group.visible=false;
 const visibility=()=>slots.map(s=>[s.group.visible,...s.dock.crafts.map(c=>c.root.visible)]);
 const before=visibility();
 const loadSlot=async(slot,camera)=>{assert.equal(slot,slots[1]);assert.equal(camera,view);};
 runInNewContext(source.slice(begin,end+5),{scene,slots,launchPreparations,loadSlot});
 for(const index of [0,1,-1]){
  const pending=launchPreparations.get(scene)(index,view,async()=>{
   assert.deepEqual(visibility(),[[false,true,true],[true,index!==0,index!==1]]);
   let visible=0;scene.traverseVisible(o=>{if(o.isSpotLight)visible++;});
   assert.equal(visible,index===-1?4:2);
   if(index===1)throw Error('context lost');
  });
  if(index===1)await assert.rejects(pending,/context lost/);
  else await pending;
  assert.deepEqual(visibility(),before);
 }
});

test('river current loads a moving hull without moving it at idle or exceeding the speed limit',()=>{
 const h=pilot();
 run(h,{},2);assert.deepEqual(h.pose,{x:0,z:0,depth:0,heading:0});
 const s=run(h,throttle,3);
 assert(s.pose.x<-.25&&s.pose.z>16&&s.speed===8);
 assert(h.lift>.08&&h.lift<.12&&h.trim>.08&&h.trim<.12);
 const x=s.pose.x,z=s.pose.z;
 step(h,throttle);
 assert(Math.hypot(h.pose.x-x,h.pose.z-z)<=8/60+1e-10);
 run(h,{throttle:1,steer:1},.7);
 assert(h.slip<-.4&&h.roll<-.2);
 const before={...h.pose};
 const blocked=h.advance(1/60,throttle,{sample:volume.sample,sweep:()=>false});
 assert(blocked.collision);assert.deepEqual(h.pose,before);
 assert.equal(h.lift+h.trim+h.slip,0);
});

test('surface skip compresses on contact and returns to plane at 30, 60 and 120 Hz',()=>{
 for(const hz of [30,60,120]){
  const h=pilot();run(h,throttle,3,hz);h.surfaceLaunch(false);
  let peak=0,dunk=0,compression=0;
  const phases=new Set();
  for(let i=0;i<4*hz;i++){
   const s=step(h,throttle,hz);
   phases.add(s.mode);peak=Math.max(peak,s.alt);dunk=Math.max(dunk,s.pose.depth);compression=Math.min(compression,h.lift);
   assert(!s.collision&&Number.isFinite(s.pitch));
  }
  assert(peak>1.20&&peak<1.28&&dunk>.18&&dunk<.36&&compression<-.02);
  assert(phases.has('impact')&&phases.has('airborne'));
  assert.equal(h.pose.depth,0);assert(h.lift>.08&&!h.resurfacing);
 }
});

test('manual heave cancels the landing assist, powered breach still clears the surface',()=>{
 const h=pilot();run(h,throttle,3);h.surfaceLaunch(false);run(h,throttle,1.1);
 assert(h.resurfacing);run(h,{heave:1,dive:1},5);
 assert(!h.resurfacing&&h.pose.depth>=2.6&&h.pose.depth<=3.99+.0001);
 const leap=new RiverLeapInput();
 let peak=0;
 for(let i=0;i<360;i++){
  const s=step(h,leap.apply({},h.snapshot(),true).input);
  peak=Math.max(peak,s.alt);
 }
 assert(peak>2.5);
});

test('hull float uses the visible wave clock and reduced motion freezes its phase',()=>{
 const scene=new T.Scene(),surface=registerDisplayedWater(scene,{water:[],island:[],mainland:[],outerIslets:[]});
 const h=pilot(),ys=[];
 for(let i=0;i<240;i++){
  const t=i/60,visible=updateDetroitRiverPresentation(scene,t,false,true);
  const frame=selectRiverHullView(scene,surface,t,0,0);
  assert.equal(frame.time,visible.time);
  ys.push(h.contact(surfaced(step(h),h,1/60,t,(x,z)=>surface.height(x,z))).heave);
 }
 assert(Math.max(...ys)-Math.min(...ys)>.02);
 const phase=surface.snapshot().time,y=surface.height(0,0);
 updateDetroitRiverPresentation(scene,6,true,true);
 const frame=selectRiverHullView(scene,surface,6,0,0);
 assert(frame.reducedMotion);assert.equal(frame.time,phase);assert.equal(surface.height(0,0),y);
});

test('a planing hull throws a central stern jet and more spray to the outside of a turn',()=>{
 const scene=new T.Scene(),spray=createRiverSpray(scene),[points]=scene.children;
 const pos=points.geometry.getAttribute('position'),velocity=points.geometry.getAttribute('velocity');
 const p={x:0,z:0,depth:0,heading:0},flow={speed:8,yawRate:.7,sprayIntensity:.85,impactIntensity:0};
 spray(p,.1,false,0,0,0,flow,false);
 let stern=0,inside=0,outside=0;
 for(let i=0;i<points.geometry.drawRange.count;i++){
  if(pos.getZ(i)<-2&&Math.abs(pos.getX(i))<.4){stern++;continue;}
  if(pos.getX(i)<0)outside+=velocity.getY(i);else inside+=velocity.getY(i);
 }
 assert(stern>30);assert(outside>inside*1.4);
 spray.dispose();
});

test('spray pool emits at the shoulders, persists in world space, drains and respects reduced motion',()=>{
 const scene=new T.Scene(),spray=createRiverSpray(scene),[points]=scene.children;
 const p={x:0,z:0,depth:0,heading:0},flow={speed:8,yawRate:0,sprayIntensity:.8,impactIntensity:.8};
 const tick=(trigger=false,reduced=false)=>spray(p,1/60,trigger,0,.1,0,flow,reduced);
 const pos=points.geometry.getAttribute('position');
 tick();assert(points.visible&&points.geometry.drawRange.count>10);
 assert(pos.getX(0)*pos.getX(1)<0);
 p.z=20;p.depth=1;tick();
 assert(Math.abs(pos.getZ(0))<3);
 for(let i=0;i<100;i++)tick();
 assert(!points.visible);
 p.depth=0;tick(true);assert(points.geometry.drawRange.count>300);
 tick(true,true);assert(!points.visible);
 flow.speed=0;tick();assert(!points.visible);
 assert.equal(points.geometry.getAttribute('position'),pos);
 spray.dispose();assert.equal(scene.children.length,0);
});
