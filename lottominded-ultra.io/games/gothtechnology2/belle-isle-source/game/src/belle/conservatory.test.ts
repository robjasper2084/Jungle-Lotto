import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {ENCLOSED_SHELTERS} from './referenceSites.ts';
import {ParkTerrain,type ParkMap} from './terrain.ts';
import {HoverController} from './hoverController.ts';
import {hoverProfileForVehicle} from './hoverThrustProfile.ts';
import {isJetson} from './vehicles/jetsonFootprint.ts';
import {aquariumWorld} from './aquarium.ts';
import {greenhouseWorld,greenhouseInside,greenhouseRoom,greenhouseBlocked} from './conservatory.ts';
import {POND_GATE as gate,POND_GATE_POSTS,POND_GATE_PANELS} from './pondGatePlan.ts';
import {repairPondGate,legacyPondFenceIndices,LEGACY_POND_IRON,REPAIRED_POND_IRON} from './pondGateVisual.ts';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
const map=JSON.parse(fs.readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8')) as ParkMap,c=map.conservatory!,terrain=new ParkTerrain(map);
test('flight sweeps clear the lower glasshouses and still hit both roofs on descent',()=>{
 const down={x:0,y:-1,z:0};
 for(const [point,roof] of [[greenhouseWorld(c,0,0),28],[greenhouseWorld(c,0,-20),10],
   [greenhouseWorld(c,16,0),10],[aquariumWorld(map.aquarium!,0,0),13.6]] as const){
  const hit=terrain.raycastFlight({...point,y:35},down,35,1.02);
  assert.ok(hit!==null&&Math.abs(35-hit-roof)<.2,'roof near '+roof+' at '+JSON.stringify(point));
 }
 for(const v of [-32,-20,20,35]){
  const origin=greenhouseWorld(c,-12,v);
  assert.equal(terrain.raycastFlight({...origin,y:12},{x:Math.cos(c.yaw),y:0,z:-Math.sin(c.yaw)},24,2.8),null);
 }
});
test('Jetson clears the eaves when launching from the road between the two landmarks',()=>{
 const start={x:1356.595,z:1177.497,heading:-3.047};
 const sim=new HoverController(terrain,start,undefined,'jetson');
 assert.ok(sim.canPlaceJetson(start));
 for(let frame=0;frame<180;frame++){
  sim.advance(1/30,{throttle:0,steer:0,lift:1,brake:false,boost:false});
  assert.ok(!sim.collision,'obstruction at '+sim.pose.y);
 }
 assert.ok(sim.pose.y>28);
});
for(const vehicle of ['hoverbike','jetson','jetson:maverick']){
 test(vehicle+' flies across the Palm House, Show House and Aquarium without braking',()=>{
  const start=greenhouseWorld(c,-24,0),end=greenhouseWorld(c,50,0);
  const heading=Math.atan2(end.x-start.x,end.z-start.z);
  const sim=new HoverController(terrain,{...start,heading},undefined,hoverProfileForVehicle(vehicle,true),isJetson(vehicle));
  assert.ok(sim.startFlight({...start,heading,y:terrain.height(start.x,start.z)+28}));
  const input={throttle:1,steer:0,lift:0,brake:false,boost:true,reducedMotion:true};
  for(let frame=0;frame<180;frame++){
   const p=sim.advance(1/30,input);
   assert.ok(!sim.collision&&!sim.hazard,'unexpected contact or warning at '+p.x+', '+p.y+', '+p.z);
   if(p.x>=end.x)return;
  }
  assert.fail('did not clear both buildings');
 });
}
test('greenhouse main entrance is open in both directions; adjacent glass blocks',()=>{
 for(const [u,v,du,dv,want] of [[-24,0,1,0,false],[-9,0,-1,0,false],[-24,3,1,0,true]] as const){
  const p=greenhouseWorld(c,u,v),q=greenhouseWorld(c,u+du,v+dv);
  const hit=terrain.raycastObstacle({...p,y:3},{x:q.x-p.x,y:0,z:q.z-p.z},15,.35);
  assert.equal(hit!==null,want,`${u},${v} entrance clearance`);
 }
});
test('five connected plant houses have clear walking approaches',()=>{
 const routes=[ [[-24,0],[0,0],[18,0]], [[0,0],[0,-20],[0,-30]], [[0,0],[0,20],[3.5,21],[3.5,27.7],[0,28.5],[0,34]] ];
 for(const route of routes)for(let j=1;j<route.length;j++){
  const a=greenhouseWorld(c,...route[j-1] as [number,number]),b=greenhouseWorld(c,...route[j] as [number,number]);
  const length=Math.hypot(b.x-a.x,b.z-a.z),d={x:(b.x-a.x)/length,y:0,z:(b.z-a.z)/length};
  assert.equal(terrain.raycastObstacle({...a,y:3},d,length,.32),null,`blocked aisle ${route[j-1]} -> ${route[j]}`);
 }
 for(const r of c.rooms){const p=greenhouseWorld(c,...r.point as [number,number]);assert(greenhouseInside(c,p.x,p.z));assert.equal(greenhouseRoom(c,p.x,p.z),r.name);assert(!terrain.obstructed(p.x,p.z,.32),r.name+" must be outside adjacent building footprints");}
});
test('plant beds block riding; unrelated buildings keep solid collision',()=>{
 const bed=c.beds[0],p=greenhouseWorld(c,bed.u,bed.v);assert(terrain.obstructed(p.x,p.z,.1));
 const enterable=new Set(['264321737',c.id,map.aquarium?.id,...(map.dossin?.ids||[])]);assert.equal(terrain.boxes.length,map.buildings.filter(b=>!enterable.has(b.id)&&(!map.facilities?.sites.some(s=>s.id===b.id&&s.kind==='shelter')||ENCLOSED_SHELTERS.has(b.id))).length);
 const outside=greenhouseWorld(c,-27,0);assert(!greenhouseInside(c,outside.x,outside.z));
});
test('monuments are uniquely identified and have matching guide entries',()=>{
 assert.equal(map.monuments!.length,22);assert.equal(new Set(map.monuments!.map(m=>m.id)).size,22);
 for(const m of map.monuments!){assert.equal(map.landmarks.filter(l=>l.id===m.id).length,1);assert(m.reference?.startsWith('https://'));assert(Number.isFinite(m.x)&&Number.isFinite(m.z));}
 const ring=map.monuments!.find(m=>m.model==='one_world')!;assert(!terrain.obstructed(ring.x,ring.z,.2),'gateway center must remain open');
 const f=map.monuments!.find(m=>m.model==='scott_fountain')!;assert(terrain.obstructed(f.x,f.z));
});

test('closed pond-side gate and posts block while the original mapped east through-path remains passable',()=>{
 const rail=greenhouseWorld(c,20.7,24);assert(terrain.obstructed(rail.x,rail.z,.25));
 for(let v=18;v<38;v+=.25){const p=greenhouseWorld(c,23,v);assert(!terrain.obstructed(p.x,p.z,.32),'east pond path at '+v);}
 for(let u=22;u<=24;u+=.25){const p=greenhouseWorld(c,u,34);assert(!terrain.obstructed(p.x,p.z,.32),'unchanged through-path at '+u);}
});

test('single closed gate shares the rendered post and leaf envelope, grade and clear path',()=>{
 const leaves=POND_GATE_PANELS.filter(p=>p.leaf);assert.equal(leaves.length,1);
 const leaf=leaves[0];assert.equal(leaf.a,gate.hinge+gate.postWidth/2+gate.leafGap);
 assert.equal(leaf.b,gate.latch-gate.postWidth/2-gate.leafGap);
 assert.equal(new Set(POND_GATE_POSTS).size,POND_GATE_POSTS.length);
 for(const v of [...POND_GATE_POSTS,(gate.hinge+gate.latch)/2]){
  const w=greenhouseWorld(c,gate.u,v);
  assert.equal(terrain.height(w.x,w.z),gate.base);
  assert(terrain.land(w.x,w.z));
  assert(terrain.obstructed(w.x,w.z,.32));
  assert(greenhouseBlocked(c,w.x,w.z,.1,gate.base+.8));
  assert(!greenhouseBlocked(c,w.x,w.z,.1,gate.base+gate.postHeight+.5));
 }
 const middle=(gate.hinge+gate.latch)/2,start=greenhouseWorld(c,23,middle),end=greenhouseWorld(c,gate.u,middle);
 const len=Math.hypot(end.x-start.x,end.z-start.z);
 assert.notEqual(terrain.raycastObstacle({...start,y:gate.base+.85},{x:(end.x-start.x)/len,y:0,z:(end.z-start.z)/len},len,.25),null);
 const path=map.roads.find(r=>r.id==='762687973')!;
 for(let i=1;i<path.points.length;i++){
  const a=path.points[i-1],b=path.points[i],length=Math.hypot(b[0]-a[0],b[1]-a[1]),n=Math.ceil(length/.25);
  for(let j=0;j<=n;j++){
   const x=a[0]+(b[0]-a[0])*j/n,z=a[1]+(b[1]-a[1])*j/n;
   // The original building entrance lies at the start of this path;
   // retain the existing clear east pond route test, not unrelated walls.
   for(const v of POND_GATE_POSTS){const q=greenhouseWorld(c,gate.u,v);assert(Math.hypot(x-q.x,z-q.z)>path.width/2+gate.capWidth/2);}
  }
 }
});

test('actual shipped black iron batch is repaired once; unrelated geometry and retained source triangles remain intact',async()=>{
 const bytes=fs.readFileSync(new URL('../../public/belle/landmarks.glb',import.meta.url));
 const loader=new GLTFLoader();loader.register(()=>({name:'structural-image-skip',loadTexture:()=>Promise.resolve(new T.Texture())}));
 const {scene}=await loader.parseAsync(Uint8Array.from(bytes).buffer,'');
 scene.updateMatrixWorld(true);
 const legacy=scene.getObjectByName(LEGACY_POND_IRON);assert(legacy instanceof T.Mesh);
 const original=legacy.geometry,index=original.index;assert(index);
 const before=new Map<T.Mesh,T.BufferGeometry>();scene.traverse(o=>{if(o instanceof T.Mesh&&o!==legacy)before.set(o,o.geometry);});
 const partition=legacyPondFenceIndices(legacy,c);
 assert(partition.remove.length>=36);assert.equal(partition.remove.length+partition.keep.length,index.count);
 const repaired=repairPondGate(scene,c);assert(repaired);
 assert.equal(repaired.removedTriangles,partition.remove.length/3);
 assert.equal(repaired.retainedTriangles,partition.keep.length/3);
 assert.deepEqual(Array.from(legacy.geometry.index!.array),partition.keep);
 for(const name of Object.keys(original.attributes))assert.deepEqual(legacy.geometry.getAttribute(name).array,original.getAttribute(name).array);
 assert.equal(legacyPondFenceIndices(legacy,c).remove.length,0);
 for(const [mesh,geometry] of before)assert.equal(mesh.geometry,geometry);
 const replacement=repaired.replacement;assert.equal(replacement.material,legacy.material);
 assert.equal(repairPondGate(scene,c),null);
 let count=0;scene.traverse(o=>{if(o.name===REPAIRED_POND_IRON)count++;});assert.equal(count,1);
 const bounds=new T.Box3().setFromObject(replacement);assert(Math.abs(bounds.min.y-(gate.base-.025))<1e-4);
 assert(Math.abs(bounds.max.y-(gate.base+gate.postHeight))<1e-4);
 const middle=(gate.hinge+gate.latch)/2,a=greenhouseWorld(c,23,middle),b=greenhouseWorld(c,gate.u,middle);
 const direction=new T.Vector3(b.x-a.x,0,b.z-a.z).normalize();
 const ray=new T.Raycaster(new T.Vector3(a.x,gate.base+gate.topRail,a.z),direction,0,4);
 assert(ray.intersectObject(replacement,false).length>0,'closed gate has a rendered rail on the collision line');
 console.log('Koi pond gate source receipt',JSON.stringify({removedTriangles:repaired.removedTriangles,retainedTriangles:repaired.retainedTriangles,gateTriangles:replacement.geometry.index!.count/3,closedLeaves:1,bounds:{min:bounds.min.toArray(),max:bounds.max.toArray()}}));
});
