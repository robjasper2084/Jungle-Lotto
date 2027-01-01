import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {WebGLUniforms} from 'three/src/renderers/webgl/WebGLUniforms.js';
import {WorldAtmosphere} from './worldAtmosphere.ts';

function prepare({shadows=0,custom=false}={}){
 const scene=new T.Scene(),mat=new T.MeshStandardMaterial();
 const sky=new WorldAtmosphere(scene,new T.Texture());
 scene.add(new T.Mesh(new T.BoxGeometry(),mat));sky.flush();
 const lib=T.ShaderLib.standard;
 const shader={uniforms:T.UniformsUtils.clone(lib.uniforms),numPointLights:4,numPointLightShadows:shadows,
  vertexShader:lib.vertexShader,fragmentShader:lib.fragmentShader+(custom?'\n// pointLights[0].position':'')};
 const original=shader.uniforms.pointLights;
 mat.onBeforeCompile(shader,{});sky.dispose();
 return {original,slot:shader.uniforms.pointLights,shader,limit:shader.uniforms.belleRoadLightCount};
}
const pool=()=>Array.from({length:4},(_,i)=>({position:new T.Vector3(1+i,2+i,3+i),color:new T.Color(0),distance:42,decay:2}));

test('guarded road lights keep stable positions only during exact blackout',()=>{
 const {slot,original}=prepare(),live=pool();
 slot.value=live;
 assert.notStrictEqual(slot,original);
 const dark=slot.value;
 assert.notStrictEqual(dark,live);
 assert.equal(dark.length,4);
 for(const [i,light] of live.entries()){
  light.position.x+=128;
  assert.strictEqual(slot.value,dark);
  assert.equal(slot.value[i].position.lengthSq(),0);
  assert.equal(light.position.x,129+i);
  for(const channel of ['r','g','b']){
   light.color[channel]=1e-12;
   assert.strictEqual(slot.value,live);
   assert.equal(slot.value[i].position.x,129+i);
   light.color[channel]=0;
  }
 }
 const replacement=pool();slot.value=replacement;
 replacement[0].color.r=1;
 assert.strictEqual(slot.value,replacement);
 assert.deepEqual(original.value,[]);
});

test('a projected shadow, extra light read, different pool or interior uses the live values',()=>{
 for(const options of [{shadows:1},{custom:true}]){
  const {slot,original}=prepare(options);assert.strictEqual(slot,original);
 }
 const {slot}=prepare();
 for(const values of [pool().slice(1),pool().concat(pool()),null,[]]){
  slot.value=values;assert.strictEqual(slot.value,values);
 }
 for(const replacement of [{distance:12},{decay:1},{color:new T.Color(0xffbb66)}]){
  const live=pool();Object.assign(live[2],replacement);slot.value=live;assert.strictEqual(slot.value,live);
 }
});

test('only the complete black road pool skips the four unshadowed iterations',()=>{
 const {slot,limit,shader}=prepare(),lights=pool();
 assert.ok(limit);
 assert.match(shader.fragmentShader,/uniform int belleRoadLightCount;/);
 assert.match(shader.fragmentShader,/for \(int i = 0; i < belleRoadLightCount; \+\+i\) \{\s+if \(pointLights\[i\]\.color == vec3\(0\.0\)\) continue;/);
 for(const mask of [0,1,2,4,8,3,5,6,7,9,10,11,12,13,14,15,0]){
  slot.value=lights;
  for(const [i,l]of lights.entries())l.color.setRGB(0,0,mask&(1<<i)?1e-12:0);
  assert.equal(limit.value,mask?4:0);
 }
 lights[0].decay=1;
 assert.equal(limit.value,4);
 for(const value of [null,[],[null],pool().slice(1),pool().concat(pool())]){
  slot.value=value;assert.equal(limit.value,4);
 }
 for(const options of [{shadows:1},{custom:true}]){
  const skipped=prepare(options);
  assert.equal(skipped.limit,undefined);
  assert.doesNotMatch(skipped.shader.fragmentShader,/belleRoadLightCount/);
 }
});

test('r185 uploads the loop limit with the light uniforms in either reflection order',()=>{
 for(const reverse of [false,true]){
  const {slot,limit}=prepare(),lights=pool(),writes=[];
  assert.ok(limit);
  slot.value=lights;
  const ids=['belleRoadLightCount','pointLights[0].color'];
  if(reverse)ids.reverse();
  const gl={getProgramParameter:()=>ids.length,getActiveUniform:(_,i)=>({name:ids[i],size:1,type:ids[i]==='belleRoadLightCount'?0x1404:0x8b51}),
   getUniformLocation:(_,name)=>name,uniform1i:(_,value)=>writes.push(value),uniform3f(){}};
  const uniforms=new WebGLUniforms(gl,{});
  const send=()=>WebGLUniforms.upload(gl,uniforms.seq,{pointLights:slot,belleRoadLightCount:limit},{});
  send();send();
  slot.needsUpdate=false;lights[3].color.g=.25;send();
  assert.deepEqual(writes,[0]);
  slot.needsUpdate=true;send();send();
  lights[3].color.g=0;send();
  assert.deepEqual(writes,[0,4,0]);
 }
});
