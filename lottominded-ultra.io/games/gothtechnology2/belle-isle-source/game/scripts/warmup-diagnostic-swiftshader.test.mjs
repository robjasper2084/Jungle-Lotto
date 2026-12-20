/** Contract tests only. The original driver is byte-identical; Playwright and game are deliberate VM-free fakes. No game or GPU evidence. */
import assert from 'node:assert/strict';
import test from 'node:test';
import {execFileSync,spawnSync} from 'node:child_process';
import {copyFile,mkdir,mkdtemp,readFile,readdir,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {resolve,dirname} from 'node:path';
import {digest} from './warmup-diagnostic-source.mjs';
const gamePath='lottominded-ultra.io/games/gothtechnology2/belle-isle-source/game';
const rootPath='lottominded-ultra.io/games/gothtechnology2';
const driverPath=rootPath+'/greater-detroit-graphics/scripts/captureVisualEvidence.mjs';
const workflowPath='.github/workflows/gds-real-capture.yml';
const originalRoot=resolve(import.meta.dirname,'../../../../../..');
const transforms=['src/belle/rideShadowWarmup.ts','src/belle/main.ts','src/belle/landmarkPrograms.ts','src/belle/startupWork.ts','src/belle/detroitAssets.ts'];
const scripts=['warmup-diagnostic-source.mjs','warmup-diagnostic-probe.js','warmup-diagnostic-swiftshader-runner.mjs','warmup-diagnostic-swiftshader-preload.cjs'];
const driverSha256='4bdf5c0e37520dc244f43bad8719c3086b115c777a208c8255a0553a0dde8d38';
const workflowSha256='0b80712a8d95e51f83cc637ecb1eb06f1021e3b6c0bd273878e5019d8758cdb9';
const create=async(path,bytes)=>{await mkdir(dirname(path),{recursive:true});await writeFile(path,bytes);};
const json=async path=>JSON.parse(await readFile(path,'utf8'));
const git=(root,...args)=>execFileSync('git',['-C',root,...args],{encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
const commit=async root=>{
 git(root,'init','-q');git(root,'add','.');
 git(root,'-c','user.name=Fixture','-c','user.email=fixture@example.invalid','commit','-qm','Synthetic fixture');
 return git(root,'rev-parse','HEAD');
};
// Deliberately fake Playwright implements only operations the protected driver
// invokes. Logs test forwarding, order, arguments, receiver, injected script
// before page creation, and the pure-JS read after each original case.
const playwrightFixture=`
'use strict';
const fs=require('fs'),assert=require('assert/strict'),path=require('path');
const log=(name,...args)=>fs.appendFileSync(process.env.FAKE_GDS_LOG,JSON.stringify([name,...args])+'\\n');
const mode=process.env.FAKE_GDS_MODE;
let ordinal=0;
const chromium={async launch(options){
 assert.equal(this,chromium);log('launch',options);
 const browser={version(){log('version');return 'fixture-browser';},async close(){assert.equal(this,browser);log('browser.close');},async newContext(options){
  assert.equal(this,browser);const index=ordinal++;log('newContext',index,options);
  let page,observed=false,url='about:blank';const handlers={};
  const context={async addInitScript(options){assert.equal(this,context);log('inject',index,path.basename(options.path));assert.equal(page,undefined);observed=true;
    if(mode==='init-error')throw Error('fixture init failure');},
   pages(){log('inspect-pages',index);return page?[page]:[];},
   async newPage(){assert.equal(this,context);log('newPage',index);
    const locator=(selector,qualifier=null)=>({filter(opts){log('filter',index,selector,opts);return locator(selector,opts);},
     async click(options){log('click',index,selector,qualifier,options);},
     async screenshot(options){log('screenshot',index,selector,{...options,path:path.basename(options.path)});
      assert.ok(options.path.endsWith('.png'));fs.writeFileSync(options.path,Buffer.alloc(13001,index+1));}});
    page={on(event,handler){log('on',index,event);handlers[event]=handler;},locator,
     getByRole(role,options){log('getByRole',index,role,options);return locator('role:'+role,options);},
     async goto(target,options){url=target;log('goto',index,target.replace(/127\\.0\\.0\\.1:\\d+/,'127.0.0.1:PORT'),options);},
     url(){log('inspect-url',index);return url;},
     async waitForFunction(fn,arg,options){const source=String(fn);log('waitForFunction',index,source,arg,options);
      if(mode==='timeout'&&index===0&&source.includes('#ridehud'))throw Error('fixture original 90000 ms wait timed out');
      if(index===0&&((mode==='target-timeout'&&source.includes('#ridehud'))||(mode==='wrong-stage'&&options.timeout===180000))){
       handlers.console({type:()=> 'error',text:()=> 'BELLE_WARMUP_TIMEOUT '+JSON.stringify({passCount:0,failedBatch:{phase:'before-depth'}})});
       throw Error('page.waitForFunction: Timeout '+options.timeout+'ms exceeded.');
      }},
     async waitForTimeout(ms){log('waitForTimeout',index,ms);},
     async evaluate(fn,arg){const source=String(fn);
      if(source.includes('__belleWarmupProbe')){log('read-probe',index);if(!observed||mode==='bad-probe'||mode==='init-error')throw Error('fixture observer absent');
       assert.ok(!source.includes('getContext('));assert.ok(!source.includes('backendAfterCapture'));
       return {probe:{diagnosticOnly:true,releaseAcceptance:false,active:false,errors:[],records:[{outcome:mode==='timeout'&&index===0?'failed':'complete'}],cameraPreparations:mode==='target-timeout'&&index===0?[{outcome:'complete'}]:[]},welcomeState:'ready',rideHudHidden:mode==='timeout'&&index===0};}
      log('evaluate',index,arg);
      return {camera:{position:[0,1,2],direction:[0,1,0],fovDegrees:60},canvas:{width:1280,height:800},time:null,ready:'ready'};
     }};
    return page;
   },async close(){assert.equal(this,context);log('context.close',index);}
  };return context;
 }};return browser;
}};module.exports={chromium};
`;
async function setup(t){
 const tmp=await mkdtemp(resolve(tmpdir(),'belle-swiftshader-contract-'));
 t.after(()=>rm(tmp,{recursive:true,force:true}));
 const author=resolve(tmp,'author'),source=resolve(tmp,'source'),authorScripts=resolve(author,gamePath,'scripts'),sourceGame=resolve(source,gamePath);
 for(const file of scripts)await create(resolve(authorScripts,file),await readFile(resolve(import.meta.dirname,file)));
 const authorHead=await commit(author);
 const originalDriver=await readFile(resolve(originalRoot,driverPath)),originalWorkflow=await readFile(resolve(originalRoot,workflowPath));
 assert.equal(digest(originalDriver),driverSha256);assert.equal(digest(originalWorkflow),workflowSha256);
 await create(resolve(source,driverPath),originalDriver);
 await create(resolve(source,workflowPath),originalWorkflow);
 await create(resolve(source,rootPath,'package.json'),'{"type":"module"}');
 const files=[];
 for(const path of transforms){
  const original='// synthetic original '+path+'\n',transformed='// synthetic observation '+path+'\n';
  await create(resolve(sourceGame,path),original);
  files.push({path,originalSha256:digest(original),transformedSha256:digest(transformed)});
 }
 const sourceHead=await commit(source);
 for(const file of files)await writeFile(resolve(sourceGame,file.path),'// synthetic observation '+file.path+'\n');
 const index='<html>contract fixture only</html>',app='// no game here';
 const dist=resolve(sourceGame,'dist');
 await create(resolve(dist,'index.html'),index);await create(resolve(dist,'assets/test.js'),app);
 const provenance={diagnosticOnly:true,releaseAcceptance:false,sourceHead,authoringHead:authorHead,files,
  invariant:{fenceWindowMs:3000,forceBridge:false,qualityOverride:false,additionalGpuCommandsDuringCapture:false},
  probeSha256:digest(await readFile(resolve(authorScripts,'warmup-diagnostic-probe.js'))),
  build:{indexSha256:digest(index),scripts:[{path:'assets/test.js',sha256:digest(app)}]}};
 const marker=resolve(dist,'warmup-diagnostic-source.json');
 await create(marker,JSON.stringify(provenance));
 await create(resolve(source,rootPath,'node_modules/playwright/package.json'),'{"main":"index.cjs"}');
 await create(resolve(source,rootPath,'node_modules/playwright/index.cjs'),playwrightFixture);
 const driver=resolve(source,driverPath),runner=resolve(authorScripts,'warmup-diagnostic-swiftshader-runner.mjs');
 const run=(script,args,env)=>spawnSync(process.execPath,[script,...args],{cwd:tmp,encoding:'utf8',env:{...process.env,NODE_OPTIONS:'',NODE_PATH:'',...env},timeout:30000,maxBuffer:2*1024*1024});
 const logs=async path=>(await readFile(path,'utf8')).trim().split('\n').map(line=>JSON.parse(line));
 return {tmp,author,source,sourceGame,authorScripts,sourceHead,driver,runner,marker,provenance,run,logs};
}
const observerEvents=new Set(['inject','inspect-pages','inspect-url','read-probe']);
for(const mode of ['timeout','success'])test('original GDS driver forwarding and strict status: '+mode,async t=>{
 const f=await setup(t),baselineLog=resolve(f.tmp,'baseline.log'),baselineOut=resolve(f.tmp,'baseline');
 const untouched=f.run(f.driver,[],{FAKE_GDS_LOG:baselineLog,FAKE_GDS_MODE:mode,GDS_GAME:'belle',GDS_CANDIDATE_SHA:f.sourceHead,GDS_CAPTURE_OUTPUT:baselineOut});
 assert.equal(untouched.status,mode==='timeout'?1:0,untouched.stderr+untouched.stdout);
 const probeLog=resolve(f.tmp,'observed.log');
 const observed=f.run(f.runner,[f.source,f.sourceHead],{FAKE_GDS_LOG:probeLog,FAKE_GDS_MODE:mode});
 assert.equal(observed.status,untouched.status,observed.stderr+observed.stdout);
 const events=await f.logs(probeLog),baselineEvents=await f.logs(baselineLog);
 assert.deepEqual(events.filter(event=>!observerEvents.has(event[0])),baselineEvents);
 for(let index=0;index<2;index++){
  const step=name=>events.findIndex(event=>event[0]===name&&event[1]===index);
  assert.ok(step('newContext')<step('inject')&&step('inject')<step('newPage'));
  assert.ok(step('goto')<step('read-probe')&&step('read-probe')<step('context.close'));
  if(mode==='timeout'&&index===0)assert.equal(step('screenshot'),-1);
  else assert.ok(step('screenshot')<step('read-probe'));
 }
 const wrapper=JSON.parse(observed.stdout.trim().split('\n').at(-1));
 const report=await json(resolve(wrapper.output,'diagnostic.json'));
 assert.equal(report.diagnosticOnly,true);assert.equal(report.releaseAcceptance,false);
 assert.equal(report.observationComplete,true);assert.equal(report.targetBeforeDepthFailureReproduced,false);assert.equal(report.originalDriverExit.code,untouched.status);
 assert.deepEqual(await json(resolve(wrapper.output,'original-driver/report.json')),await json(resolve(baselineOut,'report.json')));
 assert.equal(report.probeReceipts.length,2);
 assert.equal(digest(await readFile(f.driver)),driverSha256);
});
for(const mode of ['bad-probe','init-error'])test('invalid diagnostic observation cannot promote a raw driver pass: '+mode,async t=>{
 const f=await setup(t),observed=f.run(f.runner,[f.source,f.sourceHead],{FAKE_GDS_LOG:resolve(f.tmp,'observed.log'),FAKE_GDS_MODE:mode});
 assert.equal(observed.status,2,observed.stderr+observed.stdout);
 const wrapper=JSON.parse(observed.stdout.trim().split('\n').at(-1));
 const report=await json(resolve(wrapper.output,'diagnostic.json'));
 assert.equal(report.originalDriverExit.code,0);assert.equal(report.originalDriverReport.passed,true);
 assert.equal(report.releaseAcceptance,false);assert.equal(report.observationComplete,false);
 assert.ok(report.errors.length>0);
});
for(const corruption of ['wrong-head','driver','workflow','index','bundle','extra-script','source','probe','deadline','authoring-head'])test('manual driver refuses unsealed or changed provenance: '+corruption,async t=>{
 const f=await setup(t);let expected=f.sourceHead;
 if(corruption==='wrong-head')expected='a'.repeat(40);
 if(corruption==='driver')await writeFile(f.driver,'throw Error("changed")');
 if(corruption==='workflow')await writeFile(resolve(f.source,workflowPath),'changed');
 if(corruption==='index')await writeFile(resolve(f.sourceGame,'dist/index.html'),'changed');
 if(corruption==='bundle')await writeFile(resolve(f.sourceGame,'dist/assets/test.js'),'changed');
 if(corruption==='extra-script')await writeFile(resolve(f.sourceGame,'dist/assets/unsealed.js'),'changed');
 if(corruption==='source')await writeFile(resolve(f.sourceGame,transforms[0]),'changed');
 if(corruption==='probe')await writeFile(resolve(f.authorScripts,'warmup-diagnostic-probe.js'),'changed');
 if(corruption==='deadline'){f.provenance.invariant.fenceWindowMs=3001;await writeFile(f.marker,JSON.stringify(f.provenance));}
 if(corruption==='authoring-head'){f.provenance.authoringHead='a'.repeat(40);await writeFile(f.marker,JSON.stringify(f.provenance));}
 const observed=f.run(f.runner,[f.source,expected],{FAKE_GDS_LOG:resolve(f.tmp,'observed.log'),FAKE_GDS_MODE:'success'});
 assert.notEqual(observed.status,0);assert.match(observed.stderr,/Diagnostic provenance/);
 await assert.rejects(readFile(resolve(f.tmp,'observed.log')),error=>error.code==='ENOENT');
});

test('standalone preload refuses an unsealed, non-diagnostic invocation before driver launch',async t=>{
 const f=await setup(t),log=resolve(f.tmp,'observed.log');
 const result=spawnSync(process.execPath,['--require',resolve(f.authorScripts,'warmup-diagnostic-swiftshader-preload.cjs'),f.driver],
  {env:{...process.env,NODE_OPTIONS:'',NODE_PATH:'',BELLE_GDS_DIAGNOSTIC_MODE:'',FAKE_GDS_LOG:log,GDS_GAME:'belle'},encoding:'utf8',timeout:10000});
 assert.notEqual(result.status,0);assert.match(result.stderr,/Refusing non-diagnostic preload/);
 await assert.rejects(readFile(log),error=>error.code==='ENOENT');
});

for(const mode of ['target-timeout','wrong-stage'])test('target stage classification is not inferred from other failures: '+mode,async t=>{
 const f=await setup(t),observed=f.run(f.runner,[f.source,f.sourceHead],{FAKE_GDS_LOG:resolve(f.tmp,'observed.log'),FAKE_GDS_MODE:mode});
 assert.equal(observed.status,1,observed.stderr+observed.stdout);
 const wrapper=JSON.parse(observed.stdout.trim().split('\n').at(-1));
 const report=await json(resolve(wrapper.output,'diagnostic.json'));
 assert.equal(report.observationComplete,true);assert.equal(report.targetBeforeDepthFailureReproduced,mode==='target-timeout');
 assert.equal(report.originalDriverExit.code,1);assert.equal(report.releaseAcceptance,false);
});
