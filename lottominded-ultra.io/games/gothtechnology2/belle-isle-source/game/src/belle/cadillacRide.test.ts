import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from 'three';
import {CadillacRide,cadillacModel,fitCadillacPreview} from './cadillacRide.ts';
import {CarController} from './carController.ts';
import {carSeats} from './carSeats.ts';
import {fitCadillacWireWheels,fitSilverCadillacWheels} from './cadillacWireWheels.ts';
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
fitSilverCadillacWheels(actual.scene);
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
test('silver Fleetwood fits shared 14-inch wire wheels with the whitewalls facing out',t=>{
  const model=car(),geometries=new Set<T.BufferGeometry>(),materials=new Set<T.Material>();
  const bead=14*.0254/2,radius=bead+.195*.65;
  let calls=0,triangles=0;
  model.updateMatrixWorld(true);
  model.traverse(part=>{
    if(part instanceof T.Mesh){calls++;triangles+=part.geometry.index.count/3;}
  });
  assert(calls<=22&&triangles<55000,'retain mobile rendering budget after fitting');
  for(const corner of ['FL','FR','RL','RR']){
    const wheel=model.getObjectByName('Tire'+corner)!;
    assert.equal(wheel.children.length,2);
    const mesh=(name:string)=>wheel.children.find(o=>o instanceof T.Mesh&&o.material.name===name) as T.Mesh<T.BufferGeometry,T.Material>;
    const tire=mesh('Whitewall and tread'),rim=mesh('Wire wheel and crest');
    for(const part of [tire,rim]){geometries.add(part.geometry);materials.add(part.material);}
    const pos=tire.geometry.attributes.position,color=tire.geometry.attributes.color;
    const center=wheel.getWorldPosition(new T.Vector3()),v=new T.Vector3();
    let inner=Infinity,outer=0,stripeMin=Infinity,stripeMax=0;
    for(let i=0;i<pos.count;i++){
      const r=Math.hypot(pos.getY(i),pos.getZ(i));
      inner=Math.min(inner,r);outer=Math.max(outer,r);
      if(color.getX(i)<.8||color.getY(i)<.8||color.getZ(i)<.7)continue;
      stripeMin=Math.min(stripeMin,r);stripeMax=Math.max(stripeMax,r);
      v.fromBufferAttribute(pos,i).applyMatrix4(tire.matrixWorld);
      assert(Math.abs(v.x)>Math.abs(center.x)+.09,corner+' whitewall must face out');
    }
    assert(Math.abs(inner-bead)<1e-6&&Math.abs(outer-radius)<1e-6,'195/65 R14 bead and tread');
    assert(Math.abs(stripeMax-stripeMin-.020)<1e-6,'20 mm white stripe');
    const size=(o:T.Mesh)=>new T.Box3().setFromObject(o,true).getSize(new T.Vector3());
    assert(Math.abs(size(rim).y-2*(bead+.010))<1e-6,'rolled lip extends 10 mm beyond bead');
    assert(Math.abs(size(tire).x-.195)<1e-6&&Math.abs(center.y-radius)<1e-6);
  }
  assert.equal(geometries.size,2);assert.equal(materials.size,2);
  t.diagnostic(`Fitted silver Fleetwood has ${calls} mesh draws and ${triangles} triangles.`);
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
test('the silver lowrider clears the fenders at steering lock and rolls with road contact',()=>{
  const model=car(),ride=new CadillacRide(model,flatTerrain());
  const radius=.30455,triangle=new T.Triangle(),toHub=new T.Matrix4();
  const corners=['FL','FR','RL','RR'].map(name=>({
    hub:model.getObjectByName('Hub'+name)!,wheel:model.getObjectByName('Tire'+name)!,
  }));
  // The intersection of these two bounds encloses the tire at every
  // phase. A square box alone would count empty corners near the tread.
  const box=new T.Box3().setFromCenterAndSize(new T.Vector3(),new T.Vector3(.195,2*radius,2*radius));
  const origin=new T.Vector3(),nearest=new T.Vector3(),bound=Math.hypot(radius,.195/2);
  const coachwork=model.getObjectByName('Coachwork')!;
  const panels=coachwork.children.filter((o):o is T.Mesh=>o instanceof T.Mesh&&
    ['Fleetwood silver','Polished trim','Upholstery and details'].includes(o.material.name));
  assert.equal(panels.length,3);
  try{
    ride.start();
    for(const steering of [-.43,0,.43]){
      ride.sim.pose.steering=steering;ride.present(0,0,true);model.updateMatrixWorld(true);
      for(const {hub,wheel} of corners){
        assert.equal(Math.sign(hub.rotation.y),hub.name.startsWith('HubF')?Math.sign(steering):0);
        assert(Math.abs(new T.Box3().setFromObject(wheel,true).min.y)<1e-6,'flat pavement contact');
        for(const mesh of panels){
          toHub.copy(hub.matrixWorld).invert().multiply(mesh.matrixWorld);
          const index=mesh.geometry.index!,pos=mesh.geometry.attributes.position;
          for(let i=0;i<index.count;i+=3){
            triangle.setFromAttributeAndIndices(pos,index.getX(i),index.getX(i+1),index.getX(i+2));
            triangle.a.applyMatrix4(toHub);triangle.b.applyMatrix4(toHub);triangle.c.applyMatrix4(toHub);
            if(box.intersectsTriangle(triangle))
              assert(triangle.closestPointToPoint(origin,nearest).length()>bound,hub.name+' intersects fender or liner');
          }
        }
      }
    }
    ride.sim.pose.steering=0;
    for(const direction of [1,-1]){
      ride.sim.pose.speed=direction*radius*10;ride.present(.1,0,true);
      for(const {wheel} of corners){
        assert(Math.abs(wheel.parent!.rotation.x-(direction===1?1:0))<1e-6,'one radian per tire radius');
        assert(Math.abs(new T.Box3().setFromObject(wheel,true).min.y)<.0007,'rolling contact');
      }
    }
  }finally{ride.dispose();}
});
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
  const silverCorner=silver.scene.getObjectByName('TireFL')!;
  assert(Math.abs(silverCorner.getWorldPosition(new T.Vector3()).y-.30455)<1e-6,'the loader fits the gray car separately');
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
      assert(Math.abs(wheel.position.x)>.12,'lower hydraulic eye sits behind the brake disc');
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
    assert.equal(ride.accessSnapshot()?.trunk.progress,0,'the red trunk starts latched');
    assert.equal(ride.toggleRearDoor('left').reason,'unavailable');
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
     rig.beginSwitch(i);rig.endSwitch(true);tick(1);
     assert(rig.switchLevel(i)<.02);
     rig.beginSwitch(i);tick(.4);rig.endSwitch();tick(.8);
     assert(rig.switchLevel(i)>.35&&rig.switchLevel(i)<.55);
    }
   }
  }finally{ride.dispose();}
 });
}

for(const variant of ['cadillac','hydraulic-cadillac'] as const){
 test(variant+' displays the pump rack, obeys trunk clearance and resets on exit',async()=>{
  const silver=variant==='cadillac',terrain=flatTerrain();
  const model=silver?car():(await loadFixture(readFileSync('public/belle/vehicles/hydraulics-cadillac.glb'))).scene;
  const ride=new CadillacRide(model,terrain,undefined,variant);
  try{
   ride.start();
   const system=ride.trunk!,lid=ride.access!.trunkLid;
   assert(!system.root.visible);assert.equal(lid.rotation.x,0);
   const resting=ride.networkState;
   ride.setTrunkBass(1,1/60);
   assert(lid.rotation.x>.006&&lid.visible&&!ride.access!.held);
   assert(!system.root.visible,'a pulse must not reveal the rack through the paint');
   assert.deepEqual(ride.networkState,resting);
   for(let i=0;i<3;i++)ride.setTrunkBass(1,1/60);
   assert(lid.rotation.x<0,'the latch must return through neutral');
   ride.setTrunkBass(0,1/60);
   assert.equal(lid.rotation.x,0);
   assert.equal(ride.access!.diagnostics().activeMask,0);
   ride.sim.pose.speed=2;assert.equal(ride.toggleTrunk().reason,'moving');
   ride.sim.pose.speed=0;terrain.obstructed=()=>true;
   assert.equal(ride.toggleTrunk().reason,'blocked');
   terrain.obstructed=()=>false;
   assert(ride.toggleTrunk().accepted);
   ride.update(.04,idle,0,false);assert(lid.rotation.x>0&&lid.rotation.x<1);
   ride.update(.04,idle,0,true);
   assert.equal(lid.rotation.x,silver?1.25:1.138);
   const info=system.diagnostics();
   assert.equal(info.speakerCount,silver?6:0);assert.equal(info.pumps,3);
   assert.equal(info.batteries,4);assert(info.visible&&info.meshes<=7&&info.triangles<11000);
   assert.equal(system.lidPanel.visible,silver);
   if(silver){
    const cones=system.lidPanel.getObjectByName('Sterling | Matched woofer diaphragms')!;
    const rest=cones.position.clone();
    system.setBass(1);assert(Math.abs(cones.position.z-rest.z-.005)<1e-7);
    system.setBass(0);assert(cones.position.equals(rest));
    ride.setTrunkBass(1,1/60);assert(cones.position.z>rest.z);
    for(let i=0;i<3;i++)ride.setTrunkBass(1,1/60);
    assert(cones.position.z<rest.z);
    ride.setTrunkBass(0,1/60);
    assert(cones.position.equals(rest));assert.equal(lid.rotation.x,1.25);
    const bay=new T.Box3().setFromObject(system.root,true);
    const baffle=new T.Box3().setFromObject(system.lidPanel,true);
    assert(!bay.intersectsBox(baffle));
   }
   assert(ride.setTrunkView(true));assert(ride.setTrunkView(false));
   assert(ride.toggleTrunk().accepted);
   ride.update(.04,idle,0,true);assert.equal(lid.rotation.x,0);
   assert(!system.root.visible&&!system.lidPanel.visible);
   if(silver)assert(!new T.Box3().setFromObject(system.root,true).intersectsBox(new T.Box3().setFromObject(system.lidPanel,true)));
   ride.presentNetworkPanels([.5,0,0]);assert.equal(ride.access!.trunkProgress,.5);
   ride.leave();assert(!system.root.visible);assert.equal(lid.rotation.x,0);
  }finally{ride.dispose();}
 });
}
type SuspensionSamples={
  firstLiner:number;endLiner:number;
  corners:{name:string;coil:number;upright:number;frame:number}[];
};
function carBudget(model:T.Object3D){
  let calls=0,triangles=0;
  model.traverseVisible(part=>{
    if(!(part instanceof T.Mesh))return;
    calls+=Array.isArray(part.material)?part.geometry.groups.length:1;
    triangles+=(part.geometry.index?.count??part.geometry.attributes.position.count)/3;
  });
  return {calls,triangles};
}

for(const variant of ['cadillac','hydraulic-cadillac'] as const){
 test(variant+' suspension follows the chassis and steering pivots independently of tire spin',async t=>{
  const red=variant==='hydraulic-cadillac';
  const source=red?(await loadFixture(readFileSync('public/belle/vehicles/hydraulics-cadillac.glb'))).scene:actual.scene;
  if(red)fitCadillacWireWheels(source);
  const panelOf=(o:T.Object3D)=>o.getObjectByName('PanelReveals') as T.Mesh<T.BufferGeometry,T.Material>;
  const original=panelOf(source).geometry,base=carBudget(source);
  const showroom=source.clone(true),display=fitCadillacPreview(showroom,red);
  assert(display);
  assert.equal(panelOf(source).geometry,original,'showroom must leave the source model intact');
  assert.equal(carBudget(showroom).calls,base.calls);
  const displayCount=panelOf(showroom).geometry.index!.count;
  display.dispose();
  assert.equal(panelOf(showroom).geometry,original);
  let curb=0;
  const road=flatTerrain();
  road.height=(x:number)=>Math.sign(x)*curb;
  const make=()=>new CadillacRide(source.clone(true),road,undefined,variant);
  const ride=make(),other=make(),model=ride.model;
  const body=model.getObjectByName(red?'ChassisGeometry':'SprungBody')!;
  const panel=panelOf(model),g=panel.geometry,otherGeometry=panelOf(other.model).geometry;
  let disposed=0,materialsDisposed=0;
  g.addEventListener('dispose',()=>disposed++);
  panel.material.addEventListener('dispose',()=>materialsDisposed++);
  try{
    ride.start();other.start();model.updateMatrixWorld(true);
    // Compare against the same ride without its two existing mirror fixtures.
    const budget=carBudget(model),extra=(g.index!.count-original.index!.count)/3;
    const housing=model.getObjectByName('Rearview mirror housing'),stem=model.getObjectByName('Rearview mirror stem');
    assert(housing&&stem);
    assert.equal(carBudget(housing).calls+carBudget(stem).calls,2);
    assert.equal(budget.calls,base.calls+2,'suspension must reuse the panel draw');
    assert.equal(budget.triangles,base.triangles+extra+carBudget(housing).triangles+carBudget(stem).triangles);
    assert(extra>0&&extra<=8000,'added geometry per car');
    assert.equal(g.index!.count,displayCount,'showroom and ride must share suspension details');
    assert.notEqual(g,original);assert.notEqual(g,otherGeometry);
    assert.notEqual(panel.material,panelOf(other.model).material);
    assert.deepEqual(g.index!.array.slice(0,original.index!.count),original.index!.array);
    const pos=g.attributes.position,point=(i:number)=>new T.Vector3().fromBufferAttribute(pos,i);
    const prefix=original.attributes.position.array;
    const untouched=otherGeometry.attributes.position.array.slice();
    const rest=pos.array.slice();
    const {corners,firstLiner,endLiner}=g.userData.suspension as SuspensionSamples;
    assert.deepEqual(corners.map(c=>c.name).sort(),['FL','FR','RL','RR']);
    assert(firstLiner>=prefix.length/3&&firstLiner<endLiner&&endLiner<=pos.count);
    const parts=corners.map(c=>{
      const hub=model.getObjectByName((red?'HydraulicHub':'Hub')+c.name)!;
      const spin=model.getObjectByName((red?'Wheel_':'Spin')+c.name)!;
      const toHub=new T.Matrix4().copy(hub.matrixWorld).invert().multiply(panel.matrixWorld);
      return {...c,hub,spin,restHeight:hub.position.y,frameRest:point(c.frame),springRest:point(c.coil),travel:0,
        uprightLocal:point(c.upright).applyMatrix4(toHub),toHub};
    });
    let frames=0,peak=0;
    const sample=()=>{
      frames++;model.updateMatrixWorld(true);
      for(const a of [pos,g.attributes.normal])assert(a.array.every(Number.isFinite),'non-finite panel data');
      const vertex=new T.Vector3();
      for(const part of parts){
        const {name,frame,coil,upright,hub,toHub}=part;
        toHub.copy(hub.matrixWorld).invert().multiply(panel.matrixWorld);
        assert(point(frame).distanceTo(part.frameRest)<1e-5,name+' chassis mount drift');
        assert(point(upright).applyMatrix4(toHub).distanceTo(part.uprightLocal)<1e-5,name+' upright detached or spinning');
        part.travel=Math.max(part.travel,point(coil).distanceTo(part.springRest));
        // Compare the new wheel-well shell with the swept tire in the steering frame.
        for(let i=firstLiner;i<endLiner;i++){
          vertex.fromBufferAttribute(pos,i).applyMatrix4(toHub);
          if(Math.abs(vertex.x)<(red?.1025:.0975))
            assert(Math.hypot(vertex.y,vertex.z)>(red?.2676:.30455),name+' liner entered tire at frame '+frames);
        }
        const compression=body.worldToLocal(hub.getWorldPosition(vertex)).y-part.restHeight;
        peak=Math.max(peak,compression);
        assert(compression<=(red?.123:name.startsWith('F')?.044:.032)+.001,name+' bump stop exceeded by chassis');
      }
    };
    const pose=ride.sim.pose;
    const advance=(n:number)=>{for(let i=0;i<n;i++){ride.present(1/60,0,true);sample();}};
    // Hold steering and the body fixed while the tire makes several revolutions.
    pose.speed=8;advance(36);
    for(const part of parts)assert(Math.abs(part.spin.rotation.x)>.1);
    assert(pos.array.some((v,i)=>Math.abs(v-rest[i])>.03),'brake rotors must turn with the wheels');
    // Return to the same hub phase before comparing the complete rest pose.
    pose.speed=-8;advance(36);
    Object.assign(pose,{speed:0,x:323,z:-517,heading:1.7});
    for(const sign of [-1,1]){
      Object.assign(pose,{steering:sign*.43,pitch:sign*.016,roll:-sign*.012});
      advance(3);
      assert(Math.sign(body.rotation.x)===sign&&Math.sign(body.rotation.z)===-sign);
      // A stale approach pitch on a level road cannot lift the whole
      // chassis off the wheels. Keep the controller pose independent.
      pose.pitch=sign*.23;advance(2);
      assert.equal(pose.pitch,sign*.23);
      assert(Math.sign(body.rotation.x)===sign&&Math.abs(body.rotation.x)<=.0361);
      assert(body.position.y>=0&&body.position.y<.06,'excessive pitch lifted the body');
      if(!red)assert(body.position.y>.01,'gray bump stops must engage');
    }
    Object.assign(pose,{steering:0,pitch:0,roll:0});
    advance(2);
    if(ride.hydraulics){
      const h=ride.hydraulics;
      h.stance('low');advance(60);h.stance('raised');advance(60);
      assert(h.toggleThreeWheel('left'));advance(60);assert(h.diagnostics().frontLiftM>.12);
      assert(h.toggleThreeWheel('right'));advance(60);assert(h.diagnostics().frontLiftM<-.12);
      // The two sides can sample opposite road limits on a sudden step.
      // A height difference across the road must not cancel the pump lift.
      assert(Math.abs(body.rotation.z)>.08,'preserve the three-wheel stance on level road');
      Object.assign(pose,{x:0,z:0,heading:0});
      for(const side of [-1,1]){
        curb=side*.22;pose.steering=side*.43;advance(2);
        assert(Math.abs(body.rotation.z)<=.0651);
        assert(h.diagnostics().frontLiftM<-.12);
      }
      curb=0;pose.steering=0;
      h.stance('cruise');advance(60);
      for(const front of [true,false]){
        assert(h.hop(front,0));advance(30);
        assert(parts.find(p=>p.name===(front?'FL':'RL'))!.hub.position.y>.80);
        advance(65);
      }
    }
    assert(parts.every(p=>p.travel>.004),'all four spring or ram assemblies must articulate');
    ride.start();sample();
    assert(pos.array.every((v,i)=>Math.abs(v-rest[i])<1e-5),'restart should restore the rest pose');
    assert.deepEqual(pos.array.slice(0,prefix.length),prefix,'original panel reveals changed');
    assert.deepEqual(otherGeometry.attributes.position.array,untouched,'movement leaked into a second car');
    t.diagnostic(`${frames} poses, ${budget.calls} draws, ${extra} added triangles, ${(peak*1000).toFixed(2)} mm peak compression.`);
  }finally{
    ride.dispose();other.dispose();
  }
  assert.equal(disposed,1,'release the live dynamic geometry once');
  assert.equal(materialsDisposed,1,'release the live material once');
  assert.equal(panel.geometry,original,'restore the original panel');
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

for(const variant of ['cadillac','hydraulic-cadillac'] as const)
test(variant+' solo exit keeps the car and its trunk until the driver returns',async()=>{
 const terrain=flatTerrain();terrain.boxes=[];
 const model=variant==='cadillac'?car():(await loadFixture(readFileSync('public/belle/vehicles/hydraulics-cadillac.glb'))).scene;
 const ride=new CadillacRide(model,terrain,undefined,variant);
 ride.start();ride.sim.pose.z=37;
 ride.requestExit();ride.update(.1,idle,0,true);
 const exit=ride.park();assert(exit);assert(!ride.riding&&ride.model.visible);
 assert.equal(ride.sim.gear,'P');assert.equal(terrain.boxes.length,1);
 const parked=ride.parked!;assert(parked.atDoor(exit));
 ride.updateParked(.1,0,true);
 assert.equal(ride.diagnostics().driverDoorRad,0);assert.equal(ride.sim.pose.z,37);
 assert(ride.toggleParkedTrunk().accepted);ride.updateParked(.1,0,true);
 assert.equal(ride.rearOpen,1);assert(!ride.reenter());
 parked.gear.add('wheel');
 assert(ride.toggleParkedTrunk().accepted);ride.updateParked(.1,0,true);assert.equal(ride.rearOpen,0);
 assert(!ride.reenter());parked.gear.delete('wheel');
 assert(ride.reenter());assert(ride.riding);assert.equal(ride.sim.gear,'D');
 assert.equal(ride.sim.pose.z,37);assert.equal(terrain.boxes.length,0);
 ride.requestExit();ride.update(.1,idle,0,true);assert(ride.park());
 ride.leave();assert.equal(terrain.boxes.length,0);assert(!ride.model.visible);
 ride.dispose();
});

test('Nature Center road supports a parked car, a clear trunk sweep and EUC placement',()=>{
 const terrain=new ParkTerrain(JSON.parse(readFileSync('public/belle/map.json','utf8')));
 const count=terrain.boxes.length,ride=new CadillacRide(car(),terrain);
 try{
  ride.start();assert(ride.travelToNatureCenter());
  ride.requestExit();ride.update(.1,idle,0,true);
  const exit=ride.park();assert(exit);
  const parked=ride.parked!,{x,y,z,heading}=parked.pose;
  assert(terrain.obstructed(x,z,.2));assert(!terrain.obstructed(exit.x,exit.z,.3));
  assert(parked.atDoor(exit)&&parked.reachable(exit,false));
  const rear={x:x-3.85*Math.sin(heading),z:z-3.85*Math.cos(heading),y};
  rear.y=terrain.height(rear.x,rear.z,y);
  assert(parked.atRear(rear)&&parked.reachable(rear,true));
  assert(ride.toggleParkedTrunk().accepted);ride.updateParked(.1,0,true);
  assert.equal(ride.rearOpen,1);assert.equal(terrain.boxes.length,count+1);
  const wheel=parked.wheelSpot(rear);assert(wheel&&parked.canStow(rear,wheel));
  assert(ride.toggleParkedTrunk().accepted);ride.updateParked(.1,0,true);
  assert(ride.reenter());assert(!terrain.obstructed(x,z,.2));
 }finally{ride.dispose();}
 assert.equal(terrain.boxes.length,count);
});
