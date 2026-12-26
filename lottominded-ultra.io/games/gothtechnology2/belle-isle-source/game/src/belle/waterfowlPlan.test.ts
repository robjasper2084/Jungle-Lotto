import {swimmingGeometry,waterfowlMaterial} from './waterfowl.ts';
import {animateWaterfowl} from './waterfowlMotion.ts';
import {shoreBirdGeometry} from './shoreBirds.ts';
import {Mesh,type MeshBasicMaterial} from 'three';

import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {WATERFOWL,NATIVE_DIVING_DUCKS,canalWaterfowl,waterfowlPose} from './waterfowlPlan.ts';
import {addWaterfowl,waterfowlGeometry,waterfowlWarmupBody} from './waterfowl.ts';
import {Scene} from 'three';
import {inside,segment,type ParkMap} from './terrain.ts';
const map:ParkMap=JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8'));
test('photo subjects keep one draw, a natural waterline and the original triangle budgets',()=>{
 for(const [species,budget] of [['white',4636],['drake',5040],['hen',4788]] as const){
  const geometry=waterfowlGeometry(species);
  try{
   const {position,normal,color}=geometry.attributes;
   assert.equal(geometry.groups.length,0);
   assert.equal(position.count,color.count);
   assert.equal(position.count,normal.count);
   const count=geometry.index?.count??position.count;
   assert.equal(count%3,0);
   assert(count>0&&count/3<=budget,species+' exceeds triangle budget');
   for(const attr of [position,normal,color])assert(attr.array.every(Number.isFinite));
   geometry.computeBoundingBox();
   const {min,max}=geometry.boundingBox!;
   assert(min.y<0&&min.y>-.25);
   assert(max.y>(species==='white'?1:.3)&&max.y<(species==='white'?1.4:.55));
   assert(max.z>.40&&min.z<-.32);
   // Preserve visible plumage variation inside the merged mesh when zooming in.
   let shaded=0;
   for(let i=0;i<count;i+=3){
    const a=geometry.index?.getX(i)??i,b=geometry.index?.getX(i+1)??i+1;
    if(Math.abs(color.getY(a)-color.getY(b))>.001)shaded++;
   }
   assert(shaded>0,species+' has flat colours on every face');
  }finally{geometry.dispose();}
 }
});
test('lagoon has exactly four swans and two distinct ducks',()=>{assert.equal(WATERFOWL.length,6);assert.equal(WATERFOWL.filter(b=>b.species==='swan').length,4);assert.deepEqual(WATERFOWL.filter(b=>b.species==='duck').map(b=>b.plumage),['drake','hen']);});
test('entire swimming cycles remain clear of shores, islands and bridges',()=>{
 const lagoon=map.waterSources!.find(w=>w.id==='32613819')!;
 for(const b of WATERFOWL)for(let i=0;i<=360;i++){
  const p=waterfowlPose(b,b.period*i/360);assert.ok(Object.values(p).every(Number.isFinite));assert.ok(inside(p.x,p.z,lagoon.points));
  const water=map.water.find(w=>inside(p.x,p.z,w.points)&&!w.holes.some(h=>inside(p.x,p.z,h)));assert.ok(water);
  for(const ring of [water.points,...water.holes])for(let j=1;j<ring.length;j++)assert.ok(segment(p.x,p.z,ring[j-1],ring[j]).d>2);
  for(const r of map.roads.filter(r=>r.bridge))for(let j=1;j<r.points.length;j++)assert.ok(segment(p.x,p.z,r.points[j-1],r.points[j]).d>r.width/2+1);
  assert.ok(Math.abs(p.y-1.05)<.02);
 }
});
test('each main canal has swans and ducks whose complete routes avoid land crossings',()=>{
 const residents=canalWaterfowl(map);
 for(const name of ['Loop Canal','Nashua Canal','Sylvan Canal']){
  const birds=residents.filter(r=>r.habitat===name);assert.ok(birds.some(b=>b.species==='swan'),name+' swans');assert.ok(birds.some(b=>b.species==='duck'),name+' ducks');
  const canal=map.waterwayRoutes!.find(c=>c.name===name)!;
  for(const bird of birds)for(let i=0;i<360;i++){
   const p=waterfowlPose(bird,bird.period*i/360);assert.ok(Object.values(p).every(Number.isFinite));
   assert.ok(canal.points.slice(1).some((v,j)=>segment(p.x,p.z,canal.points[j],v).d<canal.width/2-1));
   assert.ok(!map.roads.some(r=>r.points.slice(1).some((v,j)=>segment(p.x,p.z,r.points[j],v).d<r.width/2+1.9)));
  }
 }
 assert.ok(residents.length<=24);
});
test('a diving flock leaves the scene and returns with its original meshes and shared shader warmup',t=>{
 const documentBefore=Object.getOwnPropertyDescriptor(globalThis,'document');
 const paint=new Proxy({},{get:()=>()=>{}});
 Object.defineProperty(globalThis,'document',{configurable:true,value:{createElement:()=>({getContext:()=>paint})}});
 t.after(()=>{if(documentBefore)Object.defineProperty(globalThis,'document',documentBefore);else Reflect.deleteProperty(globalThis,'document');});
 const scene=new Scene(),flock=addWaterfowl(scene);
 const group=scene.getObjectByName('Lagoon and canal swans and ducks')!;
 const warm=group.children.find(bird=>bird.userData.warmIslandShaders)!;
 const route=NATIVE_DIVING_DUCKS[0];
 flock.update(0,route.x,route.z);
 const diving=group.children.find(bird=>bird.visible&&bird.children[0].name.startsWith('canvasback'))!;
 assert(diving);
 const mesh=diving.children[0];
 assert.equal(flock.warmupBody,warm.children[0]);
 assert.equal(waterfowlWarmupBody(scene),warm.children[0]);
 assert.throws(()=>waterfowlWarmupBody(new Scene()),/no prepared waterfowl/);
 assert('material' in mesh);
 assert.equal(mesh.material,flock.warmupBody.material);
 flock.update(1,10000,10000);
 assert.equal(group.children.length,1);
 assert.equal(group.children[0],warm);
 assert.equal(flock.warmupBody.parent,warm);
 assert.equal(warm.visible,false);
 assert.equal(diving.parent,null);
 flock.update(30,route.x,route.z);
 assert.equal(diving.parent,group);
 assert.equal(diving.children[0],mesh);
 assert.equal(group.children.filter(bird=>bird.visible).length,flock.stats.visible);
});

test('every flock uses the padded plumage tiles without bleeding into adjacent skins',()=>{
 const tiles=new Set<string>();
 for(const g of [
  ...(['white','hen','drake','redhead','bufflehead','canvasback'] as const).map(swimmingGeometry),
  ...(['robin','jay','wader','goose'] as const).map(shoreBirdGeometry)
 ]){
  const {uv,position,color}=g.attributes;
  assert.equal(uv.count,position.count);
  assert.equal(color.count,position.count);
  for(let i=0;i<uv.count;i++){
   const u=uv.getX(i),v=uv.getY(i);
   for(const x of [u,v])assert(x>.015&&x<.985&&Math.abs(x-.5)>.015);
   tiles.add(String(u>.5)+String(v>.5));
  }
  g.dispose();
 }
 assert.equal(tiles.size,4);
});

test('swimming birds look around independently, spread wings on takeoff, and refold at touchdown',()=>{
 const material=waterfowlMaterial();
 for(const kind of ['drake','white','hen','redhead','canvasback','bufflehead'] as const){
  const g=swimmingGeometry(kind),a=new Mesh(g,material),b=new Mesh(g,material);
  for(const attr of [...g.morphAttributes.position!,...g.morphAttributes.normal!])assert(attr.array.every(Number.isFinite));
  const swan=kind==='white';
  animateWaterfowl(a,1,.8,swan);animateWaterfowl(b,1,2,swan);
  assert.notDeepEqual(a.morphTargetInfluences,b.morphTargetInfluences);
  const w=a.morphTargetInfluences!;
  assert.equal(w[0]+w[1],0);
  animateWaterfowl(a,1,.8,swan,1.5);
  assert(Math.abs(w[0]+w[1]-1)<1e-6);
  assert.equal(w[2]+w[3],0);
  const [up,down]=g.morphAttributes.position!;
  let reach=0;
  for(let i=0;i<up.count;i++)reach=Math.max(reach,Math.abs(g.attributes.position.getX(i)+up.getX(i)*w[0]+down.getX(i)*w[1]));
  assert(reach>(swan?.85:.34));
  animateWaterfowl(a,5,.8,swan,4.5);
  assert.equal(w[0]+w[1],0);
  g.dispose();
 }
 material.dispose();
});

test('photos do not re-trigger takeoff while standing still and visible birds glide between culls',t=>{
 const previous=Object.getOwnPropertyDescriptor(globalThis,'document');
 const paint=new Proxy({},{get:()=>()=>{}});
 Object.defineProperty(globalThis,'document',{configurable:true,value:{createElement:()=>({getContext:()=>paint})}});
 t.after(()=>{if(previous)Object.defineProperty(globalThis,'document',previous);else Reflect.deleteProperty(globalThis,'document');});
 const scene=new Scene(),flock=addWaterfowl(scene),bird=flock.warmupBody.parent!;
 const {x,z}=WATERFOWL[0];
 flock.update(0,x,z);flock.update(1,x,z);assert(bird.position.y>2);
 flock.update(20,x,z);flock.update(22,x,z);
 assert(bird.visible&&bird.position.y<1.08);
 const p=bird.position.clone();flock.update(22.035,x,z);
 assert(p.distanceTo(bird.position)>.001);
 flock.update(24,x+32,z);flock.update(25,x,z);flock.update(26,x,z);
 assert(bird.position.y>2);
});

import {duckForm} from './duckForms.ts';

test('standing ducks have two grounded feet and young stay smaller than adults',()=>{
 const heights:number[]=[],lengths:number[]=[];
 for(const kind of ['drake','hen','pekin','duckling'] as const){
  const g=duckForm(kind,true);
  try{
   const {position:p,articulation:a}=g.attributes;
   assert(g.index&&g.index.count>0&&g.index.count%3===0);
   assert(g.index.array.every(i=>i<p.count),kind+' has an invalid triangle index');
   for(const name of ['position','normal','color','uv','articulation']){
    const attr=g.attributes[name];
    assert.equal(attr.count,p.count);
    assert(attr.array.every(Number.isFinite));
   }
   g.computeBoundingBox();
   const {min,max}=g.boundingBox!;
   const height=max.y-min.y,length=max.z-min.z;
   heights.push(height);lengths.push(length);
   assert(Math.abs(min.y)<.008,kind+' misses the ground');
   assert(height>(kind==='duckling'?.08:.32));
   let left=false,right=false;
   for(let i=0;i<p.count;i++){
    if(p.getY(i)>min.y+.008)continue;
    if(p.getX(i)<-.01)left=true;
    if(p.getX(i)>.01)right=true;
    assert.equal(a.getX(i),0,'foot inherits a wing stroke');
    assert.equal(a.getY(i),0,'foot inherits a head turn');
   }
   assert(left&&right,kind+' needs both feet at ground level');
  }finally{g.dispose();}
 }
 assert(heights[3]<.7*Math.min(...heights.slice(0,3)));
 assert(lengths[3]<.6*Math.min(...lengths.slice(0,3)));
});

test('both mallard bills turn with the head and stay independent of the wings',()=>{
 for(const kind of ['drake','hen'] as const){
  const g=waterfowlGeometry(kind);
  try{
   const {position:p,articulation:a}=g.attributes;
   g.computeBoundingBox();
   const tip=g.boundingBox!.max.z;
   let bill=0,left=0,right=0;
   for(let i=0;i<p.count;i++){
    const wing=a.getX(i),head=a.getY(i);
    if(wing<0)left++;
    if(wing>0)right++;
    if(p.getZ(i)<tip-.015)continue;
    bill++;
    assert(head>.95&&wing===0,kind+' bill detached from head');
   }
   assert(bill&&left&&right);
  }finally{g.dispose();}
 }
});

import {addDuckFamily} from './duckFamily.ts';
import {ParkTerrain} from './terrain.ts';

test('ground colonies anchor to clear dry banks, reuse ducklings and unload from view',()=>{
 const scene=new Scene(),terrain=new ParkTerrain(map),material=waterfowlMaterial();
 const update=addDuckFamily(scene,terrain,kind=>duckForm(kind,true),material);
 assert.equal(scene.children.length,2);
 const family=scene.children.find(g=>g.name.includes('Blue Heron'))!;
 assert.equal(family.children.length,4);
 assert.equal((family.children[1] as Mesh).geometry,(family.children[3] as Mesh).geometry);
 for(const group of scene.children){
  const at=group.position;
  for(let frame=0;frame<180;frame++){
   update(frame*Math.PI*2/(.16*180),at.x,at.z);
   assert(group.visible);
   for(const [i,bird] of group.children.entries()){
    const {x,z}=bird.position.clone().add(at);
    assert(terrain.land(x,z)&&!terrain.bridge(x,z).active&&!terrain.obstructed(x,z,.36));
    assert.equal(at.y,terrain.height(x,z));
    const stride=(bird as Mesh).morphTargetInfluences!;
    assert(stride.every(Number.isFinite));
    assert.equal(stride[1]*stride[2],0);
    const half=(o:typeof bird)=>o.name.includes('duckling')?.125:.34;
    for(const other of group.children.slice(i+1))
     assert(bird.position.distanceTo(other.position)>half(bird)+half(other));
   }
  }
 }
 update(0,-500,-500);assert(scene.children.every(g=>!g.visible));
 for(const group of scene.children)for(const bird of group.children)(bird as Mesh).geometry.dispose();
 material.dispose();
});

import {waterfowlContact} from './waterfowlContact.ts';
import {AVIAN_FLIGHT_SECONDS} from './avianPopulationPlan.ts';

test('a startled mallard banks around its own water route and settles back without a jump',t=>{
 const previous=Object.getOwnPropertyDescriptor(globalThis,'document');
 const paint=new Proxy({},{get:()=>()=>{}});
 Object.defineProperty(globalThis,'document',{configurable:true,value:{createElement:()=>({getContext:()=>paint})}});
 t.after(()=>{if(previous)Object.defineProperty(globalThis,'document',previous);else Reflect.deleteProperty(globalThis,'document');});
 const scene=new Scene(),flock=addWaterfowl(scene);
 const group=scene.getObjectByName('Lagoon and canal swans and ducks')!;
 const lagoon=map.waterSources!.find(w=>w.id==='32613819')!;
 const route=WATERFOWL.find(r=>r.plumage==='drake')!;
 const holder=group.children[WATERFOWL.indexOf(route)],body=holder.children[0] as Mesh;
 const start=7.1;
 let distance=0,bank=0;
 const prev=holder.position.clone();
 for(let i=0;i<=271;i++){
  const time=start+i/60;
  flock.update(time,route.x,route.z);
  assert(holder.visible);
  const {x,z}=holder.position;
  assert(inside(x,z,lagoon.points));
  assert(map.water.some(w=>inside(x,z,w.points)&&!w.holes.some(h=>inside(x,z,h))));
  if(i){
   assert(prev.distanceTo(holder.position)<.14,'teleport between 60 Hz frames');
   distance+=Math.hypot(x-prev.x,z-prev.z);
  }
  bank=Math.max(bank,Math.abs(body.rotation.z));
  prev.copy(holder.position);
  if(i>=270){
   const p=waterfowlPose(route,time);
   assert(Math.hypot(x-p.x,z-p.z,p.y-holder.position.y)<.00001);
   assert.equal(body.morphTargetInfluences![0]+body.morphTargetInfluences![1],0);
  }
 }
 assert(distance>11&&distance<15);
 assert(bank>.25&&bank<.35);
});

test('foot shadows, reflections and ripple rings share one reusable draw and clear on departure',()=>{
 const scene=new Scene(),batch=waterfowlContact(scene),mesh=scene.children[0] as Mesh;
 const surface=mesh.geometry,buffer=surface.getAttribute('position'),mirror=surface.getAttribute('reflection');
 const route=WATERFOWL.find(r=>r.plumage==='drake')!;
 const pose=waterfowlPose(route,2);
 batch.begin();batch.water(route,pose,2,Infinity,0,1,.3);batch.finish();
 assert.equal(scene.children.length,1);
 assert(mesh.visible&&surface.drawRange.count>0);
 assert(mirror.array.some(x=>x!==0));
 assert.equal(mesh.userData.warmIslandShaders,true);
 batch.begin();batch.bank(4,2,7,1,.404,.72,1,0);batch.finish();
 assert(mesh.visible);
 assert(mirror.array.every(x=>x===0));
 assert.equal(surface.getAttribute('position'),buffer);
 assert.equal(surface.getAttribute('reflection'),mirror);
 assert(Math.abs(buffer.getY(0)-2.003)<.00001);
 batch.begin();batch.finish();
 assert(!mesh.visible&&surface.drawRange.count===0);
 surface.dispose();(mesh.material as MeshBasicMaterial).dispose();
});

test('takeoff and touchdown rings stay on the water while the swimmer moves away',()=>{
 const scene=new Scene(),batch=waterfowlContact(scene),mesh=scene.children[0] as Mesh;
 const surface=mesh.geometry,positions=surface.getAttribute('position'),mirror=surface.getAttribute('reflection');
 const route=WATERFOWL.find(r=>r.plumage==='hen')!,start=2;
 const sample=(elapsed:number,depth=0)=>{
  const time=start+elapsed;
  batch.begin();batch.water(route,waterfowlPose(route,time),time,elapsed,depth,1);batch.finish();
 };
 for(const event of [0,AVIAN_FLIGHT_SECONDS]){
  const p=waterfowlPose(route,start+event);
  for(const after of [.18,.55,.85]){
   sample(event+after);
   assert(mesh.visible);
   let x=0,z=0,n=0;
   // The first contiguous fan is the outer impact pulse.
   for(let i=0;i<96;i+=3){
    x+=positions.getX(i);z+=positions.getZ(i);n++;
    assert(Math.abs(positions.getY(i)-1.054)<1e-6);
   }
   assert(Math.hypot(x/n-p.x,z/n-p.z)<.003);
   assert.equal(mirror.array.some(x=>x!==0),event>0);
  }
 }
 sample(2);assert(!mesh.visible);
 sample(8,.25);assert(!mesh.visible);
 surface.dispose();(mesh.material as MeshBasicMaterial).dispose();
});

test('all close slots can land at once without overflowing the shared buffer',()=>{
 const scene=new Scene(),batch=waterfowlContact(scene),mesh=scene.children[0] as Mesh;
 const g=mesh.geometry,route=WATERFOWL.find(r=>r.plumage==='drake')!;
 batch.begin();
 // Use the same paddle phase so every trailing crest has nonzero opacity.
 for(let i=0;i<12;i++)batch.water(route,waterfowlPose(route,i),.5,AVIAN_FLIGHT_SECONDS+.45,0,1);
 for(let i=0;i<6;i++)batch.bank(i,2,4,0,.83,.5,0,0);
 batch.finish();
 assert.equal(g.drawRange.count,g.index!.count);
 assert(Math.max(...g.index!.array)<g.attributes.position.count);
 for(const a of Object.values(g.attributes))assert(a.array.every(Number.isFinite));
 g.dispose();(mesh.material as MeshBasicMaterial).dispose();
});

import {trackCompanion} from './wildlifeAwareness.ts';
test('a nearby companion gives the bank family a reason to move together, then leaves the path clear',()=>{
 const scene=new Scene(),terrain=new ParkTerrain(map),material=waterfowlMaterial();
 const update=addDuckFamily(scene,terrain,k=>duckForm(k,true),material);
 const family=scene.children[0],at=family.position,dog=new Mesh();
 trackCompanion(dog);scene.add(dog);
 update(0,at.x,at.z);
 const last=family.children.at(-1)!;
 dog.position.copy(at).add(last.position);
 const initial=last.position.clone();
 for(let i=1;i<=90;i++){
  const previous=last.position.clone();update(i/60,at.x,at.z);
  assert(previous.distanceTo(last.position)<.021);
  assert(Math.abs(last.position.length()-initial.length())<1e-6);
 }
 assert(initial.distanceTo(last.position)>.8);
 const paused=last.position.clone();update(1.5,at.x,at.z);
 assert(last.position.equals(paused));
 dog.visible=false;
 update(1.51,at.x,at.z);assert(last.position.distanceTo(paused)<.004);
 scene.remove(dog);
 for(const bird of family.children)(bird as Mesh).geometry.dispose();
 dog.geometry.dispose();material.dispose();
});

import {WildlifeClock} from './wildlifeAwareness.ts';
test('wildlife ignores elapsed overlay time and shared camera passes',()=>{
 const clock=new WildlifeClock();
 assert.equal(clock.sample(15,true),15);
 assert.equal(clock.sample(16,true),16);
 assert.equal(clock.sample(16,true),16);
 assert.equal(clock.sample(20,false),16);
 assert.equal(clock.sample(31,false),16);
 assert.equal(clock.sample(32,true),16);
 assert.equal(clock.sample(32.25,true),16.25);
});

test('a blocked bank family turns before retreating and walks bill first',()=>{
 const scene=new Scene(),material=waterfowlMaterial();
 const update=addDuckFamily(scene,new ParkTerrain(map),kind=>duckForm(kind,true),material);
 const family=scene.children[0],at=family.position,dog=new Mesh();
 trackCompanion(dog);scene.add(dog);
 update(0,at.x,at.z);
 dog.position.copy(at).add(family.children[0].position);
 const previous=family.children.map(b=>b.position.clone());
 for(let i=1;i<=240;i++){
  update(i/60,at.x,at.z);
  for(const [j,bird] of family.children.entries()){
   const distance=bird.position.clone().sub(previous[j]);
   const forward=distance.x*Math.sin(bird.rotation.y)+distance.z*Math.cos(bird.rotation.y);
   assert(forward>=-1e-7,'walked backwards on the bank');
   assert(distance.length()<.021);
   previous[j].copy(bird.position);
  }
 }
 assert(family.children[0].position.clone().add(at).distanceTo(dog.position)>.8);
 scene.remove(dog);dog.geometry.dispose();material.dispose();
 for(const group of scene.children)for(const bird of group.children)(bird as Mesh).geometry.dispose();
});

import {ImageLoader,type Texture} from 'three';
import {prepareWildlifeTextures,wildlifeTexture} from './wildlifeTextures.ts';
test('a transient coat failure retries during loading, then each renderer uploads both full maps once',async t=>{
 const previous=Object.getOwnPropertyDescriptor(globalThis,'Image');
 Object.defineProperty(globalThis,'Image',{configurable:true,value:class{}});
 t.after(()=>{if(previous)Object.defineProperty(globalThis,'Image',previous);else Reflect.deleteProperty(globalThis,'Image');});
 let coats=0,feathers=0;
 t.mock.method(ImageLoader.prototype,'loadAsync',async(url:string)=>{
  if(url.includes('coats.webp')){
   if(++coats===1)throw Error('503');
   assert(url.endsWith('?retry=1'));
  }else feathers++;
  return {width:1024,height:1024};
 });
 const textures:Texture[]=[];
 const renderer={initTexture(texture:Texture){textures.push(texture);}};
 await prepareWildlifeTextures(renderer);await prepareWildlifeTextures(renderer);
 assert.equal(coats,2);assert.equal(feathers,1);
 assert.deepEqual(textures,[wildlifeTexture('coat'),wildlifeTexture('feathers')]);
 await prepareWildlifeTextures({...renderer});
 assert.equal(textures.length,4);
 assert(textures.every(tex=>tex.image.width===1024));
});

test('production asset copier includes both full wildlife maps',()=>{
 const config=readFileSync(new URL('../../vite.config.ts',import.meta.url),'utf8');
 for(const name of ['belle/birds/plumage.webp','belle/wildlife/coats.webp']){
  assert(config.includes(name),name+' missing from production assets');
  const bytes=readFileSync(new URL('../../public/'+name,import.meta.url));
  assert.equal(bytes.toString('ascii',8,12),'WEBP');
  assert(bytes.length>100000);
 }
});
