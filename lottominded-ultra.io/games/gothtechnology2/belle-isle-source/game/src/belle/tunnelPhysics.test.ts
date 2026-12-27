import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import test from 'node:test';
import {stripTypeScriptTypes} from 'node:module';
import {runInNewContext} from 'node:vm';
import {RideCore} from '../../runtime/ride-core/src/ridecore.ts';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {CadillacRide} from './cadillacRide.ts';
import {fitSilverCadillacWheels} from './cadillacWireWheels.ts';
import {CarController} from './carController.ts';
import {ParkTerrain,type ParkMap} from './terrain.ts';
import {installUnderpass} from './tunnelScene.ts';
import {TUNNEL_HEADING,tunnelGroundY,tunnelLocal,tunnelRoadY,tunnelWorld} from './jeffersonTunnel.ts';

const map:ParkMap=JSON.parse(readFileSync('public/belle/map.json','utf8'));
const ground=new ParkTerrain(map,true);
ground.enableJeffersonTunnel();
const gas={gas:1,brake:0,steer:0,handbrake:false};
function location(s:number,side:number,heading=TUNNEL_HEADING){
 const [x,z]=tunnelWorld(s,side);return {x,z,heading};
}

test('only the active historical route changes ground level with a height reference',()=>{
 const modern=new ParkTerrain(map,true);
 for(let s=-124;s<=124;s+=.5){
  const [x,z]=tunnelWorld(s,2.55),y=tunnelGroundY(s,2.55);
  assert.equal(ground.height(x,z),modern.height(x,z));
  assert(Math.abs(ground.height(x,z,y)-y)<1e-6);
  const sample=ground.sampleGround(x,z,{height:0,surface:'pavement',normal:{x:0,y:1,z:0},offCourse:false},y);
  assert(!sample.offCourse&&sample.normal.y>.99);
  assert(ground.land(x,z,y),'the road is dry below the water datum');
  if(Math.abs(s)<23.5)assert.equal(ground.height(x,z,2),2);
 }
 const spawn=map.spawn;
 assert(Math.abs(tunnelLocal(spawn.x,spawn.z)!.x)>9);
 assert.equal(ground.height(spawn.x,spawn.z,2),modern.height(spawn.x,spawn.z,2));
});

test('both lanes descend under Jefferson and return continuously to MacArthur or Grand Boulevard',()=>{
 for(const {start,distance,vehicle} of [
  {start:location(-134,2.55),distance:385,vehicle:'cadillac'},
  {start:location(238,-2.55,TUNNEL_HEADING+Math.PI),distance:375,vehicle:'patrol'},
 ]){
  const car=new CarController(ground,start,vehicle);
  car.engine=true;car.selectGear('D');
  let minimum=Infinity,maximum=-Infinity;
  for(let i=0;i<1500&&car.pose.distance<distance;i++){
   const previous=car.pose.y;
   const p=car.advance(1/30,gas);
   assert(!car.collided,'unexpected collision at '+p.distance);
   assert(Math.abs(previous-p.y)<.18);
   minimum=Math.min(minimum,p.y);maximum=Math.max(maximum,p.y);
  }
  assert(car.pose.distance>=distance&&Math.abs(minimum+3.65)<1e-6&&maximum>6.2);
 }
});

test('upper traffic crosses in both directions and cannot drop off the parapets',()=>{
 for(const dir of [-1,1]){
  const car=new CarController(ground,location(15*dir,38*dir,TUNNEL_HEADING+dir*Math.PI/2));
  car.engine=true;car.selectGear('D');
  for(let i=0;i<300&&car.pose.distance<76;i++){
   car.advance(1/30,gas);assert(!car.collided);assert.equal(car.pose.y,2);
  }
  assert(car.pose.distance>=76);
 }
 const car=new CarController(ground,location(0,2.55));
 car.engine=true;car.selectGear('D');
 for(let i=0;i<300&&!car.collided;i++)car.advance(1/30,gas);
 assert(car.collided&&car.pose.distance<23&&car.pose.y===2);
});

test('curbs, upper edge, ceiling and long rays use the correct physical layer',()=>{
 const pose=location(0,2.55),origin={...pose,y:tunnelGroundY(0)+1};
 const right={x:-Math.cos(TUNNEL_HEADING),z:Math.sin(TUNNEL_HEADING),y:0};
 const up={x:0,y:1,z:0};
 const wall=ground.raycastCamera(origin,right,12,.16);
 assert(wall!==null&&wall>2.6&&wall<3.1);
 const roof=ground.raycastCamera(origin,up,15,.16);
 assert(roof!==null&&roof>2.5&&roof<3.5);
 assert.equal(ground.raycastCamera({...origin,y:3},right,12,.16),null);
 const clear=ground.footprintClearance(pose.x,pose.z,8);
 assert(!clear(...tunnelWorld(0,5.45),-3.65,.23));
 assert(clear(...tunnelWorld(0,5.45),2,.23));
 assert.equal(clear.raycast(origin,right,12,.16),wall);
 const eye={x:origin.x,y:9,z:origin.z};
 ground.clipJeffersonCamera(origin,eye);
 assert(eye.y<.60&&eye.y>origin.y);
 const approach=location(-240,0);
 assert.notEqual(ground.raycastCamera({...approach,y:1.35},{x:Math.sin(TUNNEL_HEADING),y:0,z:Math.cos(TUNNEL_HEADING)},270,.16),null);
});

// Preserve the production geometry and hinges, omitting texture lookups
// because Node has no DOM image decoder.
async function geometry(file:Buffer){
 const end=20+file.readUInt32LE(12),asset=JSON.parse(file.toString('utf8',20,end));
 asset.materials=asset.materials.map(({name}:{name:string})=>({name}));
 const payload=Buffer.from(JSON.stringify(asset)),size=Math.ceil(payload.length/4)*4;
 const glb=Buffer.alloc(20+size+file.length-end,32);
 file.copy(glb,0,0,20);glb.writeUInt32LE(glb.length,8);glb.writeUInt32LE(size,12);
 payload.copy(glb,20);file.copy(glb,20+size,end);
 const {scene}=await new GLTFLoader().parseAsync(glb.buffer as ArrayBuffer,'');
 return scene;
}
async function vehicle(terrain=ground){
 const scene=await geometry(readFileSync('public/belle/vehicles/silver-cadillac.glb'));
 fitSilverCadillacWheels(scene);
 return new CadillacRide(scene,terrain);
}
test('Silver Cadillac tires touch the rendered asphalt through both grades and the bridge handoff',async()=>{
 const terrain=new ParkTerrain(map,true);
 const root=await geometry(gunzipSync(readFileSync('src/belle/assets/jefferson-underpass.glb.gz')));
 installUnderpass(root,new T.Scene(),{capabilities:{getMaxAnisotropy:()=>1}} as T.WebGLRenderer,terrain);
 // Reproduce the first twelve metres of the bridge's 60 mm asphalt skin.
 const {a,b}=map.bridge,heading=Math.atan2(b[0]-a[0],b[1]-a[1]);
 const deck=new T.PlaneGeometry(20,12,1,3).rotateX(-Math.PI/2).translate(0,0,6).rotateY(heading).translate(a[0],0,a[1]);
 const pos=deck.getAttribute('position');
 for(let i=0;i<pos.count;i++)pos.setY(i,terrain.height(pos.getX(i),pos.getZ(i),6)+.06);
 terrain.roadContact.add(deck);
 const ride=await vehicle(terrain);
 try{
  ride.start();
  for(const dir of [1,-1])for(const s of [-134,-72,0,78.5,90,159,218,221,222.99,223.01,229]){
   const side=dir*2.55,[x,z]=tunnelWorld(s,side);
   const y=terrain.height(x,z,tunnelGroundY(s,side));
   Object.assign(ride.sim.pose,{x,y,z,heading:TUNNEL_HEADING+(dir===1?0:Math.PI)});
   ride.present(1/30,0,true);
   ride.model.updateMatrixWorld(true);
   assert(terrain.roadContact.height(x,z,y)>y+.05,'wearing surface missing at '+s);
   for(const corner of ['FL','FR','RL','RR']){
    const hub=ride.model.getObjectByName('Hub'+corner)!.getWorldPosition(new T.Vector3());
    const tire=ride.model.getObjectByName('Tire'+corner)!;
    const support=terrain.roadContact.height(hub.x,hub.z,terrain.height(hub.x,hub.z,y));
    const gap=new T.Box3().setFromObject(tire,true).min.y-support;
    assert(Math.abs(gap)<.001,corner+' tire clearance '+gap+' m at station '+s+' direction '+dir);
   }
  }
 }finally{ride.dispose();deck.dispose();}
});
test('Guide keeps the active Cadillac, closes its panels and clears the high chase camera at both portals',async()=>{
 const ride=await vehicle(),camera=new T.PerspectiveCamera(60,1.6,.04,2000);
 const args=[...tunnelWorld(-134,2.55),TUNNEL_HEADING] as [number,number,number];
 try{
  assert(!ride.travelToJeffersonTunnel(...args));
  ride.start();ride.toggleDoor();ride.toggleTrunk();
  ride.sim.cruise=8;ride.sim.pose.steering=.25;ride.sim.engine=false;
  assert(ride.travelToJeffersonTunnel(...args));
  assert(ride.riding&&ride.sim.engine&&!ride.frontOpen);
  assert.equal(ride.sim.gear,'D');assert.equal(ride.sim.cruise,0);
  assert.equal(ride.sim.pose.steering,0);assert.equal(ride.access?.trunkProgress,0);
  let passes=0;
  for(let i=0;i<840&&ride.sim.pose.distance<260;i++){
   ride.update(1/30,gas,0,false);
   const p=ride.sim.pose,s=tunnelLocal(p.x,p.z)!.s;
   assert(!ride.sim.collided);
   ride.camera(camera,false,0,.45,1/30,i===0,'elevated');
   if(Math.abs(s)<33){
    const target=new T.Vector3(p.x,p.y+1.03,p.z);
    const delta=camera.position.clone().sub(target);
    assert.equal(ground.raycastCamera(target,delta,1,.10),null);
    assert(delta.length()>.5);
   }
   if(Math.abs(s)<15&&passes===0){
    const body=new T.Box3().setFromObject(ride.model,true);
    assert(body.max.y<tunnelRoadY(s)+2.4);
    assert(body.max.y<.2);
    passes++;
   }
  }
  assert.equal(passes,1);assert(ride.sim.pose.distance>=260);
 }finally{ride.dispose();}
});


test('exiting the Silver Cadillac stays on the parked road beneath or above Jefferson',async()=>{
 // Run the actual travel and door handoff without starting the WebGL scene.
 const main=readFileSync('src/belle/main.ts','utf8');
 const jump=main.match(/function jump\([\s\S]*?vr\?\.relocated\(\);\s*}/)?.[0];
 const exit=main.match(/if\(cadillac\.exitReady\)\s*{[\s\S]*?pose=core\.current;\s*}\s*}/)?.[0];
 assert(jump&&exit,'missing Cadillac exit handoff');
 const handoff=stripTypeScriptTypes(jump+'\n'+exit);
 const stop={...gas,gas:0,brake:1,handbrake:true};
 // At −3.8 m the car fits, but the first door location is in the lower curb.
 for(const reduced of [false,true])for(const [below,side] of [[true,2.55],[true,-3.8],[false,2.55]] as const){
  const ride=await vehicle(),core=new RideCore(ground);
  try{
   ride.start();
   if(below){
    const [x,z]=tunnelWorld(-134,side);
    assert(ride.travelToJeffersonTunnel(x,z,TUNNEL_HEADING));
    const p=ride.sim.pose;
    for(let i=0;i<1800&&tunnelLocal(p.x,p.z)!.s< -4;i++)ride.update(1/60,{...gas,gas:.5},0,reduced);
    assert(Math.abs(p.speed)>.5);
    assert.equal(ride.sim.exitPoint(),null,'cannot exit a moving car');
    for(let i=0;i<360&&Math.abs(p.speed)>.01;i++)ride.update(1/60,stop,0,reduced);
    assert(Math.abs(tunnelLocal(p.x,p.z)!.s)<23.5);
   }else{
    Object.assign(ride.sim.pose,location(0,side,TUNNEL_HEADING+Math.PI/2),{y:2,speed:0});
   }
   ride.requestExit();
   for(let i=0;i<90&&!ride.exitReady;i++)ride.update(1/60,stop,0,reduced);
   assert(ride.exitReady);
   const point=ride.sim.exitPoint();
   assert(point);
   assert(Math.abs(point.y-(below?-3.65:2))<1e-6,JSON.stringify({below,point,station:tunnelLocal(point.x,point.z)}));
   assert.equal(ground.height(point.x,point.z),2);
   const parked=ride.sim.pose;
   assert(ground.footprintClearance(parked.x,parked.z,5)(point.x,point.z,parked.y,.5),
    'the exit must clear the curb on the parked road');
   const context={terrain:ground,core,cadillac:ride,point,clear:()=>core.clearPendingActions(),
    realLocation:null,heroWater:null,golf:null,trials:null,activities:null,fishing:null,
    slide:null,photo:null,hover:null,boat:null,vr:null,WILDLIFE_PREVIEW:false};
   runInNewContext(handoff,context);
   assert(!ride.riding);
   assert.equal(core.current.footBlend,1);
   assert.equal(core.current.parkX,point.x);
   assert.equal(core.current.parkZ,point.z);
   assert(Math.abs(Math.hypot(core.current.x-point.x,core.current.z-point.z)-.68)<1e-6);
   assert.equal(core.current.y,point.y,'avatar must stay on the approved exit level');
   const {x,z}=core.current;
   for(let i=0;i<60;i++)core.advance(1/60,{throttle:.5});
   assert(Math.hypot(core.current.x-x,core.current.z-z)>.1,'rider should be able to walk');
   assert.equal(core.current.y,point.y,'subsequent ground sampling must retain the floor');
   runInNewContext('jump(point.x,point.z,0)',context);
   assert.equal(core.current.y,2,'ordinary travel still selects the street');
  }finally{ride.dispose();}
 }
});
