import test from 'node:test';
import assert from 'node:assert/strict';
import {Mesh,PerspectiveCamera,Scene,type Object3D} from 'three';
import {SceneWarmup} from './sceneWarmup.ts';

type Handle={id:number};
type Mode='parallel'|'serial-failure'|'abort'|'loss';
function tablet(mode:Mode){
 const scene=new Scene(),camera=new PerspectiveCamera(),canvas=new EventTarget(),stop=new AbortController();
 const meshes=Array.from({length:137},()=>new Mesh());scene.add(...meshes);
 const received:Object3D[]=[],busy:boolean[]=[],polled:Handle[]=[],linked:Handle[]=[],reflected:Handle[]=[];
 const programs:{program:Handle;getUniforms():void}[]=[];
 const batches:number[]=[];
 const gl={
  LINK_STATUS:2,getExtension:()=>mode==='serial-failure'?null:{COMPLETION_STATUS_KHR:1},
  flush(){},isContextLost:()=>false,getProgramInfoLog:()=>'tablet test link failure',
  getProgramParameter(handle:Handle,key:number){
   assert.equal(programs[handle.id].program,handle);
   if(key===1){
    assert.notEqual(mode,'serial-failure');
    polled.push(handle);
    if(mode==='abort')stop.abort(Error('tablet preparation cancelled'));
    if(mode==='loss')canvas.dispatchEvent(new Event('webglcontextlost'));
    // The oldest link cannot complete until the next batch is submitted.
    return handle.id!==0||batches.length>1;
   }
   assert.equal(key,gl.LINK_STATUS);
   assert.ok(handle.id!==0||batches.length>1||mode==='serial-failure','unfinished link was read synchronously');
   linked.push(handle);
   return mode!=='serial-failure'||handle.id!==8;
  },
 };
 const renderer={domElement:canvas,shadowMap:{enabled:true},getContext:()=>gl,info:{programs},
  compile(root:Object3D){
   if(batches.length===1&&mode==='parallel'){
    assert.ok(polled.length>0,'nine outstanding links must trigger polling before batch two');
    assert.ok(!linked.includes(programs[0].program),'one slow link must not block batch two');
   }
   const start=received.length;
   root.traverse(object=>received.push(object));
   batches.push(received.length-start);
   for(let i=0;i<9;i++){
    const program={id:programs.length};
    programs.push({program,getUniforms(){
     assert.ok(linked.includes(program),'reflect only after successful link');
     reflected.push(program);
    }});
   }
  },
 };
 const warmup=new SceneWarmup(renderer as unknown as ConstructorParameters<typeof SceneWarmup>[0],scene,camera,value=>busy.push(value),async()=>{},2000);
 const prepare=()=>warmup.prepare(undefined,mode==='abort'?stop.signal:undefined,undefined,undefined,true);
 return {prepare,programs,batches,linked,reflected,polled,busy,received,meshes};
}

test('tablet preparation polls a full queue before the next submission and verifies every new handle',async()=>{
 const f=tablet('parallel');
 await f.prepare();
 assert.deepEqual(f.batches,[64,64,9]);
 assert.deepEqual(f.received,f.meshes);
 const handles=f.programs.map(p=>p.program);
 assert.equal(handles.length,27);
 for(const visits of [f.linked,f.reflected]){
  assert.equal(visits.length,handles.length);
  assert.ok(handles.every(handle=>visits.includes(handle)));
 }
 assert.deepEqual(f.busy,[true,false]);
});

test('tablet preparation without KHR still rejects failed links before handoff',async()=>{
 const f=tablet('serial-failure');
 await assert.rejects(f.prepare(),/Island shader link failed: tablet test link failure/);
 assert.equal(f.polled.length,0);
 assert.ok(f.linked.includes(f.programs[8].program));
 assert.ok(!f.reflected.includes(f.programs[8].program));
 assert.deepEqual(f.busy,[true,false]);
});

for(const mode of ['abort','loss'] as const)test('tablet preparation stops during the first queue poll on '+mode,async()=>{
 const f=tablet(mode);
 await assert.rejects(f.prepare(),mode==='abort'?/tablet preparation cancelled/:/context lost/);
 assert.deepEqual(f.batches,[64]);
 assert.equal(f.linked.length,0);
 assert.equal(f.reflected.length,0);
 assert.deepEqual(f.busy,[true,false]);
});

test('tablet submits every batch before reflecting during fit, then verifies the full inventory',async()=>{
 const scene=new Scene(),camera=new PerspectiveCamera();
 scene.add(...Array.from({length:97},()=>new Mesh()));
 const programs:{program:Handle;getUniforms():void}[]=[],reflected:number[]=[],linked:number[]=[];
 let batches=0;
 const gl={LINK_STATUS:2,getExtension:()=>({COMPLETION_STATUS_KHR:1}),isContextLost:()=>false,flush(){},
  getProgramParameter(handle:Handle,key:number){if(key===2)linked.push(handle.id);return true;}};
 const renderer={shadowMap:{enabled:true},info:{programs},getContext:()=>gl,
  compile(){
   if(batches++>=3)return;
   assert.equal(reflected.length,0);
   for(let i=0;i<9;i++){
    const program={id:programs.length};
    programs.push({program,getUniforms(){assert.ok(linked.includes(program.id));reflected.push(program.id);}});
   }
  }};
 const warm=new SceneWarmup(renderer as unknown as ConstructorParameters<typeof SceneWarmup>[0],scene,camera,()=>{},async()=>{});
 await warm.primeIsland(true);
 assert.equal(batches,3);assert.equal(linked.length,0);
 await warm.yieldForRiderFit();assert.deepEqual(reflected,[0]);
 await warm.prepare();
 assert.deepEqual(reflected,[0,...programs.map(p=>p.program.id)]);
 assert.deepEqual(linked,reflected);
});

test('stalled WebKit compilation still stops at the original tablet submission deadline',async t=>{
 let clock=0,polls=0;
 t.mock.method(performance,'now',()=>clock);
 const scene=new Scene();scene.add(new Mesh());
 const programs:{program:Handle;getUniforms():void}[]=[];
 const gl={getExtension:()=>({COMPLETION_STATUS_KHR:1}),isContextLost:()=>false,flush(){},
  getProgramParameter(){polls++;clock=45000;return false;}};
 const renderer={shadowMap:{enabled:true},info:{programs},getContext:()=>gl,
  compile(){for(let id=0;id<8;id++)programs.push({program:{id},getUniforms(){assert.fail('premature reflection');}});}};
 const warm=new SceneWarmup(renderer as unknown as ConstructorParameters<typeof SceneWarmup>[0],scene,new PerspectiveCamera(),()=>{});
 await assert.rejects(warm.primeIsland(true)!,/too long during tablet shader submission/);
 assert.ok(polls>0);
});
