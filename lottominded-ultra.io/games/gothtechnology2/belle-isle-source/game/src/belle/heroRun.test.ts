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
 const advance=(cycle:number,speed:number,z:number,time:number,reduced=false)=>{
  root.position.z=z;
  applyOnFootRider(rig,{...footFields(),footMode:2,footBlend:1,footCycle:cycle,footPhase:cycle%1,
   footTime:time,speed,x:0,z,velocityZ:speed,velocityX:0,headingY:0},reduced);
 };
 const pose=(phase:number,reduced:boolean,speed:number=FOOT_SPEED.run)=>{
  const cycle=phase*scale,z=cycle*footCycleDistance(speed);
  advance(cycle,speed,z,z/speed,reduced);
 };
 return {pose,at,rider,bones,advance,scale};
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

test('walk and jog keep an active elbow, a rolling ankle and a planted stance',async()=>{
 const {pose,at}=await runningHero();
 for(const speed of [1.25,FOOT_SPEED.walk,3.3,3.8,4.4]){
  for(const [i,side] of ['Left','Right'].entries()){
   let low=180,high=0,strike=0;
   for(let frame=0;frame<=60;frame++){
    const phase=frame/60;
    pose(i*.5+phase,false,speed);
    const foot=at(side+'Foot'),elbow=at(side+'ForeArm');
    if(!frame)strike=foot.z;
    if(phase<=.19)assert(Math.abs(foot.z-strike)<.001,'boot slides during loading');
    const ankle=T.MathUtils.radToDeg(at(side+'Leg').sub(foot).angleTo(at(side+'ToeBase').sub(foot)));
    assert(ankle>85&&ankle<145,'ankle folds during heel recovery');
    const flex=T.MathUtils.radToDeg(elbow.clone().sub(at(side+'Arm')).angleTo(at(side+'Hand').sub(elbow)));
    low=Math.min(low,flex);high=Math.max(high,flex);
   }
   assert(high-low>10,'elbow freezes between walk and sprint');
  }
 }
});

test('speed changes leave the supporting foot in place as stride length changes',async()=>{
 const {advance,at,scale}=await runningHero();
 let speed:number=FOOT_SPEED.walk,z=0,cycle=0;
 const planted=[NaN,NaN];
 for(let frame=0;frame<240;frame++){
  const target=frame%120<60?FOOT_SPEED.run:FOOT_SPEED.walk;
  speed+=(target-speed)*(1-Math.exp(-(target>speed?9:15)/120));
  z+=speed/120;cycle+=speed/120/footCycleDistance(speed);
  advance(cycle,speed,z,frame/120);
  for(const [i,side] of ['Left','Right'].entries()){
   if((cycle/scale+i*.5)%1>.18){planted[i]=NaN;continue;}
   const ankle=at(side+'Foot').z;
   if(Number.isNaN(planted[i]))planted[i]=ankle;
   assert(Math.abs(planted[i]-ankle)<.001,'changing pace drags the ankle');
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
   if(i===0||i===30){
    const handLead=at('LeftHand').z-at('RightHand').z;
    const footLead=at('LeftFoot').z-at('RightFoot').z;
    const tilt=at('LeftArm').y-at('RightArm').y;
    assert(handLead*footLead<0,'opposite arm must lead at foot strike');
    // The folded leading arm carries the hand up toward the chest, so
    // requiring a wide horizontal split would force it to reach out.
    assert(Math.abs(handLead)>(reduced?.21:.36)&&Math.abs(handLead)<(reduced?.33:.46));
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

test('the sprint folds each elbow on the upswing without stretching the arm or dropping the wrist',async t=>{
 const {pose,at}=await runningHero();
 const sides=['Left','Right'].map(side=>{
  const elbow=at(side+'ForeArm');
  return {side,humerus:at(side+'Arm').distanceTo(elbow),forearm:at(side+'Hand').distanceTo(elbow)};
 });
 for(const reduced of [false,true]){
  for(const {side,humerus,forearm} of sides){
   let peak=0,low=180,high=0,down=90,up=-90,drift=0;
   let previous:T.Vector3|undefined;
   for(let i=0;i<=120;i++){
    pose(i/120,reduced);
    const arm=at(side+'Arm'),elbow=at(side+'ForeArm'),hand=at(side+'Hand');
    const upper=elbow.clone().sub(arm),lower=hand.clone().sub(elbow);
    drift=Math.max(drift,Math.abs(upper.length()-humerus),Math.abs(lower.length()-forearm));
    const flex=T.MathUtils.radToDeg(upper.angleTo(lower));
    const pitch=T.MathUtils.radToDeg(Math.asin(lower.y/lower.length()));
    const plane=upper.cross(lower).normalize();
    if(previous)assert(previous.angleTo(plane)<.02,'elbow flips as the arm reverses');
    previous=plane;
    peak=Math.max(peak,arm.distanceTo(hand));low=Math.min(low,flex);high=Math.max(high,flex);
    down=Math.min(down,pitch);up=Math.max(up,pitch);
    assert(hand.y-at('Hips').y>.08,'wrist hangs below the belt');
    if(pitch>20)assert(flex>107,'leading elbow should fold as the hand rises');
   }
   assert(drift<1e-6,'arm bone stretched');
   assert(peak<.40&&low>90&&high<121,'compact arm pump');
   assert(high-low>(reduced?15:24),'elbow frozen through swing');
   assert(down>-62&&down<-38&&up>(reduced?20:34)&&up<42,'forearm should sweep up toward the chest');
   t.diagnostic([side,reduced?'reduced':'normal',low.toFixed(1)+'–'+high.toFixed(1)+'° flex',
    peak.toFixed(3)+' m peak reach',drift.toExponential(2)+' m max length change'].join(' / '));
  }
 }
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
