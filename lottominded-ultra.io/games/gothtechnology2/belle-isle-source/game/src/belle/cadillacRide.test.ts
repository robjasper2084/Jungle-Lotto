import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from 'three';
import {CadillacRide,cadillacModel} from './cadillacRide.ts';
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
const pedals={gas:1,brake:0,steer:0,handbrake:false};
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

test('hydraulic Cadillac fits shared wire rims to the original tires and completes a front hop',async t=>{
  const asset=await loadFixture(readFileSync('public/belle/vehicles/hydraulics-cadillac.glb'));
  const tireMeshes=['FL','FR','RL','RR'].map(corner=>{
    const wheel=asset.scene.getObjectByName('WheelGeometry_'+corner)!;
    return wheel.children.find(part=>(part as T.Mesh<T.BufferGeometry,T.Material>).material?.name==='Cadillac_Rubber')!;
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
  const rims=['FL','FR','RL','RR'].map((corner,index)=>{
    const rim=model.getObjectByName('Cadillac_Wire_Rim_'+corner) as T.Mesh;
    assert.equal(rim.parent,tireMeshes[index].parent);
    assert.equal(rim.parent!.children.length,2,'the original tire and a single rim draw remain');
    assert.equal(rim.rotation.y,corner.endsWith('R')?Math.PI:0);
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
  assert.equal(hydraulics.hop(true,0),true);
  advance(30);
  assert(hydraulics.hubs[0].hub.position.y>hydraulics.hubs[2].hub.position.y+.1);
  advance(70);
  assert(Math.abs(hydraulics.hubs[0].hub.position.y-hydraulics.hubs[2].hub.position.y)<.001);
  ride.leave();ride.start();
  assert(Math.abs(body.position.y)<.001);
  assert.equal(ride.diagnostics().vehicle,'hydraulic-cadillac');
  ride.dispose();
});
