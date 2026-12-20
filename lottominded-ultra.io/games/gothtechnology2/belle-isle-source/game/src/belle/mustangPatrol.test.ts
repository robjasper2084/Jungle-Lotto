import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from 'three';
import {isPatrol,driverChoices,roadId} from './carNames.mjs';
import {normalizeRideChoice,rideName} from './rideChoice.ts';
import {CadillacRide,cadillacModel} from './cadillacRide.ts';
import {ParkTerrain} from './terrain.ts';

// Keep both police units active in the same scene. A no-op canvas provides
// the browser drawing API for the livery, cabin screen and speedometer.
async function fixture(){
 const terrain=new ParkTerrain(JSON.parse(readFileSync('public/belle/map.json','utf8')));
 const previous=Object.getOwnPropertyDescriptor(globalThis,'document');
 const pixels=new Proxy({},{get:(_,key)=>{
  if(key==='getTransform')return ()=>({a:1});
  if(key==='measureText')return ()=>({width:100});
  if(key==='createLinearGradient')return ()=>({addColorStop(){}});
  return ()=>{};
 }});
 Object.defineProperty(globalThis,'document',{configurable:true,value:{createElement:()=>({getContext:()=>pixels})}});
 try{
  const make=async(id:'patrol'|'patrol-mustang')=>new CadillacRide(await cadillacModel(id),terrain,undefined,id);
  const gt=await make('patrol-mustang'),charger=await make('patrol');
  gt.start();charger.start();
  return {gt,charger};
 }finally{
  if(previous)Object.defineProperty(globalThis,'document',previous);
  else Reflect.deleteProperty(globalThis,'document');
 }
}

test('Detroit Police Mustang has its own coupe shell, wheels, door and selectable start positions',async()=>{
 assert(roadId('patrol-mustang')&&isPatrol('patrol-mustang')&&isPatrol('patrol'));
 assert(!isPatrol('chrysler-black')&&!isPatrol('patrol-invalid'));
 assert(driverChoices.includes('patrol-mustang')&&driverChoices.includes('patrol'));
 const choice=normalizeRideChoice({vehicle:'patrol-mustang',camera:'fpp'});
 assert.equal(choice.vehicle,'patrol-mustang');assert.match(rideName(choice),/Mustang/);
 const {gt,charger}=await fixture(),unit=gt.road!,sedan=charger.road!;
 try{
  const shell=unit.exterior,body=sedan.exterior;
  assert(unit.root.name.includes('Mustang')&&unit.root.name.includes('260517'));
  assert.notEqual(shell.geometry.getAttribute('position').count,body.geometry.getAttribute('position').count);
  shell.geometry.computeBoundingBox();body.geometry.computeBoundingBox();
  assert(shell.geometry.boundingBox!.max.z<body.geometry.boundingBox!.max.z);
  assert.notEqual((shell.material as T.MeshStandardMaterial).map!.name,(body.material as T.MeshStandardMaterial).map!.name);
  const corners=unit.contacts!;
  assert(Math.abs(corners[0].z-corners[2].z-2.72)<1e-6);
  const panel=unit.door.getObjectByName('Driver door with handle and mirror') as T.Mesh;
  panel.geometry.computeBoundingBox();
  assert(panel.geometry.boundingBox!.min.z+panel.position.z< -1.28);
  gt.toggleDoor();gt.present(.5,0,true);assert.equal(unit.door.rotation.y,-1.03);
  assert.equal(Math.abs(sedan.door.rotation.y),0);
  for(let i=0;i<120;i++)gt.update(1/60,{gas:1,brake:0,steer:0,handbrake:false},.3,false);
  assert(Math.abs(unit.door.rotation.y)<.001);
  assert(!gt.sim.collided&&gt.diagnostics().distanceM>2);
  gt.start(true);assert(gt.riding&&gt.fromStation);
 }finally{gt.dispose();charger.dispose();}
});

test('Mustang turns the three rear signal blades on in sequence and keeps a steady reduced-motion mode',async()=>{
 const {gt,charger}=await fixture(),unit=gt.road!;
 const lamp=(name:string)=>unit.root.getObjectByName('Patrol '+name) as T.Mesh;
 try{
  unit.action('KeyB');unit.action('KeyY');unit.action('BracketLeft');
  const samples=[.02,.14,.29].map(clock=>{
   unit.update({speed:0,x:0,z:0,clock},0);
   const signal=lamp('left');assert(signal.visible&&!lamp('right').visible);
   return signal.geometry.drawRange.count;
  });
  assert(samples[0]<samples[1]&&samples[1]<samples[2]);
  assert.equal(samples[2],lamp('left').geometry.index!.count);
  unit.update({speed:0,x:0,z:0,clock:.7},0);
  assert(!lamp('left').visible&&lamp('red').visible&&!lamp('blue').visible);
  unit.update({speed:0,x:0,z:0,clock:.03},0,0,true,'R',0,true);
  assert(lamp('reverse').visible&&lamp('red').visible&&lamp('blue').visible);
  assert.equal(lamp('left').geometry.drawRange.count,samples[2]);
  assert.equal(unit.siren,2);assert.equal(charger.road!.siren,0);
  gt.leave();assert.equal(unit.siren,0);
 }finally{gt.dispose();charger.dispose();}
});

test('fastback driver hands and elbows stay on their original links through both locks',async()=>{
 const {gt,charger}=await fixture(),unit=gt.road!,camera=new T.PerspectiveCamera(54,16/9,.02,500);
 const get=(name:string)=>unit.root.getObjectByName(name)!;
 const rim=get('Patrol steering wheel and hands'),grip=new T.Vector3();
 try{
  const lengths=[-1,1].map(s=>get('Forearm '+s).position.distanceTo(get('Sleeve '+s).position));
  for(let i=0;i<=120;i++){
   gt.sim.pose.steering=-.43+.86*i/120;
   gt.present(1/60,.1,false);
   for(const [index,s] of [-1,1].entries()){
    const arm=get('Forearm '+s),upper=get('Sleeve '+s);
    grip.set(s*.175,.02,-.006).applyQuaternion(rim.quaternion).add(rim.position);
    assert(Math.abs(arm.position.distanceTo(grip)-Math.hypot(.082,.152,.270))<1e-6);
    assert(Math.abs(arm.position.distanceTo(upper.position)-lengths[index])<1e-6);
   }
  }
  gt.camera(camera,true,0,.1,1/60,true,'chase','Driver');
  assert(!get('Patrol head').visible&&rim.visible);
  assert(Math.abs(unit.root.worldToLocal(camera.position.clone()).y-1.166)<1e-6);
  gt.camera(camera,true,0,.1,1/60,true,'chase','Passenger');
  assert(get('Patrol head').visible);
 }finally{gt.dispose();charger.dispose();}
});
