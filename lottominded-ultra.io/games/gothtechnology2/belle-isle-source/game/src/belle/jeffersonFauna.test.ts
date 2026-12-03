import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {addJeffersonFauna,createJeffersonFaunaGeometry,JEFFERSON_FAUNA_LIMITS,JeffersonFaunaClock,jeffersonFaunaPose,validateJeffersonFaunaSites,type JeffersonFaunaSite} from './jeffersonFauna.ts';

const terrain={land:(x:number)=>x<0,height:()=>2,obstructed:()=>false,bridge:()=>({active:false,t:0,side:100})};
const sites:JeffersonFaunaSite[]=[
 {id:'h',species:'heron',x:-5,z:0},{id:'b',species:'blackbird',x:-4,z:1,perchHeight:.8},
 {id:'l',species:'bass',x:5,z:0,radius:.8,waterY:0},{id:'p',species:'perch',x:6,z:1,radius:1,waterY:0}
];
test('native fauna rejects dry-water mismatches, obstructions and invalid site bounds',()=>{
 const valid=validateJeffersonFaunaSites(terrain,sites);assert.equal(valid.accepted.length,4);assert.equal(valid.rejected.length,0);
 const wetBird=validateJeffersonFaunaSites(terrain,[{id:'bad',species:'heron',x:2,z:0}]);assert.equal(wetBird.accepted.length,0);
 const dryFish=validateJeffersonFaunaSites(terrain,[{id:'bad',species:'perch',x:.4,z:0,radius:.2}]);assert.equal(dryFish.accepted.length,0);
 assert.equal(validateJeffersonFaunaSites({...terrain,obstructed:()=>true},sites).accepted.length,0);
 assert.equal(validateJeffersonFaunaSites({...terrain,bridge:()=>({active:true,t:0,side:0})},sites).accepted.length,0);
 assert.throws(()=>validateJeffersonFaunaSites(terrain,[sites[0],sites[0]]),/identity/);
 assert.throws(()=>validateJeffersonFaunaSites(terrain,[{...sites[2],radius:30}]),/Invalid/);
 assert.throws(()=>validateJeffersonFaunaSites(terrain,[{...sites[2],x:NaN}]),/Invalid/);
});
test('species silhouettes are finite native-scale geometry with distinct pigments and articulation',()=>{
 const signatures=new Set<string>();
 for(const species of ['heron','blackbird','bass','perch'] as const){
  const g=createJeffersonFaunaGeometry(species),p=g.getAttribute('position'),c=g.getAttribute('color'),f=g.getAttribute('faunaFlex');
  assert(p.count/3>1000&&p.count/3<5000);assert.equal(c.count,p.count);assert.equal(f.count,p.count);
  for(const a of [p,c,f,g.getAttribute('normal')])assert(Array.from(a.array).every(Number.isFinite));
  const size=g.boundingBox!.getSize(new T.Vector3());assert(size.length()>0&&size.length()<2);
  if(species==='heron')assert(size.y>1.3&&size.y<1.4);
  if(species==='blackbird')assert(size.y<.17&&size.z>.20&&size.z<.23);
  if(species==='bass')assert(size.z>.50&&size.z<.55);
  if(species==='perch')assert(size.z>.23&&size.z<.26);
  signatures.add(Array.from(c.array).slice(0,90).join(',')+p.count);g.dispose();
 }
 assert.equal(signatures.size,4);
});
test('complete animated fish bodies remain below water and within their validated swimming envelope',()=>{
 const plan=validateJeffersonFaunaSites(terrain,sites);
 for(const site of plan.accepted.filter(p=>p.species==='bass'||p.species==='perch')){
  const g=createJeffersonFaunaGeometry(site.species),maxY=g.boundingBox!.max.y;
  for(let i=0;i<1500;i++){
   const p=jeffersonFaunaPose(site,i*.2);assert(!terrain.land(p.x));assert(Math.hypot(p.x-site.x,p.z-site.z)<=site.radius+1e-9);
   assert(p.y+maxY<site.waterY-.45);assert([p.x,p.y,p.z,p.yaw].every(Number.isFinite));
  }
  g.dispose();
 }
});
test('elapsed animation freezes for reduced motion, guide pause and wall-clock gaps',()=>{
 const clock=new JeffersonFaunaClock();clock.tick(100,true);clock.tick(100.1,true);assert(Math.abs(clock.time-.1)<1e-9);
 const first=clock.time;clock.tick(110,false);clock.tick(111,false);assert.equal(clock.time,first);
 clock.tick(500,true);assert.equal(clock.time,first);clock.tick(500.1,true);assert(clock.time>first);
 const second=clock.time;clock.tick(900,true);clock.tick(NaN,true);assert.equal(clock.time,second);
});
test('instanced fauna honors every tier cap, reduced motion and resource disposal without terrain writes',()=>{
 const many:JeffersonFaunaSite[]=[];
 for(let i=0;i<20;i++)for(const species of ['heron','blackbird','bass','perch'] as const)many.push({id:species+i,species,x:species==='heron'||species==='blackbird'?-5-i*.02:5+i*.02,z:i*.05,radius:0});
 const scene=new T.Scene(),fauna=addJeffersonFauna(scene,Object.freeze(terrain),many,{listenToMotion:false});
 for(const tier of ['smooth','automatic','high'] as const){
  fauna.setQuality(tier);fauna.update(0,0,0);assert(fauna.stats.draws<=4);
  for(const s of ['heron','blackbird','bass','perch'] as const)assert.equal(fauna.stats.visible[s],Math.min(20,JEFFERSON_FAUNA_LIMITS[tier][s]));
 }
 fauna.update(.2,0,0);const before=fauna.animationSnapshot();assert(before.active>0);
 fauna.setReducedMotion(true);for(let i=1;i<=25;i++)fauna.update(.2+i*.1,0,0);
 const stopped=fauna.animationSnapshot();assert.equal(stopped.time,before.time);assert.equal(stopped.poseHash,before.poseHash);assert(stopped.reducedMotion);
 fauna.setReducedMotion(false);fauna.update(3,0,0);fauna.update(3.2,0,0);assert(fauna.animationSnapshot().time>stopped.time);
 fauna.update(3.4,1000,1000);assert.equal(fauna.stats.active,0);
 fauna.dispose();fauna.dispose();assert.equal(scene.children.length,0);
});
