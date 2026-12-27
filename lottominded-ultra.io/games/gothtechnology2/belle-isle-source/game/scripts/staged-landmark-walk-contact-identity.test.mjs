import assert from 'node:assert/strict';
import {projectWalkDriver,projectRecoveryRunner} from './staged-landmark-recovery-projection.mjs';
import test from 'node:test';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {readFile,mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {resolve,dirname} from 'node:path';
import {runInNewContext} from 'node:vm';
import {assertContact} from './staged-landmark-walk-proof.mjs';
import {readBrowserContactSnapshot,readContactIdentityBinding,assertBrowserContact,assertBrowserContactIdentity} from './staged-landmark-walk-contact-identity.mjs';

const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const fixtureBytes=await readFile(new URL('./staged-landmark-walk-contact-native-fixture.json',import.meta.url));
assert.equal(hash(fixtureBytes),'ac3040b0d210ba23b6d04bfdc1b8b83c9297b78ff44d82ee1c42e6a5ee3d355f');
const fixture=JSON.parse(fixtureBytes),record=fixture.contacts.find(contact=>contact.name==='conservatory-wall-contact');
const heading=3.503796326794899,nativeCos=-.9351182545787855,historicalHostCos=-.9351182545787856;
const input=()=>structuredClone(record.input);
const bits=number=>{const buffer=Buffer.alloc(8);buffer.writeDoubleBE(number);return buffer.toString('hex');};
const proofBlob='4b6f69605447f032c6c27c2481018d6a6eb197ae',triangleBlob='565a7f689c4bdd4da9b335076f940d6f0e5c6b2d';
// This is a TEST policy and a simulated Math implementation using the retained
// browser value. No fabricated identity is appended to the archived report.
const files={};
for(const path of['src/belle/stagedLandmarkProof.ts','src/belle/visibleTriangleSweep.ts','scripts/staged-landmark-walk-proof.mjs','scripts/staged-landmark-walk-contact-identity.mjs']){
 const bytes=await readFile(new URL('../'+path,import.meta.url));
 files[path]={blob:createHash('sha1').update(Buffer.concat([Buffer.from('blob '+bytes.length+'\0'),bytes])).digest('hex'),sha256:hash(bytes)};
}
const binding={version:1,source:fixture.provenance.source,browserCallbackSha256:hash(readBrowserContactSnapshot.toString()),files};
function sampledMath(cosine){const math=Object.create(Math);math.cos=value=>value===heading?cosine:Math.cos(value);return math;}
function browserRead(snapshot,{cosine=nativeCos,mutateMotion=()=>{}}={}){
 let reads=0;const calls=[];
 const api={motion(){calls.push('motion');const row={frames:snapshot.frames,time:snapshot.time,actor:structuredClone(snapshot.actor)};mutateMotion(row,reads++);return row;},
  snapshot(){calls.push('snapshot');return snapshot;}};
 const result=runInNewContext('('+readBrowserContactSnapshot.toString()+')(binding)',{window:{__stagedLandmarkProof:api},Math:sampledMath(cosine),binding});
 assert.deepEqual(calls,['motion','snapshot','motion'],'Only the original read-only observers may be invoked');
 return structuredClone(result);
}
function withSyntheticIdentity(){const value=input();value.after=browserRead(value.after);return value;}
function legacyInHistoricalHost(value){
 const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
 const site=(snapshot,id)=>{const row=snapshot.sites.find(item=>item.id===id);assert(row);return row;};
 return runInNewContext('('+assertContact.toString()+')(JSON.parse(serialized))',{assert,serialized:JSON.stringify(value),Math:sampledMath(historicalHostCos),distance,site});
}

test('the original failed native receipt retains its one-ULP mismatch and never becomes a native pass',()=>{
 assert.equal(fixture.provenance.source,'9f1cc2c71552a123ced255516aa311f6cdb5a2eb');
 assert.equal(fixture.provenance.artifactId,15270500625);assert.equal(fixture.provenance.reportPassed,false);
 assert.equal(fixture.provenance.reportSha256,'101881e8384e21fd1cfca29090163f4709f7845d42f14465e5b40d1c16f455ee');
 assert.equal(record.originalPassed,false);assert.match(record.originalError,/Visible sweep changed the actual heading/);
 const value=input();assert.equal(value.after.actor.headingY,heading);
 assert.equal(value.after.frames,1851);assert.equal(value.after.time,47.372800000000325);
 assert(value.trace.slice(-8).every(row=>row.actor.headingY===heading));
 for(const sweep of value.after.actor.visibleForwardSweeps)assert.deepEqual(sweep.direction,[-.3543357870065139,0,nativeCos]);
 assert.equal(bits(nativeCos),'bfedec7d1e29df1e');assert.equal(bits(historicalHostCos),'bfedec7d1e29df1f');
 assert.throws(()=>legacyInHistoricalHost(value),/Visible sweep changed the actual heading/);
 assert.equal(value.after.contactIdentity,undefined);
 assert.throws(()=>assertBrowserContact(value,binding),/Missing same-frame browser contact identity/);
});

test('a synthetic browser-runtime replay establishes exact identity and all remaining original contact gates',()=>{
 const raw=input(),saved=JSON.stringify(raw),value={...raw,after:browserRead(raw.after)};
 assert.equal(JSON.stringify(raw),saved,'Read-only callback must not rewrite original pose, probe, sweep or triangle evidence');
 assert.deepEqual(value.after.contactIdentity.direction,[-.3543357870065139,0,nativeCos]);
 assert.notEqual(value.after.contactIdentity.probe,value.after.actor.forwardProbe,'Identity copies must not alias mutable report evidence');
 const result=assertBrowserContact(value,binding);
 assert.equal(result.surfaceAgreementToleranceMetres,.35);
 assert.equal(result.probe.radius,.27);assert.equal(result.probe.maxDistance,.7);
 assert.deepEqual(result.probe.bodyHeights,[.62,1.1,1.58]);
 assert.equal(result.visualPairs.length,3);assert(result.visualPairs.every(pair=>pair.surfaceDifferenceMetres<=.35));
 assert.equal(JSON.stringify(raw),saved);
});

test('the transmitted browser callback rejects even a one-ULP forged direction at every height',()=>{
 for(let i=0;i<3;i++){
  const value=input().after;value.actor.visibleForwardSweeps[i].direction[2]=historicalHostCos;
  assert.throws(()=>browserRead(value),/actual browser heading/);
 }
 const all=input().after;for(const sweep of all.actor.visibleForwardSweeps)sweep.direction[2]=historicalHostCos;
 assert.throws(()=>browserRead(all),/actual browser heading/,'Coherently changing all sweep vectors must not conceal the wrong direction');
});

test('motion before and after the snapshot must identify the same finite frame, time, origin and heading',()=>{
 for(const index of[0,1])for(const change of[row=>row.frames++,row=>row.time+=.01,row=>row.actor.headingY+=.01,row=>row.actor.x+=.01,row=>row.actor.y+=.01,row=>row.actor.z+=.01]){
  assert.throws(()=>browserRead(input().after,{mutateMotion:(row,i)=>{if(i===index)change(row);}}),/Browser contact identity/);
 }
 for(const key of['x','y','z','headingY']){const value=input().after;value.actor[key]=NaN;assert.throws(()=>browserRead(value),/finite actual actor pose/);}
});

test('browser identity rejects moved sweep origins, altered dimensions and mismatched collider receipts',()=>{
 for(let i=0;i<3;i++)for(const change of[s=>s.origin[0]+=.001,s=>s.origin[1]+=.001,s=>s.origin[2]+=.001,s=>s.height+=.001,s=>s.radius+=.001,s=>s.maxDistance+=.001]){
  const value=input().after;change(value.actor.visibleForwardSweeps[i]);assert.throws(()=>browserRead(value),/Browser contact identity/);
 }
 for(const change of[a=>a.forwardProbe.x+=.001,a=>a.forwardProbe.z+=.001,a=>a.forwardProbe.radius=.28,a=>a.forwardProbe.bodyHeights[1]=1.2,
  a=>a.forwardProbe.maxDistance=.71,a=>a.forwardProbe.sweptHits.pop(),a=>a.directionalProbes.forward.sweptHits[0]=.2,a=>a.visibleForwardSweeps.pop()]){
  const value=input().after;change(value.actor);assert.throws(()=>browserRead(value),/Browser contact identity/);
 }
});

test('host cross-links reject tampered source, frame, heading, origin, vectors, sweeps and collider data',()=>{
 const changes=[
  v=>delete v.after.contactIdentity,v=>v.after.contactIdentity.binding.source='0'.repeat(40),
  v=>delete v.after.contactIdentity.binding.files['scripts/staged-landmark-walk-contact-identity.mjs'],v=>v.after.contactIdentity.binding.browserCallbackSha256='0'.repeat(64),
  v=>v.after.contactIdentity.frames++,v=>v.after.contactIdentity.time+=.01,v=>v.after.contactIdentity.pose.headingY+=.01,
  v=>v.after.actor.headingY+=.01,v=>v.after.actor.x+=.01,v=>v.after.actor.y+=.01,v=>v.after.actor.z+=.01,
  v=>v.after.contactIdentity.before.frames++,v=>v.after.contactIdentity.after.pose.headingY+=.01,
  v=>v.after.contactIdentity.direction[2]=historicalHostCos,v=>v.after.contactIdentity.direction[1]=.001,v=>v.after.contactIdentity.direction[0]=NaN,
  v=>v.after.contactIdentity.direction.pop(),v=>v.after.actor.visibleForwardSweeps[0].direction[2]=historicalHostCos,
  v=>v.after.contactIdentity.sweeps[1].origin[0]+=.01,v=>v.after.contactIdentity.sweeps.pop(),
  v=>v.after.actor.forwardProbe.sweptHits[0]=.2,v=>v.after.actor.forwardProbe.x+=.01,v=>v.after.actor.directionalProbes.forward.blocked=false,
 ];
 for(const change of changes){const value=withSyntheticIdentity();change(value);assert.throws(()=>assertBrowserContact(value,binding));}
 const value=withSyntheticIdentity(),other=structuredClone(binding);other.browserCallbackSha256='0'.repeat(64);
 assert.throws(()=>assertBrowserContact(value,other),/callback source/);
});

test('all original plateau, actual-triangle, geometry coverage and collider agreement gates still reject bad evidence',()=>{
 const changes=[
  v=>{for(const row of v.trace.slice(-8))row.frames=1;},v=>{v.before.actor.x=v.after.actor.x;v.before.actor.z=v.after.actor.z;},
  v=>v.trace.at(-1).sites.find(site=>site.id===v.id).local.v+=.2,v=>v.trace.at(-1).sites.find(site=>site.id===v.id).local.u+=1,
  v=>v.trace.at(-1).actor.onFoot=false,v=>v.after.actor.visibleForwardSweeps[0].unsupportedMeshes.push('uncovered pane'),
  v=>v.after.actor.visibleForwardSweeps[0].checkedTriangles=0,v=>v.after.actor.visibleForwardSweeps[0].hit.distance=-.1,
  v=>v.after.actor.visibleForwardSweeps[0].hit.point[0]+=.1,v=>delete v.after.actor.visibleForwardSweeps[0].hit.triangle,
  v=>{for(const sweep of v.after.actor.visibleForwardSweeps)sweep.hit=null;},
  v=>{for(const probe of[v.after.actor.forwardProbe,v.after.actor.directionalProbes.forward,v.after.contactIdentity.probe]){probe.blocked=false;probe.sweptHits=[null,null,null];}},
 ];
 for(const change of changes){const value=withSyntheticIdentity();change(value);assert.throws(()=>assertBrowserContact(value,binding));}
});

test('a browser identity rejection releases W and preserves the original failed contact and subsequent captures',async()=>{
 const source=await readFile(new URL('./staged-landmark-walk-proof.mjs',import.meta.url),'utf8');
 const start=source.indexOf(' async function contact(name,id,du,dv){'),end=source.indexOf('\n async function painted()',start);
 assert(start>0&&end>start);const calls=[],value=input(),report={contacts:[],snapshots:[],errors:[]};
 let snapshotReads=0;
 const initial=structuredClone(value.before);initial.sites.find(site=>site.id===value.id).layout={yaw:0};
 const context={report,Math,contactIdentityBinding:binding,
  site:(snapshot,id)=>snapshot.sites.find(site=>site.id===id),
  snapshot:async()=>{calls.push('snapshot');return snapshotReads++===0?initial:snapshotReads===2?value.before:value.after;},
  turnTo:async()=>{},phase:async()=>{},focusCanvas:async()=>{},keyDown:async()=>calls.push('keydown'),keyUp:async()=>calls.push('keyup'),
  waitMotion:async()=>{},contactSnapshot:async()=>{calls.push('contactSnapshot');throw Error('Browser contact identity: visible sweep changed the actual browser heading');},
  trace:async()=>value.trace,assertBrowserContact:()=>{throw Error('A failed browser read must not reach the successful verifier');},
  settle:async()=>calls.push('settle'),capture:async()=>calls.push('capture'),
 };
 const contact=runInNewContext('('+source.slice(start,end).trim()+')',context);
 await contact('conservatory-wall-contact',value.id,0,1);
 assert.deepEqual(calls,['snapshot','snapshot','keydown','contactSnapshot','keyup','snapshot','settle','capture']);
 assert.equal(report.contacts.length,1);assert.equal(report.contacts[0].passed,false);assert.match(report.contacts[0].error,/Browser contact identity/);
 assert.equal(report.snapshots[0].after,value.after);assert.equal(report.snapshots[0].after.contactIdentity,undefined);
 assert.equal(report.errors.length,1);assert.match(report.errors[0],/Browser contact identity/);
});

const originalContactHash='b6c9f6665d82d5d588ad30fb33f654431da6941d3c5e4e87d1b908f0dee6174c';
function originalContactProjection(source){
 const replacements=[['function assertBrowserContact({before,after,trace,id,axis},binding){','function assertContact({before,after,trace,id,axis}){'],
  ['\n const browserDirection=assertBrowserContactIdentity(after,binding);',''],
  ['direction=browserDirection','direction=[Math.sin(after.actor.headingY),0,Math.cos(after.actor.headingY)]']];
 for(const[from,to]of replacements){assert.equal(source.split(from).length-1,1);source=source.replace(from,to);}return source;
}
test('the original contact function is frozen and the selected verifier conserves its complete assertion body',()=>{
 assert.equal(hash(assertContact.toString()),originalContactHash);
 assert.equal(originalContactProjection(assertBrowserContact.toString()),assertContact.toString());
 for(const[from,to]of[['surfaceDifferenceMetres<=.35','surfaceDifferenceMetres<=.36'],['normalMaximum<.05','normalMaximum<.06'],
  ['tangentMaximum<.8','tangentMaximum<.9'],['assert.equal(probe.radius,.27','assert.equal(probe.radius,.28'],
  ["assert.equal(probe.maxDistance,.7","assert.equal(probe.maxDistance,.8"],['separation-probe.radius)<1e-7','separation-probe.radius)<1e-6']]){
  assert(assertBrowserContact.toString().includes(from));
  assert.notEqual(hash(originalContactProjection(assertBrowserContact.toString().replace(from,to))),originalContactHash,'Conservation must reject a changed native gate');
 }
});

// Undo only the three exact passive diagnostic edits from 32f5eaba.
// The historical hash below still protects every original assertion and deadline.
const startupDiagnosticEdits=[
  ["  phase:'setup',scope,layout,viewport,deviceScaleFactor:1,requestedRenderer,stagedFlag:STAGED_FLAG,caseBudgetMs:CASE_MS,snapshots:[],captures:[],passages:[],contacts:[],entranceTurns:[],errors:[],failedRequests:[],consoleWarnings:[],droppedConsoleWarnings:0,lastSelectedRideWarning:null,",
   "  phase:'setup',scope,layout,viewport,deviceScaleFactor:1,requestedRenderer,stagedFlag:STAGED_FLAG,caseBudgetMs:CASE_MS,snapshots:[],captures:[],passages:[],contacts:[],entranceTurns:[],errors:[],failedRequests:[],"],
  ["  page.on('console',message=>{\n   if(message.type()==='error')report.errors.push(message.text());\n   if(message.type()==='warning'){\n    // Retain bounded passive diagnostics, even when the document reloads.\n    const entry={phase:report.phase,at:new Date().toISOString(),text:message.text().slice(0,4096)};\n    if(entry.text.includes('Selected ride preparation failed'))report.lastSelectedRideWarning=entry;\n    if(report.consoleWarnings.length>=64){report.consoleWarnings.shift();report.droppedConsoleWarnings++;}\n    report.consoleWarnings.push(entry);\n   }\n  });",
   "  page.on('console',message=>{if(message.type()==='error')report.errors.push(message.text());});"],
  ["   try{\n    const receipt=await bounded(page.evaluate(()=>{\n     const nativeEvidence=window.__stagedWalkNativeEvidence;\n     let startupState;\n     try{\n      const read=id=>{\n       const element=document.getElementById(id);\n       return element?{state:element.dataset.state??null,hidden:element.hidden,disabled:element.disabled??null,\n        className:element.className,text:(element.textContent??'').trim().slice(0,2048)}:null;\n      };\n      startupState={bodyClass:document.body?.className??null,readyState:document.readyState,timeOrigin:performance.timeOrigin,\n       welcome:read('welcome'),loading:read('loading'),start:read('start'),\n       recoveryDialogs:[...document.querySelectorAll('dialog.graphics-recovery')].map(dialog=>({open:dialog.open,text:(dialog.textContent??'').trim().slice(0,2048)}))};\n     }catch(error){startupState={collectionError:String(error)};}\n     return{nativeEvidence,startupState};\n    }),10_000,'Native evidence collection');\n    report.nativeEvidence=receipt.nativeEvidence;report.failureStartupState=receipt.startupState;\n   }catch(error){report.errors.push(String(error));report.passed=false;}",
   "   try{report.nativeEvidence=await bounded(page.evaluate(()=>window.__stagedWalkNativeEvidence),10_000,'Native evidence collection');}catch(error){report.errors.push(String(error));report.passed=false;}"],
];
function projectStartupDiagnostics(source){
 for(const [from,to] of startupDiagnosticEdits){
  assert.equal(source.split(from).length,2,'Expected exactly one declared startup diagnostic edit');
  source=source.replace(from,()=>to);
 }
 return source;
}

test('startup diagnostic projection rejects missing, duplicated and modified evidence collection',async()=>{
 const source=await readFile(new URL('./staged-landmark-walk-proof.mjs',import.meta.url),'utf8');
 for(const [from,to] of startupDiagnosticEdits){
  assert.throws(()=>projectStartupDiagnostics(source.replace(from,()=>to)));
  assert.throws(()=>projectStartupDiagnostics(source.replace(from,()=>from+'\n'+from)));
  assert.throws(()=>projectStartupDiagnostics(source.replace(from,()=>from.replace(/\S/,'!'))));
 }
});

function originalHarnessProjection(source){
 source=projectWalkDriver(projectStartupDiagnostics(source));
 const replacements=[
  ["\nimport {readBrowserContactSnapshot,readContactIdentityBinding,assertBrowserContact} from './staged-landmark-walk-contact-identity.mjs';",''],
  ["\n const contactIdentityBinding=scope==='entrances'?readContactIdentityBinding(game,source):null;",''],
  ['  contactIdentity:contactIdentityBinding?{...contactIdentityBinding,browserCallbackSource:readBrowserContactSnapshot.toString()}:null,\n',''],
  ['\n const contactSnapshot=async()=>{checkBudget();return page.evaluate(readBrowserContactSnapshot,contactIdentityBinding);};',''],
  ["try{await waitMotion({type:'contact',id,axis,x:before.actor.x,z:before.actor.z},300_000);after=await contactSnapshot();}","try{await waitMotion({type:'contact',id,axis,x:before.actor.x,z:before.actor.z},300_000);after=await snapshot();}"],
  ['   const result=assertBrowserContact({before,after,trace:trajectory,id,axis},contactIdentityBinding);','   const result=assertContact({before,after,trace:trajectory,id,axis});'],
 ];
 for(const[from,to]of replacements){assert.equal(source.split(from).length-1,1);source=source.replace(from,to);}return source;
}
test('only the declared evidence reader and verifier selection change in the actual native driver',async()=>{
 const source=await readFile(new URL('./staged-landmark-walk-proof.mjs',import.meta.url),'utf8');
 assert.equal(hash(originalHarnessProjection(source)),'b90add2c8244c2d3b829ce993443a0753a68dd6b0fe59668fccbe5f728241eea');
 const selected=await readFile(new URL('./staged-landmark-walk-contact-identity.mjs',import.meta.url),'utf8');
 for(const helper of['distance','site']){
  const pattern=new RegExp('^const '+helper+'=.*;$','m');
  assert.equal(selected.match(pattern)?.[0],source.match(pattern)?.[0],'Shared original contact helper changed: '+helper);
 }
 for(const[from,to]of[['const CASE_MS=32*60_000','const CASE_MS=33*60_000'],['},300_000);after=await contactSnapshot();','},400_000);after=await contactSnapshot();'],
  ["deviceScaleFactor:1,reducedMotion:'reduce'","deviceScaleFactor:2,reducedMotion:'reduce'"],["['--use-angle=metal']","['--use-angle=swiftshader']"]]){
  assert(source.includes(from));assert.throws(()=>assert.equal(hash(originalHarnessProjection(source.replace(from,to))),'b90add2c8244c2d3b829ce993443a0753a68dd6b0fe59668fccbe5f728241eea'));
 }
 const runner=await readFile(new URL('../run-tests.mjs',import.meta.url),'utf8');
 // Project out the registered hover test while still hashing the original
 // runner, including all of its landmark evidence checks.
 const additions=[
  ",'scripts/staged-landmark-walk-contact-identity.test.mjs'",
  ",'scripts/staged-landmark-exterior-stop-planning.test.mjs'",
  ",'src/belle/hoverThrustProfile.test.ts'",
 ];
 let originalRunner=projectRecoveryRunner(runner);
 for(const added of additions){assert.equal(originalRunner.split(added).length-1,1);originalRunner=originalRunner.replace(added,'');}
 assert.equal(hash(originalRunner),'425ed616a253d5b412f535ee2571fd66f996a7ca893630a671efe7caf26e9ae3');
});

test('rider, photography, paddle and shoreline registrations preserve their original neighbors',async()=>{
 const runner=await readFile(new URL('../run-tests.mjs',import.meta.url),'utf8');
 const entries=[
  'armoredGloves.test.ts','boatPilot.test.ts','boatPassenger.test.ts','vehicles/pilotGloves.test.ts',
  'riverFleetPilot.test.mjs','paddleCanoe.test.ts','paddleDog.test.ts','dogMotion.test.ts','chryslerCabin.test.mjs',
  'wildlifeLenses.test.ts','paddleModels.test.ts','paddlePhysics.test.ts','paddleFishing.test.ts','bankFishing.test.ts',
  'parkedCar.test.ts','shoreWaterline.test.ts',
 ];
 for(const entry of entries){
  const registration="'src/belle/"+entry+"',";
  assert.equal(runner.split(registration).length,2,entry);
  for(const replacement of ['',"'different.test.ts',",registration+registration]){
   assert.throws(()=>projectRecoveryRunner(runner.replace(registration,replacement)),entry);
  }
 }
 for(const neighbor of ['src/belle/cadillacCabin.test.mjs','src/belle/cadillacHero.test.mjs',
  'src/belle/photography.test.ts','../tools/water-topology.test.mjs','src/belle/pathWeather.test.ts','src/belle/shoreStrata.test.ts']){
  assert.throws(()=>projectRecoveryRunner(runner.replace(neighbor,'different.test.ts')),neighbor);
 }
});

test('Cadillac build and test registrations must each appear once in the historical runner comparison',async()=>{
 const runner=await readFile(new URL('../run-tests.mjs',import.meta.url),'utf8');
 for(const entry of ['src/belle/hydraulicAudio.test.ts','src/belle/fleetFinish.test.ts',
  '.test/hydraulicAudio.test.mjs','.test/fleetFinish.test.mjs','src/belle/radioBass.test.mjs',
  'src/belle/hydraulicTrunk.test.mjs','src/belle/fleetwoodDisplay.test.mjs','src/belle/cadillacUnderbody.test.mjs']){
  const registration="'"+entry+"',";
  assert.throws(()=>projectRecoveryRunner(runner.replace(registration,'')));
  assert.throws(()=>projectRecoveryRunner(runner.replace(registration,"'different.test.mjs',")));
  const duplicate=runner.replace(registration,registration+registration);
  assert.throws(()=>assert.equal(hash(projectRecoveryRunner(duplicate)),hash(projectRecoveryRunner(runner))));
 }
});

test('additive UUID registrations cannot hide changed, missing or duplicated original runner entries',async()=>{
 const runner=await readFile(new URL('../run-tests.mjs',import.meta.url),'utf8');
 for(const entry of ["'src/belle/secureRandomUuid.test.ts',","'.test/secureRandomUuid.test.mjs',"]){
  assert.throws(()=>projectRecoveryRunner(runner.replace(entry,'')));
  assert.throws(()=>projectRecoveryRunner(runner.replace(entry,entry.replace('secureRandomUuid','differentUuid'))));
  const duplicated=projectRecoveryRunner(runner.replace(entry,entry+entry));
  assert.notEqual(hash(duplicated),hash(projectRecoveryRunner(runner)),'Duplicate registrations must remain visible to the historical byte check');
 }
 const original="'scripts/staged-landmark-walk-proof.test.mjs',";
 assert.throws(()=>projectRecoveryRunner(runner.replace(original,'')),'An original native collision test must never disappear');
});

test('the app pose/collider producer and triangle mathematics remain byte-identical',async()=>{
 for(const[path,expected]of[['../src/belle/stagedLandmarkProof.ts','fd17a32138dffe1b9ee107f0deebc81c6afdee168b6a2a4f2d21bc5814430d93'],
  ['../src/belle/visibleTriangleSweep.ts','a2c9800e14ef2982e76656296a1a379269000a8175a4699cd48d00c7fa96532f']]){
  assert.equal(hash(await readFile(new URL(path,import.meta.url))),expected);
 }
 assert.equal(hash(readBrowserContactSnapshot.toString()),binding.browserCallbackSha256);
 assert.equal(assertBrowserContactIdentity(withSyntheticIdentity().after,binding)[2],nativeCos);
});

test('committed source binding follows new commit identities with the same tree and rejects stale or modified source',async()=>{
 const root=await mkdtemp(resolve(tmpdir(),'staged-contact-binding-'));
 const game=resolve(root,'lottominded-ultra.io/games/gothtechnology2/belle-isle-source/game');
 const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
 try{
  for(const path of Object.keys(files)){
   const target=resolve(game,path);await mkdir(dirname(target),{recursive:true});await writeFile(target,await readFile(new URL('../'+path,import.meta.url)));
  }
  git('init','--quiet','--initial-branch=upgrade-redesign-contact-identity-test');
  git('add','--','lottominded-ultra.io/games/gothtechnology2/belle-isle-source/game');
  const commit=()=>git('-c','user.name=Contact binding test','-c','user.email=contact-binding-test@example.invalid','-c','commit.gpgSign=false',
   '-c','core.hooksPath=/dev/null','commit','--quiet','--allow-empty','-m','Synthetic source-binding identity test');
  commit();const first=git('rev-parse','HEAD'),tree=git('rev-parse','HEAD^{tree}'),a=readContactIdentityBinding(game,first);
  commit();const second=git('rev-parse','HEAD'),b=readContactIdentityBinding(game,second);
  assert.notEqual(first,second);assert.equal(git('rev-parse','HEAD^{tree}'),tree);
  assert.equal(a.source,first);assert.equal(b.source,second);assert.deepEqual(a.files,b.files);assert.deepEqual(a.files,files);
  assert.equal(a.browserCallbackSha256,b.browserCallbackSha256);
  assert.throws(()=>readContactIdentityBinding(game,first),/checkout differs/);
  const driver=resolve(game,'scripts/staged-landmark-walk-proof.mjs');await writeFile(driver,(await readFile(driver))+'\n// tampered source\n');
  assert.throws(()=>readContactIdentityBinding(game,second),/script differs from the committed source/);
 }finally{await rm(root,{recursive:true,force:true});}
});
