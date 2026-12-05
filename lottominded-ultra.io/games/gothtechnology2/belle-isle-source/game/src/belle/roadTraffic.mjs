import {station} from './carNames.mjs';
import {routes} from './carRoutes.mjs';
import {traffic} from './roadFlow.mjs';
import {car,loadCar} from './roadCars.mjs';
import {checkStartupAbort,startupResource} from './startupWork.ts';
export function streets(scene,map,terrain,city,street,junctions,prepareObject=()=>{}){
 const toggle=document.getElementById('car-traffic');
 if(toggle){
  toggle.value=localStorage.getItem('belle-car-traffic')||'on';
  toggle.onchange=()=>localStorage.setItem('belle-car-traffic',toggle.value);
 }
 const check=new URLSearchParams(location.search).has('check');
 if(check)window.carTrafficStatus=()=>({count:sim?.vehicles.length,visible:views.size,roads:[...new Set(sim?.vehicles.map(v=>v.pose.road))]});
 let sim,ready=false,then=0,dt=0,pendingLoad,retryAfter=0;
 const views=new Set(),players=new Map(),finalizedModels=new WeakSet();
 const ensureReady=()=>{
  if(ready)return Promise.resolve();
  if(pendingLoad)return pendingLoad;
  pendingLoad=loadCar('chrysler').then(()=>{
   sim=traffic(routes(map,city,street,junctions,(x,z)=>{
    const bridge=terrain.bridge(x,z);
    return (Math.abs(bridge.side)<38&&bridge.t>-.3&&bridge.t<1.19?terrain.height(x,z):2)+.055
   }));
   ready=true;scene.userData.carCount=sim.vehicles.length;
  }).catch(error=>{
   retryAfter=performance.now()+15000;console.error(error);throw error;
  }).finally(()=>{pendingLoad=undefined;});
  return pendingLoad;
 };
 const ensureModel=v=>{
  if(!v.model){v.model=car(v.kind);v.model.root.visible=false;scene.add(v.model.root);}
  // Scene dressing normally queues a microtask, but this caller can draw the
  // newly created car in the same update. Finish only this completed model now.
  // A failed callback leaves it hidden and retryable without rebuilding it.
  if(!finalizedModels.has(v.model.root)){prepareObject(v.model.root);finalizedModels.add(v.model.root);}
  return v.model;
 };
 const update=(time,eye,x,z,night,first)=>{

  for(const c of views)c.visible=false;
  views.clear();
  if(localStorage.getItem('belle-car-traffic')==='off')return;
  if(!ready){
   if(!pendingLoad&&performance.now()>=retryAfter)void ensureReady().catch(()=>{});
   return;
  }
  players.set(first?0:1,{x,z,y:terrain.height(x,z,eye.y),time});
  if(time!==then){
   dt+=Math.max(0,Math.min(time-then,.15));then=time;
   const obs=scene.userData.roadUsers??Array.from(players.values()).filter(p=>time-p.time<.5);
   while(dt>=1/30){sim.step(1/30,time-dt,obs);dt-=1/30}
  }
  const list=[];
  for(const v of sim.vehicles){
   v.d=Math.hypot(eye.x-v.pose.x,eye.z-v.pose.z,eye.y-v.pose.y);
   if(v.d<820)list.push(v)
  }
  list.sort((a,b)=>a.d-b.d);
  for(const v of list.slice(0,38)){
   const m=ensureModel(v),p=v.pose;
   views.add(m.root);m.root.visible=true;
   if(!v.ground||Math.abs(v.last-v.s)>2){
    v.ground=terrain.height(p.x,p.z)+.055;v.last=v.s
   }
   m.root.position.set(p.x,v.ground,p.z);m.root.rotation.set(p.pitch,Math.atan2(p.dx,p.dz),0,'YXZ');
   m.motion.x=v.spin/(v.kind==='patrol'?.356:.389);
   m.update({speed:v.speed,steering:v.steer,turn:v.turn,clock:time},0,night,v.brake,'D',0,false,v.d<35?0:v.d<105?1:2)
  }
 };
 // Compile a real retained traffic model while the loading owner holds the
 // scene. Later nearby vehicles share this shell program, including its custom
 // wheel/door shader. Preparation never steps traffic or exposes a model.
 update.prepareShaderModel=async signal=>{
  checkStartupAbort(signal);
  if(localStorage.getItem('belle-car-traffic')==='off')return;
  try{await startupResource(ensureReady(),15000,'Road traffic preparation',()=>{},signal);}
  catch(error){checkStartupAbort(signal);return;}
  checkStartupAbort(signal);
  if(localStorage.getItem('belle-car-traffic')==='off'||!sim.vehicles.length)return;
  return ensureModel(sim.vehicles[0]).root;
 };
 return update;
}
