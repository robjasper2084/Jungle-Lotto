import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Group,Quaternion,Vector3} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {ParkTerrain} from './terrain.ts';
import {DisplayedWaterSurface} from './displayedWater.ts';
import {PaddlePhysics} from './paddlePhysics.ts';
import {PaddleFishingSession} from './paddleFishing.ts';
import {fitPaddler} from './paddleRig.ts';

async function setup(){
 const data=JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8'));
 const sim=new PaddlePhysics('canoe',new ParkTerrain(data),new DisplayedWaterSurface(data,new ParkTerrain(data)));
 assert(sim.reset(3931,-193,-1.72));
 const file=readFileSync(new URL('../../public/exports/rigged-heroes/DS_Armored_Rider_01.glb',import.meta.url));
 const loader=new GLTFLoader();
 // Use the shipped skin and skeleton, without requiring a browser image decoder.
 loader.register(parser=>{
  parser.json.materials=parser.json.materials.map(()=>({}));
  return {name:'RigOnly'};
 });
 const actor=await loader.parseAsync(new Uint8Array(file).buffer,'');
 const rig=fitPaddler(sim,actor),paddle=rig.hull.getObjectByName('Ash beavertail paddle')!;
 const rod=new Group(),knob=new Group();knob.position.set(.08,-.08,0);rod.add(knob);
 const local=(v:Vector3)=>rig.hull.worldToLocal(v);
 const joint=(name:string)=>rig.rider.getObjectByName(name)!;
 const palm=(name:string)=>paddle.worldToLocal(joint(name+'Hand').localToWorld(new Vector3(0,.074,.023)));
 const tick=(throttle:number,steer:number,session?:PaddleFishingSession,reduced=false)=>{
  sim.advance(1/60,throttle,steer,!!session);
  rig.update(rod,knob,session,reduced);
  rig.hull.updateMatrixWorld(true);
 };
 return {sim,rig,paddle,local,joint,palm,tick};
}

test('solo paddler holds the T grip and shaft, braces both feet and lifts the blade on recovery',async()=>{
 const {sim,rig,local,joint,palm,tick}=await setup();
 const point=(name:string)=>local(joint(name).getWorldPosition(new Vector3()));
 const boots=['LeftFoot','RightFoot'].map(point);
 let prev=point('LeftHand'),prior=point('RightHand'),minYaw=1,maxYaw=-1;
 let heads=0,depth=0,lift=0;
 const initial=point('Head');
 for(let i=0;i<820;i++){
  tick(i<300?1:i<530?-1:i<730?1:0,i<530?0:i<630?-1:i<730?1:0);
  const a=palm('Left'),b=palm('Right');
  assert(a.x>-.25&&a.x<-.08&&Math.hypot(a.y,a.z)<.001);
  assert(b.distanceTo(new Vector3(-.736,0,0))<.001);
  const left=point('LeftHand'),right=point('RightHand');
  if(i)assert(Math.max(left.distanceTo(prev),right.distanceTo(prior))<.055);
  prev=left;prior=right;
  assert(point('LeftFoot').distanceTo(boots[0])<1e-4&&point('RightFoot').distanceTo(boots[1])<1e-4);
  const shoulders=point('LeftArm').sub(point('RightArm'));
  const yaw=Math.atan2(shoulders.z,shoulders.x);
  minYaw=Math.min(minYaw,yaw);maxYaw=Math.max(maxYaw,yaw);
  heads=Math.max(heads,point('Head').distanceTo(initial));
  if(i>90&&i<300){
   const blade=local(rig.blade.clone()),s=Math.sin(sim.strokePhase);
   if(s>.75){assert(blade.y<-.125);depth++;}
   if(s<-.75){assert(blade.y>.15);lift++;}
  }
 }
 assert(maxYaw-minYaw>.55&&heads>.08&&depth>25&&lift>25);
});

test('rod handoff is reversible, the shaft parks on the rail and idle motion respects reduced motion',async()=>{
 const {tick,paddle,joint,local,palm,rig}=await setup();
 const session=new PaddleFishingSession();
 const wrist=()=>local(joint('RightHand').getWorldPosition(new Vector3()));
 tick(0,0);
 let previous=wrist(),maxStep=0;
 for(let i=0;i<170;i++){
  tick(0,0,i<70||i>80&&i<90?session:undefined);
  const v=wrist();maxStep=Math.max(maxStep,v.distanceTo(previous));previous=v;
  if(i===64)assert(paddle.position.distanceTo(new Vector3(.45,.347,-.18))<.001);
 }
 assert(maxStep<.085,'right wrist jump '+maxStep);
 assert(palm('Right').distanceTo(new Vector3(-.736,0,0))<.001);
 tick(0,0,undefined,true);
 const q=joint('neck').quaternion.clone();
 for(let i=0;i<80;i++)tick(0,0,undefined,true);
 assert(q.angleTo(joint('neck').quaternion)<.0001);
 assert(Number.isFinite(rig.rider.getWorldQuaternion(new Quaternion()).w));
});
