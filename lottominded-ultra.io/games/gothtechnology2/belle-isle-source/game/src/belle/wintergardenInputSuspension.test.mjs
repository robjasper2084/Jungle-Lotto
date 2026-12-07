import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';

// Execute the actual controller and collision layout with Three's real camera.
// Only the visual scene builder is replaced; no GPU or canvas drawing is needed.
const {outputFiles}=await build({
 entryPoints:[fileURLToPath(new URL('./wintergarden.ts',import.meta.url))],bundle:true,write:false,platform:'node',format:'esm',logLevel:'error',
 plugins:[{name:'wintergarden-controller-fixture',setup(build){
  build.onResolve({filter:/^three$/},()=>({path:import.meta.resolve('three'),external:true}));
  build.onResolve({filter:/wintergardenScene\.ts$/},()=>({path:'scene',namespace:'wintergarden-fixture'}));
  build.onLoad({filter:/.*/,namespace:'wintergarden-fixture'},()=>({contents:`
   import {Scene,PerspectiveCamera,Group,Mesh,PlaneGeometry,MeshBasicMaterial} from 'three';
   export function createWintergardenScene(){
    const scene=new Scene(),camera=new PerspectiveCamera(),cabin=new Group(),gate=new Group();
    const kioskScreen=new Mesh(new PlaneGeometry(1,1),new MeshBasicMaterial());
    cabin.name='fixture elevator';scene.add(cabin,gate,kioskScreen);
    return {scene,camera,cabin,gate,kioskScreen,lighting(){}};
   }` }));
 }}],
});
const {createWintergarden}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].text).toString('base64'));

class Element extends EventTarget {
 constructor(tag,owner){super();this.tagName=tag;this.owner=owner;this.children=[];this.attributes=new Map();this.dataset={};this.hidden=false;this.disabled=false;this.open=false;this.textContent='';this.className='';this.captured=new Set();this.classList={toggle:()=>{}};}
 setAttribute(name,value){this.attributes.set(name,value);if(name==='class')this.className=value;if(name==='hidden')this.hidden=true;if(name.startsWith('data-'))this.dataset[name.slice(5)]=value;}
 append(child){this.children.push(child);child.parentElement=this;}
 contains(node){return this===node||this.children.some(child=>child.contains(node));}
 matches(selector){return selector==='[hidden]'?this.hidden:selector[0]==='.'?this.className.split(' ').includes(selector.slice(1)):selector[0]==='['?this.attributes.has(selector.slice(1,-1)):this.tagName===selector;}
 closest(selector){return this.matches(selector)?this:this.parentElement?.closest(selector)??null;}
 querySelectorAll(selector){return this.children.flatMap(child=>[...(child.matches(selector)?[child]:[]),...child.querySelectorAll(selector)]);}
 querySelector(selector){return this.querySelectorAll(selector)[0]??null;}
 focus(){this.owner.activeElement=this;}
 showModal(){this.open=true;this.focus();}
 close(){this.open=false;this.dispatchEvent(new Event('close'));}
 setPointerCapture(id){this.captured.add(id);}
 hasPointerCapture(id){return this.captured.has(id);}
 releasePointerCapture(id){this.captured.delete(id);this.dispatchEvent(event('lostpointercapture',{pointerId:id}));}
 getBoundingClientRect(){return{left:0,top:0,width:800,height:600};}
 click(detail=0){this.onclick?.(event('click',{detail}));}
 set innerHTML(html){
  this.children=[];const stack=[this];
  for(const match of html.matchAll(/<(\/?)([a-z][a-z0-9-]*)([^>]*)>/g)){
   if(match[1]){assert.equal(stack.pop().tagName,match[2]);continue;}
   const child=new Element(match[2],this.owner);
   for(const attribute of match[3].matchAll(/([a-z][a-z0-9-]*)(?:="([^"]*)")?/g))child.setAttribute(attribute[1],attribute[2]??'');
   stack.at(-1).append(child);stack.push(child);
  }
  assert.equal(stack.length,1);
 }
}
class DocumentFacade extends EventTarget {
 constructor(){super();this.body=new Element('body',this);this.activeElement=this.body;}
 createElement(tag){return new Element(tag,this);}
}
function event(type,properties={}){return Object.assign(new Event(type,{cancelable:true}),properties);}
function pointer(target,type,id,x=100,y=100){const value=event(type,{pointerId:id,clientX:x,clientY:y,button:0});target['on'+type]?.(value);target.dispatchEvent(value);return value;}
function fixture(t){
 const document=new DocumentFacade(),window=new EventTarget(),values={document,window,HTMLElement:Element};
 const previous=new Map(Object.keys(values).map(name=>[name,Object.getOwnPropertyDescriptor(globalThis,name)]));
 for(const [name,value] of Object.entries(values))Object.defineProperty(globalThis,name,{configurable:true,writable:true,value});
 t.after(()=>{for(const [name,descriptor] of previous){if(descriptor)Object.defineProperty(globalThis,name,descriptor);else Reflect.deleteProperty(globalThis,name);}});
 let exits=0,scene;
 const view=createWintergarden('',()=>exits++),renderer={domElement:{clientWidth:800,clientHeight:600},render(value){scene=value;}};
 view.enter();view.frame(renderer,0,0,false);
 const dialog=document.body.querySelector('dialog');
 const pose=()=>({position:view.camera.position.toArray(),rotation:view.camera.quaternion.toArray()});
 const key=(code,type='keydown')=>{const value=event(type,{code,repeat:false});window.dispatchEvent(value);return value;};
 const frame=dt=>view.frame(renderer,dt,0,false);
 const move=(code,dt)=>{key(code);frame(dt);key(code,'keyup');};
 return{document,window,view,dialog,pose,key,frame,move,get exits(){return exits;},get cabin(){return scene.getObjectByName('fixture elevator');}};
}

test('wintergarden suspension clears held walking input and leaves recovery keyboard events unconsumed',t=>{
 const f=fixture(t);let recoveryKeys=0;f.window.addEventListener('keydown',()=>recoveryKeys++);
 assert.equal(f.key('KeyW').defaultPrevented,true);assert.equal(recoveryKeys,0);
 const before=f.pose();f.view.setInputSuspended(true);assert.deepEqual(f.pose(),before);
 for(const code of ['KeyW','ArrowLeft','KeyE'])assert.equal(f.key(code).defaultPrevented,false);
 assert.equal(recoveryKeys,3);f.frame(.5);assert.deepEqual(f.pose(),before);assert.equal(f.exits,0);
 f.view.setInputSuspended(false);f.frame(.5);assert.deepEqual(f.pose(),before,'old keys must not resume walking');
 f.move('KeyW',.5);assert(f.pose().position[2]<before.position[2]);
});
test('wintergarden suspension releases drag and touch capture and gates camera, click and exit actions',t=>{
 const f=fixture(t),walk=f.dialog.querySelectorAll('[data-key]').find(button=>button.dataset.key==='KeyW');
 pointer(f.dialog,'pointerdown',1);pointer(f.dialog,'pointermove',1,145,125);
 pointer(walk,'pointerdown',2);f.frame(0);const before=f.pose();
 assert.equal(f.dialog.hasPointerCapture(1),true);assert.equal(walk.hasPointerCapture(2),true);
 f.view.setInputSuspended(true);assert.equal(f.dialog.hasPointerCapture(1),false);assert.equal(walk.hasPointerCapture(2),false);
 pointer(f.dialog,'pointerdown',3);pointer(f.dialog,'pointermove',3,400,500);pointer(f.dialog,'pointerup',3);
 pointer(walk,'pointerdown',4);walk.click();f.dialog.querySelector('[data-river]').click();f.dialog.querySelector('[data-exit]').click();
 f.dialog.querySelector('[data-kiosk]').click();f.dialog.querySelectorAll('[data-floor]')[1].click();
 assert.equal(f.dialog.querySelector('[data-directory]').hidden,true);assert.equal(f.dialog.open,true);assert.equal(f.exits,0);
 assert.equal(f.dialog.hasPointerCapture(3),false);assert.equal(walk.hasPointerCapture(4),false);
 f.view.setInputSuspended(false);f.frame(.5);assert.deepEqual(f.pose(),before);
 pointer(f.dialog,'pointermove',1,800,800);pointer(walk,'pointerup',4);f.frame(0);assert.deepEqual(f.pose(),before);
 walk.click();f.frame(0);assert.notDeepEqual(f.pose().position,before.position,'a fresh keyboard click still walks');
});
test('wintergarden input suspension preserves an in-progress elevator trip and camera pose',t=>{
 const f=fixture(t);
 f.move('KeyA',24/3.55);f.move('KeyW',25.5/3.55);f.move('KeyD',6/3.55);
 const floors=f.dialog.querySelectorAll('[data-floor]');assert.equal(f.dialog.querySelector('[data-lift]').hidden,false);
 floors[1].click();f.frame(.5);const before=f.pose(),height=f.cabin.position.y;
 assert(height>0&&height<5.25);
 f.view.setInputSuspended(true);floors[2].click();f.dialog.querySelector('[data-river]').click();assert.deepEqual(f.pose(),before);assert.equal(f.cabin.position.y,height);
 f.view.setInputSuspended(false);assert.deepEqual(f.pose(),before);assert.equal(f.cabin.position.y,height);
 f.frame(.1);assert(Math.abs(f.cabin.position.y-height-.325)<1e-10);
 f.frame(2);assert.equal(f.cabin.position.y,5.25,'the original destination remains the mezzanine');
});
test('wintergarden exterior-HUD hiding excludes the modal graphics recovery surface',()=>{
 const css=readFileSync(new URL('./wintergarden.css',import.meta.url),'utf8');
 const rule=css.match(/body\.wintergarden-active\s*>\s*([^{}]+)\{\s*display\s*:\s*none\s*!important\s*;/);
 assert(rule,'Expected the existing exterior HUD ownership rule');
 const exclusions=[...rule[1].matchAll(/:not\(([^)]+)\)/g)].map(match=>match[1]);
 for(const selector of ['#game','.wintergarden','.graphics-recovery'])assert(exclusions.includes(selector),selector+' must remain available in the interior');
 assert(!exclusions.includes('#ridehud'),'the exterior ride HUD remains hidden');
});
