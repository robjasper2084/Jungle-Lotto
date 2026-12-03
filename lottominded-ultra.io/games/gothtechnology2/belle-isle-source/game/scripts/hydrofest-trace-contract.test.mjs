import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {HARNESS_BLOB,MARKER_PREFIX,isMeasurementCall,alignFrameTimes,summarizeHydroTrace} from './hydrofest-trace-contract.mjs';

const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const traceBytes=events=>Buffer.from('{"traceEvents":[\n'+events.map(event=>JSON.stringify(event)).join(',\n')+'\n],"metadata":{"fixture":true}}\n');
function fixture(timestamps){
 if(!timestamps){timestamps=[1000];for(let i=0;i<5608;i++)timestamps.push(timestamps.at(-1)+(i===4?315.8:16));}
 const frames={samples:timestamps.slice(1).map((at,i)=>at-timestamps[i]),wallMs:timestamps.at(-1)-timestamps[0]},offset=1_000_000;
 const start=timestamps[0]*1000+offset,end=timestamps.at(-1)*1000+offset;
 const page={url:'http://127.0.0.1:8309/hydrofest-preview.html?hydrofestDiagnostics=1',timeOriginMs:1_800_000_000_000,
  markers:[{label:'measurement-before',atMs:timestamps[0]-1},{label:'measurement-after',atMs:timestamps.at(-1)+1}],
  timestamps:[timestamps[0]-13,...timestamps,timestamps.at(-1)+17],errors:[],droppedFrames:0};
 const events=[
  ...[{pid:1,name:'Browser'},{pid:2,name:'Renderer'},{pid:3,name:'GPU Process'}].map(({pid,name})=>({ph:'M',name:'process_name',pid,tid:pid*10,args:{name}})),
  {ph:'M',name:'thread_name',pid:2,tid:20,args:{name:'CrRendererMain'}},
  ...page.markers.map(mark=>({ph:'R',cat:'blink.user_timing',name:MARKER_PREFIX+mark.label,ts:mark.atMs*1000+offset,pid:2,tid:20})),
  ...[{pid:1,cat:'toplevel',name:'Browser task'},{pid:2,cat:'devtools.timeline',name:'Renderer task'},{pid:3,cat:'gpu',name:'GPU service task'}].map(({pid,cat,name})=>({ph:'X',pid,tid:pid*10,cat,name,ts:start-1000,dur:end-start+2000})),
  {ph:'B',pid:3,tid:31,cat:'gpu',name:'Nested scheduler',ts:start+10},
  {ph:'s',pid:3,tid:31,cat:'gpu',name:'cross-thread submission',id:'flow-1',ts:start+20,args:{text:'é { }, "metadata": retained'}},
  {ph:'b',pid:3,tid:32,cat:'gpu',name:'Async work',id:'async-1',ts:start+25},
  {ph:'f',pid:2,tid:20,cat:'gpu',name:'cross-thread submission',id:'flow-1',ts:start+30},
  {ph:'e',pid:3,tid:32,cat:'gpu',name:'Async work',id:'async-1',ts:start+35},
  {ph:'E',pid:3,tid:31,cat:'gpu',ts:start+40}
 ];
 const sampleTimes=[start-1000,start+20000,start+18000,end-10000,end+1000],cpu={startTime:start-2000,endTime:end+2000,
  nodes:[{id:1,callFrame:{functionName:'(root)',url:''},children:[2]},{id:2,callFrame:{functionName:'draw',url:page.url}}],
  samples:[1,2,2,2,1],timeDeltas:sampleTimes.map((at,i)=>at-(i?sampleTimes[i-1]:start-2000))};
 return {frames,page,events,cpu,start,end,offset};
}
async function withTrace(f,run){
 const root=await mkdtemp(join(tmpdir(),'hydrofest-trace-contract-')),path=join(root,'trace.json'),bytes=traceBytes(f.events);
 try{await writeFile(path,bytes);return await run(path,bytes);}finally{await rm(root,{recursive:true,force:true});}
}

test('the exact original 90-second measurement callback and harness blob are pinned',async()=>{
 const bytes=await readFile(new URL('./hydrofest-browser-review.mjs',import.meta.url)),text=bytes.toString();
 assert.equal(createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex'),HARNESS_BLOB);
 const source=text.match(/const frames=await page\.evaluate\((.*)\);\n report\.frames/)[1],callback=Function('return ('+source+')')();
 assert.equal(isMeasurementCall(callback),true);assert.equal(isMeasurementCall(Function('return ('+source.replace('90000','89999')+')')()),false);
 const unrelated=()=>null;unrelated.toString=()=>source;assert.equal(isMeasurementCall(unrelated),false);assert.equal(isMeasurementCall(source),false);
});

test('all original intervals align uniquely without modifying samples or timestamps',()=>{
 const f=fixture(),before=structuredClone({frames:f.frames,timestamps:f.page.timestamps}),aligned=alignFrameTimes(f.frames,f.page.timestamps);
 assert.equal(aligned.startPageMs,1000);assert.equal(aligned.endPageMs,f.page.timestamps.at(-2));assert.equal(aligned.wallMs,f.frames.wallMs);
 assert.equal(aligned.sampleCount,5608);assert.equal(aligned.outliers.length,1);assert.equal(aligned.outliers[0].index,4);
 assert.equal(aligned.outliers[0].durationMs,f.frames.samples[4]);assert.deepEqual({frames:f.frames,timestamps:f.page.timestamps},before);
});

test('ambiguous, absent, shortened and malformed RAF evidence fails closed',()=>{
 assert.throws(()=>alignFrameTimes({samples:[30000,30000,30000],wallMs:90000},[0,30000,60000,90000,120000]),/Ambiguous/);
 const cases=[
  f=>f.frames.wallMs=89999,f=>f.frames.samples[0]=NaN,f=>f.frames.samples[0]=0,f=>f.frames.samples[0]=-1,
  f=>f.frames.wallMs+=1,f=>f.page.timestamps[5]+=1,f=>f.page.timestamps[2]=f.page.timestamps[1],
  f=>f.page.timestamps[2]=Infinity,f=>f.page.timestamps.splice(1,3),f=>f.frames.samples=[]
 ];
 for(const corrupt of cases){const f=fixture();corrupt(f);assert.throws(()=>alignFrameTimes(f.frames,f.page.timestamps));}
});

test('two full scans retain nested and cross-thread records, byte identity, all samples and signed CPU deltas',async()=>{
 const f=fixture(),before=structuredClone(f.cpu);
 await withTrace(f,async(path,bytes)=>{
  const {receipt,summary}=await summarizeHydroTrace(path,f.cpu,f.page,f.frames);
  assert.deepEqual(summary.errors,[]);assert.equal(receipt.sha256,sha(bytes));assert.equal(receipt.bytes,bytes.length);assert.equal(receipt.events,f.events.length);
  assert.equal(receipt.passes,2);assert.equal(receipt.completeFile,true);assert.equal(receipt.completeDocument,true);assert.equal(receipt.unchangedBetweenPasses,true);
  assert.equal(summary.diagnosticOnly,true);assert.equal(summary.releaseAcceptance,false);assert.equal(summary.frameAlignment.startTraceUs,f.start);assert.equal(summary.frameAlignment.endTraceUs,f.end);
  assert.equal(summary.frameAlignment.outliers[0].startTraceUs,summary.frameAlignment.outliers[0].startPageMs*1000+f.offset);
  for(const phase of ['B','E','b','e','s','f'])assert.equal(summary.phaseCounts[phase],1);
  assert.equal(summary.cpuCoverage.negativeDeltas,1);assert.equal(summary.cpuCoverage.minimumRawDeltaUs,-2000);assert.deepEqual(f.cpu,before);
  for(const lane of ['renderer','browser','gpu'])assert(summary.processActivity[lane].durationEvents>0);
  assert.deepEqual(await readFile(path),bytes);
 });
});

test('missing or ambiguous markers and changed marker clocks cannot establish attribution',async()=>{
 const cases=[
  f=>f.page.markers.pop(),f=>f.events.push({...f.events.find(event=>event.name===MARKER_PREFIX+'measurement-before'),ts:f.start+1}),
  f=>f.events.find(event=>event.name===MARKER_PREFIX+'measurement-after').ts+=1001,
  f=>f.events.find(event=>event.name===MARKER_PREFIX+'measurement-after').tid=99,
  f=>f.events.find(event=>event.name===MARKER_PREFIX+'measurement-before').ph='M',
  f=>{f.page.markers[0].atMs=1001;f.events.find(event=>event.name===MARKER_PREFIX+'measurement-before').ts=1001*1000+f.offset;},
  f=>f.page.droppedFrames=1,f=>f.page.url='http://127.0.0.1:8309/',f=>f.page.errors.push('observer failed')
 ];
 for(const corrupt of cases){const f=fixture();corrupt(f);await withTrace(f,async path=>{const {summary}=await summarizeHydroTrace(path,f.cpu,f.page,f.frames);assert(summary.errors.length>0);});}
});

test('GPU metadata, instant events, outside-window work and wrong renderer threads are insufficient',async()=>{
 const cases=[
  f=>f.events=f.events.filter(event=>event.pid!==3||event.ph==='M'),
  f=>f.events.filter(event=>event.pid===3&&event.ph==='X').forEach(event=>{event.ph='I';delete event.dur;}),
  f=>f.events.filter(event=>event.pid===3&&event.ph!=='M').forEach(event=>{event.ts=f.end+10000;event.dur=1;}),
  f=>f.events.find(event=>event.pid===2&&event.ph==='X').tid=21,
  f=>f.events=f.events.filter(event=>!(event.name==='process_name'&&event.pid===3))
 ];
 for(const corrupt of cases){const f=fixture();corrupt(f);await withTrace(f,async path=>{const {summary}=await summarizeHydroTrace(path,f.cpu,f.page,f.frames);assert(summary.errors.some(error=>/process activity|frame boundaries/.test(error)));});}
});

test('CPU unknown nodes, malformed deltas, duplicate IDs and incomplete actual coverage fail',async()=>{
 const cases=[
  f=>f.cpu.samples[1]=99,f=>f.cpu.timeDeltas[1]=null,f=>f.cpu.timeDeltas.pop(),f=>f.cpu.nodes.push({...f.cpu.nodes[0]}),f=>f.cpu.nodes[0].children=[99],
  f=>f.cpu.startTime=f.start+1,f=>f.cpu.endTime=f.end-1,
  f=>{f.cpu.samples=[1,2];f.cpu.timeDeltas=[3000,1000];},
  f=>{f.cpu.samples=[1,2];f.cpu.timeDeltas=[-1,f.end-f.start+10000];}
 ];
 for(const corrupt of cases){const f=fixture();corrupt(f);await withTrace(f,async path=>{const {summary}=await summarizeHydroTrace(path,f.cpu,f.page,f.frames);assert(summary.errors.some(error=>/CPU/.test(error)));});}
});

test('every over-250 ms interval survives even when the long-event display is bounded',async()=>{
 const times=Array.from({length:302},(_,index)=>1000+index*300),f=fixture(times);
 for(let i=0;i<150;i++)f.events.push({ph:'X',name:'retained-long-event-'+i,cat:'devtools.timeline',pid:2,tid:20,ts:f.start+i*1000,dur:50000+i});
 await withTrace(f,async(path,bytes)=>{
  const {summary,receipt}=await summarizeHydroTrace(path,f.cpu,f.page,f.frames);assert.deepEqual(summary.errors,[]);
  assert.equal(summary.frameAlignment.outliers.length,301);assert.equal(summary.frameAlignment.outliers.at(-1).index,300);
  assert.equal(summary.frameAlignment.outliers.at(-1).endTraceUs,f.end);assert.equal(summary.longEvents.length,100);assert.equal(summary.longEventsTruncated,true);
  assert.equal(summary.longEventCount,153);assert.equal(receipt.events,f.events.length);assert.equal(receipt.sha256,sha(bytes));assert.deepEqual(await readFile(path),bytes);
 });
});

test('truncated raw trace fails with a complete-file hash and leaves the original bytes untouched',async()=>{
 const f=fixture();await withTrace(f,async(path,bytes)=>{
  const truncated=bytes.subarray(0,bytes.length-12);await writeFile(path,truncated);
  await assert.rejects(summarizeHydroTrace(path,f.cpu,f.page,f.frames),error=>{
   assert.equal(error.traceReceipt.completeFile,true);assert.equal(error.traceReceipt.completeDocument,false);assert.equal(error.traceReceipt.sha256,sha(truncated));return true;
  });assert.deepEqual(await readFile(path),truncated);
 });
});
