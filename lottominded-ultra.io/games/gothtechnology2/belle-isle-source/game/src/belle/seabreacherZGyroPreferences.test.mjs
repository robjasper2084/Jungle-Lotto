import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createGyroControls} from './gyroControls.ts';
import {installAquaticGyro} from './aquaticGyro.mjs';

const key='belle-gyro-v1';
const initial={x:100,y:100,stabilization:'off',invertX:false,invertY:false};
function environment(t){
 const originals=new Map(['window','document','localStorage','DeviceMotionEvent'].map(name=>[name,Object.getOwnPropertyDescriptor(globalThis,name)]));
 t.after(()=>{for(const [name,descriptor]of originals){if(descriptor)Object.defineProperty(globalThis,name,descriptor);else delete globalThis[name];}});
 const events=()=>{
  const listeners=new Map();
  return {addEventListener(type,fn){if(!listeners.has(type))listeners.set(type,new Set());listeners.get(type).add(fn);},removeEventListener(type,fn){listeners.get(type)?.delete(fn);},emit(type,event={}){for(const fn of [...(listeners.get(type)??[])])fn(event);}};
 };
 const element=()=>({value:'',checked:false,textContent:'',disabled:false,attributes:new Map(),nextElementSibling:{textContent:''},setAttribute(name,value){this.attributes.set(name,value);},before(){}});
 const mainNodes=new Map(),fieldsets=[],saved=new Map([[key,JSON.stringify(initial)]]);
 let reads=0,writes=0,unavailable=false;
 const storage={getItem(name){reads++;if(unavailable)throw Error('Storage unavailable');return saved.get(name)??null;},setItem(name,value){writes++;if(unavailable)throw Error('Storage unavailable');saved.set(name,value);}};
 const doc={...events(),hidden:false,getElementById(id){if(!mainNodes.has(id))mainNodes.set(id,element());return mainNodes.get(id);},createElement(){
  const fields=new Map(),fieldset={style:{},innerHTML:'',querySelector(selector){if(!fields.has(selector)){const node=element();if(selector==='[name="gyro-use"]')node.value='camera';fields.set(selector,node);}return fields.get(selector);}};
  fieldsets.push(fields);return fieldset;
 }};
 class MotionEvent{}
 const win={...events(),screen:{orientation:{angle:0}},isSecureContext:true,DeviceMotionEvent:MotionEvent};
 for(const [name,value]of Object.entries({window:win,document:doc,localStorage:storage,DeviceMotionEvent:MotionEvent}))Object.defineProperty(globalThis,name,{value,writable:true,configurable:true});
 return {win,doc,mainNodes,saved,panel:{querySelector:()=>element()},fieldsets,get reads(){return reads;},get writes(){return writes;},set unavailable(value){unavailable=value;}};
}

// Exercise the actual mode-exit body without booting the island renderer.
const exitSource=readFileSync(new URL('./main.ts',import.meta.url),'utf8').match(/ function exitSub\(\)\{\r?\n[\s\S]*?\r?\n \}/)?.[0];
assert.ok(exitSource,'The island return boundary must be available to this regression');
function exitAquatic(gyro){
 let refreshes=0,focuses=0;
 const boundary=new Function('gyro','clear','release','canvas',`let seabreacherReview={active:true},resetFrameClock=false,snap=false;${exitSource};exitSub();return {seabreacherReview,resetFrameClock,snap};`);
 const result=boundary({...gyro,refreshSettings(){refreshes++;gyro.refreshSettings();}},()=>gyro.reset(),()=>{}, {focus(){focuses++;}});
 assert.deepEqual(result,{seabreacherReview:undefined,resetFrameClock:true,snap:true});
 assert.equal(focuses,1);
 assert.equal(refreshes,1,'Reload shared preferences once at the actual aquatic exit boundary');
}
const motion=(env,timeStamp)=>env.win.emit('devicemotion',{rotationRate:{beta:45,gamma:0},timeStamp});

test('aquatic Y tuning survives actual mode exit, updates global motion, and survives a later global X edit',async t=>{
 const env=environment(t),applied=[];
 let aquaticActive=false,aquatic;
 const global=createGyroControls(()=>aquaticActive,delta=>applied.push(delta));
 try{
  await env.mainNodes.get('gyro-toggle').onclick();
  motion(env,0);motion(env,10);
  assert.equal(applied.length,1);const originalPitch=applied[0].pitch;
  aquaticActive=true;
  aquatic=installAquaticGyro(env.panel,()=>false,()=>false);
  const fields=env.fieldsets.at(-1),y=fields.get('[name="gyro-y"]');
  y.value='200';y.oninput();
  assert.equal(JSON.parse(env.saved.get(key)).y,200);
  motion(env,20);assert.equal(applied.length,1,'The global gyro is blocked while aquatic controls own input');
  aquatic.dispose();aquatic=undefined;aquaticActive=false;
  const reads=env.reads,writes=env.writes;
  exitAquatic(global);
  assert.equal(env.reads,reads+1);assert.equal(env.writes,writes,'Refreshing preferences must not overwrite them');
  assert.equal(env.mainNodes.get('gyro-y').value,'200');
  assert.equal(env.mainNodes.get('gyro-y-value').textContent,'200%');
  assert.equal(env.mainNodes.get('gyro-toggle').attributes.get('aria-pressed'),'true','Mode exit preserves explicit sensor permission');
  motion(env,30);assert.equal(applied.length,1,'The first returning sample only establishes the new baseline');
  motion(env,40);assert.equal(applied.length,2);
  assert.ok(Math.abs(applied[1].pitch-originalPitch*2)<1e-12,'The returning global camera uses the refreshed gain');
  const x=env.mainNodes.get('gyro-x');x.value='150';x.oninput();
  assert.deepEqual(JSON.parse(env.saved.get(key)),{...initial,x:150,y:200});
  aquatic=installAquaticGyro(env.panel,()=>false,()=>false);
  assert.equal(env.fieldsets.at(-1).get('[name="gyro-x"]').value,'150');
  assert.equal(env.fieldsets.at(-1).get('[name="gyro-y"]').value,'200');
 }finally{aquatic?.dispose();global.dispose();}
});

test('mode refresh normalizes persisted values and retains valid session settings when storage cannot be read',t=>{
 const env=environment(t),global=createGyroControls(()=>false,()=>{});
 try{
  env.saved.set(key,JSON.stringify({x:999,y:-100,stabilization:'invalid',invertX:1,invertY:true}));
  global.refreshSettings();
  assert.equal(env.mainNodes.get('gyro-x').value,'400');
  assert.equal(env.mainNodes.get('gyro-y').value,'25');
  assert.equal(env.mainNodes.get('gyro-level').value,'standard');
  assert.equal(env.mainNodes.get('gyro-invert-x').checked,false);
  assert.equal(env.mainNodes.get('gyro-invert-y').checked,true);
  assert.equal(env.writes,0,'Validation during refresh is read-only');
  env.saved.set(key,'{invalid JSON');assert.doesNotThrow(()=>global.refreshSettings());
  assert.equal(env.mainNodes.get('gyro-y').value,'25');
  env.unavailable=true;assert.doesNotThrow(()=>global.refreshSettings());
  assert.equal(env.mainNodes.get('gyro-x').value,'400');
  env.unavailable=false;
  const x=env.mainNodes.get('gyro-x');x.value='150';x.oninput();
  assert.deepEqual(JSON.parse(env.saved.get(key)),{x:150,y:25,stabilization:'standard',invertX:false,invertY:true});
 }finally{global.dispose();}
});

test('both sensor reset paths stay free of preference polling and disposed global controls cannot refresh',async t=>{
 const env=environment(t);
 let blocked=true;
 const global=createGyroControls(()=>blocked,()=>{}),aquatic=installAquaticGyro(env.panel,()=>blocked,()=>false);
 try{
  await env.mainNodes.get('gyro-toggle').onclick();
  await env.fieldsets.at(-1).get('button').onclick();
  const reads=env.reads,writes=env.writes;
  for(let i=0;i<12;i++){
   global.reset();aquatic.reset();motion(env,i*10);aquatic.read();
   env.win.emit('blur');env.win.emit('orientationchange');env.doc.emit('visibilitychange');
  }
  blocked=false;motion(env,200);motion(env,210);aquatic.read();
  assert.equal(env.reads,reads,'Resets, blocked samples, and active samples must not read storage');
  assert.equal(env.writes,writes);
  global.refreshSettings();assert.equal(env.reads,reads+1);
  global.dispose();global.refreshSettings();assert.equal(env.reads,reads+1,'Disposed controls do not reread storage');
 }finally{aquatic.dispose();global.dispose();}
});
