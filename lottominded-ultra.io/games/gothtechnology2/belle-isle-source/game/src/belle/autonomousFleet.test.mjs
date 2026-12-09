import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {reviewedAutonomousWorldSource} from './autonomousWorldSourceProjection.test-support.ts';
import {Scene,Group} from 'three';
import {performance} from 'node:perf_hooks';
import {makeParkingBayScene} from './parkingBayScene.mjs';
import {test} from 'node:test';
import {buildCoastlinePatrol,patrolPose} from './coastlinePatrolRoute.mjs';
import {parkingBays,parkingPose,seedAutonomousFleet,islandTrafficPaths,insideIsland,ISLAND_TRAFFIC_TOTAL} from './autonomousRoadFleet.mjs';
import {AutonomousJetsonPatrol,withPreparedAutonomousJetson} from './autonomousJetsonPatrol.ts';
import {traffic} from './roadFlow.mjs';
import {routes as buildRoadRoutes} from './carRoutes.mjs';
import islandMap from '../../public/belle/map.json' with {type:'json'};

test('integrated traffic retains the exact original reviewed wildlife and collision world authority',()=>{
 const world=readFileSync('src/belle/world.ts');
 const blob=bytes=>createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
 assert.equal(blob(world),'a8c6b8b3d7f7527ac30e01cb98847b61b388ae98',
  'preserve the final integrated autonomous world verbatim');
 const reviewed=reviewedAutonomousWorldSource('src/belle/world.ts',world);
 assert.equal(blob(reviewed),'17a528e1bafc7180e0bd7d14f1b4548e2a41b9f4',
  'recover the original reviewed world authority exactly');
 assert.notDeepEqual(reviewed,world,'autonomous traffic remains integrated');
});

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

test('two Cadillacs join Chrysler traffic and automatically enter/leave parking',()=>{
 const routes=[road('Casino Way',0),road('Strand Drive',250)];
 const mainland=road('East Jefferson Avenue',700);
 const fleet=traffic([...routes,mainland],ground,ground.map);
 assert.equal(fleet.vehicles.length,ISLAND_TRAFFIC_TOTAL);
 assert.equal(fleet.diagnostics().chryslers,8);
 assert.equal(fleet.diagnostics().cadillacs,2);
 assert.equal(fleet.diagnostics().islandOnly,true);
 assert.ok(fleet.vehicles.every(v=>v.path!==mainland));
 assert.equal(fleet.vehicles.filter(v=>v.featured).length,2);
 assert.deepEqual(new Set(fleet.vehicles.filter(v=>v.featured).map(v=>v.kind)),
  new Set(['cadillac','hydraulic-cadillac']));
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
 assert.ok(observedParkingSteer,'Cadillacs visibly steer into parking rather than sliding sideways');
 assert.ok(seen.has('parked'),'at least one featured car completes a parking maneuver');
 assert.ok(seen.has('predepart'),'the car prepares to close up before rejoining traffic');
});
test('mainland and bridge approaches never produce ambient island traffic',()=>{
 const offIsland=road('East Jefferson Avenue',700),onIsland=road('Casino Way',10);
 assert.deepEqual(islandTrafficPaths([offIsland,onIsland],island),[onIsland]);
 assert.deepEqual(islandTrafficPaths([offIsland],island),[]);
});
test('new Cadillac seeds have a safe initial gap',()=>{
 const vehicles=[];
 const result=seedAutonomousFleet([road('Casino Way',0),road('Strand Drive',250)],vehicles,ground);
 assert.equal(result.featured,2);
 assert.ok(Math.hypot(vehicles[0].pose.x-vehicles[1].pose.x,
  vehicles[0].pose.z-vehicles[1].pose.z)>12);
});

test('actual Belle Isle road map supports ten island-only ambient cars with two parking Cadillacs',()=>{
 const mapGround={...ground,map:islandMap};
 const routed=buildRoadRoutes(islandMap,[],{signs:[],crossings:[]},[],()=>2);
 const sim=traffic(routed,mapGround,islandMap);
 assert.equal(sim.vehicles.length,10,'exactly two Cadillacs and eight Chrysler 300s');
 assert.equal(sim.diagnostics().islandOnly,true);
 assert.equal(sim.diagnostics().chryslers,8);
 const featured=sim.vehicles.filter(v=>v.featured);
 assert.equal(featured.length,2);
 assert.equal(featured.filter(v=>v.parkBay).length,2,
  'mapped wide paved roads should supply separate valid Cadillac parking bays');
 for(const v of sim.vehicles){
  assert.ok(islandTrafficPaths([v.path],islandMap.island).includes(v.path));
  assert.ok(!/Jefferson|Grand Boulevard/.test(v.pose.road),'not on mainland');
 }
});

test('authored Jetson and pilot warmup shares one original load and restores the patrol on success and rejection',async()=>{
 const scene=new Scene(),root=new Group(),pilot=new Group();root.add(pilot);
 root.position.set(7,8,9);root.rotation.set(.1,.2,.3);root.visible=false;
 const position=root.position.toArray(),rotation=root.rotation.toArray();
 let loads=0,disposed=0,views=0,insideView=false;
 const patrol=new AutonomousJetsonPatrol(scene,ground,islandMap,async()=>{
  loads++;
  return {root,rider:pilot,firstPerson(value){assert.equal(value,false);},dispose(){disposed++;root.removeFromParent();}};
 });
 try{
  const first=withPreparedAutonomousJetson(scene,11,2,22,0,async()=>{
   views++;insideView=true;assert.equal(root.parent,scene);assert.equal(root.visible,true);
   assert.deepEqual(root.position.toArray(),[11,4.5,37]);assert.equal(pilot.parent,root);
   await Promise.resolve();assert.equal(insideView,true);insideView=false;
  });
  const second=withPreparedAutonomousJetson(scene,20,3,30,0,async()=>{
   views++;assert.equal(insideView,false);assert.equal(root.visible,true);
   throw Error('fixture draw failure');
  });
  await Promise.all([first,assert.rejects(second,/fixture draw failure/)]);
  assert.equal(loads,1);assert.equal(views,2);assert.deepEqual(root.position.toArray(),position);
  assert.deepEqual(root.rotation.toArray(),rotation);assert.equal(root.visible,false);
  assert.equal(patrol.diagnostics.pose,null,'preparation must not advance the patrol');
  assert.equal(patrol.diagnostics.oneAircraft,true);assert.equal(patrol.diagnostics.loading,false);
 }finally{patrol.dispose();}
 assert.equal(disposed,1);assert.equal(root.parent,null);
});
