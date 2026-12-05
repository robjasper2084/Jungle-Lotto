import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync,spawn} from 'node:child_process';
import {mkdtemp,readFile,readdir,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {startFrameTargetChrome,launchFrameTargetNativeBrowser,assertFrameTargetEnvironment,parseFrameTargetProcessGroup,stopFrameTargetProcessGroup} from './frame-target-native-browser.mjs';

const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function until(check,message){
 const end=Date.now()+4000;
 while(Date.now()<end){if(await check())return;await delay(20);}
 assert.fail(message);
}
function running(pid){try{process.kill(pid,0);return true;}catch(error){if(error.code==='ESRCH')return false;throw error;}}
function live(pid){
 const listing=execFileSync('/bin/ps',['-A','-o','pid=,stat='],{encoding:'utf8',timeout:1000});
 const row=listing.trim().split(/\r?\n/).map(line=>line.trim().split(/\s+/)).find(fields=>Number(fields[0])===pid);
 return !!row&&!/^Z[+<>AELNSsVWXl]*$/.test(row[1]);
}
function liveGroup(pgid){
 const listing=execFileSync('/bin/ps',['-A','-o','pid=,ppid=,pgid=,uid=,stat='],{encoding:'utf8',timeout:1000,maxBuffer:1024*1024});
 return parseFrameTargetProcessGroup(listing,pgid).members.some(row=>!/^Z[+<>AELNSsVWXl]*$/.test(row.state));
}
async function fixture(mode,run){
 const root=await mkdtemp(join(tmpdir(),'frame-native-lifecycle-test-'));
 const executablePath=join(root,'child.cjs'),record=join(root,'child.json');
 await writeFile(join(root,'keep.txt'),'unrelated profile-root file');
 // This real executable exercises ownership, deadlines and signals only. It is
 // deliberately not a browser and supplies no rendering or focus evidence.
 await writeFile(executablePath,[
  '#!/usr/bin/env node',
  "const fs=require('node:fs'),path=require('node:path');",
  "const profile=process.argv.find(x=>x.startsWith('--user-data-dir=')).split('=').slice(1).join('=');",
  'fs.writeFileSync('+JSON.stringify(record)+',JSON.stringify({pid:process.pid,args:process.argv.slice(2),profile}));',
  mode==='exit'?"console.error('fixture startup failure');process.exit(23);":'',
  mode==='stubborn'?"process.on('SIGTERM',()=>{});":'',
  mode==='descendant'?[
   "const descendant=require('node:child_process').spawn(process.execPath,['-e',"+
    JSON.stringify("process.on('SIGTERM',()=>{});require('node:fs').writeFileSync(process.argv[1],'ready');setInterval(()=>{},1000);")+','+JSON.stringify(record+'.ready')+"],{stdio:'ignore'});",
   'fs.writeFileSync('+JSON.stringify(record)+',JSON.stringify({pid:process.pid,args:process.argv.slice(2),profile,descendant:descendant.pid}));',
   'const ready=setInterval(()=>{if(fs.existsSync('+JSON.stringify(record+'.ready')+")){clearInterval(ready);fs.writeFileSync(path.join(profile,'DevToolsActivePort'),'32123\\n/devtools/browser/lifecycle-fixture\\n');}},10);"
  ].join('\n'):'',
  ['timeout','descendant'].includes(mode)?'':"fs.writeFileSync(path.join(profile,'DevToolsActivePort'),'32123\\n/devtools/browser/lifecycle-fixture\\n');",
  mode==='later-exit'?'setTimeout(()=>process.exit(0),500);':'',
  'setInterval(()=>{},1000);'
 ].join('\n'),{mode:0o700});
 const options={executablePath,profileRoot:root,startupTimeoutMs:2000};
 const readRecord=async()=>JSON.parse(await readFile(record,'utf8'));
 const clean=async()=>{
  assert.deepEqual((await readdir(root)).filter(name=>name.startsWith('belle-frame-target-chrome-')),[],'owned temporary profile leaked');
  assert.equal(await readFile(join(root,'keep.txt'),'utf8'),'unrelated profile-root file');
  const child=await readRecord().catch(error=>{if(error.code==='ENOENT')return null;throw error;});
  if(child)await until(()=>!running(child.pid),'owned child process leaked');
  if(child?.descendant)await until(()=>!live(child.descendant),'owned descendant process remained live');
 };
 try{await run({root,record,options,readRecord,clean});}
 finally{
  const child=await readRecord().catch(()=>null);
  if(child&&liveGroup(child.pid)){
   try{process.kill(-child.pid,'SIGKILL');}
   catch(error){if(error.code!=='ESRCH'&&(error.code!=='EPERM'||liveGroup(child.pid)))throw error;}
   await until(()=>!liveGroup(child.pid),'test fixture could not stop its owned group');
  }
  await rm(root,{recursive:true,force:true});
 }
}

test('owned Chrome lifecycle uses loopback debugging, isolated profile and idempotent real-process cleanup',async()=>fixture('ready',async({options,readRecord,clean})=>{
 const owned=await startFrameTargetChrome(options);
 try{
  const child=await readRecord();assert.equal(owned.pid,child.pid);assert(running(child.pid));
  assert.equal(owned.endpoint,'http://127.0.0.1:32123');assert.equal(owned.profile,child.profile);
  for(const flag of ['--remote-debugging-address=127.0.0.1','--remote-debugging-port=0','--enable-gpu','--use-gl=angle','--use-angle=metal'])assert(child.args.includes(flag));
  assert(child.args.includes('--user-data-dir='+owned.profile));assert(!child.args.some(arg=>arg.startsWith('--headless')));
 }finally{await Promise.all([owned.close(),owned.close()]);}
 await clean();
}));

test('failed executable and early child exit remove only the owned profile',async()=>fixture('exit',async({options,clean})=>{
 await assert.rejects(startFrameTargetChrome({...options,executablePath:options.executablePath+'-missing'}),/ENOENT/);
 await clean();
 await assert.rejects(startFrameTargetChrome(options),/23.*fixture startup failure/s);
 await clean();
}));

test('startup deadline terminates a real waiting process and removes its profile',async()=>fixture('timeout',async({options,clean})=>{
 await assert.rejects(startFrameTargetChrome({...options,startupTimeoutMs:200}),/startup exceeded 200 ms/);
 await clean();
 await assert.rejects(startFrameTargetChrome({...options,startupTimeoutMs:30001}),/at most 30 seconds/);
}));

test('slow initial inventory does not consume signal grace or shrink later census budgets',async()=>fixture('stubborn',async({options,clean})=>{
 const records=[],budgets=[];
 const owned=await startFrameTargetChrome({...options,record:(stage,row)=>records.push({stage,...row}),
  inspectProcessGroup:async(pgid,timeout)=>{
   budgets.push(timeout);if(budgets.length===1)await delay(750);
   return parseFrameTargetProcessGroup(execFileSync('/bin/ps',['-A','-o','pid=,ppid=,pgid=,uid=,stat='],
    {encoding:'utf8',timeout,maxBuffer:1024*1024}),pgid);
  }});
 await owned.close();await clean();
 assert(budgets.length>2);assert(budgets.every(timeout=>timeout===1000),'a census inherited the remaining shutdown grace');
 const term=records.find(row=>row.stage==='process-group-signal'&&row.signal==='SIGTERM');
 const kill=records.find(row=>row.stage==='process-group-signal'&&row.signal==='SIGKILL');
 assert(term.sent&&kill.sent);assert(kill.atMs-term.atMs>=1000,'initial inventory consumed the TERM grace');
 const grace=records.find(row=>row.stage==='process-group-grace'&&row.signal==='SIGTERM');
 assert(grace.startedAtMs>=term.atMs);assert.equal(grace.durationMs,1000);
 assert(Math.abs(grace.deadlineAtMs-grace.startedAtMs-grace.durationMs)<1e-6);
 const first=records.find(row=>row.stage==='process-group-observation');
 assert(first.census.elapsedMs>=700);assert.equal(first.census.timeoutMs,1000);assert.equal(first.census.completed,true);
}));

test('leader exit does not hide a live descendant and cleanup preserves another detached group',async()=>fixture('descendant',async(first)=>fixture('ready',async(other)=>{
 const observations=[],sentry=await startFrameTargetChrome(other.options);
 try{
  const owned=await startFrameTargetChrome({...first.options,record:(stage,row)=>observations.push({stage,...row})});
  const child=await first.readRecord();assert(live(child.descendant));
  await owned.close();await first.clean();
  assert(observations.some(row=>row.stage==='process-group-observation'&&row.leaderExited&&row.members.some(member=>member.pid===child.descendant&&!/^Z[+<>AELNSsVWXl]*$/.test(member.state))),'fixture did not exercise the leader/descendant exit race');
  assert(observations.some(row=>row.stage==='process-group-signal'&&row.signal==='SIGKILL'&&row.sent));
  assert(observations.some(row=>row.stage==='process-group-stopped'&&row.leaderExited));
  assert(running(sentry.pid),'unrelated detached process was signaled');
  assert.match(await readFile(join(sentry.profile,'DevToolsActivePort'),'utf8'),/lifecycle-fixture/);
 }finally{await sentry.close();}
 await other.clean();
})));

test('process inventory parses macOS/Linux states and rejects empty, partial or ambiguous listings',()=>{
 const snapshot=parseFrameTargetProcessGroup(' 41 1 41 501 Z+\n 42 1 41 501 SE\n 60 1 60 501 S\n',41);
 assert.equal(snapshot.leader.state,'Z+');assert.deepEqual(snapshot.members.map(row=>row.pid),[41,42]);
 for(const output of ['', '41 1 41 501', '41 1 unknown 501 S', '41 1 41 501 S\n41 1 41 501 Z', '41 1 41 501 S\ntruncated']){
  assert.throws(()=>parseFrameTargetProcessGroup(output,41));
 }
});

// These syscall-return fixtures exercise cleanup policy only, not native Chrome.
const groupMember=(state='S',uid=501)=>({pid:42,ppid:1,pgid:41,uid,state});
test('a confirmed exited leader and zombie-only group need no further signal',async()=>{
 const records=[];
 await stopFrameTargetProcessGroup({pid:41,uid:501,leaderExited:()=>true,
  inspect:async()=>({leader:null,members:[groupMember('Z+')] }),
  signal:()=>assert.fail('a dead-only group was signaled'),record:(stage,row)=>records.push({stage,...row})});
 assert.equal(records.at(-1).stage,'process-group-stopped');
});

test('same-UID leader PID reuse is rejected, while a stale pre-exit snapshot is refreshed',async()=>{
 const leader={pid:41,ppid:1,pgid:41,uid:501,state:'S'},replacement={leader,members:[leader]};
 await assert.rejects(stopFrameTargetProcessGroup({pid:41,uid:501,leaderExited:()=>true,inspect:async()=>replacement,
  signal:()=>assert.fail('a replacement process was signaled')}),/reused the exited Chrome leader PID/);
 let exited=false,reads=0;const records=[];
 await stopFrameTargetProcessGroup({pid:41,uid:501,leaderExited:()=>exited,
  inspect:async()=>{reads++;if(reads===1){exited=true;return replacement;}return {leader:null,members:[]};},
  signal:()=>assert.fail('a stale process identity was signaled'),record:(stage,row)=>records.push({stage,...row})});
 assert.equal(reads,2);assert(records.some(row=>row.stage==='process-group-stale-observation'));
 assert.equal(records.at(-1).stage,'process-group-stopped');
});

test('SIGKILL EPERM stays in evidence and resolves only after verified terminal inventory',async()=>{
 const records=[],denied=Object.assign(Error('kill EPERM'),{code:'EPERM',errno:-1,syscall:'kill'});let killed=false;
 await stopFrameTargetProcessGroup({pid:41,uid:501,leaderExited:()=>true,
  inspect:async()=>({leader:null,members:[groupMember(killed?'Z':'S')]}),
  signal:(pid,name)=>{assert.equal(pid,41);if(name==='SIGKILL'){killed=true;throw denied;}},
  record:(stage,row)=>records.push({stage,...row})});
 assert(killed);const attempted=records.find(row=>row.stage==='process-group-signal'&&row.signal==='SIGKILL');
 assert.equal(attempted.failure.code,'EPERM');assert.equal(attempted.failure.syscall,'kill');
 assert.equal(records.at(-1).reconciledSignalErrors[0].code,'EPERM');
});

test('live denied, unknown-state, unreadable and foreign-owner groups fail closed',async()=>{
 const denied=Object.assign(Error('kill EPERM'),{code:'EPERM'});
 await assert.rejects(stopFrameTargetProcessGroup({pid:41,uid:501,leaderExited:()=>true,
  inspect:async()=>({leader:null,members:[groupMember('Zunknown')]}),signal:()=>{throw denied;}}),error=>{
  assert(error instanceof AggregateError);assert(error.errors.includes(denied));return true;
 });
 for(const inspect of [
  async()=>{throw Error('unreadable process inventory');},
  async()=>({leader:null,members:[groupMember('S',0)]})
 ]){
  await assert.rejects(stopFrameTargetProcessGroup({pid:41,uid:501,leaderExited:()=>true,inspect,
   signal:()=>assert.fail('an unverified group was signaled')}),/unreadable|different UID/);
 }
});

test('failed inventory retains the profile and lets the harness exit without waiting on a live child',async()=>fixture('ready',async({root,options,readRecord})=>{
 const workerPath=join(root,'failed-cleanup-worker.mjs'),receipt=join(root,'failed-cleanup.json');
 await writeFile(workerPath,[
  'import {writeFile} from "node:fs/promises";',
  'import {startFrameTargetChrome} from '+JSON.stringify(new URL('./frame-target-native-browser.mjs',import.meta.url).href)+';',
  'const observations=[];',
  'const owned=await startFrameTargetChrome({...'+JSON.stringify(options)+',record:(stage,row)=>observations.push({stage,...row}),inspectProcessGroup:async()=>{throw Object.assign(Error("deliberately unreadable process inventory"),{signal:"SIGKILL",killed:true,cmd:"/bin/ps -A -o pid=,ppid=,pgid=,uid=,stat=",stdout:"",stderr:"fixture command termination"});}});',
  'try{await owned.close();throw Error("unexpected cleanup success");}catch(error){',
  'await writeFile('+JSON.stringify(receipt)+',JSON.stringify({profile:owned.profile,observations,message:error.message}));process.exitCode=1;}'
 ].join('\n'));
 const worker=spawn(process.execPath,[workerPath],{stdio:['ignore','ignore','pipe']});
 let stderr='';worker.stderr.on('data',data=>{stderr+=data;});
 const ended=new Promise((resolve,reject)=>{worker.once('error',reject);worker.once('exit',(code,signal)=>resolve({code,signal}));});
 try{
  await until(()=>worker.exitCode!==null||worker.signalCode!==null,'failed cleanup kept its harness alive: '+stderr);
  assert.deepEqual(await ended,{code:1,signal:null});
  const data=JSON.parse(await readFile(receipt,'utf8')),child=await readRecord();
  assert.equal(data.profile,child.profile);assert(running(child.pid),'unreadable inventory signaled an unverified process');
  assert.match(await readFile(join(child.profile,'DevToolsActivePort'),'utf8'),/lifecycle-fixture/);
  assert(data.observations.some(row=>row.stage==='process-profile-retained'&&row.verifiedStopped===false));
  assert(!data.observations.some(row=>row.stage==='process-profile-removed'));
  const failed=data.observations.find(row=>row.stage==='process-group-inventory-failure');
  assert.equal(failed.failure.signal,'SIGKILL');assert.equal(failed.failure.killed,true);
  assert.equal(failed.failure.cmd,'/bin/ps -A -o pid=,ppid=,pgid=,uid=,stat=');
  assert.equal(failed.failure.stdoutBytes,0);assert.equal(failed.failure.stderrBytes,27);
  assert.equal(failed.failure.stderrTail,'fixture command termination');
  assert.equal(failed.census.timeoutMs,1000);assert.equal(failed.census.maxBufferBytes,1024*1024);
  assert.equal(failed.census.completed,false);assert(Number.isFinite(failed.census.elapsedMs)&&failed.census.elapsedMs>=0);
 }finally{if(worker.exitCode===null&&worker.signalCode===null){worker.kill('SIGKILL');await ended;}}
}));

test('an unexpected browser-process exit automatically cleans its profile',async()=>fixture('later-exit',async({root,options,clean})=>{
 const owned=await startFrameTargetChrome(options);
 try{await until(async()=>!(await readdir(root)).some(name=>name.startsWith('belle-frame-target-chrome-')),'exited child retained its profile');}
 finally{await owned.close();}
 await clean();
}));

test('CDP connection rejection and deadline release the real owned process',async()=>fixture('ready',async({options,clean})=>{
 const viewport={width:1440,height:900};
 const refused={connectOverCDP:async(endpoint,config)=>{
  assert.equal(endpoint,'http://127.0.0.1:32123');assert.equal(config.noDefaults,true);assert(config.timeout>0&&config.timeout<=2000);
  throw Error('injected connection refusal');
 }};
 await assert.rejects(launchFrameTargetNativeBrowser(refused,{...options,viewport}),/injected connection refusal/);await clean();
 const neverConnects={connectOverCDP:()=>new Promise(()=>{})};
 await assert.rejects(launchFrameTargetNativeBrowser(neverConnects,{...options,viewport,startupTimeoutMs:1000}),/CDP connection exceeded the startup deadline/);await clean();
}));

test('harness SIGTERM cleans its owned browser before preserving the signal exit status',async()=>fixture('ready',async({root,options,clean})=>{
 const workerPath=join(root,'worker.mjs'),ready=join(root,'worker-ready');
 await writeFile(workerPath,[
  'import {writeFile} from "node:fs/promises";',
  'import {startFrameTargetChrome} from '+JSON.stringify(new URL('./frame-target-native-browser.mjs',import.meta.url).href)+';',
  'await startFrameTargetChrome('+JSON.stringify(options)+');',
  'await writeFile('+JSON.stringify(ready)+',"ready");'
 ].join('\n'));
 const worker=spawn(process.execPath,[workerPath],{stdio:['ignore','ignore','pipe']});
 let stderr='';worker.stderr.on('data',data=>{stderr+=data;});
 const ended=new Promise((resolve,reject)=>{worker.once('error',reject);worker.once('exit',(code,signal)=>resolve({code,signal}));});
 try{
  await until(async()=>readFile(ready,'utf8').then(()=>true,()=>false),'harness did not become ready: '+stderr);
  worker.kill('SIGTERM');assert.deepEqual(await ended,{code:143,signal:null});await clean();
 }finally{if(worker.exitCode===null&&worker.signalCode===null){worker.kill('SIGKILL');await ended;}}
}));

const desktop=()=>({viewport:{width:1440,height:900},screen:{width:1440,height:900},deviceScaleFactor:1,
 touch:false,coarsePointer:false,reducedMotion:false,lightColorScheme:true,forcedColors:false,moreContrast:false,outer:{width:1440,height:980},nativeWindow:{width:1440,height:980}});
const desktopRequest={viewport:{width:1440,height:900},phone:false,inset:{width:0,height:80}};
test('real observation contract preserves desktop and phone geometry, touch and accessibility preferences',()=>{
 assertFrameTargetEnvironment(desktop(),desktopRequest);
 assertFrameTargetEnvironment({viewport:{width:390,height:844},screen:{width:390,height:844},deviceScaleFactor:1,
  touch:true,coarsePointer:true,reducedMotion:true,lightColorScheme:true,forcedColors:false,moreContrast:false,outer:{width:390,height:844},nativeWindow:{width:390,height:924}},
 {viewport:{width:390,height:844},phone:true,inset:{width:0,height:80}});
});
test('configuration drift fails closed, including an OS-clamped headed window',()=>{
 for(const mutate of [value=>value.viewport.width=1439,value=>value.screen.height=901,value=>value.deviceScaleFactor=2,
  value=>value.touch=true,value=>value.coarsePointer=true,value=>value.reducedMotion=true,value=>value.lightColorScheme=false,
  value=>value.forcedColors=true,value=>value.moreContrast=true,value=>value.nativeWindow.height=979]){
  const value=desktop();mutate(value);assert.throws(()=>assertFrameTargetEnvironment(value,desktopRequest));
 }
});

// Plain protocol-return fixtures exercise evidence/error ownership only. They
// are not a browser, do not render, and supply no native focus or timing result.
function nonBrowserCdpFixture({height=980,disconnectError}={}){
 const {nativeWindow,...environment}=desktop();
 environment.availableScreen={width:1920,height:1080,left:0,top:25};
 const bounds={left:10,top:30,width:1440,height,windowState:'normal'};
 const noop=async()=>{};
 const page={url:()=> 'about:blank',evaluate:async()=>structuredClone(environment),
  setViewportSize:noop,emulateMedia:noop,setContent:noop,waitForFunction:noop};
 const session={send:async method=>method==='Browser.getWindowForTarget'?{windowId:7}:
  method==='Browser.getWindowBounds'?{bounds:structuredClone(bounds)}:{}};
 const context={pages:()=>[page],newCDPSession:async()=>session};
 const browser={contexts:()=>[context],version:()=> 'non-browser evidence fixture',close:async()=>{if(disconnectError)throw disconnectError;}};
 return {chromium:{connectOverCDP:async()=>browser},bounds,environment};
}

test('failed preflight retains raw observations and the original failure through cleanup AggregateError',async()=>fixture('ready',async({options,clean})=>{
 const observations=[],disconnectError=new Error('fixture disconnect failure');
 const fake=nonBrowserCdpFixture({height:979,disconnectError});
 await assert.rejects(launchFrameTargetNativeBrowser(fake.chromium,{...options,viewport:desktopRequest.viewport,observations}),error=>{
  assert(error instanceof AggregateError);
  assert.equal(error.errors[0].code,'ERR_ASSERTION');
  assert.match(error.errors[0].message,/smaller than the capture viewport/);
  assert(error.errors[1] instanceof AggregateError);assert.equal(error.errors[1].errors[0],disconnectError);
  return true;
 });
 // The same caller-owned trace can be serialized after launch never returns.
 const retained=JSON.parse(JSON.stringify(observations));
 const initial=retained.find(row=>row.stage==='preflight-initial');
 assert.deepEqual(initial.environment.viewport,{width:1440,height:900});
 assert.deepEqual(initial.environment.outer,{width:1440,height:980});
 assert.deepEqual(initial.environment.availableScreen,fake.environment.availableScreen);
 assert.deepEqual(initial.nativeWindow,fake.bounds);
 assert.deepEqual(initial.rawInsets,{width:0,height:80});
 assert.deepEqual(initial.requestedBounds,{width:1440,height:980});
 const failed=retained.find(row=>row.stage==='preflight');
 assert.equal(failed.environment.nativeWindow.height,979);assert.equal(failed.environment.nativeInsets.height,80);
 assert.match(failed.failure.message,/smaller than the capture viewport/);
 assert.match(retained.find(row=>row.stage==='launch-failure').failure.message,/smaller than the capture viewport/);
 assert.equal(retained.find(row=>row.stage==='cleanup-failure').failure.message,'fixture disconnect failure');
 await clean();
}));

test('later reload assertion retains its stage and raw dimensions while owned cleanup still completes',async()=>fixture('ready',async({options,clean})=>{
 const observations=[],fake=nonBrowserCdpFixture();
 const native=await launchFrameTargetNativeBrowser(fake.chromium,{...options,viewport:desktopRequest.viewport,observations});
 try{
  fake.bounds.height=970;
  await assert.rejects(native.observeEnvironment('reload'),/smaller than the capture viewport/);
  const failed=JSON.parse(JSON.stringify(observations)).find(row=>row.stage==='reload');
  assert.equal(failed.nativeWindow.height,970);assert.equal(failed.environment.nativeWindow.height,970);
  assert.match(failed.failure.message,/smaller than the capture viewport/);
  assert.equal(observations.find(row=>row.stage==='preflight').nativeWindow.height,980,'later failure overwrote initial evidence');
 }finally{await native.close();}
 await clean();
}));
