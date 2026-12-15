import assert from 'node:assert/strict';
import {Group,Scene} from 'three';
import {performance} from 'node:perf_hooks';
import {makeParkingBayScene} from './parkingBayScene.mjs';
import {test} from 'node:test';
import {buildCoastlinePatrol,patrolPose} from './coastlinePatrolRoute.mjs';
import {parkingBays,parkingPose,seedAutonomousFleet,seedIslandChryslers,islandTrafficPaths,insideIsland,ISLAND_TRAFFIC_TOTAL} from './autonomousRoadFleet.mjs';
import {AutonomousJetsonPatrol,preloadBridgePatrol} from './autonomousJetsonPatrol.ts';
import {traffic} from './roadFlow.mjs';
import {routes as buildRoadRoutes,patrolCircuit,sample} from './carRoutes.mjs';
import islandMap from '../../public/belle/map.json' with {type:'json'};
import street from '../../public/belle/street-details.json' with {type:'json'};

const island=[[-200,-100],[400,-100],[400,450],[-200,450]];
const ground={map:{island},height:()=>2,land:()=>true,obstructed:()=>false};
function road(name,x){
 const r={id:name,width:14,name,foot:false,bridge:false};
 const e={r};
 const p=Array.from({length:37},(_,i)=>({x,z:i*10,y:2.055,dx:0,dz:1,pitch:0,s:i*10,limit:9,e}));
 return {p,length:360,events:[],loop:false};
}
function square(){
 const out=[];
 for(let i=0;i<40;i++)out.push([-500+i*25,-500]);
 for(let i=0;i<40;i++)out.push([500,-500+i*25]);
 for(let i=0;i<40;i++)out.push([500-i*25,500]);
 for(let i=0;i<40;i++)out.push([-500,500-i*25]);
 return out;
}
test('coastline aerial circuit is closed, deterministic, and stays above terrain',()=>{
 const route=buildCoastlinePatrol(square());
 assert.ok(route&&route.nodes.length>8);
 const a=patrolPose(route,0,ground),b=patrolPose(route,route.length/route.speed,ground);
 assert.ok(Math.hypot(a.x-b.x,a.z-b.z)<.01);
 assert.ok(a.y>=65);assert.ok(b.y>=65);
 assert.ok(route.nodes.every(p=>Number.isFinite(p.x)&&Number.isFinite(p.z)));
});
test('real Jetson patrol uses Belle Isle, never the separate mainland shoreline',()=>{
 const scene=new Scene(),patrol=new AutonomousJetsonPatrol(scene,ground,islandMap);
 const info=patrol.diagnostics;
 assert.equal(info.enabled,true);
 assert.ok(info.routeLength>8000&&info.routeLength<15000,
  'actual island circuit, not the longer mainland shoreline');
 patrol.dispose();
});
test('shader preparation shares the patrol model and preserves its first visibility radius',async t=>{
 const scene=new Scene(),patrol=new AutonomousJetsonPatrol(scene,ground,islandMap);
 const root=new Group();root.visible=false;
 let resume;const pending=new Promise(resolve=>{resume=resolve;});
 const load=t.mock.method(patrol,'load',async()=>{
  await pending;patrol.aircraft={root,update(){},dispose(){root.removeFromParent();}};scene.add(root);
 });
 const a=preloadBridgePatrol(scene,0),b=preloadBridgePatrol(scene,0);
 assert.equal(load.mock.callCount(),1);
 resume();assert.deepEqual(await Promise.all([a,b]),[root,root]);
 patrol.update(0,100000,100000,true);
 const pose=patrol.diagnostics.pose;
 patrol.update(0,pose.x+750,pose.z,true);assert.equal(root.visible,false);
 patrol.update(0,pose.x+670,pose.z,true);assert.equal(root.visible,true);
 patrol.update(0,pose.x+750,pose.z,true);assert.equal(root.visible,true);
 patrol.dispose();assert.equal(root.parent,null);assert.equal(await preloadBridgePatrol(scene,0),undefined);
});
test('coastline Jetson has smooth distance-based flight around the real island',()=>{
 const course=buildCoastlinePatrol(islandMap.island);
 assert.ok(course&&course.length>8000);
 const duration=course.length/course.speed;
 let previous,smallest=Infinity,largest=0,outside=0,points=0;
 for(let t=0;t<=Math.floor(duration);t++){
  const pose=patrolPose(course,t,ground);
  assert.ok(Number.isFinite(pose.x)&&Number.isFinite(pose.z));
  assert.ok(pose.y>=60,'keep a generous altitude clear of coastal obstacles');
  if(previous){
   const move=Math.hypot(pose.x-previous.x,pose.z-previous.z);
   smallest=Math.min(smallest,move);largest=Math.max(largest,move);
  }
  if(!insideIsland(pose.x,pose.z,islandMap.island))outside++;
  previous=pose;points++;
 }
 assert.ok(smallest>8&&largest<=course.speed+0.1,
  'arc-length pacing prevents frame-to-frame speed surges');
 assert.equal(outside,0,'all sampled Jetson positions must stay inside Belle Isle');
 for(let i=0;i<course.nodes.length;i++){
  const a=course.nodes[i],b=course.nodes[(i+1)%course.nodes.length];
  assert.ok(insideIsland(a.x,a.z,islandMap.island),'patrol spline point must be inland');
  for(const fraction of [.25,.5,.75]){
   const x=a.x+(b.x-a.x)*fraction,z=a.z+(b.z-a.z)*fraction;
   assert.ok(insideIsland(x,z,islandMap.island),'patrol segment must stay inland');
  }
 }
 const first=patrolPose(course,0,ground),last=patrolPose(course,duration,ground);
 assert.ok(Math.hypot(first.x-last.x,first.z-last.z)<.001,'loop must close without teleporting');
});
test('parking bays exclude narrow roads, and shift cars into the paved curbside',()=>{
 const bays=parkingBays([road('Casino Way',10),road('Portage Way',50)],ground);
 assert.ok(bays.length>0);
 assert.ok(bays.every(b=>b.road==='Casino Way'));
 const q=bays[0].path.p[15],shifted=parkingPose({...q},bays[0],1,{});
 assert.equal(shifted.parked,true);
 assert.ok(Math.hypot(shifted.x-q.x,shifted.z-q.z)>=2.7);
 const approaching=parkingPose({...q},bays[0],.5,{},1);
 const departing=parkingPose({...q},bays[0],.5,{},-1);
 assert.ok(approaching.dx<-.04,'approach nose points toward the curb, not straight down the road');
 assert.ok(departing.dx>.04,'departure nose points back toward the moving lane');
 assert.ok(Math.abs(approaching.dz-departing.dz)<1e-10);
 assert.ok(Math.abs(shifted.dx-q.dx)<1e-10,'a finished parking maneuver ends aligned in its bay');
});
test('parking pull-offs never occupy mapped park paths or bicycle lanes',()=>{
 const track=road('Casino Way',10);
 track.p.forEach(p=>{p.e.r.cycleTrack=true;});
 assert.equal(parkingBays([track],ground).length,0,'cycle-track road cannot host a bay');
 const separate=road('Casino Way',10);
 const nearFootpath={...ground,map:{...ground.map,roads:[
  {name:'Park path',foot:true,width:3.6,points:[[4.65,0],[4.65,380]]}
 ]}};
 assert.equal(parkingBays([separate],nearFootpath).length,0,'walking corridor must remain unobstructed');
});
test('reserved parking areas batch asphalt and bay markings without cycle tracks',()=>{
 const scene=new Scene();
 const bays=parkingBays([road('Casino Way',10)],ground);
 assert.ok(bays.length>0);
 const parking=makeParkingBayScene(scene,ground);
 parking.ensure(bays[0]);
 assert.equal(parking.count,1);
 assert.equal(parking.group.children.length,2,'one asphalt draw and one marking draw');
 const draw=parking.group.children[0];
 assert.ok(draw.geometry.index.count>0);
 assert.ok(draw.geometry.attributes.position.count>2);
 parking.ensure(bays[0]);
 assert.equal(parking.group.children.length,2,'duplicate reservation must not duplicate draws');
 parking.dispose();
 assert.equal(scene.children.length,0);
});
test('batched startup parking is byte-for-byte identical to sequential parking meshes',()=>{
 const maps=[
  road('Casino Way',-80),road('Strand Drive',0),
  road('Vista Avenue',80),road('Loiter Way',160)
 ];
 const bays=parkingBays(maps,ground);
 assert.ok(bays.length>=5,'multiple real reserved-style bays required');
 const reserved=bays.slice(0,4),extra=bays[4];
 const sequentialScene=new Scene(),batchedScene=new Scene();
 const sequential=makeParkingBayScene(sequentialScene,ground);
 const batched=makeParkingBayScene(batchedScene,ground);
 const sameBytes=(a,b)=>{
  assert.equal(a.group.children.length,2);
  assert.equal(b.group.children.length,2);
  for(let i=0;i<2;i++){
   const left=a.group.children[i],right=b.group.children[i];
   assert.equal(left.name,right.name);
   assert.equal(left.castShadow,right.castShadow);
   assert.equal(left.receiveShadow,right.receiveShadow);
   assert.equal(left.material.type,right.material.type);
   assert.equal(left.material.color.getHex(),right.material.color.getHex());
   for(const prop of ['side','transparent','opacity','alphaTest','depthTest','depthWrite',
    'blending','toneMapped','polygonOffset','polygonOffsetFactor','polygonOffsetUnits',
    'roughness','metalness','wireframe','visible','colorWrite']){
    assert.equal(left.material[prop],right.material[prop],prop+' rendering must match exactly');
   }
   assert.deepEqual(left.matrix.elements,right.matrix.elements,'local object matrix is unchanged');
   assert.deepEqual(left.position.toArray(),right.position.toArray(),'mesh position is unchanged');
   assert.deepEqual(left.quaternion.toArray(),right.quaternion.toArray(),'mesh rotation is unchanged');
   assert.deepEqual(left.scale.toArray(),right.scale.toArray(),'mesh scale is unchanged');
   assert.deepEqual(a.group.matrix.elements,b.group.matrix.elements,'parking root matrix is unchanged');
   assert.equal(left.geometry.drawRange.start,right.geometry.drawRange.start);
   assert.equal(left.geometry.drawRange.count,right.geometry.drawRange.count);
   for(const name of ['position','normal']){
    const l=left.geometry.getAttribute(name),r=right.geometry.getAttribute(name);
    assert.equal(l.itemSize,r.itemSize);
    assert.equal(l.count,r.count);
    const bytes=value=>Buffer.from(value.array.buffer,value.array.byteOffset,value.array.byteLength);
    assert.ok(bytes(l).equals(bytes(r)),name+' must have exactly identical IEEE-754 vertex bytes');
   }
   const li=left.geometry.index,ri=right.geometry.index;
   assert.equal(li.count,ri.count);
   assert.ok(Buffer.from(li.array.buffer,li.array.byteOffset,li.array.byteLength)
    .equals(Buffer.from(ri.array.buffer,ri.array.byteOffset,ri.array.byteLength)),
    'index order and triangle winding must be byte-identical');
  }
 };
 try{
  for(const bay of reserved)sequential.ensure(bay);
  batched.ensureMany([...reserved,reserved[0],null,undefined]);
  assert.equal(sequential.count,4);
  assert.equal(batched.count,4);
  assert.equal(sequential.rebuildCount,4);
  assert.equal(batched.rebuildCount,1,'startup batches known bays into one pair of mesh builds');
  sameBytes(sequential,batched);
  // A dynamic reservation later must retain original ensure() behavior.
  sequential.ensure(extra);batched.ensure(extra);
  assert.equal(sequential.rebuildCount,5);
  assert.equal(batched.rebuildCount,2);
  sameBytes(sequential,batched);
  batched.ensureMany([extra,reserved[1]]);
  assert.equal(batched.rebuildCount,2,'duplicate reservations must not upload or rebuild');
 }finally{
  sequential.dispose();batched.dispose();
  assert.equal(sequentialScene.children.length,0);
  assert.equal(batchedScene.children.length,0);
 }
});

test('measured startup batch geometry work beats identical sequential output',()=>{
 const roads=[road('Casino Way',-80),road('Strand Drive',0),road('Vista Avenue',80),road('Loiter Way',160)];
 const reservations=parkingBays(roads,ground).slice(0,4);
 assert.equal(reservations.length,4);
 const result={sequential:[],batched:[]};
 function measure(mode){
  const scene=new Scene(),instance=makeParkingBayScene(scene,ground);
  const started=performance.now();
  if(mode==='batched')instance.ensureMany(reservations);
  else for(const bay of reservations)instance.ensure(bay);
  const elapsed=performance.now()-started;
  assert.equal(instance.count,reservations.length);
  assert.equal(instance.group.children.length,2);
  assert.equal(instance.rebuildCount,mode==='batched'?1:4);
  instance.dispose();
  return elapsed;
 }
 for(let i=0;i<20;i++){measure('sequential');measure('batched');}
 for(let i=0;i<75;i++){
  // Alternate order on successive rounds to balance JIT and GC effects.
  for(const mode of i%2?['batched','sequential']:['sequential','batched'])
   result[mode].push(measure(mode));
 }
 const median=values=>[...values].sort((a,b)=>a-b)[Math.floor(values.length/2)];
 const sequential=median(result.sequential),batched=median(result.batched);
 const improvement=1-batched/sequential;
 console.log('LOSSLESS_PARKING_STARTUP_BENCH='+JSON.stringify({
  reservations:reservations.length,samplesPerMode:75,
  sequentialMedianMs:Math.round(sequential*1000)/1000,
  batchedMedianMs:Math.round(batched*1000)/1000,
  timeImprovementPercent:Math.round(improvement*1000)/10,
  rebuildsBefore:4,rebuildsAfter:1,drawMeshesBefore:2,drawMeshesAfter:2
 }));
 assert.ok(improvement>=.15,'reject negligible optimization: measured median startup build must improve by >=15%');
});

test('the silver Cadillac joins Chrysler traffic and automatically enters and leaves parking',()=>{
 const routes=[road('Casino Way',0),road('Strand Drive',250)];
 const mainland=road('East Jefferson Avenue',700);
 const fleet=traffic([...routes,mainland],ground,ground.map);
 assert.deepEqual(fleet.vehicles.map(v=>v.kind),['cadillac','chrysler-black']);
 assert.equal(fleet.diagnostics().chryslers,1);
 assert.equal(fleet.diagnostics().patrols,0,'no substitute patrols on a map without a safe circuit');
 assert.equal(fleet.diagnostics().cadillacs,1);
 assert.equal(fleet.diagnostics().islandOnly,true);
 assert.ok(fleet.vehicles.every(v=>v.path!==mainland));
 assert.deepEqual(fleet.vehicles.filter(v=>v.featured).map(v=>v.kind),['cadillac']);
 assert.ok(fleet.vehicles.every(v=>v.kind!=='hydraulic-cadillac'));
 assert.ok(fleet.vehicles.some(v=>v.kind.startsWith('chrysler')));
 const seen=new Set();
 let observedParkingSteer=false;
 for(let n=0;n<1800;n++){
  fleet.step(1/30,n/30,[],[{x:-5000,z:-5000}]);
  for(const v of fleet.vehicles){
   assert.ok(Number.isFinite(v.pose.x)&&Number.isFinite(v.pose.z));
   if(v.featured){
    seen.add(v.mode);
    if(v.mode==='approach'&&Math.abs(v.pose.dx)>.04)observedParkingSteer=true;
   }
  }
 }
 assert.ok(observedParkingSteer,'The silver Cadillac visibly steers into parking rather than sliding sideways');
 assert.ok(seen.has('parked'),'at least one featured car completes a parking maneuver');
 assert.ok(seen.has('predepart'),'the car prepares to close up before rejoining traffic');
});
test('mainland and bridge approaches never produce ambient island traffic',()=>{
 const offIsland=road('East Jefferson Avenue',700),onIsland=road('Casino Way',10);
 assert.deepEqual(islandTrafficPaths([offIsland,onIsland],island),[onIsland]);
 assert.deepEqual(islandTrafficPaths([offIsland],island),[]);
});
test('Chrysler traffic seeds keep a safe gap from the silver Cadillac',()=>{
 const vehicles=[];
 const paths=[road('Casino Way',0),road('Strand Drive',250)];
 const result=seedAutonomousFleet(paths,vehicles,ground);
 assert.equal(result.featured,1);
 assert.equal(seedIslandChryslers(paths,vehicles),1);
 const [cadillac,...chryslers]=vehicles;
 assert.ok(chryslers.every(v=>Math.hypot(cadillac.pose.x-v.pose.x,cadillac.pose.z-v.pose.z)>=23));
});

test('indexed shoreline matches the full crossing test at patrol points, vertices and row boundaries',()=>{
 const outline=islandMap.island.map(p=>p.slice());
 const points=patrolCircuit(islandMap,street,()=>2).p.slice();
 const low=Math.min(...outline.map(p=>p[1])),high=Math.max(...outline.map(p=>p[1]));
 for(const [x,z] of outline)for(const delta of [-1e-8,0,1e-8])points.push({x:x+delta,z});
 for(let i=0;i<=128;i++)for(const delta of [-1e-8,0,1e-8]){
  const z=low+(high-low)*i/128+delta;
  for(const x of [100,900,1700,2750,3600])points.push({x,z});
 }
 const paths=points.map(p=>({length:200,p:[p,p,p]}));
 const expected=paths.filter(({p:[p]})=>insideIsland(p.x,p.z,outline));
 assert.deepEqual(islandTrafficPaths(paths,outline),expected);
 assert.ok(expected.length&&expected.length<paths.length);
 for(const p of outline)p[1]+=10000;
 assert.deepEqual(islandTrafficPaths(paths,outline),[]);
});

function islandFleet(){
 const mapGround={...ground,map:islandMap};
 const routed=buildRoadRoutes(islandMap,[],street,[],()=>2);
 return traffic(routed,mapGround,islandMap,patrolCircuit(islandMap,street,()=>2));
}
test('actual island traffic keeps two civilians and two distinct DPD units',()=>{
 const sim=islandFleet();
 assert.equal(sim.vehicles.length,4);
 assert.equal(sim.vehicles.length,ISLAND_TRAFFIC_TOTAL);
 assert.equal(sim.diagnostics().islandOnly,true);
 assert.equal(sim.diagnostics().chryslers,1);
 assert.equal(sim.diagnostics().patrols,2);
 assert.deepEqual(sim.vehicles.map(v=>v.kind),['cadillac','chrysler-black','dpd-utility','dpd-charger']);
 const featured=sim.vehicles.filter(v=>v.featured);
 assert.deepEqual(featured.map(v=>v.kind),['cadillac']);
 assert.ok(featured[0].parkBay,'the silver Cadillac retains a valid parking bay');
 for(const v of sim.vehicles){
  assert.ok(islandTrafficPaths([v.path],islandMap.island).includes(v.path));
  assert.ok(!/Jefferson|Grand Boulevard/.test(v.pose.road),'not on mainland');
 }
});

test('the black 300 keeps cruising past the fountain with a player watching across lap boundaries',()=>{
 const sim=islandFleet(),car=sim.vehicles.find(v=>v.kind==='chrysler-black');
 const fountain=islandMap.landmarks.find(l=>l.name==='James Scott Memorial Fountain');
 const player={x:fountain.x,z:fountain.z,y:2};
 let laps=0;
 for(let step=0;step<3600;step++){
  const {x,z}=car.pose,previous=car.s;
  sim.step(1/30,step/30,[player],[player]);
  assert.equal(car.pose.road,'Fountain Drive');
  assert.ok(Math.hypot(car.pose.x-player.x,car.pose.z-player.z)<300);
  assert.ok(Math.hypot(car.pose.x-x,car.pose.z-z)<.35,'no jumps at the seam');
  if(car.s<previous){laps++;assert.ok(car.speed>0);}
 }
 assert.ok(laps>=2,'an onlooker must not strand the Chrysler at the route seam');
});

test('the 300 yields to a driver on Fountain Drive and resumes when they move',()=>{
 const sim=islandFleet(),car=sim.vehicles.find(v=>v.kind==='chrysler-black');
 const driver=sample(car.path,car.s+15);
 for(let n=0;n<210;n++)sim.step(1/30,n/30,[driver],[driver]);
 assert.equal(car.speed,0);
 assert.ok(car.brake&&car.spin>0&&Math.hypot(car.pose.x-driver.x,car.pose.z-driver.z)>=7.95);
 for(let n=210;n<360;n++)sim.step(1/30,n/30,[],[driver]);
 assert.ok(car.speed>3&&car.spin>15);
});

test('both DPD units finish a full lap without parking, teleporting or leaving Belle Isle',()=>{
 const sim=islandFleet(),units=sim.vehicles.filter(v=>v.patrol);
 assert.equal(units.length,2);
 const visited=units.map(()=>new Set());
 const observers=[units[0].path.p[0]];
 for(let n=0;n<33000;n++){
  const previous=units.map(v=>[v.pose.x,v.pose.z]);
  sim.step(1/30,n/30,[],observers);
  for(const [i,v] of units.entries()){
   visited[i].add(v.pose.road);
   assert.equal(v.mode,'driving');
   assert.equal(v.parkBay,undefined);
   assert.ok(Math.hypot(v.pose.x-previous[i][0],v.pose.z-previous[i][1])<.35);
   if(n%30===0)assert.ok(insideIsland(v.pose.x,v.pose.z,islandMap.island));
  }
 }
 for(const [i,v] of units.entries()){
  assert.ok(v.path.loop&&v.spin>v.path.length&&v.path.length>8600);
  assert.deepEqual([...visited[i]].sort(),['Lakeside Drive','Riverbank Road','Strand Drive','Sunset Drive']);
 }
});

test('police yield to a player in their lane and resume when it clears',()=>{
 const sim=islandFleet(),units=sim.vehicles.filter(v=>v.patrol);
 assert.equal(units.length,2);
 const players=units.map(v=>sample(v.path,v.s+18));
 for(let n=0;n<240;n++)sim.step(1/30,n/30,players);
 for(const [i,v] of units.entries()){
  assert.equal(v.speed,0);
  assert.ok(v.brake&&v.spin>8&&v.spin<11);
  assert.ok(Math.hypot(v.pose.x-players[i].x,v.pose.z-players[i].z)>=7.95);
 }
 for(let n=240;n<390;n++)sim.step(1/30,n/30);
 assert.ok(units.every(v=>v.speed>3&&v.spin>18));
});
