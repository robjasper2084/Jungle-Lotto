import test,{type TestContext} from 'node:test';
import assert from 'node:assert/strict';
import {getEventListeners} from 'node:events';
import {guardGraphics} from './graphicsGuard.ts';

const realTimeout=setTimeout;
const flush=()=>new Promise<void>(resolve=>realTimeout(resolve,0));
function deferred(){let resolve!:()=>void;const promise=new Promise<void>(done=>{resolve=done;});return{promise,resolve};}
function withoutSignalAny(t:TestContext){
 const descriptor=Object.getOwnPropertyDescriptor(AbortSignal,'any');
 Object.defineProperty(AbortSignal,'any',{configurable:true,writable:true,value:undefined});
 t.after(()=>{if(descriptor)Object.defineProperty(AbortSignal,'any',descriptor);else Reflect.deleteProperty(AbortSignal,'any');});
}

// A stateful DOM facade keeps these ownership/action tests independent of a
// browser. Native focus trapping, layout and WebGL remain browser checks.
class Element extends EventTarget {
 tagName:string;owner:DocumentFacade;children:Element[]=[];parentElement?:Element;
 attributes=new Map<string,string>();dataset:Record<string,string>={};className='';
 hidden=false;open=false;textContent='';focusCalls=0;showCalls=0;closeCalls=0;
 onclick?:()=>void;oncancel?: (event:Event)=>void;
 constructor(tagName:string,owner:DocumentFacade){super();this.tagName=tagName;this.owner=owner;}
 setAttribute(name:string,value:string){this.attributes.set(name,value);}
 getAttribute(name:string){return this.attributes.get(name)??null;}
 get isConnected():boolean{return this===this.owner.body||!!this.parentElement?.isConnected;}
 append(child:Element){child.remove();this.children.push(child);child.parentElement=this;}
 remove(){if(!this.parentElement)return;const siblings=this.parentElement.children;siblings.splice(siblings.indexOf(this),1);this.parentElement=undefined;}
 focus(){this.focusCalls++;this.owner.activeElement=this;}
 showModal(){assert.equal(this.isConnected,true);this.open=true;this.showCalls++;this.focus();}
 close(){this.open=false;this.closeCalls++;}
 click(){this.onclick?.();}
 cancel(){const event=new Event('cancel',{cancelable:true});this.oncancel?.(event);this.dispatchEvent(event);return event;}
 querySelector(selector:string):Element|null{
  const matches=(node:Element)=>selector.startsWith('[')?node.attributes.has(selector.slice(1,-1)):selector.startsWith('#')?node.getAttribute('id')===selector.slice(1):node.tagName===selector;
  for(const child of this.children){if(matches(child))return child;const match=child.querySelector(selector);if(match)return match;}
  return null;
 }
 set innerHTML(html:string){
  this.children=[];const stack:Element[]=[this];
  for(const match of html.matchAll(/<(\/?)([a-z][a-z0-9-]*)([^>]*)>/g)){
   if(match[1]){assert.equal(stack.pop()!.tagName,match[2]);continue;}
   const child=new Element(match[2],this.owner);
   for(const attribute of match[3].matchAll(/([a-z][a-z0-9-]*)(?:="([^"]*)")?/g))child.setAttribute(attribute[1],attribute[2]??'');
   stack.at(-1)!.append(child);stack.push(child);
  }
  assert.equal(stack.length,1);
 }
}
class DocumentFacade extends EventTarget {
 hidden=false;body=new Element('body',this);activeElement:Element=this.body;
 createElement(tag:string){return new Element(tag,this);}
 setHidden(hidden:boolean){this.hidden=hidden;this.dispatchEvent(new Event('visibilitychange'));}
}
type LockRequest={name:string;signal:AbortSignal;granted:boolean;released:boolean;settled:boolean;callback:()=>Promise<void>;resolve:()=>void;reject:(reason:unknown)=>void;abort:()=>void};
class LocksFacade {
 requests:LockRequest[]=[];
 request(name:string,options:{signal:AbortSignal},callback:()=>Promise<void>){
  return new Promise<void>((resolve,reject)=>{
   const entry:LockRequest={name,signal:options.signal,granted:false,released:false,settled:false,callback,resolve,reject,abort:()=>{}};
   entry.abort=()=>{if(entry.granted||entry.settled)return;entry.settled=true;entry.signal.removeEventListener('abort',entry.abort);reject(entry.signal.reason);};
   this.requests.push(entry);entry.signal.addEventListener('abort',entry.abort,{once:true});if(entry.signal.aborted)entry.abort();
  });
 }
 grant(afterGrant?:()=>void){
  const entry=this.requests.find(item=>!item.granted&&!item.settled);assert(entry,'Expected a queued Web Lock request');
  entry.granted=true;entry.signal.removeEventListener('abort',entry.abort);
  const held=entry.callback();afterGrant?.();
  void held.then(()=>{entry.released=true;entry.settled=true;entry.resolve();},error=>{entry.settled=true;entry.reject(error);});
  return entry;
 }
 get pending(){return this.requests.filter(item=>!item.granted&&!item.settled).length;}
 get held(){return this.requests.filter(item=>item.granted&&!item.released).length;}
}
function fixture(t:TestContext,{locks=true,hidden=false}:{locks?:boolean;hidden?:boolean}={}){
 const document=new DocumentFacade();document.hidden=hidden;
 const window=new EventTarget(),manager=new LocksFacade(),status:string[]=[];
 let reloads=0,lost=false;
 const properties:Record<string,unknown>={document,window,HTMLElement:Element,navigator:locks?{locks:manager}:{},location:{reload(){reloads++;}}};
 const originals=new Map(Object.keys(properties).map(name=>[name,Object.getOwnPropertyDescriptor(globalThis,name)]));
 for(const [name,value] of Object.entries(properties))Object.defineProperty(globalThis,name,{configurable:true,writable:true,value});
 const canvas=document.createElement('canvas'),previous=document.createElement('button');document.body.append(previous);previous.focus();document.body.append(canvas);
 const guard=guardGraphics(canvas as unknown as HTMLCanvasElement,message=>status.push(message));
 t.after(()=>{guard.dispose();for(const [name,descriptor] of originals){if(descriptor)Object.defineProperty(globalThis,name,descriptor);else Reflect.deleteProperty(globalThis,name);}});
 const gl={isContextLost:()=>lost};
 return{document,window,canvas,previous,manager,guard,status,gl,get reloads(){return reloads;},
  get dialog(){return document.body.querySelector('dialog');},
  lose(){lost=true;const event=new Event('webglcontextlost',{cancelable:true});canvas.dispatchEvent(event);return event;},
  restore(){lost=false;canvas.dispatchEvent(new Event('webglcontextrestored'));}};
}

test('loss opens one labelled modal with live status and explicit non-submitting actions',t=>{
 const f=fixture(t);assert.equal(f.lose().defaultPrevented,true);const dialog=f.dialog!;
 assert.equal(dialog.open,true);assert.equal(dialog.showCalls,1);
 assert.equal(dialog.querySelector('#'+dialog.getAttribute('aria-labelledby'))!.textContent,'Restoring graphics');
 const message=dialog.querySelector('#'+dialog.getAttribute('aria-describedby'))!;
 assert.equal(message.getAttribute('role'),'status');assert.equal(message.getAttribute('aria-live'),'polite');
 assert.match(message.textContent,/ride is paused/);assert.match(message.textContent,/settings will stay the same/);
 for(const selector of ['[data-retry]','[data-reload]'])assert.equal(dialog.querySelector(selector)!.getAttribute('type'),'button');
 assert.equal(dialog.querySelector('[data-retry]')!.hidden,true);assert.equal(dialog.cancel().defaultPrevented,true);
 f.lose();assert.equal(f.dialog,dialog);assert.equal(dialog.showCalls,1);assert.equal(f.reloads,0);
});
test('successful restoration removes only its dialog and returns focus after resource readiness',async t=>{
 const f=fixture(t),work=deferred();let resumed=0;
 f.guard.connect({context:()=>f.gl,suspend(){},restore:()=>work.promise,resume(){resumed++;}});
 f.lose();const dialog=f.dialog!;f.restore();await flush();
 assert.equal(f.canvas.dataset.graphicsState,'restoring');assert.equal(f.dialog,dialog);assert.equal(resumed,0);
 work.resolve();await flush();
 assert.equal(resumed,1);assert.equal(f.dialog,null);assert.equal(dialog.open,false);assert.equal(dialog.isConnected,false);
 assert.equal(f.document.activeElement,f.previous);assert.equal(f.previous.focusCalls,2);
 assert.equal(f.canvas.dataset.graphicsState,'ready');assert.equal(f.canvas.dataset.graphicsLosses,'1');assert.equal(f.canvas.dataset.graphicsRecoveries,'1');assert.equal(f.reloads,0);
});
test('a delayed game dialog cleanup cannot dismiss the active interruption',async t=>{
 const f=fixture(t);f.lose();const dialog=f.dialog!;
 dialog.close();dialog.dispatchEvent(new Event('close'));await flush();
 assert.equal(dialog.open,true);assert.equal(f.guard.blocked,true);assert.equal(f.reloads,0);
 f.guard.dispose();dialog.dispatchEvent(new Event('close'));await flush();
 assert.equal(dialog.open,false);assert.equal(dialog.isConnected,false);
});
test('failed restoration exposes a deliberate retry without replacing the ride or modal',async t=>{
 const f=fixture(t);let attempts=0;
 f.guard.connect({context:()=>f.gl,suspend(){},restore:async()=>{if(++attempts===1)throw Error('probe failed');},resume(){}});
 f.lose();const dialog=f.dialog!;f.restore();await flush();
 assert.equal(f.canvas.dataset.graphicsState,'failed');assert.equal(dialog.querySelector('[data-retry]')!.hidden,false);
 assert.match(dialog.querySelector('p')!.textContent,/Reloading the island will end this ride/);
 dialog.querySelector('[data-retry]')!.focus();dialog.querySelector('[data-retry]')!.click();await flush();
 assert.equal(attempts,2);assert.equal(f.dialog,null);assert.equal(f.reloads,0);
});
test('incomplete startup keeps retry hidden and reload is explicit, visible-only and idempotent',async t=>{
 const f=fixture(t);f.lose();f.guard.startupFailed(Error('incomplete world'));f.restore();await flush();
 const dialog=f.dialog!,button=dialog.querySelector('[data-reload]')!;
 assert.equal(dialog.querySelector('[data-retry]')!.hidden,true);assert.equal(f.reloads,0);
 f.document.setHidden(true);button.click();assert.equal(f.reloads,0);
 f.document.setHidden(false);button.click();button.click();assert.equal(f.reloads,1);
 assert.equal(f.guard.snapshot().phase,'disposed');
});
test('creation failure provides browser recovery guidance and cannot resume a partial renderer',async t=>{
 const f=fixture(t);f.canvas.dispatchEvent(new Event('webglcontextcreationerror'));
 f.guard.startupFailed(Error('WebGLRenderer constructor could not create a context'));
 assert.equal(f.dialog!.querySelector('h2')!.textContent,'Graphics unavailable');
 assert.match(f.dialog!.querySelector('p')!.textContent,/fully close and reopen your browser/);
 f.restore();await flush();assert.equal(f.canvas.dataset.graphicsState,'unavailable');assert.equal(f.guard.blocked,true);assert.equal(f.reloads,0);
});
test('a hidden acquire waits even without Web Locks and disposal removes its waiter',async t=>{
 const f=fixture(t,{locks:false,hidden:true}),pending=f.guard.acquire();
 const rejected=assert.rejects(pending,/Graphics guard disposed/);await flush();
 assert.equal(getEventListeners(f.document,'visibilitychange').length,2);
 f.guard.dispose();await rejected;assert.equal(getEventListeners(f.document,'visibilitychange').length,0);
});
test('a visible browser without Web Locks can prepare normally',async t=>{
 const f=fixture(t,{locks:false});await f.guard.acquire();assert.equal(f.manager.requests.length,0);assert.equal(f.guard.blocked,false);
});
test('hiding a queued acquire cancels its queue slot and only queues again in the foreground',async t=>{
 const f=fixture(t),pending=f.guard.acquire();await flush();assert.equal(f.manager.pending,1);
 f.document.setHidden(true);await flush();assert.equal(f.manager.pending,0);assert.equal(f.manager.requests.length,1);
 f.document.setHidden(false);await flush();assert.equal(f.manager.pending,1);assert.equal(f.manager.requests.length,2);
 assert.equal(f.manager.requests[1].name,'belle-graphics-startup');f.manager.grant();await pending;
 assert.equal(f.manager.held,1);f.guard.ready();await flush();assert.equal(f.manager.held,0);
});
test('abort between the lock grant and acquire continuation rejects and releases the held lock',async t=>{
 withoutSignalAny(t);
 const f=fixture(t),abort=new AbortController(),pending=f.guard.acquire(abort.signal);
 const rejected=assert.rejects(pending,/cancelled after grant/);await flush();
 const lock=f.manager.grant(()=>abort.abort(Error('cancelled after grant')));await rejected;await flush();
 assert.equal(lock.released,true);assert.equal(f.manager.held,0);assert.equal(f.manager.pending,0);
});
for(const reason of ['hidden','loss','abort','dispose'] as const)test('held startup ownership releases on '+reason,async t=>{
 const f=fixture(t),abort=new AbortController(),pending=f.guard.acquire(abort.signal);await flush();f.manager.grant();await pending;assert.equal(f.manager.held,1);
 if(reason==='hidden')f.document.setHidden(true);else if(reason==='loss')f.lose();else if(reason==='abort')abort.abort();else f.guard.dispose();
 await flush();assert.equal(f.manager.held,0);f.guard.ready();await flush();assert.equal(f.manager.held,0);
});
test('queued startup ownership has a bounded deadline and disposal leaves no lock waiter',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});const f=fixture(t),pending=f.guard.acquire();
 const rejected=assert.rejects(pending,{name:'AbortError'});await flush();assert.equal(f.manager.pending,1);
 t.mock.timers.tick(60000);await rejected;assert.equal(f.manager.pending,0);
 const again=f.guard.acquire(),disposed=assert.rejects(again,/Graphics guard disposed/);await flush();f.guard.dispose();await disposed;
 assert.equal(f.manager.pending,0);assert.equal(getEventListeners(f.document,'visibilitychange').length,0);
});
test('held startup ownership expires once without reloading or blocking later release',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});const f=fixture(t),pending=f.guard.acquire();await flush();const lock=f.manager.grant();await pending;
 t.mock.timers.tick(60000);await flush();assert.equal(lock.released,true);assert.equal(f.manager.held,0);assert.equal(f.reloads,0);
 f.guard.ready();await flush();assert.equal(f.manager.held,0);
});
test('a pre-aborted acquire never queues GPU work',async t=>{
 const f=fixture(t),abort=new AbortController();abort.abort(Error('already cancelled'));
 await assert.rejects(f.guard.acquire(abort.signal),/already cancelled/);assert.equal(f.manager.requests.length,0);
});
test('without signal combinators, disposal rejects an external-signal hidden waiter and cleans both owners',async t=>{
 withoutSignalAny(t);
 const f=fixture(t,{hidden:true}),external=new AbortController(),pending=f.guard.acquire(external.signal);
 const rejected=assert.rejects(pending,{name:'AbortError',message:'Graphics guard disposed'});await flush();
 assert.equal(getEventListeners(external.signal,'abort').length,1);assert.equal(getEventListeners(f.document,'visibilitychange').length,2);
 f.guard.dispose();await rejected;
 assert.equal(external.signal.aborted,false);assert.equal(f.manager.requests.length,0);
 assert.equal(getEventListeners(external.signal,'abort').length,0);assert.equal(getEventListeners(f.document,'visibilitychange').length,0);
});
test('without signal combinators, caller abort releases already-granted ownership and removes its listeners',async t=>{
 withoutSignalAny(t);
 const f=fixture(t),external=new AbortController(),pending=f.guard.acquire(external.signal);await flush();
 const held=f.manager.grant();await pending;assert.equal(f.manager.held,1);
 external.abort(Error('caller cancelled after acquire'));await flush();
 assert.equal(held.released,true);assert.equal(f.manager.held,0);assert.equal(getEventListeners(external.signal,'abort').length,0);
});
test('without signal combinators, disposal preserves its reason while an external-signal lock is queued',async t=>{
 withoutSignalAny(t);
 const f=fixture(t),external=new AbortController(),pending=f.guard.acquire(external.signal);
 const rejected=assert.rejects(pending,{name:'AbortError',message:'Graphics guard disposed'});await flush();assert.equal(f.manager.pending,1);
 f.guard.dispose();await rejected;assert.equal(f.manager.pending,0);assert.equal(external.signal.aborted,false);
 assert.equal(getEventListeners(external.signal,'abort').length,0);
});
test('disposal between visible waits cannot enqueue new startup ownership',async t=>{
 withoutSignalAny(t);
 const f=fixture(t),external=new AbortController(),pending=f.guard.acquire(external.signal);
 const rejected=assert.rejects(pending,{name:'AbortError',message:'Graphics guard disposed'});
 queueMicrotask(()=>f.guard.dispose());await rejected;
 assert.equal(f.manager.requests.length,0);assert.equal(getEventListeners(external.signal,'abort').length,0);
});
