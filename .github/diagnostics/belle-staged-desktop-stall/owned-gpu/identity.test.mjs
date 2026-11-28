import test from 'node:test';
import assert from 'node:assert/strict';
import {LIMITS,GPU_HELPER_NAMES,ownedGpuHelperName,ownedProcessIds,parseProcessRow,readProcess,validateOwnedProcesses,inspectOwnedProcesses,parseSampleReport,verifyProcessMetadata} from './identity.mjs';

// These process/report fixtures are synthetic; no macOS sampling is performed.
const inventory={processInfo:[{type:'browser',id:301,cpuTime:1},{type:'GPU',id:304,cpuTime:2},{type:'renderer',id:305,cpuTime:3}]};
const browser={pid:301,ppid:290,uid:501,started:'Sat Nov 28 17:00:00 2026',executable:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',arguments:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome --remote-debugging-pipe'};
const gpu={pid:304,ppid:301,uid:501,started:'Sat Nov 28 17:00:01 2026',executable:'/Applications/Google Chrome.app/Contents/Frameworks/Google Chrome Framework.framework/Versions/158/Helpers/Google Chrome Helper (GPU).app/Contents/MacOS/Google Chrome Helper (GPU)',arguments:'Google Chrome Helper (GPU) --type=gpu-process --use-angle=metal'};
const input=()=>({initial:structuredClone(inventory),current:structuredClone(inventory),browser:{...browser},gpu:{...gpu},uid:501});

test('owned GPU selection requires one original browser and GPU, never a renderer or name scan',async()=>{
 assert.deepEqual(ownedProcessIds(inventory),{browser:301,gpu:304});
 for(const reply of [null,{processInfo:[]},{processInfo:[...inventory.processInfo,{type:'GPU',id:306}]},
  {processInfo:inventory.processInfo.map(row=>row.type==='GPU'?{...row,id:301}:row)}])assert.throws(()=>ownedProcessIds(reply));
 const calls=[];const identity=await inspectOwnedProcesses({...input(),read:async pid=>{calls.push(pid);return pid===301?browser:gpu;}});
 assert.deepEqual(calls,[301,304]);assert.deepEqual(identity.ids,{browser:301,gpu:304});
});

test('ordinary UID, direct ancestry, application identity and process-start binding fail closed',()=>{
 assert.deepEqual(validateOwnedProcesses(input()).ids,{browser:301,gpu:304});
 const mutations=[x=>x.uid=0,x=>x.gpu.uid=502,x=>x.browser.uid=502,x=>x.gpu.ppid=999,
  x=>x.gpu.executable='/usr/bin/unrelated',x=>x.gpu.arguments='Google Chrome Helper --type=renderer',
  x=>x.browser.arguments+=' --type=renderer',x=>x.current.processInfo[1].id=999,
  x=>x.previous={browser,gpu:{...gpu,started:'Sat Nov 28 16:00:01 2026'}}];
 for(const change of mutations){const value=input();change(value);assert.throws(()=>validateOwnedProcesses(value));}
});

test('PID-specific macOS metadata parser retains executable spaces and rejects ambiguous rows',()=>{
 const line='  304  301 501 Sat Nov 28 17:00:01 2026 '+gpu.executable+'\n';
 assert.deepEqual(parseProcessRow(line,304),{pid:304,ppid:301,uid:501,started:gpu.started,executable:gpu.executable});
 for(const [value,pid]of [[line,305],[line+line,304],['304 301 501 missing date',304],[line.replace('Sat','invalid'),304]])assert.throws(()=>parseProcessRow(value,pid));
});

test('metadata commands inspect only the supplied PID with a fixed timeout and no shell',async()=>{
 const calls=[];const row=await readProcess(304,async(command,args,options)=>{
  calls.push({command,args,options});return {stdout:args.includes('comm=')?'304 301 501 Sat Nov 28 17:00:01 2026 '+gpu.executable+'\n':gpu.arguments+'\n',stderr:''};
 });
 assert.equal(row.pid,304);assert.equal(calls.length,2);
 for(const call of calls){assert.equal(call.command,'/bin/ps');assert.deepEqual(call.args.slice(0,3),['-ww','-p','304']);assert.equal(call.options.timeout,LIMITS.metadataTimeoutMs);assert.equal(call.options.env.LC_ALL,'C');assert.equal(call.options.shell,undefined);}
 await assert.rejects(readProcess(-1,()=>{throw Error('Must not execute');}));
});

test('native stack report must name the verified GPU and browser and retain raw call graph and binary images',()=>{
 const identity=validateOwnedProcesses(input());
 const report='Process: Google Chrome Helper (GPU) [304]\nParent Process: Google Chrome [301]\nCall graph:\n    synthetic stack\nBinary Images:\n    synthetic image\n';
 assert.equal(parseSampleReport(report,identity).pid,304);
 for(const text of [report.replace('[304]','[305]'),report.replace('[301]','[999]'),report.replace('Call graph:','No graph'),report.replace('Binary Images:','No images')])assert.throws(()=>parseSampleReport(text,identity));
});

test('pinned Chromium helper forms require the same exact framework, app, executable, ownership and GPU type',()=>{
 assert.deepEqual(GPU_HELPER_NAMES,['Google Chrome Helper','Google Chrome Helper (GPU)','Google Chrome Helper (Aperitif)','Google Chrome Helper (Aperitif GPU)']);
 const prefix='/Applications/Google Chrome.app/Contents/Frameworks/Google Chrome Framework.framework/';
 for(const version of ['', 'Versions/158.0.8127.89/', 'Versions/Current/'])for(const name of GPU_HELPER_NAMES){
  const value=input();value.gpu.executable=prefix+version+'Helpers/'+name+'.app/Contents/MacOS/'+name;
  assert.equal(ownedGpuHelperName(value.browser.executable,value.gpu.executable),name);
  const identity=validateOwnedProcesses(value);
  const report='Process: '+name+' [304]\nParent Process: Google Chrome [301]\nCall graph:\nSynthetic\nBinary Images:\nSynthetic\n';
  assert.equal(parseSampleReport(report,identity).pid,304);
  const other=GPU_HELPER_NAMES.find(item=>item!==name);assert.throws(()=>parseSampleReport(report.replace('Process: '+name+' [','Process: '+other+' ['),identity));
 }
 for(const path of [
  gpu.executable.replace('Google Chrome.app','Another Chrome.app'),
  gpu.executable.replace('Google Chrome Framework.framework','Another Framework.framework'),
  gpu.executable.replace('Versions/158/','Versions/../'),gpu.executable.replace('Versions/158/','Versions/current/'),
  gpu.executable.replace('Helpers/','unexpected/Helpers/'),gpu.executable.replace('Helpers/','Helpers/../Helpers/'),
  gpu.executable.replaceAll('Helper (GPU)','Helper (Renderer)'),gpu.executable.replaceAll('Helper (GPU)','Helper (Aperitif Renderer)'),
  gpu.executable.replaceAll('Helper (GPU)','Helper (Alerts)'),gpu.executable.replace(/Helper \(GPU\)$/,'Helper'),
 ]){const value=input();value.gpu.executable=path;assert.throws(()=>validateOwnedProcesses(value));}
 for(const prefixMutation of [value=>value.browser.executable=value.browser.executable.slice(1),
  value=>{value.browser.executable=value.browser.executable.replace('/Applications/','/Applications/../Applications/');value.gpu.executable=value.gpu.executable.replace('/Applications/','/Applications/../Applications/');},
  value=>value.gpu.arguments+=' --type=renderer',value=>value.gpu.ppid=305,value=>value.gpu.uid=0]){
  const value=input();prefixMutation(value);assert.throws(()=>validateOwnedProcesses(value));
 }
});

function syntheticProcessReader({rows={browser,gpu},failure=null}={}){
 const calls=[];
 const run=async(command,args)=>{
  calls.push({command,args});const row=Number(args[2])===301?rows.browser:rows.gpu;
  if(failure)throw failure;
  return {stdout:args.includes('comm=')?`${row.pid} ${row.ppid} ${row.uid} ${row.started} ${row.executable}\n`:row.arguments+'\n',stderr:''};
 };
 return {calls,read:(pid,record)=>readProcess(pid,run,record)};
}

test('rejected owned metadata is retained before parsing, ownership and executable validation',async()=>{
 for(const mutate of [value=>value.gpu.executable='/Applications/Foreign.app/Contents/MacOS/Unknown',
  value=>value.gpu.uid=502,value=>value.gpu.started='invalid-date']){
  const rows={browser:{...browser},gpu:{...gpu}};mutate(rows);
  const reader=syntheticProcessReader({rows}),saves=[];
  await assert.rejects(inspectOwnedProcesses({...input(),read:reader.read,record:async value=>saves.push(value)}));
  const last=saves.at(-1);assert.equal(last.status,'rejected');assert.equal(last.queries.length,4);
  assert.equal(last.queries[2].stdout,`${rows.gpu.pid} ${rows.gpu.ppid} ${rows.gpu.uid} ${rows.gpu.started} ${rows.gpu.executable}\n`);
  assert.equal(last.queries[3].stdout,rows.gpu.arguments+'\n');assert(last.errors.length);
  assert(saves.find(value=>value.status==='observing'&&value.queries.length===4),'Raw values must be persisted before rejection');
  assert.deepEqual(reader.calls.map(row=>row.args[2]),['301','301','304','304']);
 }
 const denied=Object.assign(Error('synthetic ps denial'),{stdout:'partial raw metadata',stderr:'native denial',code:1,signal:null,killed:false});
 const reader=syntheticProcessReader({failure:denied}),saves=[];
 await assert.rejects(inspectOwnedProcesses({...input(),read:reader.read,record:async value=>saves.push(value)}),/synthetic ps denial/);
 assert.equal(saves.at(-1).queries[0].stdout,'partial raw metadata');assert.equal(saves.at(-1).queries[0].stderr,'native denial');
 assert.equal(saves.at(-1).queries[0].error.code,1);assert.equal(reader.calls.length,1);
});

test('raw metadata replay detects changed, reordered, missing or inconsistent query receipts',async()=>{
 const reader=syntheticProcessReader();let saved;
 const identity=await inspectOwnedProcesses({...input(),read:reader.read,record:async value=>{saved=value;}});
 const context={initial:inventory,current:inventory,identity};
 assert.equal((await verifyProcessMetadata(saved,context)).queries,4);
 for(const change of [value=>value.queries.reverse(),value=>value.queries.pop(),value=>value.queries[2].stdout=value.queries[0].stdout,
  value=>value.queries[3].args[2]='305',value=>value.queries[0].command='/bin/other',value=>value.queries[1].error={message:'rejected'},
  value=>value.processes.gpu.executable='/foreign',value=>value.uid=502,value=>value.current.processInfo[1].id=305,
  value=>value.status='rejected']){
  const altered=structuredClone(saved);change(altered);await assert.rejects(verifyProcessMetadata(altered,context));
 }
 let queries=0;
 await assert.rejects(inspectOwnedProcesses({...input(),read:async()=>{queries++;return browser;},record:async()=>{throw Error('synthetic durable write failure');}}),/durable write failure/);
 assert.equal(queries,0,'Metadata persistence failure must precede any sampler preparation');
});
