/** Select only the GPU process of the exact Chrome instance already owned by #271. */
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';

const execute=promisify(execFile);
export const LIMITS=Object.freeze({sampleSeconds:50,sampleIntervalMs:10,startDeadlineMs:5000,
 supervisorDeadlineMs:55000,totalDeadlineMs:60000,killGraceMs:250,metadataTimeoutMs:2000,
 maximumMetadataBytes:65536,maximumOutputBytes:32*1024*1024});
const positive=value=>Number.isSafeInteger(value)&&value>1;
// Chromium 158's CHILD_NORMAL/CHILD_GPU selection and kAperitifHelpers provide
// exactly these four names. The native process type and owned ancestry remain
// mandatory; a name alone never selects a process. See the pinned primary sources
// in README.md. This is not a reconstruction of PR292's missing rejected path.
export const GPU_HELPER_NAMES=Object.freeze(['Google Chrome Helper','Google Chrome Helper (GPU)',
 'Google Chrome Helper (Aperitif)','Google Chrome Helper (Aperitif GPU)']);
const text=error=>error?.stack||String(error);

export function ownedProcessIds(reply){
 assert(Array.isArray(reply?.processInfo),'CDP process inventory is unavailable');
 const browsers=reply.processInfo.filter(row=>row.type==='browser'),gpus=reply.processInfo.filter(row=>row.type==='GPU');
 assert.equal(browsers.length,1,'Expected exactly one owned CDP browser');
 assert.equal(gpus.length,1,'Expected exactly one owned CDP GPU process');
 assert(positive(browsers[0].id)&&positive(gpus[0].id)&&browsers[0].id!==gpus[0].id,'Invalid or ambiguous owned process IDs');
 return {browser:browsers[0].id,gpu:gpus[0].id};
}

export function parseProcessRow(text,expectedPid){
 // macOS ps under LC_ALL=C: PID, PPID, UID, 24-character lstart, executable.
 const lines=text.trim().split('\n');assert.equal(lines.length,1,'Expected one exact PID row');
 const match=lines[0].match(/^\s*(\d+)\s+(\d+)\s+(\d+)\s+((?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+\d{1,2}\s+\d{2}:\d{2}:\d{2}\s+\d{4})\s+(.+)$/);
 assert(match,'Unsupported macOS process metadata format');
 const row={pid:Number(match[1]),ppid:Number(match[2]),uid:Number(match[3]),started:match[4].replace(/\s+/g,' '),executable:match[5].trim()};
 assert.equal(row.pid,expectedPid,'Process metadata returned a different PID');
 assert(positive(row.pid)&&positive(row.ppid)&&Number.isSafeInteger(row.uid)&&row.uid>=0,'Invalid process identity');
 assert(row.executable.startsWith('/')&&!/[\r\n\0]/.test(row.executable),'Executable identity is unavailable');
 return row;
}

export async function readProcess(pid,run=execute,record=async()=>{}){
 assert(positive(pid),'Only an explicit owned PID may be inspected');
 const options={encoding:'utf8',timeout:LIMITS.metadataTimeoutMs,maxBuffer:LIMITS.maximumMetadataBytes,
  env:{...process.env,LC_ALL:'C'},windowsHide:true};
 const metadataArgs=['-ww','-p',String(pid),'-o','pid=','-o','ppid=','-o','uid=','-o','lstart=','-o','comm='];
 const argsArgs=['-ww','-p',String(pid),'-o','args='];
 const queries=[];
 async function query(args){
  let value;
  try{value=await run('/bin/ps',args,options);}
  catch(error){
   await record({command:'/bin/ps',args,stdout:String(error.stdout??''),stderr:String(error.stderr??''),
    error:{message:text(error),code:error.code??null,signal:error.signal??null,killed:error.killed??null}});
   throw error;
  }
  const row={command:'/bin/ps',args,stdout:value.stdout,stderr:value.stderr||'',error:null};
  // Persistence is awaited before parsing or validating this returned value.
  // A write failure therefore prevents sampling rather than losing the cause.
  await record(row);queries.push(row);return value;
 }
 const metadata=await query(metadataArgs),args=await query(argsArgs);
 const row=parseProcessRow(metadata.stdout,pid);
 assert(!metadata.stderr?.trim()&&!args.stderr?.trim(),'Process identity query emitted an error');
 assert(args.stdout.trim()&&!/[\r\n\0]/.test(args.stdout.trim()),'Process command identity is unavailable');
 return {...row,arguments:args.stdout.trim(),queries};
}

export function ownedGpuHelperName(browserExecutable,gpuExecutable){
 const suffix='/Contents/MacOS/Google Chrome';
 assert(browserExecutable.startsWith('/')&&!browserExecutable.includes('//')&&!/[\r\n\0]/.test(browserExecutable),'Noncanonical absolute Chrome path');
 assert(browserExecutable.endsWith('/Google Chrome.app'+suffix),'Unexpected owned Chrome executable');
 assert(!browserExecutable.split('/').some(part=>part==='.'||part==='..'),'Noncanonical owned Chrome path');
 const app=browserExecutable.slice(0,-suffix.length);
 const prefix=app+'/Contents/Frameworks/Google Chrome Framework.framework/';
 assert(gpuExecutable.startsWith(prefix),'GPU executable does not belong to that Chrome application');
 // The framework's Helpers symlink or its explicit versioned directory are
 // accepted; neither traversal nor a different framework/app is accepted.
 const relative=gpuExecutable.slice(prefix.length);
 const match=relative.match(/^(?:Versions\/(?:\d+(?:\.\d+)*|Current)\/)?Helpers\/(Google Chrome Helper(?: \(GPU\)| \(Aperitif\)| \(Aperitif GPU\))?)\.app\/Contents\/MacOS\/([^/]+)$/);
 assert(match&&GPU_HELPER_NAMES.includes(match[1])&&match[2]===match[1],
  'GPU executable is not an allowed helper inside that Chrome framework');
 return match[1];
}

export function validateOwnedProcesses({initial,current,browser,gpu,uid,previous=null}){
 const ids=ownedProcessIds(initial);assert.deepEqual(ownedProcessIds(current),ids,'Owned browser/GPU process changed');
 assert(Number.isSafeInteger(uid)&&uid>0,'An ordinary non-root runner UID is required');
 assert.equal(browser.pid,ids.browser);assert.equal(gpu.pid,ids.gpu);
 assert.equal(browser.uid,uid,'Browser is not owned by the runner');assert.equal(gpu.uid,uid,'GPU is not owned by the runner');
 assert.equal(gpu.ppid,browser.pid,'GPU is not a direct child of the owned browser');
 ownedGpuHelperName(browser.executable,gpu.executable);
 assert(/(?:^|\s)--type=gpu-process(?:\s|$)/.test(gpu.arguments),'Owned GPU command type is missing');
 assert.equal((gpu.arguments.match(/(?:^|\s)--type=/g)||[]).length,1,'Owned GPU command has ambiguous process types');
 assert(!/(?:^|\s)--type=/.test(browser.arguments),'CDP browser is a helper process');
 if(previous)for(const kind of ['browser','gpu'])for(const key of ['pid','ppid','uid','started','executable'])
  assert.equal(({browser,gpu})[kind][key],previous[kind][key],'Owned process start identity changed: '+kind+'.'+key);
 return {ids,uid,browser,gpu};
}

export async function inspectOwnedProcesses({initial,current,uid,previous=null,
 read=(pid,record)=>readProcess(pid,execute,record),record=async()=>{}}){
 const observation={schema:1,scope:'owned-PID-specific-process-identity',status:'observing',
  initial,current,uid,previous,queries:[],processes:{},errors:[]};
 const save=()=>record(structuredClone(observation));
 try{
  await save();
  const ids=ownedProcessIds(current);observation.ids=ids;await save();
  assert.deepEqual(ids,ownedProcessIds(initial),'CDP process replacement is not a new sampling target');
  const query=async value=>{assert(observation.queries.length<4,'Unexpected additional process query');observation.queries.push(value);await save();};
  // No global process scan or unrelated ancestor lookup is used. Raw results
  // survive even if a parser, ownership, path or start-identity check rejects.
  const browser=await read(ids.browser,query);observation.processes.browser=browser;await save();
  const gpu=await read(ids.gpu,query);observation.processes.gpu=gpu;await save();
  const identity=validateOwnedProcesses({initial,current,browser,gpu,uid,previous});
  observation.status='verified';await save();return identity;
 }catch(error){
  observation.status='rejected';observation.errors.push(text(error));
  await save();throw error;
 }
}

/** Replay the four archived queries without executing ps or trusting a pass flag. */
export async function verifyProcessMetadata(observation,{initial,current,identity,previous=null}){
 assert.equal(observation.schema,1);assert.equal(observation.scope,'owned-PID-specific-process-identity');
 assert.equal(observation.status,'verified');assert.deepEqual(observation.errors,[]);
 assert.deepEqual(observation.initial,initial);assert.deepEqual(observation.current,current);
 assert.deepEqual(observation.previous,previous);assert.equal(observation.uid,identity.uid);
 assert.deepEqual(observation.ids,identity.ids);assert.equal(observation.queries.length,4);
 let index=0;
 const read=pid=>readProcess(pid,async(command,args)=>{
  const row=observation.queries[index++];assert(row,'Missing exact process-query result');
  assert.equal(row.command,command);assert.deepEqual(row.args,args);assert.equal(row.error,null);
  return {stdout:row.stdout,stderr:row.stderr};
 });
 const browser=await read(identity.ids.browser),gpu=await read(identity.ids.gpu);
 assert.equal(index,4);assert.deepEqual(observation.processes,{browser,gpu});
 const selected=validateOwnedProcesses({initial,current,browser,gpu,uid:identity.uid,previous});
 assert.deepEqual(selected,{ids:identity.ids,uid:identity.uid,browser:identity.browser,gpu:identity.gpu});
 return {verified:true,queries:index,pids:[identity.ids.browser,identity.ids.gpu],scope:observation.scope};
}

export function parseSampleReport(text,identity){
 const helper=ownedGpuHelperName(identity.browser.executable,identity.gpu.executable);
 const pid=text.match(/^Process:\s+(Google Chrome Helper(?: \(GPU\)| \(Aperitif\)| \(Aperitif GPU\))?)\s+\[(\d+)\]\s*$/m);
 assert(pid&&pid[1]===helper&&Number(pid[2])===identity.ids.gpu,'Sample report does not identify the owned GPU executable and PID');
 const parent=text.match(/^Parent Process:\s+Google Chrome\s+\[(\d+)\]\s*$/m);
 assert(parent&&Number(parent[1])===identity.ids.browser,'Sample report parent differs from the owned browser');
 assert(/^(?:Call graph:|Call graph for)/m.test(text),'Native stack call graph is absent');
 assert(/^Binary Images:/m.test(text),'Native binary-image identities are absent');
 return {pid:Number(pid[2]),parentPid:Number(parent[1]),hasCallGraph:true,hasBinaryImages:true,
  symbolization:'Unmodified tool output; useful symbol resolution requires independent review',
  timingScope:'Aggregate call graph, not timestamped per-frame attribution'};
}
