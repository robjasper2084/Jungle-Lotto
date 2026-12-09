/** iPad Pro 11-inch browser/Metal emulation, NOT physical M1 iPad certification.
 * Derives one temporary script from the immutable original native ride driver.
 * The game, W-keyup, original physics and >250ms / 50ms limits are untouched.
 */
import {readFile,writeFile,unlink,mkdir} from 'node:fs/promises';
import {spawn,execFileSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {resolve,dirname} from 'node:path';
import {pathToFileURL} from 'node:url';

export const originalDriverBlob='98b3746fbee0366667bc25499fbb77503eccb33f';
const replacements=[
 [
  "const device=process.env.BELLE_PROFILE_DEVICE==='phone'?'phone':'desktop';",
  "const device=process.env.BELLE_PROFILE_DEVICE==='ipad'?'ipad':process.env.BELLE_PROFILE_DEVICE==='phone'?'phone':'desktop';"
 ],
 [
  "const viewport=device==='phone'?{width:390,height:844}:{width:1440,height:900};",
  "const viewport=device==='ipad'?{width:834,height:1194}:device==='phone'?{width:390,height:844}:{width:1440,height:900};"
 ],
 [
  "page=await browser.newPage({viewport,deviceScaleFactor:1,isMobile:device==='phone',hasTouch:device==='phone',reducedMotion:'reduce'});",
  "page=await browser.newPage({viewport,deviceScaleFactor:device==='ipad'?2:1,isMobile:device==='phone'||device==='ipad',hasTouch:device==='phone'||device==='ipad',reducedMotion:'reduce'});"
 ],
];

export function deriveIpadEmulation(original){
 let derived=original;
 for(const [before,after] of replacements){
  if(derived.split(before).length!==2)throw Error('Unrecognized original driver contract: '+before);
  derived=derived.replace(before,after);
 }
 let restored=derived;
 for(const [before,after] of replacements){
  if(restored.split(after).length!==2)throw Error('iPad driver is not reversible');
  restored=restored.replace(after,before);
 }
 if(restored!==original)throw Error('Derived iPad script changed another original driver byte');
 // Keep the game's existing genuinely held W input, stop/release and source.
 for(const marker of ['trusted-W-keyup',"const quality=device==='phone'?'smooth':'high';","?profile=1"]){
  if(!original.includes(marker)||!derived.includes(marker))throw Error('Original test contract lost: '+marker);
 }
 return derived;
}

async function execute(){
 const sourcePath=resolve(import.meta.dirname,'sustained-ride-profile.mjs');
 const game=resolve(import.meta.dirname,'..');
 const blob=execFileSync('git',['hash-object',sourcePath],{cwd:game,encoding:'utf8'}).trim();
 if(blob!==originalDriverBlob)throw Error('Pinned original sustained driver changed: '+blob);
 const original=await readFile(sourcePath,'utf8'),derived=deriveIpadEmulation(original);
 const temporary=resolve(import.meta.dirname,'.ipad-emulated-'+randomUUID()+'.mjs');
 const reportDir=resolve(game,'output/sustained-profile/full/ipad');
 await mkdir(reportDir,{recursive:true});
 let status=null;
 try{
  await writeFile(temporary,derived,{flag:'wx'});
  status=await new Promise((resolveStatus,reject)=>{
   const child=spawn(process.execPath,[temporary],{cwd:game,env:{
    ...process.env,BELLE_PROFILE_DEVICE:'ipad',BELLE_PROFILE_MODE:'full',BELLE_PROFILE_SECONDS:'90'
   },stdio:'inherit'});
   child.once('error',reject);
   child.once('exit',(code,signal)=>resolveStatus(signal?1:code??1));
  });
 }finally{await unlink(temporary).catch(()=>{});}
 let evaluation={driverOriginalBlob:blob,source:process.env.GITHUB_SHA??null,
  viewportCss:[834,1194],emulatedDeviceScaleFactor:2,
  device:'iPad Pro 11-inch browser viewport and touch on macOS ANGLE Metal',
  physicalM1IpadVerified:false,releaseAccepted:false,driverExit:status,
  note:'Native macOS Apple Paravirtual GPU and Playwright touch viewport; not iPadOS/WebKit, hardware thermal or real touch GPU certification.'
 };
 try{
  const r=JSON.parse(await readFile(resolve(reportDir,'report.json'),'utf8'));
  const p=r.profile??{};
  evaluation={...evaluation,
   originalProfilePassed:r.passed===true,
   backend:r.renderBackend??null,quality:p.settingsAtStart?.quality??null,
   effectiveQuality:p.settingsAtStart?.effectiveQuality??null,
   activeSeconds:p.activeSeconds??null,movingSeconds:p.movingSeconds??null,
   p95Ms:p.metrics?.frameMs?.p95??null,maxGapMs:p.metrics?.frameMs?.max??null,
   over250ms:p.over250ms??null,stopReason:p.stopReason??null,
   contextLost:r.errors?.some(e=>/context lost|graphics interrupted/i.test(String(e)))??null};
 }catch(error){evaluation={...evaluation,missingReport:String(error)};}
 await writeFile(resolve(reportDir,'emulation-receipt.json'),JSON.stringify(evaluation,null,2)+'\n');
 console.log('iPad browser emulation (NOT physical verification):',JSON.stringify(evaluation));
 const complete=evaluation.driverExit===0&&evaluation.originalProfilePassed===true&&
  evaluation.backend==='angle-metal'&&evaluation.quality==='high'&&evaluation.effectiveQuality==='high'&&
  evaluation.activeSeconds>=90&&evaluation.p95Ms<=50&&evaluation.over250ms===0&&
  evaluation.stopReason==='trusted-W-keyup'&&evaluation.contextLost===false;
 if(!complete)process.exitCode=1;
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)
 await execute();
