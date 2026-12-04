/** Opt-in native trace around the byte-pinned original driver; no driver replacement. */
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {failExit} from './sustained-trace-contract.mjs';
import {CURRENT_TRACE_BRANCH,CURRENT_TRACE_RECEIPT,currentTraceLane,
 writeCurrentTraceInputs,writeCurrentTraceReceipt,verifyCurrentTraceReceipt} from './current-sustained-trace-contract.mjs';
import {installCurrentSustainedTrace} from './current-sustained-trace-observer.mjs';

const game=resolve(import.meta.dirname,'..');
if(resolve(process.argv[1]||'')===fileURLToPath(import.meta.url)&&['--write-build-inputs','--write-build-receipt'].includes(process.argv[2])){
 const receipt=await(process.argv[2]==='--write-build-inputs'?writeCurrentTraceInputs:writeCurrentTraceReceipt)(game);
 console.log(JSON.stringify({head:receipt.head,tree:receipt.tree,files:receipt.files?.length??null,diagnosticOnly:true,releaseAcceptance:false}));
}else{
 const output=resolve(game,'output/current-sustained-trace/full/desktop');await mkdir(output,{recursive:true});
 let observer;
 process.on('exit',code=>writeFileSync(resolve(output,'process-exit.json'),JSON.stringify({code,diagnosticOnly:true,releaseAcceptance:false,
  collectionComplete:observer?.evidence.verdict?.collectionComplete??false,originalHarnessPassed:observer?.evidence.verdict?.originalHarnessPassed??null},null,2)+'\n'));
 try{
  assert.equal(process.platform,'darwin','Native macOS Apple Metal is required');
  assert.equal(resolve(process.argv[1]||''),resolve(game,'scripts/sustained-ride-profile.mjs'),'Run the unchanged original driver entry point');
  assert.ok(['push','workflow_dispatch'].includes(process.env.GITHUB_EVENT_NAME),'Use a branch-head push or dispatch, never a relabeled PR merge');
  assert.equal(process.env.GITHUB_REF,'refs/heads/'+CURRENT_TRACE_BRANCH,'This diagnostic is isolated to its dedicated branch');
  currentTraceLane(process.env);
  const receipt=JSON.parse(await readFile(resolve(game,'dist',CURRENT_TRACE_RECEIPT),'utf8')),source=await verifyCurrentTraceReceipt(game,receipt);
  const require=createRequire(resolve(game,'../../package.json')),{chromium}=require('@playwright/test');
  observer=await installCurrentSustainedTrace(chromium,{game,output,source,onFailure:()=>{process.exitCode=failExit(process.exitCode);}});
 }catch(error){
  await writeFile(resolve(output,'preload-failure.json'),JSON.stringify({diagnosticOnly:true,releaseAcceptance:false,error:error.stack||String(error)},null,2)+'\n');throw error;
 }
}
