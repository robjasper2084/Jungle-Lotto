import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {createSeabreacherZVisual} from './seabreacherZVisual.mjs';

test('production hull sheets retain their shader and live control-surface transforms',()=>{
 const visual=createSeabreacherZVisual();
 try{
  const hull=visual.root.getObjectByName('Streamlined outer hull').material;
  const shader={uniforms:{},vertexShader:T.ShaderLib.standard.vertexShader,fragmentShader:T.ShaderLib.standard.fragmentShader};
  hull.onBeforeCompile(shader);
  assert.match(hull.customProgramCacheKey(),/-drainingHull$/);
  assert.match(shader.fragmentShader,/hullWet/);
  const state={pose:{x:1,z:2,depth:3,heading:.4},pitch:.2,roll:-.1,plane:.6,helm:-.3,alt:2,up:1};
  assert.equal(visual.apply(state,.5,1/60,12),true);
  assert.equal(shader.uniforms.hullWet.value,.56+.05);
  assert.equal(shader.uniforms.drainTime.value,12);
  assert.deepEqual(visual.root.position.toArray(),[1,-2.5,2]);
  const body=visual.root.getObjectByName('Dolphin chassis');
  assert.equal(body.rotation.x,-.2);assert.equal(body.rotation.z,-.1);
  for(const side of [-1,1]){
   assert.equal(body.getObjectByName('Pectoral hydrofoil '+side).rotation.x,.21*.6+side*.13*-.3);
   assert.equal(body.getObjectByName('Tail elevator '+side).rotation.x,-.16*.6);
  }
 }finally{visual.dispose();}
});

test('experimental preview opts out of the production hull shader while retaining airborne placement',()=>{
 const visual=createSeabreacherZVisual({hullSheet:false});
 try{
  const hull=visual.root.getObjectByName('Streamlined outer hull').material;
  assert.equal(hull.onBeforeCompile,T.Material.prototype.onBeforeCompile);
  assert.equal(hull.customProgramCacheKey,T.Material.prototype.customProgramCacheKey);
  const shader={uniforms:{},vertexShader:T.ShaderLib.standard.vertexShader,fragmentShader:T.ShaderLib.standard.fragmentShader};
  hull.onBeforeCompile(shader);
  assert.equal(shader.uniforms.hullWet,undefined);
  assert.equal(shader.vertexShader,T.ShaderLib.standard.vertexShader);
  assert.equal(shader.fragmentShader,T.ShaderLib.standard.fragmentShader);
  const state={pose:{x:1,z:2,depth:0,heading:.4},pitch:.2,porpoising:{state:'Airborne',worldHeight:3.25}};
  assert.equal(visual.apply(state,.5),true);
  assert.deepEqual(visual.root.position.toArray(),[1,3.25,2]);
  assert.equal(visual.root.getObjectByName('Dolphin chassis').rotation.x,-.2);
  assert.equal(hull.onBeforeCompile,T.Material.prototype.onBeforeCompile);
 }finally{visual.dispose();}
});
