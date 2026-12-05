import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,readFile,readdir,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {startFrameTargetChrome,launchFrameTargetNativeBrowser,assertFrameTargetEnvironment} from './frame-target-native-browser.mjs';

const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function until(check,message){
 const end=Date.now()+4000;
 while(Date.now()<end){if(await check())return;await delay(20);}
 assert.fail(message);
}
function running(pid){try{process.kill(pid,0);return true;}catch(error){if(error.code==='ESRCH')return false;throw error;}}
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
  mode==='timeout'?'':"fs.writeFileSync(path.join(profile,'DevToolsActivePort'),'32123\\n/devtools/browser/lifecycle-fixture\\n');",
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
 };
 try{await run({root,record,options,readRecord,clean});}
 finally{
  const child=await readRecord().catch(()=>null);
  if(child)try{process.kill(-child.pid,'SIGKILL');}catch(error){if(error.code!=='ESRCH')throw error;}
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

test('cleanup escalates when the owned process ignores SIGTERM',async()=>fixture('stubborn',async({options,clean})=>{
 const owned=await startFrameTargetChrome(options);await owned.close();await clean();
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
