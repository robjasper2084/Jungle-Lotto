import test from 'node:test';
import assert from 'node:assert/strict';
import {LIVING_SPECIES,planLivingFauna,livingPose,planUtilityAccess,proposedHumpHeight} from './livingIslandPlan.ts';

test('supplemental fauna uses deterministic distributed sites and includes all four species',()=>{
 const anchors=Array.from({length:16},(_,i)=>[i*150,150,0]);
 const sites=planLivingFauna(anchors,()=>true);
 assert.equal(sites.length,16);
 assert.deepEqual(new Set(sites.map(s=>s.species)),new Set(LIVING_SPECIES));
 assert.deepEqual(sites,planLivingFauna(anchors,()=>true));
 for(const s of sites)for(let t=0;t<120;t+=.125){
  const p=livingPose(s,t);
  assert.ok(Math.hypot(p.x-s.x,p.z-s.z)<=s.radius);
  assert.ok(p.up>=0&&Number.isFinite(p.yaw));
 }
});
test('fauna rejects blocked envelopes and duplicate cells',()=>{
 assert.equal(planLivingFauna([[0,0,0]],()=>false).length,0);
 assert.equal(planLivingFauna([[0,0,0]],(x,z)=>Math.abs(Math.hypot(x,z)-8)<.1).length,0);
 assert.equal(planLivingFauna([[10,10,0],[11,11,1]],()=>true).length,1);
});
test('utility access does not choose bridges, main roads or dirt paths and honors clearance',()=>{
 const road={id:'local',name:'Local',points:[[0,0],[100,0]],width:8,foot:false,bridge:false,surface:'asphalt',highway:'residential'};
 const walk={...road,id:'walk',points:[[0,100],[100,100]],width:2,foot:true,highway:'footway',surface:'concrete'};
 const candidates=[road,walk,{...road,id:'bridge',bridge:true},{...road,id:'arterial',highway:'secondary'},{...walk,id:'dirt',surface:'dirt'}];
 assert.deepEqual(planUtilityAccess(candidates,()=>true).map(s=>s.kind),['road-cover','walk-access']);
 assert.deepEqual(planUtilityAccess(candidates,()=>false),[]);
});
test('proposed hump profile is smooth, bounded and flush at both ends; design only',()=>{
 assert.equal(proposedHumpHeight(0),.08);
 assert.equal(proposedHumpHeight(-1.8),0);assert.equal(proposedHumpHeight(1.8),0);
 for(let d=0;d<=2;d+=.01){assert.equal(proposedHumpHeight(d),proposedHumpHeight(-d));assert.ok(proposedHumpHeight(d)>=0&&proposedHumpHeight(d)<=.08);}
});
