import test from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {Script} from 'node:vm';
import {build} from 'esbuild';

// A fixture glob stands in for optional CI-generated assets. No substitute image file
// is written or shipped, and the actual installer executes unchanged in the VM.
const atlas='https://fixture.example/assets/ride-thumbnails-verified.webp';
const vehicles=['onewheel','hoverbike','jetson','corleo','cadillac','hydraulic-cadillac','chrysler-black'];
const manifest={width:1840,height:664,tileWidth:460,tileHeight:332,columns:4,rows:2,vehicles};
async function compile(){
 const result=await build({entryPoints:[fileURLToPath(new URL('./rideThumbnails.ts',import.meta.url))],bundle:true,write:false,platform:'node',format:'cjs',logLevel:'error',metafile:true,define:{'import.meta.glob':'__fixtureGlob'},plugins:[{
  name:'thumbnail-fixture-imports',setup(build){
   build.onResolve({filter:/\.\/rideThumbnails\.css$/},args=>({path:args.path,namespace:'thumbnail-fixture'}));
   build.onLoad({filter:/.*/,namespace:'thumbnail-fixture'},()=>({contents:'export default "";',loader:'js'}));
  }
 }]});
 assert(!Object.keys(result.metafile.inputs).some(path=>/three|vehicles\/|cadillacRide|roadCars/.test(path)),'Static thumbnails must not import 3D or whole-model providers');
 return new Script(result.outputFiles[0].text,{filename:'rideThumbnails.factory.cjs'});
}
const factory=await compile();

function fixture({script=factory,constructorFailure=false,decodeFailure=false,imagePresent=true,manifestPresent=true,data=manifest}={}){
 const requests=[],images=[];
 let failConstruction=constructorFailure,failDecode=decodeFailure;
 class Image{
  naturalWidth=0;naturalHeight=0;decodeCalls=0;
  constructor(){if(failConstruction){failConstruction=false;throw Error('Image allocation failed');}images.push(this);}
  set src(value){this.url=value;requests.push({url:value,decoding:this.decoding,fetchPriority:this.fetchPriority});}
  get src(){return this.url;}
  decode(){
   this.decodeCalls++;
   if(failDecode){failDecode=false;throw Error('Decoder unavailable');}
   return new Promise((resolve,reject)=>{this.resolve=(width=1840,height=664)=>{this.naturalWidth=width;this.naturalHeight=height;resolve();};this.reject=reject;});
  }
 }
 class Element{
  children=[];attributes=new Map();dataset={};parentElement=null;
  constructor(name){this.localName=name;this.ownerDocument=document;}
  setAttribute(name,value){this.attributes.set(name,String(value));}
  getAttribute(name){return this.attributes.get(name)??null;}
  append(...children){for(const child of children){child.parentElement=this;this.children.push(child);}}
  closest(name){for(let element=this;element;element=element.parentElement)if(element.localName===name)return element;return null;}
  matches(selector){
   if(selector.startsWith('.'))return (this.getAttribute('class')??'').split(' ').includes(selector.slice(1));
   if(selector==='input[name="startup-vehicle"]')return this.localName==='input'&&this.name==='startup-vehicle';
   return this.localName===selector;
  }
  querySelectorAll(selector){return this.children.flatMap(child=>[...(child.matches(selector)?[child]:[]),...child.querySelectorAll(selector)]);}
  querySelector(selector){return this.querySelectorAll(selector)[0]??null;}
 }
 const document={createElementNS(namespace,name){assert.equal(namespace,'http://www.w3.org/2000/svg');return new Element(name);}};
 function host(ids=[...vehicles,'race','red','silver']){
  const root=new Element('div'),cards=[];
  for(const [index,id]of ids.entries()){
   const label=new Element('label');if(['race','red','silver'].includes(id))label.dataset.marine=id;
   const input=new Element('input');input.name='startup-vehicle';input.value=id;input.checked=index===2;input.disabled=index===4;
   input.setAttribute('aria-label','Original '+id);const originalListener=()=>{};input.onchange=originalListener;
   const slot=new Element('span');slot.setAttribute('class','ride-preview-slot');slot.dataset.status='';
   const icon=new Element('svg');icon.setAttribute('viewBox','0 0 64 32');const drawing=new Element('path');drawing.setAttribute('d','M1 2L3 4');icon.append(drawing);slot.append(icon);
   label.append(input,slot);root.append(label);cards.push({id,label,input,slot,icon,drawing,originalListener});
  }
  return {root,cards};
 }
 const module={exports:{}};
 const glob=(pattern,options)=>{
  assert.equal(options.eager,true);assert.equal(options.import,'default');
  if(pattern==='./assets/ride-thumbnails.webp'){assert.equal(options.query,'?url');return imagePresent?{[pattern]:atlas}:{};}
  assert.equal(pattern,'./assets/ride-thumbnails.json');assert.equal(options.query,undefined);return manifestPresent?{[pattern]:data}:{};
 };
 script.runInNewContext({module,exports:module.exports,Image,__fixtureGlob:glob},{timeout:1000});
 return {install:module.exports.installRideThumbnails,prepare:module.exports.prepareRideThumbnails,host,requests,images};
}

test('concurrent hosts share one requested image and decode, and publish only after decoding',async()=>{
 const f=fixture(),a=f.host(),b=f.host();
 const first=f.install(a.root),second=f.install(b.root);
 assert.equal(f.images.length,1);assert.equal(f.images[0].decodeCalls,1);
 assert.deepEqual(f.requests,[{url:atlas,decoding:'async',fetchPriority:'high'}]);
 for(const {root}of[a,b]){assert.equal(root.dataset.rideThumbnails,'loading');assert.equal(root.querySelectorAll('.ride-thumbnail').length,0);}
 f.images[0].resolve();assert.deepEqual(await Promise.all([first,second]),[true,true]);
 for(const {root}of[a,b]){assert.equal(root.dataset.rideThumbnails,'ready');assert.equal(root.querySelectorAll('.ride-thumbnail').length,7);}
});

test('all seven tiles use the exact atlas cell and an explicit clip inside an aspect-preserving SVG',async()=>{
 const f=fixture(),h=f.host(),pending=f.install(h.root);f.images[0].resolve();assert.equal(await pending,true);
 const clipIds=new Set();
 for(const [index,id]of vehicles.entries()){
  const card=h.cards.find(card=>card.id===id),picture=card.slot.querySelector('.ride-thumbnail');
  assert(picture);assert.equal(picture.getAttribute('data-vehicle'),id);assert.equal(card.slot.dataset.thumbnailReady,'true');
  assert.equal(picture.getAttribute('viewBox'),'0 0 460 332');assert.equal(picture.getAttribute('preserveAspectRatio'),'xMidYMid meet');
  assert.equal(picture.getAttribute('aria-hidden'),'true');assert.equal(picture.getAttribute('focusable'),'false');
  const image=picture.querySelector('image'),clip=picture.querySelector('clipPath'),rect=clip.querySelector('rect');
  assert.equal(image.getAttribute('href'),atlas);assert.equal(image.getAttribute('x'),String(-(index%4)*460));assert.equal(image.getAttribute('y'),String(-Math.floor(index/4)*332));
  assert.equal(image.getAttribute('width'),'1840');assert.equal(image.getAttribute('height'),'664');
  assert.equal(clip.getAttribute('clipPathUnits'),'userSpaceOnUse');assert.equal(image.getAttribute('clip-path'),'url(#'+clip.getAttribute('id')+')');
  assert.deepEqual(['x','y','width','height'].map(name=>rect.getAttribute(name)),['0','0','460','332']);
  assert(!clipIds.has(clip.getAttribute('id')));clipIds.add(clip.getAttribute('id'));
 }
});

test('repeated and concurrent installation on the same host does not duplicate requests, decodes or tiles',async()=>{
 const f=fixture(),h=f.host(),a=f.install(h.root),b=f.install(h.root);f.images[0].resolve();await Promise.all([a,b]);
 const tiles=h.root.querySelectorAll('.ride-thumbnail');
 assert.equal(await f.install(h.root),true);assert.equal(f.requests.length,1);assert.equal(f.images[0].decodeCalls,1);
 assert.deepEqual(h.root.querySelectorAll('.ride-thumbnail'),tiles);assert.equal(tiles.length,7);
 for(const {slot}of h.cards)assert(slot.querySelectorAll('.ride-thumbnail').length<=1);
});

test('a failed decode keeps every fallback and can retry with a fresh image',async()=>{
 const f=fixture(),h=f.host(),failed=f.install(h.root);
 f.images[0].reject(Error('Network or image decode failed'));assert.equal(await failed,false);
 assert.equal(h.root.dataset.rideThumbnails,'unavailable');assert.equal(h.root.querySelectorAll('.ride-thumbnail').length,0);
 for(const {slot,icon,drawing}of h.cards){assert.equal(slot.children[0],icon);assert.equal(icon.children[0],drawing);assert.equal(slot.dataset.thumbnailReady,undefined);}
 const retry=f.install(h.root);assert.equal(f.images.length,2);assert.equal(h.root.dataset.rideThumbnails,'loading');
 f.images[1].resolve();assert.equal(await retry,true);assert.equal(h.root.querySelectorAll('.ride-thumbnail').length,7);
});

test('mismatched decoded dimensions never publish wrong crops and do not poison a retry',async()=>{
 const f=fixture(),h=f.host(),failed=f.install(h.root);f.images[0].resolve(460,332);assert.equal(await failed,false);
 assert.equal(h.root.querySelectorAll('.ride-thumbnail').length,0);
 const retry=f.install(h.root);f.images[1].resolve();assert.equal(await retry,true);assert.equal(f.requests.length,2);
});

test('installation preserves radio state, event handlers and original icons while leaving marine cards unchanged',async()=>{
 const f=fixture(),h=f.host(),before=h.cards.map(({input})=>({checked:input.checked,disabled:input.disabled,name:input.name,value:input.value,attributes:[...input.attributes]}));
 const pending=f.install(h.root);f.images[0].resolve();await pending;
 assert.deepEqual(h.cards.map(({input})=>({checked:input.checked,disabled:input.disabled,name:input.name,value:input.value,attributes:[...input.attributes]})),before);
 for(const card of h.cards){assert.equal(card.input.onchange,card.originalListener);assert.equal(card.slot.children[0],card.icon);assert.equal(card.icon.children[0],card.drawing);assert.equal(card.label.getAttribute('class'),null);}
 for(const {slot}of h.cards.slice(7)){assert.equal(slot.children.length,1);assert.equal(slot.dataset.thumbnailReady,undefined);assert.equal(slot.dataset.status,'');}
});

test('an unrelated host remains unchanged and later matching hosts reuse the decoded atlas',async()=>{
 const f=fixture(),unrelated=f.host(['race','red','silver']),first=f.install(unrelated.root);f.images[0].resolve();assert.equal(await first,false);
 assert.equal(unrelated.root.querySelectorAll('.ride-thumbnail').length,0);
 const matching=f.host();assert.equal(await f.install(matching.root),true);assert.equal(f.requests.length,1);assert.equal(f.images[0].decodeCalls,1);
});

test('synchronous allocation and decoder failures preserve fallback and permit later retry',async()=>{
 for(const options of[{constructorFailure:true},{decodeFailure:true}]){
  const f=fixture(options),h=f.host();assert.equal(await f.install(h.root),false);assert.equal(h.root.querySelectorAll('.ride-thumbnail').length,0);
  const pending=f.install(h.root);f.images.at(-1).resolve();assert.equal(await pending,true);
 }
});

test('an invalid manifest is rejected before image transfer or DOM publication',async()=>{
 const f=fixture({data:{...manifest,width:100}}),h=f.host();
 assert.equal(await f.install(h.root),false);assert.equal(f.requests.length,0);assert.equal(h.root.dataset.rideThumbnails,'unavailable');assert.equal(h.root.querySelectorAll('.ride-thumbnail').length,0);
});


test('either missing generation artifact disables preparation and installation without a request',async()=>{
 for(const options of[{imagePresent:false},{manifestPresent:false},{imagePresent:false,manifestPresent:false}]){
  const f=fixture(options),h=f.host();assert.equal(await f.prepare(),false);assert.equal(await f.install(h.root),false);
  assert.equal(f.images.length,0);assert.equal(f.requests.length,0);assert.equal(h.root.dataset.rideThumbnails,'unavailable');assert.equal(h.root.querySelectorAll('.ride-thumbnail').length,0);
  for(const {slot,icon}of h.cards){assert.deepEqual(slot.children,[icon]);assert.equal(slot.dataset.thumbnailReady,undefined);}
 }
});

test('early splash preparation and later installation share one in-flight and completed decode',async()=>{
 const f=fixture(),early=f.prepare();assert.equal(f.requests.length,1);assert.equal(f.images[0].decodeCalls,1);
 const h=f.host(),install=f.install(h.root);assert.equal(h.root.dataset.rideThumbnails,'loading');assert.equal(h.root.querySelectorAll('.ride-thumbnail').length,0);
 f.images[0].resolve();assert.equal(await early,true);assert.equal(await install,true);
 assert.equal(await f.prepare(),true);assert.equal(await f.install(f.host().root),true);
 assert.equal(f.requests.length,1);assert.equal(f.images[0].decodeCalls,1);
});
