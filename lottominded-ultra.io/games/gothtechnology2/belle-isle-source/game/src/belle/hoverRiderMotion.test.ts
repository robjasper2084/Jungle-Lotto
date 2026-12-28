import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {clone} from 'three/addons/utils/SkeletonUtils.js';
import {fitBikeRider} from './bikeRiderKit.ts';
import {animeRider} from './referenceActors.ts';
import {HoverControls} from './hoverControls.ts';
import {HoverController,type HoverInput} from './hoverController.ts';
import type {ParkTerrain} from './terrain.ts';
import {HoverFirstPerson} from './hoverFirstPerson.ts';
import {HoverRiderMotion,HoverRiderRig} from './hoverRiderMotion.ts';

const terrain={land:()=>true,height:()=>2,raycastFlight:()=>null,obstructed:()=>false} as unknown as ParkTerrain;
const idle:HoverInput={throttle:0,steer:0,lift:0,brake:false,boost:false};
function flight(mode:'classic'|'drone'='drone',ground=false){
 const controller=new HoverController(terrain,{x:0,z:0,heading:0});controller.setMode(mode);
 if(!ground)assert(controller.startFlight({x:0,y:15,z:0,heading:0}));
 const motion=new HoverRiderMotion();motion.reset(controller.pose,controller.landed);return{controller,motion};
}
function advance(run:ReturnType<typeof flight>,seconds:number,input=idle,hz=60){
 for(let i=0;i<Math.round(seconds*hz);i++){run.controller.advance(1/hz,input);run.motion.update(1/hz,run.controller.pose,run.controller.landed,input.steer,true,false);}
 return{...run.motion.pose};
}

test('rider braces against real acceleration, then tucks at cruising speed',()=>{
 const run=flight();const launch=advance(run,.45,{...idle,throttle:1});
 assert(launch.pitch<-.025,'acceleration loads the rider backwards');
 const cruising=advance(run,3,{...idle,throttle:1});assert(cruising.pitch>.035,'steady speed brings a modest forward tuck');
 assert(Math.abs(cruising.lean)<.005,'straight flight must not generate sideways sway');
});

test('rider leans into both turn directions and looks ahead without banking at rest',()=>{
 for(const sign of [-1,1]){
  const run=flight();advance(run,3,{...idle,throttle:1});const turn=advance(run,1.5,{...idle,throttle:1,steer:sign});
  assert(turn.lean*sign>.08,'moving rider leans into the actual curved path');
  assert(turn.look*sign<-.06,'head looks in the steering direction');
  assert(turn.headRoll*turn.lean<0,'head partially counterbalances torso lean');
  const stopped=flight();const turning=advance(stopped,1.5,{...idle,steer:sign});
  assert(Math.abs(turning.lean)<.003,'turning on the spot must not imitate high-speed cornering');
 }
});

test('drone strafing gives an initial inertial body response which settles at constant speed',()=>{
 const run=flight();const moving=advance(run,.45,{...idle,strafe:1});assert(moving.lean<-.025);
 const settled=advance(run,3,{...idle,strafe:1});assert(Math.abs(settled.lean)<.006);
});

test('braking produces a forward brace for both classic and position-hold flight',()=>{
 for(const mode of ['classic','drone'] as const){
  const run=flight(mode);advance(run,5,{...idle,throttle:1});const before=run.motion.pose.pitch;
  const braking=advance(run,.2,{...idle,brake:true});assert(braking.pitch>before+.035,`${mode} must show a visible braking response`);
  advance(run,2,{...idle,brake:true});advance(run,3,idle);assert(Math.abs(run.motion.pose.pitch)<.003);assert(Math.abs(run.motion.pose.lean)<.003);
 }
});

test('takeoff and landing flex the seated rider, settle without oscillation and reset cleanly',()=>{
 const run=flight('classic',true);run.controller.launch();
 const takeoff=advance(run,.25);assert(takeoff.compression>.01);assert(takeoff.pitch<-.005);
 advance(run,3);run.controller.land();let compression=0;
 for(let i=0;i<360;i++){advance(run,1/60);compression=Math.max(compression,run.motion.pose.compression);}
 assert(run.controller.landed);assert(compression>.012);assert(run.motion.pose.compression<.001);
 run.motion.reset(run.controller.pose,run.controller.landed);assert.deepEqual(run.motion.pose,{lean:0,pitch:0,compression:0,headPitch:0,headRoll:0,look:0});
});

test('an old fast descent cannot amplify a later gentle landing after settled hover',()=>{
 const landing=(dive:boolean,settle:boolean,hz:number)=>{
  const motion=new HoverRiderMotion(),p={x:0,y:20,z:0,heading:0,speed:0,pitch:0,roll:0,lift:0,rpm:1};motion.reset(p,false);
  const fly=(seconds:number,lift:number)=>{for(let i=0;i<Math.round(seconds*hz);i++){p.lift=lift;p.y+=lift/hz;motion.update(1/hz,p,false,0,true,false);}};
  if(dive)fly(1,-8);
  if(settle){fly(2,0);fly(.3,-.2);}
  let compression=0;p.lift=0;
  for(let i=0;i<hz;i++){motion.update(1/hz,p,true,0,true,false);compression=Math.max(compression,motion.pose.compression);}
  return compression;
 };
 for(const hz of [30,60,120]){
  const gentle=landing(false,true,hz),oldDive=landing(true,true,hz),immediateImpact=landing(true,false,hz);
  assert(Math.abs(oldDive-gentle)<.002,`${hz} Hz: settled hover removes the old impact history`);
  assert(immediateImpact>gentle*2,`${hz} Hz: a genuinely immediate fast landing still has a stronger reaction`);
 }
});

test('paused poses freeze and reduced motion removes secondary reactions',()=>{
 const run=flight();advance(run,3,{...idle,throttle:1});advance(run,1,{...idle,throttle:1,steer:1});
 const before={...run.motion.pose};
 for(let i=0;i<100;i++)run.motion.update(.1,run.controller.pose,false,-1,false,false);
 assert.deepEqual(run.motion.pose,before);
 run.motion.update(.1,run.controller.pose,false,1,false,true);
 assert.deepEqual(run.motion.pose,{lean:0,pitch:0,compression:0,headPitch:0,headRoll:0,look:0});
 run.controller.stop();advance(run,2,idle);assert(Math.abs(run.motion.pose.pitch)<.003);assert(Math.abs(run.motion.pose.lean)<.003);
});

test('body motion remains consistent at 30, 60 and 120 simulation updates per second',()=>{
 const simulate=(hz:number)=>{
  const run=flight();const values=[];
  values.push(advance(run,1,{...idle,throttle:1},hz));values.push(advance(run,2,{...idle,throttle:1,steer:.7},hz));
  values.push(advance(run,.25,{...idle,brake:true},hz));values.push(advance(run,1,{...idle,strafe:-1,lift:1},hz));return values;
 };
 const reference=simulate(120);
 for(const hz of [30,60])for(const [i,pose] of simulate(hz).entries()){
  assert(Math.abs(pose.lean-reference[i].lean)<.012,`${hz} Hz lean phase ${i}`);
  assert(Math.abs(pose.pitch-reference[i].pitch)<.012,`${hz} Hz pitch phase ${i}`);
  assert(Math.abs(pose.compression-reference[i].compression)<.003,`${hz} Hz compression phase ${i}`);
 }
});

test('invalid telemetry, zero time and world relocation cannot leave NaN or a false impact',()=>{
 const run=flight();const before={...run.motion.pose};run.motion.update(0,run.controller.pose,false,1,true,false);assert.deepEqual(run.motion.pose,before);
 run.motion.update(.1,{...run.controller.pose,heading:NaN},false,Infinity,true,false);assert(Object.values(run.motion.pose).every(Number.isFinite));
 run.controller.pose.x=700;run.controller.pose.z=-300;run.motion.update(.1,run.controller.pose,false,0,true,false);
 assert(Math.abs(run.motion.pose.pitch)<.003);assert.equal(run.motion.pose.compression,0);
});

// Parse the shipped GLB's exact geometry, skin, transforms and animation. Only
// material references are replaced in this in-memory test fixture so Node does
// not need a DOM image decoder. This is rig verification, not a rendered proof.
async function readAsset(){
 const bytes=fs.readFileSync(new URL('../../public/belle/vehicles/hero-hoverbike.glb',import.meta.url)),jsonLength=bytes.readUInt32LE(12),data=JSON.parse(bytes.subarray(20,20+jsonLength).toString());
 data.materials=[{name:'Rig verification'}];for(const mesh of data.meshes)for(const primitive of mesh.primitives)primitive.material=0;
 const json=Buffer.from(JSON.stringify(data)),padded=Buffer.alloc(Math.ceil(json.length/4)*4,32);json.copy(padded);
 const binary=bytes.subarray(20+jsonLength),output=Buffer.alloc(20+padded.length+binary.length);
 output.write('glTF');output.writeUInt32LE(2,4);output.writeUInt32LE(output.length,8);output.writeUInt32LE(padded.length,12);output.writeUInt32LE(0x4e4f534a,16);padded.copy(output,20);binary.copy(output,20+padded.length);
 return new GLTFLoader().parseAsync(output.buffer.slice(output.byteOffset,output.byteOffset+output.byteLength),'');
}
const assetPromise=readAsset();
async function actualRider(fittedBars=false){
 const asset=await assetPromise,model=clone(asset.scene),mixer=new T.AnimationMixer(model),clip=asset.animations.find(c=>c.name.includes('Ride_Steer'))!;
 mixer.clipAction(clip).play();mixer.setTime(clip.duration*.5);model.updateMatrixWorld(true);
 const cockpit=fittedBars?new HoverFirstPerson(model.getObjectByName('HoverBikeRoot')!):undefined;
 const rig=HoverRiderRig.create(model);assert(rig);const controls=new HoverControls(model);assert.equal(rig.diagnostics.contacts,4);
 const controller=new HoverController(terrain,{x:0,z:0,heading:0});controller.setMode('drone');assert(controller.startFlight({x:0,y:15,z:0,heading:0}));
 const bar=model.getObjectByName('HandlebarPivot')!,barRest=bar.quaternion.clone(),q=new T.Quaternion(),axis=new T.Vector3(0,1,0);let steer=0;
 const place=()=>{const p=controller.pose;model.position.set(p.x,p.y,p.z);model.rotation.set(p.pitch,p.heading,p.roll,'YXZ');};
 place();rig.reset(controller.pose,controller.landed);
 const step=(input:HoverInput,dt=1/60,running=true,reduced=false)=>{
  if(running){controller.advance(dt,input);steer=T.MathUtils.damp(steer,input.steer,7,dt);bar.quaternion.copy(barRest).multiply(q.setFromAxisAngle(axis,-steer*.18));}
  place();if(running)controls.update(dt,controller.drive);rig.update(dt,controller.pose,controller.landed,steer,running,reduced,controls.pressure);
  cockpit?.update(controls,rig);
 };
 return{rig,model,controller,step,bar,barRest,place,controls,cockpit};
}
function bones(model:T.Object3D){const result:T.Bone[]=[];model.traverse(o=>{if((o as T.Bone).isBone)result.push(o as T.Bone);});return result;}
function boneSnapshot(model:T.Object3D){return bones(model).flatMap(b=>[...b.position.toArray(),...b.quaternion.toArray(),...b.scale.toArray()]);}
function weightedWorldBounds(model:T.Object3D,bone:T.Bone){
 const box=new T.Box3(),v=new T.Vector3();model.updateMatrixWorld(true);
 model.traverse(o=>{
  const mesh=o as T.SkinnedMesh;if(!mesh.isSkinnedMesh||mesh.name==='Hero_FPVArms')return;
  mesh.skeleton.update();const index=mesh.skeleton.bones.indexOf(bone),position=mesh.geometry.attributes.position,joints=mesh.geometry.attributes.skinIndex,weights=mesh.geometry.attributes.skinWeight;
  for(let i=0;i<position.count;i++)for(let j=0;j<4;j++)if(joints.getComponent(i,j)===index&&weights.getComponent(i,j)>.5){mesh.getVertexPosition(i,v).applyMatrix4(mesh.matrixWorld);box.expandByPoint(v);break;}
 });return box;
}

test('actual shipped gloves surround the grips and boot soles sit on the supports',async()=>{
 const {rig,model}=await actualRider();assert(rig.diagnostics.handError<.003);assert(rig.diagnostics.footError<.003);
 const rigBones=bones(model),hands=rigBones.filter(b=>b.name==='Hand_L'||b.name==='Hand_R'),feet=rigBones.filter(b=>/^Foot_[LR](?:_\d+)?$/.test(b.name));
 const grips=['Grip_L','Grip_R'].map(name=>model.getObjectByName(name)!.getWorldPosition(new T.Vector3()));
 for(const hand of hands){const bounds=weightedWorldBounds(model,hand);assert(grips.some(p=>bounds.containsPoint(p)),'each actual glove contains its own grip anchor');}
 const supports=['Foot_L','Foot_R'].map(name=>model.getObjectByName(name)!.getWorldPosition(new T.Vector3()));
 for(const foot of feet){const bounds=weightedWorldBounds(model,foot),centre=bounds.getCenter(new T.Vector3()),support=supports.reduce((a,b)=>a.distanceToSquared(centre)<b.distanceToSquared(centre)?a:b);assert(Math.abs(bounds.min.y-support.y)<.025,'boot sole meets the support without sinking an ankle into it');}
});

test('the seated hero contacts both sides of the cushion behind the tank and bends both arms to the grips',async()=>{
 const {rig,model}=await actualRider(true);
 const bike=model.getObjectByName('HoverBikeRoot')!,chassis=model.getObjectByName('Chassis_Mesh')!;
 const pelvis=model.getObjectByName('Hips') as T.Bone;
 const body=model.getObjectByName('Hero_Body') as T.SkinnedMesh;
 model.updateMatrixWorld(true);body.skeleton.update();
 const centre=bike.worldToLocal(pelvis.getWorldPosition(new T.Vector3()));
 assert(Math.abs(centre.x)<.01&&Math.abs(centre.z+.54)<.04,'hips centred over the flat seat aft of the tank');
 // SeatAnchor is above the nose of the cushion. Sample the actual skinned
 // clothing on each side and raycast down to the chassis directly under it.
 const {position,skinIndex,skinWeight}=body.geometry.attributes;
 const pelvisIndex=body.skeleton.bones.indexOf(pelvis),point=new T.Vector3();
 const contacts=[new T.Vector3(0,Infinity,0),new T.Vector3(0,Infinity,0)];
 for(let i=0;i<position.count;i++){
  if(![0,1,2,3].some(j=>skinIndex.getComponent(i,j)===pelvisIndex&&skinWeight.getComponent(i,j)>.5))continue;
  bike.worldToLocal(body.getVertexPosition(i,point).applyMatrix4(body.matrixWorld));
  const contact=contacts[point.x<0?0:1];
  if(Math.abs(point.x)<.12&&point.y<contact.y)contact.copy(point);
 }
 const down=new T.Vector3(0,-1,0).transformDirection(bike.matrixWorld);
 for(const contact of contacts){
  assert(contact.z>-.85&&contact.z<-.45,'pelvis clothing rests over the cushion');
  const ray=new T.Raycaster(bike.localToWorld(new T.Vector3(contact.x,2,contact.z)),down);
  const hit=ray.intersectObject(chassis,false)[0];
  assert(hit&&hit.point.distanceTo(bike.localToWorld(contact))<.012,'clothing meets the actual seat surface');
 }
 assert(rig.diagnostics.handError<.003&&rig.diagnostics.footError<.003);
 for(const side of ['L','R']){
  const joint=(name:string)=>model.getObjectByName(name+'_'+side)!.getWorldPosition(new T.Vector3());
  const elbow=joint('ForeArm');
  const flex=joint('UpperArm').sub(elbow).angleTo(joint('Hand').sub(elbow));
  assert(flex>T.MathUtils.degToRad(80)&&flex<T.MathUtils.degToRad(115),'neutral elbow bend for '+side);
 }
});

test('actual skinned rider keeps hands and feet anchored through turns, boost, braking and lift',async t=>{
 const run=await actualRider();let handError=0,footError=0,maxLean=0,maxPitch=0;
 const phases:[number,HoverInput][]=[[3,{...idle,throttle:1}],[2,{...idle,throttle:1,steer:1,boost:true}],[.3,{...idle,brake:true}],[2,{...idle,throttle:1,steer:-1,lift:-1,boost:true}],[1,{...idle,strafe:1,lift:1}]];
 for(const [seconds,input] of phases)for(let i=0;i<Math.round(seconds*60);i++){
  run.step(input);const d=run.rig.diagnostics;handError=Math.max(handError,d.handError);footError=Math.max(footError,d.footError);maxLean=Math.max(maxLean,Math.abs(d.lean));maxPitch=Math.max(maxPitch,Math.abs(d.pitch));
 }
 assert(maxLean>.1);assert(maxPitch>.07);assert(handError<.008,`hand anchor error ${handError} m`);assert(footError<.008,`foot anchor error ${footError} m`);
 t.diagnostic(`Shipped rig: max hand error ${handError.toFixed(6)} m, foot error ${footError.toFixed(6)} m; peak torso lean ${maxLean.toFixed(4)} rad, pitch ${maxPitch.toFixed(4)} rad.`);
});

test('actual rider pause, reduced motion and reset cannot accumulate bone drift or alter camera visibility',async()=>{
 const run=await actualRider(),head=run.model.getObjectByName('Hero_Head')!,fpv=run.model.getObjectByName('Hero_FPVArms')!;head.visible=false;fpv.visible=true;
 for(let i=0;i<240;i++)run.step({...idle,throttle:1,steer:.8});
 const snapshot=boneSnapshot(run.model);
 for(let i=0;i<120;i++)run.step(idle,1/60,false);
 const after=boneSnapshot(run.model);assert.equal(after.length,snapshot.length);for(let i=0;i<after.length;i++)assert(Math.abs(after[i]-snapshot[i])<1e-10,`paused bone component ${i}`);
 run.step(idle,1/60,false,true);assert.equal(run.rig.diagnostics.lean,0);assert.equal(run.rig.diagnostics.compression,0);assert(run.rig.diagnostics.handError<.008);
 run.controller.reset();run.bar.quaternion.copy(run.barRest);run.place();run.rig.reset(run.controller.pose,true);
 assert.equal(run.rig.diagnostics.pitch,0);assert.equal(run.rig.diagnostics.look,0);assert(run.rig.diagnostics.handError<.003);assert(run.rig.diagnostics.footError<.003);
 assert.equal(head.visible,false);assert.equal(fpv.visible,true,'camera retains control of first-person/photo mesh visibility');
});

test('missing rider bones or supports fail gracefully without adding fake replacement geometry',()=>{
 const model=new T.Group(),child=new T.Mesh(new T.BoxGeometry(),new T.MeshBasicMaterial());model.add(child);
 assert.equal(HoverRiderRig.create(model),undefined);assert.equal(model.children.length,1);assert.equal(model.children[0],child);
});


test('shipped throttle and separate levers move independently without breaking hand anchors',async()=>{
 const run=await actualRider(),neutral=run.model.getObjectByName('Grip_R')!.quaternion.clone();
 for(let i=0;i<60;i++)run.step({...idle,throttle:1});
 assert(run.controls.throttle.rotation.x<-.45);assert.equal(run.controls.clutch.rotation.y,0);assert.equal(run.controls.brake.rotation.y,0);
 assert(run.model.getObjectByName('Grip_R')!.quaternion.angleTo(neutral)>.15);
 for(let i=0;i<60;i++)run.step({...idle,clutch:1,brake:true});
 assert(run.controls.clutch.rotation.y<-.4);assert(run.controls.brake.rotation.y>.4);assert(Math.abs(run.controls.throttle.rotation.x)<.001);assert(run.rig.diagnostics.handError<.008);
 for(let i=0;i<60;i++)run.step(idle);
 assert(Math.abs(run.controls.clutch.rotation.y)<.001);assert(Math.abs(run.controls.brake.rotation.y)<.001);
 run.controls.dispose();
});

// Compare coincident bind-space vertices on separate shipped meshes, not just
// the bones. A bad weight or an accidental scale can open a visible skin seam.
function shoulderSeam(model:T.Object3D){
 const body=model.getObjectByName('Hero_Body') as T.SkinnedMesh,arms=model.getObjectByName('Hero_UpperArms') as T.SkinnedMesh;
 const key=(m:T.SkinnedMesh,i:number)=>new T.Vector3().fromBufferAttribute(m.geometry.attributes.position,i).toArray().join(',');
 const torso=new Map<string,number>(),pairs:[number,number][]=[];
 for(let i=0;i<body.geometry.attributes.position.count;i++)torso.set(key(body,i),i);
 for(let i=0;i<arms.geometry.attributes.position.count;i++){
  const other=torso.get(key(arms,i));if(other!==undefined)pairs.push([other,i]);
 }
 for(const side of [-1,1])assert(pairs.some(([,j])=>arms.geometry.attributes.position.getX(j)*side>0));
 const v=new T.Vector3(),w=new T.Vector3();
 return {count:pairs.length,gap(){
  body.skeleton.update();arms.skeleton.update();let max=0;
  for(const [i,j] of pairs){
   body.getVertexPosition(i,v).applyMatrix4(body.matrixWorld);arms.getVertexPosition(j,w).applyMatrix4(arms.matrixWorld);
   max=Math.max(max,v.distanceTo(w));
  }
  return max;
 }};
}

function palmSightlines(model:T.Object3D,cockpit:HoverFirstPerson){
 const ray=new T.Raycaster(),eye=new T.Vector3(),target=new T.Vector3();
 const hands=['left','right'].map(side=>model.getObjectByName('Fitted grip '+side)!);
 cockpit.setVisible(true);
 return (pose:{x:number;y:number;z:number},frame:number)=>{
  cockpit.eye(eye,pose,model.quaternion);
  for(const hand of hands){
   hand.localToWorld(target.set(0,.054,-.046));
   ray.far=eye.distanceTo(target);
   ray.set(eye,target.sub(eye).normalize());
   const blocked=ray.intersectObject(cockpit.root,true).some(hit=>hit.object.visible);
   assert(!blocked,hand.name+' blocked by sleeve at frame '+frame);
  }
 };
}

test('the seated jacket fits the rider and the forearms match the cockpit cuffs',async t=>{
 const {model,rig,controls,cockpit,controller,place,bar,barRest}=await actualRider(true);
 const pos=(o:T.Object3D)=>o.getWorldPosition(new T.Vector3());
 const targets=[-1,1].map(side=>{
  const elbow=rig.elbow(side),shoulder=elbow.parent!,hand=elbow.children.find(c=>c.name.startsWith('Hand_'))!;
  const palm=model.getObjectByName('Fitted grip '+(side<0?'left':'right'))!;
  const overhang=side*(pos(elbow).x-pos(shoulder).x);
  const upper=pos(elbow).distanceTo(pos(shoulder)),forearm=pos(elbow).distanceTo(pos(hand));
  assert(overhang>.065&&overhang<.125,'the elbow flares away from the ribs');
  assert(pos(elbow).y<pos(shoulder).y-.17,'elbow rides too high');
  assert(upper>.25&&upper<.26&&forearm>.22&&forearm<.23,'sleeve lengths');
  t.diagnostic('Neutral elbow offset '+(overhang*1000).toFixed(1)+' mm');
  return {hand,palm};
 });
 const up=new T.Vector3(0,1,0);
 for(let i=0;i<=60;i++){
  const steer=Math.sin(i*Math.PI/30);
  controller.pose.roll=steer*Math.PI/3;place();
  bar.quaternion.copy(barRest).multiply(new T.Quaternion().setFromAxisAngle(up,-steer*.18));
  controls.update(1/60,{throttle:Math.max(steer,0),clutch:Math.max(-steer,0),brake:Math.max(-steer,0)});
  rig.update(1/60,controller.pose,false,steer,true,false,controls.pressure);
  cockpit!.update(controls,rig);
  for(const {hand,palm} of targets){
   const centre=palm.localToWorld(new T.Vector3(0,.021,-.164));
   assert(centre.distanceTo(pos(hand))<1e-5,'the two views disagree on the wrist pivot');
  }
 }
});

test('fitted wrist IK and split shoulder skin stay continuous under opposing extreme banks',async t=>{
 const {model,controller,rig,bar,barRest,place,controls,cockpit}=await actualRider(true);
 const p=controller.pose,seam=shoulderSeam(model),turn=new T.Quaternion(),up=new T.Vector3(0,1,0);
 const pos=(joint:T.Object3D)=>joint.getWorldPosition(new T.Vector3());
 const checkPalms=palmSightlines(model,cockpit!);
 let worstGap=0,worstGrip=0,minBend=Infinity,maxBend=0;
 const relativeRotation=(grip:T.Object3D,hand:T.Object3D)=>grip.getWorldQuaternion(new T.Quaternion())
  .invert().multiply(hand.getWorldQuaternion(new T.Quaternion())).normalize();
 const arms=[-1,1].map(side=>{
  const elbow=rig.elbow(side),shoulder=elbow.parent!,hand=elbow.children.find(c=>c.name.startsWith('Hand_'))!;
  const grip=model.getObjectByName(side<0?'Grip_L':'Grip_R')!;
  const upper=pos(elbow).distanceTo(pos(shoulder)),lower=pos(elbow).distanceTo(pos(hand));
  return {elbow,shoulder,hand,upper,lower,grip,orientation:relativeRotation(grip,hand)};
 });
 for(let frame=0;frame<240;frame++){
  const phase=frame*Math.PI/60;
  p.roll=Math.sin(phase)*Math.PI/3;p.pitch=Math.sin(phase*.5)*.24;p.heading=Math.cos(phase)*.7;
  p.speed=24;p.x+=Math.sin(p.heading)*.4;p.z+=Math.cos(p.heading)*.4;
  const steer=Math.sin(phase+.6);
  bar.quaternion.copy(barRest).multiply(turn.setFromAxisAngle(up,-steer*.18));place();
  controls.update(1/60,{throttle:frame%60<40?1:0,clutch:frame%80<20?1:0,brake:frame%60>=40?1:0});
  rig.update(1/60,p,false,steer,true,false,controls.pressure);cockpit!.update(controls,rig);
  model.updateMatrixWorld(true);
  checkPalms(p,frame);
  worstGap=Math.max(worstGap,seam.gap());worstGrip=Math.max(worstGrip,rig.diagnostics.handError);
  for(const {elbow,shoulder,hand,upper,lower,grip,orientation} of arms){
   const wrist=grip.localToWorld(new T.Vector3(0,.021,-.164));
   assert(pos(hand).distanceTo(wrist)<1e-5,grip.name+' wrist slipped at frame '+frame);
   assert(relativeRotation(grip,hand).angleTo(orientation)<1e-5,grip.name+' wrist twisted at frame '+frame);
   const e=pos(elbow),a=pos(shoulder).sub(e),b=pos(hand).sub(e);
   assert(Math.abs(a.length()-upper)<1e-5&&Math.abs(b.length()-lower)<1e-5);
   const angle=a.angleTo(b);minBend=Math.min(minBend,angle);maxBend=Math.max(maxBend,angle);
  }
 }
 t.diagnostic(`${seam.count} shoulder pairs x 240 poses; max seam gap ${worstGap} m, grip error ${worstGrip} m; elbow ${minBend.toFixed(3)}–${maxBend.toFixed(3)} rad.`);
 assert.equal(seam.count,120,'retain every shoulder seam pair on the shipped jacket');
 assert(worstGap<1e-5);assert(worstGrip<.003);assert(minBend>.55&&maxBend<2.95);
});

test('both glove views respond to throttle and levers, hold on pause and release without drift',async()=>{
 const {model,step,controls,cockpit,rig,controller}=await actualRider(true);
 animeRider(model.getObjectByName('HeroRoot')!);
 const gloves=model.getObjectByName('Hero_Arms') as T.SkinnedMesh;
 const ink=gloves.children.find(o=>o.userData.referenceInk) as T.SkinnedMesh;
 assert.equal(ink.morphTargetInfluences,gloves.morphTargetInfluences,'the glove outline follows both hands');
 const shader={vertexShader:T.ShaderLib.basic.vertexShader};
 (ink.material as T.Material).onBeforeCompile(shader as T.WebGLProgramParametersWithUniforms,{} as T.WebGLRenderer);
 assert(shader.vertexShader.indexOf('transformed+=normal*.006;')>shader.vertexShader.indexOf('#include <morphtarget_vertex>'));
 const hand=(side:string)=>model.getObjectByName('Fitted grip '+side)!.children.find(c=>(c as T.Mesh).morphTargetInfluences?.length) as T.Mesh;
 for(const side of ['left','right']){
  const fp=hand(side),index=gloves.morphTargetDictionary![side];
  for(const [mesh,key] of [[fp,0],[gloves,index]] as const){
   let max=0;
   const pos=mesh.geometry.attributes.position,morph=mesh.geometry.morphAttributes.position![key];
   for(let i=0;i<pos.count;i++)max=Math.max(max,new T.Vector3().fromBufferAttribute(pos,i).distanceTo(new T.Vector3().fromBufferAttribute(morph,i)));
   assert(max>.005&&max<.05,'fingertips move visibly without leaving the grip');
  }
 }
 const check=(left:number,right:number)=>{
  for(const side of ['left','right'] as const){
   const expected=side==='left'?left:right;
   assert(Math.abs(controls.pressure[side]-expected)<.001);
   assert.equal(hand(side).morphTargetInfluences![0],controls.pressure[side]);
   assert.equal(gloves.morphTargetInfluences![gloves.morphTargetDictionary![side]],controls.pressure[side]);
  }
  assert(rig.diagnostics.handError<.003);
 };
 cockpit!.setVisible(true);
 for(let i=0;i<60;i++)step({...idle,throttle:1});check(0,.64);
 for(let i=0;i<30;i++)step(idle,1/60,false);check(0,.64);
 for(let i=0;i<60;i++)step({...idle,brake:true});check(0,1);
 for(let i=0;i<60;i++)step({...idle,clutch:1},1/60,true,true);check(1,0);
 for(let i=0;i<60;i++)step(idle);check(0,0);
 rig.reset(controller.pose,false);assert.deepEqual(gloves.morphTargetInfluences,[0,0]);
});

test('bank alone flexes the inside elbow, extends the outside and drives both cockpit sleeves',async()=>{
 const {model,rig,controller,place,controls,cockpit}=await actualRider(true);
 const pos=(o:T.Object3D)=>o.getWorldPosition(new T.Vector3());
 const pose=(roll:number,reduced=false)=>{
  controller.pose.roll=roll;place();
  for(let i=0;i<120;i++)rig.update(1/60,controller.pose,false,0,true,reduced);
  cockpit!.update(controls,rig);
  return [-1,1].map(side=>{
   const joint=rig.elbow(side),e=pos(joint);
   const wrist=joint.children.find(c=>c.name.startsWith('Hand_'))!;
   const sleeve=model.getObjectByName('Fitted elbow '+(side<0?'left':'right'))!;
   assert(pos(sleeve).distanceTo(e)<1e-6,'first-person elbow shares the solved pivot');
   return pos(joint.parent!).sub(e).angleTo(pos(wrist).sub(e));
  });
 };
 const neutral=pose(0),left=pose(.34),right=pose(-.34),reduced=pose(.34,true);
 assert(left[1]-left[0]>.15&&right[0]-right[1]>.15);
 assert(reduced.every((v,i)=>Math.abs(v-neutral[i])<.005));
});

test('fitted clutch and brake tips clear the rubber through their full stroke',async()=>{
 const {model,controls}=await actualRider(true);
 for(let i=0;i<=20;i++){
  controls.update(1/60,{throttle:0,clutch:i/20,brake:i/20},true);
  for(const [lever,name] of [[controls.clutch,'Grip_L'],[controls.brake,'Grip_R']] as const){
   const grip=model.getObjectByName(name)!;
   const cap=lever.children.find(o=>(o as T.Mesh).geometry instanceof T.SphereGeometry)!;
   const local=grip.worldToLocal(cap.getWorldPosition(new T.Vector3()));
   assert(Math.hypot(local.y,local.z)>.022+.019+.001,name+' lever tip intersects the grip');
  }
 }
});

test('fitted hands fill the grips and match the rider proportions',async t=>{
 const {model,rig,cockpit,step}=await actualRider(true);
 cockpit!.setVisible(true);step(idle);model.updateMatrixWorld(true);
 for(const side of [-1,1]){
  const hand=model.getObjectByName('Fitted grip '+(side<0?'left':'right'))!;
  const glove=model.getObjectByName('Hero_Arms') as T.SkinnedMesh;
  const skin=hand.children.find(c=>(c as T.Mesh).morphTargetInfluences?.length) as T.Mesh;
  const elbow=rig.elbow(side),wrist=elbow.children.find(c=>c.name.startsWith('Hand_'))!;
  const forearm=elbow.getWorldPosition(new T.Vector3()).distanceTo(wrist.getWorldPosition(new T.Vector3()));
  const grip=new T.Vector3(),q=new T.Quaternion();
  const index=glove.skeleton.bones.indexOf(wrist as T.Bone);
  // The authored hand contains some sleeve vertices. Measure only the
  // fully weighted hand in the grip frame, preserving its real-world scale.
  const box=(mesh:T.Mesh)=>{
   const b=new T.Box3(),p=new T.Vector3(),a=mesh.geometry.attributes;let contact=0;
   for(let i=0;i<a.position.count;i++){
    if(mesh===glove&&![0,1,2,3].some(j=>a.skinIndex.getComponent(i,j)===index&&a.skinWeight.getComponent(i,j)>=.999))continue;
    b.expandByPoint(mesh.getVertexPosition(i,p).applyMatrix4(mesh.matrixWorld).sub(grip).applyQuaternion(q));
    if(Math.abs(Math.hypot(p.y,p.z)-.017)<.003)contact++;
   }
   return {contact,b};
  };
  for(const input of [idle,{...idle,throttle:1},{...idle,brake:true,clutch:1}]){
   for(let frame=0;frame<45;frame++)step(input);
   model.updateMatrixWorld(true);hand.getWorldPosition(grip);hand.getWorldQuaternion(q).invert();
   const cockpitHand=box(skin),seated=box(glove);
   const fp=cockpitHand.b.getSize(new T.Vector3()),tp=seated.b.getSize(new T.Vector3());
   assert(fp.x/forearm>.44&&fp.x/forearm<.52&&fp.z/forearm>.62,'palm and fingers proportionate to sleeve');
   assert(tp.y>.083&&tp.z>.11,'glove retains volume at full squeeze');
   assert(Math.abs(seated.b.getCenter(new T.Vector3()).x)<.003&&tp.x<.162,'glove centred between bar ends');
   for(const {b,contact} of [cockpitHand,seated]){
    assert(b.containsPoint(new T.Vector3())&&contact>=6,'hand wraps the grip with surface contact');
   }
   if(input===idle)t.diagnostic(`Side ${side}: forearm ${(forearm*1000).toFixed(1)} mm, cockpit span ${(fp.x*1000).toFixed(1)} mm, glove thickness ${(tp.y*1000).toFixed(1)} mm.`);
  }
 }
});

test('the cockpit sleeves clear both palm sightlines when the bike banks',async()=>{
 const {model,rig,bar,barRest,controller,place,cockpit,controls}=await actualRider(true);
 const checkPalms=palmSightlines(model,cockpit!),up=new T.Vector3(0,1,0);
 for(const bank of [0,.2,-.2,.5,-.5,Math.PI/3,-Math.PI/3]){
  const p=controller.pose;
  p.roll=bank;p.speed=24;p.heading=.45;p.pitch=.08;place();
  const steer=Math.sign(bank);
  bar.quaternion.copy(barRest).multiply(new T.Quaternion().setFromAxisAngle(up,-steer*.18));
  for(let i=0;i<40;i++)rig.update(1/60,p,false,steer,true,false,controls.pressure);
  cockpit!.update(controls,rig);model.updateMatrixWorld(true);
  checkPalms(p,bank);
 }
});

test('seated rider breathes, braces and steers with the whole body without displacing the boots',async()=>{
 const {model,controller,rig,place,bar,barRest,controls}=await actualRider(true);
 const p=controller.pose,up=new T.Vector3(0,1,0);
 const bone=(name:string)=>bones(model).find(b=>b.name===name)!;
 const hips=bone('Hips'),chest=bone('Chest'),head=bone('Head'),knees=[bone('Shin_L'),bone('Shin_R')];
 const local=(object:T.Object3D)=>model.worldToLocal(object.getWorldPosition(new T.Vector3()));
 const idleChest=chest.quaternion.clone(),seat=local(hips);
 const frame=(speed:number,steer:number,roll:number)=>{
  p.speed=speed;p.z+=speed/60;p.roll=roll;place();
  bar.quaternion.copy(barRest).multiply(new T.Quaternion().setFromAxisAngle(up,-steer*.18));
  controls.update(1/60,{throttle:speed>10?1:0,brake:speed<=5?.8:0,clutch:0});
  rig.update(1/60,p,false,steer,true,false,controls.pressure);
  assert(rig.diagnostics.handError<.003&&rig.diagnostics.footError<.003);
  const at=local(hips);
  assert(Math.abs(at.z-seat.z)<.01&&Math.abs(at.y-seat.y)<.006,'pelvis leaves the saddle');
  for(const knee of knees)assert(Math.abs(local(knee).x)>.34,'knee crosses the fairing');
 };
 for(let i=0;i<60;i++)frame(0,0,0);
 assert(chest.quaternion.angleTo(idleChest)>.005,'chest moving at idle');
 const neutralHead=head.quaternion.clone(),neutralChest=chest.quaternion.clone();
 for(let i=0;i<90;i++)frame(18,1,.34);
 const steerKnees=knees.map(local),left=local(hips);
 assert(neutralHead.angleTo(head.quaternion)>.13,'look into the turn');
 assert(neutralChest.angleTo(chest.quaternion)>.05,'upper torso follows the bar');
 for(let i=0;i<90;i++)frame(18,-1,-.34);
 assert(Math.abs(local(hips).x-left.x)>.02,'counterweight across the seat');
 for(let i=0;i<2;i++)assert(steerKnees[i].distanceTo(local(knees[i]))>.02,'both knees react');
 const cruise=bone('Spine').quaternion.clone();
 for(let i=0;i<12;i++)frame(0,-1,-.34);
 assert(bone('Spine').quaternion.angleTo(cruise)>.03,'braking loads the torso');
 const paused=boneSnapshot(model);
 for(let i=0;i<30;i++)rig.update(1/60,p,false,0,false,false,controls.pressure);
 assert.deepEqual(boneSnapshot(model),paused);
 rig.reset(p,false);
 assert(local(hips).distanceTo(seat)<1e-6,'reset restores the neutral contact');
});

test('officer kit follows the banked bike rig and restores the shared hero after a rider switch',async()=>{
 const {rig,model,step}=await actualRider(true);
 const head=model.getObjectByName('Hero_Head') as T.SkinnedMesh;
 const body=model.getObjectByName('Hero_Body') as T.SkinnedMesh;
 const material=body.material,original=head.geometry,coordinates=original.attributes.position.array.slice();
 const partner=clone(model);
 for(const rider of ['officer','hi-vis'] as const){
  const kit=fitBikeRider(model,rider);
  const helmet=model.getObjectByName('DPD motor helmet')!,yoke=model.getObjectByName('DPD jacket yoke') as T.SkinnedMesh;
  const vest=model.getObjectByName(rider==='hi-vis'?'DPD high-visibility vest':'DPD patrol vest')!;
  assert.equal(helmet.parent?.name,'Head');assert.equal(vest.parent?.name,'Chest');
  assert.equal(yoke.skeleton,head.skeleton);assert.notEqual(yoke.geometry,original);
  assert.notEqual(body.material,material);
  assert.equal(partner.getObjectByName('Hero_Head')!.visible,true);
  assert.equal(partner.getObjectByName('DPD motor helmet'),undefined);
  for(const steer of [-1,1]){
   for(let i=0;i<60;i++)step({...idle,steer,throttle:1});
   assert.equal(rig.diagnostics.contacts,4);assert(rig.diagnostics.handError<.01);
   for(const first of [true,false]){
    kit.setFirstPerson(first);
    assert.equal(helmet.visible,!first);assert.equal(vest.visible,!first);assert.equal(yoke.visible,!first);
    assert.equal(head.visible,false);assert.equal(model.getObjectByName('Hero_Dreadlocks')!.visible,false);
   }
  }
  kit.dispose();kit.dispose();
  assert.equal(body.material,material);assert.equal(head.visible,true);
  assert.equal(model.getObjectByName('Hero_Dreadlocks')!.visible,true);
  assert.equal(head.geometry,original);assert.deepEqual(original.attributes.position.array,coordinates);
  for(const part of [helmet,vest,yoke])assert.equal(part.parent,null);
 }
});

test('the jacket, elbow hinge and wrist stay aligned with and without cockpit geometry',async t=>{
 const asset=await assetPromise;
 const pos=(node:T.Object3D)=>node.getWorldPosition(new T.Vector3());
 for(const cockpit of [true,false]){
  const {model,rig,controller,bar,barRest,controls,place}=await actualRider(cockpit);
  const mesh=model.getObjectByName('Hero_UpperArms') as T.SkinnedMesh;
  const source=asset.scene.getObjectByName(mesh.name) as T.SkinnedMesh;
  assert.notEqual(source.skeleton.boneInverses,mesh.skeleton.boneInverses);
  const sk=mesh.skeleton,inv=(b:T.Bone)=>sk.boneInverses[sk.bones.indexOf(b)];
  const joints=[-1,1].map(side=>{
   const elbow=rig.elbow(side),shoulder=elbow.parent!;
   const wrist=elbow.children.find(c=>c.name.startsWith('Hand_')) as T.Bone;
   const local=inv(elbow).clone().multiply(inv(wrist).clone().invert());
   const bind=new T.Quaternion().setFromRotationMatrix(new T.Matrix4().extractRotation(local));
   const axis=new T.Vector3().setFromMatrixPosition(local).normalize().applyQuaternion(bind.invert());
   return {elbow,shoulder,wrist,axis,bind};
  });
  // Seam coincidence alone misses triangles stretched *inside* a sleeve.
  const raw=source.geometry.attributes.position,idx=source.geometry.index!;
  const rest=Array.from({length:raw.count},(_,i)=>new T.Vector3().fromBufferAttribute(raw,i));
  const posed=rest.map(()=>new T.Vector3());
  const lengths=Array.from({length:idx.count},(_,i)=>rest[idx.getX(i)].distanceTo(rest[idx.getX(i%3===2?i-2:i+1)]));
  const up=new T.Vector3(0,1,0),turn=new T.Quaternion(),q=new T.Quaternion();
  let worstRoll=0,worstStretch=0;
  for(let frame=0;frame<=120;frame++){
   const bank=Math.sin(frame*Math.PI/60),steer=-bank;
   controller.pose.roll=bank*Math.PI/3;place();
   if(cockpit)bar.quaternion.copy(barRest).multiply(turn.setFromAxisAngle(up,-steer*.18));
   controls.update(1/60,{throttle:Math.max(0,steer),brake:Math.max(0,-steer),clutch:0});
   rig.update(1/60,controller.pose,false,steer,true,false,controls.pressure);
   model.updateMatrixWorld(true);
   for(const {elbow,shoulder,wrist,axis,bind} of joints){
    const e=pos(elbow),angle=pos(shoulder).sub(e).angleTo(pos(wrist).sub(e));
    assert(angle>1.25&&angle<2.4,'elbow must bend without doubling back or locking out');
    q.copy(bind).multiply(wrist.quaternion).normalize();
    const roll=2*Math.atan2(Math.abs(q.x*axis.x+q.y*axis.y+q.z*axis.z),Math.abs(q.w));
    worstRoll=Math.max(worstRoll,roll);
   }
   if(frame%10===0){
    mesh.skeleton.update();
    posed.forEach((p,i)=>mesh.getVertexPosition(i,p).applyMatrix4(mesh.matrixWorld));
    lengths.forEach((length,i)=>{
     if(length<.004)return;
     const other=i%3===2?i-2:i+1;
     worstStretch=Math.max(worstStretch,posed[idx.getX(i)].distanceTo(posed[idx.getX(other)])/length);
    });
   }
  }
  assert(worstRoll<Math.PI/6,'excessive twist at the cuff');
  assert(worstStretch<2,'stretched upper sleeve');
  t.diagnostic('Cockpit geometry '+cockpit+', peak wrist roll '+T.MathUtils.radToDeg(worstRoll).toFixed(2)+' degrees, peak upper sleeve edge ratio '+worstStretch.toFixed(3));
  rig.dispose();controls.dispose();
 }
});

test('both handlebar ends seat inside the rubber grips, clear of the fingers',async()=>{
 const {model}=await actualRider(true);
 const bar=model.getObjectByName('Flight handlebar') as T.Mesh<T.TubeGeometry>;
 for(const side of [-1,1]){
  const grip=model.getObjectByName(side===1?'Grip_R':'Grip_L')!;
  const end=grip.worldToLocal(bar.localToWorld(bar.geometry.parameters.path.getPoint(side===1?1:0)));
  assert(Math.abs(end.x)<.106&&Math.abs(end.x)>.075);
  assert(Math.hypot(end.y,end.z)+bar.geometry.parameters.radius<=.022);
 }
});
