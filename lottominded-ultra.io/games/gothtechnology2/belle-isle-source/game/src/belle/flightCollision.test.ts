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

import {Vector3,Triangle} from 'three';
import {macArthurLanding} from './macArthurLanding.ts';
import {approachRise,wingRise,WING_END,PIER_HALF_WIDTH,RETURN_LENGTH} from './macArthurGrade.ts';

for(const island of [false,true]){
 const end=island?'island':'Jefferson',inland=island?1:-1;
 const point=(distance:number,w:number,y=2)=>at((island?1:0)+inland*distance/b.length,w,y);
 const origin=island?b.b:b.a;
 const depth=(p:Vector3)=>inland*((p.x-origin[0])*dx+(p.z-origin[1])*dz);
 test(end+' apron has one upward surface, continuous grade and complete draw ranges',()=>{
  const terrain=new ParkTerrain(map,true),{ground,wings,ranges}=macArthurLanding(b,terrain,island);
  const p=ground.getAttribute('position'),index=ground.getIndex()!;
  let area=0,start=0;
  for(const [finish,x0,y0,z0,x1,y1,z1] of ranges){
   assert(finish>start&&finish%3===0);
   for(let j=start;j<finish;j+=3){
    const pts=[0,1,2].map(k=>new Vector3().fromBufferAttribute(p,index.getX(j+k)));
    for(const v of pts)assert(v.x>=x0&&v.y>=y0&&v.z>=z0&&v.x<=x1&&v.y<=y1&&v.z<=z1);
    const tri=new Triangle(...pts),n=tri.getNormal(new Vector3()),ctr=tri.getMidpoint(new Vector3());
    assert(n.y>.8,'no grass caps or inverted faces');
    area+=tri.getArea()*n.y;
    if(depth(ctr)<RETURN_LENGTH)assert(Math.abs(ctr.y-terrain.height(ctr.x,ctr.z))<.025,'grade tracks the collision surface');
   }
   start=finish;
  }
  assert.equal(start,index.count);
  assert(Math.abs(area-(island?110:180)*76)<.001,'the whole original cutout is filled once');
  for(const w of [-10,-3,0,3,10]){
   let previous=6;
   for(let i=-20;i<=20;i++){
    const {x,z}=point(i*.1,w),y=terrain.height(x,z,6);
    assert(terrain.land(x,z,6));
    assert(Math.abs(y-previous)<.05,'smooth upper lane both ways');previous=y;
   }
  }
  for(const g of [ground,...wings])g.dispose();
 });
 test(end+' masonry reaches the real pier on both sides and ends below the crossing path',()=>{
  const terrain=new ParkTerrain(map,true),{ground,wings}=macArthurLanding(b,terrain,island);
  for(const [i,sign] of [-1,1].entries()){
   const g=wings[i],p=g.getAttribute('position'),normals=g.getAttribute('normal');
   assert(new Vector3().fromBufferAttribute(normals,0).dot(new Vector3(-inland*dx,0,-inland*dz))>.99);
   const peak=point(0,sign*PIER_HALF_WIDTH,6),toe=point(0,sign*WING_END);
   assert(new Vector3().fromBufferAttribute(p,9).distanceTo(new Vector3(peak.x,peak.y,peak.z))<.0001);
   assert(new Vector3().fromBufferAttribute(p,p.count-1).distanceTo(new Vector3(toe.x,toe.y,toe.z))<.0001);
   for(const width of [12.6,13.5,15,18,21,23]){
    const w=sign*width,h=2+wingRise(w),top=point(0,w);
    assert(Math.abs(terrain.height(top.x,top.z)-h)<1e-5);
    assert(bridgeSolid(map,point(-.01,w,2+(h-2)*.5)),'continuous retaining face');
    assert(!bridgeSolid(map,point(-.4,w,2+(h-2)*.5)),'clear span side');
    assert(!bridgeSolid(map,point(-.01,w,8)),'open flight above wall');
   }
   const direction={x:inland*dx,y:0,z:inland*dz};
   for(const kind of ['raycastFlight','raycastCamera','raycastCompanion','raycastObstacle'] as const){
    const hit=terrain[kind](point(-3,sign*17,3),direction,5,.24);
    assert(hit!==null&&hit>2.45&&hit<2.8,kind+' hits the visible return');
   }
   for(const d of [-.1,0,.1]){
    const q=point(d,sign*32);
    assert(terrain.height(q.x,q.z)<2.001,'low path has no cut slope');
   }
   assert.equal(bridgeRay(map,point(-3,sign*32,2.5),direction,6,.4),null);
   assert.equal(approachRise(0,sign*32,island),0);
  }
  for(const g of [ground,...wings])g.dispose();
 });
}

test('the four mapped island fence pieces stay grounded and the two existing breaks stay open',()=>{
 const terrain=new ParkTerrain(map,true);
 const fences=map.facilities!.fences.filter(f=>f.id==='800430188'||f.id==='800430189');
 assert.equal(fences.length,4);
 for(const f of fences){
  for(let i=0;i<=8;i++){
   const x=f.a[0]+(f.b[0]-f.a[0])*i/8,z=f.a[1]+(f.b[1]-f.a[1])*i/8;
   assert.equal(terrain.height(x,z),2,'fence footing');
  }
 }
 for(const [sign,opening] of [[-1,22],[1,17.6]]){
  const across={x:-sign*dz,y:0,z:sign*dx};
  const hit=(metres:number,y:number)=>terrain.raycastCompanion(at(1-metres/b.length,sign*15,y),across,3.5,.24);
  const wire=hit(8,2.5),rib=hit(8,3.6);
  assert(wire!==null&&wire>1&&wire<1.8,'wire mesh still has collision');
  // The ray crosses the top of the 1.25 m fence and then contacts the
  // actual outer arch rib at 11.7 m from the centreline.
  assert(rib!==null&&rib>2.7&&rib<2.9,'only the rib remains above the wire mesh');
  assert.equal(hit(opening,2.5),null,'trail access remains open');
 }
});
