import test from 'node:test';
import assert from 'node:assert/strict';
import {SoloGamepad,type SoloGamepadSnapshot} from './soloGamepad.ts';

function controller(index=0,id='USB controller'){
 return {index,id,connected:true,mapping:'standard',axes:[0,0,0,0],
  buttons:Array.from({length:17},()=>({pressed:false,value:0}))};
}
function quiet(f:Readonly<SoloGamepadSnapshot>){
 assert.deepEqual([f.steer,f.throttle,f.lookX,f.lookY,f.brake,f.held,f.pressed,f.released],[0,0,0,0,0,0,0,0]);
}
function close(actual:number,expected:number){assert.ok(Math.abs(actual-expected)<1e-12,actual+' vs '+expected);}

test('the first menu press after neutral works and standard button edges last one sample',()=>{
 const pad=controller(),input=new SoloGamepad(()=>[null,pad]);
 const f=input.sample('menu');assert.ok(f.connected&&f.armed);quiet(f);
 pad.buttons[0].pressed=true;
 assert.strictEqual(input.sample('menu'),f);
 assert.equal(f.pressed,1);assert.equal(f.held,1);
 pad.buttons[15].pressed=true;
 input.sample('menu');assert.equal(f.pressed,1<<15);assert.equal(f.held,1|(1<<15));
 input.sample('menu');assert.equal(f.pressed,0);assert.equal(f.released,0);
 pad.buttons[0].pressed=false;input.sample('menu');assert.equal(f.released,1);
 pad.buttons[15].pressed=false;input.sample('menu');assert.equal(f.released,1<<15);
 input.sample('menu');quiet(f);input.dispose();
});

test('rescaled sticks, triggers and D-pad stay independent of each other',()=>{
 const pad=controller(),input=new SoloGamepad(()=>[pad]);
 pad.axes=[.15,-.16,-.08,.01];pad.buttons[6].value=.04;
 const f=input.sample('play');assert.ok(f.armed);quiet(f);
 pad.axes=[.58,-.58,-.58,.58];pad.buttons[6].value=0;
 input.sample('play');close(f.steer,.5);close(f.throttle,.5);close(f.lookX,-.5);close(f.lookY,.5);
 pad.axes=[-1,1,1,-1];input.sample('play');
 assert.deepEqual([f.steer,f.throttle,f.lookX,f.lookY],[-1,-1,1,-1]);
 pad.axes.fill(0);pad.buttons[7].value=.525;input.sample('play');
 close(f.throttle,.5);assert.equal(f.brake,0);assert.equal(f.pressed,1<<7);
 pad.buttons[7].value=0;pad.buttons[6].value=.525;input.sample('play');
 close(f.throttle,-.5);close(f.brake,.5);assert.equal(f.released,1<<7);
 pad.buttons[6].value=1;pad.buttons[7].value=1;input.sample('play');
 assert.equal(f.throttle,0);assert.equal(f.brake,1);
 pad.buttons[6].value=pad.buttons[7].value=0;pad.buttons[12].pressed=true;
 input.sample('play');assert.equal(f.pressed,1<<12);assert.equal(f.throttle,0);assert.equal(f.steer,0);
 input.dispose();
});

test('missing or invalid analog readings do not introduce movement or a button edge',()=>{
 const pad=controller(),input=new SoloGamepad(()=>[pad]);
 pad.axes=[NaN,Infinity];pad.buttons[6].value=Infinity;pad.buttons[7].value=NaN;
 const f=input.sample('play');assert.ok(f.armed);
 input.sample('play');quiet(f);
 pad.axes=[3,-2];pad.buttons.length=2;input.sample('play');
 assert.deepEqual([f.steer,f.throttle,f.lookX,f.lookY,f.brake],[1,1,0,0,0]);
 input.dispose();
});

test('a menu reads only the left stick for navigation and requires neutral on every mode change',()=>{
 const pad=controller(),input=new SoloGamepad(()=>[pad]);
 pad.buttons[0].pressed=true;
 const f=input.sample('menu');assert.ok(f.connected&&!f.armed);quiet(f);
 pad.buttons[0].pressed=false;input.sample('menu');assert.ok(f.armed);quiet(f);
 pad.axes=[1,-1,-1,1];pad.buttons[6].value=1;input.sample('menu');
 assert.deepEqual([f.steer,f.throttle,f.lookX,f.lookY,f.brake],[1,1,0,0,0]);
 input.sample('play');assert.equal(f.armed,false);quiet(f);
 pad.axes.fill(0);pad.buttons[6].value=.15;input.sample('play');assert.equal(f.armed,false);quiet(f);
 pad.buttons[6].value=0;input.sample('play');assert.ok(f.armed);quiet(f);
 pad.buttons[9].pressed=true;input.sample('play');assert.equal(f.pressed,1<<9);
 input.sample('menu');assert.equal(f.armed,false);quiet(f);
 pad.buttons[9].pressed=false;input.sample('menu');assert.ok(f.armed);quiet(f);
 pad.buttons[7].value=1;input.sample('menu');assert.equal(f.throttle,0);
 input.reset();quiet(f);input.sample('menu');assert.equal(f.armed,false);quiet(f);
 input.dispose();
});

test('a single standard pad retains control across fresh objects and lower-slot hot-plug',()=>{
 const pad=controller(3),other=controller(0),xr=controller(-1),unknown=controller(2);
 unknown.mapping='';xr.mapping='xr-standard';
 const pads=[other,xr,unknown,pad];other.connected=false;pad.connected=false;
 const input=new SoloGamepad(()=>pads);
 const f=input.sample('play');assert.equal(f.connected,false);quiet(f);
 xr.mapping='standard';input.sample('play');assert.equal(f.connected,false);
 pad.connected=true;input.sample('play');assert.ok(f.armed);
 other.connected=true;other.buttons[0].pressed=true;
 pads[3]={...pad,axes:[.58,0,0,0]};input.sample('play');
 close(f.steer,.5);assert.equal(f.held,0);
 pads[3].connected=false;input.sample('play');
 assert.ok(f.disconnected&&!f.connected&&!f.armed);quiet(f);
 input.sample('play');assert.ok(f.connected&&!f.armed&&!f.disconnected);quiet(f);
 other.buttons[0].pressed=false;input.sample('play');assert.ok(f.armed);quiet(f);
 pads[0]=controller(0,'replacement');pads[0].buttons[0].pressed=true;
 input.sample('play');assert.ok(f.disconnected);quiet(f);
 input.sample('play');assert.ok(!f.disconnected&&!f.armed);quiet(f);
 input.dispose();
});

test('blocked reads, off mode and disposal cannot latch controls or repeatedly signal loss',()=>{
 const pad=controller();let blocked=false,polls=0;
 const input=new SoloGamepad(()=>{polls++;if(blocked)throw Error('denied');return [pad];});
 const f=input.sample('off');assert.equal(polls,0);quiet(f);
 input.sample('play');pad.buttons[0].pressed=true;input.sample('play');assert.equal(f.held,1);
 blocked=true;input.sample('play');assert.equal(f.disconnected,true);quiet(f);
 input.sample('play');assert.equal(f.disconnected,false);quiet(f);
 blocked=false;input.sample('play');assert.equal(f.armed,false);quiet(f);
 input.sample('off');const before=polls;input.sample('off');assert.equal(polls,before);
 assert.ok(!f.armed&&!f.connected&&!f.disconnected);quiet(f);
 input.dispose();input.dispose();input.sample('play');assert.equal(polls,before);quiet(f);
});

test('browser polling sleeps while empty and resets held inputs across focus, visibility and same-slot reconnects',()=>{
 const view=new EventTarget(),page=Object.assign(new EventTarget(),{hidden:false,hasFocus:()=>true});
 const pad=controller(),pads:(typeof pad|null)[]=[null];let polls=0;
 const fake={window:view,document:page,navigator:{getGamepads(){polls++;return pads;}}};
 const saved=Object.getOwnPropertyDescriptors(globalThis);
 for(const [key,value] of Object.entries(fake))Object.defineProperty(globalThis,key,{configurable:true,value});
 const signal=(name:string,gamepad=pad)=>view.dispatchEvent(Object.assign(new Event(name),{gamepad}));
 try{
  const input=new SoloGamepad(),f=input.sample('play');
  for(let i=0;i<20;i++)assert.strictEqual(input.sample('play'),f);
  assert.equal(polls,1);
  pads[0]=pad;signal('gamepadconnected');input.sample('play');assert.ok(f.armed);
  pad.axes[1]=-1;input.sample('play');assert.equal(f.throttle,1);
  signal('gamepaddisconnected',controller(2));input.sample('play');assert.equal(f.throttle,1);
  signal('blur');quiet(f);const before=polls;input.sample('play');assert.equal(polls,before);
  signal('focus');input.sample('play');assert.equal(f.armed,false);quiet(f);
  pad.axes[1]=0;input.sample('play');pad.buttons[0].pressed=true;input.sample('play');assert.equal(f.pressed,1);
  page.hidden=true;page.dispatchEvent(new Event('visibilitychange'));quiet(f);
  page.hidden=false;page.dispatchEvent(new Event('visibilitychange'));input.sample('play');quiet(f);assert.ok(!f.armed);
  pad.buttons[0].pressed=false;input.sample('play');assert.ok(f.armed);
  signal('gamepaddisconnected');signal('gamepadconnected');pad.buttons[0].pressed=true;
  input.sample('play');assert.ok(f.disconnected);quiet(f);
  input.sample('play');assert.ok(!f.disconnected&&!f.armed);quiet(f);
  input.dispose();const end=polls;signal('gamepadconnected');signal('focus');input.sample('menu');
  assert.equal(polls,end);quiet(f);
 }finally{
  for(const key of Object.keys(fake)){
   if(saved[key])Object.defineProperty(globalThis,key,saved[key]);else Reflect.deleteProperty(globalThis,key);
  }
 }
});
