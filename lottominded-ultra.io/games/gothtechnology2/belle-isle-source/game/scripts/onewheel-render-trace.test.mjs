import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {gitBlob,ORIGINAL_HARNESS_BLOB} from './sustained-trace-contract.mjs';
import {readLane,traceUrl,installOneWheelNavigation,evidenceVerdict,preservedExitCode} from './onewheel-render-trace.mjs';

const env={BELLE_PROFILE_DEVICE:'desktop',BELLE_PROFILE_MODE:'diagnostic',BELLE_PROFILE_SECONDS:'90'};
const launchOptions={channel:'chrome',headless:false,args:['--enable-gpu','--use-gl=angle','--use-angle=metal']};
const pageOptions={viewport:{width:1440,height:900},deviceScaleFactor:1,isMobile:false,hasTouch:false,reducedMotion:'reduce'};
const modeUrl=mode=>'http://127.0.0.1:54321/?profile=1&'+(mode==='diagnostic'?'perfProbe=1':'locationPerf=1');

test('protected driver remains byte-exact; no threshold or vehicle changes',()=>{
 assert.equal(gitBlob(readFileSync(resolve(import.meta.dirname,'sustained-ride-profile.mjs'))),ORIGINAL_HARNESS_BLOB);
});
test('only explicit native desktop, 90s, full or reduced lanes',()=>{
 assert.equal(readLane(env,'darwin'),'diagnostic');
 assert.equal(readLane({...env,BELLE_PROFILE_MODE:'full'},'darwin'),'full');
 for(const [patch,platform] of [[{},'linux'],[{BELLE_PROFILE_DEVICE:'phone'},'darwin'],
  [{BELLE_PROFILE_MODE:'jetson'},'darwin'],[{BELLE_PROFILE_MODE:undefined},'darwin'],[{BELLE_PROFILE_SECONDS:'30'},'darwin']])
  assert.throws(()=>readLane({...env,...patch},platform));
});
test('exact local URL, no other host, query, path, vehicle, protocol, or mode',()=>{
 for(const mode of ['full','diagnostic'])assert.equal(traceUrl(modeUrl(mode),mode),modeUrl(mode)+'&renderTrace=1');
 for(const value of ['https://127.0.0.1:54321/?profile=1&perfProbe=1','http://localhost:54321/?profile=1&perfProbe=1',
  'http://192.168.1.1:54321/?profile=1&perfProbe=1','http://127.0.0.1/?profile=1&perfProbe=1',
  'http://user@127.0.0.1:54321/?profile=1&perfProbe=1','http://127.0.0.1:54321/foo?profile=1&perfProbe=1',
  'http://127.0.0.1:54321/?perfProbe=1&profile=1',modeUrl('full'),modeUrl('diagnostic')+'#view',
  modeUrl('diagnostic')+'&vehicle=jetson',modeUrl('diagnostic')+'&renderTrace=1'])
  assert.throws(()=>traceUrl(value,'diagnostic'));
});
function fake({redirect=false}={}){
 const calls=[];
 let url;
 const page={async goto(...args){assert.equal(this,page);calls.push(['goto',...args]);url=redirect?'https://example.invalid/':args[0];return {url:()=>url,status:()=>200};},url:()=>url};
 const probe={name:'native probe'},gps={...page,name:'later GPS'};
 let pages=0;
 const browser={async newPage(...args){assert.equal(this,browser);calls.push(['newPage',...args]);return [probe,page,gps][pages++];}};
 const chromium={async launch(...args){assert.equal(this,chromium);calls.push(['launch',...args]);return browser;}};
 return {chromium,browser,page,probe,gps,calls};
}
for(const mode of ['full','diagnostic'])test(mode+' trace changes only first exact ride navigation and restores original methods',async()=>{
 const f=fake(),evidence={},launch=f.chromium.launch,newPage=f.browser.newPage,goto=f.page.goto;
 installOneWheelNavigation(f.chromium,mode,evidence);
 const browser=await f.chromium.launch(launchOptions);
 assert.equal(f.chromium.launch,launch);
 assert.equal(await browser.newPage(),f.probe);
 assert.equal(await browser.newPage(pageOptions),f.page);
 assert.equal(browser.newPage,newPage);
 const result=await f.page.goto(modeUrl(mode),{waitUntil:'domcontentloaded'});
 assert.equal(result.url(),modeUrl(mode)+'&renderTrace=1');
 assert.equal(f.page.goto,goto);
 assert.equal(await browser.newPage({unmodified:'later GPS lane'}),f.gps);
 assert.deepEqual(f.calls,[['launch',launchOptions],['newPage'],['newPage',pageOptions],
  ['goto',modeUrl(mode)+'&renderTrace=1',{waitUntil:'domcontentloaded'}],['newPage',{unmodified:'later GPS lane'}]]);
 assert.deepEqual(evidence,{nativeLaunch:true,desktopPage:true,requestedUrl:modeUrl(mode),effectiveUrl:modeUrl(mode)+'&renderTrace=1',
  actualUrl:modeUrl(mode)+'&renderTrace=1',responseUrl:modeUrl(mode)+'&renderTrace=1',responseStatus:200});
});
test('reject software, wrong page and non-loopback before native calls; fail on redirect',async()=>{
 let f=fake(),e={};installOneWheelNavigation(f.chromium,'full',e);
 await assert.rejects(()=>f.chromium.launch({...launchOptions,args:['--use-angle=swiftshader-webgl']}));
 assert.equal(f.calls.length,0);
 f=fake();e={};installOneWheelNavigation(f.chromium,'diagnostic',e);
 let b=await f.chromium.launch(launchOptions);await b.newPage();
 await assert.rejects(()=>b.newPage({...pageOptions,isMobile:true}));assert.equal(f.calls.length,2);
 f=fake();e={};installOneWheelNavigation(f.chromium,'full',e);
 b=await f.chromium.launch(launchOptions);await b.newPage();let p=await b.newPage(pageOptions);
 await assert.rejects(()=>p.goto('https://example.invalid/?profile=1&locationPerf=1',{waitUntil:'domcontentloaded'}));
 assert.equal(f.calls.length,3);
 f=fake({redirect:true});e={};installOneWheelNavigation(f.chromium,'full',e);
 b=await f.chromium.launch(launchOptions);await b.newPage();p=await b.newPage(pageOptions);
 await assert.rejects(()=>p.goto(modeUrl('full'),{waitUntil:'domcontentloaded'}));
});
const hookNames=['renderer.renderBufferDirect','scene.updateMatrixWorld',
 ...['bufferData','bufferSubData','texImage2D','texSubImage2D','texImage3D','texSubImage3D',
 'compressedTexImage2D','compressedTexSubImage2D','compressedTexImage3D','compressedTexSubImage3D',
 'texStorage2D','texStorage3D','copyTexImage2D','copyTexSubImage2D','copyTexSubImage3D','generateMipmap',
 'compileShader','linkProgram','getProgramParameter','getShaderParameter','getProgramInfoLog','getShaderInfoLog',
 'getUniformLocation','getAttribLocation','getActiveUniform','getActiveAttrib','getUniformBlockIndex',
 'getActiveUniformBlockParameter','getUniformIndices','getActiveUniforms','useProgram',
 'drawArrays','drawElements','drawRangeElements','drawArraysInstanced','drawElementsInstanced'].map(x=>'gl.'+x)];
function fixture(mode='diagnostic'){
 const url=modeUrl(mode)+'&renderTrace=1';
 const settings={vehicle:'onewheel',quality:'high',effectiveQuality:'high',cap:60,pixelRatio:1,adaptiveScale:1,
  diagnosticReduction:mode==='diagnostic',world:{performanceDiagnostic:mode==='diagnostic',wildlifePreview:{enabled:mode==='full'},livingIslandPreview:{enabled:mode==='full'}}};
 const coverage={installed:true,status:'complete',context:'available',hooks:hookNames.map(name=>({name,status:'installed'}))};
 const operations=Object.fromEntries(['matrix','directDraw','bufferData','bufferSubData','textureUpload',
  'programCompile','programLink','programStatus','programUse','draw'].map(name=>[name,{calls:['directDraw','draw'].includes(name)?1:0,cpuMs:1,maxCallCpuMs:1,maxFrameCpuMs:1,outsideDirectCalls:0,outsideDirectCpuMs:0,maxOutsideDirectFrameCpuMs:0}]));
 return {mode,source:{head:'source',variant:mode==='full'?'detroit-river-opt-in':'default'},navigation:{nativeLaunch:true,desktopPage:true,requestedUrl:modeUrl(mode),effectiveUrl:url,actualUrl:url,responseUrl:url,responseStatus:200},
  report:{sourceHead:'source',device:'desktop',mode,requestedSeconds:90,viewport:{width:1440,height:900},
   renderBackend:'angle-metal',probeRenderer:'ANGLE Metal native',actualGpu:{renderer:'ANGLE Metal native'},rendererFallback:null,
   input:{keydowns:200,keyups:1,heartbeatError:null},browserSchedulerProbe:{observationWindow:{transitions:[{event:'first-w-keydown',atMs:500},{event:'w-keyup',atMs:90500}]}},
   errors:[],failedRequests:[],passed:false,frameQualityAccepted:false,releasePerformanceVerified:false,
   profile:{viewport:[1440,900,1],settingsAtStart:structuredClone(settings),settings,stopReason:'trusted-W-keyup',
    frames:2500,movingSeconds:85,distanceMetres:1243,metrics:{frameMs:{p95:98.1}},
    submissionInstrumentation:{atStart:structuredClone(coverage),atFinish:coverage},submissionDiagnostics:{profiledCallbacks:2500,invalidDiagnosticSamples:0,operations},
    slowFrames:[{frameMs:361,previousEligibleCallback:{submission:{operations}}},{frameMs:300,previousEligibleCallback:null}]}}};
}
test('successful evidence collection never converts a protected failed gate into acceptance',()=>{
 for(const mode of ['diagnostic','full']){
  const verdict=evidenceVerdict(fixture(mode));
  assert.equal(verdict.instrumentationComplete,true);
  assert.equal(verdict.releasePerformanceVerified,false);
  assert.equal(verdict.retainedStalls,2);
  assert.equal(verdict.retainedStallsWithoutPrecedingSubmission,1);
  assert.equal(verdict.retainedStallAttributionComplete,false);
 }
});
test('original nonzero status is preserved, and missing/mismatched evidence cannot return success',()=>{
 assert.equal(preservedExitCode(1,true,false),1);
 assert.equal(preservedExitCode(2,true,true),2);
 assert.equal(preservedExitCode(null,true,true),1);
 assert.equal(preservedExitCode(0,false,true),1);
 assert.equal(preservedExitCode(0,true,false),1);
 assert.equal(preservedExitCode(0,true,true),0);
});
test('missing, mismatched, partial, and non-native evidence cannot claim complete instrumentation',()=>{
 const mutations=[
  data=>{data.navigation.effectiveUrl=modeUrl('diagnostic');},
  data=>{data.report.sourceHead='other';},
  data=>{data.source.variant='detroit-river-opt-in';},
  data=>{data.report.profile.settings.world.wildlifePreview.enabled=true;},
  data=>{data.report.actualGpu.renderer='ANGLE Metal SwiftShader';},
  data=>{data.report.profile.settings.vehicle='jetson';},
  data=>{data.report.profile.settingsAtStart.quality='smooth';},
  data=>{data.report.profile.settings.world.performanceDiagnostic=false;},
  data=>{data.report.profile.stopReason='manual-stop';},
  data=>{data.report.input.heartbeatError='lost';},
  data=>{data.report.browserSchedulerProbe.observationWindow.transitions[1].atMs=2000;},
  data=>{data.report.profile.submissionInstrumentation.atStart=null;},
  data=>{data.report.profile.submissionInstrumentation.atFinish.hooks[0].status='failed';},
  data=>{data.report.profile.submissionDiagnostics.operations.draw.calls=0;},
  data=>{delete data.report.profile.submissionDiagnostics.operations.textureUpload;},
  data=>{data.report.profile.submissionDiagnostics.profiledCallbacks=2499;},
  data=>{data.report.profile.submissionDiagnostics.invalidDiagnosticSamples=1;},
  data=>{data.report.errors=['WebGL context lost'];}
 ];
 for(const mutate of mutations){
  const data=fixture();mutate(data);const verdict=evidenceVerdict(data);
  assert.equal(verdict.instrumentationComplete,false,mutate.toString());
  assert.equal(verdict.releasePerformanceVerified,false);
 }
});
