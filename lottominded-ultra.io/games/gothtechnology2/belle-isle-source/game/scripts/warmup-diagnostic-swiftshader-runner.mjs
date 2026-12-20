/** Manual supplemental SwiftShader probe. The protected real-game driver is run unchanged. */
import {execFileSync,spawn} from 'node:child_process';
import {readFile,writeFile,readdir,realpath,mkdir,mkdtemp} from 'node:fs/promises';
import {resolve,relative,dirname,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {digest} from './warmup-diagnostic-source.mjs';

const rootPath='lottominded-ultra.io/games/gothtechnology2';
const gamePath=rootPath+'/belle-isle-source/game';
const driverPath=rootPath+'/greater-detroit-graphics/scripts/captureVisualEvidence.mjs';
const workflowPath='.github/workflows/gds-real-capture.yml';
const driverSha256='4bdf5c0e37520dc244f43bad8719c3086b115c777a208c8255a0553a0dde8d38';
const workflowSha256='0b80712a8d95e51f83cc637ecb1eb06f1021e3b6c0bd273878e5019d8758cdb9';
const expectedTransforms=['src/belle/rideShadowWarmup.ts','src/belle/main.ts','src/belle/landmarkPrograms.ts','src/belle/startupWork.ts','src/belle/detroitAssets.ts'].sort();
const labels=['before-default','after-gds-photo'];
const authoringGame=resolve(import.meta.dirname,'..');
const marker='warmup-diagnostic-source.json';
const provenanceError=message=>Error('Diagnostic provenance: '+message);
const sha=value=>typeof value==='string'&&/^[0-9a-f]{64}$/.test(value);
const head=(root)=>execFileSync('git',['-C',root,'rev-parse','HEAD'],{encoding:'utf8'}).trim();
const tracked=(root,revision,path)=>execFileSync('git',['-C',root,'show',revision+':'+path],{maxBuffer:8*1024*1024});
async function inside(root,path){
 const file=await realpath(resolve(root,path));
 if(!file.startsWith(root+sep))throw provenanceError('path escapes isolated copy: '+path);
 return file;
}
async function sealedScripts(dist){
 const assets=await inside(dist,'assets'),files=[];
 async function walk(directory){
  for(const entry of await readdir(directory,{withFileTypes:true})){
   const path=resolve(directory,entry.name);
   if(entry.isDirectory())await walk(path);
   else if(entry.isSymbolicLink())throw provenanceError('symlink in diagnostic bundle: '+path);
   else if(entry.isFile()&&entry.name.endsWith('.js'))
    files.push({path:relative(dist,path).split(sep).join('/'),sha256:digest(await readFile(path))});
  }
 }
 await walk(assets);
 if(!files.length)throw provenanceError('no sealed JavaScript assets');
 return files.sort((a,b)=>a.path.localeCompare(b.path));
}
export async function verify(worktree,expected){
 if(!/^[0-9a-f]{40}$/.test(expected??''))throw provenanceError('explicit full source SHA required');
 const root=await realpath(worktree),game=await inside(root,gamePath);
 if(game===await realpath(authoringGame)||head(root)!==expected)throw provenanceError('source copy is not the requested separate checkout');
 const driver=await inside(root,driverPath),workflow=await inside(root,workflowPath),dist=await inside(game,'dist');
 for(const [path,file,hash] of [[driverPath,driver,driverSha256],[workflowPath,workflow,workflowSha256]]){
  const bytes=await readFile(file);
  if(digest(bytes)!==hash||!bytes.equals(tracked(root,expected,path)))throw provenanceError('protected file changed: '+path);
 }
 const provenance=JSON.parse(await readFile(await inside(dist,marker),'utf8'));
 if(!provenance.diagnosticOnly||provenance.releaseAcceptance!==false||provenance.sourceHead!==expected||
  provenance.authoringHead!==head(authoringGame)||provenance.invariant?.fenceWindowMs!==3000||
  provenance.invariant?.forceBridge!==false||provenance.invariant?.qualityOverride!==false||
  provenance.invariant?.additionalGpuCommandsDuringCapture!==false)
  throw provenanceError('seal, authoring revision or original readiness invariants mismatch');
 const probe=await realpath(resolve(import.meta.dirname,'warmup-diagnostic-probe.js'));
 const probeHash=digest(await readFile(probe));
 if(provenance.probeSha256!==probeHash)throw provenanceError('observer digest mismatch');
 const paths=provenance.files?.map(file=>file.path).sort()??[];
 if(JSON.stringify(paths)!==JSON.stringify(expectedTransforms))throw provenanceError('transformed source inventory mismatch');
 for(const file of provenance.files){
  if(!sha(file.originalSha256)||!sha(file.transformedSha256)||
   digest(tracked(root,expected,gamePath+'/'+file.path))!==file.originalSha256||
   digest(await readFile(await inside(game,file.path)))!==file.transformedSha256)
   throw provenanceError('transformed source changed: '+file.path);
 }
 if(digest(await readFile(await inside(dist,'index.html')))!==provenance.build?.indexSha256)
  throw provenanceError('diagnostic index digest mismatch');
 const scripts=await sealedScripts(dist);
 if(JSON.stringify(provenance.build?.scripts)!==JSON.stringify(scripts))throw provenanceError('diagnostic JavaScript inventory/digests mismatch');
 return {root,game,driver,probe,probeHash,provenance};
}
async function json(path){return JSON.parse(await readFile(path,'utf8'));}
function runDriver(driver,env){
 return new Promise(resolveResult=>{
  const preload=resolve(import.meta.dirname,'warmup-diagnostic-swiftshader-preload.cjs');
  const child=spawn(process.execPath,['--require',preload,driver],{cwd:dirname(dirname(driver)),env,stdio:'inherit'});
  let spawnError=null;
  child.once('error',error=>{spawnError=String(error);});
  child.once('close',(code,signal)=>resolveResult({code,signal,spawnError}));
 });
}
export async function run(worktree,expected){
 // Do not inherit optional Node code injection into the protected subprocess.
 if(process.env.NODE_OPTIONS||process.env.NODE_PATH)throw Error('Unset NODE_OPTIONS and NODE_PATH for the exact diagnostic driver');
 const verified=await verify(worktree,expected);
 const outputRoot=resolve(authoringGame,'output/warmup-diagnostic-swiftshader');
 await mkdir(outputRoot,{recursive:true});
 const output=await mkdtemp(resolve(outputRoot,expected+'-'));
 const original=resolve(output,'original-driver'),receipts=resolve(output,'probe-receipts');
 await mkdir(original);await mkdir(receipts);
 const report={diagnosticOnly:true,releaseAcceptance:false,sourceHead:expected,
  authoringHead:verified.provenance.authoringHead,driverSha256,workflowSha256,probeSha256:verified.probeHash,
  scope:'Instrumented separate build. Protected GDS driver executes unchanged; raw driver report and images here are diagnostic only, never original release evidence. No additional GL query/draw/fence. CPU observer overhead and post-case receipt read can affect timings and time between cases.',
  provenance:verified.provenance,originalDriverExit:null,originalDriverReport:null,probeReceipts:[],errors:[],observationComplete:false,targetBeforeDepthFailureReproduced:false};
 const reportFile=resolve(output,'diagnostic.json');
 const save=()=>writeFile(reportFile,JSON.stringify(report,null,2)+'\n');
 await save();
 report.originalDriverExit=await runDriver(verified.driver,{...process.env,
  GDS_GAME:'belle',GDS_CANDIDATE_SHA:expected,GDS_CAPTURE_OUTPUT:original,
  BELLE_GDS_DIAGNOSTIC_MODE:'sealed-swiftshader-only',BELLE_GDS_DIAGNOSTIC_DRIVER:verified.driver,
  BELLE_GDS_DIAGNOSTIC_RECEIPTS:receipts,BELLE_GDS_DIAGNOSTIC_PROBE:verified.probe,
  BELLE_GDS_DIAGNOSTIC_PROBE_SHA256:verified.probeHash});
 try{
  const raw=await json(resolve(original,'report.json'));
  if(raw.game!=='belle'||raw.head!==expected||JSON.stringify(raw.cases?.map(row=>row.label))!==JSON.stringify(labels))
   throw Error('Original driver report identity or case order mismatch');
  report.originalDriverReport={path:'original-driver/report.json',passed:raw.passed,errors:raw.errors,browser:raw.browser,
   cases:raw.cases.map(row=>({label:row.label,errors:row.errors,consoleErrors:row.consoleErrors,screenshot:row.screenshot,pose:row.pose}))};
  const before=raw.cases[0];
  // A complete diagnostic observation is not necessarily a reproduction.
  // Only classify the archived stage when the real driver reports the exact
  // original before-depth receipt and still has no default image.
  const timeoutPrefix='BELLE_WARMUP_TIMEOUT ';
  const failure=(before.consoleErrors??[]).flatMap(message=>{
   if(!message.startsWith(timeoutPrefix))return [];
   try{return [JSON.parse(message.slice(timeoutPrefix.length))];}catch{return [];}
  }).find(receipt=>receipt.failedBatch?.phase==='before-depth'&&receipt.passCount===0);
  if(failure)report.beforeDepthFailureReceipt=failure;
  const postClickWait=(before.errors??[]).some(message=>message.includes('page.waitForFunction')&&message.includes('90000ms'));
  report.beforeDepthDriverFailure=!before.screenshot&&!!failure&&postClickWait;
  if((report.originalDriverExit.code===0)!==(raw.passed===true))report.errors.push('Original driver exit/report disagree');
 }catch(error){report.errors.push('Driver report: '+String(error));}
 try{
  const launch=await json(resolve(receipts,'launch.json'));
  if(!launch.diagnosticOnly||launch.releaseAcceptance!==false||launch.driverSha256!==driverSha256)
   throw Error('Original launch identity not recorded');
  report.launch=launch;
 }catch(error){report.errors.push('Launch receipt: '+String(error));}
 for(let i=0;i<labels.length;i++){
  const file=String(i+1).padStart(2,'0')+'-'+labels[i]+'.json';
  try{
   const row=await json(resolve(receipts,file)),probe=row.afterDriver?.probe;
   report.probeReceipts.push({path:'probe-receipts/'+file,label:row.label,errors:row.errors,
    records:probe?.records?.length??null,cameraPreparations:probe?.cameraPreparations?.length??null});
   if(row.index!==i||row.label!==labels[i]||!row.diagnosticOnly||row.releaseAcceptance!==false||!row.initialization||
    row.errors?.length!==0||!probe?.diagnosticOnly||probe.releaseAcceptance!==false||probe.active||
    probe.errors?.length!==0||!probe.records?.length)
    throw Error('Incomplete or invalid observer receipt');
   if(i===0&&report.beforeDepthDriverFailure&&probe.cameraPreparations?.length)report.targetBeforeDepthFailureReproduced=true;
  }catch(error){report.errors.push(labels[i]+': '+String(error));}
 }
 report.observationComplete=report.errors.length===0;
 await save();
 const driverCode=report.originalDriverExit.code;
 // Retain the exact nonzero driver status. If the driver passed but
 // observations are invalid, fail this diagnostic independently with 2.
 const exitCode=driverCode===null?2:driverCode!==0?driverCode:report.observationComplete?0:2;
 console.log(JSON.stringify({diagnosticOnly:true,releaseAcceptance:false,output,sourceHead:expected,originalDriverExit:report.originalDriverExit,
  observationComplete:report.observationComplete,targetBeforeDepthFailureReproduced:report.targetBeforeDepthFailureReproduced,errors:report.errors,exitCode}));
 return {report,output,exitCode};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const [worktree,expected,...extra]=process.argv.slice(2);
 if(!worktree||!expected||extra.length)throw Error('Usage: warmup-diagnostic-swiftshader-runner.mjs SEPARATE_SOURCE_CHECKOUT EXACT_SOURCE_SHA');
 const result=await run(worktree,expected);
 process.exitCode=result.exitCode;
}
