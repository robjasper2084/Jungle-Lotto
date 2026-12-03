/** Diagnostic launcher. Import the unchanged preview harness, then bind its report. */
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,readdir,readFile,writeFile} from 'node:fs/promises';
import {writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {hydroSourcePin,nativeHydroLane,installHydroTrace} from './hydrofest-trace-observer.mjs';

export function freshHydroReportDirectory(before,after,device){
 const previous=new Set(before),prefix=device+'-bundled-review-';
 const added=after.filter(name=>!previous.has(name)&&name.startsWith(prefix));
 assert.equal(added.length,1,'Expected exactly one newly created original Hydrofest report directory');
 assert.match(added[0],/^[a-z0-9TZ.:-]+$/i,'Invalid report directory name');
 return added[0];
}

export async function runHydroStallTrace(){
 const game=resolve(import.meta.dirname,'..'),device=process.env.HYDROFEST_DEVICE||'desktop';
 const lane=nativeHydroLane(process.platform,device),port=Number(process.env.HYDROFEST_PORT||8309);
 const output=resolve(game,'output/hydrofest-stall-trace',device+'-'+new Date().toISOString().replace(/[:.]/g,'-'));
 await mkdir(output,{recursive:true});let observer;
 const save=(name,value)=>writeFile(resolve(output,name),JSON.stringify(value,null,2)+'\n');
 process.once('exit',code=>writeFileSync(resolve(output,'process-exit.json'),JSON.stringify({code,diagnosticOnly:true,releaseAcceptance:false,
  collectionComplete:observer?.evidence.verdict?.collectionComplete??false,originalHarnessPassed:observer?.evidence.verdict?.originalHarnessPassed??null},null,2)+'\n'));
 try{
  assert.notEqual(process.env.HYDROFEST_SOFTWARE,'1','A software renderer cannot provide native stall attribution');
  assert.ok(!process.env.HYDROFEST_REVIEW_ZIP,'This diagnostic pins the bundled reviewed fleet');
  assert.equal(process.env.HYDROFEST_FLEET||'bundled','bundled','This diagnostic pins the original bundled-fleet lane');
  assert.ok(Number.isInteger(port)&&port>=1024&&port<=65535,'Invalid preview port');
  const source=await hydroSourcePin(game);
  if(process.env.HYDROFEST_SOURCE_SHA)assert.equal(process.env.HYDROFEST_SOURCE_SHA,source.head,'Requested source does not match checkout');
  process.env.HYDROFEST_SOURCE_SHA=source.head;
  await save('source-receipt.json',source);
  const require=createRequire(resolve(game,'../../package.json')),{chromium}=require('@playwright/test');
  const reportRoot=resolve(game,'output/hydrofest-browser');
  const list=async()=>{try{return (await readdir(reportRoot,{withFileTypes:true})).filter(item=>item.isDirectory()).map(item=>item.name);}catch(error){if(error.code==='ENOENT')return [];throw error;}};
  const before=await list();
  observer=await installHydroTrace(chromium,{game,output,source,lane,port});
  try{await import('./hydrofest-browser-review.mjs');}catch(error){observer.fail(error);process.exitCode=process.exitCode||1;}
  // The original harness closes Chrome before writing report.json. Only bind
  // that report after its top-level execution has returned; never use stale data.
  let reportBytes=null;
  try{const directory=freshHydroReportDirectory(before,await list(),device);reportBytes=await readFile(resolve(reportRoot,directory,'report.json'));
   observer.evidence.originalOutputDirectory=resolve(reportRoot,directory);
  }catch(error){observer.fail(error);}
  const evidence=await observer.finalize(reportBytes);
  if(!evidence.verdict.collectionComplete||evidence.verdict.originalHarnessPassed!==true)process.exitCode=process.exitCode||1;
  console.log(JSON.stringify({output,source:source.head,diagnosticOnly:true,releaseAcceptance:false,
   collectionComplete:evidence.verdict.collectionComplete,originalHarnessPassed:evidence.verdict.originalHarnessPassed,
   errors:evidence.verdict.errors},null,2));
  return evidence;
 }catch(error){
  process.exitCode=process.exitCode||1;await save('launcher-failure.json',{diagnosticOnly:true,releaseAcceptance:false,error:error.stack||String(error)});
  if(observer){observer.fail(error);await observer.finishCapture().catch(()=>{});}
  throw error;
 }
}

if(resolve(process.argv[1]||'')===fileURLToPath(import.meta.url))await runHydroStallTrace();
