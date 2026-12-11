import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import * as T from 'three';
import {swimFish,createTrainingFishEnvironment,type Shoal,type TrainingFishBounds,type TrainingFishVessel,type SwimFishEnvironment} from './swimFish.ts';
import {applyNativeFishResponse} from './nativeFishEnvironment.ts';

const {SEABREACHER_TRAINING_BASIN:B,createTrainingBasin}=createRequire(import.meta.url)('./seabreacherZTrainingBasin.mjs') as {SEABREACHER_TRAINING_BASIN:TrainingFishBounds;createTrainingBasin:()=>{surface:(x:number,z:number,time:number)=>{height:number}|undefined}};
const sites:Shoal[]=[{x:2,z:-7,y:-4,kind:2,seed:3},{x:-2,z:13,y:-3,kind:1,seed:1},{x:3,z:20,y:-6,kind:3,seed:5},{x:-3,z:5,y:-9,kind:0,seed:6}];
const vessel=(overrides:Partial<TrainingFishVessel>={}):TrainingFishVessel=>({pose:{x:2,z:0,heading:0,depth:4},speed:6,alt:0,heave:.1,...overrides});
const meshes=(scene:T.Scene)=>scene.children as T.InstancedMesh[];
function snapshot(scene:T.Scene){return meshes(scene).map(m=>({name:m.name,count:m.count,visible:m.visible,version:m.instanceMatrix.version,bounds:m.boundingSphere?.clone(),matrices:Buffer.from(m.instanceMatrix.array.buffer,m.instanceMatrix.array.byteOffset,m.instanceMatrix.array.byteLength).toString('hex')}));}
function release(scene:T.Scene){const materials=new Set<T.Material>();for(const mesh of meshes(scene)){mesh.geometry.dispose();mesh.dispose();for(const material of Array.isArray(mesh.material)?mesh.material:[mesh.material])materials.add(material);}for(const material of materials)material.dispose();scene.clear();}

test('fixed sites with a zero field preserve original swimming matrices, visibility and upload cadence',()=>{
 let surfaceReads=0;const a=new T.Scene(),b=new T.Scene(),plain=swimFish(a),environment:SwimFishEnvironment={sites,waterY:0,depth:B.floorDepth,wakes:()=>[],sampleCurrent(_x,_z,_y,_t,out){out.x=out.z=0;},surfaceHeight(){surfaceReads++;return 0;}},responsive=swimFish(b,environment);
 for(const t of [0,1/120,1/60,1/15,.2,.3,.3,.3,1,.25,.25,2]){plain(t,sites);responsive(t,sites);assert.deepEqual(snapshot(b),snapshot(a));}
 for(const t of [2,2,3]){plain(t,[]);responsive(t,[]);assert.deepEqual(snapshot(b),snapshot(a));}
 plain(4,sites);responsive(4,sites);assert.deepEqual(snapshot(b),snapshot(a));assert.equal(surfaceReads,0,'inactive response adds no surface samples');release(a);release(b);
});

test('training wakes reuse actual craft pose, depth and speed and stop outside moving water',()=>{
 const water=createTrainingBasin(),adapter=createTrainingFishEnvironment(B,sites,(x,z,t)=>water.surface(x,z,t)?.height??0),source=adapter.environment.wakes!(0);
 assert.equal(source.length,0);assert(sites.every(site=>adapter.environment.allowsResponse!(site)));
 adapter.update(vessel());assert.equal(source.length,1);const wake=source[0];assert.equal(wake.x,2);assert.equal(wake.z,0);assert.equal(wake.dx,0);assert.equal(wake.dz,1);assert.equal(wake.waterY,0);assert.equal(wake.y,-3.9);assert.equal(wake.power,1);
 adapter.update(vessel({pose:{x:-4,z:9,heading:Math.PI/2,depth:8},speed:-3}));assert.equal(source[0],wake);assert.equal(wake.x,-4);assert.equal(wake.z,9);assert.equal(wake.y,-7.9);assert.equal(wake.dx,-1);assert.equal(wake.power,.5);
 for(const invalid of [vessel({alt:2}),vessel({speed:0}),vessel({speed:Infinity}),vessel({pose:{x:31,z:0,heading:0,depth:4}}),vessel({pose:{x:0,z:0,heading:0,depth:-1}})]){adapter.update(invalid);assert.equal(source.length,0);}
 adapter.update(vessel());assert.equal(source[0],wake,'reentry reuses the same bounded source');
});

test('reactive training fish keep all existing draws and remain inside the certified basin envelopes',()=>{
 const water=createTrainingBasin(),adapter=createTrainingFishEnvironment(B,sites,(x,z,t)=>water.surface(x,z,t)?.height??0),scene=new T.Scene(),baseline=new T.Scene(),update=swimFish(scene,adapter.environment),original=swimFish(baseline);
 update(0,sites);original(0,sites);let differed=false;
 for(let i=1;i<=80;i++){
  const time=adapter.advance(1/40,vessel());update(time,sites);original(time,sites);
  for(let kind=0;kind<4;kind++){
   const mesh=meshes(scene)[kind],old=meshes(baseline)[kind],site=sites.find(s=>s.kind===kind)!;
   assert.equal(mesh.count,old.count);assert.equal(mesh.visible,old.visible);assert.equal(mesh.instanceMatrix.version,old.instanceMatrix.version);
   const values=mesh.instanceMatrix.array;
   for(let j=0;j<mesh.count;j++){
    const at=j*16,x=values[at+12],y=values[at+13],z=values[at+14],scale=Math.hypot(values[at],values[at+1],values[at+2]),body=.8*scale;
    assert(Math.hypot(x-site.x,z-site.z)<=2.22+1e-6);assert(Math.abs(x)+body<B.halfWidth);assert(Math.abs(z)+body<B.halfLength);assert(y-body> -B.floorDepth);assert(y+body<(water.surface(x,z,time)?.height??0));
    const obstacle=B.habitatBounds;assert(x+body<obstacle.minX||x-body>obstacle.maxX||z+body<obstacle.minZ||z-body>obstacle.maxZ||y+body< -obstacle.maxDepth||y-body> -obstacle.minDepth);
   }
   if(!Buffer.from(values.buffer).equals(Buffer.from(old.instanceMatrix.array.buffer)))differed=true;
  }
 }
 assert(differed,'an actual nearby submerged craft changes swimming poses');assert.equal(meshes(scene).reduce((n,m)=>n+m.count,0),28);assert.equal(meshes(scene).length,4);assert.equal(new Set(meshes(scene).map(m=>m.material)).size,1);release(scene);release(baseline);
});

test('uncertified wall, floor and habitat envelopes keep the original fish motion',()=>{
 const unsafe:Shoal[]=[{x:B.halfWidth-1,z:0,y:-3,kind:0,seed:1},{x:8,z:8,y:-8,kind:1,seed:2},{x:0,z:0,y:-B.floorDepth+.1,kind:2,seed:3}];
 const adapter=createTrainingFishEnvironment(B,unsafe,()=>0);assert(unsafe.every(site=>!adapter.environment.allowsResponse!(site)));
 const a=new T.Scene(),b=new T.Scene(),original=swimFish(a),update=swimFish(b,adapter.environment);adapter.environment.sampleCurrent=(_x,_z,_y,_t,out)=>{out.x=out.z=1;};
 for(const t of [0,.1,.2,.3,.4,.5]){original(t,unsafe);update(t,unsafe);assert.deepEqual(snapshot(b),snapshot(a));}release(a);release(b);
});

test('training pause and reduced motion freeze the school clock and cannot accumulate a resume jump',()=>{
 const adapter=createTrainingFishEnvironment(B,sites,()=>0),scene=new T.Scene(),update=swimFish(scene,adapter.environment);update(0,sites);
 for(let i=0;i<20;i++)update(adapter.advance(.05,vessel()),sites);
 const before=snapshot(scene),clock=adapter.advance(0,vessel());
 for(let i=0;i<100;i++){const next=adapter.advance(10,vessel({speed:0}),i%2===0,i%2===0);assert.equal(next,clock);update(next,sites);}
 assert.deepEqual(snapshot(scene),before);const resumed=adapter.advance(.01,vessel());assert.equal(resumed,clock+.01);update(resumed,sites);assert.deepEqual(snapshot(scene),before,'the original 15Hz pose gate remains intact');release(scene);
});

test('the shared avoidance turn preserves the swimming meshes positive-X forward axis',()=>{
 const school={x:0,z:0,waterY:0,depth:14,radius:2.22,phase:0},response={x:0,z:.2,dive:0,alarm:1},native={x:0,y:-4,z:0,yaw:0},swimming={...native};
 applyNativeFishResponse(native,school,response);applyNativeFishResponse(swimming,school,response,-Math.PI/2);assert.equal(native.yaw,0);assert(swimming.yaw<0);assert(-Math.sin(swimming.yaw)>0,'positive-X forward turns towards positive Z');
});
