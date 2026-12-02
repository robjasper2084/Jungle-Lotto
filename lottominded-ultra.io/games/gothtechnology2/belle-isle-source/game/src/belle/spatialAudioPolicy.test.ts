import test from 'node:test';
import assert from 'node:assert/strict';
import {seasonalBiomeMix,spatialVoiceTargets,nearestBiomeEmitters,UtilityContactTracker,type BiomeEmitter} from './spatialAudioPolicy.ts';
test('season and hour follow dawn and nocturnal rhythms, suppress winter insects',()=>{
 assert.ok(seasonalBiomeMix(7,7).birds>seasonalBiomeMix(23,7).birds);
 assert.ok(seasonalBiomeMix(23,7).insects>seasonalBiomeMix(12,7).insects);
 assert.equal(seasonalBiomeMix(23,1).insects,0);
 assert.deepEqual(seasonalBiomeMix(-1,7),seasonalBiomeMix(23,7));
});
test('distance and occlusion independently dampen and filter, mute is absolute',()=>{
 const near=spatialVoiceTargets('birds',2,0,1,1),far=spatialVoiceTargets('birds',35,0,1,1),blocked=spatialVoiceTargets('birds',2,1,1,1);
 assert.ok(near.gain>far.gain&&near.cutoff>far.cutoff&&near.gain>blocked.gain&&near.cutoff>blocked.cutoff);
 assert.equal(spatialVoiceTargets('birds',55,0,1,1).gain,0);
 assert.equal(spatialVoiceTargets('birds',2,0,1,0).gain,0);
 assert.equal(spatialVoiceTargets('birds',2,0,1,1,0).gain,0);
});
test('nearest emitter per kind is bounded and uses three-dimensional distance',()=>{
 const e:BiomeEmitter[]=[{id:'high',kind:'birds',x:0,y:12,z:0},{id:'near',kind:'birds',x:3,y:0,z:0},{id:'far',kind:'water',x:80,y:0,z:0},{id:'water',kind:'water',x:6,y:0,z:0}];
 assert.deepEqual(nearestBiomeEmitters({x:0,y:0,z:0},e).map(s=>s.id),['near','water']);
});
test('actual swept cover crossing, no repeated overlap or teleport or airborne contact',()=>{
 const tracker=new UtilityContactTracker([{x:0,z:0,radius:.36,kind:'road-cover'},{x:0,z:8,radius:.36,kind:'walk-access'}]);
 const f=(x:number,time:number,grounded=true,z=0)=>tracker.update({x,z,speed:10,time,grounded});
 assert.equal(f(-1,0),0);assert.ok(f(0,100)>0);assert.equal(f(.2,120),0);assert.equal(f(1,200),0);
 tracker.reset();assert.equal(f(-1,300),0);assert.equal(f(1,400,false),0);
 tracker.reset();assert.equal(f(-20,500),0);assert.equal(f(20,600),0);
 tracker.reset();assert.equal(f(-1,700,true,8),0);assert.equal(f(1,900,true,8),0);
 tracker.reset();assert.equal(f(-1,1000),0);assert.ok(f(1,1200)>0);
});
