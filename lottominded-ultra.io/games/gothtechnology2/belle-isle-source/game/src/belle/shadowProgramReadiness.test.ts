import test from 'node:test';
import assert from 'node:assert/strict';
import {finishWarmShadowPrograms,type PendingShadowProgram} from './shadowProgramReadiness.ts';

function fakeGL(options:{parallel?:boolean;cycles?:number;link?:boolean;lost?:boolean}={}){
  const gl={LINK_STATUS:35714,flushCount:0,statusCalls:[] as number[],complete:0,
    getExtension:(n:string)=>n==='KHR_parallel_shader_compile'&&options.parallel?{COMPLETION_STATUS_KHR:37297}:null,
    isContextLost:()=>!!options.lost,
    flush(){this.flushCount++},
    getProgramParameter(_program:WebGLProgram,pname:number){
      this.statusCalls.push(pname);
      return pname===37297?this.complete>=(options.cycles??0):options.link!==false;
    }
  };
  return gl;
}
const programs=(n=1)=>Array.from({length:n},(_,i)=>({program:{id:i} as unknown as WebGLProgram,getUniforms:()=>i}));

test('prepares only supplied programs, without a draw or shader compilation call',async()=>{
  const gl=fakeGL({parallel:true,cycles:2});let now=0,uniforms=0;
  const entries:PendingShadowProgram[]=programs(2).map(p=>({...p,getUniforms(){uniforms++}}));
  const n=await finishWarmShadowPrograms(gl as never,entries,{clock:()=>now,sleep:async()=>{now+=2;gl.complete++},deadlineMs:10});
  assert.equal(n,2);assert.equal(gl.flushCount,1);assert.equal(uniforms,2);
  assert.ok(gl.statusCalls.includes(37297));assert.equal(gl.statusCalls.filter(x=>x===35714).length,2);
});
test('duplicates are reflected once and no programs cause no GL calls',async()=>{
  const gl=fakeGL();let n=0;const p={program:programs()[0].program,getUniforms(){n++}};
  assert.equal(await finishWarmShadowPrograms(gl as never,[]),0);assert.equal(gl.flushCount,0);
  assert.equal(await finishWarmShadowPrograms(gl as never,[p,p]),1);assert.equal(n,1);
});
test('without extension uses original link-status check under preparation lock',async()=>{
  const gl=fakeGL({parallel:false});const result=await finishWarmShadowPrograms(gl as never,programs());
  assert.equal(result,1);assert.deepEqual(gl.statusCalls,[35714]);
});
test('failed link and lost context are explicit failures, not fallback success',async()=>{
  await assert.rejects(finishWarmShadowPrograms(fakeGL({link:false}) as never,programs()),/failed to link/);
  await assert.rejects(finishWarmShadowPrograms(fakeGL({lost:true}) as never,programs()),/context lost/);
});
test('never silently accepts unfinished programs after deadline',async()=>{
  const gl=fakeGL({parallel:true,cycles:100});let now=0;
  await assert.rejects(finishWarmShadowPrograms(gl as never,programs(),{clock:()=>now,sleep:async()=>{now+=3},deadlineMs:5}),/timed out/);
  await assert.rejects(finishWarmShadowPrograms(gl as never,programs(),{deadlineMs:0}),/Invalid/);
});
