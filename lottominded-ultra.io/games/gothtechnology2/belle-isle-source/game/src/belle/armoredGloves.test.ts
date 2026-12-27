import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {clone} from 'three/addons/utils/SkeletonUtils.js';
import {fitArmoredGloves} from '../../runtime/ride-core/src/armoredGloves.ts';
import {FingerPose} from '../../runtime/ride-core/src/fingerPose.ts';
import {applyOnFootRider} from '../../runtime/ride-core/src/onFootRider.ts';
import {createPose} from '../../runtime/ride-core/src/controller.ts';
import {BankAngler} from './fishingMotion.ts';
import {FishingSession} from './fishingPlan.ts';
import {fishingReel} from './fishingModels.ts';

async function actor(){
 const file=readFileSync(new URL('../../public/exports/rigged-heroes/DS_Armored_Rider_01.glb',import.meta.url));
 const loader=new GLTFLoader();
 loader.register(()=>({name:'GeometryOnly',loadTexture:()=>Promise.resolve(new T.Texture())}));
 return loader.parseAsync(new Uint8Array(file).buffer,'');
}

test('both armored gloves share fitted geometry between clones without scaling the source or sharing poses',async()=>{
 const {scene,animations}=await actor();
 const a=clone(scene),b=clone(scene);
 assert(!fitArmoredGloves(new T.Group()));
 assert(fitArmoredGloves(a)&&fitArmoredGloves(a)&&fitArmoredGloves(b));
 const fingers=new FingerPose(a,animations);
 assert.equal(fingers.jointCount,30);
 fingers.apply('MeleeFist');
 for(const side of ['Left','Right']){
  const hand=side+'Hand',glove=side+'ArticulatedGlove';
  const original=scene.getObjectByName(glove)!,first=a.getObjectByName(glove)!,second=b.getObjectByName(glove)!;
  assert(original instanceof T.SkinnedMesh&&first instanceof T.SkinnedMesh&&second instanceof T.SkinnedMesh);
  assert(Math.abs(scene.getObjectByName(hand)!.scale.x-1)<1e-6);
  assert.equal(a.getObjectByName(hand)!.scale.x,1.22);
  assert.notEqual(original.material,first.material);
  assert.notEqual(original.geometry,first.geometry);
  assert.equal(first.geometry,second.geometry);
  assert.notEqual(first.skeleton,second.skeleton);
  assert(a.getObjectByName(hand+'Index1')!.quaternion.angleTo(b.getObjectByName(hand+'Index1')!.quaternion)>.5);
  assert(!Array.isArray(first.material)&&first.material.vertexColors);
  assert(!first.frustumCulled&&first.geometry.index);
  const {position,normal,color,skinWeight,skinIndex}=first.geometry.attributes;
  assert.equal(color.count,position.count);
  const active=new Set<string>();
  for(let j=0;j<position.count;j++){
   assert(Math.abs(new T.Vector3().fromBufferAttribute(normal,j).length()-1)<1e-5);

   let sum=0;
   for(let k=0;k<4;k++){
    const w=skinWeight.getComponent(j,k);
    if(w>0)active.add(first.skeleton.bones[skinIndex.getComponent(j,k)].name);
    sum+=w;
   }
   assert(Math.abs(sum-1)<1e-6);
  }
  assert.equal(active.size,17); // sleeve, wrist, three joints per digit
 }
});

test('standing angler holds the cork and rotating knob without touching the visor',async()=>{
 const {scene:rider,animations}=await actor();
 const root=new T.Group(),ground=new T.Group(),lean=new T.Group(),vehicle=new T.Group();
 root.add(ground);ground.add(lean);lean.add(vehicle,rider);
 const mixer=new T.AnimationMixer(rider);mixer.clipAction(animations[0]).play();mixer.setTime(0);
 fitArmoredGloves(rider);
 const bones:{o:T.Object3D;p:T.Vector3;q:T.Quaternion}[]=[];
 rider.traverse(o=>{if(o instanceof T.Bone)bones.push({o,p:o.position.clone(),q:o.quaternion.clone()});});
 const bone=(n:string)=>rider.getObjectByName(n)!;
 const arms=['Left','Right'].map(s=>({upper:bone(s+'Arm'),knee:bone(s+'ForeArm'),foot:bone(s+'Hand')}));
 const rig={root,ground,lean,vehicle,rider,bones,walkStyle:'kimodo' as const,mountHeight:.296*.86,motionScale:1};
 const angler=new BankAngler({root,arms,fingers:new FingerPose(rider,animations)});
 const rod=new T.Group(),reel=fishingReel();reel.group.position.set(0,-.13,-.20);rod.add(reel.group);
 const s=new FishingSession(),pose=createPose();
 pose.footMode=2;pose.footBlend=1;
 const v=()=>new T.Vector3();
 for(const reduced of [false,true])for(const phase of ['casting','reeling'] as const){
  s.phase=phase;s.progress=.5;s.tension=.9;
  for(let j=0;j<125;j++){
   s.elapsed=s.age=j/60;
   if(phase==='reeling')reel.update(1/60,true);
   const p=angler.pose(pose,{id:'fish-here',name:'Bank',level:0,stand:[0,0],cast:[8,7]},s,reduced);
   root.rotation.y=p.headingY;
   applyOnFootRider(rig,p,reduced);
   assert(angler.grip(rod,reel.knob));
   const visor=bone('Head').getWorldPosition(v()).add(v().set(0,.065,0));
   arms.forEach(({foot,knee},i)=>{
    const wrist=foot.getWorldPosition(v()),palm=foot.localToWorld(v().set(0,.074,.023));
    const handle=i?reel.knob.getWorldPosition(v()):rod.localToWorld(v().set(0,0,-.1));
    assert(palm.distanceTo(handle)<.001,'grip slip');
    assert(visor.distanceTo(wrist)>.19&&visor.distanceTo(palm)>.19,'visor contact');
    assert(wrist.sub(knee.getWorldPosition(v())).angleTo(v().set(0,1,0).transformDirection(foot.matrixWorld))<.91,'folded wrist');
   });
  }
 }
});
