/** Select only the GPU process of the exact Chrome instance already owned by #271. */
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';

const execute=promisify(execFile);
export const LIMITS=Object.freeze({sampleSeconds:50,sampleIntervalMs:10,startDeadlineMs:5000,
 supervisorDeadlineMs:55000,totalDeadlineMs:60000,killGraceMs:250,metadataTimeoutMs:2000,
 maximumMetadataBytes:65536,maximumOutputBytes:32*1024*1024});
const positive=value=>Number.isSafeInteger(value)&&value>1;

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

export async function readProcess(pid,run=execute){
 assert(positive(pid),'Only an explicit owned PID may be inspected');
 const options={encoding:'utf8',timeout:LIMITS.metadataTimeoutMs,maxBuffer:LIMITS.maximumMetadataBytes,
  env:{...process.env,LC_ALL:'C'},windowsHide:true};
 const metadataArgs=['-ww','-p',String(pid),'-o','pid=','-o','ppid=','-o','uid=','-o','lstart=','-o','comm='];
 const argsArgs=['-ww','-p',String(pid),'-o','args='];
 const metadata=await run('/bin/ps',metadataArgs,options),args=await run('/bin/ps',argsArgs,options);
 const row=parseProcessRow(metadata.stdout,pid);
 assert(!metadata.stderr?.trim()&&!args.stderr?.trim(),'Process identity query emitted an error');
 assert(args.stdout.trim()&&!/[\r\n\0]/.test(args.stdout.trim()),'Process command identity is unavailable');
 return {...row,arguments:args.stdout.trim(),queries:[{command:'/bin/ps',args:metadataArgs,stdout:metadata.stdout,stderr:metadata.stderr||''},
  {command:'/bin/ps',args:argsArgs,stdout:args.stdout,stderr:args.stderr||''}]};
}

export function validateOwnedProcesses({initial,current,browser,gpu,uid,previous=null}){
 const ids=ownedProcessIds(initial);assert.deepEqual(ownedProcessIds(current),ids,'Owned browser/GPU process changed');
 assert(Number.isSafeInteger(uid)&&uid>0,'An ordinary non-root runner UID is required');
 assert.equal(browser.pid,ids.browser);assert.equal(gpu.pid,ids.gpu);
 assert.equal(browser.uid,uid,'Browser is not owned by the runner');assert.equal(gpu.uid,uid,'GPU is not owned by the runner');
 assert.equal(gpu.ppid,browser.pid,'GPU is not a direct child of the owned browser');
 const suffix='/Contents/MacOS/Google Chrome';
 assert(browser.executable.endsWith('/Google Chrome.app'+suffix),'Unexpected owned Chrome executable');
 const app=browser.executable.slice(0,-suffix.length);
 assert(gpu.executable.startsWith(app+'/Contents/Frameworks/')&&gpu.executable.endsWith('/Google Chrome Helper (GPU).app/Contents/MacOS/Google Chrome Helper (GPU)'),
  'GPU executable does not belong to that Chrome application');
 assert(/(?:^|\s)--type=gpu-process(?:\s|$)/.test(gpu.arguments),'Owned GPU command type is missing');
 assert(!/(?:^|\s)--type=/.test(browser.arguments),'CDP browser is a helper process');
 if(previous)for(const kind of ['browser','gpu'])for(const key of ['pid','ppid','uid','started','executable'])
  assert.equal(({browser,gpu})[kind][key],previous[kind][key],'Owned process start identity changed: '+kind+'.'+key);
 return {ids,uid,browser,gpu};
}

export async function inspectOwnedProcesses({initial,current,uid,previous=null,read=readProcess}){
 const ids=ownedProcessIds(current);
 assert.deepEqual(ids,ownedProcessIds(initial),'CDP process replacement is not a new sampling target');
 // No global process scan or unrelated ancestor lookup is used.
 const browser=await read(ids.browser),gpu=await read(ids.gpu);
 return validateOwnedProcesses({initial,current,browser,gpu,uid,previous});
}

export function parseSampleReport(text,identity){
 const pid=text.match(/^Process:\s+Google Chrome Helper(?: \(GPU\))?\s+\[(\d+)\]\s*$/m);
 assert(pid&&Number(pid[1])===identity.ids.gpu,'Sample report does not identify the owned GPU PID');
 const parent=text.match(/^Parent Process:\s+Google Chrome\s+\[(\d+)\]\s*$/m);
 assert(parent&&Number(parent[1])===identity.ids.browser,'Sample report parent differs from the owned browser');
 assert(/^(?:Call graph:|Call graph for)/m.test(text),'Native stack call graph is absent');
 assert(/^Binary Images:/m.test(text),'Native binary-image identities are absent');
 return {pid:Number(pid[1]),parentPid:Number(parent[1]),hasCallGraph:true,hasBinaryImages:true,
  symbolization:'Unmodified tool output; useful symbol resolution requires independent review',
  timingScope:'Aggregate call graph, not timestamped per-frame attribution'};
}
