import {fitArmoredGloves} from '../../runtime/ride-core/src/armoredGloves.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {clone} from 'three/addons/utils/SkeletonUtils.js';
import {fitBoatPilot} from './boatPilot.ts';
import {BoatPassenger} from './boatPassenger.ts';

const loader=new GLTFLoader();
loader.register(()=>({name:'PASSENGER_GEOMETRY',loadTexture:()=>Promise.resolve(new T.Texture())}));
const load=(file:string)=>loader.parseAsync(Uint8Array.from(readFileSync(new URL(file,import.meta.url))).buffer,'');
const dog=await load('../../public/exports/glb/DS_Boerboel_01/DS_Boerboel_Elmwood.glb');
const sim={
 pose:{x:0,y:0,z:0,heading:0,speed:40,pitch:0,roll:0},
 telemetry:{acceleration:0,verticalAcceleration:0,yawRate:0,planing:1,throttle:0,steer:0,powerPercent:0,gForce:1,torqueNm:0,rpm:0},
 collision:false,
};
const ready=()=>new Promise<void>(resolve=>setImmediate(resolve));
const ray=new T.Raycaster(new T.Vector3(),new T.Vector3(0,-1,0));
const point=new T.Vector3();

test('the seated Boerboel clears the pilot and rests on the offshore passenger cushion',async()=>{
 const passenger=new BoatPassenger(async()=>dog);
 const kind='offshore',url='../../public/belle/vehicles/speedboat.glb';
 const hull=(await load(url)).scene;
 hull.updateMatrixWorld(true);
 const eye=hull.getObjectByName('Driver_Eye')!.getWorldPosition(new T.Vector3());
 const hullMeshes:T.Mesh[]=[];
 hull.traverse(o=>{if(o instanceof T.Mesh)hullMeshes.push(o);});
 passenger.update(hull,kind,sim,0,false);await ready();passenger.update(hull,kind,sim,1/60,false);
 assert(passenger.aboard);
 hull.updateMatrixWorld(true);
 const seat=hull.getObjectByName('Boerboel boat passenger')!,rig=seat.getObjectByName('Boat_Boerboel')!;
 const skin=rig.getObjectByName('Boerboel_Body') as T.SkinnedMesh;
 assert.notEqual(skin.skeleton,(dog.scene.getObjectByName('Boerboel_Body') as T.SkinnedMesh).skeleton);
 const box=new T.Box3().setFromObject(rig,true);
 assert(box.distanceToPoint(eye)>.55,'driver eye clearance '+url);
 assert(box.min.x>seat.position.x-.196&&box.max.x<seat.position.x+.196);
 assert(box.min.z>seat.position.z-.46&&box.max.z<seat.position.z+.233);
 const gap=box.min.y-seat.position.y;
 assert(gap>=0&&gap<.006,'seat clearance '+gap);
 // Downward rays to the original passenger cushion, excluding
 // the removable seat. This also catches a mount outside the hull.
 for(const dx of [-.14,.14])for(const dz of [-.36,-.095]){
  ray.ray.origin.copy(seat.position).add(point.set(dx,.2,dz));
  const hit=ray.intersectObjects(hullMeshes,false)[0];
  const depth=seat.position.y-hit?.point.y;
  assert(depth>.025&&depth<.094,url+' missing seat support '+depth);
 }
 assert(!hull.getObjectByName('Boerboel marine cradle'));
 passenger.dismount();
 assert(!passenger.aboard&&!hull.getObjectByName('Boat_Boerboel'));
 passenger.dispose();
});

test('hydroplanes, race boats and jet skis never request the dog or add passenger parts',async()=>{
 let loads=0;
 const passenger=new BoatPassenger(async()=>{loads++;return dog;});
 for(const kind of ['hydroplane','race','jetski'] as const){
  const hull=new T.Group();
  passenger.update(hull,kind,sim,1/60,false);
  await ready();
  passenger.update(hull,kind,sim,1/60,true);
  assert.equal(loads,0);
  assert.equal(hull.children.length,0);
  assert(!passenger.aboard);
 }
 passenger.dispose();
});

test('turning and braking animate the dog in hull space while pause, reduced motion and changes of boat remain stable',async()=>{
 const hull=new T.Group(),next=new T.Group();
 const passenger=new BoatPassenger(async()=>dog);
 passenger.update(hull,'offshore',sim,1/60,false);await ready();
 const drive={pose:{...sim.pose},telemetry:{...sim.telemetry},collision:false};
 passenger.update(hull,'offshore',drive,1/60,false);
 const neck=hull.getObjectByName('neck')!,head=hull.getObjectByName('head')!;
 const left=hull.getObjectByName('front_paw_L')!;
 const before=left.getWorldPosition(new T.Vector3());
 const snapshots:T.Quaternion[]=[];
 for(const side of [-1,1]){
  drive.telemetry.yawRate=side*.42;drive.pose.roll=side*.2;drive.telemetry.acceleration=side*17;
  for(let i=0;i<60;i++)passenger.update(hull,'offshore',drive,1/60,false);
  snapshots.push(neck.quaternion.clone().normalize());
 }
 assert(snapshots[0].angleTo(snapshots[1])>.42);
 assert(left.getWorldPosition(point).distanceTo(before)<.003);
 const paused=neck.quaternion.clone();
 drive.collision=true;
 for(let i=0;i<20;i++)passenger.update(hull,'offshore',drive,0,false);
 assert(paused.equals(neck.quaternion));
 hull.rotation.set(.16,1.3,-.23,'YXZ');hull.position.set(1000,.2,-600);
 passenger.update(hull,'offshore',drive,.1,false);
 assert(paused.angleTo(neck.quaternion)>.06);
 assert(hull.worldToLocal(left.getWorldPosition(point)).distanceTo(before)<.003);
 passenger.update(hull,'offshore',drive,.1,true);
 const rest=head.quaternion.clone();
 for(let i=0;i<12;i++)passenger.update(hull,'offshore',drive,.1,true);
 assert(rest.equals(head.quaternion));
 passenger.update(next,'race',drive,.1,false);
 assert(!passenger.aboard&&!hull.getObjectByName('Boat_Boerboel')&&!next.children.length);
 passenger.update(next,'offshore',drive,.1,false);
 assert(passenger.aboard&&next.getObjectByName('head')===head);
 passenger.dispose();assert(!passenger.aboard&&!next.getObjectByName('Boat_Boerboel'));
});

test('a late dog model cannot board a boat that the player has left',async()=>{
 let finish!:(value:typeof dog)=>void;
 const pending=new Promise<typeof dog>(resolve=>{finish=resolve;});
 const passenger=new BoatPassenger(()=>pending),hull=new T.Group();
 passenger.update(hull,'offshore',sim,0,false);
 passenger.update(hull,'race',sim,0,false);
 finish(dog);await ready();
 passenger.update(hull,'race',sim,0,false);
 assert(!passenger.aboard&&!hull.children.length);
 passenger.dispose();
});

test('both exploration pilots sit on the cushion and keep their palms on the helm through both steering locks',async t=>{
 const hero=await load('../../public/exports/rigged-heroes/DS_Armored_Rider_01.glb');
 let worst=0;
 for(const file of ['speedboat','hydroplane']){
  const hull=(await load('../../public/belle/vehicles/'+file+'.glb')).scene;
  const rider=clone(hero.scene);fitArmoredGloves(rider);rider.scale.setScalar(.82);hull.add(rider);hull.updateMatrixWorld(true);
  const wheel=hull.getObjectByName('Helm_Wheel')!,hip=hull.getObjectByName('Driver_Hip')!;
  const pilot=fitBoatPilot(rider,hip,wheel,hero.animations)!;
  hull.updateMatrixWorld(true);
  const pelvis=rider.getObjectByName('Hips')!.getWorldPosition(new T.Vector3());
  const skins:T.SkinnedMesh[]=[],shell:T.Mesh[]=[];
  hull.traverse(o=>{if(o instanceof T.SkinnedMesh)skins.push(o);else if(o instanceof T.Mesh)shell.push(o);});
  for(const offset of [-.07,.07]){
   ray.ray.origin.copy(pelvis).add(point.set(offset,.05,.02));
   const seat=ray.intersectObjects(shell,false)[0];
   let bottom=Infinity;
   for(const body of skins)for(let i=0;i<body.geometry.attributes.position.count;i++){
    body.getVertexPosition(i,point).applyMatrix4(body.matrixWorld);
    if(Math.abs(point.x-pelvis.x-offset)<.045&&Math.abs(point.z-pelvis.z-.02)<.08)bottom=Math.min(bottom,point.y);
   }
   const gap=bottom-seat.point.y;
   assert(gap>0&&gap<.006,file+' seat gap '+gap);
  }
  for(let i=-30;i<=30;i++){
   hull.rotation.set(.12*i/30,i*.12,-.31*i/30,'YXZ');
   hull.position.set(1240,1,880);
   wheel.rotation.z=.85*i/30;
   pilot.grip();
   for(const side of ['Left','Right']){
    const palm=new T.Vector3(0,.075,.032);
    rider.getObjectByName(side+'Hand')!.localToWorld(palm);
    wheel.worldToLocal(palm);
    worst=Math.max(worst,Math.abs(Math.hypot(palm.x,palm.y)-(file==='speedboat'?.18:.165)),Math.abs(palm.z));
   }
  }
  pilot.dispose();
 }
 assert(worst<1e-5,'glove left helm by '+worst+' m');
 t.diagnostic('Worst steering grip error '+worst+' m.');
});
