import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {getEventListeners} from 'node:events';
import {build} from 'esbuild';
import ts from 'typescript';

// Exercise the actual traffic controller and cancellation/deadline helper.
// Asset decoding, road generation and car construction are deterministic
// adapters; these checks do not certify shader completion or frame timing.
const sourceName=fileURLToPath(new URL('./roadTraffic.mjs',import.meta.url));
const source=ts.createSourceFile(sourceName,fs.readFileSync(sourceName,'utf8'),ts.ScriptTarget.Latest,true,ts.ScriptKind.JS);
const controller=source.statements.find(node=>ts.isFunctionDeclaration(node)&&node.name?.text==='streets');assert(controller);
const code=`
 import * as T from 'three';
 import {checkStartupAbort,startupResource} from './startupWork.ts';
 export function fixture(count=40){
  let enabled='on',loads=0,simulations=0,steps=0,models=0;
  const hooks={load:async()=>{}};
  const localStorage={getItem:()=>enabled,setItem:(_key,value)=>{enabled=value;}};
  const document={getElementById:()=>null},location={search:''},window={};
  const scene=new T.Scene(),eye=new T.Vector3(0,2,0);
  const vehicles=Array.from({length:count},(_,i)=>({kind:'chrysler',pose:{x:i*12,y:2,z:10,pitch:0,dx:0,dz:1},s:0,spin:0,speed:0,steer:0,turn:0}));
  const loadCar=()=>{loads++;return hooks.load();};
  const routes=()=>[];
  const traffic=()=>{simulations++;return {vehicles,step(){steps++;}};};
  const car=()=>{models++;const root=new T.Group();root.add(new T.Mesh(new T.BoxGeometry(),new T.MeshStandardMaterial()));return {root,motion:new T.Vector4(),update(){}};};
  const terrain={bridge:()=>({side:100,t:-2}),height:()=>2};
  ${controller.getText(source).replace(/^export\s+/,'')}
  const update=streets(scene,{},terrain,[],{},[]);
  return {hooks,scene,vehicles,eye,update,setEnabled(value){enabled=value;},
   get state(){return {loads,simulations,steps,models,visible:scene.children.filter(object=>object.visible).length};}};
 }
`;
const {outputFiles}=await build({stdin:{contents:code,loader:'ts',sourcefile:'traffic-preparation-controller.ts',resolveDir:fileURLToPath(new URL('.',import.meta.url))},bundle:true,write:false,platform:'node',format:'esm',logLevel:'error'});
const {fixture}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].text).toString('base64'));
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};
const flush=async()=>{for(let i=0;i<20;i++)await Promise.resolve();};

test('shader preparation shares normal loading and retains a real hidden model without advancing traffic',async()=>{
 const f=fixture(),asset=deferred();f.hooks.load=()=>asset.promise;
 f.update(1,f.eye,0,0,0,true);
 const pending=f.update.prepareShaderModel();
 assert.deepEqual(f.state,{loads:1,simulations:0,steps:0,models:0,visible:0});
 asset.resolve();const root=await pending;
 assert.equal(root,f.vehicles[0].model.root);assert.equal(root.parent,f.scene);assert.equal(root.visible,false);
 assert.deepEqual(f.state,{loads:1,simulations:1,steps:0,models:1,visible:0});
 assert.equal(await f.update.prepareShaderModel(),root);
 assert.equal(f.state.models,1);assert.equal(f.state.steps,0);
 f.update(1,f.eye,0,0,0,true);
 assert.equal(f.vehicles[0].model.root,root);assert.equal(root.visible,true);
 assert.equal(f.state.models,38);assert.equal(f.state.visible,38);assert.ok(f.state.steps>0);
});

test('the prepared model still follows the original 820 metre and 38 vehicle display limits',async()=>{
 const f=fixture(42);f.vehicles[0].pose.x=3000;
 const root=await f.update.prepareShaderModel();
 f.update(0,f.eye,0,0,0,true);
 assert.equal(root.visible,false);assert.equal(f.state.visible,38);
 assert.equal(f.state.models,39,'Only one retained warm model is additional to the normal nearby selection');
 f.eye.x=3000;f.update(0,f.eye,3000,0,0,true);
 assert.equal(root.visible,true);assert.equal(f.state.visible,1);assert.equal(f.state.models,39);
});

test('traffic disabled before or during loading stays disabled and does not construct a warm model',async()=>{
 const f=fixture(),asset=deferred();f.setEnabled('off');
 assert.equal(await f.update.prepareShaderModel(),undefined);assert.equal(f.state.loads,0);
 f.setEnabled('on');f.hooks.load=()=>asset.promise;const pending=f.update.prepareShaderModel();
 f.setEnabled('off');asset.resolve();assert.equal(await pending,undefined);
 assert.equal(f.state.models,0);assert.equal(f.state.steps,0);
 f.update(1,f.eye,0,0,0,true);assert.equal(f.state.models,0);
 f.setEnabled('on');assert.ok(await f.update.prepareShaderModel());assert.equal(f.state.loads,1);
});

test('cancellation releases the waiter and a late asset cannot publish its warm model',async()=>{
 const f=fixture(),asset=deferred(),cancel=new AbortController(),reason=Error('context replaced');
 f.hooks.load=()=>asset.promise;
 const rejected=assert.rejects(f.update.prepareShaderModel(cancel.signal),error=>error===reason);
 cancel.abort(reason);await rejected;assert.equal(getEventListeners(cancel.signal,'abort').length,0);
 asset.resolve();await flush();assert.equal(f.state.models,0);assert.equal(f.state.steps,0);
 const root=await f.update.prepareShaderModel();assert.equal(root.visible,false);
 assert.equal(f.state.loads,1);assert.equal(f.state.simulations,1);assert.equal(f.state.models,1);
});

test('an expired optional asset wait stays bounded and late readiness remains reusable',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const f=fixture(),asset=deferred();f.hooks.load=()=>asset.promise;
 const pending=f.update.prepareShaderModel();t.mock.timers.tick(15000);
 assert.equal(await pending,undefined);assert.equal(f.state.models,0);
 asset.resolve();await flush();assert.equal(f.state.models,0);
 assert.ok(await f.update.prepareShaderModel());assert.equal(f.state.loads,1);
});

test('a failed optional asset can retry without requesting it every animation frame',async t=>{
 let now=0;t.mock.method(performance,'now',()=>now);const errors=[];t.mock.method(console,'error',error=>errors.push(error));
 const f=fixture();f.hooks.load=async()=>{throw Error('traffic asset unavailable');};
 assert.equal(await f.update.prepareShaderModel(),undefined);assert.equal(errors.length,1);assert.equal(f.state.loads,1);
 for(let i=0;i<60;i++)f.update(i/60,f.eye,0,0,0,true);
 assert.equal(f.state.loads,1);assert.equal(f.state.models,0);
 now=15001;f.hooks.load=async()=>{};f.update(2,f.eye,0,0,0,true);await flush();
 assert.equal(f.state.loads,2);assert.equal(f.state.simulations,1);
 const root=await f.update.prepareShaderModel();assert.equal(root.visible,false);assert.equal(f.state.loads,2);
});

test('empty routes and already aborted preparation do not create placeholder vehicles',async()=>{
 const empty=fixture(0);assert.equal(await empty.update.prepareShaderModel(),undefined);assert.equal(empty.state.models,0);
 const f=fixture(),cancel=new AbortController();cancel.abort();
 await assert.rejects(f.update.prepareShaderModel(cancel.signal),{name:'AbortError'});
 assert.equal(f.state.loads,0);assert.equal(f.state.models,0);
});
