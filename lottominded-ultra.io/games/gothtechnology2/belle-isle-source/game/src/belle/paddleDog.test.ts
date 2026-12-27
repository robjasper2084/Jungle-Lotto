import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {PaddleDog} from './paddleDog.ts';
import {PaddlePhysics} from './paddlePhysics.ts';
import {PaddleFishingSession,paddleLaunches} from './paddleFishing.ts';
import {ParkTerrain} from './terrain.ts';
import {DisplayedWaterSurface} from './displayedWater.ts';
import {fishingSpots} from './fishingPlan.ts';

const file=readFileSync(new URL('../../public/exports/glb/DS_Boerboel_01/DS_Boerboel_Elmwood.glb',import.meta.url));
const loader=new GLTFLoader();
loader.register(()=>({name:'GeometryOnly',loadTexture:()=>Promise.resolve(new T.Texture())}));
const asset=await loader.parseAsync(Uint8Array.from(file).buffer,'');
const data=JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8'));
const terrain=new ParkTerrain(data,true);
const water=new DisplayedWaterSurface(data,terrain);

for(const kind of ['kayak','canoe'] as const){
 test(kind+' carries the seated Boerboel through turns and fishing without sliding or changing the shore model',()=>{
  const sim=new PaddlePhysics(kind,terrain,water),dog=new PaddleDog(asset);
  assert(sim.reset(3931,-193,-1.72,true));
  const hull=new T.Group(),session=new PaddleFishingSession();
  dog.board(hull,kind);
  const joint=(name:string)=>dog.root.getObjectByName(name)!;
  const head=joint('head'),tail=joint('tail'),jaw=joint('jaw');
  const source=asset.scene.getObjectByName('head')!;
  const initial=source.quaternion.clone();
  assert.notEqual(head,source);
  const local=(name:string)=>hull.worldToLocal(joint(name).getWorldPosition(new T.Vector3()));
  const paws=['front_paw_L','front_paw_R','hind_paw_L','hind_paw_R'];
  const planted=paws.map(local);
  const snapshot=()=>[head,tail,jaw,joint('neck'),joint('chest')].flatMap(b=>b.quaternion.toArray());
  const rest=[head,tail,jaw].map(b=>b.quaternion.clone());
  const span=[0,0,0];
  for(let i=0;i<360;i++){
   const dt=1/60;
   sim.advance(dt,1,i<90?1:-1,i>=180);
   const p=sim.pose;
   hull.position.set(p.x,p.y,p.z);hull.rotation.set(p.pitch,p.heading,p.roll,'YXZ');
   session.phase=i<220?'waiting':i<250?'bite':'reeling';
   dog.update(dt,sim,i>=180?session:undefined,false);
   hull.updateMatrixWorld(true);
   paws.forEach((name,k)=>assert(local(name).distanceTo(planted[k])<1e-5));
   [head,tail,jaw].forEach((b,k)=>span[k]=Math.max(span[k],b.quaternion.angleTo(rest[k])));
  }
  assert(span[0]>.15&&span[1]>.14&&span[2]>.03);
  const paused=snapshot();dog.update(0,sim,undefined,false);assert.deepEqual(snapshot(),paused);
  dog.update(.02,sim,session,true);
  const still=snapshot();
  for(let i=0;i<60;i++)dog.update(.02,sim,session,true);
  assert.deepEqual(snapshot(),still);
  assert(source.quaternion.equals(initial));
  dog.leave();assert.equal(dog.root.parent,null);
  assert.equal(hull.children.length,0);
  dog.board(hull,kind);dog.board(hull,kind);
  assert.equal(hull.children.length,1);assert.equal(dog.root.children.length,2);
 });

 test(kind+' checks loaded draft and overhead space and restores solo handling on the next launch',()=>{
  let blocked=false;
  const sim=new PaddlePhysics(kind,terrain,water,(_origin,_direction,length,radius)=>blocked&&length===.72&&radius===.27 ? .1 : null);
  for(const {x,z,heading} of paddleLaunches(fishingSpots(data)))assert(sim.reset(x,z,heading,true));
  const reset=(loaded:boolean)=>sim.reset(3931,-193,-1.72,loaded);
  const ride=()=>{
   for(let i=0;i<80;i++)sim.advance(1/60,1,0,false);
   return {...sim.pose};
  };
  assert(reset(false));
  const y=sim.pose.y,solo=ride();
  blocked=true;assert(!reset(true));assert.deepEqual(sim.pose,solo);
  assert.equal(sim.loadedMass,sim.profile.mass);
  blocked=false;assert(reset(true));
  assert(sim.loadedMass>sim.profile.mass&&sim.pose.y<y);
  assert(ride().speed<solo.speed);
  assert(reset(false));assert.deepEqual(ride(),solo);
 });
}
