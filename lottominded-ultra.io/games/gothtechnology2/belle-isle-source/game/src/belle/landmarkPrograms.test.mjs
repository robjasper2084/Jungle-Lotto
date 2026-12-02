import test from 'node:test';
import assert from 'node:assert/strict';
import {warmLandmarkPrograms} from './landmarkPrograms.ts';

async function fixture({capture=true,linked=true,parallel=false,lossAtUniforms=false,throwAtCompile=false,throwAtUniforms=false,logThrows=false,initialLoss=false}={}) {
 const records=[], calls=[];
 let lost=initialLoss;
 const failure=new Error('original operation failure');
 const locationDescriptor=Object.getOwnPropertyDescriptor(globalThis,'location');
 const info=console.info;
 Object.defineProperty(globalThis,'location',{value:{search:capture?'?gds-capture=1':''},configurable:true});
 console.info=(message)=>{assert.ok(message.startsWith('[belle-landmark-timing] '));records.push(JSON.parse(message.slice('[belle-landmark-timing] '.length)));};
 const program={}, shader={};
 const entry={program,getUniforms(){calls.push('uniforms');if(lossAtUniforms)lost=true;if(throwAtUniforms)throw failure;}};
 const material={},root={parent:{},visible:true};
 const gl={LINK_STATUS:1,isContextLost:()=>lost,getExtension:()=>parallel?{COMPLETION_STATUS_KHR:2}:null,
  flush(){calls.push('flush');},getProgramParameter(_program,key){calls.push(key===1?'link':'parallel');return key===1?linked:true;},
  getProgramInfoLog(){calls.push('program-log');if(logThrows)throw Error('log unavailable');return linked?'':'linker detail';},
  getAttachedShaders(){calls.push('attached-shaders');return [shader];},getShaderInfoLog(){calls.push('shader-log');return 'shader detail';}};
 const renderer={getContext:()=>gl,compile(){calls.push('compile');if(throwAtCompile)throw failure;return new Set([material]);},properties:{get:()=>({programs:new Map([['one',entry],['alias',entry]])})}};
 let error;
 try {await warmLandmarkPrograms(renderer,root,{},{});}catch(e){error=e;}finally{console.info=info;if(locationDescriptor)Object.defineProperty(globalThis,'location',locationDescriptor);else delete globalThis.location;}
 return {records,calls,error,failure};
}

const endRecords=result=>result.records.filter(r=>r.event==='end');
test('capture times four required operations, correlates boundaries, and reads logs only after linking',async()=>{
 const result=await fixture();assert.equal(result.error,undefined);
 assert.deepEqual(result.calls,['compile','flush','link','program-log','attached-shaders','shader-log','uniforms','program-log','attached-shaders','shader-log']);
 const ends=endRecords(result);assert.deepEqual(ends.map(r=>r.operation),['renderer.compile','gl.flush','gl.LINK_STATUS','shader-info-log:after-link-check','getUniforms','shader-info-log:after-uniforms']);
 for(const end of ends){const begin=result.records.find(r=>r.event==='begin'&&r.id===end.id);assert.ok(begin);assert.equal(begin.traceId,end.traceId);assert.equal(begin.lossBefore,false);assert.equal(end.lossAfter,false);assert.ok(end.durationMs>=0);assert.equal(end.ok,true);}
 const logs=result.records.filter(r=>r.event==='shader-log');assert.equal(logs.length,2);assert.deepEqual(logs.map(r=>r.attachedShaderLogs),[['shader detail'],['shader detail']]);assert.equal(ends.find(r=>r.operation==='getUniforms').lastShaderLog.stage,'after-link-check');
 assert.equal(result.records.find(r=>r.event==='program-inventory').programCount,1);
});
test('ordinary non-capture warm-up performs no extra shader queries or logging',async()=>{
 const result=await fixture({capture:false});assert.equal(result.error,undefined);assert.deepEqual(result.calls,['compile','flush','link','uniforms']);assert.deepEqual(result.records,[]);
});
test('failed link retains the original error and actual linker log, never initializes uniforms',async()=>{
 const result=await fixture({linked:false});assert.match(result.error.message,/Landmark shader failed to link/);assert.equal(result.calls.includes('uniforms'),false);assert.equal(endRecords(result).find(r=>r.operation==='gl.LINK_STATUS').booleanResult,false);assert.equal(result.records.find(r=>r.event==='shader-log').programLog,'linker detail');
});
test('loss during uniform initialization is recorded and unsafe log queries are skipped',async()=>{
 const result=await fixture({lossAtUniforms:true});const end=endRecords(result).find(r=>r.operation==='getUniforms');assert.equal(end.lossBefore,false);assert.equal(end.lossAfter,true);const log=result.records.find(r=>r.event==='shader-log'&&r.stage==='after-uniforms');assert.equal(log.loss,true);assert.match(log.unavailable.join(' '),/lost/);assert.equal(result.calls.filter(c=>c==='program-log').length,1);
});
test('compilation throw keeps original error and paired timing records',async()=>{
 const result=await fixture({throwAtCompile:true});assert.equal(result.error,result.failure);assert.deepEqual(result.calls,['compile']);assert.equal(endRecords(result)[0].ok,false);
});
test('uniform throw is not replaced by diagnostic log errors',async()=>{
 const result=await fixture({throwAtUniforms:true,logThrows:true});assert.equal(result.error,result.failure);assert.equal(endRecords(result).find(r=>r.operation==='getUniforms').ok,false);assert.ok(result.records.filter(r=>r.event==='shader-log').every(r=>r.unavailable.some(s=>s.includes('log unavailable'))));
});
test('parallel completion check retains original order before link and log reads',async()=>{
 const result=await fixture({parallel:true});assert.equal(result.error,undefined);assert.deepEqual(result.calls.slice(0,5),['compile','flush','parallel','link','program-log']);assert.ok(result.records.every(r=>r.parallel===true));
});
test('pre-existing context loss retains original guard and does not read any shader log',async()=>{
 const result=await fixture({initialLoss:true});assert.match(result.error.message,/WebGL context lost/);assert.deepEqual(result.calls,['compile','flush']);assert.ok(endRecords(result).every(r=>r.lossBefore&&r.lossAfter));
});
