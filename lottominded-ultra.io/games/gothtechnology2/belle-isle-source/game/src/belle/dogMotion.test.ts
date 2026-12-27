import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import type {DogCompanion} from '../detroit/companion.ts';
import {DogView} from '../detroit/dog-view.ts';
import {dogAttention} from '../detroit/boerboelExpression.ts';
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

test('seated Boerboel keeps a continuous underside from the pelvis to the ribs',()=>{
 const {view,dog}=fixture(),mesh=view.model.getObjectByName('Boerboel_Body') as T.SkinnedMesh;
 const original=(asset.scene.getObjectByName('Boerboel_Body') as T.SkinnedMesh).geometry;
 const {position,skinWeight}=mesh.geometry.attributes;
 assert.equal(position,original.attributes.position);
 assert.notEqual(skinWeight,original.attributes.skinWeight);
 dog.sit=1;view.update(dog,1/60,flat);view.root.updateMatrixWorld(true);
 const underside=Array<number>(9).fill(Infinity),point=new T.Vector3();
 for(let i=0;i<position.count;i++){
  const sum=skinWeight.getX(i)+skinWeight.getY(i)+skinWeight.getZ(i)+skinWeight.getW(i);
  assert(Math.abs(sum-1)<.00001);
  for(let k=0;k<4;k++)assert(skinWeight.getComponent(i,k)>=0);
  mesh.getVertexPosition(i,point).applyMatrix4(mesh.matrixWorld);
  const slice=Math.floor((point.z+.25)/.02);
  if(Math.abs(point.x)<.068&&slice>=0&&slice<underside.length)
   underside[slice]=Math.min(underside[slice],point.y);
 }
 assert(underside[0]>.07&&underside[0]<.14);
 for(let i=1;i<underside.length;i++){
  const rise=underside[i]-underside[i-1];
  assert(rise>-.015&&rise<.035,'abdomen folds back or breaks at slice '+i+' '+underside);
 }
 // Check the texture split on each folded thigh from outside the coat.
 for(const side of [-1,1]){
  const ray=new T.Raycaster(new T.Vector3(side,.0824,-.3307),new T.Vector3(-side,0,0));
  const hit=ray.intersectObject(mesh,false)[0];
  assert(hit&&hit.point.x*side>.09,'open seam in seated haunch');
 }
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

test('Boerboel keeps the same pad planted through the trot-to-gallop blend',t=>{
 let worst=0,highest=0;
 for(const speed of [2.35,2.75,3.2,3.5,3.85,4.23,5.3,7]){
  const {view,dog,paws}=fixture();
  view.update(dog,0,flat);view.root.updateMatrixWorld(true);
  const feet=paws.map(p=>({...p,read:p.pad(),last:NaN,slip:0,frames:0}));
  const run=T.MathUtils.smoothstep(speed,2.2,4.5),step=strideTravel(run)/120,dt=step/speed;
  dog.speed=speed;
  for(let i=0;i<720;i++)view.update(dog,dt,flat);
  for(let i=1;i<=120;i++){
   dog.z+=step;view.update(dog,dt,flat);view.root.updateMatrixWorld(true);
   for(const foot of feet){
    if(!pawInStance(foot.name,i%120/120,run)){foot.last=NaN;continue;}
    const {toe}=foot.read();
    if(Number.isFinite(foot.last))foot.slip+=Math.abs(toe.z-foot.last);
    foot.last=toe.z;foot.frames++;
    const floor=foot.sole();
    assert(floor>0&&floor<.018,foot.name+' pad clearance at '+speed+' m/s was '+floor);
    highest=Math.max(highest,floor);
   }
  }
  for(const foot of feet){
   assert(foot.frames>=17);
   assert(foot.slip<.004,foot.name+' slide at '+speed+' m/s was '+foot.slip);
   worst=Math.max(worst,foot.slip);
  }
 }
 t.diagnostic('Maximum accumulated toe slide '+(worst*1000).toFixed(2)+' mm, peak stance clearance '+(highest*1000).toFixed(2)+' mm.');
});

test('full gallop articulates both sides of the shipped skin without drift, stretch or shared pose state',t=>{
 const {view,dog,paws}=fixture(),other=fixture();
 const body=view.model.getObjectByName('Boerboel_Body') as T.SkinnedMesh;
 const original=asset.scene.getObjectByName('Boerboel_Body') as T.SkinnedMesh;
 const second=other.view.model.getObjectByName('Boerboel_Body') as T.SkinnedMesh;
 assert.notEqual(body.geometry,original.geometry);
 assert.equal(body.geometry.attributes.position,original.geometry.attributes.position);
 assert.equal(body.geometry,second.geometry);
 assert.notEqual(body.morphTargetInfluences,second.morphTargetInfluences);
 const parts=['pelvis','spine','chest','neck','head','jaw','tail'].map(name=>view.model.getObjectByName(name)!);
 const lengths=paws.map(({bone})=>[bone.parent!.position.length(),bone.position.length()]);
 const snapshot=()=>[...body.skeleton.bones.flatMap(b=>[...b.position.toArray(),...b.quaternion.toArray()]),...body.morphTargetInfluences!];
 const step=1/300;dog.speed=5.3;
 for(let i=0;i<720;i++)view.update(dog,step,flat);
 const start=snapshot(),neutral=parts.map(n=>n.quaternion.clone().normalize()),travel=parts.map(()=>0),ears=[0,0];
 let flight=0;
 for(let i=0;i<120;i++){
  dog.z+=dog.speed*step;view.update(dog,step,flat);view.root.updateMatrixWorld(true);
  parts.forEach((b,k)=>travel[k]=Math.max(travel[k],neutral[k].angleTo(b.quaternion.clone().normalize())));
  for(const [j,v] of body.morphTargetInfluences!.entries())ears[j]=Math.max(ears[j],v);
  if(paws.every(p=>p.sole()>.02))flight++;
  paws.forEach(({bone},k)=>{
   assert(Math.abs(bone.parent!.position.length()-lengths[k][0])<1e-6);
   assert(Math.abs(bone.position.length()-lengths[k][1])<1e-6);
  });
 }
 assert(travel.every((r,i)=>r>[.08,.065,.09,.04,.04,.01,.16][i]),'missing trunk, neck, jaw or tail motion '+travel);
 assert(ears.every(v=>v>.6)&&second.morphTargetInfluences!.every(v=>v===0));
 assert(flight>0);
 const end=snapshot();
 assert(end.every((v,i)=>Math.abs(v-start[i])<1e-5),'loop must join without a pop');
 for(let j=0;j<30;j++)view.update(dog,0,flat);
 assert(snapshot().every((v,i)=>Math.abs(v-end[i])<1e-6),'pause must freeze the complete rig');
 t.diagnostic('Gallop flight samples above 20 mm '+flight+' of 120.');
});

test('on either companion path the dog banks into turns and still honors pause, swim, bark and reduced motion',()=>{
 const pose=(direction:number,live:boolean,reduced=false)=>{
  const {dog,view}=fixture();
  Object.assign(dog,{excitement:.9,reducedMotion:reduced});
  dog.speed=5.3;
  const surface=live?{...flat,reduced}:undefined;
  for(let i=0;i<240;i++){
   dog.heading=Math.atan2(Math.sin(i*.033*direction),Math.cos(i*.033*direction));
   view.update(dog,1/60,surface);
  }
  const head=view.model.getObjectByName('head')!,chest=view.model.getObjectByName('chest')!;
  const weights=(view.model.getObjectByName('Boerboel_Body') as T.SkinnedMesh).morphTargetInfluences!;
  const result=[head.rotation.z,chest.rotation.y,weights[0]];
  for(let i=0;i<5;i++)view.update(dog,0,surface);
  assert.deepEqual([head.rotation.z,chest.rotation.y,weights[0]],result);
  Object.assign(dog,{barking:1,swimBlend:1});
  for(let i=0;i<90;i++)view.update(dog,1/60,live?{...flat,paddle:1,reduced}:undefined);
  assert(weights.every(v=>v===0),'ear motion should stop in the water');
  assert(Number.isFinite(view.model.getObjectByName('jaw')!.rotation.x));
  return result;
 };
 const left=pose(-1,true),right=pose(1,true),preview=pose(1,false);
 assert(left[0]*right[0]<0&&Math.abs(left[1]-right[1])>.05);
 assert(right.every((v,i)=>Math.abs(v-preview[i])<1e-6));
 for(const live of [true,false])assert.equal(pose(1,live,true)[2],0);
});

test('grounded companion watches the handler on either side without winding up the neck or moving a paw',()=>{
 for(const live of [true,false]){
  const {view,dog,paws}=fixture(),surface=live?flat:undefined;
  const head=view.model.getObjectByName('head')!,tail=view.model.getObjectByName('tail')!;
  const tips=(view.model.getObjectByName('Boerboel_Body') as T.SkinnedMesh).morphTargetInfluences!;
  const face=(x:number)=>{
   Object.assign(dog,{lookYaw:dogAttention(dog,{x,z:1}),excitement:.7});
   for(let i=0;i<40;i++)view.update(dog,1/60,surface);
   view.root.updateMatrixWorld(true);
   return new T.Vector3(0,1,0).transformDirection(head.matrixWorld).x;
  };
  assert(face(2)>.4);
  // Compare at the same point of the idle clip, whose root breathes.
  const control=fixture();
  for(let i=0;i<80;i++)control.view.update(control.dog,1/60,surface);
  control.view.root.updateMatrixWorld(true);
  const planted=control.paws.map(p=>p.sole());
  assert(face(-2)<-.4);
  for(const [i,p] of paws.entries())assert(Math.abs(p.sole()-planted[i])<.001);
  assert.equal(Math.abs(dogAttention(dog,{x:.0001,z:-1})),0);
  const state=()=>[...head.quaternion.toArray(),...tail.quaternion.toArray(),...tips];
  const still=state();
  for(let i=0;i<80;i++)view.update(dog,0,surface);
  assert.deepEqual(state(),still);
  assert(face(2)>.4);
  assert(Math.abs(tail.rotation.z-still[6])>.03);
  Object.assign(dog,{reducedMotion:true});
  view.update(dog,1/60,live?{...flat,reduced:true}:undefined);
  assert.deepEqual(tips,[0,0]);
 }
});

test('panting eases off after braking and relinquishes the jaw during a bark',()=>{
 const {dog,view}=fixture(),jaw=view.model.getObjectByName('jaw')!;
 const move=(speed:number,n:number)=>{
  dog.speed=speed;
  for(let i=0;i<n;i++)view.update(dog,1/60);
  return jaw.rotation.x;
 };
 const neutral=move(0,50);
 move(5,180);
 assert(move(0,18)>neutral+.036);
 Object.assign(dog,{barking:1.3});
 assert(Math.abs(move(0,2)-neutral)<.005);
 Object.assign(dog,{barking:0});
 assert(Math.abs(move(0,840)-neutral)<.005);
});
