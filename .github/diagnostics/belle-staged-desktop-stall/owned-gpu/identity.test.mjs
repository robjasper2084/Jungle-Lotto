import test from 'node:test';
import assert from 'node:assert/strict';
import {LIMITS,ownedProcessIds,parseProcessRow,readProcess,validateOwnedProcesses,inspectOwnedProcesses,parseSampleReport} from './identity.mjs';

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
