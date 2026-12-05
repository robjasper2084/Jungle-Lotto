/** Separate opt-in diagnostic. Execute the unchanged original driver entry point. */
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {failExit} from './sustained-trace-contract.mjs';
import {SUBMISSION_RECEIPT,writeSubmissionInputs,writeSubmissionReceipt,verifySubmissionReceipt} from './sustained-submission-build.mjs';
import {submissionLane} from './sustained-submission-contract.mjs';
import {installSustainedSubmission} from './sustained-submission-observer.mjs';

const game=resolve(import.meta.dirname,'..');
if(resolve(process.argv[1]||'')===fileURLToPath(import.meta.url)&&['--write-build-inputs','--write-build-receipt'].includes(process.argv[2])){
 const receipt=await(process.argv[2]==='--write-build-inputs'?writeSubmissionInputs:writeSubmissionReceipt)(game);
 console.log(JSON.stringify({head:receipt.head,tree:receipt.tree,files:receipt.files?.length??null,diagnosticOnly:true}));
}else{
 const device=process.env.BELLE_PROFILE_DEVICE==='phone'?'phone':'desktop',mode=process.env.BELLE_PROFILE_MODE==='diagnostic'?'diagnostic':'full';
 const output=resolve(game,'output/sustained-submission',mode,device);await mkdir(output,{recursive:true});
 let observer;
 process.on('exit',code=>writeFileSync(resolve(output,'process-exit.json'),JSON.stringify({code,diagnosticOnly:true,releaseAcceptance:false,
  collectionComplete:observer?.evidence.verdict?.collectionComplete??false,originalHarnessPassed:observer?.evidence.verdict?.originalHarnessPassed??null},null,2)+'\n'));
 try{
  assert.equal(process.platform,'darwin','Native Apple Metal is required');
  assert.equal(resolve(process.argv[1]||''),resolve(game,'scripts/sustained-ride-profile.mjs'),'Run the unchanged original driver');
  const lane=submissionLane(process.env),receipt=JSON.parse(await readFile(resolve(game,'dist',SUBMISSION_RECEIPT),'utf8'));
  const source=await verifySubmissionReceipt(game,receipt);
  const require=createRequire(resolve(game,'../../package.json')),{chromium}=require('@playwright/test');
  observer=await installSustainedSubmission(chromium,{game,output,source,lane,onFailure:()=>{process.exitCode=failExit(process.exitCode);}});
 }catch(error){await writeFile(resolve(output,'preload-failure.json'),JSON.stringify({diagnosticOnly:true,releaseAcceptance:false,error:error.stack||String(error)},null,2)+'\n');throw error;}
}
