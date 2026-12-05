import assert from 'node:assert/strict';
import {test} from 'node:test';
import {crc32,deflateSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setImmediate} from 'node:timers/promises';
import {captureNativePng,writeNativePng,decodeNativePng,nativePngHeader,NativePngCaptureError,NATIVE_PNG_FAST_PARAMETERS,NATIVE_PNG_TIMEOUT_MS} from './wildlife-native-png.mjs';
import {nativePngPlan,evaluateNativePngProof,runNativePngProof,NATIVE_PNG_GAIN_RULE,NATIVE_PNG_PROOF_BUDGET_MS} from './wildlife-native-png-proof.mjs';

const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
function chunk(type,data=Buffer.alloc(0)){
 const out=Buffer.alloc(data.length+12);out.writeUInt32BE(data.length);out.write(type,4,'ascii');data.copy(out,8);out.writeUInt32BE(crc32(out.subarray(4,out.length-4)),out.length-4);return out;
}
function fixture({width=3,height=5,colorType=2,filters=[0,1,2,3,4],beforeData=[],rawOverride,compressedSuffix=Buffer.alloc(0)}={}){
 const channels=colorType===6?4:3,rows=Buffer.alloc(width*height*channels),rgba=Buffer.alloc(width*height*4),stride=width*channels;
 for(let i=0;i<width*height;i++){
  rows[i*channels]=(17+i*23)%256;rows[i*channels+1]=(31+i*53)%256;rows[i*channels+2]=(89+i*71)%256;
  if(channels===4)rows[i*channels+3]=(73+i*37)%256;
  rows.copy(rgba,i*4,i*channels,i*channels+3);rgba[i*4+3]=channels===4?rows[i*channels+3]:255;
 }
 const raw=Buffer.alloc((stride+1)*height),paeth=(a,b,c)=>{const p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c);return pa<=pb&&pa<=pc?a:pb<=pc?b:c;};
 for(let y=0;y<height;y++){
  const filter=filters[y%filters.length];raw[y*(stride+1)]=filter;
  for(let x=0;x<stride;x++){
   const from=y*stride+x,left=x>=channels?rows[from-channels]:0,up=y?rows[from-stride]:0,ul=y&&x>=channels?rows[from-stride-channels]:0;
   const prediction=filter===0?0:filter===1?left:filter===2?up:filter===3?Math.floor((left+up)/2):paeth(left,up,ul);
   raw[y*(stride+1)+1+x]=(rows[from]-prediction)&255;
  }
 }
 const ihdr=Buffer.alloc(13);ihdr.writeUInt32BE(width);ihdr.writeUInt32BE(height,4);ihdr[8]=8;ihdr[9]=colorType;
 const compressed=Buffer.concat([deflateSync(rawOverride??raw),compressedSuffix]),middle=Math.floor(compressed.length/2);
 const png=Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',ihdr),...beforeData,chunk('IDAT',compressed.subarray(0,middle)),chunk('IDAT',compressed.subarray(middle)),chunk('IEND')]);
 return {png,rgba,width,height,raw};
}

test('strict PNG decoder preserves every RGB/RGBA channel through all five row filters and split IDAT',()=>{
 for(const colorType of [2,6]){
  const source=fixture({colorType}),decoded=decodeNativePng(source.png,{width:3,height:5});
  assert.deepEqual(decoded.rgba,source.rgba);assert.equal(decoded.rgbaSha256,digest(source.rgba));assert.equal(decoded.pngSha256,digest(source.png));
 }
 const transparency=Buffer.alloc(6);transparency.writeUInt16BE(17);transparency.writeUInt16BE(31,2);transparency.writeUInt16BE(89,4);
 const source=fixture({beforeData:[chunk('tRNS',transparency)]});source.rgba[3]=0;
 assert.deepEqual(decodeNativePng(source.png).rgba,source.rgba);
});

test('proof decoder rejects corrupt, truncated, trailing, oversized, interlaced and color-interpreted PNGs',()=>{
 const source=fixture(),badCrc=Buffer.from(source.png);badCrc[badCrc.length-1]^=1;
 assert.throws(()=>decodeNativePng(badCrc),/CRC/);
 assert.throws(()=>decodeNativePng(source.png.subarray(0,-1)),/Truncated/);
 assert.throws(()=>decodeNativePng(Buffer.concat([source.png,Buffer.from([0])])),/IEND|trailing/);
 assert.throws(()=>decodeNativePng(fixture({compressedSuffix:Buffer.from([1,2,3])}).png),/Trailing.*zlib/);
 assert.throws(()=>decodeNativePng(fixture({rawOverride:Buffer.alloc(10000)}).png),/larger than|length|buffer|Buffer/i);
 assert.throws(()=>decodeNativePng(fixture({filters:[5]}).png),/filter/);
 for(const type of ['gAMA','iCCP','sRGB','cHRM','cICP','mDCV','cLLI','eXIf'])assert.throws(()=>decodeNativePng(fixture({beforeData:[chunk(type,Buffer.alloc(4))]}).png),/interpretation|orientation/);
 assert.throws(()=>decodeNativePng(fixture({beforeData:[chunk('acTL',Buffer.alloc(8))]}).png),/animated/);
 const header=Buffer.from(source.png.subarray(16,29));header[12]=1;
 const interlaced=Buffer.concat([source.png.subarray(0,8),chunk('IHDR',header),source.png.subarray(33)]);
 assert.throws(()=>decodeNativePng(interlaced),/interlace/);
 header[12]=0;header.writeUInt32BE(1000000,0);header.writeUInt32BE(1000000,4);
 assert.throws(()=>nativePngHeader(Buffer.concat([source.png.subarray(0,8),chunk('IHDR',header),source.png.subarray(33)])),/decoded bound/);
});

test('baseline acquisition uses the exact original Playwright defaults and returns original bytes without writing',async()=>{
 const source=fixture(),calls=[];
 const page={screenshot:async options=>{calls.push(options);return source.png;},context(){throw Error('Baseline must not attach CDP');},evaluate(){throw Error('No page mutation or inspection during acquisition');}};
 const result=await captureNativePng(page,{width:3,height:5});
 assert.deepEqual(calls,[{timeout:180000}]);assert.strictEqual(result.buffer,source.png);
 assert.equal(result.receipt.mode,'playwright');assert.equal(result.receipt.passed,true);assert.equal(result.receipt.hashDeferred,true);
 assert.equal(result.receipt.png.sha256,undefined);assert(result.receipt.acquisitionMs>=result.receipt.commandMs);assert.equal(result.receipt.timeoutMs,180000);
});

test('fast acquisition sends only the agreed CDP command, includes lifecycle work and makes no page changes',async()=>{
 const source=fixture(),calls=[];
 const session={async send(method,parameters){calls.push({method,parameters});return {data:source.png.toString('base64')};},async detach(){calls.push('detach');}};
 const page={context:()=>({async newCDPSession(target){assert.strictEqual(target,page);calls.push('attach');return session;}}),screenshot(){throw Error('No fallback screenshot');},evaluate(){throw Error('No DOM mutation');},setViewportSize(){throw Error('No resize');}};
 const {buffer,receipt}=await captureNativePng(page,{width:3,height:5,mode:'cdp-fast'});
 assert.deepEqual(buffer,source.png);assert.deepEqual(calls,['attach',{method:'Page.captureScreenshot',parameters:{format:'png',fromSurface:true,captureBeyondViewport:false,optimizeForSpeed:true}},'detach']);
 assert.deepEqual(receipt.cdpParameters,NATIVE_PNG_FAST_PARAMETERS);assert.equal(receipt.sessionDetached,true);assert.equal(receipt.mode,'cdp-fast');
 assert(receipt.acquisitionMs>=receipt.sessionSetupMs+receipt.commandMs+receipt.headerMs+receipt.sessionDetachMs);
});

test('live acquisition defers full inflate/CRC checks; static proof rejects malformed pixel data',async()=>{
 const source=fixture(),broken=Buffer.from(source.png);broken[45]^=1;
 const {buffer}=await captureNativePng({screenshot:async()=>broken},{width:3,height:5});
 assert.strictEqual(buffer,broken);assert.throws(()=>decodeNativePng(buffer),/CRC|Truncated/);
});

test('dimension and detach failures keep every acquired byte and failed receipt without retry',async()=>{
 const source=fixture();let calls=0;
 await assert.rejects(captureNativePng({screenshot:async()=>{calls++;return source.png;}},{width:4,height:5}),error=>{
  assert(error instanceof NativePngCaptureError);assert.strictEqual(error.buffer,source.png);assert.equal(error.receipt.passed,false);assert.match(error.message,/width/);assert(Number.isFinite(error.receipt.acquisitionMs));return true;
 });assert.equal(calls,1);
 const page={context:()=>({newCDPSession:async()=>({send:async()=>({data:source.png.toString('base64')}),detach:async()=>{throw Error('detach failed');}})})};
 await assert.rejects(captureNativePng(page,{width:3,height:5,mode:'cdp-fast'}),error=>{assert.deepEqual(error.buffer,source.png);assert.match(error.message,/detach failed/);assert.equal(error.receipt.passed,false);return true;});
});

test('unsupported CDP command fails closed and detaches; no automatic baseline retry',async()=>{
 let detached=0;
 const page={context:()=>({newCDPSession:async()=>({send:async()=>{throw Error('Unknown optimizeForSpeed parameter');},detach:async()=>{detached++;}})}),screenshot(){throw Error('Must not retry');}};
 await assert.rejects(captureNativePng(page,{width:3,height:5,mode:'cdp-fast'}),error=>{assert.equal(error.buffer,null);assert.match(error.message,/Unknown optimizeForSpeed/);return true;});
 assert.equal(detached,1);
});

test('one unchanged 180-second deadline covers session creation and cleans up late arrivals',async context=>{
 let trigger,requestedDelay,resolveAttach,detached=0,sent=0;
 context.mock.method(globalThis,'setTimeout',(callback,delay)=>{trigger=callback;requestedDelay=delay;return 91;});
 context.mock.method(globalThis,'clearTimeout',timer=>assert.equal(timer,91));
 const session={send:async()=>{sent++;return {};},detach:async()=>{detached++;}};
 const page={context:()=>({newCDPSession:()=>new Promise(resolve=>{resolveAttach=resolve;})})};
 const pending=captureNativePng(page,{width:3,height:5,mode:'cdp-fast'});assert.equal(requestedDelay,NATIVE_PNG_TIMEOUT_MS);trigger();
 let failure;await assert.rejects(pending,error=>{failure=error;assert.match(error.message,/180000 ms deadline/);return true;});
 const retained=JSON.stringify(failure.receipt);resolveAttach(session);await setImmediate();
 assert.equal(detached,1);assert.equal(sent,0);assert.equal(JSON.stringify(failure.receipt),retained,'Late cleanup must not mutate an already retained failed receipt');
});

test('artifact writing is separate and hashes exactly the already acquired bytes',async context=>{
 const directory=await mkdtemp(join(tmpdir(),'native-png-write-'));context.after(()=>rm(directory,{recursive:true,force:true}));
 const source=fixture(),path=join(directory,'original.png'),order=[];
 const {buffer}=await captureNativePng({screenshot:async()=>{order.push('capture');return source.png;}},{width:3,height:5});
 order.push('post-state');const write=await writeNativePng(path,buffer);order.push('write');
 assert.deepEqual(order,['capture','post-state','write']);assert.deepEqual(await readFile(path),source.png);assert.equal(write.sha256,digest(source.png));assert(write.writeMs>=0);
});

function successfulReport(){
 const width=2560,height=1440,pngHash='a'.repeat(64),rgbaHash='b'.repeat(64),bytes=5000;
 const state={htmlUnchanged:true,sourceUnchanged:true,mutationCount:0,animations:0,inputs:0,focused:true,hidden:false,dpr:1,width,height,scrollX:0,scrollY:0,
  image:{complete:true,naturalWidth:width,naturalHeight:height,rect:{x:0,y:0,width,height}},selection:'',activeElement:'BODY'};
 return {source:{width,height,bytes,pngSha256:pngHash,rgbaSha256:rgbaHash,nonuniform:true,write:{sha256:pngHash,bytes}},errors:[],samples:nativePngPlan().map(row=>({...row,status:'captured',error:null,
  receipt:{mode:row.mode,passed:true,timeoutMs:180000,acquisitionMs:row.mode==='playwright'?200:170,png:{width,height,bytes}},write:{sha256:pngHash,bytes},
  decoded:{width,height,pngSha256:pngHash,rgbaSha256:rgbaHash},sourceComparison:{changedPixels:0,maxChannelDelta:0},baselineComparison:{changedPixels:0,maxChannelDelta:0},before:structuredClone(state),after:structuredClone(state)}))};
}

test('qualification enforces every fixed ABBA sample, original 10ms/5% rule, block separation, and no native claim',()=>{
 assert.deepEqual(NATIVE_PNG_GAIN_RULE,{minimumMeanMs:10,minimumMeanFraction:.05,bothCandidateBlocksBelowBothBaselineBlocks:true});
 const report=successfulReport(),result=evaluateNativePngProof(report);assert.equal(result.qualify,true);assert.equal(result.timing.meanGainMs,30);assert.equal(result.timing.meanGainFraction,.15);
 assert.equal(result.nativeQualified,undefined);assert.match(result.nativeProvenance,/Caller must independently verify/);
 for(const mutate of [r=>r.samples.pop(),r=>r.samples.reverse(),r=>r.samples[5].mode='playwright',r=>r.samples[5].receipt.timeoutMs=200000,r=>r.samples[0].status='not-run']){
  const bad=structuredClone(report);mutate(bad);assert.equal(evaluateNativePngProof(bad).qualify,false);
 }
 const insufficientMs=structuredClone(report);insufficientMs.samples.forEach(row=>{row.receipt.acquisitionMs=row.mode==='playwright'?100:95;});assert.equal(evaluateNativePngProof(insufficientMs).usefulGain,false);
 const insufficientPercent=structuredClone(report);insufficientPercent.samples.forEach(row=>{row.receipt.acquisitionMs=row.mode==='playwright'?1000:980;});assert.equal(evaluateNativePngProof(insufficientPercent).usefulGain,false);
 const mixed=structuredClone(report);mixed.samples.filter(row=>row.blockIndex===2).forEach(row=>{row.receipt.acquisitionMs=210;});
 assert.equal(evaluateNativePngProof(mixed).technicalParity,true);assert.equal(evaluateNativePngProof(mixed).qualify,false);assert.equal(evaluateNativePngProof(mixed).status,'complete-neutral-or-mixed');
});

test('one changed RGBA channel, source mismatch, metadata/DOM mutation, or failed image rejects qualification',()=>{
 for(const mutate of [r=>r.samples[9].sourceComparison.maxChannelDelta=1,r=>r.samples[9].baselineComparison.changedPixels=1,
  r=>r.samples[9].decoded.rgbaSha256='c'.repeat(64),r=>r.samples[9].write.sha256='c'.repeat(64),r=>r.samples[9].after.mutationCount=1,
  r=>r.samples[9].after.image.rect.width=2559,r=>r.samples[9].after.dpr=2,r=>r.samples[9].after.focused=false,
  r=>r.samples[9].error='capture failed',r=>r.errors.push('browser failed')]){
  const report=successfulReport();mutate(report);assert.equal(evaluateNativePngProof(report).qualify,false);
 }
 const neutral=successfulReport();neutral.samples.forEach(row=>{row.receipt.acquisitionMs=200;});const result=evaluateNativePngProof(neutral);
 assert.equal(result.technicalParity,true);assert.equal(result.timing.complete,true);assert.equal(result.qualify,false);assert.equal(result.status,'complete-neutral-or-mixed');
});

test('core proof refuses a live game page and retains a failed report with all planned slots',async context=>{
 const directory=await mkdtemp(join(tmpdir(),'native-png-proof-'));context.after(()=>rm(directory,{recursive:true,force:true}));
 const source=fixture();let mutated=false;
 const report=await runNativePngProof({url:()=> 'http://127.0.0.1/game',setContent:()=>{mutated=true;}},{input:source.png,width:3,height:5,outputDirectory:directory});
 assert.equal(mutated,false);assert.equal(report.qualify,false);assert.equal(report.samples.length,16);assert(report.samples.every(row=>row.status==='not-run'));assert.match(report.errors[0],/separate blank page/);
 assert.equal(JSON.parse(await readFile(join(directory,'report.json'),'utf8')).qualify,false);
});

test('whole-proof watchdog closes only its calibration page and retains acquired bytes plus all unrun ABBA slots',async context=>{
 const directory=await mkdtemp(join(tmpdir(),'native-png-watchdog-'));context.after(()=>rm(directory,{recursive:true,force:true}));
 const timers=new Map();let timerId=0,proofTimeout,closed=false,closeCalls=0,screenshotCalls=0,evaluations=0;
 context.mock.method(globalThis,'setTimeout',(callback,delay)=>{const id=++timerId;timers.set(id,{callback,delay});if(id===1){proofTimeout=callback;assert.equal(delay,NATIVE_PNG_PROOF_BUDGET_MS);}return id;});
 context.mock.method(globalThis,'clearTimeout',id=>timers.delete(id));
 const source=fixture(),state=successfulReport().samples[0].before;
 Object.assign(state,{width:3,height:5});Object.assign(state.image,{naturalWidth:3,naturalHeight:5,rect:{x:0,y:0,width:3,height:5}});
 const page={url:()=> 'about:blank',viewportSize:()=>({width:3,height:5}),setContent:async()=>{},bringToFront:async()=>{},
  evaluate:async()=>{if(evaluations++===0)return;if(closed)throw Error('Calibration page was closed');return structuredClone(state);},
  screenshot:async options=>{screenshotCalls++;assert.deepEqual(options,{timeout:180000});proofTimeout();return source.png;},
  close:async()=>{closeCalls++;closed=true;},isClosed:()=>closed};
 const report=await runNativePngProof(page,{input:source.png,width:3,height:5,outputDirectory:directory});
 assert.equal(report.qualify,false);assert.equal(report.protocol.proofBudgetMs,180000);assert.equal(closeCalls,1);assert.equal(screenshotCalls,1);assert.equal(timers.size,0);
 assert.equal(report.watchdog.expired,true);assert.equal(report.watchdog.closeCompleted,true);assert.equal(report.watchdog.closed,true);
 assert.equal(report.samples.length,16);assert.equal(report.samples[0].status,'failed');assert(report.samples.slice(1).every(row=>row.status==='not-run'&&/budget expired/.test(row.notRunReason)));
 assert.deepEqual(await readFile(join(directory,'00-playwright.png')),source.png);assert.equal(report.samples[0].write.sha256,digest(source.png));
 assert.match(report.samples[0].error,/page was closed/);assert(report.errors.some(error=>/whole-proof budget/.test(error)));
 const retained=JSON.parse(await readFile(join(directory,'report.json'),'utf8'));assert.equal(retained.watchdog.closed,true);assert.equal(retained.samples[0].write.sha256,digest(source.png));
});
