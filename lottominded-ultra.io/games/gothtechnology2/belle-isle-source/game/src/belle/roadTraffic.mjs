import {station} from './carNames.mjs';
import {routes} from './carRoutes.mjs';
import {traffic} from './roadFlow.mjs';
import {car,loadCar} from './roadCars.mjs';
export function streets(scene,map,terrain,city,street,junctions){
 const toggle=document.getElementById('car-traffic');
 if(toggle){
  toggle.value=localStorage.getItem('belle-car-traffic')||'on';
  toggle.onchange=()=>localStorage.setItem('belle-car-traffic',toggle.value);
 }
 const check=new URLSearchParams(location.search).has('check');
 if(check)window.carTrafficStatus=()=>({count:sim?.vehicles.length,visible:views.size,roads:[...new Set(sim?.vehicles.map(v=>v.pose.road))]});
 let sim,ready=false,then=0,dt=0,loading=false;
 const views=new Set(),players=new Map();
 return (time,eye,x,z,night,first)=>{

  for(const c of views)c.visible=false;
  views.clear();
  if(localStorage.getItem('belle-car-traffic')==='off')return;
  if(!loading){
   loading=true;
   loadCar('chrysler').then(()=>{
    sim=traffic(routes(map,city,street,junctions,(x,z)=>{
     const bridge=terrain.bridge(x,z);
     return (Math.abs(bridge.side)<38&&bridge.t>-.3&&bridge.t<1.19?terrain.height(x,z):2)+.055
    }));
    ready=true;scene.userData.carCount=sim.vehicles.length;
   }).catch(console.error)
  }
  if(!ready)return;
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
   if(!v.model){v.model=car(v.kind);scene.add(v.model.root)}
   const m=v.model,p=v.pose;
   views.add(m.root);m.root.visible=true;
   if(!v.ground||Math.abs(v.last-v.s)>2){
    v.ground=terrain.height(p.x,p.z)+.055;v.last=v.s
   }
   m.root.position.set(p.x,v.ground,p.z);m.root.rotation.set(p.pitch,Math.atan2(p.dx,p.dz),0,'YXZ');
   m.motion.x=v.spin/(v.kind==='patrol'?.356:.389);
   m.update({speed:v.speed,steering:v.steer,turn:v.turn,clock:time},0,night,v.brake,'D',0,false,v.d<35?0:v.d<105?1:2)
  }
 }
}
