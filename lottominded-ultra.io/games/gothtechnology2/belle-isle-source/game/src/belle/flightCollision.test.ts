import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {bridgeSolid,bridgeRay,FlightSolids} from './flightCollision.ts';import {ParkTerrain,type ParkMap} from './terrain.ts';import {HoverController} from './hoverController.ts';import {BoatController} from './boatController.ts';import {seasonLook,treeBlend} from './seasonModel.ts';
const map=JSON.parse(fs.readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8')) as ParkMap;
const b=map.bridge,dx=(b.b[0]-b.a[0])/b.length,dz=(b.b[1]-b.a[1])/b.length;
test('bridge ray shortcut preserves sampled deck, arch and railing contacts',()=>{
 let seed=12345;
 const rand=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
 for(let n=0;n<6000;n++){
  const t=rand(),height=6+4*Math.sin(Math.PI*t);
  const o=at(t,rand()*26-13,n%3===0?height+.08:rand()*13);
  const d={x:rand()*3-1.5,y:rand()-.5,z:rand()*3-1.5};
  const max=rand()*6,radius=rand()*.6,steps=Math.max(1,Math.ceil(max/.18));
  let expected:number|null=null;
  for(let i=0;i<=steps;i++){
   const m=max*i/steps;
   if(bridgeSolid(map,{x:o.x+m*d.x,y:o.y+m*d.y,z:o.z+m*d.z},radius)){expected=m;break;}
  }
  assert.equal(bridgeRay(map,o,d,max,radius),expected);
 }
});
function at(t:number,side:number,y:number){return{x:b.a[0]+(b.b[0]-b.a[0])*t+dz*side,z:b.a[1]+(b.b[1]-b.a[1])*t-dx*side,y};}
test('bridge arch crown is open to boats and low flight; piers and deck stay solid',()=>{assert.equal(bridgeRay(map,at(.5,-30,2.2),{x:dz,y:0,z:-dx},60,.9),null);assert.equal(bridgeSolid(map,at(.5,0,9.9)),true);assert.equal(bridgeSolid(map,at(9/19,0,2)),true);assert.equal(bridgeSolid(map,at(.5,-2.35,8.8)),true);});
test('ascending under the deck hits the underside',()=>{const hit=bridgeRay(map,at(.5,0,5),{x:0,y:1,z:0},8,.85);assert(hit!==null&&hit<5);});
test('tree and lamp broadphase detects swept hits without blocking overflight',()=>{const solids=new FlightSolids();solids.add({x:10,z:0,bottom:2,top:8,radius:.3,kind:'tree'});assert(Math.abs(solids.ray({x:0,y:3,z:0},{x:1,y:0,z:0},20,1)!-8.7)<.01);assert.equal(solids.ray({x:0,y:10,z:0},{x:1,y:0,z:0},20,1),null);assert.equal(solids.ray({x:10,y:10,z:0},{x:0,y:-1,z:0},5,1),2);});
test('hover crosses the bridge underneath without snapping up to the deck',()=>{const terrain=new ParkTerrain(map),p=at(.5,-24,0),c=new HoverController(terrain,{...p,heading:Math.atan2(dz,-dx)});c.launch();for(let n=0;n<360;n++)c.advance(1/60,{throttle:.7,steer:0,lift:0,boost:false,brake:false});assert(c.pose.y<3);assert(terrain.bridge(c.pose.x,c.pose.z).side>13);});
test('river launch crosses the open arch and respects piers',()=>{const terrain=new ParkTerrain(map),c=new BoatController(terrain),p=at(.5,-24,0);c.reset(p.x,p.z,Math.atan2(dz,-dx));for(let n=0;n<600;n++)c.advance(1/60,1,0,false);assert(terrain.bridge(c.pose.x,c.pose.z).side>13);const pier=at(9/19,-24,0);c.reset(pier.x,pier.z,Math.atan2(dz,-dx));for(let n=0;n<600;n++)c.advance(1/60,1,0,false);assert(terrain.bridge(c.pose.x,c.pose.z).side< -12);assert.equal(c.pose.speed,0);});
test('seasonal density removes hardwood leaves in winter and retains evergreen canopy',()=>{assert.equal(seasonLook(1).density,0);assert.equal(seasonLook(7).density,1);assert(seasonLook(10).autumn>.5);assert.equal(seasonLook(1,true).density,1);assert.equal(treeBlend(100,140),1);assert.equal(treeBlend(140,140),0);assert(treeBlend(126,140)>.4&&treeBlend(126,140)<.6);});
