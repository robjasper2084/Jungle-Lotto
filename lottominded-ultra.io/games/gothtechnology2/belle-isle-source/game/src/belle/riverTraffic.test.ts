import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as T from 'three';
import {makeRiverTraffic,riverClear,vesselPose,vesselRay,type VesselPose} from './riverTrafficPlan.ts';
import {createRiverTraffic} from './riverTraffic.ts';
import {getDisplayedWater,sampleWaterPose,type WaterPose} from './displayedWater.ts';
import {getMaritimeDiagnostics} from './maritimePresentation.ts';
import type {ParkMap} from './terrain.ts';
const map=JSON.parse(fs.readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8')) as ParkMap;
const fleet=makeRiverTraffic(map),blank=():VesselPose=>({x:0,z:0,heading:0,speed:0,visible:false,fade:0});
test('all shipping and fishing hulls remain in open river throughout their routes',()=>{
 for(const v of fleet)for(let i=0;i<1024;i++){
  const p=v.route.sample(v.route.length*i/1024,blank()),s=Math.sin(p.heading),c=Math.cos(p.heading);
  for(const fore of[-.5,0,.5])for(const side of[-.5,0,.5])assert(riverClear(map,p.x+s*v.length*fore+c*v.width*side,p.z+c*v.length*fore-s*v.width*side,2),v.id+' intersects shore at '+p.x+','+p.z);
 }
});
test('fixed seeded fleet contains industrial ships, slower excursion and anchored/patrolling fishing boats',()=>{
 assert.equal(fleet.filter(v=>v.kind==='freighter').length,2);assert.equal(fleet.filter(v=>v.kind==='tanker').length,1);const excursion=fleet.find(v=>v.kind==='excursion')!;assert(excursion.speed<fleet[0].speed);assert(excursion.route.closed);
 const fishing=fleet.filter(v=>v.kind==='fishing');assert.equal(fishing.length,8);assert(fishing.some(v=>v.anchored));assert(fishing.some(v=>!v.anchored));assert.deepEqual(makeRiverTraffic(map).map(v=>[v.id,v.speed,v.phase]),fleet.map(v=>[v.id,v.speed,v.phase]));
});
test('shipping route recycling and render-distance boundaries fade out without a visible jump',()=>{
 const v=fleet[0],end=v.route.samples[0],time=(1-v.phase)*v.route.length/v.speed;const p=vesselPose(v,time,end.x,end.z,blank());assert(p.fade<.001);assert(!p.visible);
 const mid=vesselPose(v,0,0,0,blank());const far=vesselPose(v,0,mid.x+v.range+10,mid.z,blank());assert(!far.visible);assert.equal(far.fade,0);
});
test('boats move in metres per second, anchored boats hold their position',()=>{
 for(const v of fleet){const a=vesselPose(v,0,0,0,blank()),b=vesselPose(v,1,0,0,blank());const delta=Math.hypot(a.x-b.x,a.z-b.z);assert(Math.abs(delta-v.speed)<.12,v.id);}
});
test('vessel collider checks rotated hulls while allowing overflight',()=>{
 const v=fleet[0],p=blank();p.heading=Math.PI/2;
 assert(vesselRay(v,p,{x:0,y:5,z:50},{x:0,y:0,z:-1},100)!>0);
 assert.equal(vesselRay(v,p,{x:0,y:50,z:50},{x:0,y:0,z:-1},100),null);
 assert.equal(vesselRay(v,p,{x:300,y:5,z:50},{x:0,y:0,z:-1},100),null);
});
test('fleet geometry is finite, bounded and reused during updates; pause freezes boats',()=>{
 const scene=new T.Scene(),traffic=createRiverTraffic(scene,map);let vertices=0,meshes=0;scene.traverse(o=>{if(o instanceof T.Mesh){meshes++;vertices+=o.geometry.attributes.position.count;for(const n of o.geometry.attributes.position.array)assert(Number.isFinite(n));}});
 assert(meshes<=90);assert(vertices<180000);const root=scene.children[0],count=root.children.length;
 traffic.update(0,1000,1800,0,1);traffic.update(1,1000,1800,0,1);const at=root.children[0].position.clone();traffic.update(5,1000,1800,0,1,false);assert(root.children[0].position.equals(at));for(let i=0;i<1000;i++)assert(traffic.update(5+i/60,1000,1800,1,.2).length<=4);assert.equal(root.children.length,count);
});
test('collision poses precede drawing while vessel children update only in the normal scene walk',t=>{
 const scene=new T.Scene(),traffic=createRiverTraffic(scene,map);
 try{
  const v=fleet.find(v=>v.anchored)!,p=vesselPose(v,0,0,0,blank());
  const hull=scene.getObjectByName(v.id)!,child=hull.children[0];
  const walk=t.mock.method(child,'updateMatrixWorld');
  traffic.update(0,p.x,p.z,0,1);
  const hit=traffic.raycast({x:p.x,y:20,z:p.z},{x:0,y:-1,z:0},40,0);
  assert.ok(hit!==null&&hit>0&&hit<40);
  assert.equal(walk.mock.callCount(),0);
  scene.updateMatrixWorld();
  assert.equal(walk.mock.callCount(),1);
  assert.deepEqual(child.matrixWorld,new T.Matrix4().multiplyMatrices(hull.matrixWorld,child.matrix));
  assert.equal(traffic.raycast({x:p.x,y:20,z:p.z},{x:0,y:-1,z:0},40,0),hit);
  scene.matrixWorldAutoUpdate=false;
  traffic.update(1,p.x+10,p.z,1,.5);
  assert.equal(walk.mock.callCount(),2);
  assert.deepEqual(child.matrixWorld,new T.Matrix4().multiplyMatrices(hull.matrixWorld,child.matrix));
 }finally{traffic.dispose();}
});

test('stationary hull probes reuse map lookups and match direct wave sampling on every view',t=>{
 const scene=new T.Scene(),traffic=createRiverTraffic(scene,map),surface=getDisplayedWater(scene)!;
 try{
  const anchored=fleet.filter(v=>v.anchored&&v.speed===0);assert.ok(anchored.length>0);
  const lookup=t.mock.method(surface,'datum');
  const p=vesselPose(anchored[0],0,0,0,blank());
  const heights=new Set<number>();
  for(let i=0;i<12;i++){
   const x=i%4===2?p.x+900:p.x,z=p.z-i,time=i*.1;
   surface.setQuality(i%4===3?'smooth':i%4===1?'ultra':'high');
   surface.prepare(time,x,z,time,true,false,i===7?900:0);
   const before=lookup.mock.callCount();
   traffic.update(time,x,z,0,1,i!==5);
   assert.equal(lookup.mock.callCount()-before,6*(fleet.length-anchored.length));
   const state=getMaritimeDiagnostics(scene).models.find(m=>m.kind==='fleet-contact')!;
   const ships=state.vessels as {id:string;contact:WaterPose}[];
   for(const v of anchored){
    const a=vesselPose(v,time,x,z,blank()),actual=ships.find(row=>row.id===v.id)!.contact;
    assert.deepEqual(actual,sampleWaterPose(surface,a.x,a.z,a.heading,v.length,v.width));
    if(v===anchored[0])heights.add(actual.height);
   }
  }
  assert.ok(heights.size>2);
 }finally{traffic.dispose();}
});

test('moving traffic shares the river foam shader and anchored vessels stay dry',()=>{
 const scene=new T.Scene(),traffic=createRiverTraffic(scene,map,true);
 for(const v of fleet){
  const p=vesselPose(v,0,0,0,blank());traffic.update(0,p.x,p.z,0,1);
  const wake=scene.getObjectByName(v.id+' ripple wake') as T.Mesh<T.BufferGeometry,T.ShaderMaterial>;
  assert.equal(wake.visible,!v.anchored,v.id);
  assert(wake.material.fragmentShader.includes('wakeFoam('));
  assert.equal(wake.material.uniforms.alpha.value>0,!v.anchored,v.id);
 }
 traffic.dispose();
});
test('wake quality uniform stays GLSL-safe and follows the actual displayed water mode',()=>{
 const scene=new T.Scene(),traffic=createRiverTraffic(scene,map),surface=getDisplayedWater(scene)!;
 const materials:T.ShaderMaterial[]=[];
 scene.traverse(object=>{if(object instanceof T.Mesh&&object.name.endsWith(' ripple wake'))materials.push(object.material as T.ShaderMaterial);});
 assert.equal(materials.length,fleet.length);
 for(const material of materials){
  // These are interpolation/storage qualifiers, never application identifiers.
  for(const match of (material.vertexShader+'\n'+material.fragmentShader).matchAll(/\buniform\s+\w+\s+([^;]+);/g))for(const declaration of match[1].split(',')){
   const name=declaration.trim().split(/[\s\[]/)[0];
   assert(!['flat','smooth','centroid','in','out','uniform','varying','attribute'].includes(name),'GLSL-reserved wake uniform '+name);
   assert(name in material.uniforms,'Unbound wake uniform '+name);
  }
  assert(material.uniforms.riverFlat);assert(!material.uniforms.flat);
  assert.match(material.vertexShader,/1\.-riverFlat/);
 }
 surface.setQuality('high');traffic.update(1,1000,1800,0,1);
 for(const material of materials)assert.equal(material.uniforms.riverFlat.value,0);
 surface.setQuality('smooth');traffic.update(2,1000,1800,0,1);
 for(const material of materials)assert.equal(material.uniforms.riverFlat.value,1);
 traffic.dispose();
});
