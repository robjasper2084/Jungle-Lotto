import test from 'node:test';
import assert from 'node:assert/strict';
import {beginWarmupProgramBatch,finishWarmShadowPrograms,type PendingShadowProgram} from './shadowProgramReadiness.ts';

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

test('rejects a late successful synchronous link before reflection',async()=>{
  const gl=fakeGL();let now=0,reflections=0;
  const original=gl.getProgramParameter.bind(gl);
  gl.getProgramParameter=(p,mode)=>{const result=original(p,mode);now=11;return result;};
  const entries=programs().map(p=>({...p,getUniforms(){reflections++;}}));
  await assert.rejects(finishWarmShadowPrograms(gl as never,entries,{clock:()=>now,deadlineMs:10}),/timed out/);
  assert.equal(reflections,0);
});
test('rejects a final uniform reflection that reaches the deadline',async()=>{
  const gl=fakeGL();let now=0;
  const entries=programs().map(p=>({...p,getUniforms(){now=10;}}));
  await assert.rejects(finishWarmShadowPrograms(gl as never,entries,{clock:()=>now,deadlineMs:10}),/timed out/);
});
test('rejects context lost during final reflection',async()=>{
  const options={lost:false};const gl=fakeGL(options);
  const entries=programs().map(p=>({...p,getUniforms(){options.lost=true;}}));
  await assert.rejects(finishWarmShadowPrograms(gl as never,entries),/context lost/);
});
test('rejects late parallel completion before synchronous link query',async()=>{
  const gl=fakeGL({parallel:true});let now=0;
  const original=gl.getProgramParameter.bind(gl);
  gl.getProgramParameter=(p,mode)=>{const result=original(p,mode);now=11;return result;};
  await assert.rejects(finishWarmShadowPrograms(gl as never,programs(),{clock:()=>now,deadlineMs:10}),/timed out/);
  assert.deepEqual(gl.statusCalls,[37297]);
});
test('does not query again after polling sleep consumes the deadline',async()=>{
  const gl=fakeGL({parallel:true,cycles:1});let now=0;
  await assert.rejects(finishWarmShadowPrograms(gl as never,programs(),{clock:()=>now,sleep:async()=>{now=10;gl.complete++;},deadlineMs:10}),/timed out/);
  assert.deepEqual(gl.statusCalls,[37297]);
});
test('does not reflect another program after context loss during link',async()=>{
  const options={lost:false};const gl=fakeGL(options);let reflections=0;
  const original=gl.getProgramParameter.bind(gl);
  gl.getProgramParameter=(p,mode)=>{const result=original(p,mode);options.lost=true;return result;};
  const entries=programs(2).map(p=>({...p,getUniforms(){reflections++;}}));
  await assert.rejects(finishWarmShadowPrograms(gl as never,entries),/context lost/);
  assert.equal(reflections,0);assert.deepEqual(gl.statusCalls,[35714]);
});


test('context loss and restoration invalidate the same context during polling',async()=>{
 const gl=fakeGL({parallel:true,cycles:1}),canvas=new EventTarget(),entries=programs();
 const batch=beginWarmupProgramBatch(canvas,gl as never,()=>gl,()=>entries);
 try{
  batch.remember(entries[0]);
  await assert.rejects(batch.finish({sleep:async()=>{canvas.dispatchEvent(new Event('webglcontextlost'));canvas.dispatchEvent(new Event('webglcontextrestored'));gl.complete++;}}),/generation changed/);
  assert.deepEqual(gl.statusCalls,[37297]);
 }finally{batch.dispose();}
});
test('a disposed program during polling never receives a subsequent status query',async()=>{
 const gl=fakeGL({parallel:true,cycles:1}),canvas=new EventTarget(),entries=programs();
 const batch=beginWarmupProgramBatch(canvas,gl as never,()=>gl,()=>entries);
 try{
  batch.remember(entries[0]);
  await assert.rejects(batch.finish({sleep:async()=>{entries.length=0;gl.complete++;}}),/replaced or disposed/);
  assert.deepEqual(gl.statusCalls,[37297]);
 }finally{batch.dispose();}
});
test('mutated handles cannot reuse a verified program receipt',async()=>{
 const gl=fakeGL(),canvas=new EventTarget(),entries=programs();
 const batch=beginWarmupProgramBatch(canvas,gl as never,()=>gl,()=>entries);
 try{batch.remember(entries[0]);entries[0].program={} as WebGLProgram;
  await assert.rejects(batch.finish(),/replaced or disposed/);assert.equal(gl.statusCalls.length,0);
 }finally{batch.dispose();}
});
