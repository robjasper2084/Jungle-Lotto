/** Staging-only supplemental flight capture. Never modifies the tracked driver. */
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir,unlink} from 'node:fs/promises';
import {resolve,relative} from 'node:path';
import {spawnSync,execFileSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {RECEIPT,sourcePin,sha256,gitBlob,buildInventory,generatedTimingReceipt} from './sustained-trace-contract.mjs';
const game=resolve(import.meta.dirname,'..'),output=resolve(game,'output/bridge-staging-native/full/desktop');
const driverPath=resolve(game,'scripts/sustained-ride-profile.mjs'),original=await readFile(driverPath);
const pinnedBlob='98b3746fbee0366667bc25499fbb77503eccb33f';
assert.equal(gitBlob(original),pinnedBlob,'Staged driver is not the reviewed exact revision');
const pin=sourcePin(game);
assert.equal(pin.head,process.env.GITHUB_SHA,'Build or runtime does not match exact staging head');
const inputsPath=resolve(game,'output/bridge-staging-native/build-inputs.json');
const receiptPath=resolve(game,'dist',RECEIPT);
const write=async(path,value)=>writeFile(path,JSON.stringify(value,null,2)+'\n');
const action=process.argv[2];
if(action==='--write-inputs'){
 assert.deepEqual(pin.modifiedTrackedFiles,[]);
 await mkdir(resolve(game,'output/bridge-staging-native'),{recursive:true});
 await write(inputsPath,pin);
}else if(action==='--write-receipt'){
 const before=JSON.parse(await readFile(inputsPath,'utf8'));
 for(const key of ['head','tree'])assert.equal(pin[key],before[key]);
 assert.deepEqual(before.modifiedTrackedFiles,[]);
 const root=execFileSync('git',['rev-parse','--show-toplevel'],{cwd:game,encoding:'utf8'}).trim();
 const timingPath=relative(root,resolve(game,'../research/street-detail-stats.json')).split('\\').join('/');
 assert.ok(pin.modifiedTrackedFiles.every(file=>file===timingPath),'Unexpected tracked build modifications');
 const timing=generatedTimingReceipt(execFileSync('git',['show',pin.head+':'+timingPath],{cwd:game}),await readFile(resolve(root,timingPath)));
 const marker={version:1,repository:process.env.GITHUB_REPOSITORY,commit:pin.head,buildId:'bridge-staging-'+pin.head,builtAt:new Date().toISOString(),indexSha256:sha256(await readFile(resolve(game,'dist/index.html'))),profileQuery:'manual'};
 await writeFile(resolve(game,'dist/__belle_test_build.json'),JSON.stringify(marker,null,2)+'\n',{flag:'wx'});
 const files=await buildInventory(resolve(game,'dist'));
 assert.ok(files.some(row=>row.file==='index.html')&&files.some(row=>row.file==='asset-manifest.json'));
 assert.ok(!files.some(row=>row.file.startsWith('belle/staged-architecture/')));
 await write(receiptPath,{version:1,diagnosticOnly:true,head:pin.head,tree:pin.tree,driverBlob:gitBlob(original),driverSha256:sha256(original),files,generatedTiming:{file:timingPath,...timing}});
 console.log(JSON.stringify({head:pin.head,tree:pin.tree,files:files.length,diagnosticOnly:true}));
}else if(action==='--run'){
 assert.equal(process.platform,'darwin','Requires native Metal browser');
 assert.equal(process.env.BELLE_PROFILE_DEVICE,'desktop');assert.equal(process.env.BELLE_PROFILE_MODE,'full');assert.equal(process.env.BELLE_PROFILE_SECONDS,'90');
 assert.deepEqual(pin.modifiedTrackedFiles,[]);
 const receipt=JSON.parse(await readFile(receiptPath,'utf8'));
 assert.equal(receipt.head,pin.head);assert.equal(receipt.tree,pin.tree);assert.equal(receipt.driverBlob,gitBlob(original));assert.equal(receipt.driverSha256,sha256(original));
 assert.deepEqual(receipt.files,await buildInventory(resolve(game,'dist')));
 const timing=receipt.generatedTiming;
 assert.equal(timing.beforeText,execFileSync('git',['show',pin.head+':'+timing.file],{cwd:game,encoding:'utf8'}));
 assert.deepEqual(generatedTimingReceipt(Buffer.from(timing.beforeText),Buffer.from(timing.afterText)),(({file,...rest})=>rest)(timing));
 await mkdir(output,{recursive:true});
 const changes=[
  [
    "const hoverV3=process.env.BELLE_PROFILE_HOVER_V3||'';",
    "const hoverV3='';"
  ],
  [
    "'output/sustained-profile'",
    "'output/bridge-staging-native'"
  ],
  [
    "acceptanceScope:mode==='diagnostic'?'REDUCED SCENE DIAGNOSTIC ONLY; not release quality':'FULL CURRENT GAME; still not device certification'",
    "acceptanceScope:\"FULL High/60 FPS/MSAA-on Hoverbike bridge attribution; supplemental diagnostic ONLY, not release acceptance\""
  ],
  [
    "antiAliasing:'automatic'",
    "antiAliasing:'on'"
  ],
  [
    "'/?profile=1'",
    "'/?profile=manual&bridgeTrace=1'"
  ],
  [
    "version:String(gl.getParameter(gl.VERSION))};",
    "version:String(gl.getParameter(gl.VERSION)),antialias:gl.getContextAttributes()?.antialias===true};"
  ],
  [
    " await page.locator('.cinema-ride-picker > summary').click();",
    " if(report.actualGpu.antialias!==true)throw Error('Requested MSAA-on context not established');\n await page.locator('.cinema-ride-picker > summary').click();"
  ],
  [
    "}else await page.locator('.ride-options label').filter({hasText:'One wheel'}).click();",
    "}else {\n  const choice=page.locator('input[name=\"startup-vehicle\"][value=\"hoverbike\"]');\n  await page.locator('.ride-options label').filter({has:choice}).click();await expect(choice).toBeChecked();\n }"
  ],
  [
    " report.rideStartedMs=Date.now()-navigationStarted;",
    " report.rideStartedMs=Date.now()-navigationStarted;\n await expect(page.locator('#hover-hud')).toBeVisible();\n await expect(page.locator('#hover-hud')).toHaveAttribute('data-vehicle','hoverbike');\n await page.locator('#hover-hud [data-hover=\"takeoff\"]').click();\n await expect(page.locator('#hover-mode')).toHaveText('IN FLIGHT');\n await expect.poll(async()=>Number(await page.locator('#hover-altitude').textContent())).toBeGreaterThan(.8);\n await page.locator('#game').focus();await page.keyboard.down('e');\n try{await expect.poll(async()=>Number(await page.locator('#hover-altitude').textContent()),{timeout:30000}).toBeGreaterThan(18);}\n finally{await page.keyboard.up('e');}\n report.bridgeFlight={vehicle:'hoverbike',altitudeBefore:Number(await page.locator('#hover-altitude').textContent()),targetAltitude:18,requestedCap:60,requestedAA:'on'};\n"
  ],
  [
    " if(mode==='full'&&!hoverV3)await page.locator('#location-perf > summary').click();",
    " // Supplemental aircraft flight does not enter the separate GPS observer UI."
  ],
  [
    " await expect(panel.getByRole('button',{name:'Start 10-minute capture',exact:true})).toBeVisible();",
    " await expect(panel.getByRole('button',{name:'Stop and show report',exact:true})).toBeVisible();\n await panel.getByRole('button',{name:'Stop and show report',exact:true}).click();\n await expect(panel.getByRole('button',{name:'Start 10-minute capture',exact:true})).toBeVisible();"
  ],
  [
    " if(report.profile.stopReason!=='trusted-W-keyup')throw Error('Capture did not end on real trusted keyboard release');",
    " if(report.profile.stopReason!=='manual'||report.input?.keydowns<1||report.input?.keyups<1||report.input?.heartbeatError)throw Error('Manual flight requires real riding input and visible Stop control');"
  ],
  [
    " if(mode==='full'&&!hoverV3){\n  report.gpsRegression=await checkGpsFullScene",
    " if(mode==='full'&&!hoverV3&&!report.bridgeFlight){\n  report.gpsRegression=await checkGpsFullScene"
  ]
];
 let derived=original.toString('utf8');
 for(const [from,to] of changes){assert.equal(derived.split(from).length,2,'Unexpected original driver token: '+from);derived=derived.replace(from,()=>to);}
 let inverse=derived;
 for(const [from,to] of changes.slice().reverse()){assert.equal(inverse.split(to).length,2,'Unexpected derived token');inverse=inverse.replace(to,()=>from);}
 assert.deepEqual(Buffer.from(inverse),original);
 assert.ok(derived.includes('stats.metrics?.frameMs?.p95<=50&&stats.over250ms===0'));
 assert.ok(derived.includes('if(!report.passed)process.exitCode=1;'));
 await write(resolve(output,'bridge-driver-receipt.json'),{diagnosticOnly:true,releaseAcceptance:false,sourceHead:pin.head,tree:pin.tree,driverBlob:gitBlob(original),originalSha256:sha256(original),derivedSha256:sha256(Buffer.from(derived)),changes,buildReceiptSha256:sha256(await readFile(receiptPath))});
 const temporary=resolve(game,'scripts/.bridge-staging-'+randomUUID()+'.mjs');
 let result;await writeFile(temporary,derived,{flag:'wx'});
 try{result=spawnSync(process.execPath,[temporary],{stdio:'inherit',env:process.env});}
 finally{await unlink(temporary);}
 assert.deepEqual(await readFile(driverPath),original,'Original tracked driver changed');
 let report=null;try{report=JSON.parse(await readFile(resolve(output,'report.json'),'utf8'));}catch{}
 const profile=report?.profile,trace=profile?.bridgeCrossing,coverage=profile?.submissionInstrumentation;
 const required=['renderer.renderBufferDirect','gl.getProgramParameter','gl.getProgramInfoLog','gl.getUniformLocation','gl.getAttribLocation','gl.texImage2D'];
 const hooks=at=>required.every(name=>at?.hooks?.some(h=>h.name===name&&h.status==='installed'));
 const high=s=>s?.quality==='high'&&s?.effectiveQuality==='high'&&s?.cap===60&&s?.vehicle==='hoverbike'&&s?.diagnosticReduction===false;
 const exactSource=report?.sourceHead===pin.head&&profile?.build?.status==='available'&&profile.build.marker?.commit===pin.head;
 const captureComplete=exactSource&&report?.requestedSeconds===90&&report?.mode==='full'&&report?.renderBackend==='angle-metal'&&/Metal/i.test(report.actualGpu?.renderer??'')&&report.actualGpu.antialias===true&&high(profile?.settingsAtStart)&&high(profile?.settings)&&profile?.activeSeconds>=89&&profile?.hiddenSeconds===0&&profile?.visibilityInterruptions===0&&profile?.invalidSamples===0&&profile?.invalidMetricSamples===0&&profile?.droppedFrameSamples===0&&report?.input?.keydowns>=1&&report?.input?.keyups>=1&&!report.input.heartbeatError&&profile?.stopReason==='manual'&&hooks(coverage?.atStart)&&hooks(coverage?.atFinish)&&trace?.complete===true;
 const summary={diagnosticOnly:true,releaseAcceptance:false,sourceHead:pin.head,tree:pin.tree,childExitCode:result.status,childSignal:result.signal,childError:result.error?.message??null,exactSource,captureComplete,bridgeComplete:trace?.complete??false,bridgeStatus:trace?.status??null,bridgeReasons:trace?.reasons??[],bridgeMaxFrameMs:trace?.maxFrameMs??null,bridgeFramesOver250Ms:trace?.framesOver250Ms??null,bridgeStrictSub16Passed:trace?.strictSub16FrameIntervalsPassed??false,wholeRideP95Ms:profile?.metrics?.frameMs?.p95??null,wholeRideOver250Ms:profile?.over250ms??null,originalFrameBudgetPassed:report?.frameQualityAccepted??false,gpuExecutionMs:null,gpuVramBytes:null,note:'Supplemental full-quality legacy Hoverbike, neutral third-person framing, 18m flight target, 60 FPS, MSAA on. This is an independent capture, not a reproduction of the unknown AVI revision. Instrumented CPU wall time and frame delivery are not GPU execution timing. Strict sub-16 ms remains an additional independent target and cannot normally pass at 60 Hz.'};
 await write(resolve(output,'bridge-summary.json'),summary);console.log(JSON.stringify(summary));
 if(result.error||result.status!==0||!captureComplete)process.exitCode=1;
}else throw Error('Unknown staging diagnostic action');
