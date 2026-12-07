/** Enable the app's existing opt-in observer while preserving the original driver. */
import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {observeMethod} from './sustained-trace-observer.mjs';
import {sha256} from './sustained-trace-contract.mjs';
import {submissionCollectorInventory} from './sustained-submission-build.mjs';
import {submissionNavigation,submissionVerdict,SUBMISSION_LIMITATIONS} from './sustained-submission-contract.mjs';

const save=(path,value)=>writeFile(path,JSON.stringify(value,null,2)+'\n');
const errorText=error=>error?.stack||String(error);
const responseBodyTimeoutMs=30000;

export async function submissionResponseBody(response,timeoutMs=responseBodyTimeoutMs){
 let timer;
 try{return await Promise.race([response.body(),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Browser response body observation timed out')),timeoutMs);})]);}
 finally{clearTimeout(timer);}
}

export function installSubmissionMarkers(){
 const markers=[],errors=[];let started=false,finished=false,droppedMarkers=0;
 const record=(label,event)=>{
  try{if(markers.length>=8){droppedMarkers++;return;}markers.push({label,trusted:event.isTrusted===true,atMs:performance.now()});}
  catch(error){errors.push(String(error));}
 };
 document.addEventListener('click',event=>{
  if(event.isTrusted&&!started&&event.target?.closest?.('#ride-profile button')?.textContent?.startsWith('Start')){started=true;record('profile-start-click',event);}
 },true);
 document.addEventListener('keydown',event=>{
  if(event.isTrusted&&started&&!finished&&event.code==='KeyW'&&!markers.some(row=>row.label==='first-w-keydown'))record('first-w-keydown',event);
 },true);
 document.addEventListener('keyup',event=>{
  if(event.isTrusted&&started&&!finished&&event.code==='KeyW'){finished=true;record('w-keyup',event);}
 },true);
 Object.defineProperty(window,'__belleSubmissionEvidence',{configurable:false,value:()=>({url:location.href,
  viewport:[innerWidth,innerHeight,devicePixelRatio],markers:markers.map(row=>({...row})),errors:[...errors],droppedMarkers})});
}

/** The only request change is an explicit observer query; native options survive. */
export function wrapSubmissionNavigation(page,mode,record){
 const original=page.goto,own=Object.getOwnPropertyDescriptor(page,'goto');
 const wrapped=function(...args){
  const url=submissionNavigation(args[0],mode);record({originalUrl:args[0],url});
  return Reflect.apply(original,this,[url,...args.slice(1)]);
 };
 Object.defineProperty(page,'goto',{configurable:true,writable:true,value:wrapped});
 return ()=>{if(page.goto!==wrapped)return;if(own)Object.defineProperty(page,'goto',own);else delete page.goto;};
}

export async function installSustainedSubmission(chromium,{game,output,source,lane,onFailure=()=>{}}){
 await mkdir(output,{recursive:true});
 const collectorFiles=await submissionCollectorInventory(game);
 const evidence={version:1,diagnosticOnly:true,releaseAcceptance:false,status:'starting',source,lane,
  collectorFiles,responseWindow:{start:'source navigation',end:null,bodyTimeoutMs:responseBodyTimeoutMs},limitations:[...SUBMISSION_LIMITATIONS],errors:[],launches:[],pages:[],navigations:[],receipts:[],pageEvidence:null,verdict:null};
 const fail=error=>{evidence.errors.push(errorText(error));onFailure(error);};
 const pending=new Set();let gamePage,profileAtKeyup,keyupCaptured=false,finishing,responsesOpen=true;
 await save(resolve(output,'submission-evidence.json'),evidence);

 async function captureKeyup(){
  if(keyupCaptured)return;keyupCaptured=true;responsesOpen=false;
  evidence.responseWindow.end='trusted W-keyup';
  const value=await gamePage.evaluate(()=>({page:window.__belleSubmissionEvidence?.()??null,
   raw:document.querySelector('#ride-profile textarea')?.value??null}));
  assert.ok(value.page&&typeof value.raw==='string'&&value.raw.length,'Trusted keyup did not produce the existing profile');
  evidence.pageEvidence={...value.page,originalUrl:evidence.navigations[0]?.originalUrl};
  profileAtKeyup=JSON.parse(value.raw);
  await writeFile(resolve(output,'profile-at-keyup.json'),value.raw+'\n');
  await save(resolve(output,'trusted-input.json'),evidence.pageEvidence);
 }
 async function finish(){
  if(finishing)return finishing;
  finishing=(async()=>{
   // Freeze intake before draining. Every accepted response either contributes
   // a bound receipt or a retained error before the verdict is serialized.
   responsesOpen=false;
   evidence.responseWindow.end??='browser close after original driver report';
   await Promise.allSettled([...pending]);
   let report=null;
   try{
    const bytes=await readFile(resolve(game,'output/sustained-profile',lane.mode,lane.device,'report.json'));
    report=JSON.parse(bytes);evidence.originalReportSha256=sha256(bytes);
    await writeFile(resolve(output,'original-report.json'),bytes);
   }catch(error){fail(error);}
   if(evidence.launches.length!==1||evidence.pages.filter(row=>row.observedGame).length!==1||evidence.navigations.length!==1)fail(Error('Expected one unchanged native launch and one observed source page'));
   evidence.verdict=submissionVerdict({source,lane,report,pageEvidence:evidence.pageEvidence,profileAtKeyup,receipts:evidence.receipts,errors:evidence.errors});
   if(!evidence.verdict.collectionComplete)onFailure(Error('Submission evidence incomplete'));
   evidence.status='finished';
   await save(resolve(output,'submission-evidence.json'),evidence);
   await save(resolve(output,'named-submission.json'),{diagnosticOnly:true,releaseAcceptance:false,
    sourceHead:source.head,sourceTree:source.tree,limitations:[...SUBMISSION_LIMITATIONS],verdict:evidence.verdict,
    coverage:report?.profile?.submissionInstrumentation??null,totals:report?.profile?.submissionDiagnostics??null,
    topRenderWork:report?.profile?.renderDiagnostics?.topRenderWork??null,slowFrames:report?.profile?.slowFrames??null});
  })();return finishing;
 }
 observeMethod(chromium,'launch',{onError:fail,after:async(browser,args)=>{
  evidence.launches.push(args[0]);
  observeMethod(browser,'close',{before:finish,onError:fail});
  assert.deepEqual(args,[{channel:'chrome',headless:false,args:['--enable-gpu','--use-gl=angle','--use-angle=metal']}],'Original native launch options changed');
  observeMethod(browser,'newPage',{onError:fail,after:async(page,args)=>{
   const entry={options:args[0]??null,observedGame:false};evidence.pages.push(entry);
   const [width,height]=lane.viewport;
   if(args[0]?.viewport?.width!==width||args[0]?.viewport?.height!==height)return;
   assert.ok(!gamePage,'Multiple observed game pages');
   assert.deepEqual(args,[{viewport:{width,height},deviceScaleFactor:1,isMobile:lane.device==='phone',hasTouch:lane.device==='phone',reducedMotion:'reduce'}],'Original native page options changed');
   gamePage=page;entry.observedGame=true;
   await page.addInitScript(installSubmissionMarkers);
   wrapSubmissionNavigation(page,lane.mode,row=>evidence.navigations.push(row));
   observeMethod(page.keyboard,'up',{onError:fail,after:async(_result,args)=>{if(args[0]==='w')await captureKeyup();}});
   page.on('response',response=>{
    if(!responsesOpen)return;
    const url=new URL(response.url());
    if(url.hostname!=='127.0.0.1'||!(url.pathname==='/'||url.pathname.endsWith('.js')))return;
    const task=(async()=>{
     const file=url.pathname==='/'?'index.html':decodeURIComponent(url.pathname).slice(1),expected=source.files.find(row=>row.file===file);
     assert.ok(expected,'Unbound application response: '+file);assert.equal(response.status(),200,'Application response failed');
     const bytes=await submissionResponseBody(response);assert.equal(bytes.length,expected.bytes,'Application response length mismatch');assert.equal(sha256(bytes),expected.sha256,'Browser response/build hash mismatch');
     const retained='responses/'+expected.sha256+(file.endsWith('.js')?'.js':'.html');
     await mkdir(resolve(output,'responses'),{recursive:true});await writeFile(resolve(output,retained),bytes);
     evidence.receipts.push({file,bytes:bytes.length,sha256:expected.sha256,url:response.url(),retained,receivedBy:'browser-response-body'});
    })().catch(fail);pending.add(task);task.finally(()=>pending.delete(task));
   });
  }});
 }});
 return {evidence,finish};
}
