/** Opt-in, local-only bridge traversal receipt. No GL calls, timing substitutions,
 * scenery changes, or release acceptance side effects. The gate measures actual
 * eligible callback intervals, NOT GPU execution or compositor presentation. */
const TARGET_MS=16,MAX_STEP_METRES=25;
const finite=value=>typeof value==='number'&&Number.isFinite(value);
const operations=['programStatus','uniformReflection','attributeReflection','programCompile','programLink','textureUpload','bufferData','bufferSubData','directDraw','draw','multisampleStorage','framebufferBlit'];
export class BridgeCrossingTrace {
 constructor(bridge,limit=30000){
  const [ax,az]=bridge.a,[bx,bz]=bridge.b,dx=bx-ax,dz=bz-az,length=Math.hypot(dx,dz);
  if(![ax,az,bx,bz,length,bridge.width].every(finite)||length<=0||bridge.width<=0||!Number.isSafeInteger(limit)||limit<1||limit>150000)throw Error('Invalid bridge trace geometry or sample limit');
  this.bridge={a:[ax,az],b:[bx,bz],width:bridge.width,length};
  this.ux=dx/length;this.uz=dz/length;this.limit=limit;
  this.previous=null;this.status='not-started';this.entered=false;this.exited=false;
  this.rows=[];this.reasons=[];this.count=0;this.dropped=0;this.overBudget=0;this.over250=0;this.renderOverBudget=0;this.maxFrameMs=0;this.maxRenderSubmitCpuMs=0;
 }
 interrupt(reason='capture boundary interrupted traversal'){
  if(this.status==='capturing'){this.status='interrupted';this.reasons.push(reason);}
  this.previous=null;
 }
 record(frame){
  if(this.status==='complete'||this.status==='interrupted')return;
  if(!Number.isSafeInteger(frame.sample)||frame.sample<1||![frame.x,frame.z,frame.elapsedMs,frame.frameMs,frame.draws,frame.triangles,frame.textures,frame.geometries].every(finite)||frame.frameMs<=0||frame.elapsedMs<0||!Array.isArray(frame.times)||frame.times.length!==5||frame.times.some(v=>!finite(v)||v<0)||[frame.draws,frame.triangles,frame.textures,frame.geometries].some(v=>v<0)){
   this.interrupt('invalid frame or position');return;
  }
  const {a,width,length}=this.bridge,dx=frame.x-a[0],dz=frame.z-a[1];
  const point={x:frame.x,z:frame.z,alongMetres:dx*this.ux+dz*this.uz,lateralMetres:dx*this.uz-dz*this.ux,sample:frame.sample,elapsedMs:frame.elapsedMs};
  const prev=this.previous;this.previous=point;
  const inLane=p=>Math.abs(p.lateralMetres)<=width/2;
  const inside=inLane(point)&&point.alongMetres>=0&&point.alongMetres<=length;
  if(this.status==='not-started'){
   const crossesEntry=!!prev&&inLane(prev)&&inLane(point)&&prev.alongMetres<=0&&point.alongMetres>=0;
   if(!inside&&!crossesEntry)return;
   this.status='capturing';this.entered=crossesEntry;
   if(!crossesEntry)this.reasons.push('complete Jefferson-side entry not observed');
  }
  const continuous=!!prev&&point.sample===prev.sample+1&&Math.abs(point.elapsedMs-prev.elapsedMs-frame.frameMs)<.01&&Math.hypot(point.x-prev.x,point.z-prev.z)<=MAX_STEP_METRES;
  const withinCorridor=inLane(point)&&(!prev||inLane(prev));
  const row={...point,frameMs:frame.frameMs,simulationCpuMs:frame.times[0],presentationCpuMs:frame.times[1],worldAndActivityCpuMs:frame.times[2],renderSubmitCpuMs:frame.times[3],hudCpuMs:frame.times[4],draws:frame.draws,triangles:frame.triangles,textures:frame.textures,geometries:frame.geometries,previousSample:prev?.sample??null,submission:null};
  if(frame.submission&&frame.submission.invalidObservations===0){
   const measured={};
   for(const name of operations){const item=frame.submission.operations?.[name];if(item&&Number.isSafeInteger(item.calls)&&item.calls>=0&&finite(item.cpuMs)&&item.cpuMs>=0&&finite(item.maxCpuMs)&&item.maxCpuMs>=0)measured[name]={calls:item.calls,cpuMs:item.cpuMs,maxCpuMs:item.maxCpuMs};}
   row.submission={operations:measured,topDirectDraws:(frame.submission.topDirectDraws??[]).slice(0,3).map(draw=>({...draw})),bridgeMaterialQueries:(frame.submission.bridgeMaterialQueries??[]).slice(0,8).map(draw=>({...draw}))};
  }
  this.count++;if(frame.frameMs>=TARGET_MS)this.overBudget++;
  if(frame.frameMs>250)this.over250++;
  if(row.renderSubmitCpuMs>=TARGET_MS)this.renderOverBudget++;
  this.maxFrameMs=Math.max(this.maxFrameMs,frame.frameMs);this.maxRenderSubmitCpuMs=Math.max(this.maxRenderSubmitCpuMs,row.renderSubmitCpuMs);
  if(this.rows.length<this.limit)this.rows.push(row);else this.dropped++;
  if(!continuous||!withinCorridor){this.interrupt(!continuous?'missing, invalid or discontinuous traversal interval':'left the authored bridge corridor');return;}
  if(point.alongMetres<0){this.interrupt('returned to Jefferson before crossing');return;}
  if(point.alongMetres>=length){this.exited=true;this.status='complete';}
 }
 report(){
  const complete=this.status==='complete'&&this.entered&&this.exited&&!this.reasons.length&&this.dropped===0&&this.count>0;
  return {version:1,diagnosticOnly:true,releaseAcceptance:false,scope:'Jefferson-to-island authored bridge corridor; entry and exit intervals included',bridge:{...this.bridge,a:[...this.bridge.a],b:[...this.bridge.b]},targetFrameMsExclusive:TARGET_MS,status:this.status,entered:this.entered,exited:this.exited,complete,reasons:[...this.reasons],frameCount:this.count,droppedSamples:this.dropped,framesAtOrAbove16Ms:this.overBudget,framesOver250Ms:this.over250,renderSubmissionsAtOrAbove16Ms:this.renderOverBudget,maxFrameMs:this.count?this.maxFrameMs:null,maxRenderSubmitCpuMs:this.count?this.maxRenderSubmitCpuMs:null,strictSub16FrameIntervalsPassed:complete&&this.overBudget===0,strictSub16RenderSubmissionPassed:complete&&this.renderOverBudget===0,gpuExecutionMs:null,gpuVramBytes:null,rows:JSON.parse(JSON.stringify(this.rows)),note:'Frame intervals include driver waits and browser scheduling; CPU scopes can overlap. Submission timing belongs to this callback, while the following frame interval includes its delay. This is not GPU timing or physical-device certification; no existing performance gate is changed.'};
 }
}
