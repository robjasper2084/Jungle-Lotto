import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from 'three';
import {DisplayedWaterSurface,registerDisplayedWater,displayedRiverVertex,WATER_CELL} from './displayedWater.ts';
import {WaterContactStrip,WaterWakeGrid} from './waterContactGeometry.ts';
import {BoatController} from './boatController.ts';
import {BoatWake} from './boatWake.ts';
import {BoatSpray} from './boatHullSpray.ts';
import {createRiverTraffic} from './riverTraffic.ts';
import {makeRiverTraffic,vesselPose,type VesselPose} from './riverTrafficPlan.ts';
import {ParkTerrain,type ParkMap} from './terrain.ts';

const empty={water:[],island:[],mainland:[]} as unknown as ParkMap;
const map=JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8')) as ParkMap;
const open={map:empty,land:()=>false,raycastFlight:()=>null} as unknown as ParkTerrain;

function checkStrip(geometry:T.BufferGeometry,surface:DisplayedWaterSurface){
 const p=geometry.getAttribute('position');let triangles=0;
 for(let i=0;i<geometry.drawRange.count;i+=3){
  const a=new T.Vector3().fromBufferAttribute(p,i),b=new T.Vector3().fromBufferAttribute(p,i+1),c=new T.Vector3().fromBufferAttribute(p,i+2);
  assert(new T.Triangle(a,b,c).getArea()>1e-10);
  for(const weights of [[1/3,1/3,1/3],[.1,.2,.7],[.55,.4,.05]]){
   const x=a.x*weights[0]+b.x*weights[1]+c.x*weights[2],z=a.z*weights[0]+b.z*weights[1]+c.z*weights[2],height=a.y*weights[0]+b.y*weights[1]+c.y*weights[2];
   assert(Math.abs(height-surface.height(x,z)-.012)<3e-5,'Foam interior matches its rendered water triangle');
  }
  triangles++;
 }
 return triangles;
}

test('persistent foam triangles conform throughout each face, including diagonal crossings and fade edges',()=>{
 const surface=new DisplayedWaterSurface(empty),strip=new WaterContactStrip(),buffer=strip.geometry.getAttribute('position').array;
 for(const [x,z]of [[700,660],[-3798,846],[14,-28]]){
  surface.prepare(10,x,z,17.3);strip.begin(surface);
  strip.triangle([x-9.2,z-7.1,0,0,1],[x+7.3,z-3.5,1,0,1],[x+2.7,z+9.8,.5,1,1]);
  strip.triangle([x+161,z-4,0,0,1],[x+199,z+2,1,0,1],[x+178,z+10,.5,1,1]);strip.finish();
  assert(checkStrip(strip.geometry,surface)>80);assert.equal(strip.diagnostics().omittedTriangles,0);assert.equal(strip.geometry.getAttribute('position').array,buffer);
 }
 surface.setQuality('smooth');strip.begin(surface);strip.triangle([1,1,0,0,1],[12,3,1,0,1],[3,10,.5,1,1]);strip.finish();assert.equal(checkStrip(strip.geometry,surface),1);
 const canal=new DisplayedWaterSurface({...empty,water:[{id:'fixture',name:'Fixture',points:[[0,0],[30,0],[30,30],[0,30]],holes:[]}]} as ParkMap);canal.prepare(0,0,0);strip.begin(canal);strip.triangle([1,1,0,0,1],[12,3,1,0,1],[3,10,.5,1,1]);strip.finish();assert.equal(checkStrip(strip.geometry,canal),1);strip.dispose();
});

test('ambient foam shares river vertex coordinates and diagonal topology, with one flat quad outside displacement',()=>{
 const surface=new DisplayedWaterSurface(empty),grid=new WaterWakeGrid(240,155),array=grid.geometry.getAttribute('position').array;
 for(const heading of [0,.7,1.4,3.5]){
  surface.prepare(10,712,650,24.7);grid.update(750,710,heading,240,155,surface);const p=grid.geometry.getAttribute('position'),index=grid.geometry.getIndex()!,frame=surface.snapshot();
  assert(grid.geometry.drawRange.count>6);assert(p.count<10000);assert.equal(p.array,array);
  for(let i=0;i<grid.geometry.drawRange.count;i+=Math.max(3,Math.floor(grid.geometry.drawRange.count/120/3)*3)){
   let x=0,z=0,y=0;for(let j=0;j<3;j++){const k=index.getX(i+j),px=p.getX(k),pz=p.getZ(k);assert(Math.abs((px-frame.centreX+200)/WATER_CELL-Math.round((px-frame.centreX+200)/WATER_CELL))<1e-6);x+=px/3;z+=pz/3;y+=(p.getY(k)+displayedRiverVertex(px,pz,frame))/3;}
   assert(Math.abs(y-surface.height(x,z)-.012)<1e-7);
  }
 }
 surface.prepare(11,-5000,-5000,25);grid.update(750,710,.7,240,155,surface);assert.equal(grid.geometry.drawRange.count,6);assert.equal(grid.geometry.getAttribute('position').array,array);grid.geometry.dispose();
});

test('maximum-speed wake histories stay bounded, preserve contact and reverse direction, and pause without ageing',()=>{
 const scene=new T.Scene(),surface=registerDisplayedWater(scene,empty),wake=new BoatWake(scene),sim=new BoatController(open,undefined,'hydroplane',surface);
 for(const hz of [10,30,60]){
  wake.history.clear();for(let i=0;i<hz*9;i++){wake.history.advance(1/hz);const distance=i/hz*90,angle=distance/260;wake.history.add(Math.sin(angle)*260,Math.cos(angle)*260,angle+Math.PI/2,4.2,1);}
  const last=wake.history.at(wake.history.count-1)!;surface.prepare(hz,last.x,last.z,17.3);wake.update(0,sim,false);const stats=wake.diagnostics();assert(stats.triangles>0);assert(stats.triangles<=stats.capacity);assert.equal(stats.omittedTriangles,0);assert(wake.history.count<=128);
  const mesh=scene.getObjectByName('Persistent hull wake') as T.Mesh;checkStrip(mesh.geometry,surface);
 }
 const before=wake.diagnostics();wake.update(10,sim,false);assert.equal(wake.diagnostics().ageTime,before.ageTime);assert.equal(wake.diagnostics().samples,before.samples);
 wake.history.clear();sim.reset(10,10,0);sim.pose.speed=-3;wake.update(.1,sim,true);const reversed=wake.history.at(0)!;assert(reversed.z>sim.pose.z);assert(reversed.dz<-.99);wake.dispose();
});

test('spray emits above real inland water, returns to the sampled surface, and freezes while paused',()=>{
 const scene=new T.Scene(),terrain=new ParkTerrain(map),surface=registerDisplayedWater(scene,map,terrain),spray=new BoatSpray(scene),sim=new BoatController(terrain,undefined,'offshore',surface);
 surface.prepare(1,345.104,949.869,17.3);sim.reset(345.104,949.869,Math.PI/2);sim.pose.speed=20;sim.telemetry.acceleration=2;
 for(let i=0;i<60;i++)spray.update(1/60,sim,true);
 const stats=spray.diagnostics();assert(stats.emitted>0);assert(stats.active>0&&stats.active<=256);assert.equal(stats.lastEmission.datum,1.05);assert.equal(stats.lastEmission.waterHeight,1.05);assert.equal(stats.lastEmission.y,1.05+.08);
 const points=scene.getObjectByName('Hull contact foam and rooster tail') as T.Points,positions=points.geometry.getAttribute('position'),opacity=points.geometry.getAttribute('opacity');
 for(let i=0;i<positions.count;i++)if(opacity.getX(i)>0)assert(positions.getY(i)>=surface.height(positions.getX(i),positions.getZ(i))+.0079);
 const frozen=Array.from(positions.array);spray.update(10,sim,false);assert.deepEqual(Array.from(positions.array),frozen);assert.deepEqual(spray.diagnostics(),stats);spray.dispose();
});

test('active traffic ray envelopes enclose actual rendered tall masts after sampled heave, pitch and roll',()=>{
 const scene=new T.Scene(),traffic=createRiverTraffic(scene,map),fleet=makeRiverTraffic(map),ray=new T.Raycaster();let checked=0;
 try{for(const v of fleet.filter(v=>v.kind!=='fishing')){
  const pose=vesselPose(v,0,0,0,{x:0,z:0,heading:0,speed:0,visible:false,fade:0} as VesselPose);traffic.update(0,pose.x,pose.z,1,.3);scene.updateMatrixWorld(true);
  const group=scene.getObjectByName(v.id)!;const hull=group.children.find(o=>o instanceof T.Mesh) as T.Mesh;hull.geometry.computeBoundingBox();const box=hull.geometry.boundingBox!,p=hull.geometry.getAttribute('position');let topMinZ=Infinity,topMaxZ=-Infinity;
  for(let i=0;i<p.count;i++)if(p.getY(i)>box.max.y-.005){topMinZ=Math.min(topMinZ,p.getZ(i));topMaxZ=Math.max(topMaxZ,p.getZ(i));}const mastZ=(topMinZ+topMaxZ)*.5;
  const local=new T.Vector3(50,box.max.y-.2,mastZ),origin=group.localToWorld(local),direction=new T.Vector3(-1,0,0).transformDirection(group.matrixWorld);
  ray.set(origin,direction);ray.far=100;assert(ray.intersectObject(group,true).length>0,'Actual mast ray intersects '+v.id);assert(traffic.raycast(origin,direction,100,.05)!==null,'Dynamic envelope must contain '+v.id+' above old declared height');checked++;
 }}finally{traffic.dispose();}
 assert.equal(checked,4);
});
