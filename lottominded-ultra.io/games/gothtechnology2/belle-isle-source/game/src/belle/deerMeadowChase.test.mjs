import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {makeHerd} from './deerHerd.mjs';
import {FlightSolids} from './flightCollision.ts';
import {CompanionSurface} from './companionSurface.ts';
import {ElmwoodCompanion} from '../detroit/elmwood-companion.ts';
import {MeadowChase} from './meadowChase.ts';

function meadow(x=3078,z=9.45){
 const scene=new T.Scene(),flightSolids=new FlightSolids();
 const terrain={height:()=>2,flightSolids,rockTop:()=>-Infinity,beaches:[],
  sampleGround(x,z,out){out.height=2;out.offCourse=false;return out;},
  raycast:()=>null,raycastCompanion:(o,d,max,half)=>flightSolids.ray(o,d,max,half,true)};
 const herd=makeHerd({T,mergeGeometries,scene,terrain});
 herd.pose(0);
 const data=scene.userData,{meadowGate:g,preserveBounds,herdTargets:deer}=data;
 const dog=new ElmwoodCompanion(new CompanionSurface(terrain,()=>0));
 const rider={x,z,headingY:0,speed:0};
 dog.reset(rider);
 const route=new MeadowChase(g,preserveBounds);
 const bars=herd.group.getObjectByName('Nature Center preserve · closed gate').geometry.attributes.position.array;
 const closed=bars.slice();
 const ray=(offset=0,companion=true)=>flightSolids.ray({x:g.x+offset,y:2.5,z:9},{x:0,y:0,z:1},3,.24,companion);
 assert.ok(ray()!==null);
 route.start(dog,deer);
 let ticks=0,active=true;
 const stats={crossings:0,travel:0,closedInside:false,flee:0};
 function advance(n){
  for(let j=0;j<n;j++){
   const {x,z}=dog;
   if(active)active=route.step(dog,rider,deer,1/15);
   if(!active)dog.update(rider,1/15);
   const delta=Math.hypot(dog.x-x,dog.z-z);
   assert.ok(delta<.56,'no warp at tick '+ticks+' '+delta);
   if((z<g.z)!==(dog.z<g.z)&&dog.x>preserveBounds.minX&&dog.x<preserveBounds.maxX){
    stats.crossings++;
    assert.ok(Math.abs(dog.x-g.x)<.25);
    assert.equal(g.open,1);
    assert.equal(ray(),null);
    assert.ok(ray(0,false)!==null&&ray(1.2)!==null&&ray(-2)!==null);
    assert.ok(bars.some((value,i)=>value-closed[i]>2.4));
   }
   if(dog.z>g.z+1&&dog.command==='chase'){
    stats.travel+=delta;
    if(g.open===0)stats.closedInside=true;
   }
   data.chasingDog=active&&['chase','follow'].includes(dog.command)?dog:null;
   herd.pose(++ticks/15);
   stats.flee=Math.max(stats.flee,herd.group.children.filter(o=>o.userData.state==='flee').length);
  }
 }
 function outside(){
  assert.equal(active,false,'exit at '+dog.x+', '+dog.z);
  assert.equal(dog.command,'follow');
  assert.ok(dog.z<g.z||dog.x>preserveBounds.maxX||dog.x<preserveBounds.minX||dog.z>preserveBounds.maxZ);
  assert.equal(g.open,0);
  assert.ok(ray()!==null);
  assert.deepEqual(bars,closed);
  assert.equal(dog.recoveries,0);
 }
 return {dog,g,advance,stats,outside};
}
test('Boerboel enters, pursues the live herd inside closed rails and returns on Come',t=>{
 const {advance,dog,stats,outside}=meadow();
 advance(150);
 t.diagnostic(JSON.stringify(stats));
 assert.equal(stats.crossings,1);
 assert.equal(stats.flee,6);
 assert.ok(stats.closedInside&&stats.travel>26);
 dog.order('come');
 advance(75);
 assert.equal(stats.crossings,2);
 outside();
});
test('dog steers around deer on the way back to a rider behind the enclosure',()=>{
 const {advance,dog,stats,outside}=meadow(3088,20);
 advance(180);
 assert.ok(stats.travel>30);
 dog.order('come');
 advance(130);
 assert.equal(stats.crossings,2);
 outside();
});
test('Stay in the doorway holds the panel open and Come reverses the crossing',()=>{
 const {advance,dog,g,outside}=meadow();
 for(let i=0;i<35&&dog.z<g.z;i++)advance(1);
 assert.ok(Math.abs(dog.z-g.z)<.5);
 dog.order('stay');
 advance(20);
 assert.equal(g.open,1);
 dog.order('come');
 advance(55);
 outside();
});
test('approach from the side and automatically recall through the same gate',()=>{
 const {advance,stats,outside}=meadow(3086,15);
 advance(310);
 assert.ok(stats.travel>26);
 assert.equal(stats.crossings,2);
 outside();
});
