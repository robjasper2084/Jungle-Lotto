import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Group,Quaternion,SkinnedMesh,Vector3} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {ParkTerrain} from './terrain.ts';
import {DisplayedWaterSurface} from './displayedWater.ts';
import {PaddlePhysics} from './paddlePhysics.ts';
import {PaddleFishingSession} from './paddleFishing.ts';
import {fitPaddler} from './paddleRig.ts';

async function setup(kind:'canoe'|'kayak'='canoe'){
 const data=JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8'));
 const sim=new PaddlePhysics(kind,new ParkTerrain(data),new DisplayedWaterSurface(data,new ParkTerrain(data)));
 assert(sim.reset(3931,-193,-1.72));
 const file=readFileSync(new URL('../../public/exports/rigged-heroes/DS_Armored_Rider_01.glb',import.meta.url));
 const loader=new GLTFLoader();
 // Use the shipped skin and skeleton, without requiring a browser image decoder.
 loader.register(parser=>{
  parser.json.materials=parser.json.materials.map(()=>({}));
  return {name:'RigOnly'};
 });
 const actor=await loader.parseAsync(new Uint8Array(file).buffer,'');
 const rig=fitPaddler(sim,actor),paddle=rig.hull.getObjectByName(kind==='canoe'?'Ash beavertail paddle':'Carbon double paddle')!;
 // Actual reel seat and crank dimensions, without the browser textures.
 const rod=new Group(),crank=new Group(),knob=new Group();
 crank.position.set(.046,-.157,-.184);knob.position.set(.043,.057,0);
 crank.add(knob);rod.add(crank);
 const local=(v:Vector3)=>rig.hull.worldToLocal(v);
 const joint=(name:string)=>rig.rider.getObjectByName(name)!;
 const palm=(name:string)=>paddle.worldToLocal(joint(name+'Hand').localToWorld(new Vector3(0,.074,kind==='canoe'&&name==='Right'?.0305:.023)));
 const tick=(throttle:number,steer:number,session?:PaddleFishingSession,reduced=false)=>{
  sim.advance(1/60,throttle,steer,!!session);
  rig.update(rod,knob,session,reduced);
  rig.hull.updateMatrixWorld(true);
 };
 return {sim,rig,paddle,local,joint,palm,tick,rod,knob,crank};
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

for(const kind of ['canoe','kayak'] as const){
 test(kind+' gloves wrap the actual handles and follow the crank without wrist flips',async()=>{
  const {tick,sim,rig,paddle,joint,palm,rod,knob,crank}=await setup(kind);
  const session=new PaddleFishingSession();
  const hands=['Left','Right'].map(side=>{
   const hand=joint(side+'Hand'),elbow=joint(side+'ForeArm');
   const glove=joint(side+'ArticulatedGlove');
   assert(glove instanceof SkinnedMesh&&!glove.frustumCulled);
   return {side,hand,elbow,glove,last:new Quaternion(),prior:new Vector3()};
  });
  const q=new Quaternion(),w=new Vector3(),axis=new Vector3(),v=new Vector3();
  for(let i=0;i<550;i++){
   const motor=kind==='kayak'&&i>=190&&i<245;
   sim.motor=motor;
   const fishing=i>=295&&i<500;
   if(i===350)session.cast(.5,.5);
   if(i>=350&&i<410)session.tick(1/60,false);
   if(i>=410&&fishing){
    session.phase='reeling';session.age=(i-410)/60;session.tension=.9;
    crank.rotation.x+=7/60;
   }
   tick(i<120?1:i<190?-1:0,0,fishing?session:undefined);
   for(const {side,hand,elbow,glove,last,prior} of hands){
    const right=side==='Right';
    const wrist=hand.getWorldPosition(w);
    const forearm=axis.subVectors(wrist,elbow.getWorldPosition(v)).normalize();
    hand.getWorldQuaternion(q);
    assert(forearm.angleTo(v.set(0,1,0).applyQuaternion(q))<1.06,'wrist bends too far');
    assert(wrist.distanceTo(joint('Head').getWorldPosition(v))>.195,'wrist touches helmet');
    rig.hull.worldToLocal(wrist);
    q.premultiply(rig.hull.quaternion.clone().invert());
    if(i){
     assert(last.angleTo(q)<.3,'wrist rotates abruptly');
     assert(prior.distanceTo(wrist)<.08,'wrist jumps');
    }
    last.copy(q);prior.copy(wrist);
    if(i<190&&kind==='kayak'){
     assert(palm(side).distanceTo(v.set(right?-.32:.32,0,0))<.001);
     assert(axis.set(1,0,0).applyQuaternion(q).dot(v.set(1,0,0).applyQuaternion(paddle.quaternion))>.999);
    }
    if(i>=340&&fishing){
     const grip=hand.localToWorld(v.set(0,.074,.023));
     const target=right?knob.getWorldPosition(axis):rod.localToWorld(axis.set(0,0,-.1));
     assert(grip.distanceTo(target)<.001,'rod or crank slip');
    }
    if(i!==90)continue;
    // An exact bone target alone can hide fingers buried in the handle.
    // Measure skinned digit surfaces in the paddle's frame instead.
    const tBar=kind==='canoe'&&right;
    const radius=tBar?.024:kind==='kayak'?.016:.015;
    const points=glove.geometry.getAttribute('position'),skin=glove.geometry.getAttribute('skinIndex');
    const distances=new Map<string,number>();
    for(let j=0;j<points.count;j++){
     const bone=glove.skeleton.bones[skin.getX(j)].name;
     const digit=/Hand(Index|Middle|Ring|Pinky|Thumb)/.exec(bone)?.[1];
     if(!digit)continue;
     glove.applyBoneTransform(j,v.fromBufferAttribute(points,j));
     paddle.worldToLocal(glove.localToWorld(v));
     const d=Math.hypot(tBar?v.x+.736:v.y,v.z);
     distances.set(digit,Math.min(d,distances.get(digit)??Infinity));
    }
    assert.equal(distances.size,5);
    for(const [digit,d] of distances)assert(d>radius-.003&&d<radius+.005,side+digit+' misses handle at '+d);
   }
  }
 });
}
