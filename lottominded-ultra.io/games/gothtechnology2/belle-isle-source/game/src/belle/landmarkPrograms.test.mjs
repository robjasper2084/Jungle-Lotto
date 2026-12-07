import test from 'node:test';
import assert from 'node:assert/strict';
import {warmLandmarkPrograms} from './landmarkPrograms.ts';

async function fixture({capture=true,linked=true,parallel=false,lossAtUniforms=false,throwAtCompile=false,throwAtUniforms=false,logThrows=false,initialLoss=false,locked=false}={}){
 const records=[],calls=[];let lost=initialLoss;
 const failure=new Error('original operation failure');const desc=Object.getOwnPropertyDescriptor(globalThis,'location'),info=console.info;
 Object.defineProperty(globalThis,'location',{value:{search:capture?'?gds-capture=1':''},configurable:true});
 console.info=message=>records.push(JSON.parse(message.slice('[belle-landmark-timing] '.length)));
 const program={},vertex={},fragment={},root={parent:{},name:'Yacht Club',uuid:'root',visible:true};
 const entry={program,id:9,cacheKey:'variant',getUniforms(){calls.push('uniforms');if(lossAtUniforms)lost=true;if(throwAtUniforms)throw failure;}};
 const material={id:7,name:'DYC marine canvas',type:'MeshStandardMaterial'};
 const proto={shaderSource(shader,source){calls.push('source');},attachShader(program,shader){calls.push('attach');}};
 const gl=Object.assign(Object.create(proto),{LINK_STATUS:1,isContextLost:()=>lost,getExtension:()=>parallel?{COMPLETION_STATUS_KHR:2}:null,
  flush(){calls.push('flush');},getProgramParameter(_program,key){calls.push(key===1?'link':'parallel');return key===1?linked:true;},
  getProgramInfoLog(){calls.push('program-log');if(logThrows)throw Error('log unavailable');return linked?'':'linker detail';},getAttachedShaders(){calls.push('attached-shaders');return [vertex,fragment];},getShaderInfoLog(){calls.push('shader-log');return 'shader detail';}});
 if(locked)Object.defineProperty(gl,'attachShader',{value:proto.attachShader,configurable:false,writable:false});
 const originalDescriptors=['shaderSource','attachShader'].map(k=>Object.getOwnPropertyDescriptor(gl,k));
 const renderer={getContext:()=>gl,compile(){calls.push('compile');gl.shaderSource(vertex,'vertex GLSL');gl.attachShader(program,vertex);gl.shaderSource(fragment,'fragment GLSL');gl.attachShader(program,fragment);if(throwAtCompile)throw failure;return new Set([material]);},properties:{get:()=>({programs:new Map([['one',entry],['alias',entry]])})}};
 let error;try{await warmLandmarkPrograms(renderer,root,{},{});}catch(e){error=e;}finally{console.info=info;if(desc)Object.defineProperty(globalThis,'location',desc);else delete globalThis.location;}
 assert.deepEqual(['shaderSource','attachShader'].map(k=>Object.getOwnPropertyDescriptor(gl,k)),originalDescriptors);
 return {records,calls,error,failure};
}
const end=r=>r.records.filter(e=>e.event==='end');
const inventory=r=>r.records.find(e=>e.event==='program-inventory');
const ordinary=['compile','source','attach','source','attach','flush','link','uniforms'];
test('identity before link; actual source fingerprints; no successful log queries',async()=>{
 const r=await fixture();assert.equal(r.error,undefined);assert.deepEqual(r.calls,ordinary);
 const p=inventory(r).programs[0];assert.equal(p.programId,9);assert.equal(p.cacheKey,'variant');assert.equal(p.owners[0].name,'DYC marine canvas');assert.deepEqual(p.owners.map(o=>o.key),['one','alias']);assert.equal(p.sourceFingerprints.length,2);assert.notEqual(p.sourceFingerprints[0].fnv32,p.sourceFingerprints[1].fnv32);assert.equal(inventory(r).root,'Yacht Club');assert.ok(r.records.indexOf(inventory(r))<r.records.findIndex(e=>e.event==='begin'&&e.operation==='gl.LINK_STATUS'));
 assert.deepEqual(end(r).map(e=>e.operation),['renderer.compile','gl.flush','gl.LINK_STATUS','getUniforms']);for(const e of end(r)){assert.ok(e.durationMs>=0);assert.equal(e.lossBefore,false);assert.equal(e.lossAfter,false);assert.ok(r.records.some(b=>b.event==='begin'&&b.id===e.id));}
});
test('non-capture unchanged',async()=>{const r=await fixture({capture:false});assert.equal(r.error,undefined);assert.deepEqual(r.calls,ordinary);assert.deepEqual(r.records,[]);});
test('link failure logs and no uniforms',async()=>{const r=await fixture({linked:false});assert.match(r.error.message,/failed to link/);assert.equal(r.calls.includes('uniforms'),false);assert.equal(r.records.find(e=>e.event==='shader-log').programLog,'linker detail');});
test('context loss avoids reflection',async()=>{const r=await fixture({lossAtUniforms:true});assert.equal(end(r).find(e=>e.operation==='getUniforms').lossAfter,true);assert.equal(r.calls.includes('program-log'),false);assert.match(r.records.find(e=>e.event==='shader-log').unavailable.join(' '),/lost/);});
test('compile throw restores GL methods and preserves original error',async()=>{const r=await fixture({throwAtCompile:true});assert.equal(r.error,r.failure);assert.equal(end(r)[0].ok,false);});
test('uniform throw preserves error even when program log throws',async()=>{const r=await fixture({throwAtUniforms:true,logThrows:true});assert.equal(r.error,r.failure);assert.match(r.records.find(e=>e.event==='shader-log').unavailable.join(' '),/log unavailable/);});
test('parallel readiness retains order',async()=>{const r=await fixture({parallel:true});assert.deepEqual(r.calls,[...ordinary.slice(0,6),'parallel','link','uniforms']);});
test('existing context loss retains guard',async()=>{const r=await fixture({initialLoss:true});assert.match(r.error.message,/context lost/);assert.equal(r.calls.includes('link'),false);});
test('partial installation failure restores GL and does not claim fingerprints',async()=>{const r=await fixture({locked:true});assert.equal(r.error,undefined);assert.deepEqual(r.calls,ordinary);assert.equal(inventory(r).programs[0].sourceFingerprints,null);assert.ok(r.records.some(e=>e.event==='source-observer-unavailable'));});
