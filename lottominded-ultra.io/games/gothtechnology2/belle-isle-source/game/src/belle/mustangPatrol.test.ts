import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from 'three';
import {isPatrol,driverChoices,roadId} from './carNames.mjs';
import {normalizeRideChoice,rideName} from './rideChoice.ts';
import {CadillacRide,cadillacModel} from './cadillacRide.ts';
import {CAR,CarController,type CarGround} from './carController.ts';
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
  const make=async()=>new CadillacRide(await cadillacModel('patrol'),terrain,undefined,'patrol');
  const electric=await make(),peer=await make();
  electric.start();peer.start();
  return {electric,peer};
 }finally{
  if(previous)Object.defineProperty(globalThis,'document',previous);
  else Reflect.deleteProperty(globalThis,'document');
 }
}

function checkPushBar(unit:ReturnType<typeof import('./roadCars.mjs').car>){
 const body=unit.exterior.geometry.getAttribute('position');
 for(const side of [-1,1]){
  const guard=new T.Box3(),point=new T.Vector3();
  for(let i=0;i<body.count;i++){
   point.fromBufferAttribute(body,i);
   if(point.z>2.46&&point.x*side>.32)guard.expandByPoint(point);
  }
  assert(!guard.isEmpty()&&guard.min.y<.3&&guard.max.y>.84,'guard spans bumper to hood');
  assert(guard.max.z>2.59&&guard.max.z<CAR.halfLength,'rubber pads stay inside the collision envelope');
  const light=unit.root.getObjectByName(side>0?'Patrol blue':'Patrol red') as T.Mesh;
  light.geometry.computeBoundingBox();
  assert(light.geometry.boundingBox!.max.z>2.54,'warning LEDs extend to the guard crossbar');
 }
}

test('only the Mach-E GT 313 remains in the police car picker, with independent controls per driver',async()=>{
 assert.deepEqual(driverChoices.filter(isPatrol),['patrol']);
 assert(roadId('patrol')&&isPatrol('patrol')&&!roadId('patrol-mustang')&&!roadId('patrol-hover'));
 assert(!isPatrol('chrysler-black')&&!isPatrol('patrol-invalid'));
 const choice=normalizeRideChoice({vehicle:'patrol',camera:'fpp'});
 assert.deepEqual(choice,{vehicle:'patrol',camera:'fpp'});
 assert.match(rideName(choice),/Mustang Mach-E GT/);
 const {electric,peer}=await fixture(),unit=electric.road!,second=peer.road!;
 try{
  assert.equal(second.root.name,unit.root.name);
  checkPushBar(unit);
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
 }finally{electric.dispose();peer.dispose();}
});

test('Mach-E turns the three rear signal blades on in sequence and keeps a steady reduced-motion mode',async()=>{
 const {electric:ride,peer}=await fixture(),unit=ride.road!;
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
  assert.equal(unit.siren,2);assert.equal(peer.road!.siren,0);
  ride.leave();assert.equal(unit.siren,0);
 }finally{ride.dispose();peer.dispose();}
});

test('Mach-E driver hands and elbows keep constant link lengths and meet behind the rim through both locks',async()=>{
 const {electric:ride,peer}=await fixture(),unit=ride.road!,camera=new T.PerspectiveCamera(54,16/9,.02,500);
 const get=(name:string)=>unit.root.getObjectByName(name)!;
 const rim=get('Patrol steering wheel and hands') as T.Mesh,grip=new T.Vector3();
 try{
  const X=new T.Vector3(1,0,0),Z=new T.Vector3(0,0,1),tilt=Math.atan2(.055,.18);
  const geometry=rim.geometry,positions=geometry.getAttribute('position'),colors=geometry.getAttribute('color');
  const seamSize=25,edgeA=new T.Vector3(),edgeB=new T.Vector3();
  const links=[-1,1].map(s=>{
   const arm=get('Forearm '+s) as T.Mesh;
   let first=0;
   while(first<positions.count&&(positions.getX(first)*s<=0||colors.getX(first)<=colors.getZ(first)))first++;
   assert(first+seamSize<=positions.count,'missing palm edge');
   const wrist=new T.Vector3(s*.212,-.036,-.072).applyAxisAngle(Z,s*.37).applyAxisAngle(X,tilt);
   const roll=new T.Vector3(s*.012,.013,-.008).applyAxisAngle(Z,s*.37).applyAxisAngle(X,tilt);
   const knuckle=new T.Vector3(s*.213,.01,.004).applyAxisAngle(Z,s*.37).applyAxisAngle(X,tilt);
   const rest=wrist.clone().add(rim.position).sub(arm.position);
   return {s,arm,wrist,rest,roll,knuckle,first,previous:arm.quaternion.clone()};
  });
  // Inspect the actual skin in wheel-local coordinates. The hand needs
  // material on both sides of the rim even if the IK anchors are correct.
  const points:T.Vector3[]=[];
  for(let i=0;i<positions.count;i++){
   if(colors.getX(i)>colors.getZ(i))points.push(new T.Vector3().fromBufferAttribute(positions,i).applyAxisAngle(new T.Vector3(1,0,0),-Math.atan2(.055,.18)));
  }
  for(const s of [-1,1]){
   const sleeve=(get('Sleeve '+s) as T.Mesh).geometry;
   sleeve.computeBoundingBox();
   const size=sleeve.boundingBox!.getSize(new T.Vector3());
   assert(size.x<.25&&size.y<.45&&size.z<.4,'sleeve extends beyond the arm');
   const hand=points.filter(p=>p.x*s>.10).map(p=>p.clone().applyAxisAngle(Z,-s*.37));
   const distance=(p:T.Vector3)=>Math.hypot(Math.hypot(p.x,p.y)-.18,p.z);
   assert(hand.every(p=>distance(p)>.0165),'rim emerges through the hand');
   assert(hand.some(p=>p.z<-.075),'missing wrist behind the palm');
   assert(hand.some(p=>p.x*s<.16&&p.y>.052&&p.z<-.008),'opposing thumb missing');
   for(const height of [.04,.02,0,-.02]){
    assert(hand.some(p=>p.x*s<.17&&Math.abs(p.y-height)<.009&&p.z>.021),'finger does not curl around rim');
    assert(hand.some(p=>Math.abs(p.y-height)<.009&&p.z>.004&&distance(p)<.020),'finger floats off the rim');
   }
  }
  for(let i=0;i<=120;i++){
   ride.sim.pose.steering=-.43+.86*i/120;
   ride.present(1/60,.1,false);
   for(const {s,arm,wrist,rest,roll,knuckle,first,previous} of links){
    const upper=get('Sleeve '+s);
    const flex=s*ride.sim.pose.steering/.43;
    // Compare both surfaces after the steering rotation and wrist morph.
    // Coincident edges alone still leave a shading seam if normals differ.
    const fore=arm.geometry.attributes;
    for(let k=0;k<seamSize;k++){
     const a=fore.position.count-seamSize+k,b=first+k;
     arm.getVertexPosition(a,edgeA).applyQuaternion(arm.quaternion).add(arm.position);
     rim.getVertexPosition(b,edgeB).applyQuaternion(rim.quaternion).add(rim.position);
     assert(edgeA.distanceTo(edgeB)<1e-6,'open wrist edge');
     edgeA.fromBufferAttribute(fore.normal,a).applyQuaternion(arm.quaternion);
     edgeB.fromBufferAttribute(geometry.attributes.normal,b).applyQuaternion(rim.quaternion);
     assert(edgeA.distanceTo(edgeB)<1e-5,'wrist shading seam');
    }
    if(i===0||i===120){
     // Inspect both extreme skin poses, not just the analytic targets.
     const source=new T.Vector3(),actual=new T.Vector3(),local=new T.Vector3();
     let heel=0;
     for(let j=0;j<positions.count;j++){
      if(positions.getX(j)*s<=0)continue;
      source.fromBufferAttribute(positions,j);
      rim.getVertexPosition(j,actual);
      local.copy(source).applyAxisAngle(X,-tilt);
      if(colors.getX(j)<=colors.getZ(j)||local.z>=-.020){
       assert(actual.distanceTo(source)<1e-7,'wheel or fingers moved away from the grip');
      }else if(local.z<-.067){
       assert(actual.distanceTo(source.addScaledVector(roll,flex))<1e-7,'palm missed the wrist joint');
       heel++;
      }
     }
     assert(heel>0,'missing wrist surface');
    }
    // In the cabin frame the elbow stays beside the ribs, below the
    // shoulder, even while the leading hand climbs the wheel.
    const flare=s*(arm.position.x-upper.position.x);
    assert(flare>.02&&flare<(i===60?.04:.046),'elbow crossed the jacket or flared out');
    assert(upper.position.y-arm.position.y>.08,'elbow lifted to shoulder height');
    grip.copy(wrist).addScaledVector(roll,flex);
    const hand=knuckle.clone().sub(grip).applyQuaternion(rim.quaternion);
    grip.applyQuaternion(rim.quaternion).add(rim.position);
    assert(Math.abs(arm.position.distanceTo(grip)-.240)<1e-6);
    assert(Math.abs(arm.position.distanceTo(upper.position)-.300)<1e-6);
    const forearm=rest.clone().applyQuaternion(arm.quaternion);
    assert(forearm.clone().add(arm.position).distanceTo(grip)<1e-6,'forearm missed the moving wrist');
    assert(forearm.angleTo(hand)<(i===60?.26:.40),'excessive wrist bend');
    if(i)assert(previous.angleTo(arm.quaternion)<.021,'elbow changed direction abruptly');
    previous.copy(arm.quaternion);
   }
  }
  ride.camera(camera,true,0,.1,1/60,true,'chase','Driver');
  assert(!get('Patrol head').visible&&rim.visible);
  assert(Math.abs(unit.root.worldToLocal(camera.position.clone()).y-1.389)<1e-6);
  ride.camera(camera,true,0,.1,1/60,true,'chase','Passenger');
  assert(get('Patrol head').visible);
 }finally{ride.dispose();peer.dispose();}
});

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
test('unit 313 retains launch, quarter-mile pace and 100 mph speed cap at all frame rates',t=>{
 for(const hz of [30,60,120]){
  const electric=sprint('patrol',hz);
  t.diagnostic(JSON.stringify({hz,electric}));
  assert(electric.sixty<=3.61&&electric.quarter<=12.55);
  assert.equal(Math.round(electric.mph),100);
 }
});
test('high-speed patrol keeps collision coverage and the original reverse limit',()=>{
 for(const id of ['patrol','cadillac','chrysler-black']){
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
