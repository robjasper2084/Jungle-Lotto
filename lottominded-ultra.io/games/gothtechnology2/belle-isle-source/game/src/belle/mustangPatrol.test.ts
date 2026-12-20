import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from 'three';
import {isPatrol,driverChoices,roadId} from './carNames.mjs';
import {normalizeRideChoice,rideName} from './rideChoice.ts';
import {CadillacRide,cadillacModel} from './cadillacRide.ts';
import {CarController,type CarGround} from './carController.ts';
import {ParkTerrain} from './terrain.ts';

// Keep two instances of the same Mach-E active in the same scene. A no-op canvas provides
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
  const electric=await make('patrol'),gas=await make('patrol-mustang');
  assert(electric.sim.topSpeed>gas.sim.topSpeed);
  electric.start();gas.start();
  return {electric,gas};
 }finally{
  if(previous)Object.defineProperty(globalThis,'document',previous);
  else Reflect.deleteProperty(globalThis,'document');
 }
}

test('the two Mustang choices preserve the original electric crossover and the gas fastback',async()=>{
 assert.deepEqual(driverChoices.filter(isPatrol),['patrol','patrol-mustang']);
 assert(roadId('patrol')&&isPatrol('patrol')&&roadId('patrol-mustang'));
 assert(!isPatrol('chrysler-black')&&!isPatrol('patrol-invalid'));
 const choice=normalizeRideChoice({vehicle:'patrol',camera:'fpp'});
 assert.deepEqual(choice,{vehicle:'patrol',camera:'fpp'});
 assert.match(rideName(choice),/Mustang Mach-E GT/);
 const {electric,gas}=await fixture(),unit=electric.road!,second=gas.road!;
 try{
  assert.equal(second.root.name,'Detroit Police • Mustang GT 260517');
  const gasWheels=second.contacts!;
  assert(Math.abs(gasWheels[0].z-gasWheels[2].z-2.72)<1e-6);
  const shell=unit.exterior;
  assert.equal(unit.root.name,'Detroit Police • Mustang Mach-E GT 313');
  assert.equal(shell.name,'dpd-mach-e body');
  const skin=(shell.material as T.MeshStandardMaterial).map!;
  assert.match(skin.name,/dpd-mach-e/);
  assert.notEqual(skin,(second.exterior.material as T.MeshStandardMaterial).map);
  const corners=unit.contacts!;
  assert(Math.abs(corners[0].z-corners[2].z-2.985)<1e-6);
  assert(Math.abs(corners[0].x+.789)<1e-6&&Math.abs(corners[1].x-.789)<1e-6);
  const panel=unit.door.getObjectByName('Driver door with handle and mirror') as T.Mesh;
  panel.geometry.computeBoundingBox();
  const bounds=panel.geometry.boundingBox!.clone().translate(panel.position);
  assert(Math.abs(unit.door.position.z-.93)<1e-6);
  assert(bounds.min.z< -1&&bounds.max.z<.01,'door skin extends from the hinge to the B-pillar');
  const point=new T.Vector3(),vertices=panel.geometry.getAttribute('position');
  // The charge door stays on the fender, starting at z = 1.254 - .118 m.
  for(let step=0;step<=30;step++){
   unit.door.rotation.y=-1.03*step/30;
   const q=unit.door.quaternion,p=unit.door.position;
   for(let i=0;i<vertices.count;i++){
    point.fromBufferAttribute(vertices,i).add(panel.position).applyQuaternion(q).add(p);
    if(point.x<.96)assert(point.z<1.136,'the opening panel clears the charging flap');
   }
  }
  unit.door.rotation.y=0;
  electric.toggleDoor();electric.present(.5,0,true);assert.equal(unit.door.rotation.y,-1.03);
  assert.equal(Math.abs(second.door.rotation.y),0);
  for(let i=0;i<120;i++)electric.update(1/60,{gas:1,brake:0,steer:0,handbrake:false},.3,false);
  assert(Math.abs(unit.door.rotation.y)<.001);
  assert(!electric.sim.collided&&electric.diagnostics().distanceM>2);
  electric.start(true);assert(electric.riding&&electric.fromStation);
 }finally{electric.dispose();gas.dispose();}
});

for(const model of ['Mach-E','Mustang GT']){
 test(model+' turns the three rear signal blades on in sequence and keeps a steady reduced-motion mode',async()=>{
  const {electric,gas}=await fixture(),ride=model==='Mach-E'?electric:gas,unit=ride.road!;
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
   assert.equal(unit.siren,2);assert.equal((ride===gas?electric:gas).road!.siren,0);
   ride.leave();assert.equal(unit.siren,0);
  }finally{electric.dispose();gas.dispose();}
 });

 test(model+' driver hands and elbows stay on their original links through both locks',async()=>{
  const {electric,gas}=await fixture(),ride=model==='Mach-E'?electric:gas,unit=ride.road!,camera=new T.PerspectiveCamera(54,16/9,.02,500);
  const get=(name:string)=>unit.root.getObjectByName(name)!;
  const rim=get('Patrol steering wheel and hands'),grip=new T.Vector3();
  try{
   const lengths=[-1,1].map(s=>get('Forearm '+s).position.distanceTo(get('Sleeve '+s).position));
   for(let i=0;i<=120;i++){
    ride.sim.pose.steering=-.43+.86*i/120;
    ride.present(1/60,.1,false);
    for(const [index,s] of [-1,1].entries()){
     const arm=get('Forearm '+s),upper=get('Sleeve '+s);
     grip.set(s*.175,.02,-.006).applyQuaternion(rim.quaternion).add(rim.position);
     assert(Math.abs(arm.position.distanceTo(grip)-Math.hypot(.082,.152,.270))<1e-6);
     assert(Math.abs(arm.position.distanceTo(upper.position)-lengths[index])<1e-6);
    }
   }
   ride.camera(camera,true,0,.1,1/60,true,'chase','Driver');
   assert(!get('Patrol head').visible&&rim.visible);
   assert(Math.abs(unit.root.worldToLocal(camera.position.clone()).y-(ride===electric?1.389:1.166))<1e-6);
   ride.camera(camera,true,0,.1,1/60,true,'chase','Passenger');
   assert(get('Patrol head').visible);
  }finally{electric.dispose();gas.dispose();}
 });
}

const straight:CarGround={
 height:()=>0,land:()=>true,bridge:()=>({active:false,t:0,side:0}),
 obstructed:()=>false,raycastObstacle:()=>null,
};
const throttle={gas:1,brake:0,handbrake:false,steer:0};
function sprint(vehicle:string,hz:number){
 const car=new CarController(straight,{x:0,z:0,heading:0},vehicle);
 car.engine=true;car.selectGear('D');
 let sixty=Infinity,quarter=Infinity;
 for(let tick=1;tick<=hz*24;tick++){
  const p=car.advance(1/hz,throttle);
  if(p.speed>=60*.44704&&sixty===Infinity)sixty=tick/hz;
  if(p.distance>=402.336&&quarter===Infinity)quarter=tick/hz;
 }
 const mph=car.pose.speed/.44704;
 assert(!car.collided);
 return {sixty,quarter,mph};
}
test('unit 313 launches quicker, wins the quarter mile and reaches the higher speed at all frame rates',t=>{
 for(const hz of [30,60,120]){
  const electric=sprint('patrol',hz),gas=sprint('patrol-mustang',hz);
  t.diagnostic(JSON.stringify({hz,electric,gas}));
  assert(Number.isFinite(gas.sixty)&&Number.isFinite(gas.quarter));
  assert(electric.sixty+1<gas.sixty&&electric.quarter+1<gas.quarter);
  assert.equal(Math.round(electric.mph),100);
  assert.equal(Math.round(gas.mph),85);
 }
});
test('high-speed patrol keeps collision coverage and the original reverse limit',()=>{
 for(const id of ['patrol','patrol-mustang','cadillac','chrysler-black']){
  let reach=0;
  const car=new CarController({...straight,footprintClearance:(_x,_z,r)=>{
   reach=r;return (_x,z)=>z<5;
  }},{x:0,z:0,heading:0},id);
  if(!isPatrol(id))assert.equal(car.topSpeed,28);
  car.engine=true;car.selectGear('D');car.pose.speed=car.topSpeed;
  car.advance(.12,throttle);
  assert(car.collided&&car.pose.z<5-2.95);
  assert(reach>car.topSpeed*.12+2.95);
  car.reset(0,0,0);car.selectGear('R');
  for(let tick=0;tick<600;tick++)car.advance(1/60,throttle);
  assert(car.pose.speed<0&&car.pose.speed>=-7);
 }
});
