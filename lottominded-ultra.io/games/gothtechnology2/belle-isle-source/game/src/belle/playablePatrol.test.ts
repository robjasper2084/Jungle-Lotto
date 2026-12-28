import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from 'three';
import {carNames,driverChoices,roadId} from './carNames.mjs';
import {normalizeRideChoice} from './rideChoice.ts';
import {CadillacRide,cadillacModel} from './cadillacRide.ts';
import {ParkTerrain} from './terrain.ts';

// The DPD livery and displays only need a canvas to paint into. Exercise
// the real geometry, controller, hinges and rig without a browser decoder.
async function fixture(terrain?:ParkTerrain){
 const previous=Object.getOwnPropertyDescriptor(globalThis,'document');
 const context=new Proxy({},{get:(_,key)=>{
  if(key==='getTransform')return ()=>({a:1});
  if(key==='measureText')return ()=>({width:100});
  if(key==='createLinearGradient')return ()=>({addColorStop(){}});
  return ()=>{};
 }});
 const doc={createElement:()=>({getContext:()=>context})};
 Object.defineProperty(globalThis,'document',{value:doc,configurable:true});
 try{
  const group=await cadillacModel('patrol');
  const ground=terrain??{map:{spawn:{x:0,z:0,heading:0},roads:[]},height:()=>0,
   land:()=>true,obstructed:()=>false,bridge:()=>({active:false,t:0,side:0}),raycastObstacle:()=>null} as unknown as ParkTerrain;
  const ride=new CadillacRide(group,ground,undefined,'patrol');
  ride.start();
  return ride;
 }finally{
  if(previous)Object.defineProperty(globalThis,'document',previous);
  else Reflect.deleteProperty(globalThis,'document');
 }
}
test('Detroit Police Mustang Mach-E GT is selectable and drives on the mapped start road',async()=>{
 assert(roadId('patrol')&&driverChoices.includes('patrol'));
 assert.match(carNames.patrol,/Detroit Police Mustang Mach-E GT/);
 assert.deepEqual(normalizeRideChoice({vehicle:'patrol',camera:'fpp'}),{vehicle:'patrol',camera:'fpp'});
 const terrain=new ParkTerrain(JSON.parse(readFileSync('public/belle/map.json','utf8')));
 const ride=await fixture(terrain);
 try{
  for(let i=0;i<120;i++)ride.update(1/60,{gas:1,brake:0,steer:0,handbrake:false},0,false);
  assert(ride.sim.pose.speed>2&&!ride.sim.collided);
  assert(ride.diagnostics().distanceM>2);
  assert(ride.road!.root.name.includes('Mach-E GT 313'));
  ride.start(true);
  assert(ride.fromStation&&ride.riding);
 }finally{ride.dispose();}
});
test('patrol steering, independent tire contact, steering arms and seated viewpoints',async()=>{
 const ride=await fixture(),unit=ride.road!,camera=new T.PerspectiveCamera(54,16/9,.02,500);
 const get=(name:string)=>unit.root.getObjectByName(name)!;
 const wheel=get('Patrol steering wheel and hands');
 try{
  Object.assign(ride.sim.pose,{speed:7,steering:.31,roll:.012});
  ride.present(.05,0,false);
  const [fr,fl,rr,rl]=unit.contacts!;
  assert(fr.phase>fl.phase&&rr.phase>rl.phase);
  assert(get('Front left patrol wheel').rotation.y>.31);
  assert(Math.abs(get('Rear left patrol wheel').rotation.y)<1e-6);
  assert(get('Front left patrol wheel').position.y<get('Front right patrol wheel').position.y);
  const shift=new T.Vector3(),axis=new T.Vector3(0,0,1),tilt=new T.Vector3(1,0,0);
  for(const [corner,name] of [[fl,'Front left'],[fr,'Front right'],[rl,'Rear left'],[rr,'Rear right']] as const){
   const position=get(name+' patrol wheel').getWorldPosition(shift);
   assert(Math.abs(position.y-.365-corner.dy)<.0001,'wheel detached from level road during body roll');
  }
  for(let i=0;i<=120;i++){
   const steer=-.43+.86*i/120;
   ride.sim.pose.steering=steer;ride.present(1/60,.1,false);
   for(const s of [-1,1]){
    const arm=get('Forearm '+s),upper=get('Sleeve '+s);
    // The heel of the palm rolls behind a fixed finger grip.
    const roll=s*steer/.43;
    const wrist=shift.set(s*(.212+.012*roll),-.036+.013*roll,-.072-.008*roll).applyAxisAngle(axis,s*.37)
     .applyAxisAngle(tilt,Math.atan2(.055,.18)).applyQuaternion(wheel.quaternion).add(wheel.position);
    assert(Math.abs(arm.position.distanceTo(wrist)-.240)<1e-6);
    assert(Math.abs(arm.position.distanceTo(upper.position)-.300)<1e-6);
   }
  }
  ride.camera(camera,true,0,.1,1/60,true,'chase','Driver');
  assert(!get('Patrol head').visible&&wheel.visible);
  assert(Math.abs(unit.root.worldToLocal(camera.position.clone()).x-.43)<1e-6);
  ride.camera(camera,true,0,.1,1/60,true,'chase','Passenger');
  assert(get('Patrol head').visible);
  const phases=unit.contacts!.map(c=>c.phase);
  ride.present(0,.1,false);
  assert.deepEqual(unit.contacts!.map(c=>c.phase),phases);
 }finally{ride.dispose();}
});
test('patrol doors, signals, emergency modes, braking, reverse and quiet reset',async()=>{
 const ride=await fixture(),unit=ride.road!;
 const lamp=(name:string)=>unit.root.getObjectByName('Patrol '+name) as T.Mesh<T.BufferGeometry,T.MeshBasicMaterial>;
 try{
  assert(!lamp('blue').visible&&!lamp('red').visible);
  unit.action('KeyB');unit.action('KeyN');ride.present(.1,0,false);
  assert.equal(unit.siren,1);assert(lamp('blue').visible&&!lamp('red').visible);
  unit.action('KeyY');ride.present(.5,0,false);
  assert.equal(unit.siren,2);assert(!lamp('blue').visible&&lamp('red').visible);
  unit.action('Backslash');ride.toggleDoor();ride.present(.5,0,true);
  assert(lamp('blue').visible&&lamp('red').visible&&lamp('left').visible&&lamp('right').visible);
  assert.equal(unit.door.rotation.y,-1.03);
  assert.equal(lamp('mirror').parent,unit.door);
  assert(unit.door.getObjectByName('Driver door lining')&&unit.door.getObjectByName('Tinted safety glass'));
  assert(ride.sim.selectGear('R'));
  ride.update(.1,{gas:1,brake:0,steer:0,handbrake:false},0,true);
  assert(lamp('reverse').visible&&ride.sim.pose.speed<0);
  assert(Math.abs(unit.door.rotation.y)<1e-6);
  const dim=lamp('tails').material.color.r;
  ride.update(.1,{gas:0,brake:1,steer:0,handbrake:false},0,false);
  assert(lamp('tails').material.color.r>dim);
  ride.leave();assert.equal(unit.siren,0);
  ride.start();assert(!lamp('blue').visible&&!lamp('red').visible&&!lamp('left').visible&&!lamp('right').visible);
 }finally{ride.dispose();}
});
