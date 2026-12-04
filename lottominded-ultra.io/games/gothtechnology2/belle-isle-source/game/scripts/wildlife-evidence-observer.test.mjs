import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
import {installWildlifeInputObserver} from './wildlife-evidence-observer.mjs';

function fixture(){
 const listeners=new Map(),window={addEventListener(type,fn,capture=false){
  const entries=listeners.get(type)??[];entries.push({fn,capture});listeners.set(type,entries);
 }};
 const context=vm.createContext({window});
 const install=()=>vm.runInContext('('+installWildlifeInputObserver.toString()+')()',context);
 install();
 return {window,install,read:()=>({...window.__belleWildlifeInput}),
  event(type,{target=window,code='KeyW',isTrusted=true,bubbles=false}={}){
   for(const {fn,capture} of listeners.get(type)??[]){
    if(target===window||capture||bubbles)fn({target,code,isTrusted});
   }
  }};
}

test('ordinary settings and canvas focus transfers do not report a background interruption',()=>{
 const f=fixture();
 for(const target of [{id:'settings-open'},{id:'settings'},{id:'game'}])f.event('blur',{target});
 assert.equal(f.read().blurs,0);
 // Even a bubbled synthetic descendant blur cannot masquerade as window loss.
 f.event('blur',{target:{id:'game'},bubbles:true,isTrusted:false});
 assert.equal(f.read().blurs,0);
 f.event('blur');assert.equal(f.read().blurs,1);
 f.event('blur');assert.equal(f.read().blurs,2);
});

test('trusted held input and untrusted movement remain distinguishable after serialization',()=>{
 const f=fixture(),canvas={id:'game'};
 f.event('keydown',{target:canvas});f.event('keydown',{target:canvas});
 f.event('keyup',{target:canvas});
 f.event('keydown',{target:canvas,isTrusted:false});f.event('keyup',{target:canvas,isTrusted:false});
 f.event('keydown',{code:'KeyD'});
 assert.deepEqual(f.read(),{wDown:2,wUp:1,untrustedMovement:2,blurs:0});
});

test('receipts are detached, installation is idempotent, and application focus hooks remain intact',()=>{
 const f=fixture();let applicationBlurs=0;
 f.window.addEventListener('blur',()=>applicationBlurs++);
 const before=f.read();before.blurs=99;
 f.install();f.event('blur');f.event('keydown');
 assert.deepEqual(f.read(),{wDown:1,wUp:0,untrustedMovement:0,blurs:1});
 assert.equal(applicationBlurs,1);
 const descriptor=Object.getOwnPropertyDescriptor(f.window,'__belleWildlifeInput');
 assert.equal(descriptor.set,undefined);assert.equal(descriptor.configurable,false);
});

test('actual capture retains a failed live-pose attempt and never promotes it to a valid screenshot',async()=>{
 const source=await readFile(new URL('./wildlife-evidence.mjs',import.meta.url),'utf8');
 const body=source.slice(source.indexOf('async function capture('),source.indexOf('async function visit('));
 assert.match(body,/^async function capture\(/);
 for(const [before,after,passed] of [[true,false,false],[false,true,false],[true,true,true]]){
  const report={captureAttempts:[],screenshots:[]},states=[{flying:before},{flying:after}];let shots=0;
  const capture=new Function('report','gpuFence','snapshot','page','viewport','resolve','output','assert','performance',body+'\nreturn capture;')(
   report,async()=>({completed:true,paintOpportunities:2,buffer:{width:2560,height:1440}}),async()=>states.shift(),
   {screenshot:async()=>{shots++;},locator:()=>({evaluate:async()=>({drawCalls:'333'})})},
   {width:2560,height:1440},(...parts)=>parts.join('/'),'fixture-output',assert,performance);
  if(passed)await capture('live-flight',s=>s.flying);
  else await assert.rejects(capture('live-flight',s=>s.flying),new RegExp(before?'while capturing':'before GPU-complete capture'));
  assert.equal(report.captureAttempts.length,1);const receipt=report.captureAttempts[0];
  assert.equal(receipt.passed,passed);assert.equal(receipt.state.flying,before);assert.equal(receipt.after?.flying,before?after:undefined);
  assert.equal(shots,before?1:0);assert.equal(report.screenshots.length,passed?1:0);
  assert(receipt.finishedAtMs>=receipt.startedAtMs);assert.equal(receipt.fence.completed,true);
  if(!passed)assert.match(receipt.error,/Requested pose changed/);
 }
});
