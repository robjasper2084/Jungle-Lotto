import test from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {readFileSync} from 'node:fs';
import {Script} from 'node:vm';
import {build} from 'esbuild';
import {chapterSeconds,loadingStory} from './loadingDirector.ts';

test('large transfers require a healthy reel buffer and use the packed loader URLs',async()=>{
 const {outputFiles}=await build({
  entryPoints:[fileURLToPath(new URL('./islandPreload.ts',import.meta.url))],
  bundle:true,write:false,format:'cjs',platform:'node',logLevel:'error',
  define:{'import.meta.env.PROD':'true'},
  external:['three','./realisticMaterials.ts','fflate'],
 });
 const links=[],module={exports:{}};
 const document={hidden:false,createElement:()=>({}),head:{append:link=>links.push(link)}};
 new Script(outputFiles[0].text).runInNewContext({
  document,module,exports:module.exports,require(name){
   if(name==='./realisticMaterials.ts')return {surfaceImageUrls:()=>[]};
   if(name==='three'||name==='fflate')return {};
   throw Error('Unexpected dependency '+name);
  }
 });
 let end=7;
 const video=Object.assign(new EventTarget(),{paused:false,readyState:4,currentTime:0,
  buffered:{length:1,start:()=>0,end:()=>end}});
 const stop=module.exports.preloadIslandAssets(video);
 assert.equal(links.length,0);
 end=20;video.dispatchEvent(new Event('timeupdate'));assert.equal(links.length,2);
 links[0].onerror();links[1].onload();
 assert.equal(links.length,4);
 assert.equal(links[3].href,'./belle/landmarks.glb.gz?v=walkthrough-20261103');
 for(const link of links){
  assert.equal(link.as,'fetch');assert.equal(link.crossOrigin,'anonymous');assert.equal(link.fetchPriority,'low');
  assert.match(link.href,/\.gz(\?|$)/);
 }
 stop();links[3].onload();assert.equal(links.length,4);
});

test('the opening bundle owns the chooser and image sheet without the 3D engine',async()=>{
 const result=await build({
  entryPoints:[fileURLToPath(new URL('./entry.ts',import.meta.url))],
  bundle:true,write:false,metafile:true,format:'esm',platform:'browser',logLevel:'error',
  external:['./main.ts'],loader:{'.css':'empty'},
 });
 const paths=Object.keys(result.metafile.inputs);
 for(const name of ['startup.ts','rideSetup.ts','rideThumbnails.ts','loadingFilm.ts']){
  assert.ok(paths.some(path=>path.endsWith('/'+name)),name+' belongs in the opening bundle');
 }
 assert.ok(!paths.some(path=>/node_modules\/three\/|ridePreview\.ts|cadillacRide\.ts|world\.ts$/.test(path)));
 const imports=Object.values(result.metafile.outputs).flatMap(output=>output.imports);
 assert.deepEqual(imports.filter(item=>item.path==='./main.ts').map(item=>item.kind),['dynamic-import']);
});

// Execute the actual startup controller. Only browser surfaces and the separately
// tested model/media providers are substituted; lifecycle decisions stay real.
const startupBuild=await build({
 entryPoints:[fileURLToPath(new URL('./startup.ts',import.meta.url))],
 bundle:true,platform:'node',format:'cjs',packages:'external',write:false,logLevel:'error',
 external:['./loadingFilm.ts','./rideSetup.ts','./rideThumbnails.ts','./flyover.ts'],
 loader:{'.css':'empty'},
 plugins:[{name:'unused-cover-fixture',setup(build){
  build.onResolve({filter:/\/?openingScenes\.ts$/},()=>({path:'cover',namespace:'fixture'}));
  build.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:'export function installOpeningScenes(){}',loader:'js'}));
 }}],
});
const startupScript=new Script(startupBuild.outputFiles[0].text,{filename:'startup-menu.factory.cjs'});
const filmBuild=await build({
 entryPoints:[fileURLToPath(new URL('./loadingFilm.ts',import.meta.url))],
 bundle:true,platform:'node',format:'cjs',write:false,logLevel:'error',loader:{'.css':'empty'},
 define:{'import.meta.env.PROD':'true','import.meta.env.VITE_REEL_BASE':'"./reel/"','import.meta.url':'"https://example.test/src/belle/loadingFilm.ts"'},
});
const filmScript=new Script(filmBuild.outputFiles[0].text,{filename:'loading-film.factory.cjs'});

function surface(){
 const toggles=new Set(),tasks=new Map();let taskId=0,document;
 function target(object={}){
  const listeners=new Map();
  return Object.assign(object,{
   listeners,
   addEventListener(type,listener){if(!listeners.has(type))listeners.set(type,new Set());listeners.get(type).add(listener);},
   removeEventListener(type,listener){listeners.get(type)?.delete(listener);},
   emit(type,event={}){for(const listener of listeners.get(type)??[])listener({type,target:object,...event});},
  });
 }
 function element(tag='div',id=''){
  const names=new Set(),attributes=new Map();
  let opened=false,html='';
  const node=target({tagName:tag.toUpperCase(),id,dataset:{},children:[],parentElement:null,hidden:false,disabled:false,
   style:{setProperty(name,value){this[name]=value;},removeProperty(name){delete this[name];}},
   classList:{add(...values){values.forEach(value=>names.add(value));},remove(...values){values.forEach(value=>names.delete(value));},contains:name=>names.has(name),
    toggle(name,on=!names.has(name)){if(on)names.add(name);else names.delete(name);return on;}},
   get className(){return [...names].join(' ');},set className(value){names.clear();value.split(/\s+/).filter(Boolean).forEach(name=>names.add(name));},
   get open(){return opened;},set open(value){if(opened!==!!value){opened=!!value;toggles.add(this);}},
   get innerHTML(){return html;},set innerHTML(value){
    html=value;
    if(value.startsWith('<summary>')){this.children=[];this.append(element('summary'));}
    else if(value.startsWith('<i')){this.children=[];for(const _ of value.matchAll(/<i\b/g))this.append(element('i'));}
   },
   append(...children){for(const child of children){child.remove();child.parentElement=this;this.children.push(child);}},
   prepend(...children){for(const child of children.reverse()){child.remove();child.parentElement=this;this.children.unshift(child);}},
   before(child){const parent=this.parentElement;if(!parent)return;child.remove();child.parentElement=parent;parent.children.splice(parent.children.indexOf(this),0,child);},
   after(child){const parent=this.parentElement;if(!parent)return;child.remove();child.parentElement=parent;parent.children.splice(parent.children.indexOf(this)+1,0,child);},
   remove(){if(this.parentElement){const siblings=this.parentElement.children,index=siblings.indexOf(this);if(index>=0)siblings.splice(index,1);this.parentElement=null;}},
   setAttribute(name,value){attributes.set(name,value);},removeAttribute(name){attributes.delete(name);},getAttribute:name=>attributes.get(name),
   getBoundingClientRect(){return {bottom:this.classList.contains('cinema-top')?80:600,width:480,height:500};},
   focus(){document.activeElement=this;},
   click(){if(this.disabled)return;this.onclick?.({target:this});this.emit('click');},
   closest(selector){return selector.split(',').some(part=>part===this.tagName.toLowerCase())?this:this.parentElement?.closest(selector)??null;},
   querySelectorAll(selector){
    if(selector==='.cinema-views i')return this.querySelector('.cinema-views')?.children??[];
    const matches=child=>selector.startsWith('.')?child.classList.contains(selector.slice(1))
     :selector.startsWith('#')?child.id===selector.slice(1)
     :selector==='[data-stage]'?child.dataset.stage!==undefined
     :selector==='dialog[open]'?child.tagName==='DIALOG'&&child.open
     :child.tagName.toLowerCase()===selector;
    const found=[];for(const child of this.children){if(matches(child))found.push(child);found.push(...child.querySelectorAll(selector));}return found;
   },
   querySelector(selector){return this.querySelectorAll(selector)[0]??null;},
  });
  return node;
 }
 const body=element('body');
 document=target({body,baseURI:'https://example.test/game/',hidden:false,activeElement:body,
  getElementById:id=>body.id===id?body:body.querySelector('#'+id),
  querySelector:selector=>body.querySelector(selector),createElement:element});
 const window=target({});
 const setTimeout=(callback,delay=0)=>{const id=++taskId;tasks.set(id,{callback,delay});return id;};
 return {document,window,element,target,tasks,setTimeout,clearTimeout:id=>tasks.delete(id),
  flushToggles(){const pending=[...toggles];toggles.clear();pending.forEach(node=>node.emit('toggle'));},
  runDelay(delay){const pending=[...tasks].filter(([,task])=>task.delay===delay);for(const [id,task]of pending){tasks.delete(id);task.callback();}},
 };
}

function startupFixture({reducedMotion=true,previewError}={}){
 const dom=surface(),{document,window,element,target}=dom;
 const screen=element('section','welcome');screen.dataset.state='loading';document.body.append(screen);
 const title=element();title.className='cinema-title';screen.append(title);
 const toolbar=element();toolbar.className='cinema-top';screen.append(toolbar);
 const indicators=element();indicators.className='cinema-views';screen.append(indicators);
 const setupNode=element();setupNode.className='ride-setup';title.append(setupNode);
 for(let i=0;i<2;i++){const slot=element();slot.className='ride-preview-slot';setupNode.append(slot);}
 for(let i=0;i<6;i++){const stage=element();stage.dataset.stage=String(i);screen.append(stage);}
 for(const id of ['welcome-friends','start','start-label','loading','startup-count','start-hint','startup-motion','startup-next','startup-controls','startup-controls-panel','startup-controls-close','startup-scene']){
  const node=element(id==='start'||id==='welcome-friends'||id.startsWith('startup-')?'button':'div',id);screen.append(node);
 }
 const start=document.getElementById('start');start.disabled=true;
 const friends=document.getElementById('welcome-friends');friends.disabled=false;
 const panel=document.getElementById('startup-controls-panel');panel.hidden=true;
 const events=[],previews=[],disabled=[];
 const choice={vehicle:'onewheel',camera:'tpp',water:''};
 const setup={choice,name:'One wheel',disable(value){disabled.push(value);},setCamera(value){choice.camera=value;}};
 const film={skips:0,finishes:[],motions:[],skip(){film.skips++;events.push('skip');},finish(value){film.finishes.push(value);events.push('finish-film');},motion(value){film.motions.push(value);},prepareGraphics:()=>Promise.resolve()};
 const transitions={exports:{}};
 filmScript.runInNewContext({module:transitions,exports:transitions.exports,document,window,URL,setTimeout:dom.setTimeout},{timeout:1000});
 const entry=transitions.exports.entryDissolve();
 const media=target({matches:reducedMotion});window.matchMedia=()=>media;
 let reloads=0;
 const module={exports:{}};
 startupScript.runInNewContext({
  module,exports:module.exports,
  require(name){
   if(name==='./loadingFilm.ts')return {loadingFilm:()=>film,entryDissolve:()=>entry};
   if(name==='./rideSetup.ts')return {createRideSetup:()=>setup};
   if(name==='./rideThumbnails.ts')return {installRideThumbnails:()=>Promise.resolve()};
   if(name==='./flyover.ts')return {FLYOVER_SHOT_SECONDS:7,FLYOVER_SHOTS:[0,1,2,3],sampleFlyover:()=>({index:0,position:[0,1,2],target:[0,0,0],shutter:0,progress:0,name:'MacArthur Bridge'})};
   throw Error('Unexpected startup dependency: '+name);
  },
  document,window,URLSearchParams,location:{search:'',reload(){reloads++;}},
  getComputedStyle:()=>({position:'absolute'}),
  ResizeObserver:class{observe(){}disconnect(){}},
  setTimeout:dom.setTimeout,clearTimeout:dom.clearTimeout,
 },{timeout:1000});
 function createRidePreview(host,wheel,bike){
  events.push('create-preview');if(previewError)throw previewError;
  const preview={host,wheel,bike,active:false,activity:[],disposals:0,setActive(value){this.active=value;this.activity.push(value);},dispose(){this.disposals++;this.active=false;}};
  previews.push(preview);return preview;
 }
 const startup=module.exports.startupScreen();
 const picker=screen.querySelector('details'),done=setupNode.querySelector('button'),wheel={},bike=async()=>({});
 const toggle=value=>{picker.open=value;dom.flushToggles();};
 return {...dom,startup,screen,start,friends,picker,done,setupNode,film,entry,previews,disabled,events,media,
  get reloads(){return reloads;},bind(){startup.bindVehicles(wheel,bike,createRidePreview);},toggle,acquire:module.exports.startupScreen};
}

test('island startup reuses the open menu and the camera chosen before the world imported',()=>{
 const f=startupFixture();f.toggle(true);f.startup.setCamera('fpp');
 const island=f.acquire();
 assert.equal(island,f.startup);assert.equal(island.choice.camera,'fpp');assert.equal(island.pickerOpen,true);
 assert.equal(f.screen.querySelectorAll('details').length,1);assert.equal(f.start.disabled,true);
});

test('a usable loading chooser never creates a preview renderer before primary readiness',()=>{
 const f=startupFixture();f.bind();f.toggle(true);
 assert.equal(f.previews.length,0);assert.equal(f.start.disabled,true);
 f.toggle(false);f.toggle(true);f.startup.setSoftwarePreview(false);f.bind();
 assert.equal(f.previews.length,0,'toggle and repeated binding cannot bypass startup readiness');
 assert.equal(f.disabled.length,0,'selection itself remains available');
 f.startup.ready(40);
 assert.equal(f.previews.length,1);assert.equal(f.previews[0].active,true);
 assert.equal(f.start.disabled,false);assert.equal(f.screen.dataset.state,'ready');
 assert.deepEqual(f.events,['finish-film','create-preview'],'the film relinquishes ownership before the optional renderer');
});

test('primary ride preparation pauses previews and picker toggles cannot restart them',()=>{
 const f=startupFixture();f.bind();f.toggle(true);f.startup.ready(40);
 const preview=f.previews[0];f.startup.preparing();
 assert.equal(preview.active,false);assert.equal(f.start.disabled,true);assert.equal(f.friends.disabled,true);
 assert.equal(f.disabled.at(-1),true);
 f.toggle(false);f.toggle(true);f.bind();f.startup.setSoftwarePreview(false);
 assert.equal(preview.active,false);assert.equal(f.previews.length,1);
 f.startup.retryRide('Try again');
 assert.equal(preview.active,true);assert.equal(f.previews.length,1);
 assert.equal(f.start.disabled,false);assert.equal(f.friends.disabled,false);assert.equal(f.disabled.at(-1),false);
});

test('tablet releases preview context at ride preparation and restores full 3D cards on retry',()=>{
 const f=startupFixture();f.bind();f.toggle(true);f.startup.ready(40);
 const first=f.previews[0];assert.equal(first.active,true);
 f.startup.preparing(true);assert.equal(first.disposals,1);assert.equal(first.active,false);
 f.toggle(false);f.toggle(true);assert.equal(f.previews.length,1);
 f.startup.retryRide('Retry');assert.equal(f.previews.length,2);assert.equal(f.previews[1].active,true);
 assert.equal(first.disposals,1);
});

test('retrying with a closed picker does not resume optional rendering',()=>{
 const f=startupFixture();f.bind();f.toggle(true);f.startup.ready(40);
 f.startup.preparing();f.toggle(false);f.startup.retryRide('Retry');
 assert.equal(f.previews[0].active,false);
 f.toggle(true);assert.equal(f.previews[0].active,true);assert.equal(f.previews.length,1);
});

test('choosing a ride during loading releases only the film and retains the gameplay readiness gate',()=>{
 const f=startupFixture();f.bind();f.toggle(true);f.done.click();f.flushToggles();
 assert.equal(f.film.skips,1);assert.equal(f.picker.open,false);
 assert.equal(f.document.activeElement,f.picker.querySelector('summary'));
 assert.equal(f.start.disabled,true);assert.equal(f.screen.dataset.state,'loading');assert.equal(f.previews.length,0);
 let entered=0;f.startup.leave(()=>entered++);assert.equal(entered,0,'film handoff cannot enter gameplay');
 f.startup.ready(40);f.toggle(true);f.done.click();f.flushToggles();
 assert.equal(f.film.skips,1,'after readiness Use this ride only closes the chooser');
 assert.equal(f.previews[0].active,false);
});

test('keyboard dismissal restores summary focus and Enter preserves the readiness lock',()=>{
 const f=startupFixture();let starts=0,prevented=0;
 f.start.onclick=()=>starts++;
 const enter=()=>f.document.emit('keydown',{code:'Enter',target:f.document.body,preventDefault(){prevented++;}});
 enter();assert.equal(starts,0);assert.equal(prevented,0);
 f.toggle(true);f.document.emit('keydown',{code:'Escape',target:f.picker.querySelector('summary')});f.flushToggles();
 assert.equal(f.picker.open,false);assert.equal(f.document.activeElement,f.picker.querySelector('summary'));
 f.startup.ready(40);enter();assert.equal(starts,1);assert.equal(prevented,1);
 f.startup.preparing();enter();assert.equal(starts,1,'a native disabled button cannot launch during preparation');
});

for(const reducedMotion of [true,false])test('leaving disposes previews and returning recreates only on demand (reduced motion '+reducedMotion+')',()=>{
 const f=startupFixture({reducedMotion});f.bind();f.toggle(true);f.startup.ready(40);
 let entered=0;const first=f.previews[0];f.startup.preparing();f.startup.leave(()=>entered++);
 f.flushToggles();assert.equal(first.disposals,1);assert.equal(first.active,false);
 if(!reducedMotion){assert.equal(entered,0);f.runDelay(260);}
 assert.equal(entered,1);assert.equal(f.screen.hidden,true);assert.equal(f.picker.open,false);
 assert.equal(f.document.body.classList.contains('entering-ride'),!reducedMotion);
 f.startup.leave(()=>entered++);assert.equal(first.disposals,1);assert.equal(entered,1);
 f.startup.show();f.flushToggles();
 assert.equal(f.document.body.classList.contains('entering-ride'),false);
 assert.equal([...f.tasks.values()].some(task=>task.delay===1000),false);
 assert.equal(f.screen.hidden,false);assert.equal(f.start.disabled,false);assert.equal(f.previews.length,1);
 assert.equal(f.document.activeElement,f.start);
 f.toggle(true);assert.equal(f.previews.length,2);assert.equal(f.previews[1].active,true);
 assert.equal(first.disposals,1,'the returned menu never reuses its disposed renderer');
});

function transitionFixture(context){
 const f=startupFixture({reducedMotion:false});
 const create=f.document.createElement;
 f.document.createElement=tag=>tag==='canvas'?Object.assign(create(tag),{getContext:()=>context}):create(tag);
 f.startup.ready(40);f.startup.preparing(true);
 return f;
}

test('a title snapshot dissolves once without starting a second gameplay fade on removal',()=>{
 const copies=[],f=transitionFixture({drawImage(...args){copies.push(args);}});
 const game={width:2388,height:1480},body=f.document.body;
 f.startup.leave(()=>{});
 f.startup.presented(game);f.startup.presented(game);
 assert.deepEqual(copies,[[game,0,0,1536,952]]);
 const frame=body.querySelector('.entry-frame');
 assert.ok(frame);assert.equal(body.classList.contains('entry-dissolve'),true);
 f.runDelay(260);f.startup.presented(game);
 assert.equal(f.screen.hidden,true);assert.equal(frame.classList.contains('entry-out'),true);
 f.runDelay(520);
 assert.equal(body.querySelector('.entry-frame'),null);
 assert.equal(body.classList.contains('entry-dissolve'),false);
 assert.equal(body.classList.contains('entering-ride'),false,'the fallback would fade the live canvas from transparent');
});

for(const reason of ['no context','copy failed','interrupted'])test('gameplay keeps the fallback fade when a snapshot is unavailable ('+reason+')',()=>{
 const f=transitionFixture(reason==='no context'?null:{drawImage(){if(reason==='copy failed')throw Error('No source frame');}});
 const game={width:800,height:600},body=f.document.body;
 f.startup.leave(()=>{});f.startup.presented(game);
 if(reason==='interrupted')f.entry.remove();
 f.runDelay(260);f.startup.presented(game);
 assert.equal(body.querySelector('.entry-frame'),null);assert.equal(body.classList.contains('entry-dissolve'),false);
 assert.equal(body.classList.contains('entering-ride'),true);
 f.runDelay(1000);assert.equal(body.classList.contains('entering-ride'),false);
});

test('startup errors suspend optional previews and offer a real reload',()=>{
 const f=startupFixture();f.bind();f.toggle(true);f.startup.ready(40);
 f.startup.error('GPU unavailable');assert.equal(f.previews[0].active,false);
 f.toggle(false);f.toggle(true);assert.equal(f.previews[0].active,false);
 assert.equal(f.screen.dataset.state,'error');assert.equal(f.film.finishes.at(-1),false);
 f.start.click();assert.equal(f.reloads,1);
});

test('software preview fallback remains usable through readiness and retry without allocating a renderer',()=>{
 const f=startupFixture();f.startup.setSoftwarePreview(true);f.bind();f.toggle(true);
 f.startup.ready(40);f.startup.preparing();f.startup.retryRide('Retry');
 assert.equal(f.previews.length,0);assert.equal(f.setupNode.classList.contains('preview-static'),true);
 assert.equal(f.start.disabled,false);
});

test('an optional preview failure does not block the ready menu',()=>{
 const f=startupFixture({previewError:Error('Second context unavailable')});f.bind();f.toggle(true);
 f.startup.ready(40);assert.equal(f.start.disabled,false);assert.equal(f.screen.dataset.state,'ready');
 assert.equal(f.setupNode.classList.contains('preview-unavailable'),true);
 for(const slot of f.setupNode.querySelectorAll('.ride-preview-slot'))assert.equal(slot.getAttribute('data-status'),'Preview unavailable');
});

function filmFixture(search='',saved,platform={},opening){
 const dom=surface(),{document,window,element}=dom,screen=element('section','welcome');
 if(opening)screen.dataset.opening=opening;
 document.body.append(screen);screen.append(element('button','startup-motion'));
 const videos=[],workers=[];
 const create=document.createElement;
 document.createElement=tag=>{
  const node=create(tag);
  if(tag==='video'){
   Object.assign(node,{pauses:0,loads:0,pause(){this.pauses++;},load(){this.loads++;},play:()=>Promise.resolve()});
   videos.push(node);
  }
  return node;
 };
 class Worker{constructor(){this.terminations=0;workers.push(this);}postMessage(value){this.message=value;}terminate(){this.terminations++;}}
 class MediaSource{static canConstructInDedicatedWorker=true;static isTypeSupported(){return true;}}
 window.MediaSource=MediaSource;window.setTimeout=dom.setTimeout;
 const storage={getItem:()=>'',setItem(){}},module={exports:{}};
 let now=0;
 filmScript.runInNewContext({
  module,exports:module.exports,document,window,URL,URLSearchParams,MediaSource,Worker,performance:{now:()=>now},
  cancelAnimationFrame:dom.clearTimeout,
  navigator:{connection:{saveData:false}},location:{search},localStorage:saved??storage,sessionStorage:storage,...platform,
  setTimeout:dom.setTimeout,clearTimeout:dom.clearTimeout,requestAnimationFrame:callback=>dom.setTimeout(()=>callback(0),16),
 },{timeout:1000});
 return {...dom,screen,videos,workers,advance:ms=>{now+=ms},film:module.exports.loadingFilm(screen),waitForIslandAssembly:module.exports.waitForIslandAssembly};
}

test('the coastline gets fifteen visible seconds even when the bridge buffers immediately',()=>{
 const f=filmFixture();f.film.motion(false);
 const video=f.videos[0];video.readyState=4;video.oncanplay();
 assert.equal([...f.tasks.values()].some(task=>task.delay===15000),false);
 f.runDelay(16);
 assert.equal([...f.tasks.values()].some(task=>task.delay===15000),true);
 assert.equal(f.screen.classList.contains('film-visible'),false);
 f.advance(3000);f.document.hidden=true;f.document.emit('visibilitychange');
 f.advance(20000);f.runDelay(15000);
 assert.equal(f.screen.classList.contains('film-visible'),false);
 f.document.hidden=false;f.document.emit('visibilitychange');f.runDelay(7000);
 assert.equal(f.screen.classList.contains('film-visible'),false);
 f.runDelay(12000);
 assert.equal(f.screen.classList.contains('film-visible'),true);
 assert.equal(f.screen.dataset.shot,'bridge-approach');
 f.film.skip();
});

test('a late first frame leaves the coastline visible until playback is ready',()=>{
 const f=filmFixture();f.film.motion(false);
 const video=f.videos[0];video.readyState=1;f.runDelay(16);f.runDelay(15000);
 assert.equal(f.screen.classList.contains('film-visible'),false);
 video.readyState=3;video.oncanplay();
 assert.equal(f.screen.classList.contains('film-visible'),true);
 f.film.skip();
});

test('a normal opening advances the story once, with no extra turn on pause, skip or previews',()=>{
 let previous='',writes=0;
 const saved={getItem:()=>previous,setItem:(_,value)=>{previous=value;writes++}};
 for(const id of ['race-day','wild-tracks','below-detroit','sky-circuit','race-day']){
  const f=filmFixture('',saved);f.film.motion(false);
  assert.equal(f.screen.dataset.story,id);
  f.film.motion(true);f.film.motion(false);f.film.skip();
  for(const query of ['?reel=short','?story=wild-tracks','?loading=preserve']){
   const preview=filmFixture(query,saved);preview.film.motion(false);preview.film.skip();
  }
  assert.equal(previous,id);
 }
 assert.equal(writes,5);
});

test('the film worker bounds lookahead and retires old footage without skipping shots',async()=>{
 const urls=Array.from({length:12},(_,i)=>'shot-'+i),requests=[],appended=[],removals=[];
 let open,first=0,finished=false;
 const buffer={
  buffered:{length:1,start:()=>first},
  appendBuffer(chunk){appended.push(chunk);this.onupdateend()},
  remove(start,end){removals.push([start,end]);first=end;this.onupdateend()}
 };
 class MediaSource{
  handle={};
  addEventListener(event,callback){assert.equal(event,'sourceopen');open=callback;}
  addSourceBuffer(){return buffer;}
  endOfStream(){finished=true;}
 }
 const self={};
 new Script(readFileSync(new URL('./loadingWorker.js',import.meta.url),'utf8')).runInNewContext({
  self,MediaSource,postMessage:message=>assert.ok(!message.failed),
  fetch:async url=>{
   requests.push(url);
   let sent=false;
   return {ok:true,arrayBuffer:async()=>url,body:{getReader:()=>({
    read:async()=>{const done=sent;sent=true;return {done,value:url}},releaseLock(){}
   })}};
  }
 });
 self.onmessage({data:urls});
 const stream=open();
 for(let chapter=0;chapter<urls.length-3;chapter++){
  if(chapter)self.onmessage({data:{chapter,time:chapter*6}});
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(requests,urls.slice(0,chapter+4));
 }
 await stream;
 assert.ok(finished);
 assert.deepEqual(appended,urls);
 assert.deepEqual(removals,[[0,24]]);
});

test('streaming and native playback tell the same story with titles timed to the video',()=>{
 const story=[
  'bridge-approach','shutter-rush','motorcade','first-frame','bridge-convoy',
  'one-wheel','meadow-gate','deer-camera','grove','city','pier-call',
  'club-docks','harbor','cast-off','jet-ski','speedboat','wake-pack',
  'bridge-chase','river-escort','launch-dive','twin-dive','river-depths',
  'river-life','surface-run','surfacing','starting-line','race-camera','sprint',
  'onboard','tower-run','photo-finish','skyward','park-bike','lift-off',
  'bridge-flight','jetson','glasshouse','island-bank','last-light','fountain-flight',
  'three-wheel','caddy-camera','hydraulics','fountain-turn','fountain-jet','formation',
  'homebound','golden-hour','rendezvous','last-frame','night-crossing','bridge-lights'
 ];
 for(const native of [false,true]){
  const f=filmFixture();f.film.motion(false);
  const video=f.videos[0],title=f.screen.querySelector('.loading-take');
  if(native)f.workers[0].onerror();
  video.readyState=4;f.runDelay(16);f.runDelay(15000);
  let elapsed=0;
  for(const [i,id] of story.entries()){
   if(native&&i>0){video.onended();video.oncanplay();}
   const start=native?0:elapsed;
   const duration=id==='shutter-rush'?9:id==='river-life'?14:
    ['tower-run','golden-hour'].includes(id)?5:
    ['meadow-gate','club-docks','park-bike','fountain-jet','pier-call','starting-line','skyward','rendezvous'].includes(id)?4:[
    'first-frame','motorcade','bridge-convoy','deer-camera','cast-off','wake-pack','river-escort','twin-dive','river-depths',
    'surfacing','race-camera','photo-finish','caddy-camera','hydraulics','fountain-turn','island-bank','homebound','last-frame','night-crossing'
   ].includes(id)?6:7;
   elapsed+=duration;
   video.currentTime=start+1;video.ontimeupdate();
   assert.equal(f.screen.dataset.shot,id);
   if(!native&&i)assert.equal(f.workers[0].message.chapter,i);
   if(native)assert.ok(video.src.endsWith('/'+id+'.mp4'));
   assert.equal(title.classList.contains('on-screen'),[
    'bridge-approach','motorcade','grove','pier-call','cast-off','launch-dive','surface-run','photo-finish','bridge-flight','three-wheel','homebound','bridge-lights'
   ].includes(id));
   video.currentTime=start+duration-.1;video.ontimeupdate();
   assert.equal(f.screen.dataset.shot,id);
   assert.equal(title.classList.contains('on-screen'),id==='bridge-lights');
  }
  assert.equal(title.textContent,'Belle Isle');
  f.film.skip();
 }
});

function tabletFilm(search='',network){
 const requested=[],created=[],released=[];
 class ClipUrl extends URL{
  static createObjectURL(blob){created.push(blob);return 'blob:chapter-'+created.length;}
  static revokeObjectURL(url){released.push(url);}
 }
 const f=filmFixture(search,undefined,{
  navigator:{maxTouchPoints:5,platform:'MacIntel',userAgent:'Macintosh'},URL:ClipUrl,AbortController,
  fetch:(url,{signal})=>{
   requested.push({url,signal});
   return network?network(url):Promise.resolve({ok:true,blob:async()=>new Blob([url])});
  },
 });
 f.film.motion(false);
 return {...f,requested,created,released,video:f.videos[0]};
}

test('island assembly can start at a native chapter boundary, while full warmup waits for handoff',async()=>{
 for(const skip of [false,true]){
  const f=tabletFilm(),v=f.video;
  let assembly=false,ready=false;
  const handoff=f.film.prepareGraphics().then(()=>{ready=true;});
  const gate=f.waitForIslandAssembly(v,handoff).then(()=>{assembly=true;});
  await Promise.resolve();assert.equal(assembly,false);
  if(!skip){
   v.onended();v.emit('ended');await gate;
   assert.equal(ready,false);assert.equal(v.loads,0);
  }
  f.film.skip();await new Promise(resolve=>setImmediate(resolve));f.runDelay(80);
  await Promise.all([gate,handoff]);
  assert.equal(assembly,true);assert.equal(ready,true);
  assert.equal(v.listeners.get('ended').size,0);
  await f.waitForIslandAssembly(null,handoff);
 }
});

test('automatic iPad assembly starts under the trace without ending playback',async()=>{
 const f=tabletFilm(),v=f.video;
 let handedOff=false;
 const ready=f.film.prepareGraphics().then(()=>{handedOff=true;});
 await f.waitForIslandAssembly(v,ready,true);
 assert.equal(handedOff,false);assert.equal(v.loads,0);
 f.film.skip();await new Promise(resolve=>setImmediate(resolve));f.runDelay(80);
 await ready;assert.equal(handedOff,true);
});

test('desktop loading finishes at the next chapter after assembly and keeps explicit cuts intact',async()=>{
 for(const native of [false,true])for(const search of ['', '?profile=1','?reel=full','?story=wild-tracks','?loading=preserve']){
  const f=filmFixture(search);f.film.motion(false);
  const v=f.videos[0],ready=f.film.prepareGraphics();
  if(native)f.workers[0].onerror();
  v.readyState=4;f.runDelay(16);f.runDelay(15000);
  const {order}=loadingStory(new URLSearchParams(search));
  const firstEnd=chapterSeconds(order[0]);
  const secondEnd=(native?0:firstEnd)+chapterSeconds(order[1]);
  if(native)v.onended();else{v.currentTime=firstEnd+0.2;v.ontimeupdate();}
  f.film.islandAssembled();
  v.currentTime=secondEnd-0.1;v.ontimeupdate();
  assert.equal(v.loads,0,'must finish the shot in progress');
  if(native)v.onended();else{v.currentTime=secondEnd+0.1;v.ontimeupdate();}
  assert.equal(v.loads,!search||search==='?profile=1'?1:0);
  f.film.skip();await new Promise(resolve=>setImmediate(resolve));f.runDelay(80);
  await ready;
 }
});

test('automatic iPad handoff waits for a shot boundary and preserves requested cuts',async()=>{
 for(const search of ['', '?reel=full','?story=wild-tracks','?loading=preserve']){
  const f=tabletFilm(search),v=f.video;
  const ready=f.film.prepareGraphics();
  f.film.islandAssembled();
  assert.equal(v.loads,0);
  v.onended();
  assert.equal(v.loads,search?0:1);
  f.film.skip();await new Promise(resolve=>setImmediate(resolve));f.runDelay(80);
  await ready;
 }
});

test('iPad starts on a direct MP4, keeps one decoder and queues one complete original shot at a time',async()=>{
 const f=tabletFilm(),v=f.video,order=[];
 assert.equal(f.workers.length,0);assert.equal(f.requested.length,0);
 assert.match(v.src,/\.mp4$/);
 for(let i=0;i<52;i++){
  const url='https://example.test/game/reel/'+f.screen.dataset.shot+'.mp4';
  order.push(url);
  if(i===0)assert.equal(v.src,url);
  else{
   assert.equal(v.src,'blob:chapter-'+i);
   assert.equal(f.created[i-1].type,'video/mp4');
   assert.equal(await f.created[i-1].text(),url);
  }
  v.onplaying();v.onplaying();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(f.requested.length,Math.min(i+1,51));
  v.onended();
 }
 assert.equal(new Set(order).size,52);assert.equal(f.videos.length,1);
 assert.deepEqual(f.requested.map(r=>r.url),order.slice(1));
 assert.deepEqual(f.released,Array.from({length:51},(_,i)=>'blob:chapter-'+(i+1)));
 assert.equal(v.parentElement,null);assert.equal(f.tasks.size,0);
});

test('iPad skip aborts a pending chapter and a late response cannot replace the video',async()=>{
 let deliver;
 const f=tabletFilm('',()=>new Promise(resolve=>{deliver=resolve;}));
 f.video.onplaying();const original=f.video.src;
 f.film.skip();assert.equal(f.requested[0].signal.aborted,true);
 deliver({ok:true,blob:async()=>new Blob(['late'])});await new Promise(resolve=>setImmediate(resolve));
 assert.equal(f.video.src,original);assert.equal(f.video.onplaying,null);assert.equal(f.created.length,0);
});

test('iPad retains direct playback on failed prefetch, decode failure or short reel',async()=>{
 const short=tabletFilm('?reel=short');short.video.onplaying();short.video.onended();
 assert.equal(short.requested.length,0);assert.equal(short.video.parentElement,null);
 const offline=tabletFilm('',async()=>{throw Error('unavailable')});
 offline.video.onplaying();await new Promise(resolve=>setImmediate(resolve));offline.video.onended();
 assert.equal(offline.video.src,offline.requested[0].url);offline.film.skip();
 const f=tabletFilm();f.video.onplaying();await new Promise(resolve=>setImmediate(resolve));
 f.video.onended();assert.equal(f.video.src,'blob:chapter-1');
 f.video.onerror();assert.equal(f.video.src,f.requested[0].url);
 assert.deepEqual(f.released,['blob:chapter-1']);f.film.skip();
});

test('default and preserve play the full reel, with the existing short link and reduced-motion behavior',()=>{
 for(const [search,count] of [['',52],['?reel=full',52],['?reel=short',1],['?loading=preserve',52]]){
  const f=filmFixture(search);f.film.motion(true);
  assert.equal(f.videos.length,0);assert.equal(f.workers.length,0);
  f.film.motion(false);assert.equal(f.workers[0].message.length,count);
  if(count===52){
   const files=Array.from(f.workers[0].message,url=>new URL(url).pathname.split('/').pop());
   assert.deepEqual([...files].sort(),[
    'bridge-approach.mp4','bridge-chase.mp4','bridge-convoy.mp4','bridge-flight.mp4','bridge-lights.mp4',
    'caddy-camera.mp4','cast-off.mp4','city.mp4','club-docks.mp4',
    'deer-camera.mp4','first-frame.mp4','formation.mp4','fountain-flight.mp4','fountain-jet.mp4',
    'fountain-turn.mp4','glasshouse.mp4','golden-hour.mp4','grove.mp4','harbor.mp4',
    'homebound.mp4','hydraulics.mp4','island-bank.mp4','jet-ski.mp4','jetson.mp4',
    'last-frame.mp4','last-light.mp4','launch-dive.mp4','lift-off.mp4','meadow-gate.mp4',
    'motorcade.mp4','night-crossing.mp4','onboard.mp4','one-wheel.mp4','park-bike.mp4',
    'photo-finish.mp4','pier-call.mp4','race-camera.mp4','rendezvous.mp4',
    'river-depths.mp4','river-escort.mp4','river-life.mp4','shutter-rush.mp4','skyward.mp4',
    'speedboat.mp4','sprint.mp4','starting-line.mp4','surface-run.mp4','surfacing.mp4',
    'three-wheel.mp4','tower-run.mp4','twin-dive.mp4','wake-pack.mp4'
   ]);
   assert.equal(files[0],search==='?loading=preserve'?'grove.mp4':'bridge-approach.mp4');
  }
  f.screen.querySelector('#skip-scenes').click();assert.equal(f.workers[0].terminations,1);
 }
});

test('actual film skip releases its worker, decoder and listeners before the existing cover-paint handoff',async()=>{
 const f=filmFixture();f.film.motion(false);
 assert.equal(f.videos.length,1);assert.equal(f.workers.length,1);assert.equal(f.workers[0].message.length,52);
 const video=f.videos[0],worker=f.workers[0],lateMessage=worker.onmessage;
 let graphicsReady=false;const preparation=f.film.prepareGraphics().then(()=>graphicsReady=true);
 await Promise.resolve();assert.equal(graphicsReady,false);
 f.film.skip();await Promise.resolve();
 assert.equal(worker.terminations,1);assert.equal(video.parentElement,null);assert.equal(video.loads,1);
 assert.equal(video.srcObject,null);assert.equal(video.onerror,null);assert.equal(video.onended,null);
 assert.equal(f.document.listeners.get('visibilitychange')?.size,0);
 assert.equal(f.screen.classList.contains('bridge-cover'),true);
 assert.equal(graphicsReady,false,'the original cover paint wait still precedes graphics readiness');
 assert.deepEqual([...f.tasks.values()].map(task=>task.delay),[80],'the film watchdog is cancelled; only the cover handoff remains');
 f.film.skip();lateMessage({data:{handle:{}}});f.film.motion(false);
 assert.equal(worker.terminations,1);assert.equal(f.videos.length,1);
 f.runDelay(80);await preparation;assert.equal(graphicsReady,true);
});

const opening=readFileSync(new URL('../../index.html',import.meta.url),'utf8').match(/id="welcome"[^>]*data-opening="([^"]+)"/)?.[1];
test('the game boots the finished Race Day file once and sound keeps Jasper playing through assembly',async()=>{
 assert.equal(opening,'race-day');
 const f=filmFixture('',{getItem:()=>'race-day'}, {},opening);
 f.film.motion(true);assert.equal(f.videos.length,0);
 f.film.motion(false);const v=f.videos[0],button=f.screen.querySelector('#reel-sound');
 assert.equal(f.workers.length,0);assert.equal(f.videos.length,1);
 assert.match(v.src,/belle-isle-race-day-20261215\/Race-Day\.mp4$/);
 assert.equal(v.crossOrigin,undefined);assert.equal(v.muted,true);
 v.readyState=4;v.oncanplay();assert.equal(f.screen.classList.contains('film-visible'),true);
 assert.equal(f.screen.querySelector('.loading-take'),null);
 button.click();assert.equal(v.muted,false);assert.equal(button.getAttribute('aria-pressed'),'true');
 const ready=f.film.prepareGraphics();f.film.islandAssembled();
 f.film.motion(true);f.runDelay(850);assert.equal(v.loads,0);f.film.motion(false);
 for(const t of [23,31.1,87,321,354]){v.currentTime=t;v.ontimeupdate();assert.equal(v.loads,0);}
 v.onended();assert.equal(button.parentElement,null);assert.equal(v.parentElement,null);
 await new Promise(resolve=>setImmediate(resolve));f.runDelay(80);await ready;
});
test('Race Day relinquishes the decoder on skip, network failure, timeout or a muted chapter boundary',()=>{
 for(const stop of ['skip','error','timeout','assembled']){
  const f=filmFixture('',undefined,{},opening);f.film.motion(false);
  const v=f.videos[0];v.readyState=4;v.oncanplay();
  if(stop==='skip')f.screen.querySelector('#skip-scenes').click();
  if(stop==='error')v.onerror();
  if(stop==='timeout')f.runDelay(16000);
  if(stop==='assembled'){
   f.film.islandAssembled();v.currentTime=23;v.ontimeupdate();assert.equal(v.loads,0);
   v.currentTime=31.1;v.ontimeupdate();
  }
  assert.equal(v.loads,1);assert.equal(v.parentElement,null);assert.equal(f.screen.querySelector('#reel-sound'),null);
 }
 for(const search of ['?story=wild-tracks','?reel=short','?loading=preserve']){
  const f=filmFixture(search,undefined,{},opening);f.film.motion(false);assert.equal(f.workers.length,1);f.film.skip();
 }
});

test('tablet automatic muted Race Day hands off at the verse without waiting for world assembly',()=>{
 for(const [search,sound,tablet,ends] of [['',false,true,true],['',true,true,false],['?story=race-day',false,true,false],['?reel=full',false,true,false],['',false,false,false]]){
  const f=filmFixture(search,undefined,tablet?{navigator:{maxTouchPoints:5,platform:'MacIntel',userAgent:'Safari'}}:{},opening);
  f.film.motion(false);
  const v=f.videos[0];v.readyState=4;v.oncanplay();
  if(sound)f.screen.querySelector('#reel-sound').click();
  v.currentTime=30.9;v.ontimeupdate();assert.equal(v.loads,0);
  v.currentTime=31.1;v.ontimeupdate();assert.equal(v.loads,ends?1:0);
  if(!ends){v.currentTime=90;v.ontimeupdate();assert.equal(v.loads,0);f.film.skip();}
 }
});

test('tablet automatic decoder failure after playback releases MSE instead of loading the master again',()=>{
 for(const sound of [false,true]){
  let source,removed=0;
  const buffer={buffered:{length:0}};
  class Stream extends EventTarget{
   static isTypeSupported(){return true;}
   readyState='open';
   addSourceBuffer(){return buffer;}
   removeSourceBuffer(b){assert.equal(b,buffer);removed++;}
  }
  class MediaUrl extends URL{
   static createObjectURL(s){source=s;return 'blob:opening';}
   static revokeObjectURL(){}
  }
  const f=filmFixture('',undefined,{navigator:{maxTouchPoints:5,platform:'MacIntel',userAgent:'Safari'},URL:MediaUrl,fetch:()=>new Promise(()=>{})},opening);
  f.window.MediaSource=Stream;f.film.motion(false);
  const v=f.videos[0];source.dispatchEvent(new Event('sourceopen'));v.readyState=4;v.oncanplay();
  if(sound)f.screen.querySelector('#reel-sound').click();
  assert.equal(removed,0);assert.equal(v.src,'blob:opening');
  v.currentTime=23;v.onerror();
  assert.equal(removed,1);
  if(sound){assert.match(v.src,/Race-Day\.mp4$/);assert.equal(v.currentTime,23);f.film.skip();}
  else{assert.equal(v.loads,1);assert.equal(v.parentElement,null);}
 }
});

test('Race Day releases the decoder before a pending segment drains, without cancelling or restarting it',async()=>{
 for(const stop of ['skip','assembled']){
  const requests=[],released=[],appended=[];
  let deliver,source,drained=false;
  const body=new Promise(resolve=>{deliver=resolve});
  const buffer={buffered:{length:0},appendBuffer(data){appended.push(data);}};
  class Stream extends EventTarget{
   static isTypeSupported(){return true;}
   readyState='open';
   addSourceBuffer(){return buffer;}
  }
  class MediaUrl extends URL{
   static createObjectURL(stream){source=stream;return 'blob:race-day';}
   static revokeObjectURL(url){released.push(url);}
  }
  const f=filmFixture('',undefined,{URL:MediaUrl,fetch:async(url,options)=>{
   requests.push({url,options});
   return {ok:true,arrayBuffer:async()=>{const bytes=await body;drained=true;return bytes;}};
  }},opening);
  if(stop==='skip')f.window.MediaSource=Stream;
  else{
   f.window.MediaSource=undefined;
   f.window.ManagedMediaSource=Stream;
  }
  f.film.motion(false);
  const v=f.videos[0],ready=f.film.prepareGraphics();
  assert.equal(v.src,'blob:race-day');
  if(stop==='assembled')assert.equal(v.disableRemotePlayback,true);
  v.currentTime=0;source.dispatchEvent(new Event('sourceopen'));
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(requests.length,1);assert.equal(String(requests[0].url),'https://example.test/game/assets/reel/race-day/0.mp4');
  if(stop==='skip')f.screen.querySelector('#skip-scenes').click();
  else{
   f.film.islandAssembled();v.currentTime=31.1;v.ontimeupdate();
  }
  await new Promise(resolve=>setImmediate(resolve));
  f.runDelay(80);await ready;
  assert.equal(drained,false);
  assert.equal(v.parentElement,null);assert.equal(v.loads,1);
  assert.deepEqual(released,['blob:race-day']);
  assert.equal(v.listeners.get('timeupdate')?.size??0,0);
  assert.ok(!requests[0].options?.signal?.aborted);
  deliver(new ArrayBuffer(1));
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(drained,true);assert.deepEqual(appended,[]);
  assert.equal(requests.length,1);assert.equal(v.loads,1);
 }
});

test('Race Day sound-on stream stays segmented through late skip and natural completion',async()=>{
 const tick=()=>new Promise(resolve=>setImmediate(resolve));
 const expected=['0.mp4','2.m4s','8.m4s'];
 for(let t=14;t<=354;t+=2)expected.push(t+'.m4s');
 for(const skip of [true,false]){
  const requests=[],appends=[],revoked=[];
  let source,finishResponse,drained=false,ends=0;
  const buffer={buffered:{length:0},appendBuffer(data){appends.push(data);}};
  class Stream extends EventTarget{
   static isTypeSupported(){return true;}
   readyState='open';
   addSourceBuffer(){return buffer;}
   endOfStream(){this.readyState='ended';ends++;}
  }
  class StreamUrl extends URL{
   static createObjectURL(s){source=s;return 'blob:full-film';}
   static revokeObjectURL(url){revoked.push(url);}
  }
  const f=filmFixture('',undefined,{URL:StreamUrl,fetch:async(url,options)=>{
   const name=new URL(url).pathname.split('/').pop();
   if(name==='0.mp4')assert.equal(String(url),'https://example.test/game/assets/reel/race-day/0.mp4');
   else assert.ok(String(url).startsWith('https://raw.githubusercontent.com/robjasper2084/Jungle-Lotto/e7017d5d72be1f082175e127730e49e61ad61af4/media/Race-Day/'));
   requests.push(name);
   if(skip&&name==='188.m4s')return {ok:true,arrayBuffer:async()=>{
    await new Promise(resolve=>{finishResponse=resolve;});
    assert.ok(!options.signal?.aborted);
    drained=true;return name;
   }};
   return {ok:true,arrayBuffer:async()=>name};
  }},opening);
  f.window.MediaSource=Stream;
  f.film.motion(false);
  const v=f.videos[0],ready=f.film.prepareGraphics();
  v.currentTime=0;v.readyState=4;v.oncanplay();
  f.screen.querySelector('#reel-sound').click();
  assert.equal(v.muted,false);
  f.film.islandAssembled();
  source.dispatchEvent(new Event('sourceopen'));
  await tick();
  for(let time=1;time<=355&&!finishResponse&&ends===0;time++){
   v.currentTime=time;v.ontimeupdate();v.emit('timeupdate');await tick();
   buffer.onupdateend?.();await tick();
  }
  assert.equal(v.src,'blob:full-film','no return to the long native MP4');
  if(skip){
   assert.equal(requests.at(-1),'188.m4s');
   f.screen.querySelector('#skip-scenes').click();
   assert.equal(v.parentElement,null);
   assert.equal(ends,0);
   finishResponse();await tick();
   assert.equal(drained,true);
   assert.deepEqual(requests,expected.slice(0,expected.indexOf('188.m4s')+1));
   assert.deepEqual(appends,requests.slice(0,-1));
  }else{
   assert.deepEqual(requests,expected);
   assert.deepEqual(appends,expected);
   assert.equal(ends,1);
   v.onended();
  }
  await tick();f.runDelay(80);await ready;
  assert.deepEqual(revoked,['blob:full-film']);
  assert.equal(v.loads,1);
  assert.equal(v.listeners.get('timeupdate')?.size??0,0);
  assert.equal(buffer.onupdateend,null);
 }
});
