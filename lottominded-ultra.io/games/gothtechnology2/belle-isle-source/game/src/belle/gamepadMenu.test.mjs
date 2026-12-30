import test from 'node:test';
import assert from 'node:assert/strict';
import {GamepadMenu} from './gamepadMenu.ts';

// A small DOM surface lets the production menu consume gamepad snapshots in
// Node. No browser permission, input emulation or physical controller needed.
function fixture(id='settings',tag='dialog'){
 const doc={hidden:false,activeElement:null,defaultView:{getComputedStyle:n=>n.style}};
 class Control extends EventTarget {
  children=[];parentElement=null;ownerDocument=doc;isConnected=true;
  hidden=false;disabled=false;open=false;clicks=0;scrolled=0;dataset={};textContent='';
  style={visibility:'visible',opacity:'1',pointerEvents:'auto'};
  attributes=new Map();
  constructor(tag,props){super();this.localName=tag;Object.assign(this,props);}
  add(tag,props={}){const child=new Control(tag,props);child.parentElement=this;this.children.push(child);return child;}
  setAttribute(k,v){this.attributes.set(k,v);}
  getAttribute(k){return this.attributes.get(k)??null;}
  removeAttribute(k){this.attributes.delete(k);}
  matches(selector){
   return selector.split(',').some(value=>{
    value=value.trim();
    if(value===':disabled')return this.disabled||!!this.closest('fieldset[disabled],optgroup[disabled]');
    const tag=value.match(/^[a-z]+/i)?.[0],id=value.match(/#([\w-]+)/)?.[1],cls=value.match(/\.([\w-]+)/)?.[1];
    if(tag&&tag!==this.localName||id&&id!==this.id||cls&&cls!==this.className)return false;
    for(const [,name,expected] of value.matchAll(/\[([\w-]+)(?:=["']?([\w-]+)["']?)?\]/g)){
     const actual=this.attributes.get(name)??this[name];
     if(expected?actual!==expected:actual==null||actual===false)return false;
    }
    return !!(tag||id||cls||value.startsWith('['));
   });
  }
  closest(selector){return this.matches(selector)?this:this.parentElement?.closest(selector)??null;}
  querySelectorAll(selector){
   return this.children.flatMap(child=>[...(child.matches(selector)?[child]:[]),...child.querySelectorAll(selector)]);
  }
  querySelector(selector){return this.querySelectorAll(selector)[0]??null;}
  contains(node){return node===this||this.children.some(c=>c.contains(node));}
  getClientRects(){return this.hidden||this.style.display==='none'||this.parentElement&&!this.parentElement.getClientRects().length?[]:[{}];}
  checkVisibility({checkOpacity}){return this.style.visibility==='visible'&&(!checkOpacity||this.style.opacity!=='0')&&(!this.parentElement||this.parentElement.checkVisibility({checkOpacity}));}
  focus(){doc.activeElement=this;}
  scrollIntoView(){this.scrolled++;}
  click(){this.clicks++;this.onclick?.();}
  stepUp(){this.value=String(Math.min(1,Number(this.value)+.25));}
  stepDown(){this.value=String(Math.max(0,Number(this.value)-.25));}
 }
 const body=new Control('body',{});
 const root=body.add(tag,{id,open:tag==='dialog'});
 doc.body=body;doc.querySelector=selector=>body.querySelector(selector);body.focus();
 const menu=new GamepadMenu(),log=[];
 const send=(pad,now=0,target=root)=>menu.update({pressed:0,held:0,steer:0,throttle:0,...pad},now,target,()=>log.push('back'));
 const press=(i,now=0)=>send({pressed:1<<i,held:1<<i},now);
 return {menu,doc,root,body,send,press,log};
}

test('A uses only the enabled welcome action and Start respects the current readiness gate',()=>{
 const {root,press,send}=fixture('welcome','section');
 const settings=root.add('button',{id:'welcome-settings'}),start=root.add('button',{id:'start',disabled:true});
 const skip=root.add('button',{id:'skip-scenes'});
 press(0);assert.equal(skip.clicks,1);assert.equal(start.clicks,0);assert.equal(settings.clicks,0);
 skip.hidden=true;press(9);assert.equal(start.clicks,0);
 start.disabled=false;press(9);send({held:1<<9},800);assert.equal(start.clicks,1);
 root.dataset.state='leaving';press(0);assert.equal(start.clicks,1);
 const ready=fixture('welcome','section'),go=ready.root.add('button',{id:'start'});
 ready.press(0);assert.equal(go.clicks,1);
});

test('directions repeat after a delay, wrap and clear the indicator on reset or a different menu',()=>{
 const {menu,doc,root,body,send,press,log}=fixture();
 const first=root.add('button'),second=root.add('button'),last=root.add('button');
 send({steer:.25});assert.equal(doc.activeElement,body);
 send({throttle:-.9});assert.equal(doc.activeElement,first);
 send({throttle:-1},150);assert.equal(doc.activeElement,first);
 send({throttle:-1},500);assert.equal(doc.activeElement,second);
 send({throttle:-1},520);assert.equal(doc.activeElement,second);
 send({throttle:-1},700);assert.equal(doc.activeElement,last);
 send({throttle:1},750);assert.equal(doc.activeElement,second);
 send({steer:1},800);assert.equal(doc.activeElement,last);
 press(15,810);assert.equal(doc.activeElement,first);
 press(12,820);assert.equal(doc.activeElement,last);
 press(14,830);assert.equal(doc.activeElement,second);
 assert.equal(second.getAttribute('data-gamepad-focus'),'');assert(second.scrolled>0);
 press(0);send({held:1},1300);assert.equal(second.clicks,1);
 press(1);press(9);assert.deepEqual(log,['back','back']);
 press(13);const marked=doc.activeElement;
 root.open=false;const other=body.add('dialog',{open:true}),next=other.add('button');
 send({pressed:1<<13},1400,other);assert.equal(doc.activeElement,next);
 assert.equal(marked.getAttribute('data-gamepad-focus'),null);
 menu.reset();assert.equal(next.getAttribute('data-gamepad-focus'),null);
});

test('only visible, enabled native controls inside the active root receive actions',()=>{
 const {doc,root,body,press}=fixture();
 const outside=body.add('button');outside.focus();
 const disabled=root.add('button',{disabled:true});
 root.add('fieldset',{disabled:true}).add('input',{type:'radio'});
 root.add('div',{hidden:true}).add('button');root.add('div',{inert:true}).add('button');
 root.add('div',{'aria-hidden':'true'}).add('button');root.add('button',{'aria-disabled':'true'});
 root.add('button').style.display='none';root.add('button').style.visibility='hidden';root.add('button').style.opacity='0';
 root.add('a',{href:'https://example.org'}).add('button');
 root.add('form').add('button',{type:'submit'});root.add('button',{'data-payment':''});
 root.add('button',{textContent:'Buy now'});root.add('input',{type:'search'});
 const safe=root.add('button');press(13);assert.equal(doc.activeElement,safe);press(0);
 assert.equal(safe.clicks,1);assert.equal(outside.clicks,0);assert.equal(disabled.clicks,0);
 safe.disabled=true;press(0);assert.equal(safe.clicks,1);
 root.open=false;safe.disabled=false;press(0);assert.equal(safe.clicks,1);
});

test('text fields and editable content keep focus and consume no menu actions',()=>{
 const {doc,root,log,press}=fixture();
 const button=root.add('button');
 for(const input of [root.add('input',{type:'search'}),root.add('textarea'),root.add('div',{isContentEditable:true})]){
  input.focus();for(const key of [13,1,0,9])press(key);
  assert.equal(doc.activeElement,input);
 }
 assert.deepEqual(log,[]);assert.equal(button.clicks,0);
});

test('a nested modal owns input and a stale focus never activates the welcome primary action',()=>{
 const {root,press,send,doc,log}=fixture('welcome','section');
 const disabled=root.add('button',{disabled:true}),start=root.add('button',{id:'start'});
 disabled.focus();press(0);assert.equal(start.clicks,0);
 const dialog=root.add('dialog',{open:true}),nested=dialog.add('dialog',{open:true}),inside=nested.add('button');
 inside.focus();press(9);send({pressed:2},0,dialog);
 assert.deepEqual(log,[]);assert.equal(start.clicks,0);
 send({pressed:1},1,nested);assert.equal(inside.clicks,1);
 nested.open=dialog.open=false;doc.body.focus();
 root.className='scenic';const show=root.add('button',{id:'startup-scenery'});
 press(1);assert.equal(show.clicks,1);
});

test('idle input, stick drift and held action buttons perform no menu scans',()=>{
 const {root,send}=fixture();
 root.querySelectorAll=()=>assert.fail('unexpected menu scan');
 for(let i=0;i<10;i++)send({held:3,steer:.1,throttle:.1},i*16);
 send({steer:NaN});
});

test('a ride picker confines focus to its visible filter, native card radios and Use this ride button',()=>{
 const {doc,root,press,log}=fixture('welcome','section');
 const start=root.add('button',{id:'start'}),picker=root.add('details',{className:'cinema-ride-picker',open:true});
 const summary=picker.add('summary'),setup=picker.add('div',{className:'ride-setup'}),filter=setup.add('button');
 setup.add('label',{hidden:true}).add('input',{type:'radio'});
 const label=setup.add('label'),card=label.add('input',{type:'radio'});card.style.opacity='0';
 const done=setup.add('button',{className:'ride-picker-done'});
 summary.focus();press(13);assert.equal(doc.activeElement,filter);
 press(15);assert.equal(doc.activeElement,card);assert(label.scrolled>0);
 press(0);assert.equal(card.clicks,1);
 press(9);assert.equal(done.clicks,1);assert.equal(start.clicks,0);
 press(1);assert.equal(summary.clicks,1);assert.deepEqual(log,[]);
 picker.open=false;
 const close=root.add('div',{id:'startup-controls-panel'}).add('button',{id:'startup-controls-close'});
 press(1);assert.equal(close.clicks,1);
});

test('selects skip unavailable options and sliders step natively, with bubbling events only on a change',()=>{
 const {root,doc,press,send}=fixture();
 const select=root.add('select',{selectedIndex:0});
 select.options=[select.add('option'),select.add('option',{hidden:true}),select.add('option',{disabled:true}),
  select.add('optgroup',{disabled:true}).add('option'),select.add('option')];
 const range=root.add('input',{type:'range',value:'.75'}),check=root.add('input',{type:'checkbox'});
 const events=[];
 for(const control of [select,range])for(const type of ['input','change'])control.addEventListener(type,e=>{assert(e.bubbles);events.push(e.type);});
 select.focus();press(15);assert.equal(select.selectedIndex,4);assert.deepEqual(events,['input','change']);
 press(15);assert.equal(events.length,2);
 press(14);assert.equal(select.selectedIndex,0);assert.equal(events.length,4);
 press(13);assert.equal(doc.activeElement,range);
 send({steer:.9});assert.equal(range.value,'1');send({steer:1},600);assert.equal(events.length,6);
 press(14);assert.equal(range.value,'0.75');assert.equal(events.length,8);
 press(13);press(0);assert.equal(check.clicks,1);
});
