import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {HydroZ} from './zHydro.mjs';
import {riverPilot} from './riverPilot.mjs';
import {openSeabreacherReview} from './seabreacherZReview.mjs';

// Real mode constructors and real pads, with a small DOM facade. Each test
// stops at the physics boundary; this checks input state, not native rendering.
class Element extends EventTarget {
 constructor(tag,document){
  super();this.tagName=tag;this.ownerDocument=document;this.children=[];this.dataset={};this.attributes={};this.captures=new Set();
  this.style={setProperty(name,value){this[name]=value}};this.hidden=false;this.open=false;this.value='';this.offsetWidth=100;
  this.className='';this.classList={add:(...names)=>{this.className=[...new Set([...this.className.split(' '),...names])].join(' ')},
   remove:(name)=>{this.className=this.className.split(' ').filter(n=>n!==name).join(' ')},
   toggle:(name,on)=>{const value=on??!this.className.split(' ').includes(name);value?this.classList.add(name):this.classList.remove(name);return value}};
 }
 append(...nodes){for(const node of nodes){node.remove();node.parentElement=this;this.children.push(node)}}
 prepend(...nodes){for(const node of [...nodes].reverse()){node.remove();node.parentElement=this;this.children.unshift(node)}}
 remove(){if(this.parentElement){const list=this.parentElement.children;list.splice(list.indexOf(this),1);this.parentElement=null}}
 after(...nodes){const p=this.parentElement,index=p.children.indexOf(this);for(const node of nodes)node.remove();p.children.splice(index+1,0,...nodes);for(const node of nodes)node.parentElement=p}
 before(...nodes){const p=this.parentElement,index=p.children.indexOf(this);for(const node of nodes)node.remove();p.children.splice(index,0,...nodes);for(const node of nodes)node.parentElement=p}
 get firstChild(){return this.children[0]}
 setAttribute(name,value){this.attributes[name]=String(value);if(name==='class')this.className=value;else if(name==='style')this.style.cssText=value;else if(name.startsWith('data-'))this.dataset[name.slice(5).replace(/-([a-z])/g,(_,c)=>c.toUpperCase())]=value;else this[name]=value}
 getAttribute(name){return this.attributes[name]}
 set innerHTML(html){
  this.children=[];const stack=[this];
  for(const match of html.matchAll(/<\/?([\w-]+)([^>]*)>/g)){
   const [token,tag,attrs]=match;
   if(token.startsWith('</')){if(stack.length>1)stack.pop();continue}
   const node=this.ownerDocument.createElement(tag);
   for(const a of attrs.matchAll(/([\w-]+)(?:="([^"]*)")?/g))node.setAttribute(a[1],a[2]??true);
   stack.at(-1).append(node);
   if(!['input','br','hr','img','meta','link'].includes(tag))stack.push(node);
  }
  for(const select of this.querySelectorAll('select'))select.value=select.options[0]?.value??'';
 }
 get options(){return this.children.filter(node=>node.tagName==='option')}
 matches(selector){
  const tag=selector.match(/^[\w-]+/)?.[0],id=selector.match(/#([\w-]+)/)?.[1],cls=selector.match(/\.([\w-]+)/)?.[1];
  if(tag&&tag!==this.tagName||id&&id!==this.id||cls&&!this.className.split(' ').includes(cls))return false;
  for(const [,name,quoted,bare] of selector.matchAll(/\[([\w-]+)(?:=(?:"([^"]*)"|([^\]]+)))?\]/g)){
   const value=quoted??bare,actual=name==='open'?this.open?true:undefined:name.startsWith('data-')?this.dataset[name.slice(5).replace(/-([a-z])/g,(_,c)=>c.toUpperCase())]:this.attributes[name];
   if(actual===undefined||value!==undefined&&String(actual)!==value)return false;
  }
  return true;
 }
 querySelectorAll(selector){const result=[];const visit=node=>{for(const child of node.children){if(child.matches(selector))result.push(child);visit(child)}};visit(this);return result}
 querySelector(selector){return this.querySelectorAll(selector)[0]??null}
 closest(selector){return this.matches(selector)?this:this.parentElement?.closest(selector)}
 focus(){this.ownerDocument.activeElement=this}
 showModal(){this.open=true}
 close(){if(this.open){this.open=false;this.dispatchEvent(new Event('close'))}}
 setPointerCapture(id){this.captures.add(id)}
 hasPointerCapture(id){return this.captures.has(id)}
 releasePointerCapture(id){this.captures.delete(id)}
 getBoundingClientRect(){return {x:0,y:0,left:0,top:0,width:200,height:200}}
 getContext(){return new Proxy({},{get:(_target,name)=>name==='createLinearGradient'||name==='createRadialGradient'?()=>({addColorStop(){}}):()=>{}})}
 dispatchEvent(event){const result=super.dispatchEvent(event);this['on'+event.type]?.(event);return result&&!event.defaultPrevented}
 click(){this.dispatchEvent(Object.assign(new Event('click',{cancelable:true}),{detail:0}))}
}
function dom(t){
 const document=new EventTarget();document.hidden=false;document.createElement=tag=>new Element(tag,document);
 const cleanups=[];document.cleanup=fn=>cleanups.push(fn);t.after(()=>{for(const cleanup of cleanups)cleanup()});
 document.head=document.createElement('head');document.body=document.createElement('body');
 document.documentElement=document.createElement('html');document.documentElement.append(document.head,document.body);
 document.querySelector=s=>document.documentElement.querySelector(s);document.getElementById=id=>document.querySelector('#'+id);
 for(const [name,value] of Object.entries({document,window:new EventTarget(),ResizeObserver:class{observe(){}disconnect(){}},localStorage:{getItem:()=>null,setItem(){}},matchMedia:()=>({matches:false})})){
  const old=Object.getOwnPropertyDescriptor(globalThis,name);Object.defineProperty(globalThis,name,{configurable:true,value});
  t.after(()=>{if(old)Object.defineProperty(globalThis,name,old);else Reflect.deleteProperty(globalThis,name)});
 }
 return document;
}
function event(target,type,values={}){const e=new Event(type,{cancelable:true});for(const [key,value] of Object.entries(values))Object.defineProperty(e,key,{value});target.dispatchEvent(e);return e}
const key=(code,repeat=false)=>event(window,'keydown',{code,repeat});
const pointer=(target,id)=>event(target,'pointerdown',{pointerId:id,button:0,clientX:100,clientY:100,timeStamp:1});
function physicsBoundary(t,method){
 const calls=[],stop=Error('Stop before advancing physics');
 t.mock.method(HydroZ.prototype,method,function(dt,input){calls.push({dt,input:structuredClone(input),state:this.snapshot()});throw stop});
 return {calls,frame(mode){assert.throws(()=>mode.frame(null,.01,false),error=>error===stop);return calls.at(-1)}};
}

test('river recovery clears keys, cruise and captured steering without moving the pilot or consuming dialog keys',t=>{
 const doc=dom(t),boundary=physicsBoundary(t,'freeMotion');let clock=4,updates=0,closed=0;
 const host={scene:new T.Scene(),terrain:{land:()=>false,raycastFlight:()=>null},world:{boatWake(){},trafficRay:()=>null},time(dt){updates++;clock+=dt;return clock}};
 const pilot=riverPilot(host,{kind:'silver',x:0,z:0,heading:0,depth:0},{x:0,z:0},()=>closed++);doc.cleanup(()=>pilot.dispose());
 const exclusions=doc.getElementById('river-pilot').querySelector('style').textContent.match(/body:has\(#river-pilot\) > :not\(([^)]+)\)\{visibility:hidden\}/)?.[1];
 assert(exclusions?.split(',').includes('.graphics-recovery'),'river UI hiding must leave the recovery modal visible');
 const gas=doc.getElementById('r-gas'),zone=doc.getElementById('r-zone');
 assert.equal(key('KeyW').defaultPrevented,true);assert.equal(boundary.frame(pilot).input.throttle,1);
 key('KeyD');pointer(zone,7);gas.click();assert(zone.hasPointerCapture(7));
 const prior=boundary.calls.at(-1).state,clockBefore=clock,updatesBefore=updates;
 pilot.setInputSuspended(true);assert.equal(zone.hasPointerCapture(7),false);
 for(const code of ['KeyW','KeyE','KeyV','KeyF','Space','Enter','Escape','Tab'])assert.equal(key(code).defaultPrevented,false);
 pointer(zone,8);pointer(gas,9);gas.click();assert.equal(zone.hasPointerCapture(8),false);assert.equal(gas.hasPointerCapture(9),false);
 pilot.frame(null,30,false);assert.equal(clock,clockBefore);assert.equal(updates,updatesBefore);assert.equal(closed,0);
 pilot.setInputSuspended(false);const resumed=boundary.frame(pilot);
 assert.equal(Math.abs(resumed.input.throttle),0);assert.equal(Math.abs(resumed.input.steer),0);assert.deepEqual(resumed.state,prior);
 gas.click();assert.equal(boundary.frame(pilot).input.throttle,.68,'normal tap cruise is unchanged');
 pilot.setInputSuspended(true);pilot.setInputSuspended(false);assert.equal(Math.abs(boundary.frame(pilot).input.throttle),0);
 key('KeyW');assert.equal(boundary.frame(pilot).input.throttle,1,'fresh input works after resume');
});

test('dive-lab recovery clears all held inputs while retaining underwater pose and observation state',t=>{
 const doc=dom(t),boundary=physicsBoundary(t,'advance'),mode=openSeabreacherReview({preview:true,closed(){}});doc.cleanup(()=>mode.dispose());
 const dialog=doc.getElementById('seabreacher-review'),hold=dialog.querySelector('[data-hold="KeyQ"]'),gas=doc.getElementById('z-thrust'),zone=doc.getElementById('z-zone');
 key('KeyL');key('KeyV');key('KeyW');pointer(hold,5);
 const before=boundary.frame(mode);assert.equal(before.input.throttle,1);assert.equal(before.input.dive,1);assert.equal(before.state.pose.depth,8);
 pointer(zone,6);
 mode.setInputSuspended(true);assert.equal(hold.hasPointerCapture(5),false);assert.equal(zone.hasPointerCapture(6),false);
 const count=boundary.calls.length;mode.frame(null,30,false);assert.equal(boundary.calls.length,count);
 for(const code of ['KeyW','KeyL','KeyF','KeyV','Space','Enter','Escape','Tab'])assert.equal(key(code).defaultPrevented,false);
 assert.equal(event(hold,'keydown',{code:'Enter'}).defaultPrevented,false);pointer(hold,7);pointer(gas,8);gas.click();
 assert.equal(hold.hasPointerCapture(7),false);assert.equal(gas.hasPointerCapture(8),false);
 mode.setInputSuspended(false);const after=boundary.frame(mode);
 assert.deepEqual(after.state,before.state,'recovery does not reset depth, ballast, speed or resources');
 assert.deepEqual(after.input,{throttle:0,steer:0,dive:0,trim:0,observe:true,dock:false,releaseDock:false,emergency:false,deadMan:false});
 assert.equal(doc.getElementById('z-view').getAttribute('aria-pressed'),'true','camera choice is retained');
 gas.click();assert.equal(boundary.frame(mode).input.throttle,.68,'normal pad cruise is unchanged');
 mode.setInputSuspended(true);mode.setInputSuspended(false);assert.equal(boundary.frame(mode).input.throttle,0);
 key('KeyW');assert.equal(boundary.frame(mode).input.throttle,1,'fresh input works after resume');
});

test('a pending dive cannot open a new modal above graphics recovery and can be requested after resume',async t=>{
 const doc=dom(t),host={scene:new T.Scene(),terrain:{land:()=>false,raycastFlight:()=>null},world:{boatWake(){},trafficRay:()=>null},time:()=>0};
 const pilot=riverPilot(host,{kind:'silver',x:0,z:0,heading:0,depth:0},{x:0,z:0},()=>{});doc.cleanup(()=>pilot.dispose());
 const dialog=doc.getElementById('river-pilot'),button=dialog.querySelector('[data-cmd="basin"]');
 key('KeyQ');assert.equal(button.textContent,'Loading…');pilot.setInputSuspended(true);
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(dialog.open,true);assert.equal(doc.getElementById('seabreacher-review'),null);assert.equal(button.textContent,'↓ Dive basin');
 pilot.setInputSuspended(false);key('KeyQ');await new Promise(resolve=>setImmediate(resolve));
 assert.equal(dialog.open,false);assert.equal(doc.getElementById('seabreacher-review')?.open,true);
 pilot.setInputSuspended(true);assert.equal(key('KeyW').defaultPrevented,false,'suspension reaches the nested lab');
 pilot.setInputSuspended(false);assert.equal(key('KeyW').defaultPrevented,true,'nested lab accepts fresh input after resume');
});


test('resume before a cancelled dive import settles cannot publish the old modal',async t=>{
 const doc=dom(t),host={scene:new T.Scene(),terrain:{land:()=>false,raycastFlight:()=>null},world:{boatWake(){},trafficRay:()=>null},time:()=>0};
 const pilot=riverPilot(host,{kind:'silver',x:0,z:0,heading:0,depth:0},{x:0,z:0},()=>{});doc.cleanup(()=>pilot.dispose());
 const dialog=doc.getElementById('river-pilot'),button=dialog.querySelector('[data-cmd="basin"]');
 key('KeyQ');assert.equal(button.textContent,'Loading…');
 pilot.setInputSuspended(true);pilot.setInputSuspended(false);
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(dialog.open,true);assert.equal(doc.getElementById('seabreacher-review'),null);assert.equal(button.textContent,'↓ Dive basin');
 key('KeyQ');await new Promise(resolve=>setImmediate(resolve));
 assert.equal(dialog.open,false);assert.equal(doc.getElementById('seabreacher-review')?.open,true);
});

test('queued dive-lab controls cannot reset pose or alter the camera while suspended',t=>{
 const doc=dom(t),boundary=physicsBoundary(t,'advance'),mode=openSeabreacherReview({preview:true,closed(){}});doc.cleanup(()=>mode.dispose());
 key('KeyL');key('KeyV');const before=boundary.frame(mode);mode.setInputSuspended(true);
 for(const id of ['z-reset','z-emergency','z-dock','z-view','z-observe','z-exit','side','fish-cam'])doc.getElementById(id).click();
 mode.demo();assert.equal(doc.getElementById('seabreacher-review').open,true);
 mode.setInputSuspended(false);const after=boundary.frame(mode);
 assert.deepEqual(after.state,before.state);
 assert.deepEqual(after.input,{throttle:0,steer:0,dive:0,trim:0,observe:true,dock:false,releaseDock:false,emergency:false,deadMan:false});
 assert.equal(doc.getElementById('z-view').getAttribute('aria-pressed'),'true');
});
