// Separate desktop diagnostic only. Trace Chrome process work, not GPU time.
// Keep only allowlisted duration events. Never store trace payloads, event
// arguments, stack traces, screenshots, script names, URLs or page content.
const labels=new Map(Object.entries({
 CrRendererMain:['ProxyMain::BeginMainFrame','LocalFrameView::RunPaintLifecyclePhase','CommandBufferProxyImpl::Flush'],
 Compositor:['Scheduler::BeginFrame','ProxyImpl::ScheduledActionDraw','MainFrame.Draw'],
 CrGpuMain:['Scheduler::RunTask','WebGL','GpuChannel::ExecuteDeferredRequest','SkiaOutputSurfaceImplOnGpu::FinishPaintCurrentFrame','SkiaOutputSurfaceImplOnGpu::SwapBuffers'],
 VizCompositorThread:['DisplayScheduler::BeginFrame','Display::DrawAndSwap','DisplayScheduler::OnBeginFrameDeadline','DelayBasedBeginFrameSource::OnTimerTick']
}).map(([name,keys])=>[name,['ThreadControllerImpl::RunTask',...keys]]));
const wanted=new Set([...labels.values()].flat());
function stats(values){
 const a=values.toSorted((x,y)=>x-y);
 const q=f=>a.length?a[Math.ceil(a.length*f)-1]/1000:null;
 return {count:a.length,p50:q(.50),p95:q(.95),max:q(1)};
}
function merged(rows){
 const spans=[];
 for(const [from,to] of rows){
  const last=spans.at(-1);
  if(last&&from<=last[1])last[1]=Math.max(last[1],to);
  else spans.push([from,to]);
 }
 return spans;
}
function coverage(windows,events){
 let i=0;
 return windows.map(([a,b])=>{
  let total=0;
  while(i<events.length&&events[i][1]<=a)i++;
  for(let k=i;k<events.length&&events[k][0]<b;k++){
   const [from,to]=events[k];
   total+=Math.min(b,to)-Math.max(a,from);
  }
  return total;
 });
}
export function collectThreads(){
 let limit=false,count=0,invalid=false,frameThread,leadingEnd=-Infinity,trailingStart=Infinity;
 const names=new Map(),data=new Map();
 function receive(batch){
  if(!Array.isArray(batch?.value)){invalid=true;return;}
  for(const event of batch.value){
   if(!event||typeof event!=='object'){invalid=true;continue;}
   const {ph,name,pid,tid,ts,dur,tdur}=event;
   if(!Number.isSafeInteger(pid)||!Number.isSafeInteger(tid)){
    if(name==='ProxyMain::BeginMainFrame')invalid=true;
    continue;
   }
   const id=pid+'-'+tid;
   if(ph==='M'&&name==='thread_name'&&labels.has(event.args?.name)){
    if(names.size<50)names.set(id,event.args.name);
    else limit=true;
   }
   // Chrome also publishes flow arrows (s,t,f) for each main task.
   // A trace boundary can cut a task in half. Never span an incomplete task.
   if(name==='ProxyMain::BeginMainFrame'&&(ph==='B'||ph==='E')){
    if(!Number.isFinite(ts))invalid=true;
    if(ph==='B')trailingStart=Math.min(trailingStart,ts);
    else leadingEnd=Math.max(leadingEnd,ts);
   }
   if(ph!=='X'||!wanted.has(name))continue;
   if(!Number.isFinite(ts)||!Number.isFinite(dur)||dur<0||!Number.isFinite(ts+dur)){invalid=true;continue;}
   if(name==='ProxyMain::BeginMainFrame'){
    frameThread??=id;
    if(frameThread!==id)invalid=true;
   }
   if(++count>100000){limit=true;continue;}
   if(!data.has(id))data.set(id,new Map());
   const thread=data.get(id);
   if(!thread.has(name))thread.set(name,[]);
   thread.get(name).push([ts,ts+dur,Number.isFinite(tdur)&&tdur>=0?tdur:null]);
  }
 }
 function finish(info){
  const loss=typeof info?.dataLossOccurred==='boolean'?info.dataLossOccurred:null;
  const entries=[];
  for(const [id,role] of names){
   const rows=data.get(id);if(!rows)continue;
   for(const name of labels.get(role)){
    const values=rows.get(name);
    if(!values?.length)continue;
    values.sort((a,b)=>a[0]-b[0]);
    entries.push({thread:role,slot:[...names.keys()].indexOf(id),name,values});
   }
  }
  // All threads share the trace clock. Refuse to join ambiguous renderer
  // threads, overlapping frames or incomplete traces. A coincident interval
  // is evidence of concurrent activity and cannot establish causation.
  const frames=entries.filter(x=>x.name==='ProxyMain::BeginMainFrame');
  const calls=frames[0]?.values??[],gaps=[];
  const overlap=calls.some(([start],i)=>i>0&&start<calls[i-1][1]);
  if(calls.length&&(leadingEnd>calls[0][0]||trailingStart<calls.at(-1)[1]))invalid=true;
  const status=limit?'limit':invalid||overlap?'invalid':loss!==false?'unconfirmed':
   frames.length!==1||calls.length<2?'insufficient':'complete';
  if(status==='complete'){
   for(let i=1;i<calls.length;i++){
    const a=calls[i-1][1],b=calls[i][0];
    if(b-a>=50000)gaps.push([a,b]);
   }
  }
  const threads=entries.map(({thread,slot,name,values})=>{
   const ranges=merged(values),covered=coverage(gaps,ranges);
   return {thread,slot,name,
    durationMs:stats(values.map(([a,b])=>b-a)),
    threadCpuMs:stats(values.map(x=>x[2]).filter(Number.isFinite)),
    startIntervalMs:stats(values.slice(1).map(([a],i)=>a-values[i][0])),
    unionMs:ranges.reduce((s,[a,b])=>s+b-a,0)/1000,
    longGapOverlapMs:stats(covered),totalOverlapMs:covered.reduce((s,v)=>s+v,0)/1000};
  });
  return {status,loss,longGapMs:stats(gaps.map(([a,b])=>b-a)),
   totalLongGapMs:gaps.reduce((s,[a,b])=>s+b-a,0)/1000,threads,
   note:'Individual Chrome CPU events may nest. Do not add rows. Overlap counts the union within gaps of at least 50 ms between main frame tasks. No display-present or GPU execution timings.'};
 }
 return {receive,finish};
}
export function browserSlice(browser,save,delayMs=30000,durationMs=8000){
 let state='idle',timer,session,owned=false,draining=false;
 const group=collectThreads();
 function finish(result){
  if(state==='closed')return;
  state='closed';clearTimeout(timer);
  if(session){
   session.off('Tracing.dataCollected',group.receive);
   session.off('Tracing.tracingComplete',complete);
   void session.detach().catch(()=>{});
  }
  save({diagnosticOnly:true,delayMs,durationMs,...result});
 }
 function complete(info){
  if(state==='closed')return;
  if(state!=='reading'){finish({status:'interrupted'});return;}
  try{finish(group.finish(info));}catch{finish({status:'decode-failed'});}
 }
 async function end(cancel){
  if(state==='closed')return;
  if(cancel)draining=true;
  if(state==='starting')return;
  clearTimeout(timer);
  if(state==='reading'){finish({status:'interrupted'});return;}
  if(!owned){finish({status:'inactive'});return;}
  owned=false;
  state=draining?'cancelled':'reading';
  timer=setTimeout(()=>finish({status:'read-timeout'}),10000);
  try{await session.send('Tracing.end');}catch{finish({status:'end-failed'});}
 }
 async function start(){
  state='starting';
  timer=setTimeout(()=>finish({status:'start-timeout'}),10000);
  try{
   session=await browser.newBrowserCDPSession();
   if(state==='closed'){void session.detach().catch(()=>{});return;}
   if(draining){finish({status:'cancelled'});return;}
   await session.send('Tracing.start',{transferMode:'ReportEvents',traceConfig:{
    recordMode:'recordUntilFull',traceBufferSizeInKb:49152,
    includedCategories:['toplevel','gpu','cc','viz','benchmark','disabled-by-default-gpu.service']
   }});
   if(state==='closed')return;
   clearTimeout(timer);
   session.on('Tracing.dataCollected',group.receive);
   session.on('Tracing.tracingComplete',complete);
   owned=true;state='active';
   if(draining)void end(true);
   else timer=setTimeout(()=>void end(false),durationMs);
  }catch{finish({status:'unavailable'});}
 }
 return active=>{
  if(!active){void end(true);return;}
  if(state!=='idle')return;
  state='scheduled';timer=setTimeout(()=>void start(),delayMs);
 };
}
