import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {WebGLUniforms} from 'three/src/renderers/webgl/WebGLUniforms.js';
import {WorldAtmosphere} from './worldAtmosphere.ts';
import {VehicleHeadlamp} from './vehicles/headlamp.ts';

function prepare({physical=false,modify=()=>{}}={}){
 const scene=new T.Scene(),mat=physical?new T.MeshPhysicalMaterial():new T.MeshStandardMaterial();
 const sky=new WorldAtmosphere(scene,new T.Texture());
 scene.add(new T.Mesh(new T.BoxGeometry(),mat));sky.flush();
 const lib=physical?T.ShaderLib.physical:T.ShaderLib.standard;
 const shader={uniforms:T.UniformsUtils.clone(lib.uniforms),numSpotLights:1,numSpotLightShadows:0,numSpotLightMaps:0,
  vertexShader:lib.vertexShader,fragmentShader:lib.fragmentShader};
 modify(shader);
 const original=shader.uniforms.spotLights;
 mat.onBeforeCompile(shader,{});sky.dispose();
 return {original,slot:shader.uniforms.spotLights,shader};
}
function pool(){
 const {light}=new VehicleHeadlamp(new T.Scene());
 return [{position:new T.Vector3(1,2,3),direction:new T.Vector3(1,0,0),color:light.color.clone().multiplyScalar(light.intensity),
  distance:light.distance,decay:light.decay,coneCos:Math.cos(light.angle),penumbraCos:Math.cos(light.angle*(1-light.penumbra))}];
}

test('only the guarded r185 inactive headlamp position stays still, with immediate in-place and replacement updates',()=>{
 for(const physical of [false,true]){
  const {slot,original}=prepare({physical}),live=pool();
  assert.notStrictEqual(slot,original);
  slot.value=live;
  const dark=slot.value;
  assert.notStrictEqual(dark,live);
  const [light]=live;
  for(const channel of ['r','g','b']){
   light.position.x+=13;light.direction=new T.Vector3(0,1,0);light.color=new T.Color(0);
   assert.strictEqual(slot.value,dark);
   assert.equal(dark[0].position.lengthSq(),0);
   for(const field of Object.keys(light))if(field!=='position')assert.strictEqual(dark[0][field],light[field]);
   light.color[channel]=1e-12;
   assert.strictEqual(slot.value,live);
   assert.strictEqual(slot.value[0].position,light.position);
  }
  assert.equal(light.position.x,40);
  const other=pool();other[0].color.r=1;slot.value=other;
  assert.strictEqual(slot.value,other);
  other[0].color.r=0;assert.strictEqual(slot.value,dark);
  assert.deepEqual(original.value,[]);
 }
});
test('shadows, maps, other counts, incompatible slots and extra direct or indirect shader reads keep the original uniform',()=>{
 for(const modify of [
  s=>s.numSpotLights=0,s=>s.numSpotLights=2,s=>s.numSpotLightShadows=1,s=>s.numSpotLightMaps=1,
  s=>delete s.numSpotLightMaps,s=>delete s.numSpotLightShadows,
  s=>s.vertexShader+='\n// spotLights[0].position',s=>s.fragmentShader+='\n// spotLights[0].position',
  s=>s.fragmentShader+='\n// spotLight.position',s=>s.fragmentShader=s.fragmentShader.replace('#include <lights_fragment_begin>',''),
  s=>s.uniforms.spotLights={value:[]},s=>s.uniforms.spotLights.value=pool(),
  s=>Object.defineProperty(s.uniforms.spotLights,'value',{get(){throw Error('custom accessor read');}}),
  s=>delete s.uniforms.spotLights
 ]){
  const {slot,original}=prepare({modify});assert.strictEqual(slot,original,String(modify));
 }
});
test('other, changed or malformed lights always use their original arrays',()=>{
 const {slot}=prepare();
 for(const value of [null,[],[null],{},[...pool(),...pool()]]){
  slot.value=value;assert.strictEqual(slot.value,value);
 }
 for(const change of [{distance:25},{decay:2},{coneCos:0},{penumbraCos:0},{direction:null},{position:null},{color:null},{color:new T.Color(0xffbb66)}]){
  const live=pool();slot.value=live;
  assert.notStrictEqual(slot.value,live);
  Object.assign(live[0],change);assert.strictEqual(slot.value,live);
 }
});
test('r185 WebGLUniforms suppresses only black position calls and resumes on the same lit upload',()=>{
 const names=['position','direction','color','distance','decay','coneCos','penumbraCos'];
 function trace(wrapped){
  const ids=names.map(k=>'spotLights[0].'+k),calls=[];
  const gl={getProgramParameter:()=>ids.length,getActiveUniform:(_,i)=>({name:ids[i],size:1,type:i<3?0x8b51:0x1406}),
   getUniformLocation:(_,k)=>k,uniform3f:(id,...xyz)=>calls.push([frame,id,...xyz]),uniform1f:(id,x)=>calls.push([frame,id,x])};
  const {slot,original}=prepare(),target=wrapped?slot:original;
  const uniforms=new WebGLUniforms(gl,{}),live=pool();
  target.value=live;
  for(var frame=0;frame<1000;frame++){
   const l=live[0];
   l.position.x=frame+1;
   l.direction.y=frame*.001;
   l.color.r=frame>=500&&frame<750?1e-12:0;
   uniforms.setValue(gl,'spotLights',target.value,{});
   assert.equal(l.position.x,frame+1);
  }
  return calls;
 }
 const before=trace(false),after=trace(true),isPos=c=>c[1].endsWith('.position');
 assert.deepEqual(before.filter(c=>!isPos(c)),after.filter(c=>!isPos(c)));
 assert.equal(before.filter(isPos).length,1000);
 assert.equal(after.filter(isPos).length,252);
 assert.deepEqual(after.filter(isPos).slice(1,-1),before.filter(isPos).slice(500,750));
});
