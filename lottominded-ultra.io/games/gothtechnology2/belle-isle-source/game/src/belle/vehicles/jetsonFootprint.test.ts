import test from 'node:test';
import assert from 'node:assert/strict';
import {HoverController, type FlightObstacle} from '../hoverController.ts';
import {readFileSync} from 'node:fs';
import {ParkTerrain,type ParkMap} from '../terrain.ts';
import {YACHT,yachtWorld,yachtLocal} from '../yachtClub.ts';
import {JETSON_EXIT_DISTANCE,JETSON_SCALE,JETSON_RADIUS} from './jetsonFootprint.ts';

const flat={height:()=>2,land:()=>true,obstructed:()=>false,raycastFlight:()=>null} as unknown as ParkTerrain;
const origin={x:0,z:0,heading:0};
const idle={throttle:0,lift:0,steer:0,brake:false,boost:false,reducedMotion:true};

test('Jefferson spawn fits, marina piers reject boarding and the yacht club facade stops a low approach',()=>{
 const data=JSON.parse(readFileSync(new URL('../../../public/belle/map.json',import.meta.url),'utf8')) as ParkMap;
 const c=new HoverController(new ParkTerrain(data),data.spawn,undefined,'jetson');
 assert(c.canPlaceJetson(data.spawn));assert(c.exitPoint());
 for(const {u,end} of YACHT.piers){
  const pier={...yachtWorld(u,end+5),heading:-YACHT.angle};
  assert(!c.canPlaceJetson(pier));
  c.reset(pier.x,pier.z,pier.heading);assert.equal(c.exitPoint(),null);
 }
 const p=yachtWorld(YACHT.piers[0].u,-25);
 c.reset(p.x,p.z,-YACHT.angle);c.launch();
 for(let i=0;i<240&&!c.collision;i++)c.advance(1/120,{...idle,throttle:1});
 assert(c.collision);
 assert(yachtLocal(c.pose.x,c.pose.z).v+JETSON_RADIUS < -21);
});

test('a five metre dock entrance admits the bike but protects the Jetson rotor corners in drone mode',()=>{
 assert(JETSON_RADIUS>=Math.hypot(1.3321,1.4071)*JETSON_SCALE);
 const dock:FlightObstacle=(o,d,max,r)=>r>=2.5&&d.z>0&&o.z+max+r>=9?Math.max(0,9-r-o.z):null;
 for(const jetson of [true,false]){
  const c=new HoverController(flat,origin,dock,'legacy',jetson);
  c.setMode('drone');c.launch();
  for(let i=0;i<480;i++)c.advance(1/120,{...idle,throttle:1});
  if(jetson){assert(c.collision);assert(c.pose.z+JETSON_RADIUS<9);}
  else assert(c.pose.z>9);
 }
});

test('boarding and exit require canopy room, a clear route and safe ground outside the guards',()=>{
 let roof=true;
 const obstacles:FlightObstacle=(o,d,max)=>{
  if(roof&&d.y>0&&o.y<=4.7&&o.y+max>=4.7)return 4.7-o.y;
  return d.x>0&&max>2?2:null;
 };
 const c=new HoverController(flat,origin,obstacles,'jetson');
 assert(!c.canPlaceJetson(origin));assert.equal(c.exitPoint(),null);
 roof=false;assert(c.canPlaceJetson(origin));
 assert.equal(c.exitPoint()?.x,-JETSON_EXIT_DISTANCE);
 assert(JETSON_EXIT_DISTANCE>JETSON_RADIUS+.5);
});

test('a rotated Jetson settles onto the sampled pad plane after landing on a grade',()=>{
 const terrain={...flat,height:(x:number,z:number)=>2+.08*x+.04*z} as unknown as ParkTerrain;
 const c=new HoverController(terrain,{...origin,heading:Math.PI/2},undefined,'jetson');
 c.launch();for(let i=0;i<300;i++)c.advance(1/120,idle);
 c.land();for(let i=0;i<360;i++)c.advance(1/120,idle);
 assert(c.landed);assert(Math.abs(c.pose.y-2.18)<.004);
 assert(Math.abs(c.pose.pitch+Math.atan(.08))<.004);
 assert(Math.abs(c.pose.roll+Math.atan(.04))<.004);
});
