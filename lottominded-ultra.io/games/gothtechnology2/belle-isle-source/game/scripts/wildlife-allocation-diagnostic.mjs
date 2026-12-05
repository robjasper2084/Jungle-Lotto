/** Statistical allocation evidence for the supplemental runner only. */
import {createHash} from 'node:crypto';

export const WILDLIFE_ALLOCATION_FILE='renderer.heapprofile';
export const WILDLIFE_ALLOCATION_PARAMETERS=Object.freeze({samplingInterval:32768,
 includeObjectsCollectedByMajorGC:true,includeObjectsCollectedByMinorGC:true});
export const WILDLIFE_ALLOCATION_LIMITS=Object.freeze({commandMs:15000,maxProfileBytes:32*1024*1024});
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const errorText=error=>String(error?.stack??error);
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const natural=value=>Number.isSafeInteger(value)&&value>=0;
const finiteSize=value=>Number.isFinite(value)&&value>=0;
const hash=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const revision=value=>typeof value==='string'&&/^[a-f0-9]{40}$/.test(value);

/** Validate every returned node and sample; never repair, sort or filter them. */
export function validateWildlifeAllocationProfile(profile){
 const result={complete:false,nodes:0,samples:0,sampledBytes:0,selfBytes:0,firstOrdinal:null,lastOrdinal:null,errors:[]};
 const reject=message=>{result.errors.push(message);return result;};
 if(!object(profile)||!object(profile.head)||!Array.isArray(profile.samples))return reject('Missing allocation tree or sample array');
 const ids=new Set(),seen=new Set(),pending=[profile.head];
 while(pending.length){
  const node=pending.pop();
  if(!object(node)||seen.has(node))return reject('Allocation tree contains a missing, repeated or cyclic node');
  seen.add(node);
  if(!natural(node.id)||ids.has(node.id)||!finiteSize(node.selfSize)||!Array.isArray(node.children))return reject('Invalid or duplicate allocation node');
  const frame=node.callFrame;
  if(!object(frame)||!['functionName','scriptId','url'].every(key=>typeof frame[key]==='string')||
   !Number.isSafeInteger(frame.lineNumber)||frame.lineNumber< -1||!Number.isSafeInteger(frame.columnNumber)||frame.columnNumber< -1)
   return reject('Invalid allocation call frame');
  ids.add(node.id);result.nodes++;result.selfBytes+=node.selfSize;
  for(const child of node.children)pending.push(child);
 }
 const ordinals=new Set();
 for(const sample of profile.samples){
  if(!object(sample)||!finiteSize(sample.size)||!natural(sample.nodeId)||!ids.has(sample.nodeId)||!natural(sample.ordinal)||ordinals.has(sample.ordinal))
   return reject('Invalid allocation sample, node reference or duplicate ordinal');
  ordinals.add(sample.ordinal);result.samples++;result.sampledBytes+=sample.size;
  result.firstOrdinal=result.firstOrdinal===null?sample.ordinal:Math.min(result.firstOrdinal,sample.ordinal);
  result.lastOrdinal=result.lastOrdinal===null?sample.ordinal:Math.max(result.lastOrdinal,sample.ordinal);
 }
 if(!Number.isFinite(result.selfBytes)||!Number.isFinite(result.sampledBytes))return reject('Allocation totals overflowed');
 result.complete=true;return result;
}

/** Match exact browser URLs to already retained, byte-verified source receipts. */
export async function qualifyWildlifeAllocationSources(profile,{pageUrl,source,browserSourceVerified,browserScripts,readSource}){
 const result={complete:false,source:{commit:source?.commit??null,tree:source?.tree??null,indexSha256:source?.indexSha256??null,
  manualBuildSha256:source?.manualBuildSha256??null},receipts:[],frameMatches:[],unresolvedEmptyUrlNodes:[],unmatchedNamedNodes:[],
  sampledStacks:{withMatchedFrame:0,withoutMatchedFrame:0},allocationOriginAttributionComplete:false,errors:[],
  caveat:'Empty-URL frames remain unresolved, including possible native, anonymous and observer code. A matched ancestor is stack context, not ownership of an allocation. Source matching cannot separate observer code from production code when the runtime provides no source URL.'};
 const fail=message=>result.errors.push(message);
 if(!revision(source?.commit)||!revision(source?.tree)||!hash(source?.indexSha256)||!hash(source?.manualBuildSha256)||browserSourceVerified!==true)
  fail('Exact build and browser-source provenance are not verified');
 let base;try{base=new URL(pageUrl);}catch{fail('Missing or invalid game page URL');}
 if(!base||!/^https?:$/.test(base.protocol)||!Array.isArray(browserScripts)){fail('Missing same-origin browser source receipts');return result;}
 const receiptsByUrl=new Map(),receiptsByFile=new Map();
 for(const receipt of browserScripts){
  try{
   if(!object(receipt)||typeof receipt.file!=='string'||!hash(receipt.sha256)||!natural(receipt.bytes)||
    !new RegExp('^browser-source/'+receipt.sha256+'\\.(?:js|json|html)$').test(receipt.savedAs))throw Error('Invalid retained source receipt');
   const url=new URL(receipt.url);url.hash='';
   if(url.origin!==base.origin)throw Error('Retained source URL is not on the game origin');
   const file=url.pathname==='/'?'index.html':decodeURIComponent(url.pathname).slice(1);
   if(file!==receipt.file)throw Error('Retained source URL and file disagree');
   const prior=receiptsByFile.get(file);
   if(prior&&(prior.sha256!==receipt.sha256||prior.bytes!==receipt.bytes||prior.savedAs!==receipt.savedAs))throw Error('Conflicting retained source hashes for '+file);
   if(!prior){
    const bytes=await readSource(receipt.savedAs);
    if(bytes.length!==receipt.bytes||digest(bytes)!==receipt.sha256)throw Error('Retained browser source bytes changed: '+file);
    receiptsByFile.set(file,receipt);
   }
   const priorUrl=receiptsByUrl.get(url.href);
   if(priorUrl&&priorUrl.sha256!==receipt.sha256)throw Error('Conflicting source hashes for '+url.href);
   if(!priorUrl){receiptsByUrl.set(url.href,receipt);result.receipts.push({...receipt,verified:true});}
  }catch(error){fail(errorText(error));}
 }
 if(receiptsByFile.get('index.html')?.sha256!==source?.indexSha256||
  receiptsByFile.get('__belle_test_build.json')?.sha256!==source?.manualBuildSha256||
  ![...receiptsByFile.keys()].some(file=>file.endsWith('.js')))fail('Retained sources do not include the exact index, manual marker and JavaScript');
 const validation=validateWildlifeAllocationProfile(profile);
 if(!validation.complete){fail('Cannot qualify an invalid allocation tree: '+validation.errors.join('; '));return result;}
 const stackMatches=new Map(),pending=[{node:profile.head,ancestorMatched:false}];
 while(pending.length){
  const {node,ancestorMatched}=pending.pop(),frame=node.callFrame;let matched=false;
  if(frame.url==='')result.unresolvedEmptyUrlNodes.push(node.id);
  else{
   let receipt;
   try{const url=new URL(frame.url);url.hash='';if(url.origin===base.origin)receipt=receiptsByUrl.get(url.href);}catch{}
   if(receipt){matched=true;result.frameMatches.push({nodeId:node.id,file:receipt.file,sha256:receipt.sha256,savedAs:receipt.savedAs});}
   else{result.unmatchedNamedNodes.push(node.id);fail('No byte-verified same-origin source receipt for allocation node '+node.id+': '+frame.url);}
  }
  const stackMatched=matched||ancestorMatched;stackMatches.set(node.id,stackMatched);
  for(const child of node.children)pending.push({node:child,ancestorMatched:stackMatched});
 }
 for(const sample of profile.samples)result.sampledStacks[stackMatches.get(sample.nodeId)?'withMatchedFrame':'withoutMatchedFrame']++;
 result.complete=result.errors.length===0;
 return result;
}

/** Calls are bounded, failures are receipts, and stop/disable are attempted once. */
export function createWildlifeAllocationSampler({send,writeProfile,readProfile,now=()=>performance.now(),
 timeOriginMs=performance.timeOrigin,limits=WILDLIFE_ALLOCATION_LIMITS}){
 if(!Number.isFinite(limits.commandMs)||limits.commandMs<=0||limits.commandMs>15000||!natural(limits.maxProfileBytes)||limits.maxProfileBytes<1)
  throw Error('Invalid allocation diagnostic bounds');
 const receipt={schema:1,observer:'allocation-sampling-v1',diagnosticOnly:true,releaseAcceptance:false,status:'not-started',complete:false,
  parameters:{...WILDLIFE_ALLOCATION_PARAMETERS},limits:{...limits},clock:{name:'Node host performance.now',timeOriginMs},
  scope:'Requested after foreground focus and before the first W keydown; stopped after W keyup and before menu/report serialization. The command request/response bounds are host-clock observations, not native timestamps. Native W markers still define the input window.',
  overhead:'Statistical allocation sampling adds observer work and can change allocation and GC behavior. Export adds supplemental postlude latency. This is not an acceptance run or a counterfactual estimate of unsampled performance.',
  limitations:'The complete returned tree and all sample ordinals are retained. The runtime can bound individual stack depth. Samples have no timestamps; ordinals cannot establish per-frame or individual-GC causality. Sample sizes are statistical estimates, not an exact allocation census. Empty-URL stacks may include manual-observer allocations.',
  commands:[],raw:null,validation:null,sources:null,errors:[]};
 let startPromise,stopPromise,qualificationPromise,enableAttempted=false,disableAttempted=false,recording=false;
 const fail=(stage,error)=>{receipt.errors.push({stage,error:errorText(error)});receipt.complete=false;receipt.status='incomplete';};
 async function request(method,params={}){
  const command={method,requestedAtMs:now(),finishedAtMs:null,status:'pending'};receipt.commands.push(command);let timer;
  try{
   const result=await Promise.race([Promise.resolve().then(()=>send(method,params)),new Promise((_,reject)=>{
    timer=setTimeout(()=>reject(Error(method+' exceeded '+limits.commandMs+' ms; native completion is unknown')),limits.commandMs);
   })]);command.status='succeeded';return result;
  }catch(error){command.status='failed';command.error=errorText(error);throw error;}
  finally{clearTimeout(timer);command.finishedAtMs=now();}
 }
 async function disable(){
  if(!enableAttempted||disableAttempted)return;disableAttempted=true;
  try{await request('HeapProfiler.disable');}catch(error){fail('disable',error);}
 }
 function start(){
  if(!startPromise)startPromise=(async()=>{
   if(stopPromise){fail('start',Error('Allocation sampling was already stopped'));return receipt;}
   receipt.status='starting';enableAttempted=true;
   try{await request('HeapProfiler.enable');await request('HeapProfiler.startSampling',receipt.parameters);recording=true;receipt.status='recording';}
   catch(error){fail('start',error);await disable();}
   return receipt;
  })();return startPromise;
 }
 function stop(){
  if(!stopPromise)stopPromise=(async()=>{
   if(startPromise)await startPromise;
   if(recording){
    recording=false;
    try{
     const response=await request('HeapProfiler.stopSampling');
     if(!object(response)||!Object.hasOwn(response,'profile'))throw Error('HeapProfiler.stopSampling returned no profile');
     const bytes=Buffer.from(JSON.stringify(response.profile)+'\n');
     receipt.raw={file:WILDLIFE_ALLOCATION_FILE,receivedBytes:bytes.length,receivedSha256:digest(bytes),retained:false,verified:false,
      bytes:null,sha256:null,serialization:'Complete, unfiltered profile returned by stopSampling, serialized as JSON plus newline; hash is of these file bytes, not CDP transport bytes.'};
     await writeProfile(WILDLIFE_ALLOCATION_FILE,bytes);
     Object.assign(receipt.raw,{retained:true,bytes:bytes.length,sha256:receipt.raw.receivedSha256});
     if(bytes.length>limits.maxProfileBytes)throw Error('Allocation profile exceeded '+limits.maxProfileBytes+' bytes; the entire received profile was retained without truncation');
     receipt.validation=validateWildlifeAllocationProfile(response.profile);
     if(!receipt.validation.complete)throw Error(receipt.validation.errors.join('; '));
     if(receipt.validation.samples===0)throw Error('No allocation samples returned for the requested window');
    }catch(error){fail('stop',error);}
   }else if(!startPromise)fail('stop',Error('Allocation sampling was never started'));
   await disable();
   if(receipt.errors.length===0)receipt.status='awaiting-source-qualification';
   return receipt;
  })();return stopPromise;
 }
 function qualifySources(options){
  if(!qualificationPromise)qualificationPromise=(async()=>{
   await stop();
   if(receipt.raw?.retained&&receipt.validation?.complete){
    try{
     const bytes=await readProfile(WILDLIFE_ALLOCATION_FILE);
     if(bytes.length!==receipt.raw.bytes||digest(bytes)!==receipt.raw.sha256)throw Error('Retained allocation profile changed before source qualification');
     receipt.raw.verified=true;
     receipt.sources=await qualifyWildlifeAllocationSources(JSON.parse(bytes),options);
     if(!receipt.sources.complete)throw Error(receipt.sources.errors.join('; '));
    }catch(error){fail('source-qualification',error);}
   }
   receipt.complete=receipt.errors.length===0&&receipt.raw?.verified===true&&receipt.validation?.complete===true&&
    receipt.validation.samples>0&&receipt.sources?.complete===true;
   receipt.status=receipt.complete?'collected':'incomplete';return receipt;
  })();return qualificationPromise;
 }
 return {receipt,start,stop,qualifySources};
}

/** Adding this observer can only make supplemental collection stricter. */
export function wildlifeAllocationCollection(collection,allocation){
 const complete=allocation?.observer==='allocation-sampling-v1'&&allocation.complete===true&&allocation.status==='collected'&&
  allocation.diagnosticOnly===true&&allocation.releaseAcceptance===false&&allocation.errors?.length===0&&
  allocation.parameters?.includeObjectsCollectedByMajorGC===true&&allocation.parameters?.includeObjectsCollectedByMinorGC===true&&
  allocation.raw?.retained===true&&allocation.raw.verified===true&&natural(allocation.raw.bytes)&&allocation.raw.bytes>0&&allocation.raw.bytes===allocation.raw.receivedBytes&&
  hash(allocation.raw.sha256)&&allocation.raw.sha256===allocation.raw.receivedSha256&&
  allocation.validation?.complete===true&&allocation.validation.errors?.length===0&&natural(allocation.validation.nodes)&&allocation.validation.nodes>0&&
  natural(allocation.validation.samples)&&allocation.validation.samples>0&&allocation.sources?.complete===true&&allocation.sources.errors?.length===0;
 const checks={...collection.checks,allocationSampling:complete};
 return {...collection,diagnosticOnly:true,releaseAcceptance:false,collectionComplete:collection.collectionComplete===true&&Object.values(checks).every(Boolean),
  checks,missing:[...new Set([...collection.missing,...(complete?[]:['allocationSampling'])])]};
}
