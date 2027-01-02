import test from 'node:test';
import assert from 'node:assert/strict';
import {IslandController,type ControllerAction} from './islandController.ts';
import {SoloGamepad} from './soloGamepad.ts';

function fixture(){
 const device={index:2,id:'test',mapping:'standard',connected:true,axes:[0,0,0,0],
  buttons:Array.from({length:17},()=>({pressed:false,value:0}))};
 const actions:ControllerAction[]=[],camera:number[][]=[];
 const input=new IslandController({
  action(a){actions.push(a);},look(x,y){camera.push([x,y]);}
 },new SoloGamepad(()=>[device]));
 const poll=()=>input.drive(1/60);
 poll();
 return {device,input,actions,camera,poll};
}

test('solo controls dispatch once per press and leave buttons held for the vehicle simulation',()=>{
 const {device:d,poll,actions}=fixture();
 for(const [key,expected] of [[0,'primary'],[1,'mount'],[2,'recover'],[3,'view'],[8,'menu'],
  [9,'pause'],[11,'center'],[12,'guide'],[13,'advancedView']] as const){
  d.buttons[key].pressed=true;
  const first=poll();
  if(![0,3,11,13].includes(key))assert.equal(first,undefined);
  assert.equal(poll()?.primary,key===0);
  assert.deepEqual(actions.splice(0),[expected]);
  d.buttons[key].pressed=false;
  assert.equal(poll()?.primary,false);
 }
});

test('both sticks, triggers, lift and sprint preserve analogue range and cap look after long frames',()=>{
 const {device:d,poll,input,camera}=fixture();
 d.axes=[.58,0,1,-1];d.buttons[7].value=1;
 d.buttons[5].pressed=d.buttons[10].pressed=true;
 const f=input.drive(2)!;
 assert.ok(Math.abs(f.steer-.5)<1e-6);
 assert.deepEqual([f.throttle,f.lift,f.boost],[1,1,true]);
 assert.deepEqual(camera,[[-.13,-.085]]);
 d.buttons[7].value=0;d.buttons[6].value=1;
 d.buttons[4].pressed=true;d.buttons[5].pressed=false;
 assert.deepEqual([poll()?.throttle,f.lift],[-1,-1]);
});

test('disconnect brakes an active session via pause exactly once, including after a held trigger',()=>{
 const {device:d,poll,actions}=fixture();
 d.connected=false;poll();assert.deepEqual(actions,[]);
 d.connected=true;poll();
 d.buttons[7].value=1;assert.equal(poll()?.throttle,1);
 d.connected=false;assert.equal(poll(),undefined);poll();
 assert.deepEqual(actions,['pause']);
 d.connected=true;assert.equal(poll(),undefined);
 d.buttons[7].value=0;assert.equal(poll()?.throttle,0);
 assert.deepEqual(actions,['pause']);
});

test('pause wins over simultaneous actions and resume cannot carry input into a ride',()=>{
 const {device:d,poll,input,actions}=fixture();
 d.buttons[0].pressed=d.buttons[9].pressed=true;
 assert.equal(poll(),undefined);input.navigate(10,false,true);
 assert.deepEqual(actions,['pause']);
 d.buttons[0].pressed=d.buttons[9].pressed=false;input.navigate(20,false,true);
 d.buttons[0].pressed=true;input.navigate(30,false,true);
 assert.deepEqual(actions,['pause','pause']);
 assert.equal(poll(),undefined);d.buttons[0].pressed=false;
 assert.equal(poll()?.primary,false);assert.deepEqual(actions,['pause','pause']);
});

test('suspension, input reset and disposal never carry motion across modes',()=>{
 const {device:d,poll,input,actions}=fixture();
 for(const release of [()=>input.suspend(),()=>input.clear()]){
  d.axes[1]=-1;assert.equal(poll()?.throttle,1);
  release();assert.equal(poll(),undefined);
  d.axes[1]=0;assert.equal(poll()?.throttle,0);
 }
 input.dispose();d.buttons[0].pressed=true;
 assert.equal(poll(),undefined);assert.deepEqual(actions,[]);
});
