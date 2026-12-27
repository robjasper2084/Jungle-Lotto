import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import * as T from 'three';
import {addStreetLighting} from './streetLighting.ts';
import {planStreetLights} from './streetLightPlan.ts';
import {roadIndex,type StreetPlan} from './streetPlan.ts';
import {ParkTerrain,type ParkMap} from './terrain.ts';
import {districts} from './detroitGround.ts';
import {CarController} from './carController.ts';
import {clearTunnelStreetDetails} from './tunnelCut.ts';
import {TUNNEL_HEADING,tunnelGroundY,tunnelLocal,tunnelPlace,tunnelSurfaceY,tunnelWorld,walkingTunnelPlace} from './jeffersonTunnel.ts';

const read=(name:string)=>readFileSync(new URL('../../public/belle/'+name,import.meta.url));
const map=JSON.parse(read('map.json').toString()) as ParkMap;

test('the route label distinguishes the tunnel, both ramps and cross traffic on Jefferson',()=>{
 for(const side of [-2.55,2.55]){
  const label=(s:number,y=tunnelGroundY(s,side))=>{
   const [x,z]=tunnelWorld(s,side);
   return tunnelPlace(x,y,z);
  };
  assert.equal(label(-134),'East Grand Boulevard');
  assert.equal(label(-30),'East Grand Boulevard');
  assert.equal(label(0),'Belle Isle Tunnel');
  assert.equal(label(0,tunnelSurfaceY(0,side)),undefined);
  assert.equal(label(87),'MacArthur Bridge approach');
  assert.equal(label(200),'MacArthur Bridge approach');
  assert.equal(label(228),undefined);
 }
 const [x,z]=tunnelWorld(-35,10);
 assert.equal(tunnelPlace(x,tunnelGroundY(-35,10),z),undefined);
});

test('all streetlights survive, with clear verge positions and the Cadillac passing the old median pole',()=>{
 const terrain=new ParkTerrain(map,true);
 terrain.enableJeffersonTunnel();
 const source=planStreetLights(map);
 const {plan,lamps}=addStreetLighting(new T.Scene(),map);
 assert.equal(plan.length,source.length);
 const roads=roadIndex([...map.roads,...districts.roads].map(r=>({foot:false,bridge:false,surface:'asphalt',...r})),true);
 const moved:number[]=[];
 for(const [i,l] of plan.entries()){
  terrain.flightSolids.add({x:l.x,z:l.z,bottom:l.y,top:l.y+l.height,radius:.15,kind:'lamp'});
  if(l.x===source[i].x&&l.z===source[i].z)continue;
  moved.push(Math.round(tunnelLocal(source[i].x,source[i].z)!.s));
  assert(terrain.land(l.x,l.z)&&!terrain.obstructed(l.x,l.z,1)&&!roads(l.x,l.z,'',.8));
  assert.equal(l.y,terrain.height(l.x,l.z));
  assert(lamps.some(({ground:[x,y,z]})=>x===l.x+1.5*l.dx&&y===l.y&&z===l.z+1.5*l.dz));
  assert(plan.every(p=>p===l||Math.hypot(p.x-l.x,p.z-l.z)>=26));
 }
 assert.deepEqual(moved.sort((a,b)=>a-b),[-51,93,159]);
 for(const [station,side,heading,distance] of [[-134,2.55,TUNNEL_HEADING,390],[240,-2.55,TUNNEL_HEADING+Math.PI,380]]){
  const [x,z]=tunnelWorld(station,side);
  const car=new CarController(terrain,{x,z,heading},'cadillac');
  car.engine=true;car.selectGear('D');
  for(let i=0;i<1500&&car.pose.distance<distance;i++){
   const p=car.advance(1/30,{gas:1,brake:0,steer:0,handbrake:false});
   const local=tunnelLocal(p.x,p.z);
   if(local&&local.s>220&&local.s<240){
    assert(Math.sign(terrain.bridge(p.x,p.z).side)===-Math.sign(side),'the through lanes must reach their own side of the bridge');
   }
   assert(!car.collided,'collision near station '+tunnelLocal(p.x,p.z)?.s);
  }
  assert(car.pose.distance>=distance);
 }
});

test('stored medians and curb runs leave both Grand and the MacArthur merge clear',()=>{
 const plan=JSON.parse(read('street-details.json').toString()) as StreetPlan&{materials:StreetPlan['boxes'][number]['material'][];stride:number};
 const file=read('street-details.bin');
 const data=new Float32Array(file.buffer,file.byteOffset,file.byteLength/4);
 plan.boxes=[];
 for(let i=0;i<data.length;i+=plan.stride){
  plan.boxes.push({x:data[i],y:data[i+1],z:data[i+2],w:data[i+3],h:data[i+4],l:data[i+5],yaw:data[i+6],material:plan.materials[data[i+7]]});
 }
 const source=plan.boxes;
 clearTunnelStreetDetails(plan);
 const remaining=new Set(plan.boxes);
 let north=0,south=0;
 for(const b of source){
  const q=tunnelLocal(b.x,b.z);
  if(!q||q.s< -176||q.s>226||Math.abs(q.x)>25){
   assert(remaining.has(b));continue;
  }
  if(b.material!=='curb')continue;
  const angle=b.yaw-TUNNEL_HEADING;
  for(const distance of [-b.l/2,0,b.l/2]){
   const s=q.s+distance*Math.cos(angle),x=q.x-distance*Math.sin(angle);
   if(s>=-160&&s<=-123&&x>=-5.52&&x<=5.52){north++;assert(!remaining.has(b));}
   if(s>=123&&s<=220&&x>=-5.52&&x<=5.52){south++;assert(!remaining.has(b));}
  }
 }
 assert(north>0&&south>0);
});

test('walking below Jefferson keeps the tunnel label without changing surface or GPS labels',()=>{
 for(const s of [-23,-3,0,23]){
  for(const side of [-3.8,-2,2,3.8]){
   const [x,z]=tunnelWorld(s,side);
   const pose={x,z,y:tunnelGroundY(s,side),footBlend:1};
   assert.equal(walkingTunnelPlace(pose,false),'Belle Isle Tunnel');
   assert.equal(walkingTunnelPlace({...pose,y:tunnelSurfaceY(s,side)},false),undefined);
   assert.equal(walkingTunnelPlace({...pose,footBlend:0},false),undefined);
   assert.equal(walkingTunnelPlace(pose,true),undefined);
  }
 }
 for(const [s,side] of [[-134,2],[-24,2],[24,-2],[180,-2],[0,6]]){
  const [x,z]=tunnelWorld(s,side);
  assert.equal(walkingTunnelPlace({x,z,y:tunnelGroundY(s,side),footBlend:1},false),undefined);
 }
});

test('the place HUD keeps the lower road through a Cadillac exit and releases it above Jefferson',()=>{
 const main=readFileSync(new URL('./main.ts',import.meta.url),'utf8');
 const update=main.match(/const drivePlace=[\s\S]*?el\('place'\)\.textContent=[^;]+;/)?.[0];
 assert(update,'missing place HUD update');
 const [x,z]=tunnelWorld(-3,-2);
 const lower={x,z,y:tunnelGroundY(-3,-2),footBlend:1};
 const place={textContent:''};
 const car={riding:true};
 const hud={cadillac:car,pose:{...lower},locationFollowing:false,tunnelPlace,walkingTunnelPlace,
  terrain:{bridge:()=>({active:false})},el:(id:string)=>{assert.equal(id,'place');return place;},
  yachtRoom:()=>undefined,data:{}};
 const expect=(name:string)=>{
  place.textContent='';
  runInNewContext(update,{...hud});
  assert.equal(place.textContent,name);
 };
 const street='Jefferson Avenue · Bridge approach';
 expect('Belle Isle Tunnel');
 car.riding=false;
 expect('Belle Isle Tunnel');
 hud.pose.y=tunnelSurfaceY(-3,-2);
 expect(street);
 hud.pose={...lower};
 hud.locationFollowing=true;
 expect(street);
 hud.locationFollowing=false;
 hud.pose.footBlend=.5;
 expect(street);
 for(const s of [-24,24]){
  const [x,z]=tunnelWorld(s,2);
  hud.pose={x,z,y:tunnelGroundY(s,2),footBlend:1};
  expect(street);
 }
 car.riding=true;
 hud.terrain.bridge=()=>({active:true});
 expect('MacArthur Bridge');
});
