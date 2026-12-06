import {routes} from './carRoutes.mjs';
import {traffic} from './roadFlow.mjs';
import {car,loadCar} from './roadCars.mjs';
import {makeParkingBayScene} from './parkingBayScene.mjs';
import {CadillacRide,cadillacModel,cloneCadillacModel} from './cadillacRide.ts';
import {checkStartupAbort,startupResource} from './startupWork.ts';

const isCadillac=v=>v.kind==='cadillac'||v.kind==='hydraulic-cadillac';
export function streets(scene,map,terrain,city,street,junctions,prepareObject=()=>{}){
 const toggle=document.getElementById('car-traffic');
 if(toggle){
  toggle.value=localStorage.getItem('belle-car-traffic')||'on';
  toggle.onchange=()=>localStorage.setItem('belle-car-traffic',toggle.value);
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
   id,kind:v.kind,mode:v.mode,x:v.pose.x,z:v.pose.z,s:v.s,
   distance:Number.isFinite(v.d)?v.d:null,
   lod:v.renderLod??null,modelReady:!!(v.actor||v.model),
   trunkOpened:!!v.trunkOpened,trunkStowed:!!v.trunkStowed,
   parked:v.mode==='parked'||v.mode==='predepart',
   trunkProgress:v.actor?.ride.accessSnapshot?.()?.trunk?.progress??null
  }))??[]
 });
 let sim,ready=false,then=0,dt=0,pendingLoad,retryAfter=0;
 let parking;
 const views=new Set(),players=new Map(),finalizedModels=new WeakSet();
 // Both ordinary updates and loading-time shader preparation own one transfer.
 // Preserve the current fleet/terrain arguments, parking geometry and receipts.
 const ensureReady=()=>{
  if(ready)return Promise.resolve();
  if(pendingLoad)return pendingLoad;
  pendingLoad=Promise.resolve().then(()=>loadCar('chrysler')).then(()=>{
   const next=traffic(routes(map,city,street,junctions,(x,z)=>{
    const bridge=terrain.bridge(x,z);
    return (Math.abs(bridge.side)<38&&bridge.t>-.3&&bridge.t<1.19?terrain.height(x,z):2)+.055;
   }),terrain,map);
   const nextParking=makeParkingBayScene(scene,terrain);
   try{for(const v of next.vehicles)if(v.parkBay)nextParking.ensure(v.parkBay);}
   catch(error){nextParking.dispose();throw error;}
   sim=next;parking=nextParking;
   scene.userData.carCount=sim.vehicles.length;
   scene.userData.roadFleetVehicles=sim.vehicles;ready=true;
  }).catch(error=>{
   retryAfter=performance.now()+15000;console.error(error);throw error;
  }).finally(()=>{pendingLoad=undefined;});
  return pendingLoad;
 };
 // Only the original Chrysler-shell path is prewarmed here. Cadillacs have
 // a distinct asynchronous owner, controller and cleanup path; do not create
 // a second actor or change its parking/hinge state to warm a shader.
 const ensureModel=v=>{
  if(isCadillac(v))throw Error('Cadillac requires its original actor owner');
  if(!v.model){v.model=car(v.kind);v.model.root.visible=false;scene.add(v.model.root);}
  if(!finalizedModels.has(v.model.root)){
   prepareObject(v.model.root);finalizedModels.add(v.model.root);
  }
  return v.model;
 };
 function prepareCadillac(v,time){
  if(v.actor||v.actorLoading||(v.actorRetryAt??0)>time)return;
  v.actorLoading=true;
  void cadillacModel(v.kind).then(source=>{
   const owned=cloneCadillacModel(source);
   try{
    const actor=new CadillacRide(owned.model,terrain,undefined,v.kind);
    actor.model.name=v.kind==='cadillac'?'Ambient gray Cadillac':'Ambient hydraulic Cadillac';
    actor.model.visible=false;actor.riding=true;
    scene.add(actor.model);
    v.actor={ride:actor,dispose(){actor.dispose();owned.dispose();actor.model.removeFromParent();}};
   }catch(error){owned.dispose();throw error;}
  }).catch(error=>{
   console.warn('Autonomous Cadillac model not ready',error);
   v.actorRetryAt=time+30;
  }).finally(()=>{v.actorLoading=false;});
 }
 function paintCadillac(v,p,night,time,visible=true){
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
 const update=(time,eye,x,z,night,first)=>{
  for(const view of views)view.visible=false;
  views.clear();
  const fleetEnabled=localStorage.getItem('belle-car-traffic')!=='off';
  scene.userData.roadFleetEnabled=fleetEnabled;
  if(!fleetEnabled)return;
  if(!ready){
   if(!pendingLoad&&performance.now()>=retryAfter)void ensureReady().catch(()=>{});
   return;
  }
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
   const m=ensureModel(v);
   views.add(m.root);m.root.visible=true;
   if(!v.ground||Math.abs(v.last-v.s)>2){
    v.ground=terrain.height(p.x,p.z)+.055;v.last=v.s;
   }
   m.root.position.set(p.x,v.ground,p.z);
   m.root.rotation.set(p.pitch,Math.atan2(p.dx,p.dz),0,'YXZ');
   m.motion.x=v.spin/(v.kind==='patrol'?.356:.389);
   v.renderLod=v.d<35?0:v.d<105?1:2;
   m.update({speed:v.speed,steering:v.steer,turn:v.turn,clock:time,parked:v.mode==='parked'||v.mode==='predepart'},
    0,night,v.brake,v.mode==='parked'?'P':'D',0,false,v.renderLod);
  }
 };
 // The shader compiler can prepare one actual hidden non-Cadillac shell while
 // the launch owner holds the scene. Never step, relocate, or expose a car.
 update.prepareShaderModel=async signal=>{
  checkStartupAbort(signal);
  if(localStorage.getItem('belle-car-traffic')==='off')return;
  try{await startupResource(ensureReady(),15000,'Road traffic preparation',()=>{},signal);}
  catch(error){checkStartupAbort(signal);return;}
  checkStartupAbort(signal);
  if(localStorage.getItem('belle-car-traffic')==='off')return;
  const vehicle=sim.vehicles.find(v=>!isCadillac(v));
  if(vehicle)return ensureModel(vehicle).root;
 };
 return update;
}
