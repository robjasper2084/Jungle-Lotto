import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import type {DogCompanion} from '../detroit/companion.ts';
import {DogView} from '../detroit/dog-view.ts';
import {pawInStance,strideTravel} from '../detroit/dog-motion.ts';

const bytes=readFileSync(new URL('../../public/exports/glb/DS_Boerboel_01/DS_Boerboel_Elmwood.glb',import.meta.url));
const loader=new GLTFLoader();
loader.register(()=>({name:'DOG_GEOMETRY_ONLY',loadTexture:()=>Promise.resolve(new T.Texture())}));
const asset=await loader.parseAsync(Uint8Array.from(bytes).buffer,'');
const flat={floor:()=>0,rock:false,wet:0,paddle:0};
function fixture(){
 const view=new DogView(asset);
 const dog={x:0,y:0,z:0,heading:0,speed:0,groundPitch:0,groundRoll:0,sit:0,lie:0} as unknown as DogCompanion&{sit:number;lie:number};
 const mesh=view.model.getObjectByName('Boerboel_Body') as T.SkinnedMesh;
 const {position,skinIndex,skinWeight}=mesh.geometry.attributes;
 const paws=['front_L','front_R','hind_L','hind_R'].map(name=>{
  const bone=view.model.getObjectByName(name.replace('_','_paw_')) as T.Bone;
  const index=mesh.skeleton.bones.indexOf(bone),indices:number[]=[];
  for(let i=0;i<position.count;i++)if(skinIndex.getX(i)===index&&skinWeight.getX(i)>.95)indices.push(i);
  assert(indices.length>100);
  const p=new T.Vector3();
  function sole(){
   let min=Infinity;
   for(const i of indices)min=Math.min(min,mesh.getVertexPosition(i,p).applyMatrix4(mesh.matrixWorld).y);
   return min;
  }
  // Track the very same pad vertices through the run, including the roll.
  function pad(){
   const point=(i:number)=>mesh.getVertexPosition(i,new T.Vector3()).applyMatrix4(mesh.matrixWorld);
   const floor=sole();
   const low=indices.filter(i=>point(i).y<floor+.008).sort((a,b)=>point(a).z-point(b).z);
   const toe=low.at(-1)!,heel=low[0];
   return ()=>({toe:point(toe),heel:point(heel)});
  }
  return {bone,name,sole,pad};
 });
 return {view,dog,paws};
}

test('Boerboel settles on both haunches with his knees outside the belly and all four pads supported',()=>{
 const original=asset.animations.map(clip=>clip.tracks.map(t=>t.values.slice()));
 for(const surface of [flat,undefined]){
  const {view,dog,paws}=fixture();
  for(let frame=0;frame<=60;frame++){
   dog.sit=1-Math.abs(30-frame)/30;
   view.update(dog,1/60,surface);view.root.updateMatrixWorld(true);
   for(const {name,bone,sole} of paws){
    const height=sole();
    assert(height>0&&height<.024,`${name} sole ${height} m at sit weight ${dog.sit}`);
    if(frame!==30)continue;
    if(name.startsWith('front')){
     const elbow=bone.parent!.getWorldPosition(new T.Vector3()),wrist=bone.getWorldPosition(new T.Vector3());
     assert(Math.abs(wrist.x-elbow.x)<.015,'Wrist should be below the elbow');
     assert(wrist.z>elbow.z&&wrist.z-elbow.z<.08,'Forearm should not bow back or reach out');
     assert(Math.abs(wrist.x)>.12,'Chest needs clearance between paws');
     continue;
    }
    const knee=bone.parent!.getWorldPosition(new T.Vector3()),hock=bone.getWorldPosition(new T.Vector3());
    const side=name.endsWith('L')?-1:1;
    assert(knee.x*side>hock.x*side&&hock.x*side>.13);
    assert(hock.z<-.15&&knee.y>hock.y+.18);
   }
  }
 }
 assert.deepEqual(asset.animations.map(clip=>clip.tracks.map(t=>t.values)),original);
});

test('one running cycle gives each paw a planted contact and a clear recovery without crossing the body',()=>{
 const {view,dog,paws}=fixture();
 dog.speed=5.3;
 const dt=strideTravel(1)/dog.speed/120;
 for(let i=0;i<480;i++)view.update(dog,dt,flat);
 const previous=new Map<string,number>(),contacts=new Set<string>(),swings=new Set<string>();
 const p=new T.Vector3();
 for(let frame=1;frame<=120;frame++){
  dog.z+=dog.speed*dt;
  view.update(dog,dt,flat);view.root.updateMatrixWorld(true);
  const phase=(frame%120)/120;
  for(const {name,bone,sole} of paws){
   bone.getWorldPosition(p);
   assert(p.x*(name.endsWith('L')?-1:1)>.1);
   const height=sole();
   assert(height>=0,`${name} clipped the ground during recovery`);
   if(height>.095)swings.add(name);
   if(!pawInStance(name,phase,1)){previous.delete(name);continue;}
   contacts.add(name);
   assert(height<.018,`${name} floats ${height} m at ${phase}`);
   const old=previous.get(name);
   if(old!==undefined)assert(Math.abs(p.z-old)<.004,`${name} slipped at ${phase}`);
   previous.set(name,p.z);
  }
 }
 assert.equal(contacts.size,4);assert.equal(swings.size,4);
 const end=paws.map(({bone})=>bone.getWorldPosition(new T.Vector3()));
 for(let i=0;i<10;i++)view.update(dog,0,flat);
 paws.forEach(({bone},i)=>assert(bone.getWorldPosition(p).distanceTo(end[i])<1e-6));
});

test('Boerboel rolls onto planted toes and extends through the hocks without reversing the joints',()=>{
 const {view,dog,paws}=fixture();
 view.update(dog,0,flat);view.root.updateMatrixWorld(true);
 const targets=paws.map(({bone,name,pad})=>{
  const start={front_L:0,front_R:102,hind_L:60,hind_R:42}[name]!;
  return {bone,name,start,read:pad(),z:0,rise:0};
 });
 dog.speed=5.3;
 const dt=strideTravel(1)/dog.speed/120;
 for(let i=0;i<480;i++)view.update(dog,dt,flat);
 for(let i=1;i<=144;i++){
  dog.z+=dog.speed*dt;
  view.update(dog,dt,flat);view.root.updateMatrixWorld(true);
  for(const target of targets){
   const {name,start,bone,read}=target,frame=i-start;
   if(frame<18||frame>42)continue;
   const {toe,heel}=read();
   if(frame===18){target.z=toe.z;target.rise=heel.y-toe.y;}
   if(frame<=26){
    assert(Math.abs(toe.z-target.z)<.004,`${name} toe slipped at push-off`);
    assert(toe.y>=0&&toe.y<.023,`${name} lost contact before the push`);
   }
   if(frame===26)assert(heel.y-toe.y>target.rise+.025,`${name} did not roll over the toe`);
   if(frame===36)assert(toe.y>.03,`${name} did not clear after release`);
   assert(bone.rotation.x<(name.startsWith('hind')?.08:-.15),`${name} folded backwards at ${frame}`);
  }
 }
});

test('diagonal trot pivots on its toes before the paws swing forward',()=>{
 const {view,dog,paws}=fixture();
 view.update(dog,0,flat);view.root.updateMatrixWorld(true);
 const targets=paws.map(({name,pad})=>({
  name,start:name==='front_R'||name==='hind_L'?60:0,read:pad(),z:0,rise:0,
 }));
 dog.speed=2.1;
 const dt=strideTravel(0)/dog.speed/120;
 for(let i=0;i<480;i++)view.update(dog,dt,flat);
 for(let i=1;i<=138;i++){
  dog.z+=dog.speed*dt;
  view.update(dog,dt,flat);view.root.updateMatrixWorld(true);
  for(const target of targets){
   const frame=i-target.start;
   if(frame<51||frame>78)continue;
   const {toe,heel}=target.read();
   if(frame===51){target.z=toe.z;target.rise=heel.y-toe.y;}
   if(frame<=66){
    assert(Math.abs(toe.z-target.z)<.004,`${target.name} slid during the trot`);
    assert(toe.y>=0&&toe.y<.023);
   }
   if(frame===66)assert(heel.y-toe.y>target.rise+.025);
   if(frame===78)assert(toe.y>.03);
  }
 }
});

test('paws clear the floor at intermediate speeds and the pelvis rises smoothly into a chase',()=>{
 for(const speed of [.3,2.1,2.75,3,3.25,3.5,3.75,4,5.3,7]){
  const {view,dog,paws}=fixture();
  const pelvis=view.model.getObjectByName('pelvis')!,point=new T.Vector3();
  let previous=0;
  const dt=1/60;
  for(let i=0;i<=120;i++){
   dog.sit=Math.exp(-7*i*dt);
   dog.speed=speed*(1-Math.exp(-10*i*dt));
   dog.z+=dog.speed*dt;
   view.update(dog,dt,flat);view.root.updateMatrixWorld(true);
   const height=pelvis.getWorldPosition(point).y;
   if(i)assert(Math.abs(height-previous)<.052,`hip jump at ${speed} m/s, frame ${i}`);
   previous=height;
   const floor=Math.min(...paws.map(p=>p.sole()));
   assert(floor>0&&floor<.04,`paw height ${floor} m at ${speed} m/s, frame ${i}`);
  }
 }
});
