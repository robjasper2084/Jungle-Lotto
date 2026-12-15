import {routes,patrolCircuit} from './carRoutes.mjs';
import {detroitPoliceCar} from './detroitPoliceCar.mjs';
import {setGTMode} from './patrolSelection.mjs';
import {traffic} from './roadFlow.mjs';
import {car,loadCar,trafficHeadlights} from './roadCars.mjs';
import {makeParkingBayScene} from './parkingBayScene.mjs';
import {CadillacRide,cadillacModel,cloneCadillacModel} from './cadillacRide.ts';

const isCadillac=v=>v.kind==='cadillac';
const bridgeCadillacs=new WeakMap();
export function preloadBridgeCadillac(scene){return bridgeCadillacs.get(scene)?.();}
export function streets(scene,map,terrain,city,street,junctions){
 const toggle=document.getElementById('car-traffic');
 if(toggle){
  toggle.value=localStorage.getItem('belle-car-traffic')||'on';
  toggle.onchange=()=>localStorage.setItem('belle-car-traffic',toggle.value);
 }
 const patrol=document.getElementById('patrol-partner');
 const patrolKey='belle-gt-mode';
 if(patrol){
  const query=new URLSearchParams(location.search);
  const mode=query.get('patrol')==='mach-e'?query.get('driveMode')||'engage':localStorage.getItem(patrolKey);
  patrol.value=Array.from(patrol.options).some(o=>o.value===mode)?mode:'engage';
  patrol.onchange=()=>{
   localStorage.setItem(patrolKey,patrol.value);
   if(sim)setGTMode(sim.vehicles,patrol.value);
  };
 }
 const check=new URLSearchParams(location.search).has('check');
 if(check)window.carTrafficStatus=()=>({
  ...sim?.diagnostics(),visible:views.size,
  roads:[...new Set(sim?.vehicles.map(v=>v.pose.road))],
  modelsLoaded:sim?.vehicles.filter(v=>v.actor).length??0,
  parkingBays:sim?.fleet?.bays.length??0,
  parkingDraws:parking?.group.children.length??0,
  parkingGeometryBytes:parking?.group.children.reduce((total,mesh)=>{
   const g=mesh.geometry;
   return total+Object.values(g.attributes).reduce((n,a)=>n+(a.array?.byteLength??0),0)+(g.index?.array?.byteLength??0);
  },0)??0,
  cars:sim?.vehicles.map((v,id)=>({
   id,kind:v.kind,driveMode:v.driveMode,powerHp:v.powerHp,mode:v.mode,x:v.pose.x,z:v.pose.z,s:v.s,road:v.pose.road,
   patrol:!!v.patrol,speed:v.speed,travel:v.spin,dx:v.pose.dx,dz:v.pose.dz,
   distance:Number.isFinite(v.d)?v.d:null,
   lod:v.renderLod??null,modelReady:!!(v.actor||v.model),
   trunkOpened:!!v.trunkOpened,trunkStowed:!!v.trunkStowed,
   parked:v.mode==='parked'||v.mode==='predepart',
   trunkProgress:v.actor?.ride.accessSnapshot?.()?.trunk?.progress??null
  }))??[]
 });
 let sim,ready=false,then=0,dt=0,loading=false;
 let parking;
 const views=new Set(),players=new Map(),preparedTrunks=new WeakSet();
 const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
 let shaderPreload;
 bridgeCadillacs.set(scene,async()=>{
  if(!sim||localStorage.getItem('belle-car-traffic')==='off')return;
  const vehicle=sim.vehicles.find(v=>v.kind==='cadillac');
  if(!vehicle)return;
  if(!vehicle.actor&&!vehicle.actorLoading)shaderPreload=vehicle;
  await prepareCadillac(vehicle,then);
  const ride=vehicle.actor?.ride,access=ride?.access,bay=vehicle.parkBay;
  access?.prepareTrunkGeometry();
  // Prime the JS collision path at the actual parking bay under cover.
  // Leave the live car state, panel masks and parking schedule untouched.
  if(ride&&access&&bay&&!preparedTrunks.has(ride)){
   preparedTrunks.add(ride);
   const model=ride.model,position=model.position.clone(),heading=model.rotation.y;
   const ground=terrain.height(bay.x,bay.z);
   model.position.set(bay.x,ground,bay.z);
   model.rotation.y=Math.atan2(bay.dx,bay.dz);
   try{access.warmTrunkClearance(terrain,ground);}
   finally{
    model.position.copy(position);
    model.rotation.y=heading;
    model.updateWorldMatrix(true,true);
   }
  }
  return ride?.model;
 });
 function prepareCadillac(v,time){
  if(v.actor||(v.actorRetryAt??0)>time)return;
  return v.actorLoading??=cadillacModel(v.kind).then(source=>{
   const owned=cloneCadillacModel(source);
   try{
    const actor=new CadillacRide(owned.model,terrain,undefined,v.kind);
    actor.model.name='Ambient gray Cadillac';
    actor.model.visible=false;actor.riding=true;
    scene.add(actor.model);
    v.actor={ride:actor,dispose(){actor.dispose();owned.dispose();actor.model.removeFromParent();}};
   }catch(error){owned.dispose();throw error;}
  }).catch(error=>{
   console.warn('Autonomous Cadillac model not ready',error);
   v.actorRetryAt=time+30;
  }).finally(()=>{v.actorLoading=undefined;});
 }
 function paintCadillac(v,p,night,time,visible=true){
  if(v===shaderPreload){
   if(!visible||v.d>=700)return;
   shaderPreload=undefined;
  }
  if(!v.actor){if(v.d<700)prepareCadillac(v,time);return;}
  const ride=v.actor.ride,parked=v.mode==='parked'||v.mode==='predepart';
  ride.model.visible=visible;
  if(visible)views.add(ride.model);
  ride.riding=true;ride.sim.engine=!parked;ride.sim.gear=parked?'P':'D';
  ride.sim.braking=v.brake;
  ride.sim.pose={
   x:p.x,y:terrain.height(p.x,p.z),z:p.z,heading:Math.atan2(p.dx,p.dz),
   speed:v.speed,steering:v.steer??0,pitch:p.pitch??0,roll:0,distance:v.spin
  };
  // The swept hinge clearance guard is the same one as in the playable car.
  // Open only after a complete parking maneuver, then close before merging.
  const trunk=ride.accessSnapshot()?.trunk;
  if(v.kind==='cadillac'&&v.mode==='parked'&&!v.trunkOpened&&time-(v.parkedAt??time)>.9){
   if(ride.toggleTrunk().accepted)v.trunkOpened=true;
  }
  if(v.kind==='cadillac'&&v.mode==='predepart'&&trunk?.open){
   if(ride.toggleTrunk().accepted)v.trunkOpened=false;
  }
  if(v.mode==='driving')v.trunkOpened=false;
  ride.present(1/30,night,matchMedia('(prefers-reduced-motion: reduce)').matches);
  const after=ride.accessSnapshot()?.trunk;
  v.trunkStowed=!after?.open&&(after?.progress??0)<.015;
 }
 return (time,eye,x,z,night,first)=>{
  for(const view of views)view.visible=false;
  views.clear();
  const fleetEnabled=localStorage.getItem('belle-car-traffic')!=='off';
  scene.userData.roadFleetEnabled=fleetEnabled;
  if(!fleetEnabled)return;
  if(!loading){
   loading=true;
   loadCar('chrysler').then(()=>{
    const height=(x,z)=>{
     const bridge=terrain.bridge(x,z);
     return (Math.abs(bridge.side)<38&&bridge.t>-.3&&bridge.t<1.19?terrain.height(x,z):2)+.055;
    };
    sim=traffic(routes(map,city,street,junctions,height),terrain,map,patrolCircuit(map,street,height));
    if(patrol)setGTMode(sim.vehicles,patrol.value);
    parking=makeParkingBayScene(scene,terrain);
    parking.ensureMany(sim.vehicles.map(v=>v.parkBay));
    ready=true;scene.userData.carCount=sim.vehicles.length;
    scene.userData.roadFleetVehicles=sim.vehicles;
   }).catch(console.error);
  }
  if(!ready)return;
  players.set(first?0:1,{x,z,y:terrain.height(x,z,eye.y),time});
  if(time!==then){
   dt+=Math.max(0,Math.min(time-then,.15));then=time;
   const baseObs=scene.userData.roadUsers??Array.from(players.values()).filter(p=>time-p.time<.5);
   const rider=scene.userData.unicyclistTrafficActor;
   // Distinct mobility layer: retain the existing car physics, but allow its
   // conservative forward-proximity guard to see the road-sharing unicyclist.
   const obs=rider?.active?[...baseObs,rider]:baseObs;
   const watchers=[{x:eye.x,z:eye.z},...Array.from(players.values()).filter(p=>time-p.time<.5)];
   while(dt>=1/30){sim.step(1/30,time-dt,obs,watchers);dt-=1/30;}
  }
  const list=[];
  for(const v of sim.vehicles){
   if(v.parkBay)parking?.ensure(v.parkBay);
   v.d=Math.hypot(eye.x-v.pose.x,eye.z-v.pose.z,eye.y-v.pose.y);
   if(v.d<820)list.push(v);
  }
  list.sort((a,b)=>a.d-b.d);
  // Keep the gray Cadillac's hinge closing even when the car is outside
  // the player's view; it must not depart with an open trunk.
  for(const v of sim.vehicles)if(isCadillac(v)&&v.actor&&v.d>=820)
   paintCadillac(v,v.pose,night,time,false);
  for(const v of list.slice(0,10)){
   const p=v.pose;
   if(isCadillac(v)){paintCadillac(v,p,night,time);continue;}
   if(v.patrol){
    // Keep the same exterior handle as civilian vehicles so bridge warmup
    // retains it when the camera returns from the Boat Club to spawn.
    if(!v.model){
     v.model=detroitPoliceCar(v.kind);
     v.model.beam=trafficHeadlights();
     v.model.root.add(v.model.beam);
     scene.add(v.model.root);
    }
    v.model.beam.visible=v.d<108&&night>.3;
    const {root,update}=v.model;
    views.add(root);root.visible=true;
    root.position.set(p.x,terrain.height(p.x,p.z)+.055,p.z);
    root.rotation.set(p.pitch,Math.atan2(p.dx,p.dz),0,'YXZ');
    v.renderLod=v.d<108?0:1;
    update(v,time,night,reducedMotion.matches);
    continue;
   }
   if(!v.model){v.model=car(v.kind);scene.add(v.model.root);}
   const m=v.model;
   views.add(m.root);m.root.visible=true;
   if(!v.ground||Math.abs(v.last-v.s)>2){
    v.ground=terrain.height(p.x,p.z)+.055;v.last=v.s;
   }
   m.root.position.set(p.x,v.ground,p.z);
   m.root.rotation.set(p.pitch,Math.atan2(p.dx,p.dz),0,'YXZ');
   m.motion.x=v.spin/.389;
   v.renderLod=v.d<35?0:v.d<105?1:2;
   m.update({speed:v.speed,steering:v.steer,turn:v.turn,clock:time,parked:v.mode==='parked'||v.mode==='predepart'},
    0,night,v.brake,v.mode==='parked'?'P':'D',0,false,v.renderLod);
  }
 }
}
