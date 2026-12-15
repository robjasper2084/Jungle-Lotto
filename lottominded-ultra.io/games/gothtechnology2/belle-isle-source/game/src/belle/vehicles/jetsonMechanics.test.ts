import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {batchRigidChildren} from '../coop/batchRigid.ts';
import {createJetsonAccess} from './jetsonAccess.ts';
import {createJetsonPropulsion,jetsonBladeFadeDraw} from './jetsonPropulsion.ts';
import {JETSON_SCALE} from './jetsonFootprint.ts';
import {instruments} from './jetsonInstruments.ts';

test('identical display frames reuse the full resolution texture while controls keep moving',()=>{
 let uploads=0,controls=0;
 const context=new Proxy({}, {get:()=>()=>{}});
 const controller={state:{},context,_applyControls(){controls++},_texture:{set needsUpdate(on:boolean){if(on)uploads++}}} as unknown as Parameters<typeof instruments>[0];
 const input={speed_mps:0,proximity_m:0,entry:1,power:0,attitude_roll_deg:0};
 for(let i=0;i<100;i++)instruments(controller,{}, {...input,yaw:i*.01},0,true);
 assert.equal(controls,100);assert.equal(uploads,1);
 instruments(controller,{}, {...input,attitude_roll_deg:.001},0,true);
 assert.equal(uploads,2);
 instruments(controller,{}, {...input,entry:.999},0,true);
 assert.equal(uploads,3);
});

async function load(id='jetson-one'){
 // Only image decoding requires a browser. Keep the actual node transforms,
 // materials, skeletons and geometry for the batching and clearance checks.
 const loader=new GLTFLoader().register(()=>({name:'test-textures',loadTexture:async()=>new T.Texture()}));
 const bytes=readFileSync('public/belle/vehicles/'+id+'.glb');
 return (await loader.parseAsync(Uint8Array.from(bytes).buffer,'')).scene;
}
const batch=(model:T.Object3D,parts:T.Object3D[])=>
 batchRigidChildren(model,new Set(parts.map(o=>o.name)));
test('both pilots maintain wrist contact through combined stick and throttle travel',async()=>{
 const {trackJetsonHands}=await import('./jetsonPilot.ts');
 for(const pilot of ['professional','maverick']){
  const model=await load(),rider=await load('pilot-'+pilot);
  model.getObjectByName('Seat_Socket')!.add(rider);
  const hands=trackJetsonHands(model,rider);
  model.scale.setScalar(JETSON_SCALE);
  const arms=['L','R'].map(side=>{
   const grip=model.getObjectByName(side==='L'?'CTRL_Throttle':'CTRL_Stick_Yaw')!;
   const hand=rider.getObjectByName('Hand_'+side)!;
   return {hand,grip,local:grip.worldToLocal(hand.getWorldPosition(new T.Vector3()))};
  });
  model.getObjectByName('CTRL_SeatBase')!.position.y-=.022;
  model.rotation.set(.2,-1,.34);
  for(const x of [-1,0,1])for(const y of [-1,0,1]){
   model.getObjectByName('CTRL_Stick_Pitch')!.rotation.x=x*Math.PI/10;
   model.getObjectByName('CTRL_Stick_Roll')!.rotation.z=y*Math.PI/10;
   model.getObjectByName('CTRL_Stick_Yaw')!.rotation.y=y*Math.PI*25/180;
   model.getObjectByName('CTRL_Throttle')!.rotation.x=-(x+1)*Math.PI*35/360;
   hands();
   for(const {hand,grip,local} of arms){
    const error=hand.getWorldPosition(new T.Vector3()).distanceTo(grip.localToWorld(local.clone()));
    assert.ok(error<.005,pilot+' '+hand.name+' contact error '+error);
   }
  }
 }
});

const near=(actual:number,expected:number)=>assert.ok(Math.abs(actual-expected)<1e-5,`${actual} != ${expected}`);

test('canopy unlocks before lifting and clears both seated helmets through its sweep',async()=>{
 const model=await load(),rig=createJetsonAccess(model);
 const hinge=model.getObjectByName('JetsonCanopyHinge')!,pane=model.getObjectByName('JetsonCanopyGlass')!;
 const latch=model.getObjectByName('JetsonCanopyLatchL')!;
 const batches=batch(model,rig.animated);
 model.scale.setScalar(JETSON_SCALE);
 const helmet=new T.Box3();
 for(const pilot of ['professional','maverick']){
  const rider=await load('pilot-'+pilot);
  model.getObjectByName('Pilot_Attach_Point')!.add(rider);
  model.updateMatrixWorld(true);
  const bounds=new T.Box3();
  rider.traverse(o=>{if(o.userData.first_person_hidden)bounds.expandByObject(o,true);});
  assert.ok(!bounds.isEmpty());
  helmet.union(bounds);
  rider.removeFromParent();
 }
 rig.update(.15,0,.05);
 near(hinge.rotation.x,0);
 assert.ok(Math.abs(latch.rotation.y)>1);
 const ray=new T.Raycaster(new T.Vector3(),new T.Vector3(0,1,0));
 for(let step=0;step<=10;step++){
  rig.update(step/10,0,.05);model.updateMatrixWorld(true);
  for(let x=0;x<=4;x++)for(let z=0;z<=6;z++){
   ray.ray.origin.set(T.MathUtils.lerp(helmet.min.x,helmet.max.x,x/4),0,
    T.MathUtils.lerp(helmet.min.z,helmet.max.z,z/6));
   const hits=ray.intersectObject(pane);
   if(step===0)assert.ok(hits.length>0);
   for(const hit of hits)assert.ok(hit.point.y>helmet.max.y+.05);
  }
 }
 assert.ok(hinge.rotation.x>.8);
 rig.update(0,0,.05);
 near(hinge.rotation.x,0);near(latch.rotation.y,0);
 batches.dispose();rig.dispose();
});

test('four authored feet retract, deploy and stay planted through impact and rebound',async()=>{
 const model=await load(),rig=createJetsonAccess(model),batches=batch(model,rig.animated);
 model.scale.setScalar(JETSON_SCALE);
 const feet=['FL','FR','RL','RR'].map(id=>model.getObjectByName('JetsonSuspension'+id)!);
 const offsets=[-.07,.05,.015,-.02];
 rig.update(0,4,.1);
 feet.forEach(foot=>near(foot.position.y,0));
 rig.update(0,.5,.1);
 feet.forEach(foot=>assert.ok(foot.position.y<-.2));
 for(let tick=0;tick<14;tick++){
  rig.update(0,0,.1,offsets);model.updateMatrixWorld(true);
  feet.forEach((foot,i)=>near(.18+new T.Box3().setFromObject(foot,true).min.y,offsets[i]));
  if(tick===1)assert.ok(model.position.y<-.02);
 }
 near(model.position.y,0);
 batches.dispose();rig.dispose();
});

test('spin-up preparation uses the material rendered by each moving blade pair',async()=>{
 const model=await load(),rig=createJetsonPropulsion(model);
 const blades=rig.animated.filter((o):o is T.Mesh=>o instanceof T.Mesh);
 const draws=blades.flatMap(b=>{const d=jetsonBladeFadeDraw(b);return d?[{b,d}]:[];});
 assert.equal(draws.length,8);
 for(const {b,d} of draws){assert.equal(d.geometry,b.geometry);assert.notEqual(d.material,b.material);assert.equal(d.parent,null);}
 rig.update(1,0,0,0,0,.04);
 for(const {b,d} of draws){assert.ok(b.visible);assert.equal(b.material,d.material);}
 rig.dispose();
 for(const {b} of draws)assert.equal(jetsonBladeFadeDraw(b),undefined);
});

test('eight rotors counter-rotate, tilt, pitch and respond to speed, steering and shutdown',async()=>{
 const model=await load(),rig=createJetsonPropulsion(model),batches=batch(model,rig.animated);
 const rotors=rig.animated.filter(o=>o.name.startsWith('Rotor_'));
 const blades=rig.animated.filter(o=>o.name.startsWith('Propeller_'));
 assert.equal(rotors.length,8);assert.equal(blades.length,16);
 const rest=new Map(rig.animated.map(o=>[o,o.quaternion.clone()]));
 const blur=model.getObjectByName('Jetson_Rotor_Blur')!,heat=model.getObjectByName('Jetson_Motor_Haze')!;
 rig.update(1,0,0,0,0,.02);
 const rotation=rotors.map(o=>rest.get(o)!.clone().invert().multiply(o.quaternion).y);
 for(let i=0;i<8;i+=2)assert.ok(rotation[i]*rotation[i+1]<0);
 function run(power:number,speed:number,pitch=0,yaw=0){
  let rpm=0;
  for(let i=0;i<40;i++)rpm=rig.update(power,pitch,0,yaw,speed,.1);
  return rpm;
 }
 const hover=run(1,0),cruise=run(1,35);
 assert.ok(hover>1800&&cruise>hover+100);
 run(1,35,.8,.7);
 for(const rotor of rotors){
  assert.ok(rotor.userData.rpm>1800);
  const axis=new T.Vector3(0,1,0).applyQuaternion(rotor.quaternion);
  assert.ok(Math.abs(axis.z)>.02&&Math.abs(axis.z)<.08);
 }
 assert.ok(Math.abs(rotors[0].userData.rpm-rotors[1].userData.rpm)>100);
 for(const blade of blades){
  assert.equal(model.getObjectByName(blade.name),blade);
  assert.ok(!blade.visible&&blade.quaternion.angleTo(rest.get(blade)!)>.09);
 }
 assert.ok(blur.visible&&heat.visible);
 near(run(0,0),0);
 assert.ok(!blur.visible&&!heat.visible&&blades.every(b=>b.visible));
 batches.dispose();rig.dispose();
 for(const o of rig.animated)assert.ok(o.quaternion.equals(rest.get(o)!));
});

test('reduced motion keeps the high-speed exposure steady and suppresses motor shimmer',async()=>{
 const model=await load();
 const saved=Object.getOwnPropertyDescriptor(globalThis,'matchMedia');
 Object.defineProperty(globalThis,'matchMedia',{configurable:true,value:()=>({matches:true})});
 try{
  const rig=createJetsonPropulsion(model);
  const blur=model.getObjectByName('Jetson_Rotor_Blur') as T.InstancedMesh;
  const heat=model.getObjectByName('Jetson_Motor_Haze')!;
  const samples=blur.geometry.getAttribute('motorSample');
  rig.update(1,0,0,0,0,.1);
  const phase=samples.getY(0);
  for(let tick=0;tick<30;tick++)rig.update(1,0,0,0,35,.1);
  assert.ok(blur.visible&&!heat.visible);
  near(samples.getY(0),phase);
  rig.dispose();
 }finally{
  if(saved)Object.defineProperty(globalThis,'matchMedia',saved);
  else Reflect.deleteProperty(globalThis,'matchMedia');
 }
});
