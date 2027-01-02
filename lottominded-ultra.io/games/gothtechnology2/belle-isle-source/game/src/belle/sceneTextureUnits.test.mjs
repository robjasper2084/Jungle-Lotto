import {test} from 'node:test';
import assert from 'node:assert/strict';
import {WebGLUniforms} from 'three/src/renderers/webgl/WebGLUniforms.js';
import {installShadowMatrixCache} from './shadowMatrixCache.ts';

const sampler=0x8b5e;
const common=['dfgLUT','envMap','belleCloudNoise'];
const tex=name=>({name,type:sampler,size:1});
function fixture(maxTextures=16){
 const textures=new Map(),bindings=new Map(),locations=new Map();
 let issued=0,binds=0,reflections=0;
 const gl={
  ACTIVE_UNIFORMS:0x8b86,SAMPLER_2D_SHADOW:0x8b62,
  getProgramParameter(p){reflections++;return p.infos.length;},
  getActiveUniform(p,i){return p.infos[i];},
  getUniformLocation(p,name){return {p,name};},
  uniformMatrix4fv(){},uniform1i(location,slot){locations.set(location,slot);}
 };
 const units={allocateTextureUnit(){return issued++;},setTexture2D(t,i){
  if(bindings.get(i)!==t)binds++;
  bindings.set(i,t);
 }};
 const renderer={capabilities:{maxTextures},getContext:()=>gl,domElement:new EventTarget(),
  properties:{get:m=>m},dispose(){},renderBufferDirect(_c,_s,_g,m){
   issued=0;
   const root=m.currentProgram.getUniforms();
   for(const u of root.seq)if(u.type===sampler&&!u.size){
    if(!textures.has(u.id))textures.set(u.id,{id:u.id});
    u.setValue(gl,textures.get(u.id),units);
   }
   const slots={};
   for(const u of root.seq)if(u.type===sampler&&!u.size){
    const slot=locations.get(u.addr);
    assert.equal(bindings.get(slot),textures.get(u.id));
    slots[u.id]=slot;
   }
   assert.equal(issued,Object.keys(slots).length);
   return slots;
  }};
 function create(names,extra=[],standard=true){
  const root=new WebGLUniforms(gl,{infos:[...names.map(tex),...extra]});
  return {isMeshStandardMaterial:standard,currentProgram:{getUniforms:()=>root}};
 }
 const draw=m=>renderer.renderBufferDirect(null,null,null,m);
 return {create,draw,renderer,textures,binds:()=>binds,reflections:()=>reflections};
}
test('shared PBR samplers stay bound across layouts while all texture updates still reach Three',()=>{
 const f=fixture(),a=f.create([...common,'map']),b=f.create(['map',...common]);
 const cleanup=installShadowMatrixCache(f.renderer);
 f.draw(a);f.draw(b);
 const first=f.draw(a);assert.deepEqual(first,{dfgLUT:13,envMap:14,belleCloudNoise:15,map:3});
 assert.equal(f.draw(b).map,0);
 const start=f.binds();for(let i=0;i<15;i++){f.draw(a);f.draw(b);}
 assert.equal(f.binds(),start);
 f.textures.set('envMap',{changed:true});
 f.draw(a);assert.equal(f.binds(),start+1);assert.equal(f.reflections(),2);
 f.renderer.domElement.dispatchEvent(new Event('webglcontextlost'));
 assert.equal(f.draw(a).dfgLUT,0);
 f.renderer.domElement.dispatchEvent(new Event('webglcontextrestored'));
 f.draw(b);f.draw(a);assert.deepEqual(f.draw(a),first);
 cleanup();assert.equal(f.draw(a).dfgLUT,0);
});
test('unrecognized, large, shadow array and non-standard layouts retain original texture units',()=>{
 const f=fixture(),limited=fixture(15);
 for(const fixture of [f,limited])installShadowMatrixCache(fixture.renderer);
 for(const [h,m] of [[limited,limited.create(common)],[f,f.create(common,[],false)],
  [f,f.create([...common,...Array.from({length:11},(_,i)=>'map'+i)])],
  [f,f.create(common,[{name:'directionalShadowMap[0]',type:0x8b62,size:2}])],
  [f,f.create(common,[{name:'layers[0]',type:sampler,size:1}])],
  [f,f.create(common,[{name:'aux[0].volume',type:0x8b5f,size:1}])]]){
  const before=h.draw(m);assert.deepEqual(h.draw(m),before);assert.equal(before.dfgLUT,0);
 }
});
test('budget includes both r185 shadow assignments and excludes numeric light fields',()=>{
 const f=fixture();installShadowMatrixCache(f.renderer);
 for(const maps of [8,9]){
  const m=f.create([...common,...Array.from({length:maps},(_,i)=>'m'+i)],
   [{name:'directionalShadowMap[0]',type:0x8b62,size:1},{name:'spotLights[0].color',type:0x8b51,size:1}]);
  f.draw(m);assert.equal(f.draw(m).dfgLUT,maps===8?13:0);
 }
});
