/** Optional elapsed-time samples from the local desktop render trace. */
import type {WebGLRenderer,Camera,Scene} from 'three';
type Renderer=Pick<WebGLRenderer,'getContext'|'render'|'renderBufferDirect'|'getRenderTarget'|'getScissorTest'|'xr'|'info'|'domElement'>;
type Canopy='sunset'|'jefferson';
type Ext={TIME_ELAPSED_EXT:number;GPU_DISJOINT_EXT:number;QUERY_COUNTER_BITS_EXT:number};
type Row={
 eligibleOrdinal:number;eyeX:number;eyeZ:number;calls:number;triangles:number;elapsedNs:number;
 beginMs:number;endMs:number;lastPendingPollMs:number|null;firstAvailablePollMs:number
};
type Ticket={query:WebGLQuery;row:Row;polls:number;group?:Canopy};
type State='unsupported'|'no-counter'|'observing'|'budget'|'lost'|'stopped'|'error';
export type LocalReceipt={
 diagnosticOnly:true;status:State;counterBits:number|null;
 eligible:number;attempts:number;disjoint:number;busy:number;expired:number;
 invalid:number;interrupted:number;outstanding:number;rows:Row[];note:string;
 canopyAttempts:number;canopyRows:(Row&{group:Canopy})[]
};
const MAX=160,EVERY=11,POLLS=6;
const installed=new WeakSet<object>();

// Input desktopMetal must be main.ts's existing positively identified native
// ANGLE Apple Metal result. The normal profile, manual, GPS, tablets, XR,
// coarse-pointer and public pages must not enter this observer.
export function localMetal(
 renderer:Renderer,scene:Scene,view:Camera,
 desktopMetal:boolean,coarsePointer:boolean,gate:{active:boolean}|undefined
){
 if(!gate||desktopMetal!==true||coarsePointer!==false||installed.has(renderer))return;
 const page=globalThis.location;
 if(!page||page.protocol!=='http:'||!['127.0.0.1','localhost','[::1]'].includes(page.hostname))return;
 const qs=new URLSearchParams(page.search);
 if(qs.size!==3||qs.get('profile')!=='1'||qs.get('locationPerf')!=='1'||qs.get('renderTrace')!=='1')return;
 const stats:LocalReceipt={diagnosticOnly:true,status:'unsupported',counterBits:null,
  eligible:0,attempts:0,disjoint:0,busy:0,expired:0,invalid:0,interrupted:0,outstanding:0,rows:[],
  canopyAttempts:0,canopyRows:[],
  note:'GPU elapsed queries cover sampled primary display renders including nested passes and any GPU idle. Earlier world updates and presentation are excluded. '+
   'Separate canopyRows time the first contiguous display run of the named group, including any intervening work, never total vegetation cost. '+
   'Page performance.now() stamps bracket query submission. Poll stamps bound observed availability only. They do not measure GPU duration or presentation. '+
   'Never join eligibleOrdinal to ride samples or external fences. Instrumentation can perturb timing. Missing results are unknown.'};
 let gl:WebGL2RenderingContext,ext:Ext,waiting:Ticket|undefined,current:Ticket|undefined;
 const original=renderer.render;
 const direct=renderer.renderBufferDirect;
 let target:Canopy|undefined;
 let inside=false,stopped=false;
 const stopLost=()=>stop('lost');
 const stopPage=()=>stop('stopped');
 function release(query:WebGLQuery){
  try{if(!gl.isContextLost())gl.deleteQuery(query);}catch{/* No retry or exception escapes. */}
 }
 function interrupt(){
  if(waiting){stats.interrupted++;release(waiting.query);waiting=undefined;stats.outstanding=0;}
 }
 function stop(status:State){
  if(stopped)return;
  stopped=true;stats.status=status;
  if(status==='lost'){if(waiting)stats.interrupted++;waiting=undefined;stats.outstanding=0;}
  else interrupt();
  try{if(renderer.render===wrapped)renderer.render=original;}catch{}
  try{if(renderer.renderBufferDirect===draw)renderer.renderBufferDirect=direct;}catch{}
  try{renderer.domElement.removeEventListener('webglcontextlost',stopLost);}catch{}
  try{renderer.domElement.removeEventListener('webglcontextrestored',stopLost);}catch{}
  try{globalThis.removeEventListener?.('pagehide',stopPage);}catch{}
 }
 function poll(){
  const pending=waiting;
  if(!pending)return;
  if(gl.isContextLost()){stop('lost');return;}
  const before=performance.now(),available=gl.getQueryParameter(pending.query,gl.QUERY_RESULT_AVAILABLE);
  const after=available===true?performance.now():0,row=pending.row;
  if(!Number.isFinite(before)||before<(row.lastPendingPollMs??row.endMs)||typeof available!=='boolean')stats.invalid++;
  else if(!available){
   // Use the start of a negative poll and the end of the first positive
   // poll, so a browser pause inside either call cannot narrow the window.
   row.lastPendingPollMs=before;
   if(++pending.polls<POLLS)return;
   stats.expired++;
  }
  else if(!Number.isFinite(after)||after<before)stats.invalid++;
  else if(gl.getParameter(ext.GPU_DISJOINT_EXT)!==false)stats.disjoint++;
  else{
   const n=gl.getQueryParameter(pending.query,gl.QUERY_RESULT);
   if(gl.isContextLost()){stop('lost');return;}
   if(!Number.isSafeInteger(n)||n<=0||n>=2**stats.counterBits!)stats.invalid++;
   else if(pending.group)stats.canopyRows.push({...row,group:pending.group,firstAvailablePollMs:after,elapsedNs:n});
   else stats.rows.push({...row,firstAvailablePollMs:after,elapsedNs:n});
  }
  release(pending.query);waiting=undefined;stats.outstanding=0;
 }
 function begin(){
  if(!gate!.active||globalThis.document?.hidden||renderer.xr.isPresenting){interrupt();return;}
  if(renderer.getRenderTarget()!==null||renderer.getScissorTest())return;
  const ordinal=++stats.eligible;
  if(waiting)poll();
  if(stopped||waiting)return;
  if(stats.attempts>=MAX){stop('budget');return;}
  // Leave the six original polls before the next full-frame sample free
  // to drain a single optional query. No overlap and no blocking waits.
  if((ordinal-1)%EVERY===4&&stats.canopyAttempts<20&&view.position.x>=285&&view.position.x<=470){
   target=Math.floor((ordinal-1)/EVERY)%2?'jefferson':'sunset';
  }
  if((ordinal-1)%EVERY!==0)return;
  stats.attempts++;
  issue(ordinal);
 }
 function issue(ordinal:number,group?:Canopy){
  if(gl.isContextLost()){stop('lost');return;}
  if(gl.getQuery(ext.TIME_ELAPSED_EXT,gl.CURRENT_QUERY)!==null){stats.busy++;return;}
  if(gl.getParameter(ext.GPU_DISJOINT_EXT)!==false){stats.disjoint++;return;}
  const {x:eyeX,z:eyeZ}=view.position;
  if(!Number.isFinite(eyeX)||!Number.isFinite(eyeZ)){stats.invalid++;return;}
  const query=gl.createQuery();
  if(!query){stop('error');return;}
  try{
   const beginMs=performance.now();
   if(!Number.isFinite(beginMs)||beginMs<0){stats.invalid++;release(query);return;}
   gl.beginQuery(ext.TIME_ELAPSED_EXT,query);
   current={query,polls:0,group,row:{eligibleOrdinal:ordinal,eyeX,eyeZ,elapsedNs:0,calls:0,triangles:0,
    beginMs,endMs:0,lastPendingPollMs:null,firstAvailablePollMs:0}};
  }catch(error){release(query);throw error;}
  stats.outstanding=1;
 }
 function finish(success:boolean){
  if(!current)return;
  const ticket=current;
  current=undefined;
  let kept=false;
  try{
   if(stats.status==='lost'||gl.isContextLost()){stop('lost');return;}
   gl.endQuery(ext.TIME_ELAPSED_EXT);
   ticket.row.endMs=performance.now();
   if(!Number.isFinite(ticket.row.endMs)||ticket.row.endMs<ticket.row.beginMs){stats.invalid++;return;}
   if(stopped||!success||!gate!.active){stats.interrupted++;return;}
   let {calls,triangles}=renderer.info.render;
   if(ticket.group){calls-=ticket.row.calls;triangles-=ticket.row.triangles;}
   if(!Number.isSafeInteger(calls)||calls<1||!Number.isSafeInteger(triangles)||triangles<0){stats.invalid++;return;}
   ticket.row.calls=calls;ticket.row.triangles=triangles;
   waiting=ticket;kept=true;
  }finally{
   if(!kept){stats.outstanding=0;if(stats.status!=='lost')release(ticket.query);}
  }
 }
 const draw:WebGLRenderer['renderBufferDirect']=function(this:WebGLRenderer,camera,world,geo,material,object,group){
  if(!stopped&&inside&&(target||current?.group)){
   try{
    const kind=current?.group??target;
    const display=this===renderer&&camera===view&&world===scene&&renderer.getRenderTarget()===null&&
     !renderer.getScissorTest()&&!renderer.xr.isPresenting&&gate!.active&&!globalThis.document?.hidden;
    const match=display&&group==null&&'isInstancedMesh' in object&&object.isInstancedMesh===true&&
     (kind==='sunset'?object.name.startsWith('Sunset Point maple leaves '):
      object.name==='Jefferson cottonwood canopy'||object.name==='Jefferson sycamore canopy');
    if(current?.group&&!match)finish(display);
    else if(match&&target){
     const selected=target;target=undefined;stats.canopyAttempts++;
     issue(stats.eligible,selected);
     if(current){current.row.calls=renderer.info.render.calls;current.row.triangles=renderer.info.render.triangles;}
    }
   }catch{stop('error');}
  }
  return direct.call(this,camera,world,geo,material,object,group);
 };
 const wrapped:WebGLRenderer['render']=function(this:Renderer,root,camera){
  if(stopped||inside||this!==renderer||root!==scene||camera!==view)return original.call(this,root,camera);
  inside=true;
  let success=false;
  try{
   try{begin();}catch{stop('error');}
   const result=original.call(this,root,camera);success=true;return result;
  }finally{
   target=undefined;
   try{
    finish(success);
    if(!success&&waiting?.group)interrupt();
   }catch{stop('error');}
   inside=false;
  }
 };
 const api={stats,dispose:stopPage};
 try{
  gl=renderer.getContext() as WebGL2RenderingContext;
  if(gl.isContextLost()){stats.status='lost';return api;}
  const timer=gl.getExtension('EXT_disjoint_timer_query_webgl2') as Ext|null;
  if(!timer||typeof gl.createQuery!=='function'||typeof gl.getQuery!=='function'||
    typeof gl.getQueryParameter!=='function'||typeof gl.beginQuery!=='function'||
    typeof gl.endQuery!=='function'||typeof gl.deleteQuery!=='function')return api;
  ext=timer;
  if(![ext.TIME_ELAPSED_EXT,ext.GPU_DISJOINT_EXT,ext.QUERY_COUNTER_BITS_EXT].every(Number.isSafeInteger))return api;
  const bits:unknown=gl.getQuery(ext.TIME_ELAPSED_EXT,ext.QUERY_COUNTER_BITS_EXT);
  if(typeof bits!=='number'||!Number.isInteger(bits)||bits<1||bits>64){stats.status='no-counter';return api;}
  stats.counterBits=bits;
  renderer.domElement.addEventListener('webglcontextlost',stopLost);
  renderer.domElement.addEventListener('webglcontextrestored',stopLost);
  globalThis.addEventListener?.('pagehide',stopPage);
  renderer.render=wrapped;
  if(typeof direct==='function')renderer.renderBufferDirect=draw;
  installed.add(renderer);
  stats.status='observing';
 }catch{stop('error');}
 return api;
}
