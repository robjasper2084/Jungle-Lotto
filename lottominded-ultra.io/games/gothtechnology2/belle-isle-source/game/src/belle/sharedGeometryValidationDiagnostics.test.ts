import test from 'node:test';
import assert from 'node:assert/strict';
import {SharedGeometryValidationProbe,observeSharedValidation,type SharedValidationPhase,type SharedValidationRange} from './sharedGeometryValidationDiagnostics.ts';
import {createNatureRenderProbe} from './renderDiagnostics.ts';
import * as T from 'three';
import {installSharedGeometryBuffers} from './sharedGeometryBuffers.ts';

function attempt(probe:SharedGeometryValidationProbe,entry:object={},phase:SharedValidationPhase='color',first:SharedValidationRange={start:0,count:6},second:SharedValidationRange={start:0,count:6}){
 const token=probe.beginAttempt(entry,phase);assert.ok(token);
 const reason=probe.validate(token,()=>probe.range(token,'first',()=>first)?null:'unsupported-draw-range');
 if(reason===null)probe.range(token,'second',()=>second);
 probe.finishAttempt(token,false);return token;
}

test('the existing manual renderTrace flag and eligible render gate are the sole activation boundary',()=>{
 for(const query of ['', '?profile=1','?profile=manual&renderTrace=0'])assert.equal(createNatureRenderProbe(query),undefined);
 const gate=createNatureRenderProbe('?profile=manual');assert.ok(gate);let clockCalls=0;
 const probe=new SharedGeometryValidationProbe(gate,()=>clockCalls++);
 assert.equal(probe.read().complete,false);assert.equal(probe.beginAttempt({},'color'),null);
 gate.beginFrame(true);assert.equal(probe.beginAttempt({},'color'),null);assert.equal(clockCalls,0);
 probe.startCapture();attempt(probe);assert.equal(clockCalls,6);gate.finishFrame();
 assert.equal(probe.beginAttempt({},'color'),null);gate.beginFrame(false);assert.equal(probe.beginAttempt({},'shadow'),null);assert.equal(clockCalls,6);
 gate.beginFrame(true);attempt(probe,{},'shadow');gate.cancelFrame();assert.equal(probe.beginAttempt({},'color'),null);
 const report=probe.stopCapture();assert.equal(report.captureStarted,true);assert.equal(report.complete,true);assert.equal(report.running,false);
 assert.equal(report.color.attempts,1);assert.equal(report.shadow.attempts,1);assert.equal(clockCalls,12);
 gate.beginFrame(true);assert.equal(probe.beginAttempt({},'color'),null);assert.equal(clockCalls,12);
});

test('validator timing is inclusive while first and second ranges retain their separate invocation and result counts',()=>{
 const gate={active:true};let time=0;const probe=new SharedGeometryValidationProbe(gate,()=>time++),entry={};probe.startCapture();
 attempt(probe,entry);attempt(probe,entry,'shadow',{start:2,count:6},{start:2,count:3});
 attempt(probe,entry,'shadow',{start:2,count:6},null);attempt(probe,entry,'color',null);
 const report=probe.stopCapture();assert.equal(report.complete,true);assert.equal(report.entries.length,1);assert.equal(report.entries[0].entryId,probe.entryId(entry));
 assert.deepEqual(report.color.validation,{calls:2,wallMs:6,maxWallMs:3,invalidDurations:0,throws:0});
 assert.deepEqual(report.color.firstRange,{calls:2,wallMs:2,maxWallMs:1,invalidDurations:0,throws:0});
 assert.deepEqual(report.color.secondRange,{calls:1,wallMs:1,maxWallMs:1,invalidDurations:0,throws:0});
 assert.equal(report.color.validationPasses,1);assert.equal(report.color.validationFailures,1);assert.equal(report.color.failureReasons['unsupported-draw-range'],1);
 assert.equal(report.color.invalidFirstRanges,1);assert.equal(report.color.pairedRanges,1);assert.equal(report.color.equalRanges,1);
 assert.equal(report.shadow.pairedRanges,1);assert.equal(report.shadow.differentRanges,1);assert.equal(report.shadow.invalidSecondRanges,1);
 assert.match(report.note,/INCLUDES the first range/);assert.match(report.note,/Equal range results do not prove/);assert.match(report.note,/not GPU execution/);
});

test('pause preserves completed counts, breaks pending associations, and a new capture alone resets totals',()=>{
 let time=0;const probe=new SharedGeometryValidationProbe({active:true},()=>time++);probe.startCapture();attempt(probe);
 probe.breakAssociation();assert.equal(probe.read().color.attempts,1);assert.equal(probe.read().complete,true);attempt(probe,{},'shadow');
 const pending=probe.beginAttempt({},'color');assert.ok(pending);probe.validate(pending,()=>null);probe.breakAssociation();
 probe.range(pending,'second',()=>({start:0,count:6}));probe.finishAttempt(pending,false);
 const report=probe.stopCapture();assert.equal(report.color.attempts,2);assert.equal(report.color.interruptedAttempts,1);assert.equal(report.shadow.attempts,1);assert.equal(report.complete,false);
 probe.startCapture();assert.equal(probe.read().color.attempts,0);assert.equal(probe.read().uniqueEntries,0);attempt(probe);const newer=probe.stopCapture();
 assert.equal(newer.complete,true);assert.equal(newer.color.attempts,1);assert.equal(report.color.attempts,2);
 assert.ok(Object.isFrozen(newer));assert.ok(Object.isFrozen(newer.entries));assert.ok(Object.isFrozen(newer.entries[0].color.validation));
 const copy=probe.read();copy.color.failureReasons.changed=99;copy.entries[0].color.validation.calls=99;
 assert.deepEqual(probe.read().color.failureReasons,{});assert.equal(probe.read().entries[0].color.validation.calls,1);
});

test('bounded entry rows preserve aggregate coverage without reading identity properties',()=>{
 let time=0;const probe=new SharedGeometryValidationProbe({active:true},()=>time++,2);probe.startCapture();
 const entries=Array.from({length:5},()=>new Proxy({}, {get(){throw new Error('identity property read');},getPrototypeOf(){throw new Error('identity prototype read');}}));
 for(const entry of entries)attempt(probe,entry);for(const entry of entries)attempt(probe,entry,'shadow');
 const report=probe.stopCapture();assert.equal(report.entries.length,2);assert.equal(report.entryLimit,2);assert.equal(report.uniqueEntries,5);assert.equal(report.truncatedEntries,3);
 assert.equal(report.color.attempts,5);assert.equal(report.shadow.attempts,5);assert.equal(report.complete,true);
 assert.deepEqual(entries.map(entry=>probe.entryId(entry)),[1,2,3,4,5]);assert.equal(probe.entryId({}),null);
});

test('failed and nonmonotonic clocks leave native action calls and exceptions unchanged and make timing incomplete',()=>{
 for(const clock of [()=>{throw new Error('clock failed');},()=>NaN,(()=>{let time=0;return()=>time--;})()]){
  const probe=new SharedGeometryValidationProbe({active:true},clock);probe.startCapture();const token=probe.beginAttempt({},'shadow');assert.ok(token);let calls=0;const expected=new Error('source range failure');
  assert.throws(()=>probe.validate(token,()=>{probe.range(token,'first',()=>{calls++;throw expected;});return null;}),error=>error===expected);
  probe.finishAttempt(token,false);const report=probe.stopCapture();assert.equal(calls,1);assert.equal(report.complete,false);
  assert.equal(report.shadow.validation.throws,1);assert.equal(report.shadow.firstRange.throws,1);assert.equal(report.shadow.failureReasons['validation-error'],1);
  assert.ok(Number.isFinite(report.shadow.validation.wallMs));assert.ok(report.invalidObservations>0||report.observerErrors>0);
 }
});

test('observer aggregation cannot overflow into a purportedly complete nonfinite report',()=>{
 let calls=0;const probe=new SharedGeometryValidationProbe({active:true},()=>calls++%2===0?0:1e308);probe.startCapture();
 for(let i=0;i<2;i++){const token=probe.beginAttempt({},'color');assert.ok(token);probe.validate(token,()=>null);probe.finishAttempt(token,false);}
 const report=probe.stopCapture();assert.equal(report.complete,false);assert.ok(report.invalidObservations>0);assert.ok(Number.isFinite(report.color.validation.wallMs));
 assert.doesNotMatch(JSON.stringify(report),/"wallMs":null/);
});

test('unrecognized reasons and duplicate helper invocations are explicit instead of being treated as equal pairs',()=>{
 const probe=new SharedGeometryValidationProbe({active:true},()=>0);probe.startCapture();
 const token=probe.beginAttempt({},'color');assert.ok(token);probe.validate(token,()=>{probe.range(token,'first',()=>({start:0,count:6}));probe.range(token,'first',()=>({start:0,count:6}));return 'future-reason';});
 probe.range(token,'second',()=>({start:0,count:6}));probe.finishAttempt(token,true);
 const report=probe.stopCapture();assert.equal(report.complete,false);assert.equal(report.color.directThrows,1);assert.equal(report.color.ambiguousRangeAttempts,1);
 assert.equal(report.color.pairedRanges,0);assert.equal(report.color.failureReasons['unrecognized-validation-reason'],1);
});

test('a restarted capture cannot inherit an earlier in-flight result, and pending work is bounded',()=>{
 const probe=new SharedGeometryValidationProbe({active:true},()=>0);probe.startCapture();
 const old=probe.beginAttempt({},'color');assert.ok(old);let calls=0;
 probe.validate(old,()=>{calls++;probe.startCapture();return null;});probe.finishAttempt(old,false);assert.equal(calls,1);assert.equal(probe.read().color.attempts,0);
 const tokens=[];for(let i=0;i<probe.read().pendingLimit;i++){const token=probe.beginAttempt({},'color');assert.ok(token);tokens.push(token);}
 assert.equal(probe.beginAttempt({},'color'),null);for(const token of tokens){probe.validate(token,()=>null);probe.finishAttempt(token,false);}
 const report=probe.stopCapture();assert.equal(report.droppedAttempts,1);assert.equal(report.complete,false);assert.equal(report.color.attempts,report.pendingLimit);
});

test('boundary observer errors are counted without replacing profile work',()=>{
 const probe=new SharedGeometryValidationProbe({active:true},()=>0);probe.startCapture();
 assert.equal(observeSharedValidation(undefined,()=>{throw new Error('must not run');}),undefined);
 assert.equal(observeSharedValidation(probe,()=>{throw new Error('observer boundary');}),undefined);
 assert.equal(probe.stopCapture().observerErrors,1);
});

/** Minimal public renderer protocol for the exact preparation module.
 * The invisible preparation material must not submit any draw. */
function fixture(maxEntries:number) {
 const scene=new T.Scene(),material=new T.MeshStandardMaterial();
 const uploads:number[]=[];
 const info={autoReset:true,render:{frame:0,calls:0,triangles:0,points:0,lines:0}};
 const renderer={
  domElement:new EventTarget(),info,autoClear:true,xr:{isPresenting:false},
  getRenderTarget:()=>null,
  render(root:T.Object3D){
   info.render.frame++;
   root.traverse(object=>{
    if(!(object instanceof T.Mesh))return;
    assert.equal((object.material as T.Material).visible,false,'preparation only uploads');
    uploads.push(object.geometry.id);
   });
  },
  renderBufferDirect(){assert.fail('no preparation draw');}
 } as unknown as T.WebGLRenderer;
 const add=(kind:'indexed'|'plain'|'secondLayout'|'invalid')=>{
  const geometry=new T.BufferGeometry();
  const position=new T.Float32BufferAttribute([0,0,0,1,0,0,0,1,0],3);
  geometry.setAttribute('position',position);
  if(kind==='indexed')geometry.setIndex([0,1,2]);
  if(kind==='secondLayout')geometry.setAttribute('color',new T.Float32BufferAttribute([1,0,0,0,1,0,0,0,1],3));
  // A dynamic position attribute is not eligible immutable display storage.
  if(kind==='invalid')position.setUsage(T.DynamicDrawUsage);
  const mesh=new T.Mesh(geometry,material);scene.add(mesh);return mesh;
 };
 const handle=installSharedGeometryBuffers(renderer,scene,{rendererOutput:{type:T.UnsignedByteType,nodes:false},maxEntries});
 return {scene,add,handle,uploads,info};
}

test('entry budget counts only successfully grouped meshes across multiple layouts',()=>{
 const {add,handle,uploads,info}=fixture(4);
 try{
  add('invalid');const a=add('indexed');const b=add('plain');const c=add('indexed');add('invalid');const d=add('plain');
  add('indexed');add('plain');
  const result=handle.prepare();
  assert.equal(result.supported,true);
  assert.equal(result.consideredEntries,8);
  assert.equal(result.preparedEntries,4);
  assert.equal(result.activeEntries,4);
  assert.equal(result.pageCount,2);
  assert.equal(result.rejected['unsupported-attributes'],2);
  assert.equal(result.rejected['entry-budget'],2);
  assert.deepEqual(result.entries.map(e=>e.sourceId),[a.id,c.id,b.id,d.id]);
  assert.equal(result.preparationReady,true);
  assert.equal(result.preparationRenders,1);
  assert.equal(uploads.length,2);
  assert.equal(info.render.calls,0);
  const before=result.preparedEntries;add('plain');
  const next=handle.prepare();
  assert.equal(next.preparedEntries,before);
  assert.equal(next.consideredEntries,9);
  assert.equal(next.rejected['entry-budget'],3);
  assert.equal(next.preparationRenders,1);
  assert.equal(uploads.length,2);
 }finally{handle.dispose();}
});

test('a grouped singleton counts during traversal even though page construction later rejects it',()=>{
 const {add,handle,uploads}=fixture(3);
 try{
  add('secondLayout');const a=add('plain');const b=add('plain');
  add('plain');
  const initial=handle.prepare();
  assert.deepEqual(initial.entries.map(e=>e.sourceId),[a.id,b.id]);
  assert.equal(initial.rejected['no-compatible-peer'],1);
  assert.equal(initial.rejected['entry-budget'],1);
  assert.equal(initial.preparedEntries,2);
  add('indexed');add('indexed');
  const next=handle.prepare();
  // The earlier singleton is not an existing published entry. A new lone
  // candidate can use the third slot, but its next peer cannot exceed it.
  assert.equal(next.preparedEntries,2);
  assert.equal(next.rejected['no-compatible-peer'],2);
  assert.equal(next.rejected['entry-budget'],2);
  assert.equal(next.preparationRenders,1);
  assert.equal(uploads.length,1);
 }finally{handle.dispose();}
});
