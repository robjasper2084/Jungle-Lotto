import test from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {SharedGeometryValidationProbe} from './sharedGeometryValidationDiagnostics.ts';
const {outputFiles}=await build({entryPoints:[fileURLToPath(new URL('./rideProfile.ts',import.meta.url))],bundle:true,write:false,platform:'node',format:'esm',logLevel:'error'});
const {RideProfile,installRideProfileLauncher}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].text).toString('base64'));
// Isolated DOM ownership tests; real hit-testing remains in the Chrome smoke test.
class Element {
 constructor(tag){this.tagName=tag;this.children=[];this.style={};this.hidden=false;this.open=false;this.disabled=false;this.attributes={};this.parentElement=null;}
 append(...children){for(const child of children){child.remove();this.children.push(child);child.parentElement=this;}}
 insertBefore(child,reference){child.remove();const index=reference===null?this.children.length:this.children.indexOf(reference);assert(index>=0,'insertion reference must belong to its parent');this.children.splice(index,0,child);child.parentElement=this;return child;}
 get nextSibling(){return this.parentElement?.children[this.parentElement.children.indexOf(this)+1]??null;}
 after(...children){const parent=this.parentElement,reference=this.nextSibling;if(parent)for(const child of children)parent.insertBefore(child,reference);}
 insertAdjacentElement(position,child){assert.equal(position,'afterend');if(!this.parentElement)return null;this.after(child);return child;}
 replaceWith(child){const parent=this.parentElement;if(parent){parent.insertBefore(child,this);this.remove();}}
 contains(child){return this===child||this.children.some(value=>value.contains(child));}
 querySelector(selector){for(const child of this.children){if(selector.startsWith('#')?child.id===selector.slice(1):child.tagName.toLowerCase()===selector.toLowerCase())return child;const match=child.querySelector(selector);if(match)return match;}return null;}
 setAttribute(k,v){this.attributes[k]=v;}
 focus(options){this.focusOptions=options;document.activeElement=this;}
 click(){if(this.disabled)return;this.clicked=true;this.onclick?.({target:this,currentTarget:this});}
 remove(){if(this.parentElement){const parent=this.parentElement,index=parent.children.indexOf(this);assert(index>=0,'removed node must belong to its parent');parent.children.splice(index,1);this.parentElement=null;}}
}
function fixture(hasSettings=true,readSettings=()=>({quality:'automatic'}),context={}){const settings=new Element('dialog'),body=new Element('body'),events=new Map();globalThis.document={hidden:false,createElement:t=>new Element(t),getElementById:id=>id==='settings'&&hasSettings?settings:null,addEventListener:(name,callback)=>events.set(name,callback),body};Object.assign(globalThis,{innerWidth:390,innerHeight:844,devicePixelRatio:1});const profile=new RideProfile(readSettings,context);const panel=settings.children[0];return{profile,panel,settings,body,events};}
function launcherFixture({hasSettings=true,hasHeading=true,readSettings=()=>({quality:'high',cap:60}),context={},beforeCreate=()=>{}}={}){
 const settings=new Element('dialog'),body=new Element('body'),close=new Element('button'),heading=new Element('h2'),graphics=new Element('label');
 settings.open=true;heading.textContent='Ride your way.';settings.append(close,...(hasHeading?[heading]:[]),graphics);
 const createdElements=[],listeners=[],events=new Map(),counts={created:0,started:0,settingsRead:0};let profile;
 globalThis.document={hidden:false,activeElement:null,body,
  createElement:tag=>{const element=new Element(tag);createdElements.push(element);return element;},
  getElementById:id=>id==='settings'&&hasSettings?settings:null,
  addEventListener:(name,callback)=>{listeners.push({name,callback});events.set(name,callback);},
 };
 Object.assign(globalThis,{innerWidth:390,innerHeight:844,devicePixelRatio:1});
 installRideProfileLauncher(()=>{
  beforeCreate();counts.created++;
  profile=new RideProfile(()=>{counts.settingsRead++;return readSettings();},context);
  const start=profile.start.bind(profile);profile.start=()=>{counts.started++;return start();};
  return profile;
 });
 const launcher=settings.children.find(child=>child.id==='ride-profile-launcher'),button=launcher?.querySelector('button');
 return{settings,body,close,heading,graphics,launcher,button,createdElements,listeners,events,counts,get profile(){return profile;}};
}
test('diagnostics are nested in Settings instead of appended over the playfield',()=>{const f=fixture();assert.equal(f.panel.id,'ride-profile');assert.equal(f.panel.parentElement,f.settings);assert.equal(f.body.children.length,0);assert.doesNotMatch(f.panel.style.cssText,/position:fixed|z-index|bottom:/);});
test('diagnostics retain accessible summary and non-submitting 44px capture button',()=>{const {panel}=fixture();const [summary,button]=panel.children;assert.match(summary.style.cssText,/min-height:44px/);assert.equal(button.type,'button');assert.equal(button.style.minHeight,'44px');});
test('capture starts through the existing button and collapses only its own details',()=>{const {profile,panel}=fixture();panel.open=true;panel.children[1].onclick();assert.equal(profile.enabled,true);assert.equal(panel.open,false);assert.equal(panel.children[1].textContent,'Stop and show report');});
test('stop preserves the complete report and responsive text area',()=>{const {profile,panel}=fixture();panel.children[1].onclick();profile.sample(.1,[1,2,3,4,5],12,120,5,3,0,0,2,'fixture',true);panel.children[1].onclick();assert.equal(profile.enabled,false);assert.equal(panel.open,true);const output=panel.children[2];assert.equal(output.hidden,false);assert.equal(output.readOnly,true);assert.match(output.style.cssText,/width:100%;max-width:100%/);const report=JSON.parse(output.value);assert.equal(report.frames,1);assert.equal(report.activeSeconds,.1);assert.deepEqual(report.settings,{quality:'automatic'});});
test('a missing Settings host cannot introduce another blocking playfield overlay',()=>{const {body}=fixture(false);assert.equal(body.children.length,0);});
test('sampling stays disabled until deliberate capture',()=>{const {profile}=fixture();profile.sample(10,[1,2,3,4,5],12,120,5,3,0,0,2,'fixture',true);assert.equal(profile.enabled,false);});
test('capture snapshots settings and diagnostics before mutable live state changes',()=>{
 const settings={quality:'smooth',world:{trees:12}},pacing={pendingFenceSkippedCallbacks:2};let build={status:'pending'};
 const {profile,panel}=fixture(true,()=>settings,{build:()=>build,gpuPacing:()=>pacing});profile.start();
 settings.world.trees=20;settings.quality='high';pacing.pendingFenceSkippedCallbacks=9;build={status:'available',marker:{baseCommit:'base',patchSha256:'patch'}};
 profile.sample(.25,[1,2,3,4,5],12,120,5,3,0,0,2,'fixture',true);profile.finish();
 const report=JSON.parse(panel.children[2].value);
 assert.deepEqual(report.settingsAtStart,{quality:'smooth',world:{trees:12}});assert.deepEqual(report.settings,settings);
 assert.deepEqual(report.buildAtStart,{status:'pending'});assert.deepEqual(report.build,build);
 assert.deepEqual(report.gpuFramePacing.atStart,{pendingFenceSkippedCallbacks:2});assert.deepEqual(report.gpuFramePacing.atFinish,{pendingFenceSkippedCallbacks:9});
 assert.equal(report.activeSeconds,.25);assert.equal(report.observedFPS,4);assert.match(report.gpuFramePacing.note,/not GPU execution timings/);
 profile.start();profile.finish();assert.equal(JSON.parse(panel.children[2].value).settingsAtStart.world.trees,20);
});
test('download exports exactly the completed report, uses a JSON filename and releases its URL',async()=>{
 const {profile,panel,body}=fixture(),download=panel.children[3];assert.equal(download.hidden,true);assert.equal(download.type,'button');assert.equal(download.style.minHeight,'44px');
 const originalCreate=URL.createObjectURL,originalRevoke=URL.revokeObjectURL,originalTimeout=globalThis.setTimeout;
 let blob,link,release,released;const append=body.append.bind(body);body.append=value=>{link=value;append(value);};
 try{
  URL.createObjectURL=value=>{blob=value;return 'blob:test-report';};URL.revokeObjectURL=value=>{released=value;};globalThis.setTimeout=callback=>{release=callback;return 0;};
  profile.start();profile.sample(.1,[1,2,3,4,5],12,120,5,3,0,0,2,'fixture',true);profile.finish();assert.equal(download.hidden,false);
  download.onclick();assert.equal(blob.type,'application/json;charset=utf-8');assert.equal(await blob.text(),panel.children[2].value);
  assert.equal(link.href,'blob:test-report');assert.match(link.download,/^belle-isle-ride-profile-.*\.json$/);assert.doesNotMatch(link.download,/:/);assert.equal(link.clicked,true);assert.equal(body.children.length,0);
  assert.equal(released,undefined);release();assert.equal(released,'blob:test-report');profile.start();assert.equal(download.hidden,true);
 }finally{URL.createObjectURL=originalCreate;URL.revokeObjectURL=originalRevoke;globalThis.setTimeout=originalTimeout;}
});

test('manual diagnostics reset on capture start, explicit callback breaks and capture stop',()=>{
 let resets=0;const {profile,panel}=fixture(true,()=>({quality:'smooth'}),{resetRenderDiagnostics:()=>resets++});
 const nature={renderPasses:1,selectionCpuMs:1,captureCpuMs:.5,cullCpuMs:.2,selectionRefreshes:1,captureCalls:4,farPoolViewCalls:4,farSourceInstancesAcrossViews:10,farSubmittedInstancesAcrossViews:5,compactions:4,captureAttributeMarks:2,captureBytesMarked:100,compactionAttributeMarks:2,compactionBytesMarked:50,invalidObservations:0};
 profile.start();assert.equal(resets,1);profile.sample(.1,[1,2,3,180,5],12,120,5,3,0,0,2,'before',true,nature);profile.breakFrameAssociation();assert.equal(resets,2);profile.sample(.4,[1,2,3,30,5],12,120,5,3,1,0,2,'after',true,nature);profile.finish();assert.equal(resets,3);
 let report=JSON.parse(panel.children[2].value);assert.equal(report.version,6);assert.equal(report.slowFrames[0].previousEligibleCallback,null);assert.equal(report.renderDiagnostics.profiledCallbacks,2);
 profile.start();profile.sample(.4,[1,2,3,20,5],12,120,5,3,1,0,2,'new capture',true,nature);profile.finish();report=JSON.parse(panel.children[2].value);assert.equal(resets,5);assert.equal(report.frames,1);assert.equal(report.slowFrames[0].previousEligibleCallback,null);
});

test('submission hook coverage is snapshotted at both capture boundaries',()=>{
 const coverage={installed:true,status:'partial',hooks:[{name:'bufferData',status:'installed'}],notes:['CPU only']};
 const {profile,panel}=fixture(true,()=>({quality:'smooth'}),{submissionCoverage:()=>coverage});
 profile.start();coverage.status='disposed';coverage.hooks[0].status='failed';
 profile.sample(.1,[1,2,3,4,5],12,120,5,3,0,0,2,'fixture',true);profile.finish();
 const report=JSON.parse(panel.children[2].value);
 assert.equal(report.version,6);assert.equal(report.submissionInstrumentation.atStart.status,'partial');
 assert.equal(report.submissionInstrumentation.atStart.hooks[0].status,'installed');
 assert.equal(report.submissionInstrumentation.atFinish.status,'disposed');assert.equal(report.submissionInstrumentation.atFinish.hooks[0].status,'failed');
 assert.match(report.submissionInstrumentation.note,/not GPU execution timings/);
 assert.equal(report.frames,1);assert.equal(report.activeSeconds,.1);
});

test('shared validation capture resets once, retains completed observations across pause and visibility breaks, and freezes the finished report',()=>{
 const gate={active:false};let clock=0,starts=0;const probe=new SharedGeometryValidationProbe(gate,()=>clock++),originalStart=probe.startCapture.bind(probe);
 probe.startCapture=()=>{starts++;originalStart();};
 const {profile,panel,events}=fixture(true,()=>({quality:'smooth',sharedGeometryBuffers:{validationDiagnostics:probe.read()}}),{sharedValidation:probe,resetRenderDiagnostics:()=>{gate.active=false;}});
 function draw(phase){gate.active=true;const token=probe.beginAttempt({},phase);assert.ok(token);probe.validate(token,()=>{probe.range(token,'first',()=>({start:0,count:6}));return null;});probe.range(token,'second',()=>({start:0,count:6}));probe.finishAttempt(token,false);}
 profile.start();assert.equal(starts,1);draw('color');profile.sample(.1,[1,2,3,4,5],12,120,5,3,0,0,2,'before',true);
 profile.breakFrameAssociation();assert.equal(gate.active,false);assert.equal(probe.read().color.attempts,1);assert.equal(starts,1);
 draw('shadow');document.hidden=true;events.get('visibilitychange')();assert.equal(gate.active,false);assert.equal(probe.read().shadow.attempts,1);assert.equal(starts,1);
 document.hidden=false;events.get('visibilitychange')();draw('color');profile.sample(.4,[1,2,3,20,5],12,120,5,3,1,0,2,'after',true);profile.finish();
 const saved=panel.children[2].value,report=JSON.parse(saved),receipt=report.sharedGeometryValidation;
 assert.equal(report.version,6);assert.equal(report.frames,2);assert.equal(report.activeSeconds,.5);assert.equal(report.visibilityInterruptions,1);
 assert.equal(receipt.running,false);assert.equal(receipt.complete,true);assert.equal(receipt.color.attempts,2);assert.equal(receipt.shadow.attempts,1);assert.equal(starts,1);
 assert.deepEqual(receipt,report.settings.sharedGeometryBuffers.validationDiagnostics);
 assert.equal(report.settingsAtStart.sharedGeometryBuffers.validationDiagnostics.color.attempts,0);
 assert.equal(report.slowFrames[0].previousEligibleCallback,undefined);assert.equal(gate.active,false);
 gate.active=true;assert.equal(probe.beginAttempt({},'color'),null);
 profile.start();assert.equal(starts,2);assert.equal(probe.read().color.attempts,0);draw('shadow');assert.equal(panel.children[2].value,saved);profile.finish();
 const next=JSON.parse(panel.children[2].value);assert.equal(next.frames,0);assert.equal(next.sharedGeometryValidation.color.attempts,0);assert.equal(next.sharedGeometryValidation.shadow.attempts,1);
 assert.equal(receipt.color.attempts,2);assert.equal(JSON.parse(saved).frames,2);
});

test('ordinary profiles omit the shared validation receipt and an unavailable observer cannot hide original samples',()=>{
 const ordinary=fixture();ordinary.profile.start();ordinary.profile.sample(.1,[1,2,3,4,5],12,120,5,3,0,0,2,'ordinary',true);ordinary.profile.finish();
 assert.equal(JSON.parse(ordinary.panel.children[2].value).sharedGeometryValidation,undefined);
 const probe=new SharedGeometryValidationProbe({active:true},()=>0);probe.stopCapture=()=>{throw new Error('observer stop failure');};
 const {profile,panel}=fixture(true,()=>({quality:'smooth'}),{sharedValidation:probe});profile.start();profile.sample(.1,[1,2,3,4,5],12,120,5,3,0,0,2,'observed',true);profile.finish();
 const report=JSON.parse(panel.children[2].value);assert.equal(report.frames,1);assert.equal(report.activeSeconds,.1);assert.deepEqual(report.sharedGeometryValidation,{status:'unavailable',complete:false});
 assert.equal(probe.read().observerErrors,1);
});

test('ordinary Settings exposes a native recording entry without constructing or sampling a recorder',()=>{
 let buildReads=0;const f=launcherFixture({context:{build:()=>{buildReads++;return {status:'pending'};}}});
 assert.equal(f.launcher.tagName,'section');assert.equal(f.launcher.parentElement,f.settings);
 assert.deepEqual(f.settings.children,[f.close,f.heading,f.launcher,f.graphics]);
 assert.equal(f.launcher.querySelector('h3').textContent,'Ride profile');assert.ok(f.launcher.querySelector('p').textContent.trim());
 assert.equal(f.button.tagName,'button');assert.equal(f.button.type,'button');assert.equal(f.button.textContent,'Start ride recording');assert.equal(f.button.style.minHeight,'44px');assert.equal(f.button.disabled,false);
 assert.deepEqual(f.counts,{created:0,started:0,settingsRead:0});assert.equal(buildReads,0);assert.equal(f.profile,undefined);assert.equal(f.listeners.length,0);
 assert.equal(f.createdElements.some(element=>['details','textarea'].includes(element.tagName)),false);assert.equal(f.body.children.length,0);
 for(const element of [f.launcher,...f.launcher.children])assert.doesNotMatch(element.style.cssText??'',/position\s*:\s*fixed|z-index|animation|transition|scroll-behavior\s*:\s*smooth/);
});

test('the first launcher click starts once, replaces its place in Settings and focuses the revealed summary without scrolling',()=>{
 let f;f=launcherFixture({beforeCreate:()=>assert.equal(f.button.disabled,true)});const oldHandler=f.button.onclick;
 f.button.click();const panel=f.settings.querySelector('#ride-profile'),summary=panel.children[0];
 assert.equal(f.counts.created,1);assert.equal(f.counts.started,1);assert.equal(f.profile.enabled,true);assert.equal(f.settings.open,true);
 assert.equal(f.launcher.parentElement,null);assert.equal(f.settings.contains(f.launcher),false);assert.deepEqual(f.settings.children,[f.close,f.heading,panel,f.graphics]);
 assert.equal(panel.parentElement,f.settings);assert.equal(panel.open,true);assert.equal(document.activeElement,summary);assert.deepEqual(summary.focusOptions,{preventScroll:true});
 assert.equal(panel.children[1].textContent,'Stop and show report');assert.equal(f.button.disabled,true);
 const listeners=f.listeners.length;oldHandler();oldHandler();f.button.click();
 assert.equal(f.counts.created,1);assert.equal(f.counts.started,1);assert.equal(f.listeners.length,listeners);
 assert.equal(f.settings.children.filter(child=>child.id==='ride-profile').length,1);assert.equal(f.body.children.length,0);
});

test('a launcher capture keeps stop, JSON download and a fresh second capture in the same Settings panel',async()=>{
 const f=launcherFixture({context:{build:()=>({status:'pending'})}}),oldHandler=f.button.onclick;f.button.click();
 const panel=f.settings.querySelector('#ride-profile'),capture=panel.children[1],output=panel.children[2],download=panel.children[3];
 f.profile.sample(.1,[1,2,3,4,5],12,120,5,3,0,0,2,'Bridge',true);capture.click();
 const report=JSON.parse(output.value);assert.equal(f.profile.enabled,false);assert.equal(panel.open,true);assert.equal(report.frames,1);assert.equal(report.activeSeconds,.1);
 assert.deepEqual(report.settingsAtStart,{quality:'high',cap:60});assert.deepEqual(report.settings,report.settingsAtStart);
 assert.deepEqual(report.buildAtStart,{status:'pending'});assert.deepEqual(report.build,{status:'pending'});
 assert.equal(report.renderDiagnostics,undefined);assert.equal(report.loopDiagnostics,undefined);assert.equal(report.sharedGeometryValidation,undefined);
 assert.equal(report.submissionInstrumentation.atStart,null);assert.equal(report.submissionInstrumentation.atFinish,null);
 assert.equal(output.hidden,false);assert.equal(download.hidden,false);assert.equal(f.settings.contains(output),true);assert.equal(f.settings.contains(download),true);
 const originalCreate=URL.createObjectURL,originalRevoke=URL.revokeObjectURL,originalTimeout=globalThis.setTimeout;
 let blob,link,release,released;const append=f.body.append.bind(f.body);f.body.append=value=>{link=value;append(value);};
 try{
  URL.createObjectURL=value=>{blob=value;return 'blob:launcher-report';};URL.revokeObjectURL=value=>{released=value;};globalThis.setTimeout=callback=>{release=callback;return 0;};
  download.click();assert.equal(await blob.text(),output.value);assert.equal(blob.type,'application/json;charset=utf-8');
  assert.equal(link.clicked,true);assert.match(link.download,/^belle-isle-ride-profile-.*\.json$/);assert.equal(f.body.children.length,0);
  assert.equal(panel.parentElement,f.settings);assert.deepEqual(f.settings.children,[f.close,f.heading,panel,f.graphics]);release();assert.equal(released,'blob:launcher-report');
 }finally{URL.createObjectURL=originalCreate;URL.revokeObjectURL=originalRevoke;globalThis.setTimeout=originalTimeout;}
 oldHandler();assert.equal(f.profile.enabled,false);assert.equal(f.counts.created,1);assert.equal(f.counts.started,1);
 capture.click();assert.equal(f.profile.enabled,true);assert.equal(download.hidden,true);assert.equal(output.hidden,true);
 f.profile.sample(.2,[1,2,3,4,5],10,100,5,3,1,0,2,'Second ride',true);capture.click();
 const second=JSON.parse(output.value);assert.equal(second.frames,1);assert.equal(second.activeSeconds,.2);assert.equal(f.counts.created,1);assert.equal(f.counts.started,2);
 assert.equal(panel.parentElement,f.settings);assert.equal(f.body.children.length,0);
});

test('the launcher appends safely when Settings has no heading and replaces that same position on activation',()=>{
 const f=launcherFixture({hasHeading:false});assert.deepEqual(f.settings.children,[f.close,f.graphics,f.launcher]);
 f.button.click();const panel=f.settings.querySelector('#ride-profile');assert.deepEqual(f.settings.children,[f.close,f.graphics,panel]);assert.equal(panel.open,true);assert.equal(f.counts.created,1);
});

test('a missing Settings host creates no recorder, listener or playfield launcher',()=>{
 const f=launcherFixture({hasSettings:false});assert.equal(f.launcher,undefined);assert.equal(f.profile,undefined);assert.deepEqual(f.counts,{created:0,started:0,settingsRead:0});
 assert.equal(f.listeners.length,0);assert.equal(f.body.children.length,0);assert.deepEqual(f.settings.children,[f.close,f.heading,f.graphics]);
});

test('the eager query-mode constructor preserves the historical panel order, capture label and trusted local stop',()=>{
 const originalLocation=Object.getOwnPropertyDescriptor(globalThis,'location');
 Object.defineProperty(globalThis,'location',{configurable:true,value:{hostname:'127.0.0.1',search:'?profile=1'}});
 try{
  const {profile,panel,settings,events}=fixture();assert.equal(profile.enabled,false);assert.deepEqual(settings.children,[panel]);assert.equal(panel.id,'ride-profile');
  assert.deepEqual(panel.children.map(child=>child.tagName),['summary','button','textarea','button']);assert.equal(panel.children[1].textContent,'Start 10-minute capture');assert.equal(panel.children[3].textContent,'Download JSON report');
  panel.children[1].click();assert.equal(profile.enabled,true);assert.equal(panel.open,false);profile.sample(.1,[1,2,3,4,5],12,120,5,3,0,0,2,'Query ride',true);
  events.get('keyup')({isTrusted:true,code:'KeyW'});assert.equal(profile.enabled,false);assert.equal(panel.children[1].textContent,'Start 10-minute capture');
  const report=JSON.parse(panel.children[2].value);assert.equal(report.frames,1);assert.equal(report.stopReason,'trusted-W-keyup');assert.equal(settings.querySelector('#ride-profile-launcher'),null);
 }finally{if(originalLocation)Object.defineProperty(globalThis,'location',originalLocation);else delete globalThis.location;}
});
