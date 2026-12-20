import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {applyOnFootRider} from '../../runtime/ride-core/src/onFootRider.ts';
import {footFields,FOOT_SPEED} from '../../runtime/ride-core/src/onFoot.ts';
import {gaitScale} from '../../runtime/ride-core/src/footAnimation.ts';
import {footCycleDistance} from '../../runtime/ride-core/src/onFootGait.ts';
import {referenceSprintFoot} from '../../runtime/ride-core/src/referenceRun.ts';

async function runningHero(){
 const loader=new GLTFLoader();
 loader.register(()=>({name:'CPU_ONLY_TEXTURES',loadTexture:()=>Promise.resolve(new T.Texture())}));
 const bytes=readFileSync('public/exports/rigged-heroes/DS_Armored_Rider_01.glb');
 const {scene:rider,animations}=await loader.parseAsync(Uint8Array.from(bytes).buffer,'');
 const root=new T.Group(),ground=new T.Group(),lean=new T.Group(),vehicle=new T.Group();
 root.add(ground);ground.add(lean);lean.add(vehicle,rider);
 const mixer=new T.AnimationMixer(rider);
 mixer.clipAction(animations[0]).play();mixer.setTime(0);root.updateMatrixWorld(true);
 const bones:{o:T.Object3D;p:T.Vector3;q:T.Quaternion}[]=[];
 rider.traverse(o=>{if((o as T.Bone).isBone)bones.push({o,p:o.position.clone(),q:o.quaternion.clone()});});
 const rig={root,ground,lean,vehicle,rider,bones,walkStyle:'kimodo' as const,mountHeight:.296*.86,motionScale:1};
 const at=(name:string)=>rider.getObjectByName(name)!.getWorldPosition(new T.Vector3());
 const leg=(s:string)=>at(s+'UpLeg').distanceTo(at(s+'Leg'))+at(s+'Leg').distanceTo(at(s+'Foot'));
 const scale=gaitScale((leg('Left')+leg('Right'))*.5);
 const pose=(phase:number,reduced:boolean,speed:number=FOOT_SPEED.run)=>{
  const cycle=phase*scale;
  root.position.z=cycle*footCycleDistance(speed);
  applyOnFootRider(rig,{...footFields(),footMode:2,footBlend:1,footCycle:cycle,footPhase:cycle%1,
   footTime:root.position.z/speed,speed,velocityZ:speed,velocityX:0,headingY:0},reduced);
 };
 return {pose,at,rider,bones};
}

test('both armored hero boots hold the ground through stance and lift in flight',async()=>{
 const {pose,at,rider}=await runningHero();
 for(const reduced of [false,true])for(const [i,side] of ['Left','Right'].entries()){
  let planted=0;
  for(let step=0;step<=8;step++){
   pose(i*.5+step/48,reduced);
   if(!step)planted=at(side+'Foot').z;
   assert(Math.abs(at(side+'Foot').z-planted)<.001,'stance ankle slides in world space');
   const sole=new T.Box3().setFromObject(rider,true).min.y;
   assert(sole>=0&&sole<.01,'boot penetrates or floats above support');
  }
  pose(i*.5+1/3,reduced);
  assert(new T.Box3().setFromObject(rider,true).min.y>.025,'missing airborne interval');
 }
});

test('stride velocity matches at toe-off, heel-strike and the loop seam',()=>{
 for(const length of [.725,.9,1.03]){
  const distance=footCycleDistance(FOOT_SPEED.run)*gaitScale(length);
  const z=(phase:number)=>referenceSprintFoot(phase,FOOT_SPEED.run,length).z;
  for(const phase of [0,1/6,1]){
   for(const delta of [-1e-6,1e-6])assert(Math.abs((z(phase+delta)-z(phase))/delta+distance)<.0001);
  }
 }
});

test('forward lean, counter-swing and shoulder roll stay coordinated on the shipped skeleton',async()=>{
 const {pose,at,bones}=await runningHero();
 for(const reduced of [false,true]){
  const start:T.Quaternion[]=[];
  for(let i=0;i<=60;i++){
   pose(i/60,reduced);
   const spine=at('Spine').sub(at('Hips')),lean=Math.atan2(spine.z,spine.y);
   assert(lean>.20&&lean<.30);
   for(const s of ['Left','Right']){
    const arm=at(s+'Arm'),elbow=at(s+'ForeArm'),wrist=at(s+'Hand');
    const flex=elbow.clone().sub(arm).angleTo(wrist.sub(elbow));
    assert(flex>1&&flex<1.6,'elbow should stay bent without collapsing');
   }
   if(i===0||i===30){
    const handLead=at('LeftHand').z-at('RightHand').z;
    const footLead=at('LeftFoot').z-at('RightFoot').z;
    const tilt=at('LeftArm').y-at('RightArm').y;
    assert(handLead*footLead<0&&Math.abs(handLead)>(reduced?.35:.55));
    assert(tilt*footLead<0&&Math.abs(tilt)<.03);
    assert(reduced?Math.abs(tilt)<.008:Math.abs(tilt)>.012);
   }
   // Imported float32 bind rotations need normalization before angleTo.
   if(i===0)for(const {o} of bones)start.push(o.quaternion.clone().normalize());
   if(i===60)bones.forEach(({o},k)=>assert(start[k].angleTo(o.quaternion.clone().normalize())<1e-5,o.name+' pops at seam'));
  }
 }
 // The sprint layer must leave the selected walk untouched.
 pose(0,false,FOOT_SPEED.walk);
 const walk=bones.map(({o})=>o.quaternion.clone().normalize());
 pose(0,true,FOOT_SPEED.walk);
 bones.forEach(({o},i)=>assert(walk[i].angleTo(o.quaternion.clone().normalize())<1e-5));
});

test('the sprint drives the knee forward after push-off and recovers the boot behind the hip',async t=>{
 const {pose,at}=await runningHero();
 const leg=at('LeftUpLeg').distanceTo(at('LeftLeg'))+at('LeftLeg').distanceTo(at('LeftFoot'));
 const cadence=120*FOOT_SPEED.run/(footCycleDistance(FOOT_SPEED.run)*gaitScale(leg));
 assert(cadence>175&&cadence<205,'step frequency at the actual controller speed');
 let lowest=Infinity,highest=-Infinity,maxFlex=0,reach=0;
 for(const reduced of [false,true])for(let frame=0;frame<=120;frame++){
  pose(frame/120,reduced);
  for(const side of ['Left','Right']){
   const hip=at(side+'UpLeg'),knee=at(side+'Leg'),boot=at(side+'Foot'),toe=at(side+'ToeBase');
   const flex=T.MathUtils.radToDeg(knee.clone().sub(hip).angleTo(boot.clone().sub(knee)));
   const ankle=T.MathUtils.radToDeg(knee.clone().sub(boot).angleTo(toe.clone().sub(boot)));
   maxFlex=Math.max(maxFlex,flex);lowest=Math.min(lowest,ankle);highest=Math.max(highest,ankle);
   reach=Math.max(reach,hip.z-boot.z);
   assert(flex>12&&flex<137,'avoid locked knees or a heel buried in the thigh');
   assert(ankle>82&&ankle<150,'the boot follows the shin');
  }
  if(frame===36){
   assert(at('LeftFoot').z<at('LeftUpLeg').z-.45);
   assert(at('RightLeg').z>at('RightUpLeg').z+.22);
  }
 }
 t.diagnostic(`Cadence ${cadence.toFixed(1)} steps/min, trailing reach ${reach.toFixed(3)} m, max knee flex ${maxFlex.toFixed(1)} degrees, shin-to-toe angle ${lowest.toFixed(1)}–${highest.toFixed(1)} degrees.`);
});
