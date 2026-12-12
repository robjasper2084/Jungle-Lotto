import test from 'node:test';import assert from 'node:assert/strict';
import {WakeHistory,smoothHelm,jetPower,hullSprayStrength} from './boatEffectsState.ts';
import {boatAudioTargets,DEFAULT_AUDIO} from './belleAudioPolicy.ts';
import * as T from 'three';
import {BoatWake} from './boatWake.ts';
import {registerDisplayedWater} from './displayedWater.ts';
import type {ParkMap,ParkTerrain} from './terrain.ts';
import {BoatController} from './boatController.ts';

for(const kind of ['jetski','hydroplane','offshore'] as const){
 test(kind+' sheds a widening, turning wake on contact only, within the fixed strip',t=>{
  const scene=new T.Scene(),water=registerDisplayedWater(scene,{island:[],mainland:[],water:[]} as unknown as ParkMap);
  water.adaptive=true;
  const trail=new BoatWake(scene,true),sim=new BoatController({} as ParkTerrain,undefined,kind,water);
  t.after(()=>trail.dispose());
  sim.reset(0,0,0);
  sim.pose.speed=sim.profile.maxSpeed;sim.telemetry.planing=1;sim.telemetry.yawRate=.3;
  for(let i=0;i<90;i++){
   const dist=sim.pose.speed*i*.1;
   sim.pose.x=.8*dist;sim.pose.z=.6*dist;sim.pose.heading=Math.atan2(.8,.6);
   water.forView(i,sim.pose.x,sim.pose.z);trail.update(.1,sim,true);
   assert.equal(trail.diagnostics().omittedTriangles,0,'lost water contact tris at step '+i);
  }
  const h=trail.history,last=h.at(h.count-1)!;
  assert(last.width>sim.profile.beam&&last.fan===1&&(last.carve??0)>0);
  const mesh=scene.children[0] as T.Mesh<T.BufferGeometry,T.ShaderMaterial>;
  assert(mesh.material.fragmentShader.includes('wakeFoam('));
  sim.waveState.airborne=true;sim.pose.z+=2;trail.update(.1,sim,true);
  assert.equal(h.at(h.count-1),last);
  sim.waveState.airborne=false;sim.pose.z+=2;trail.update(.1,sim,true);
  assert.notEqual(h.at(h.count-1)!.chain,last.chain);
 });
}

test('river pilot shares the contact strip, stops depositing foam off the surface and resumes without chords',t=>{
 const scene=new T.Scene();
 const water=registerDisplayedWater(scene,{island:[],mainland:[],water:[]} as unknown as ParkMap);
 const trail=new BoatWake(scene,true),h=trail.history;
 t.after(()=>trail.dispose());
 const step=(z:number,depth=0,alt=0,speed=8,reduced=false)=>{
  water.forView(h.time+.1,0,z);
  trail.updateSub(.1,{x:0,z,heading:0,depth},speed,alt,1,reduced);
 };
 for(let i=0;i<14;i++)step(i*.8);
 assert.equal(scene.children.length,1);
 const mesh=scene.children[0] as T.Mesh;
 assert(mesh.visible&&mesh.geometry.drawRange.count>0);
 const pos=mesh.geometry.getAttribute('position');
 for(let i=0;i<mesh.geometry.drawRange.count;i++)
  assert(Math.abs(pos.getY(i)-water.height(pos.getX(i),pos.getZ(i))-.012)<1e-5);
 const count=h.count,first=h.at(count-1)!;
 step(11,.7);step(12,0,2);step(13,0,0,0);step(14,0,0,8,true);
 assert.equal(h.count,count);
 step(15,.4);
 assert.notEqual(h.at(count)!.chain,first.chain);
 assert(h.at(count)!.power>0&&h.at(count)!.power<first.power);
 step(14,0,0,-3);
 assert.notEqual(h.at(count+1)!.chain,h.at(count)!.chain);
 assert(h.at(count+1)!.z>14);
 trail.endSub();
 for(let i=0;i<92;i++)trail.update(.1,undefined,true);
 assert(!mesh.visible&&h.count===0);
});
test('full-speed turn spray stays inside the contact allocation and tapers after a breach',t=>{
 const scene=new T.Scene(),water=registerDisplayedWater(scene,{island:[],mainland:[],water:[]} as unknown as ParkMap);
 water.adaptive=true;
 const trail=new BoatWake(scene,true);
 t.after(()=>trail.dispose());
 const mesh=scene.children[0] as T.Mesh<T.BufferGeometry,T.ShaderMaterial>;
 const opacity=mesh.geometry.getAttribute('opacity');
 for(let i=0;i<110;i++){
  const x=.64*i,z=.48*i;
  water.forView(i,x,z);
  trail.updateSub(.1,{x,z,heading:Math.atan2(.64,.48),depth:0},8,i>=90&&i<99?1:0,1,false,.9);
  assert.equal(trail.diagnostics().omittedTriangles,0);
 }
 assert.equal(mesh.geometry.getAttribute('opacity'),opacity);
 assert(mesh.material.uniforms.subWake.value);
 const positions=mesh.geometry.getAttribute('position');
 let nose=-Infinity,alpha=1;
 for(let i=0;i<mesh.geometry.drawRange.count;i++){
  const dist=positions.getX(i)*.8+positions.getZ(i)*.6;
  if(dist>nose){nose=dist;alpha=opacity.getX(i);}
  assert(dist<73||dist>76,'wake bridged the airborne interval');
 }
 assert.equal(alpha,0);
});
test('wake stays in world space, bounds memory and expires after the boat leaves',()=>{
 const h=new WakeHistory();for(let i=0;i<500;i++){h.advance(.02);h.add(i,Math.sin(i*.02)*10,0,4,1);}
 assert.equal(h.count,128);assert.equal(h.samples.length,128);const first={...h.at(0)!};h.advance(.02);assert.deepEqual(h.at(0),first);
 for(let i=0;i<100;i++)h.advance(.1);assert.equal(h.count,0);
});
test('teleport and boat switch break the wake instead of drawing across the island',()=>{
 const h=new WakeHistory();h.add(0,0,0,4,1);h.advance(.1);h.add(0,3,0,4,1);assert.equal(h.at(0)!.chain,h.at(1)!.chain);
 h.add(1000,1000,0,4,1);assert.notEqual(h.at(1)!.chain,h.at(2)!.chain);h.break();h.add(1001,1000,0,2,1);assert.notEqual(h.at(2)!.chain,h.at(3)!.chain);
 const count=h.count;h.add(NaN,0,0,4,1);assert.equal(h.count,count);
});
test('helm is smooth, rate independent and settles without overshoot',()=>{
 const advance=(hz:number)=>{let a=0;for(let i=0;i<hz;i++)a=smoothHelm(a,1,1/hz);return a;};
 assert(Math.abs(advance(30)-advance(120))<1e-10);assert(smoothHelm(0,1,1/60)>-.85);
 let a=advance(60);for(let i=0;i<120;i++)a=smoothHelm(a,0,1/60);assert(Math.abs(a)<1e-8);assert.equal(smoothHelm(.2,1,0),.2);
});
test('jet power and sound honor throttle, mute, volume and active state',()=>{
 const p={throttle:1,powerPercent:80,speed:20,hydroplane:true},prefs={...DEFAULT_AUDIO,effects:true};
 assert.equal(jetPower(p),.8);assert.equal(jetPower({...p,throttle:0}),0);assert.equal(jetPower({...p,throttle:-1}),0);
 const zero=(v:ReturnType<typeof boatAudioTargets>)=>Object.entries(v).filter(([k])=>k.endsWith('Gain')).every(([,v])=>v===0);
 assert(zero(boatAudioTargets(p,true,DEFAULT_AUDIO)));assert(zero(boatAudioTargets(p,false,prefs)));assert(zero(boatAudioTargets(p,true,{...prefs,effectsVolume:0})));
 assert(boatAudioTargets(p,true,prefs).motorHz>boatAudioTargets({...p,powerPercent:10},true,prefs).motorHz);
 assert.equal(boatAudioTargets({...p,throttle:0},true,prefs).motorGain,0);
});
test('hull contact foam responds to turns, acceleration and vertical impact',()=>{
 const p={speed:20,throttle:1,powerPercent:70,yawRate:0,acceleration:0,verticalAcceleration:0},base=hullSprayStrength(p);
 assert.equal(hullSprayStrength({...p,speed:0}),0);
 for(const extra of [{yawRate:.3},{acceleration:4},{verticalAcceleration:3}])assert(hullSprayStrength({...p,...extra})>base);
 assert.equal(hullSprayStrength({...p,speed:100,verticalAcceleration:100}),1);
});
