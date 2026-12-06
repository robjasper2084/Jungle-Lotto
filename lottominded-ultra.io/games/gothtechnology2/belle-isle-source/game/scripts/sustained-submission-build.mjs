/** Current sustained-driver provenance; historical trace pins remain unchanged. */
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdir,readFile,writeFile,lstat} from 'node:fs/promises';
import {resolve,relative} from 'node:path';
import {sourcePin,buildInventory,generatedTimingReceipt,sha256,gitBlob,RECEIPT as LEGACY_RECEIPT} from './sustained-trace-contract.mjs';

// Byte-identical on main 2118a2a7, recovery 2f61907 and recovery 115c1e9.
export const CURRENT_HARNESS_BLOB='98b3746fbee0366667bc25499fbb77503eccb33f';
export const CURRENT_HARNESS_SHA256='af127dc6c1ce381f8455154fa87748999ae81bfcaca3fb368f1fc2befd35cb94';
export const SUBMISSION_RECEIPT='belle-submission-build-receipt.json';
const INPUTS='output/sustained-submission/build-inputs.json';
export const SUBMISSION_COLLECTOR_FILES=Object.freeze([
 'scripts/sustained-submission-preload.mjs','scripts/sustained-submission-observer.mjs',
 'scripts/sustained-submission-contract.mjs','scripts/sustained-submission-build.mjs',
 'scripts/sustained-trace-contract.mjs','scripts/sustained-trace-observer.mjs',
 'src/belle/renderSubmissionDiagnostics.ts',
]);
export async function submissionCollectorInventory(game){
 return Promise.all(SUBMISSION_COLLECTOR_FILES.map(async file=>{const bytes=await readFile(resolve(game,file));return {file,bytes:bytes.length,sha256:sha256(bytes),gitBlob:gitBlob(bytes)};}));
}
async function harnessReceipt(game){
 const bytes=await readFile(resolve(game,'scripts/sustained-ride-profile.mjs'));
 assert.equal(gitBlob(bytes),CURRENT_HARNESS_BLOB,'Current original driver changed');
 assert.equal(sha256(bytes),CURRENT_HARNESS_SHA256,'Current original driver SHA-256 changed');
 return {gitBlob:gitBlob(bytes),sha256:sha256(bytes),bytes:bytes.length};
}
async function inventory(game){
 // The generic helper excludes its own historical receipt. Reject that file
 // here so the only un-hashed file in this artifact is our self-receipt.
 try{await lstat(resolve(game,'dist',LEGACY_RECEIPT));throw Error('Unexpected historical trace receipt in this build');}
 catch(error){if(error.code!=='ENOENT')throw error;}
 return(await buildInventory(resolve(game,'dist'))).filter(row=>row.file!==SUBMISSION_RECEIPT);
}
const git=(game,args)=>execFileSync('git',args,{cwd:game});
function timingSource(game,head){
 const root=git(game,['rev-parse','--show-toplevel']).toString().trim();
 const file=relative(root,resolve(game,'../research/street-detail-stats.json')).split('\\').join('/');
 return {root,file,before:git(game,['show',head+':'+file])};
}
export async function writeSubmissionInputs(game){
 const pin=sourcePin(game);assert.deepEqual(pin.modifiedTrackedFiles,[],'Build inputs must be clean');await harnessReceipt(game);
 await mkdir(resolve(game,'output/sustained-submission'),{recursive:true});await writeFile(resolve(game,INPUTS),JSON.stringify(pin,null,2)+'\n');return pin;
}
export async function writeSubmissionReceipt(game){
 const source=sourcePin(game),buildInputs=JSON.parse(await readFile(resolve(game,INPUTS),'utf8'));
 assert.deepEqual(buildInputs.modifiedTrackedFiles,[],'Build did not start from clean source');
 for(const key of ['head','tree'])assert.equal(source[key],buildInputs[key],'Source changed during build');
 const timing=timingSource(game,source.head);
 assert.ok(source.modifiedTrackedFiles.every(file=>file===timing.file),'Unexpected tracked build change');
 const files=await inventory(game);
 assert.ok(files.some(row=>row.file==='index.html')&&files.some(row=>row.file==='asset-manifest.json'),'Incomplete build');
 assert.ok(!files.some(row=>row.file.startsWith('belle/staged-architecture/')),'Keep the original default build');
 const receipt={version:1,...buildInputs,buildInputs,harness:await harnessReceipt(game),collectors:await submissionCollectorInventory(game),files,
  generatedTiming:{file:timing.file,...generatedTimingReceipt(timing.before,await readFile(resolve(timing.root,timing.file)))},defaultArchitecture:true,buildWorkflowSha:process.env.GITHUB_SHA??null};
 await writeFile(resolve(game,'dist',SUBMISSION_RECEIPT),JSON.stringify(receipt,null,2)+'\n');return receipt;
}
export async function verifySubmissionReceipt(game,receipt){
 const pin=sourcePin(game);assert.deepEqual(pin.modifiedTrackedFiles,[],'Native source checkout must be clean');
 const actual={...pin,harness:await harnessReceipt(game),collectors:await submissionCollectorInventory(game),files:await inventory(game),defaultArchitecture:true};
 for(const key of ['head','tree','harness','collectors','files','defaultArchitecture'])assert.deepEqual(actual[key],receipt[key],'Build/source mismatch: '+key);
 assert.deepEqual(receipt.buildInputs,pin,'Clean build-input provenance mismatch');
 assert.ok(!actual.files.some(row=>row.file.startsWith('belle/staged-architecture/')),'Expected original default build');
 const timing=timingSource(game,pin.head),recorded=receipt.generatedTiming;
 assert.equal(recorded?.file,timing.file);assert.equal(timing.before.toString(),recorded.beforeText,'Generated timing is not from the pinned source');
 assert.deepEqual(generatedTimingReceipt(timing.before,Buffer.from(recorded.afterText)),(({file,...rest})=>rest)(recorded),'Generated timing change is not isolated');
 assert.equal(pin.head,process.env.GITHUB_SHA,'Original report GITHUB_SHA must identify the actual checkout');
 return {...actual,buildInputs:receipt.buildInputs,generatedTiming:recorded};
}
