export type GraphicsPhase='ready'|'lost'|'restoring'|'failed'|'unavailable'|'disposed';
export interface GraphicsRecoveryHooks {
 context:()=>{isContextLost():boolean};
 suspend:()=>void;
 restore:(signal:AbortSignal)=>Promise<void>;
 resume:()=>void;
}
export interface GraphicsRecoveryEvent {phase:GraphicsPhase;generation:number;atMs:number;message?:string;}

/** Owns the interruption boundary, never the ride or its simulation objects.
 * GPU work is deferred beyond the native restored event: this listener can
 * be installed before Three's renderer and its resource-owner listeners. */
export class GraphicsRecovery {
 private phase:GraphicsPhase='ready';private generation=0;private losses=0;private recoveries=0;
 private restored=false;private terminal=false;private hooks?:GraphicsRecoveryHooks;
 private work?:AbortController;private timer?:ReturnType<typeof setTimeout>;private attemptTask?:ReturnType<typeof setTimeout>;
 private events:GraphicsRecoveryEvent[]=[];private failure='';
 private tail:Promise<void>=Promise.resolve();
 private canvas:EventTarget;private changed:(state:ReturnType<GraphicsRecovery['snapshot']>)=>void;
 private hidden:()=>boolean;private waitMs:number;private restoreMs:number;
 constructor(canvas:EventTarget,changed:(state:ReturnType<GraphicsRecovery['snapshot']>)=>void,
  hidden:()=>boolean=()=>document.hidden,waitMs=12000,restoreMs=90000){
  this.canvas=canvas;this.changed=changed;this.hidden=hidden;this.waitMs=waitMs;this.restoreMs=restoreMs;
  canvas.addEventListener('webglcontextlost',this.onLost);
  canvas.addEventListener('webglcontextrestored',this.onRestored);
  canvas.addEventListener('webglcontextcreationerror',this.onUnavailable);
 }
 private publish(phase:GraphicsPhase,message=''){
  this.phase=phase;this.failure=message;
  this.events.push({phase,generation:this.generation,atMs:performance.now(),...(message?{message}:{})});
  this.changed(this.snapshot());
 }
 private cancel(){clearTimeout(this.timer);this.timer=undefined;clearTimeout(this.attemptTask);this.attemptTask=undefined;this.work?.abort(new DOMException('Graphics generation changed','AbortError'));this.work=undefined;}
 private scheduleAttempt(){
  if(this.attemptTask!==undefined||this.phase==='disposed'||this.terminal)return;
  const generation=this.generation;
  // Native event dispatch may checkpoint microtasks between listeners. A task
  // boundary lets Three and the context epoch finish before GPU work starts.
  this.attemptTask=setTimeout(()=>{this.attemptTask=undefined;if(this.generation===generation)this.attempt();},0);
 }
 private onLost=(event:Event)=>{event.preventDefault();this.lost();};
 private onUnavailable=()=>{
  if(this.phase==='disposed')return;
  this.cancel();this.generation++;this.terminal=true;this.hooks?.suspend();
  this.publish('unavailable','The browser could not start the graphics device.');
 };
 private onRestored=()=>{
  if(this.phase==='ready'||this.phase==='disposed'||this.terminal)return;
  this.restored=true;clearTimeout(this.timer);this.timer=undefined;
  this.scheduleAttempt();
 };
 lost(){
  if(this.phase==='disposed'||this.terminal||(this.phase!=='ready'&&!this.restored))return;
  this.cancel();this.generation++;this.losses++;this.restored=false;
  this.hooks?.suspend();this.publish('lost');
  const generation=this.generation;
  this.timer=setTimeout(()=>{
   if(this.generation===generation&&this.phase==='lost')this.publish('failed','The browser has not restored the graphics device yet.');
  },this.waitMs);
 }
 connect(hooks:GraphicsRecoveryHooks){
  if(this.phase==='disposed')throw Error('Graphics recovery is disposed');
  this.hooks=hooks;
  if(this.phase!=='ready'){hooks.suspend();this.scheduleAttempt();}
 }
 visibilityChanged(){
  if(this.hidden()){
   if(this.phase==='restoring'){this.cancel();this.publish('lost','Graphics recovery is paused while this tab is hidden.');}
  }else this.scheduleAttempt();
 }
 retry(){if(this.phase==='failed'&&!this.terminal)this.scheduleAttempt();}
 private attempt(){
  if(!this.hooks||!this.restored||this.hidden()||this.terminal||this.phase==='ready'||this.phase==='restoring'||this.phase==='disposed')return;
  if(this.hooks.context().isContextLost())return;
  const generation=this.generation,hooks=this.hooks,work=new AbortController();
  this.work=work;clearTimeout(this.timer);this.publish('restoring');
  const current=()=>this.generation===generation&&this.work===work&&!work.signal.aborted&&this.phase==='restoring';
  this.timer=setTimeout(()=>{
   if(!current())return;
   work.abort(new Error('Graphics restoration exceeded its preparation deadline.'));
   this.work=undefined;this.publish('failed','Graphics restoration took too long. Your ride is still paused.');
  },this.restoreMs);
  const task=this.tail.then(async()=>{if(current())await hooks.restore(work.signal);});
  this.tail=task.catch(()=>{});
  void task.then(()=>{
   if(!current())return;
   if(hooks.context().isContextLost()){this.lost();return;}
   if(this.hidden()){this.visibilityChanged();return;}
   clearTimeout(this.timer);this.timer=undefined;this.work=undefined;
   try{hooks.resume();}catch(error){this.publish('failed',error instanceof Error?error.message:String(error));return;}
   if(this.generation!==generation||this.phase!=='restoring')return;
   this.recoveries++;this.publish('ready');
  },error=>{
   if(!current())return;
   clearTimeout(this.timer);this.timer=undefined;this.work=undefined;
   if(hooks.context().isContextLost()){this.lost();return;}
   this.publish('failed',error instanceof Error?error.message:String(error));
  });
 }
 /** An incomplete boot owns listeners and scene objects. It cannot be replayed
  * in place or certified as recovered; keep an explicit reload action. */
 startupFailed(error:unknown){
  if(this.phase==='ready'||this.phase==='disposed'||this.phase==='unavailable')return;
  this.cancel();this.terminal=true;
  this.publish('failed',error instanceof Error?error.message:String(error));
 }
 check(gl:{isContextLost():boolean}){if(gl.isContextLost())this.lost();return this.phase==='ready';}
 get blocked(){return this.phase!=='ready';}
 get canRetry(){return this.phase==='failed'&&this.restored&&!this.terminal;}
 snapshot(){return{phase:this.phase,generation:this.generation,losses:this.losses,recoveries:this.recoveries,message:this.failure,events:this.events.map(event=>({...event}))};}
 dispose(){
  if(this.phase==='disposed')return;
  this.cancel();this.canvas.removeEventListener('webglcontextlost',this.onLost);this.canvas.removeEventListener('webglcontextrestored',this.onRestored);this.canvas.removeEventListener('webglcontextcreationerror',this.onUnavailable);this.phase='disposed';
 }
}
