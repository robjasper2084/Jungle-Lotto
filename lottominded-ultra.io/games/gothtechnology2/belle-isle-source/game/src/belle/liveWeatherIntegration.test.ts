import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {installWorldWeather} from './worldWeather.ts';
import {parseObservedWeather,snowIntensity} from './detroitObservedWeather.ts';
import type {ParkTerrain} from './terrain.ts';

test('blowing or drifting snow alone never creates fresh flakes or accumulation',()=>{
 for(const [textDescription,rawString,modifier] of [['Blowing Snow','BLSN','blowing'],['Drifting Snow','DRSN','drifting']]){
  const observation=parseObservedWeather({textDescription,presentWeather:[{weather:'snow',modifier,rawString}]});
  assert.equal(snowIntensity(observation),0);
 }
 assert.equal(parseObservedWeather({presentWeather:[{rawString:'+RASN'}]}).precipitation,'mixed');
});

test('mixed Detroit weather draws both types in one pool, then clears without stale snow',()=>{
 const scene=new T.Scene(),camera=new T.PerspectiveCamera();
 const terrain={height:()=>2,land:()=>true,raycastFlight:()=>null} as unknown as ParkTerrain;
 const world=installWorldWeather(scene,terrain,true);
 const frame={quality:'high' as const,running:true,reducedMotion:false,night:0};
 try{
  world.setLiveObservation(parseObservedWeather({textDescription:'Rain and Snow'}));
  world.update(.1,frame);
  for(const quality of ['high','smooth'] as const){
   world.prepareView(camera,quality);
   const p=world.getDiagnostics().rain;
   assert.ok(p.drops>0&&p.flakes>0);
   assert.equal(p.drops+p.flakes,p.active);
   assert.equal(p.draws,1);
   assert.ok(p.active<=(quality==='high'?720:180));
  }
  world.update(.1,{...frame,reducedMotion:true});world.prepareView(camera);
  assert.equal(world.getDiagnostics().rain.active,0);
  world.clearLiveObservation();world.configure({mode:'rain',rain:1});
  world.update(.1,frame);world.prepareView(camera);
  assert.equal(world.getDiagnostics().rain.flakes,0);
  assert.equal(world.getDiagnostics().rain.drops,Math.ceil(720*world.sample(0,0,0).rain));
  camera.position.set(170,4,80);camera.updateMatrixWorld();
  world.prepareView(camera);
  assert.equal(world.getDiagnostics().rain.drops,720);
 }finally{world.dispose();}
});
