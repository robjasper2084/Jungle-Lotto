import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {cameraFraming,cameraViews,nextCameraView,GyroIntegrator,defaultGyroSettings,readGyroSettings,type GyroSettings} from './precisionCamera.ts';
const off:GyroSettings={...defaultGyroSettings,stabilization:'off'};
function integrate(rate:number,interval:number,settings:GyroSettings=off,angle=0){
 const g=new GyroIntegrator();let yaw=0,pitch=0;
 for(let t=0;t<=1000;t+=interval){const d=g.sample({beta:0,gamma:rate,timestamp:t,screenAngle:angle},settings);yaw+=d.yaw;pitch+=d.pitch;}
 return {yaw,pitch};
}
test('independent X/Y gain, orientation and sampling cadence',()=>{
 const a=integrate(45,10),b=integrate(45,20);
 assert.ok(Math.abs(a.yaw-Math.PI/4)<1e-9);assert.ok(Math.abs(a.yaw-b.yaw)<1e-9);
 assert.ok(Math.abs(integrate(45,10,{...off,x:200}).yaw-2*a.yaw)<1e-9);
 assert.ok(Math.abs(integrate(45,10,{...off,invertX:true}).yaw+a.yaw)<1e-9);
 const rotated=integrate(45,10,{...off,y:200},90);
 assert.ok(Math.abs(rotated.yaw)<1e-9);assert.ok(Math.abs(rotated.pitch-Math.PI/2)<1e-9);
});
test('extra-high rejects tremor, retains deliberate turns, and resets gaps',()=>{
 const stable={...off,stabilization:'extra-high'} as const;
 assert.equal(integrate(.5,10,stable).yaw,0);
 assert.ok(integrate(180,10,stable).yaw>2.8);
 const g=new GyroIntegrator(),s={beta:20,gamma:40,screenAngle:0};
 assert.deepEqual(g.sample({...s,timestamp:10},off),{yaw:0,pitch:0});
 assert.notEqual(g.sample({...s,timestamp:20},off).yaw,0);
 assert.deepEqual(g.sample({...s,timestamp:300},off),{yaw:0,pitch:0});
 assert.deepEqual(g.sample({...s,timestamp:310,screenAngle:90},off),{yaw:0,pitch:0});
 assert.deepEqual(g.sample({...s,timestamp:320,beta:null},off),{yaw:0,pitch:0});
 g.reset();assert.deepEqual(g.sample({...s,timestamp:330},off),{yaw:0,pitch:0});
});
test('invalid storage values are clamped or replaced',()=>{
 assert.deepEqual(readGyroSettings({x:999,y:-100,stabilization:'other',invertX:1,invertY:true}),{x:400,y:25,stabilization:'standard',invertX:false,invertY:true});
 assert.deepEqual(readGyroSettings(null),defaultGyroSettings);
});
test('expanded cycle, restricted cycle, exact original chase framing, mirrored shoulders',()=>{
 let view=nextCameraView('elevated',true);for(const expected of cameraViews){assert.equal(view,expected);view=nextCameraView(view,true);}
 assert.equal(nextCameraView('fpp',false),'chase');assert.equal(nextCameraView('chase',false),'fpp');
 for(const mode of ['ground','car','boat','flight'] as const){
  assert.deepEqual(cameraFraming('chase',mode),{distanceScale:1,heightDelta:0,side:0,fovDelta:0});
  assert.equal(cameraFraming('shoulder-right',mode).side,-cameraFraming('shoulder-left',mode).side);
  assert.ok(cameraFraming('elevated',mode).heightDelta>cameraFraming('wide',mode).heightDelta);
 }
});

test('one-press V returns every external preset to the original cockpit; all seven views remain explicit',()=>{
 for(const view of cameraViews){assert.equal(nextCameraView(view,false),view==='fpp'?'chase':'fpp');}
 const main=readFileSync(new URL('./main.ts',import.meta.url),'utf8'),html=readFileSync(new URL('../../index.html',import.meta.url),'utf8');
 assert.match(main,/function cycleView\(advanced=false\)/);assert.match(main,/advanced&&expandedViews\(\)/);
 assert.equal(main.split("if(e.code==='KeyV')cycleView(e.shiftKey);").length-1,2);
 assert.ok(main.includes("el('view').onclick=()=>cycleView();"));assert.ok(main.includes("cameraViews.includes(next))selectCameraView(next)"));
 const picker=html.match(/<select id="camera-preset"[^>]*>(.*?)<\/select>/s);assert.ok(picker);
 for(const view of cameraViews)assert.ok(picker[1].includes('value="'+view+'"'));
});
