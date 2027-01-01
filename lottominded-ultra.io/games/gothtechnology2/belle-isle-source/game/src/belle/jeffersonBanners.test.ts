import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import * as T from 'three';
import {alignScottMap} from './fountainLayout.ts';
import {prepareWaterfrontMap} from './waterfrontPlan.ts';
import {prepareCoastGuardMap} from './coastGuard.ts';
import type {ParkMap} from './terrain.ts';
import {planStreetLights} from './streetLightPlan.ts';
import {jeffersonBanners} from './jeffersonBanners.ts';

test('all 23 banners are anchored on separate existing road lamps, below the arms',()=>{
 const map:ParkMap=JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8'));
 alignScottMap(map);prepareCoastGuardMap(map);prepareWaterfrontMap(map);
 const lamps=planStreetLights(map).filter(l=>l.kind==='road');
 const mesh=jeffersonBanners({value:0},{value:0}),m=new T.Matrix4();
 const used=new Set(),names=new Map(map.roads.map(r=>[r.id,r.name]));
 assert.equal(mesh.count,23);
 mesh.geometry.computeBoundingBox();
 const box=mesh.geometry.boundingBox!;
 assert.ok(Math.abs(box.max.x-box.min.x-.86)<.0001);
 assert.ok(Math.abs(box.max.y-box.min.y-2.05)<.0001);
 // Even the inner corners must overlap the inscribed radius of the
 // narrowest end of the tapered, six-sided 75 mm streetlamp shaft.
 assert.ok(Math.hypot(box.min.x,box.max.z)<.075*Math.cos(Math.PI/6));
 for(let i=0;i<mesh.count;i++){
  mesh.getMatrixAt(i,m);
  const [x,y,z]=new T.Vector3().setFromMatrixPosition(m).toArray();
  const pole=lamps.find(l=>Math.hypot(l.x-x,l.z-z)<.0001);
  assert.ok(pole);
  assert.ok(!used.has(pole));used.add(pole);
  assert.equal(names.get(pole.road),i<10?'East Jefferson Avenue':'East Grand Boulevard');
  assert.ok(Math.abs(y-pole.y-(i<10?5.375:4.935))<.0001);
  assert.ok(y+box.max.y<pole.y+pole.height-.2);
  assert.ok(Math.hypot(pole.dx-m.elements[0],pole.dz-m.elements[2])<.0001);
 }
});

test('street banner wind, shadows and reduced motion share the district clock',()=>{
 const seconds={value:24},motion={value:1},mesh=jeffersonBanners(seconds,motion);
 assert.ok(mesh.castShadow&&mesh.receiveShadow);
 for(const [material,key] of [[mesh.material,'standard'],[mesh.customDepthMaterial!,'depth'],[mesh.customDistanceMaterial!,'distance']] as const){
  const shader={vertexShader:T.ShaderLib[key].vertexShader,uniforms:{}} as Parameters<T.Material['onBeforeCompile']>[0];
  material.onBeforeCompile(shader,{} as T.WebGLRenderer);
  assert.equal(shader.uniforms.jfTime,seconds);
  assert.equal(shader.uniforms.jfMotion,motion);
  assert.match(shader.vertexShader,/float reach=max\(0\.,position.x-\.11\)/);
  assert.match(shader.vertexShader,/transformed.z\+=reach\*wave/);
 }
});
