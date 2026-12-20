import test from 'node:test';
import assert from 'node:assert/strict';
import {WebGLUniforms} from 'three/src/renderers/webgl/WebGLUniforms.js';
import {installShadowMatrixCache} from './shadowMatrixCache.ts';

test('late non-finite input never leaves a partially overwritten shadow or water snapshot eligible',()=>{
 for(const [name,type,size,width] of [['directionalShadowMatrix',0x8b5c,1,16],['riverRipples',0x8b52,12,4]]){
  const uploads=[],location={};
  const gl={
   getProgramParameter:()=>1,getActiveUniform:()=>({name:name+'[0]',type,size}),
   getUniformLocation:()=>location,
   uniformMatrix4fv(addr,transpose,data){assert.equal(transpose,false);uploads.push(Array.from(data));},
   uniform4fv(addr,data){uploads.push(Array.from(data));},
  };
  const uniforms=new WebGLUniforms(gl,{}),program={getUniforms:()=>uniforms};
  const renderer={getContext:()=>gl,properties:{get:()=>({currentProgram:program})},renderBufferDirect(){},dispose(){}};
  const cleanup=installShadowMatrixCache(renderer);
  renderer.renderBufferDirect(null,null,null,{});
  const data=new Float32Array(width*size).fill(1),last=data.length-1;
  const send=()=>uniforms.map[name].setValue(gl,data);
  for(const invalid of [NaN,Infinity,-Infinity]){
   send();send();
   const before=uploads.length;
   data[0]++;data[last]=invalid;
   send();send();
   assert.equal(uploads.length,before+2);
   data[last]=1;
   send();send();
   assert.equal(uploads.length,before+3);
   assert.deepEqual(uploads.at(-1),Array.from(data));
  }
  cleanup();
 }
});
