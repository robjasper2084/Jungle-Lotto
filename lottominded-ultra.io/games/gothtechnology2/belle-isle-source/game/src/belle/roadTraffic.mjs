import {routes} from './carRoutes.mjs';
import {traffic} from './roadFlow.mjs';
import {car,loadCar} from './roadCars.mjs';

// The mapped traffic system now owns ten slots, including two source Cadillacs.
// Every density decision happens in roadFlow's bounded shared fleet manager.
export function streets(scene,map,terrain,city,street,junctions){
 const toggle=document.getElementById('car-traffic');
 if(toggle){
  toggle.value=localStorage.getItem('belle-car-traffic')||'on';
  toggle.onchange=()=>localStorage.setItem('belle-car-traffic',toggle.value);
 }
 let sim,ready=false,then=0,dt=0,loading=false,failed=false;
 const views=new Set(),players=new Map();
 const check=new URLSearchParams(location.search).has('check');
 if(check)window.carTrafficStatus=()=>({
  ...(sim?.stats()??{total:0,active:0,staged:0,parked:0,critical:false}),
  count:sim?.vehicles.length??0,visible:views.size,
  roads:[...new Set(sim?.vehicles.filter(v=>v.state==='driving').map(v=>v.pose.road)??[])],
  models:sim?.vehicles.map(v=>({id:v.id,kind:v.kind,state:v.state,loaded:!!v.model,error:v.modelError??null}))??[],
 });
 const loadCadillac=v=>{
  if(v.modelLoading||v.modelError)return;
  // Source models, geometry and textures stay shared; only the immutable
  // scene hierarchy is cloned. No trunk/access trigger names are touched.
  v.modelLoading=import('./cadillacRide.ts').then(({cadillacModel})=>cadillacModel(v.kind))
   .then(source=>{
    const root=source.clone(true);
    root.visible=false;scene.add(root);
    const wheels=['SpinFL','SpinFR','SpinRL','SpinRR'].map(id=>root.getObjectByName(id)).filter(Boolean);
    v.model={root,wheels,cadillac:true};
   }).catch(error=>{v.modelError=String(error);console.error('Cadillac traffic asset unavailable',error);});
 };
 return (time,eye,x,z,night,first)=>{
  for(const c of views)c.visible=false;
  views.clear();
  if(localStorage.getItem('belle-car-traffic')==='off')return;
  if(!loading&&!failed){
   loading=true;
   loadCar('chrysler').then(()=>{
    sim=traffic(routes(map,city,street,junctions,(x,z)=>{
     const bridge=terrain.bridge(x,z);
     return (Math.abs(bridge.side)<38&&bridge.t>-.3&&bridge.t<1.19?terrain.height(x,z):2)+.055
    }));
    ready=true;scene.userData.carCount=sim.vehicles.length;
   }).catch(error=>{failed=true;console.error('Car traffic unavailable',error);});
  }
  if(!ready)return;
  players.set(first?0:1,{x,z,y:terrain.height(x,z,eye.y),time});
  if(time!==then){
   dt+=Math.max(0,Math.min(time-then,.15));then=time;
   const obs=scene.userData.roadUsers??Array.from(players.values()).filter(p=>time-p.time<.5);
   while(dt>=1/30){sim.step(1/30,time-dt,obs);dt-=1/30}
   scene.userData.carTraffic=sim.stats();
  }
  const nearby=[];
  for(const v of sim.vehicles){
   if(v.state!=='driving')continue;
   v.d=Math.hypot(eye.x-v.pose.x,eye.z-v.pose.z,eye.y-v.pose.y);
   if(v.d<820)nearby.push(v);
  }
  nearby.sort((a,b)=>a.d-b.d);
  for(const v of nearby.slice(0,10)){
   if(!v.model){
    if(v.kind==='cadillac'||v.kind==='hydraulic-cadillac'){loadCadillac(v);continue;}
    v.model=car(v.kind);scene.add(v.model.root);
   }
   const m=v.model,p=v.pose;
   views.add(m.root);m.root.visible=true;
   if(!v.ground||Math.abs(v.last-v.s)>2){
    v.ground=terrain.height(p.x,p.z)+.055;v.last=v.s;
   }
   m.root.position.set(p.x,v.ground,p.z);
   m.root.rotation.set(p.pitch,Math.atan2(p.dx,p.dz),0,'YXZ');
   if(m.cadillac){
    const radius=v.kind==='hydraulic-cadillac'?.365164:.346;
    for(const wheel of m.wheels)wheel.rotation.x=v.spin/radius;
   }else{
    m.motion.x=v.spin/(v.kind==='patrol'?.356:.389);
    m.update({speed:v.speed,steering:v.steer,turn:v.turn,clock:time},0,night,v.brake,'D',0,false,v.d<35?0:v.d<105?1:2);
   }
  }
 };
}
