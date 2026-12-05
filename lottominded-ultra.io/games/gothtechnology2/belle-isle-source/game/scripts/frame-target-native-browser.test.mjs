import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {PassThrough} from 'node:stream';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import test from 'node:test';
import {connectFrameTargetContext,launchFrameTargetNativeBrowser} from './frame-target-native-browser.mjs';

const desktop={viewport:{width:1440,height:900},phone:false},phone={viewport:{width:390,height:844},phone:true};
const endpoint='ws://127.0.0.1:43210/devtools/browser/test-browser';
function fixture(){
 const calls=[],pages=[],sessions=[];
 const makePage=()=>{const page={
  async setViewportSize(value){calls.push(['viewport',page,value]);},
  async emulateMedia(value){calls.push(['media',page,value]);}
 };pages.push(page);return page;};
 const first=makePage();
 const context={pages:()=>pages,
  async newPage(){calls.push(['newPage']);return makePage();},
  async newCDPSession(page){const session={
   async send(method,value){assert(['Emulation.setDeviceMetricsOverride','Emulation.setTouchEmulationEnabled'].includes(method),'Unexpected browser override: '+method);calls.push([method,page,value]);},
   async detach(){throw Error('Detaching would remove native metrics');}
  };sessions.push(session);return session;}
 };
 let closed=0;
 const browser={contexts:()=>[context],async close(){closed++;},async newContext(){throw Error('A new context re-enables focus emulation');}};
 const chromium={async connectOverCDP(url,options){calls.push(['connect',url,options]);return browser;},async launch(){throw Error('Ordinary launch enables focus emulation');}};
 return {calls,pages,sessions,first,context,browser,chromium,closed:()=>closed};
}
function processFixture(f,onSpawn){
 const child=new EventEmitter(),signals=[],removed=[],launches=[];
 Object.assign(child,{pid:12345,exitCode:null,signalCode:null,stderr:new PassThrough(),kill(signal){signals.push(signal);child.signalCode=signal;queueMicrotask(()=>child.emit('exit',null,signal));return true;}});
 const io={platform:'darwin',async access(){},async mkdtemp(){return '/tmp/belle-frame-target-test-profile';},
  async rm(path,options){removed.push([path,options]);},
  spawn(path,args,options){launches.push({path,args,options});queueMicrotask(()=>onSpawn?.(child));return child;}
 };
 return {...f,child,signals,removed,launches,io};
}

test('default-context connection omits focus capture and preserves desktop settings for every tab',async()=>{
 const f=fixture(),connected=await connectFrameTargetContext(f.chromium,endpoint,desktop);
 assert.equal(connected.context,f.context);assert.equal(connected.page,f.first);assert.equal(f.pages.length,1);
 assert.deepEqual(f.calls[0],['connect',endpoint,{noDefaults:true,timeout:30000}]);
 const other=await connected.newPage();assert.notEqual(other,f.first);assert.equal(f.pages.length,2);
 for(const page of f.pages){
  assert.deepEqual(f.calls.find(row=>row[0]==='viewport'&&row[1]===page)[2],desktop.viewport);
  assert.deepEqual(f.calls.find(row=>row[0]==='Emulation.setDeviceMetricsOverride'&&row[1]===page)[2],{
   ...desktop.viewport,deviceScaleFactor:1,mobile:false,screenWidth:1440,screenHeight:900,screenOrientation:{angle:0,type:'landscapePrimary'}});
  assert.deepEqual(f.calls.find(row=>row[0]==='Emulation.setTouchEmulationEnabled'&&row[1]===page)[2],{enabled:false});
  assert.deepEqual(f.calls.find(row=>row[0]==='media'&&row[1]===page)[2],{colorScheme:'light',reducedMotion:'no-preference',forcedColors:'none',contrast:'no-preference'});
 }
 assert.equal(f.closed(),0);assert.equal(f.sessions.length,2);
});

test('phone retains native mobile metrics, touch and reduced motion without a new context',async()=>{
 const f=fixture();await connectFrameTargetContext(f.chromium,endpoint,phone);
 assert.deepEqual(f.calls.find(row=>row[0]==='Emulation.setDeviceMetricsOverride')[2],{
  ...phone.viewport,deviceScaleFactor:1,mobile:true,screenWidth:390,screenHeight:844,screenOrientation:{angle:0,type:'portraitPrimary'}});
 assert.deepEqual(f.calls.find(row=>row[0]==='Emulation.setTouchEmulationEnabled')[2],{enabled:true});
 assert.equal(f.calls.find(row=>row[0]==='media')[2].reducedMotion,'reduce');
});

test('missing or ambiguous default context fails closed instead of making a context',async()=>{
 for(const contexts of [[],[{},{}]]){
  const f=fixture();f.browser.contexts=()=>contexts;
  await assert.rejects(connectFrameTargetContext(f.chromium,endpoint,desktop),/isolated Chrome default context/);
  assert.equal(f.closed(),1);assert.equal(f.calls.length,1);
 }
});

test('device override rejection aborts setup and disconnects instead of silently changing the device',async()=>{
 const f=fixture();f.context.newCDPSession=async()=>({async send(){throw Error('Device override rejected');}});
 await assert.rejects(connectFrameTargetContext(f.chromium,endpoint,phone),/Device override rejected/);
 assert.equal(f.closed(),1);
});

test('raw Chrome has an isolated profile, native Metal and public default-context attach; close is idempotent',async()=>{
 const f=processFixture(fixture(),child=>{
  child.stderr.write('Chrome startup\nDevTools listening on ws://127.0.0.1:43210/devtools/');
  child.stderr.write('browser/test-browser\n');
 }),receipt={};
 const connected=await launchFrameTargetNativeBrowser(f.chromium,desktop,receipt,f.io);
 assert.equal(f.launches.length,1);
 const {path,args,options}=f.launches[0];assert.equal(path,'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome');
 for(const flag of ['--enable-gpu','--use-gl=angle','--use-angle=metal','--remote-debugging-address=127.0.0.1','--remote-debugging-port=0','--user-data-dir=/tmp/belle-frame-target-test-profile'])assert(args.includes(flag));
 assert(!args.some(arg=>/headless|swiftshader|disable.*background|focus-emulation/i.test(arg)));
 assert.deepEqual(options,{stdio:['ignore','ignore','pipe']});assert.equal(f.calls[0][1],endpoint);
 assert.equal(receipt.noDefaults,true);assert.equal(receipt.isolatedProfile,true);
 await connected.close();await connected.close();
 assert.equal(f.closed(),1);assert.deepEqual(f.signals,['SIGTERM']);assert.equal(f.removed.length,1);
 assert.deepEqual(receipt.exit,{code:null,signal:'SIGTERM'});assert.match(receipt.stderr,/Chrome startup/);
});

test('startup exit retains native diagnostics and removes the unused profile',async()=>{
 const f=processFixture(fixture(),child=>{child.stderr.write('Native launch failure\n');child.exitCode=1;child.emit('exit',1,null);}),receipt={};
 await assert.rejects(launchFrameTargetNativeBrowser(f.chromium,desktop,receipt,f.io),/Chrome exited before CDP/);
 assert.match(receipt.failure,/Chrome exited before CDP/);assert.match(receipt.stderr,/Native launch failure/);
 assert.equal(f.calls.length,0);assert.equal(f.removed.length,1);assert.deepEqual(f.signals,[]);
});

test('profile removal waits for the owned Chrome exit and enables bounded transient-error retries',async()=>{
 const f=processFixture(fixture(),child=>child.stderr.write('DevTools listening on '+endpoint+'\n')),receipt={};
 f.child.kill=signal=>{f.signals.push(signal);return true;};
 f.io.rm=async(path,options)=>{
  assert.deepEqual(receipt.exit,{code:null,signal:'SIGTERM'});
  assert.deepEqual(options,{recursive:true,force:true,maxRetries:5,retryDelay:100});
  f.removed.push(path);
 };
 const connected=await launchFrameTargetNativeBrowser(f.chromium,phone,receipt,f.io),closing=connected.close();
 await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(f.signals,['SIGTERM']);assert.equal(f.removed.length,0);
 f.child.signalCode='SIGTERM';f.child.emit('exit',null,'SIGTERM');
 await closing;assert.deepEqual(f.removed,['/tmp/belle-frame-target-test-profile']);
});

test('exhausted profile removal remains a failure across repeated close calls',async()=>{
 const f=processFixture(fixture(),child=>child.stderr.write('DevTools listening on '+endpoint+'\n')),receipt={};
 const failure=Object.assign(Error('Profile directory remained nonempty'),{code:'ENOTEMPTY'});let removals=0;
 f.io.rm=async()=>{removals++;throw failure;};
 const connected=await launchFrameTargetNativeBrowser(f.chromium,phone,receipt,f.io);
 await assert.rejects(connected.close(),error=>error===failure);
 await assert.rejects(connected.close(),error=>error===failure);
 assert.equal(removals,1);assert.equal(f.closed(),1);assert.deepEqual(f.signals,['SIGTERM']);
});

test('connection failure terminates only the spawned Chrome and preserves the original error',async()=>{
 const f=processFixture(fixture(),child=>child.stderr.write('DevTools listening on '+endpoint+'\n')),receipt={};
 f.chromium.connectOverCDP=async()=>{throw Error('CDP rejected connection');};
 await assert.rejects(launchFrameTargetNativeBrowser(f.chromium,desktop,receipt,f.io),/CDP rejected connection/);
 assert.match(receipt.failure,/CDP rejected connection/);assert.deepEqual(f.signals,['SIGTERM']);assert.equal(f.removed.length,1);
});

test('spawn failure cleans the new profile and never attempts a fallback browser',async()=>{
 const f=processFixture(fixture()),receipt={};f.io.spawn=()=>{throw Error('Chrome cannot start');};
 await assert.rejects(launchFrameTargetNativeBrowser(f.chromium,desktop,receipt,f.io),/Chrome cannot start/);
 assert.equal(f.removed.length,1);assert.equal(f.calls.length,0);assert.match(receipt.failure,/Chrome cannot start/);
});

test('cleanup failure cannot replace the original startup exception',async()=>{
 const f=processFixture(fixture()),receipt={},original=Error('Original startup fault');
 f.io.spawn=()=>{throw original;};f.io.rm=async()=>{throw Error('Profile removal failed');};
 await assert.rejects(launchFrameTargetNativeBrowser(f.chromium,desktop,receipt,f.io),error=>error===original);
 assert.match(receipt.failure,/Original startup fault/);assert.match(receipt.cleanupFailure,/Profile removal failed/);
});

test('stderr preserves a bounded byte tail and reports omitted bytes explicitly',async()=>{
 const output=Buffer.from('é'.repeat(20000)+'\nDevTools listening on '+endpoint+'\n');
 const f=processFixture(fixture(),child=>child.stderr.write(output)),receipt={};
 const connected=await launchFrameTargetNativeBrowser(f.chromium,desktop,receipt,f.io);
 assert.equal(receipt.stderrBytes,output.length);assert.equal(receipt.stderrTailBytes,32768);
 assert.equal(receipt.stderrTruncated,true);assert.equal(receipt.stderr,output.subarray(-32768).toString('utf8'));
 await connected.close();
});

test('non-Mac environments cannot qualify this native lifecycle lane',async()=>{
 const f=processFixture(fixture());f.io.platform='linux';
 await assert.rejects(launchFrameTargetNativeBrowser(f.chromium,desktop,{},f.io),/requires headed Chrome on macOS/);
 assert.equal(f.launches.length,0);assert.equal(f.removed.length,0);assert.equal(f.calls.length,0);
});

test('actual driver retains the 15-second hidden AND unfocused gate and records a failed observation',async()=>{
 const source=await readFile(new URL('./frame-target-browser.mjs',import.meta.url),'utf8');
 const body=source.slice(source.indexOf('async function foregroundRoundTrip('),source.indexOf('\ntry{\n await mkdir(output'));
 const state={hidden:false,focused:false},events=[],camera={scene:'wintergarden',lastInteriorFrame:123,position:[0,1.63,15]},calls=[];
 const other={async goto(){},async bringToFront(){},async close(){calls.push('closed');}};
 const page={async evaluate(fn,arg){return fn(arg);},async bringToFront(){calls.push('returned');},
  async waitForFunction(fn,arg,options){
   assert.deepEqual(JSON.parse(JSON.stringify(options)),{polling:50,timeout:15000});
   for(const [hidden,focused,expected] of [[false,false,false],[true,true,false],[false,true,false],[true,false,true]]){
    Object.assign(state,{hidden,focused});assert.equal(fn(),expected);
   }
   Object.assign(state,{hidden:false,focused:false});throw Error('Native hide observation timed out');
  }
 };
 const run=runInNewContext(body+'\nforegroundRoundTrip',{
  page,nativeBrowser:{async newPage(){return other;}},window:{__belleFrameTargetEvidence:{read:()=>({events})}},
  document:{get hidden(){return state.hidden;},hasFocus:()=>state.focused},
  snapshot:async()=>({...state,camera}),bounded:promise=>promise,
 });
 const evidence={events:[]};await assert.rejects(run(evidence),/Native hide observation timed out/);
 assert.deepEqual(evidence.failureState,{hidden:false,focused:false,camera});assert.deepEqual(evidence.events,[]);
 assert.match(evidence.failure,/Native hide observation timed out/);assert.deepEqual(calls,['closed','returned']);
});
