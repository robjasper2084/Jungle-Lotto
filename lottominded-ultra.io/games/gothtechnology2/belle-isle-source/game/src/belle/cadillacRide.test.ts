import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from 'three';
import {CadillacRide,cadillacModel} from './cadillacRide.ts';
import {CarController} from './carController.ts';
import {carSeats} from './carSeats.ts';
import {fitCadillacWireWheels} from './cadillacWireWheels.ts';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {ParkTerrain} from './terrain.ts';

const glb=readFileSync('public/belle/vehicles/silver-cadillac.glb');
const asset=JSON.parse(glb.subarray(20,20+glb.readUInt32LE(12)).toString());
async function loadFixture(glb:Buffer){
const asset=JSON.parse(glb.subarray(20,20+glb.readUInt32LE(12)).toString());
// Exercise the actual shipped hierarchy and index buffers. Texture references
// alone are removed in memory because Node has no browser image decoder.
const fixtureData=structuredClone(asset);fixtureData.materials=(fixtureData.materials??[]).map((material:{name:string})=>({name:material.name}));
const json=Buffer.from(JSON.stringify(fixtureData)),padded=Buffer.alloc(Math.ceil(json.length/4)*4,32);json.copy(padded);
const binary=glb.subarray(20+glb.readUInt32LE(12)),fixtureGlb=Buffer.alloc(20+padded.length+binary.length);
fixtureGlb.write('glTF');fixtureGlb.writeUInt32LE(2,4);fixtureGlb.writeUInt32LE(fixtureGlb.length,8);fixtureGlb.writeUInt32LE(padded.length,12);fixtureGlb.writeUInt32LE(0x4e4f534a,16);padded.copy(fixtureGlb,20);binary.copy(fixtureGlb,20+padded.length);
return await new GLTFLoader().parseAsync(fixtureGlb.buffer.slice(fixtureGlb.byteOffset,fixtureGlb.byteOffset+fixtureGlb.byteLength),'');
}
const actual=await loadFixture(glb);
const car=()=>actual.scene.clone(true);
function steeringFixture(speed:number,hz=60){
  const sim=new CarController({height:()=>0,land:()=>true,obstructed:()=>false,
    bridge:()=>({active:false,t:0,side:0}),raycastObstacle:()=>null},{x:0,z:0,heading:0});
  sim.engine=true;sim.gear='D';sim.pose.speed=speed;
  return (seconds:number,steer:number)=>{
    for(let frame=0;frame<Math.round(seconds*hz);frame++){
      sim.advance(1/hz,{gas:0,brake:0,steer,handbrake:false});
    }
    return {...sim.pose};
  };
}
test('Car steering ignores thumb jitter and retains tight parking turns',()=>{
  const drive=steeringFixture(22);
  assert.equal(drive(1,.05).heading,0);
  assert.equal(drive(1,-.05).heading,0);
  assert(drive(.2,.15).heading<0);
  assert.equal(steeringFixture(0)(1,1).steering,-.43);
  assert.equal(steeringFixture(0)(1,-1).steering,.43);
});
test('Brief highway steering taps settle without drift across display rates',()=>{
  const changes=[30,60,90,120].map(hz=>{
    const drive=steeringFixture(22,hz);
    const tap=drive(.1,1);
    assert(tap.steering<0&&tap.steering>-.045);
    const released=drive(.3,0);
    assert.equal(released.steering,0);
    assert.equal(drive(.5,0).heading,released.heading);
    assert(released.heading<-.01&&released.heading>-.03);
    return released.heading;
  });
  assert(Math.max(...changes)-Math.min(...changes)<.0001);
});
test('Countersteering crosses center promptly without snapping to opposite lock',()=>{
  const drive=steeringFixture(22);
  const turn=drive(.6,1);
  assert(turn.steering<-.08);
  const first=drive(1/60,-1);
  assert(first.steering>turn.steering&&first.steering<0);
  assert(drive(.2,-1).steering>0);
  assert.equal(drive(.3,0).steering,0);
});
test('Fleetwood retains four shared wheel meshes and its mobile rendering budget',()=>{
  assert.equal(glb.toString('ascii',0,4),'glTF');
  assert.equal(glb.readUInt32LE(8),glb.length);
  const tireMeshes=asset.nodes.filter((n:{name:string})=>/^Tire[FR][LR]$/.test(n.name)).map((n:{mesh:number})=>n.mesh);
  assert.equal(tireMeshes.length,4);
  assert.equal(new Set(tireMeshes).size,1);
  let calls=0,triangles=0;
  for(const node of asset.nodes)if(node.mesh!==undefined)for(const p of asset.meshes[node.mesh].primitives){
    calls++;triangles+=asset.accessors[p.indices].count/3;
  }
  assert(calls<=22&&triangles<55000&&glb.length<2*1024**2);
});
test('Fleetwood rig drives, steers, brakes, opens at rest and stops before a wall',()=>{
  const group=car();
  let wall=Infinity;
  const terrain={map:{spawn:{x:0,z:0,heading:0},roads:[{points:[[0,-20],[0,20]]}]},
    height:()=>0,land:()=>true,obstructed:(_x:number,z:number)=>z>=wall,bridge:()=>({active:false,t:0,side:0}),
    raycastObstacle:()=>null} as unknown as ParkTerrain;
  const ride=new CadillacRide(group,terrain);ride.start();
  const advance=(frames:number,gas:number,brake:number,steer:number)=>{
    for(let i=0;i<frames;i++)ride.update(1/60,{gas,brake,steer,handbrake:false},0,false);
  };
  advance(70,1,0,.4);
  assert(ride.sim.pose.speed>2);
  assert.notEqual(group.getObjectByName('HubFL')!.rotation.y,group.getObjectByName('HubFR')!.rotation.y);
  assert.equal(group.getObjectByName('HubRL')!.rotation.y,0);
  assert(new Set(ride.diagnostics().wheelPhaseRad).size>1);
  ride.toggleDoor();assert(ride.diagnostics().driverDoorRad===0);
  wall=ride.sim.pose.z+6;
  advance(150,1,0,0);assert.equal(ride.sim.pose.speed,0);assert(ride.sim.pose.z<wall-2.5);
  ride.toggleDoor();advance(45,0,0,0);
  assert(ride.diagnostics().driverDoorRad<-.9&&ride.sim.pose.speed===0);
  advance(100,0,1,0);
  assert.equal(ride.sim.gear,'R');assert(ride.sim.pose.speed<0);
  assert(ride.diagnostics().driverDoorRad<-.9);ride.dispose();
});

test('Nature Center arrival keeps the silver Cadillac seated and drivable on pavement',()=>{
  const terrain=new ParkTerrain(JSON.parse(readFileSync('public/belle/map.json','utf8')));
  const ride=new CadillacRide(car(),terrain);
  try{
    assert.equal(ride.travelToNatureCenter(),false);
    ride.start();ride.sim.pose.speed=9;ride.sim.cruise=9;
    assert.equal(ride.travelToNatureCenter(),true);
    const parked={...ride.sim.pose};
    assert(Math.hypot(parked.x-3127.02,parked.z+9.59)<45);
    assert(ride.model.visible&&ride.riding&&ride.sim.engine);
    assert.equal(ride.sim.gear,'D');assert.equal(parked.speed,0);assert.equal(ride.sim.cruise,0);
    for(let i=0;i<90;i++)ride.update(1/60,{gas:1,brake:0,steer:0,handbrake:false},0,false);
    assert(Math.hypot(ride.sim.pose.x-parked.x,ride.sim.pose.z-parked.z)>2);
  }finally{ride.dispose();}
});

test('swept Cadillac clearance matches individual checks and observes newly added obstacles',()=>{
  const terrain=new ParkTerrain(JSON.parse(readFileSync('public/belle/map.json','utf8')));
  const x=3089.327,z=-27.632,radius=7;
  const exact=(px:number,pz:number)=>terrain.land(px,pz,2)&&!terrain.obstructed(px,pz,.23);
  for(const [cx,cz] of [[x,z],[3093.39,-26.23],[3127.02,-9.59],[0,0]]){
    const clear=terrain.footprintClearance(cx,cz,radius);
    for(let dx=-6;dx<=6;dx+=2)for(let dz=-6;dz<=6;dz+=2)
      assert.equal(clear(cx+dx,cz+dz,2,.23),exact(cx+dx,cz+dz));
  }
  assert(terrain.footprintClearance(x,z,radius)(x,z,2,.23));
  terrain.boxes.push({minX:x+.1,maxX:x+1,minZ:z-1,maxZ:z+1,height:1});
  assert.equal(terrain.footprintClearance(x,z,radius)(x,z,2,.23),false);
});

test('chassis samples reuse rock buckets but recheck each point, margin and streamed collider',()=>{
 const terrain=new ParkTerrain(JSON.parse(readFileSync('public/belle/map.json','utf8')));
 const boulder=(x:number,z:number)=>({x,z,radius:.5,bottom:0,top:2});
 const blocks=(x:number,z:number,margin=0)=>terrain.obstructed(x,z,margin);
 // Clear coordinates on both sides of the negative grid boundary.
 const x=-8192,z=-8192;
 assert.equal(blocks(x,z),false);
 terrain.registerBoulders([boulder(x-.25,z)]);
 assert.equal(blocks(x,z),true);
 assert.equal(blocks(x+.25,z),false);
 assert.equal(blocks(x+.25,z,.01),true);
 assert.equal(blocks(x+20,z),false);
 assert.equal(blocks(x-.25,z),true);
 assert.equal(blocks(x+64,z),false);
 terrain.registerBoulders([boulder(x+64,z)]);
 assert.equal(blocks(x+64,z),true);
 assert.equal(blocks(x+32,z),false);
 assert.equal(blocks(x+32,z,32),true);
});

test('cabin view follows suspension and keeps both faces framed in either iPad orientation',()=>{
  const group=car();
  const terrain={map:{spawn:{x:0,z:0,heading:0},roads:[{points:[[0,-20],[0,20]]}]},
    height:()=>0,land:()=>true,obstructed:()=>false,bridge:()=>({active:false,t:0,side:0}),raycastObstacle:()=>null} as unknown as ParkTerrain;
  const ride=new CadillacRide(group,terrain);ride.start();
  const body=group.getObjectByName('SprungBody')!;
  const driver=new T.Object3D(),dog=new T.Object3D();
  // Independently measured heads of the posed suited hero and rear passenger.
  driver.position.set(.4297691775,1.2015169098,.2303756170);dog.position.set(-.4252,1.1278,-.6);body.add(driver,dog);
  group.position.set(400,2,-300);group.rotation.y=1.4;body.position.y=.09;body.rotation.set(.10,0,-.08);
  for(const [width,height]of [[1194,834],[834,1194]]){
    const camera=new T.PerspectiveCamera(60,width/height,.04,2000);
    ride.camera(camera,true,0,.1,1/60,true);camera.updateMatrixWorld(true);
    const anchor=group.getObjectByName('Cadillac_InteriorCamera')!;
    assert(camera.position.distanceTo(anchor.getWorldPosition(new T.Vector3()))<1e-8);
    for(const head of [driver,dog]){
      const screen=head.getWorldPosition(new T.Vector3()).project(camera);
      assert(Math.abs(screen.x)<.9&&Math.abs(screen.y)<.9&&screen.z>-1&&screen.z<1,
        `${width}×${height}: occupant outside the camera frame: ${screen.toArray()}`);
    }
    const before=camera.getWorldDirection(new T.Vector3());
    ride.camera(camera,true,.2,.1,1/60,true);
    assert(before.angleTo(camera.getWorldDirection(new T.Vector3()))>.15,'look input remains responsive');
    ride.camera(camera,false,0,.1,1/60,true);
    assert.equal(camera.fov,54);assert.deepEqual(camera.up.toArray(),[0,1,0]);
  }
  ride.dispose();
});

function flatTerrain(){return{map:{spawn:{x:0,z:0,heading:0},roads:[{points:[[0,-20],[0,20]]}]},height:()=>0,land:()=>true,obstructed:()=>false,
 bridge:()=>({active:false,t:0,side:0}),raycastObstacle:()=>null} as unknown as ParkTerrain;}
test('spawn search keeps road order on distance ties, ignores short spans and recomputes after a map edit',()=>{
 const terrain=flatTerrain();
 const points=(x:number,length=40)=>[[x,-length/2],[x,length/2]];
 const roads=[{points:points(7)},{points:points(0,24)},{points:points(-4)},{points:points(4)}];
 Object.assign(terrain.map,{roads});
 const ride=new CadillacRide(car(),terrain);
 ride.start();
 assert.equal(ride.sim.pose.x,-4);
 roads[0].points=points(2);
 ride.start();
 assert.equal(ride.sim.pose.x,2);
 roads.length=0;
 ride.start();
 assert.equal(ride.sim.pose.x,0);
});
const pedals={gas:1,brake:0,steer:0,handbrake:false};
test('all five seats stay anchored while looking around and changing suspension pose',()=>{
 const model=car(),ride=new CadillacRide(model,flatTerrain()),camera=new T.PerspectiveCamera(54,1.6,.04,2000);
 ride.start();
 const body=model.getObjectByName('SprungBody')!;
 model.position.set(155,.8,-74);model.rotation.y=.91;
 assert.equal(new Set(carSeats.map(s=>s.cadillac.join(','))).size,5);
 assert.equal(new Set(carSeats.map(s=>s.chrysler.join(','))).size,5);
 for(const seat of carSeats){
  body.rotation.z+=.031;
  ride.camera(camera,true,0,.1,1/60,true,'chase',seat.label);
  const eye=body.localToWorld(new T.Vector3(...seat.cadillac));
  assert(camera.position.distanceTo(eye)<1e-7);
  const direction=camera.getWorldDirection(new T.Vector3());
  ride.camera(camera,true,.4,.1,1/60,true,'chase',seat.label);
  assert(camera.position.distanceTo(eye)<1e-7);
  assert(direction.angleTo(camera.getWorldDirection(new T.Vector3()))>.3);
 }
 ride.dispose();
});
const idle={gas:0,brake:0,steer:0,handbrake:false};
test('the Cadillac moves with both rear doors and the trunk open and operates the panels while stopped',()=>{
 const ride=new CadillacRide(car(),flatTerrain());
 try{
  assert.deepEqual(ride.toggleTrunk(),{accepted:false,opening:false,reason:'unavailable'});ride.start();
  ride.sim.pose.speed=1;assert.equal(ride.toggleTrunk().reason,'moving');assert.equal(ride.toggleRearDoor('left').reason,'moving');
  ride.sim.pose.speed=.1;ride.sim.cruise=10;
  assert.deepEqual(ride.toggleTrunk(),{accepted:true,opening:true});assert.equal(ride.sim.pose.speed,0);assert.equal(ride.sim.cruise,0);
  assert.deepEqual(ride.toggleRearDoor('left'),{accepted:true,opening:true});
  assert.deepEqual(ride.toggleRearDoor('right'),{accepted:true,opening:true});
  ride.update(.1,idle,0,false);
  assert(ride.accessSnapshot()!.trunk.progress>0);assert(ride.accessSnapshot()!.rearLeft.progress>0);assert(ride.accessSnapshot()!.rearRight.progress>0);
  const position=[ride.sim.pose.x,ride.sim.pose.z];
  for(let i=0;i<90;i++)ride.update(1/60,pedals,0,false);
  assert(ride.sim.pose.speed>2);assert.equal(ride.sim.gear,'D');assert.notDeepEqual([ride.sim.pose.x,ride.sim.pose.z],position);
  assert(ride.accessSnapshot()!.trunk.open&&ride.accessSnapshot()!.rearLeft.open&&ride.accessSnapshot()!.rearRight.open);
  assert.equal(ride.toggleTrunk().reason,'moving');
  ride.sim.pose.speed=0;
  assert.deepEqual(ride.toggleTrunk(),{accepted:true,opening:false});
  ride.update(.1,pedals,0,false);assert(ride.accessSnapshot()!.trunk.progress>0,'closing retains a physical panel');
  for(let i=0;i<90;i++)ride.update(1/60,pedals,0,false);
  assert.equal(ride.accessSnapshot()!.trunk.progress,0);assert(ride.accessSnapshot()!.rearLeft.open);assert(ride.accessSnapshot()!.rearRight.open);
  assert(ride.sim.pose.speed>2,'driving continues through a closing animation');
 }finally{ride.dispose();}
});

test('reduced motion, exit, leave and restart preserve functional access state',()=>{
 const ride=new CadillacRide(car(),flatTerrain());
 try{
  ride.start();ride.toggleTrunk();ride.toggleRearDoor('right');ride.toggleDoor();ride.update(0,idle,0,true);
  let state=ride.accessSnapshot()!;assert.equal(state.trunk.angle,1.25);assert.equal(state.rearRight.angle,1.03);assert.equal(state.rearLeft.angle,0);assert.equal(ride.diagnostics().driverDoorRad,-1.03);
  assert(ride.setTrunkView(true));ride.requestExit();assert(!ride.trunkView);assert(ride.exiting);assert(!ride.exitReady);
  assert.equal(ride.toggleTrunk().reason,'exiting');assert(!ride.setTrunkView(true));
  ride.update(.1,pedals,0,true);assert(ride.exitReady);assert(!ride.accessSnapshot()!.held);assert.equal(ride.sim.pose.speed,0);
  ride.leave();assert(!ride.model.visible);assert.equal(ride.diagnostics().driverDoorRad,0);assert.equal(ride.accessSnapshot()!.trunk.progress,0);
  ride.start();assert(!ride.trunkView&&!ride.exiting&&!ride.accessSnapshot()!.held);assert.equal(ride.diagnostics().driverDoorRad,0);
  ride.toggleTrunk();ride.update(.1,idle,0,false);ride.leave();ride.start();state=ride.accessSnapshot()!;
  assert(!state.trunk.open&&state.trunk.progress===0&&!state.held,'restart does not retain a partly open lid or trigger an opening');
 }finally{ride.dispose();}
});

test('parked trunk camera frames the actual lid and subwoofers and retains look and obstacle clipping',()=>{
 const terrain=flatTerrain(),ride=new CadillacRide(car(),terrain);
 try{
  ride.start();ride.toggleTrunk();ride.update(0,idle,0,true);assert(ride.setTrunkView(true));
  for(const aspect of [1194/834,834/1194]){
   const camera=new T.PerspectiveCamera(60,aspect,.04,2000);ride.camera(camera,true,0,.1,1/60,true);camera.updateMatrixWorld(true);
   const points=[new T.Vector3(-.39,.802,-1.98),new T.Vector3(.39,.802,-1.98),new T.Vector3(0,.802,-2.30)];
   const body=ride.model.getObjectByName('SprungBody')!;for(const point of points)point.applyMatrix4(body.matrixWorld);
   const sign=ride.trunk!.lidPanel;sign.updateWorldMatrix(true,false);
   for(const point of [new T.Vector3(-.60,-.36,0),new T.Vector3(.60,.36,0)])points.push(sign.localToWorld(point));
   for(const point of points){const ndc=point.clone().project(camera);assert(Math.abs(ndc.x)<.95&&Math.abs(ndc.y)<.95&&ndc.z>-1&&ndc.z<1,`${aspect}: trunk feature outside frame: ${ndc.toArray()}`);}
   const before=camera.position.clone();ride.camera(camera,false,.3,.1,1/60,true);assert(camera.position.distanceTo(before)>.5,'look input orbits installation');
   terrain.raycastObstacle=()=>1;ride.camera(camera,false,0,.1,1/60,true);
   const aim=body.localToWorld(new T.Vector3(0,1.25,-2.12));assert(camera.position.distanceTo(aim)<1,'nearby obstacle clips the inspection camera');terrain.raycastObstacle=()=>null;
  }
  assert(ride.setTrunkView(false));assert(!ride.trunkView);ride.setTrunkView(true);
  for(let i=0;i<30;i++)ride.update(1/60,pedals,0,false);assert(!ride.trunkView,'driving restores normal camera');
  assert(!ride.setTrunkView(true),'inspection cannot be selected at speed');
  assert(ride.accessSnapshot()!.trunk.open);
 }finally{ride.dispose();}
});

test('the red Cadillac holds and switches three-wheel stances above 15 mph until leveled',async()=>{
 const {scene}=await loadFixture(readFileSync('public/belle/vehicles/hydraulics-cadillac.glb'));
 fitCadillacWireWheels(scene);
 const ride=new CadillacRide(scene,flatTerrain(),undefined,'hydraulic-cadillac'),rig=ride.hydraulics!;
 const floors=()=>rig.hubs.map(w=>w.hub.getWorldPosition(new T.Vector3()).y-.2676);
 try{
  for(const hz of [15,30,60,120]){
   ride.start();
   const tick=(seconds:number,input=idle)=>{
    for(let i=0;i<Math.round(seconds*hz);i++)ride.update(1/hz,input,0,false);
   };
   assert(rig.key('Digit7',false,false,0));
   rig.key('Digit7',false,true,0);tick(.2);
   assert.equal(rig.threeWheel,'left');assert(rig.audio.pressure>0);
   tick(1);
   for(const side of ['left','right'] as const){
    const lifted=side==='left'?0:1;
    if(lifted===1){
     assert(rig.key('Digit9',false,false,ride.sim.pose.speed));
     for(let i=0;i<hz;i++){
      tick(1/hz);assert(floors().filter(y=>y>.001).length<=1);
     }
    }
    const state=rig.diagnostics();
    assert.equal(state.threeWheel,side);
    assert(Math.abs(state.loads.reduce((a,b)=>a+b)-1)<1e-7);
    assert.equal(state.loads[lifted],0);
    assert(state.loads.every((load,i)=>i===lifted||load>.025));
    assert(state.torque<1&&state.steering<1);
    assert.equal(rig.audio.pressure,0);
    const check=()=>floors().forEach((y,i)=>assert(i===lifted?y>.12&&y<=.181:Math.abs(y)<.0001,
     `${hz} Hz ${side} corner ${i} gap ${y}`));
    check();
    const yaw=ride.sim.pose.heading;
    tick(.7,{...pedals,steer:side==='left'?.65:-.65});
    check();assert(Math.abs(ride.sim.pose.heading-yaw)>.002);
    assert(!rig.hop(true,ride.sim.pose.speed));
   }
   for(let i=0;i<hz*13;i++){
    tick(1/hz,pedals);
    assert.equal(rig.threeWheel,'right');
    assert(floors()[1]>.12,'front right stays up through acceleration');
   }
   assert(ride.sim.pose.speed>13.42,'pass 30 mph on three wheels');
   const heading=ride.sim.pose.heading;
   tick(1,{...pedals,steer:-.42});
   assert(Math.abs(ride.sim.pose.heading-heading)>.05);
   assert(rig.key('Digit7',false,false,ride.sim.pose.speed));tick(1,pedals);
   assert.equal(rig.threeWheel,'left');
   assert(floors().every((y,i)=>i===0?y>.12:Math.abs(y)<.0001));
   rig.key('Digit5',false,false,ride.sim.pose.speed);tick(1,pedals);
   assert.equal(rig.threeWheel,null);
   assert(floors().every(y=>Math.abs(y)<.0001));
   assert.deepEqual(rig.handling,{torque:1,steering:1});
   assert(rig.toggleThreeWheel('right'));tick(1,pedals);
   assert(ride.sim.pose.speed>13.42&&floors()[1]>.12);
   assert(rig.toggleThreeWheel('right'));tick(1,pedals);
   assert(floors().every(y=>Math.abs(y)<.0001));
   ride.start();rig.key('Digit9',false,false,0);tick(1);
   rig.key('Digit5',false,false,0);tick(.1);assert(rig.audio.pressure<0);
   tick(1);assert(floors().every(y=>Math.abs(y)<.0001));
   assert.equal(rig.audio.pressure,0);
  }
 }finally{ride.dispose();}
});

test('hydraulic Cadillac runs shared 205/50 R13 whitewalls through tall front and rear hops',async t=>{
  const asset=await loadFixture(readFileSync('public/belle/vehicles/hydraulics-cadillac.glb'));
  const tireMeshes=['FL','FR','RL','RR'].map(corner=>{
    const wheel=asset.scene.getObjectByName('WheelGeometry_'+corner)!;
    return wheel.children.find(part=>(part as T.Mesh<T.BufferGeometry,T.Material>).material?.name==='Cadillac_Rubber') as T.Mesh;
  });
  const silver=await loadFixture(readFileSync('public/belle/vehicles/silver-cadillac.glb'));
  t.mock.method(GLTFLoader.prototype,'loadAsync',async(url:string)=>url.endsWith('silver-cadillac.glb')?silver:asset);
  const model=await cadillacModel('hydraulic-cadillac');
  const redCabin=model.getObjectByName('MatchedCadillacCabin')!;
  const silverSeats=silver.scene.getObjectByName('Coachwork_3') as T.Mesh;
  const fittedSeats=redCabin.getObjectByName('Coachwork_3') as T.Mesh;
  assert.equal(fittedSeats.material,silverSeats.material,'use the silver upholstery');
  assert.equal(fittedSeats.geometry.getAttribute('position'),silverSeats.geometry.getAttribute('position'));
  assert(fittedSeats.geometry.index!.count<silverSeats.geometry.index!.count,'exclude the silver exterior');
  assert.notEqual(redCabin.getObjectByName('SteeringWheel'),silver.scene.getObjectByName('SteeringWheel'));
  assert(!silver.scene.getObjectByName('Cadillac_Whitewall_FL'));
  assert.equal(new Set(tireMeshes.map(tire=>tire.geometry)).size,1);
  assert.equal(new Set(tireMeshes.map(tire=>tire.material)).size,1);
  const rubber=tireMeshes[0].geometry;
  assert(rubber.index!.count/3<=2048,'retain the authored tire triangle budget');
  const pos=rubber.getAttribute('position'),color=rubber.getAttribute('color');
  const vertices=Array.from({length:pos.count},(_,i)=>i);
  const radii=vertices.map(i=>Math.hypot(pos.getY(i),pos.getZ(i)));
  assert(Math.abs(2*Math.min(...radii)/.0254-13)<.0001,'13-inch bead seat');
  assert(Math.abs(Math.max(...radii)-.2676)<1e-6,'205/50 sidewall');
  rubber.computeBoundingBox();
  assert(Math.abs(rubber.boundingBox!.getSize(new T.Vector3()).x-.205)<1e-6);
  const stripe=vertices.filter(i=>color.getX(i)>.8&&color.getY(i)>.8&&color.getZ(i)>.7);
  assert(stripe.length>128&&stripe.every(i=>pos.getX(i)>.100&&radii[i]>.196&&radii[i]<.234));
  const rims=['FL','FR','RL','RR'].map((corner,index)=>{
    const rim=model.getObjectByName('Cadillac_Wire_Rim_'+corner) as T.Mesh;
    assert.equal(rim.parent,tireMeshes[index].parent);
    assert.equal(rim.parent!.children.length,2,'one tire and one rim draw per corner');
    assert.equal(rim.rotation.y,corner.endsWith('R')?Math.PI:0);
    assert.equal(tireMeshes[index].rotation.y,rim.rotation.y,'whitewall faces outboard');
    rim.geometry.computeBoundingBox();
    assert(Math.abs(rim.geometry.boundingBox!.max.y-.1751)<1e-6,'10 mm rolled lip');
    return rim;
  });
  assert.equal(new Set(rims.map(rim=>rim.geometry)).size,1);
  assert.equal(new Set(rims.map(rim=>rim.material)).size,1);
  assert(rims[0].geometry.index!.count/3<=2250,'the wire rim retains the vehicle geometry budget');
  const terrain={map:{spawn:{x:0,z:0,heading:0},roads:[]},height:()=>0,land:()=>true,
    obstructed:()=>false,bridge:()=>({active:false,t:0,side:0}),raycastObstacle:()=>null} as unknown as ParkTerrain;
  const ride=new CadillacRide(model,terrain,undefined,'hydraulic-cadillac');
  ride.start();
  const hydraulics=ride.hydraulics!;
  const advance=(frames:number,keys:ReadonlySet<string>=new Set())=>{
    for(let i=0;i<frames;i++)ride.update(1/60,{gas:0,brake:0,steer:0,handbrake:false},0,true,keys);
  };
  const body=asset.scene.getObjectByName('ChassisGeometry')!;
  const cabinUpdate=t.mock.method(redCabin,'updateWorldMatrix');
  hydraulics.updateCylinders();
  assert.equal(cabinUpdate.mock.callCount(),0,'updating the cylinders must skip the cabin');
  cabinUpdate.mock.restore();
  const root=model.getObjectByName('Cadillac_Model')!;
  const cylinders=['FL','FR','RL','RR'].map(corner=>{
    const part=(name:string)=>root.getObjectByName('Hydraulic_'+corner+'_'+name)!;
    return {chassis:part('ChassisMount'),wheel:part('HubMount'),barrel:part('Barrel'),rod:part('Rod')};
  });
  const contact=(frontLift=0,rearLift=0)=>{
    for(const {chassis,wheel,barrel,rod} of cylinders){
      const start=root.worldToLocal(chassis.getWorldPosition(new T.Vector3()));
      const end=root.worldToLocal(wheel.getWorldPosition(new T.Vector3()));
      assert(barrel.position.distanceTo(start.clone().lerp(end,.32))<1e-9);
      assert(rod.position.distanceTo(start.lerp(end,.78))<1e-9);
    }
    tireMeshes.forEach((tire,i)=>{
      const y=new T.Box3().setFromObject(tire,true).min.y;
      assert(Math.abs(y-(i<2?frontLift:rearLift))<.0001,'tire bottom follows pavement and hop');
    });
    assert(new T.Box3().setFromObject(body,true).min.y>.03,'body clears pavement');
  };
  contact();
  hydraulics.stance('low');advance(60);contact();
  hydraulics.stance('raised');advance(60);contact();
  hydraulics.stance('cruise');advance(60);contact();
  advance(60,new Set(['PageUp','KeyU']));
  assert(body.position.y>0&&body.rotation.z>0);
  assert.equal(ride.accessSnapshot(),undefined);
  assert(hydraulics.key('Numpad5',false,false,3));advance(60);
  assert(hydraulics.key('Numpad3',false,false,3));
  advance(30,new Set(['Numpad8']));
  const [fl,fr,rl,rr]=hydraulics.diagnostics().travelM;
  assert.deepEqual([fl,fr,rl],[0,0,0]);assert(rr>.10);
  for(let i=0;i<60;i++)ride.update(1/60,pedals,0,true,new Set(),-1);
  assert(hydraulics.diagnostics().travelM[3]<0);
  assert(ride.sim.pose.speed>1,'touch suspension keeps working during acceleration');
  ride.start();
  hydraulics.stance('cruise');advance(60);
  assert(Math.abs(body.position.y)<.001);
  assert.equal(hydraulics.hop(true,3),false);
  for(const stance of ['cruise','low','raised'] as const){
   hydraulics.stance(stance);advance(60);
   const height=body.position.y;
   for(const front of [true,false]){
    assert(hydraulics.hop(front,0));
    assert(!hydraulics.toggleThreeWheel('right'));
    let peak=0,impacts=0;
    for(let frame=1;frame<=60;frame++){
     advance(1);
     const {frontHopM,rearHopM}=hydraulics.diagnostics();
     const lift=front?frontHopM:rearHopM;
     peak=Math.max(lift,peak);
     if(hydraulics.audio.landing)impacts++;
     assert.equal(front?rearHopM:frontHopM,0,'the supporting axle stays planted');
     assert(lift>=0&&lift<=.460001,'lift stays inside wheel travel limits');
     contact(front?lift:0,front?0:lift);
    }
    if(stance==='low')assert(peak>.183&&peak<.185,'dumped axle takes up slack');
    else assert(peak>.459,'a full stroke still reaches the original 46 cm peak');
    assert.equal(impacts,1,'one landing sound per hop');
    advance(40);contact();
    assert(Math.abs(body.position.y-height)<.001,'resume pre-hop stance');
   }
  }
  assert(Math.abs(hydraulics.hubs[0].hub.position.y-hydraulics.hubs[2].hub.position.y)<.001);
  const before=hydraulics.hubs[0].spin.rotation.x;
  ride.sim.pose.speed=2.676;ride.present(.1,0,true);
  assert(Math.abs(hydraulics.hubs[0].spin.rotation.x-(before+1)%(2*Math.PI))<1e-6,'travel divided by tire radius');
  ride.leave();ride.start();
  assert(Math.abs(body.position.y)<.001);
  assert.equal(ride.diagnostics().vehicle,'hydraulic-cadillac');
  ride.dispose();
});

for(const variant of ['cadillac','hydraulic-cadillac'] as const){
 test(variant+' dashboard operates six independent switches at rest and in motion',async()=>{
  const model=variant==='cadillac'?car():(await loadFixture(readFileSync('public/belle/vehicles/hydraulics-cadillac.glb'))).scene;
  if(variant!=='cadillac')fitCadillacWireWheels(model);
  const ride=new CadillacRide(model,flatTerrain(),undefined,variant),rig=ride.switchHydraulics!;
  try{
   const tick=(seconds:number)=>{for(let i=0;i<60*seconds;i++)ride.present(1/60,0,false);};
   for(const speed of [0,12]){
    for(const [i,affected] of [[0],[1],[0,1],[2,3],[2],[3]].entries()){
     ride.start();ride.sim.pose.speed=speed;
     assert(!rig.panelActive);
     assert(rig.beginSwitch(i));assert(!rig.beginSwitch(2));rig.endSwitch(true);
     tick(1);
     const travel=rig.diagnostics().travelM;
     for(let k=0;k<4;k++)assert(Math.abs(travel[k]-(affected.includes(k)?.14:0))<.002);
     assert(rig.switchLevel(i)>.98);
     assert(ride.suspensionHeight!>.03);
     assert.equal(Boolean(ride.networkState.suspension),variant==='hydraulic-cadillac');
     rig.beginSwitch(i);rig.endSwitch(true);tick(1);
     assert(rig.switchLevel(i)<.02);
     rig.beginSwitch(i);tick(.4);rig.endSwitch();tick(.8);
     assert(rig.switchLevel(i)>.35&&rig.switchLevel(i)<.55);
    }
   }
  }finally{ride.dispose();}
 });
}

test('Spring cam follows the actual red axle, respects obstacles and returns to the driving camera',async()=>{
 const {scene}=await loadFixture(readFileSync('public/belle/vehicles/hydraulics-cadillac.glb'));
 fitCadillacWireWheels(scene);
 const terrain=flatTerrain(),ride=new CadillacRide(scene,terrain,undefined,'hydraulic-cadillac');
 const camera=new T.PerspectiveCamera(54,1.6,.04,2000);
 const look=()=>{ride.camera(camera,false,0,.1,1/60,false);camera.updateMatrixWorld(true);};
 try{
  assert(!ride.setSpringCamera('front'));ride.start();
  for(const axle of ['front','rear'] as const){
   ride.sim.pose.heading=axle==='front'?.54:-1.28;
   ride.present(1/60,0,false);
   assert(ride.setSpringCamera(axle));look();
   const atRest=camera.position.y;
   assert(ride.hydraulics!.hop(axle==='front',0));
   let highest=0;
   for(let i=0;i<100;i++){
    camera.aspect=i%2?1.44:.75;
    ride.present(1/60,0,false);look();
    highest=Math.max(highest,camera.position.y-atRest);
    const prefix='Hydraulic_'+(axle==='front'?'FL':'RR')+'_';
    for(const name of ['ChassisMount','HubMount']){
     const v=scene.getObjectByName(prefix+name)!.getWorldPosition(new T.Vector3()).project(camera);
     assert(v.x>-.97&&v.x<.35&&Math.abs(v.y)<1&&Math.abs(v.z)<1,'visible alongside switch panel');
    }
   }
   assert(highest>.45);
  }
  ride.sim.pose.speed=.3;ride.present(1/60,0,false);look();
  assert.equal(ride.springCamera,undefined);assert(!ride.setSpringCamera('front'));
  assert.equal(camera.fov,54);assert(camera.position.y>2);
  ride.sim.pose.speed=0;assert(ride.setSpringCamera('rear'));
  terrain.raycastObstacle=()=>.38;look();assert.equal(ride.springCamera,undefined);
  assert.match(ride.hydraulics!.feedback,/obstacle/);
  assert(ride.setSpringCamera('front'));ride.leave();assert.equal(ride.springCamera,undefined);
 }finally{ride.dispose();}
});

test('red front and rear hops launch, coast, land and settle identically across display rates',async()=>{
 const {scene}=await loadFixture(readFileSync('public/belle/vehicles/hydraulics-cadillac.glb'));
 fitCadillacWireWheels(scene);
 const ride=new CadillacRide(scene,flatTerrain(),undefined,'hydraulic-cadillac'),rig=ride.hydraulics!;
 const keys=new Set<string>();
 try{
  for(const front of [true,false]){
   let baseline:number[]|undefined;
   for(const hz of [15,30,60,120]){
    rig.reset();
    assert(!rig.hop(front,NaN));
    assert(rig.hop(front,0));
    assert(!rig.hop(!front,0));
    const samples:number[]=[],heights:number[]=[];
    let impacts=0,compressed=false,rebounded=false;
    for(let frame=1;frame<=hz*2;frame++){
     const axle=rig.update(1/hz,keys),lift=front?axle.front:axle.rear;
     const end=rig.heave+(front?-1:1)*rig.pitch*3.213*.5;
     heights.push(lift);
     if(frame%(hz/15)===0)samples.push(lift,rig.heave,rig.pitch);
     if(frame===1){
      assert(end<0&&rig.audio.flow!>0,'pump loads the spring before takeoff');
      assert.equal(lift,0);
     }
     if(lift>.01){
      assert.equal(front?rig.handling.steering:rig.handling.torque,0);
      assert.equal(rig.diagnostics().loads[front?0:2],0);
      if(lift>.4)assert.equal(rig.audio.flow,0,'pump stops during free flight');
     }
     if(rig.audio.landing){
      impacts++;
      assert.equal(lift,0);
      assert(rig.audio.valve!>0);
     }
     if(impacts){
      assert.equal(lift,0,'the tires remain planted through rebound');
      if(end<.06)compressed=true;
      if(compressed&&end>.08)rebounded=true;
     }
    }
    const peak=heights.indexOf(Math.max(...heights));
    const acceleration=(heights[peak-1]-2*heights[peak]+heights[peak+1])*hz*hz;
    assert(Math.abs(acceleration+9.81)<1e-8,'gravity controls the descent');
    assert.equal(impacts,1);
    assert(compressed&&rebounded,'the body overshoots and settles on the planted wheels');
    assert.equal(rig.heave,0);
    assert.deepEqual(rig.handling,{torque:1,steering:1});
    assert.deepEqual(rig.audio,{pressure:0,flow:0,valve:0,landing:0});
    baseline??=samples;
    assert(samples.every((v,i)=>Math.abs(v-baseline![i])<1e-8));
   }
  }
 }finally{ride.dispose();}
});

test('red corner valves spool, trap a partial stroke and settle without repeated impacts',async()=>{
 const {scene}=await loadFixture(readFileSync('public/belle/vehicles/hydraulics-cadillac.glb'));
 fitCadillacWireWheels(scene);
 const ride=new CadillacRide(scene,flatTerrain(),undefined,'hydraulic-cadillac'),rig=ride.hydraulics!;
 const keys=new Set<string>(['PageUp','KeyU']);
 try{
  for(const hz of [15,30,60,120]){
   rig.reset();
   const step=(seconds:number,dir:number)=>{
    for(let i=0;i<Math.round(hz*seconds);i++)rig.update(1/hz,dir>0?keys:new Set(),dir<0?-1:0);
   };
   step(.4,1);
   assert(rig.audio.flow!>0&&rig.audio.pressure>0&&!rig.audio.valve);
   step(1,0);
   const [fl,...rest]=rig.diagnostics().travelM;
   assert(fl>.118&&fl<.122,'manual flow includes valve delay');
   assert.deepEqual(rest,[0,0,0]);
   assert.equal(rig.audio.pressure,0);
   rig.select('7');step(.2,-1);
   assert(rig.audio.valve!>0&&rig.audio.pressure<0&&!rig.audio.flow);
   step(1,0);
   assert(rig.selectedHeight>.047&&rig.selectedHeight<.053,'release holds a partial dump');
   assert.equal(rig.audio.landing,0);
   assert(rig.hop(true,0));
   step(.4,0);
   rig.reset();
   assert.deepEqual(rig.update(1/hz,new Set()),{front:0,rear:0});
   assert.deepEqual(rig.audio,{pressure:0,flow:0,valve:0,landing:0});
  }
 }finally{ride.dispose();}
});

test('timing a second switch at low-rider touchdown builds a full hop without rapid-fire stacking',async()=>{
 const {scene}=await loadFixture(readFileSync('public/belle/vehicles/hydraulics-cadillac.glb'));
 fitCadillacWireWheels(scene);
 const ride=new CadillacRide(scene,flatTerrain(),undefined,'hydraulic-cadillac'),rig=ride.hydraulics!;
 const empty=new Set<string>();
 try{
  for(const hz of [15,30,60,90,120]){
   for(const rolling of [false,true]){
    rig.reset();
    rig.stance('low');
    for(let i=0;i<hz;i++)rig.update(1/hz,empty);
    assert(rig.key('NumpadAdd',false,false,0));
    const peaks=[0,0,0],impacts:number[]=[];
    for(let i=0;i<hz*3;i++){
     if(i===Math.round(.55*hz)){
      assert(!rig.hop(false,0),'cannot kick the planted axle during a hop');
      assert(rig.hop(true,0),'a correctly timed tap should recharge the front');
      assert(!rig.hop(true,0),'a third tap cannot stack');
     }
     const {front,rear}=rig.update(1/hz,empty,0,rolling&&i/hz>.55?3:0);
     assert.equal(rear,0);
     assert(front>=0&&front<=.460001);
     peaks[impacts.length]=Math.max(peaks[impacts.length],front);
     if(rig.audio.landing)impacts.push(rig.audio.landing);
    }
    assert(peaks[0]>.175&&peaks[0]<.185);
    assert.equal(impacts.length,rolling?1:2);
    if(rolling)assert.equal(peaks[1],0,'speed interlock cancels a queued stroke');
    else{
     assert(peaks[1]>.45,'the next impulse builds through compression');
     assert(impacts[1]>impacts[0]);
    }
    assert.equal(peaks[2],0);
    assert(Math.abs(rig.heave+.11)<.0001,'the selected ride height is restored');
   }
  }
 }finally{ride.dispose();}
});

test('red Cadillac exposes four wound springs and extends the seats without rebuilding hardware',async()=>{
  const {scene}=await loadFixture(readFileSync('public/belle/vehicles/hydraulics-cadillac.glb'));
  fitCadillacWireWheels(scene);
  const ride=new CadillacRide(scene,flatTerrain(),undefined,'hydraulic-cadillac'),rig=ride.hydraulics!;
  const root=scene.getObjectByName('Cadillac_Model')!;
  const pack=root.getObjectByName('Hydraulic_SpringAssemblies') as T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>;
  assert(pack?.isMesh);
  const springTriangles=pack.geometry.userData.springTriangles;
  assert(springTriangles>0&&springTriangles<=5500);
  const axleTriangles=pack.geometry.index!.count/3-springTriangles;
  assert(axleTriangles>0&&axleTriangles<=1500,'the frame and axle share the spring draw');
  const vertices=pack.geometry.getAttribute('position') as T.BufferAttribute;
  const colors=pack.geometry.getAttribute('color');
  const camera=new T.PerspectiveCamera(54,1.6,.04,2000);
  const measure=(stance:'low'|'raised')=>{
    rig.stance(stance);
    for(let i=0;i<60;i++)ride.present(1/60,0,false);
    scene.updateMatrixWorld(true);
    const version=vertices.version;
    rig.updateCylinders();
    assert.equal(pack.geometry.getAttribute('position'),vertices);
    assert.equal(vertices.version,version,'idle hardware should not upload');
    return rig.hubs.map(({hub,front},i)=>{
      const side=Math.sign(hub.position.x);
      const prefix='Hydraulic_'+['FL','FR','RL','RR'][i]+'_';
      const upper=root.getObjectByName(prefix+'ChassisMount')!.getWorldPosition(new T.Vector3());
      const lower=root.getObjectByName(prefix+'HubMount')!.getWorldPosition(new T.Vector3());
      // Look from the real spring camera under the car and mirror its
      // position for the opposite wheel. Include the floor, lines and axle.
      assert(ride.setSpringCamera(front?'front':'rear'));
      ride.camera(camera,false,0,.1,1/60,true);
      const origin=root.worldToLocal(camera.position.clone());
      origin.x=side*Math.abs(origin.x);
      root.localToWorld(origin);
      const ray=new T.Raycaster(),direction=new T.Vector3();
      // A fully gold triangle in the centre of the stroke is wire. The
      // polished cups and the coloured subframe cannot satisfy this check.
      const exposed=[false,false];
      for(let j=0;j<24;j++){
        const half=j<12?0:1;
        if(exposed[half])continue;
        direction.lerpVectors(lower,upper,.2+j*.025).sub(origin).normalize();
        ray.set(origin,direction);
        const hit=ray.intersectObject(root,true)[0];
        if(hit?.object===pack&&hit.face&&hit.faceIndex!=null&&hit.faceIndex<springTriangles&&
           [hit.face.a,hit.face.b,hit.face.c].every(n=>colors.getX(n)>.95&&colors.getZ(n)<.4))exposed[half]=true;
      }
      assert(exposed.every(Boolean),'spring hidden at '+prefix+stance);
      return {travel:upper.y-hub.getWorldPosition(new T.Vector3()).y,stroke:upper.y-lower.y};
    });
  };
  try{
    ride.start();
    const low=measure('low'),raised=measure('raised');
    for(let i=0;i<4;i++){
      const travel=raised[i].travel-low[i].travel;
      assert(travel>.24,'independent suspension travel');
      const stroke=raised[i].stroke-low[i].stroke;
      assert(Math.abs(stroke-travel*(i<2 ? .58 : 1))<.001,'wishbone and axle motion ratios');
    }
  }finally{ride.dispose();}
  assert(!pack.parent,'dispose detaches all four springs');
});

test('the red Cadillac has a visible plated axle and a private floor recess, with shared assets restored on disposal',async()=>{
  const {scene}=await loadFixture(readFileSync('public/belle/vehicles/hydraulics-cadillac.glb'));
  fitCadillacWireWheels(scene);
  const trim=scene.getObjectByName('Cadillac_Body')!.children.find(o=>o instanceof T.Mesh&&o.material.name==='Cadillac_Trim') as T.Mesh;
  const original=trim.geometry,points=original.getAttribute('position'),snapshot=points.array.slice();
  const peer=scene.clone(true).getObjectByName(trim.name) as T.Mesh;
  const ride=new CadillacRide(scene,flatTerrain(),undefined,'hydraulic-cadillac');
  const root=scene.getObjectByName('Cadillac_Model')!;
  const pack=root.getObjectByName('Hydraulic_SpringAssemblies') as T.Mesh;
  const pan=trim.geometry;
  assert.notEqual(pan,original);assert.equal(peer.geometry,original);
  let freed=0;pan.addEventListener('dispose',()=>freed++);
  try{
    ride.start();
    ride.hydraulics!.stance('raised');
    for(let i=0;i<60;i++)ride.present(1/60,0,false);
    scene.updateMatrixWorld(true);
    const ray=new T.Raycaster();
    const origin=new T.Vector3(0,.34,-3.3).applyMatrix4(root.matrixWorld);
    ray.set(origin,new T.Vector3(0,0,1).transformDirection(root.matrixWorld));
    const cover=ray.intersectObject(root,true)[0];
    assert(cover?.object===pack&&cover.faceIndex!>=pack.geometry.userData.springTriangles,'rear cover is visible below the raised car');
    const panPoints=pan.getAttribute('position');
    for(let i=0;i<points.count;i++){
      assert.equal(panPoints.getX(i),points.getX(i));
      assert.equal(panPoints.getZ(i),points.getZ(i));
      if(panPoints.getY(i)===points.getY(i))continue;
      const z=points.getZ(i);
      assert(Math.abs(points.getX(i))<=.668&&points.getY(i)<.573&&
          ((z>=-1.98&&z<=-1.2)||(z>=1.24&&z<=1.935)),'only the inner floor can move');
    }
  }finally{ride.dispose();}
  assert.equal(freed,1);assert.equal(trim.geometry,original);assert.equal(peer.geometry,original);
  assert.deepEqual(points.array,snapshot);
});

for(const red of [false,true]){
 test((red?'red':'silver')+' Cadillac keeps the live rearview assembly behind the windshield',async()=>{
  const scene=red?(await loadFixture(readFileSync('public/belle/vehicles/hydraulics-cadillac.glb'))).scene:car();
  if(red){
   fitCadillacWireWheels(scene);
   const {fitHydraulicCadillacCabin}=await import('./hydraulicCadillacCabin.ts');
   fitHydraulicCadillacCabin(scene,car());
  }
  const ride=new CadillacRide(scene,flatTerrain(),undefined,red?'hydraulic-cadillac':'cadillac');
  const cabin=scene.getObjectByName('SprungBody')!;
  const windshield=scene.getObjectByName(red?'Cadillac_Body_Mesh_9':'Coachwork_6') as T.Mesh;
  const front=scene.getObjectByName('Rearview mirror glass') as T.Mesh;
  const shell=scene.getObjectByName('Rearview mirror housing') as T.Mesh;
  const stem=scene.getObjectByName('Rearview mirror stem') as T.Mesh;
  const camera=new T.PerspectiveCamera(54,4/3,.04,100);
  try{
   ride.start();
   const ray=new T.Raycaster();
   for(const stance of ['cruise','raised','low'] as const){
    ride.switchHydraulics!.panelActive=true;
    ride.switchHydraulics!.stance(stance);
    for(let i=0;i<60;i++)ride.present(1/60,0,false);
    scene.updateMatrixWorld(true);
    const forward=new T.Vector3(0,0,1).transformDirection(cabin.matrixWorld);
    for(const part of [front,shell,stem]){
     assert.equal(part.parent,cabin);
     const positions=part.geometry.getAttribute('position');
     let nearest=Infinity;
     for(let i=0;i<positions.count;i++){
      const p=new T.Vector3().fromBufferAttribute(positions,i).applyMatrix4(part.matrixWorld);
      ray.set(p,forward);
      const hit=ray.intersectObject(windshield,false)[0];
      assert(hit&&hit.distance>.0001&&hit.distance<.2,part.name+' crosses the windshield');
      nearest=Math.min(nearest,hit.distance);
     }
     if(part===stem)assert(nearest<.003,'the support should meet the inside glass');
    }
    for(const aspect of [4/3,16/9]){
     camera.aspect=aspect;
     ride.camera(camera,true,0,.1,1/60,true,'chase','Driver');
     camera.updateMatrixWorld(true);
     const pos=front.geometry.getAttribute('position');
     for(let i=0;i<pos.count;i++){
      const projected=new T.Vector3().fromBufferAttribute(pos,i).applyMatrix4(front.matrixWorld).project(camera);
      assert(Math.abs(projected.x)<1&&Math.abs(projected.y)<1&&Math.abs(projected.z)<1);
     }
    }
   }
  }finally{ride.dispose();}
  for(const part of [front,shell,stem])assert(!part.parent);
 });
}

test('music flexes only the red deck between the hinges and the latch, and returns to rest',async()=>{
  const {scene}=await loadFixture(readFileSync('public/belle/vehicles/hydraulics-cadillac.glb'));
  fitCadillacWireWheels(scene);
  const paint=scene.getObjectByName('Cadillac_Body_Mesh_8') as T.Mesh;
  const original=paint.geometry,rest=original.getAttribute('position');
  const peer=scene.clone(true).getObjectByName(paint.name) as T.Mesh;
  const ride=new CadillacRide(scene,flatTerrain(),undefined,'hydraulic-cadillac');
  const anchor=ride.trunkSpeakerAnchor!;
  try{
    ride.start();
    assert(anchor.position.z< -2&&anchor.parent===scene.getObjectByName('ChassisGeometry'));
    const state=ride.networkState;
    ride.setTrunkBass(0,1/60);assert.equal(paint.geometry,original);
    ride.setTrunkBass(1,1/60);
    assert.notEqual(paint.geometry,original);assert.equal(peer.geometry,original);
    const p=paint.geometry.getAttribute('position') as T.BufferAttribute;
    let moved=0,peak=0;
    for(let i=0;i<p.count;i++){
      if(rest.getY(i)===p.getY(i))continue;
      assert(p.getZ(i)<-1.81&&p.getY(i)>.78&&Math.abs(p.getX(i))<.70);
      if(p.getY(i)-rest.getY(i)>p.getY(peak)-rest.getY(peak))peak=i;
      moved++;
    }
    assert(moved>25&&p.getY(peak)-rest.getY(peak)>.009);
    for(let i=0;i<3;i++)ride.setTrunkBass(1,1/60);
    assert(p.getY(peak)<rest.getY(peak)-.008);
    assert.deepEqual(ride.networkState,state);
    ride.setTrunkBass(0,1/60);assert.deepEqual(p.array,rest.array);
    const idle=p.version;
    ride.setTrunkBass(0,1/60);assert.equal(p.version,idle);
    ride.setTrunkBass(.75,1/30);ride.leave();assert.deepEqual(p.array,rest.array);
  }finally{ride.dispose();}
  assert.equal(paint.geometry,original);assert(!anchor.parent);
});

test('silver bass pulses move the latched lid without opening it, then drive three cones',()=>{
  const scene=car(),ride=new CadillacRide(scene,flatTerrain()),access=ride.access!,lid=access.trunkLid;
  const woofer=ride.trunk!.root.getObjectByName('Cadillac_Trunk_Sound_System_black') as T.Mesh;
  const paint=scene.getObjectByName('Coachwork_4') as T.Mesh,original=paint.geometry;
  try{
    ride.start();
    const panels=ride.networkState.panels;
    ride.setTrunkBass(1,1/60);
    assert(lid.visible&&lid.rotation.x>.006&&!access.held);
    assert.deepEqual(ride.networkState.panels,panels);
    assert.equal(woofer.morphTargetInfluences![0],0);
    assert.notEqual(paint.geometry,original);
    ride.setTrunkBass(0,1/60);
    assert.equal(lid.rotation.x,0);assert(!lid.visible);assert.equal(paint.geometry,original);
    assert(ride.toggleTrunk().accepted);ride.present(1/60,0,true);
    assert.equal(access.trunkProgress,1);
    ride.setTrunkBass(1,1/60);
    assert(Math.abs(lid.rotation.x-1.25)<.002);
    assert.equal(woofer.morphTargetInfluences![0],1);
    const pos=woofer.geometry.getAttribute('position'),point=new T.Vector3();
    for(const [x,z] of [[-.39,-1.98],[.39,-1.98],[0,-2.30]]){
      let peak=0;
      for(let i=0;i<pos.count;i++){
        const radius=Math.hypot(pos.getX(i)-x,pos.getZ(i)-z);
        if(radius>.212)continue;
        woofer.getVertexPosition(i,point);
        if(radius>.18)assert.equal(point.y,pos.getY(i),'rim stays bolted down');
        if(radius<.08)peak=Math.max(peak,point.y-pos.getY(i));
      }
      assert(Math.abs(peak-.019)<1e-6);
    }
    ride.setTrunkBass(0,1/60);
    assert.equal(lid.rotation.x,1.25);assert.equal(woofer.morphTargetInfluences![0],0);
    ride.leave();assert(!access.held&&!lid.visible);
  }finally{ride.dispose();}
});

test('all four red suspension seats stay on their carriers and the shafts reach the wheel discs',async()=>{
  const {scene}=await loadFixture(readFileSync('public/belle/vehicles/hydraulics-cadillac.glb'));
  fitCadillacWireWheels(scene);
  const ride=new CadillacRide(scene,flatTerrain(),undefined,'hydraulic-cadillac'),rig=ride.hydraulics!;
  const chassis=scene.getObjectByName('ChassisGeometry')!;
  const assembly=scene.getObjectByName('Hydraulic_SpringAssemblies') as T.Mesh;
  const vertices=assembly.geometry.getAttribute('position');
  const belly=scene.getObjectByName('Cadillac_Underbody') as T.Mesh;
  const point=new T.Vector3();
  try{
    ride.start();
    assert(belly.parent===chassis&&belly.geometry.index!.count>0);
    for(const angle of [-.49,0,.49]){
      chassis.rotation.set(angle===0?0:.036,0,-.055);
      rig.hubs.forEach(({hub,spin,front},i)=>{
        hub.rotation.y=front?angle:0;hub.position.y=.365164+(i%2?.052:-.052);spin.rotation.x+=1;
      });
      rig.updateCylinders();scene.updateMatrixWorld(true);
      const rear=rig.hubs[3].hub.position,left=rig.hubs[2].hub.position;
      rig.hubs.forEach(({hub,front},i)=>{
        const side=Math.sign(hub.position.x),corner=['FL','FR','RL','RR'][i];
        const seat=scene.getObjectByName('Hydraulic_'+corner+'_HubMount')!;
        const carrier=front?new T.Vector3(side*.397,.302,1.605).applyMatrix4(chassis.matrix)
          .lerp(hub.position.clone().add(new T.Vector3(-side*.150,-.1,0)),.58)
          :rear.clone().lerp(left,(seat.position.x-rear.x)/(left.x-rear.x));
        carrier.y+=front?.023:.047;
        assert(seat.position.distanceTo(carrier)<1e-5,corner+' lower mount');
        // The wishbone follows the pitching crossmember. On level ground
        // the lower eye lines up with the axle to within a millimetre.
        if(!angle)assert(Math.abs(seat.position.z-hub.position.z)<.001);
        const rim=scene.getObjectByName('Cadillac_Wire_Rim_'+corner)!;
        const toRim=rim.matrixWorld.clone().invert().multiply(assembly.matrixWorld);
        let inner=false,outer=false;
        for(let j=0;j<vertices.count;j++){
          point.fromBufferAttribute(vertices,j).applyMatrix4(toRim);
          if(Math.hypot(point.y,point.z)>.042)continue;
          if(point.x<-.030&&point.x>-.13)inner=true;
          if(point.x>-.016&&point.x<.002)outer=true;
        }
        assert(inner&&outer,corner+' shaft must span the rear face of the rim disc');
      });
    }
  }finally{ride.dispose();}
  assert(!belly.parent);
});

test('the red chassis clears the pavement in all sixteen corner switch combinations',async()=>{
  const {scene}=await loadFixture(readFileSync('public/belle/vehicles/hydraulics-cadillac.glb'));
  fitCadillacWireWheels(scene);
  const ride=new CadillacRide(scene,flatTerrain(),undefined,'hydraulic-cadillac'),rig=ride.hydraulics!;
  const pt=new T.Vector3();
  try{
    ride.start();
    for(let mask=0;mask<16;mask++){
      rig.reset();rig.stance('low');
      const keys=new Set(['KeyU','KeyO','KeyJ','KeyL'].filter((_,i)=>mask&(1<<i)));
      if(mask)keys.add('PageUp');
      for(let i=0;i<20;i++)ride.present(.1,0,false,keys);
      scene.updateMatrixWorld(true);
      for(const name of ['Cadillac_Body_Mesh_3','Cadillac_Body_Mesh_6','Cadillac_Underbody','Hydraulic_SpringAssemblies']){
        const mesh=scene.getObjectByName(name) as T.Mesh,p=mesh.geometry.getAttribute('position');
        let min=Infinity;
        for(let i=0;i<p.count;i++)min=Math.min(min,pt.fromBufferAttribute(p,i).applyMatrix4(mesh.matrixWorld).y);
        assert(min>0,name+' clearance at mask '+mask+' was '+min);
      }
    }
  }finally{ride.dispose();}
});
