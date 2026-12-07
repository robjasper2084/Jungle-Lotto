/** Complete shadow-depth programs already created by the ORIGINAL loading-screen
 * draw. This moves driver link/reflection checks earlier; no shader, material,
 * draw command, geometry, shadow, or graphics quality is changed. */
export interface PendingShadowProgram {
  program: WebGLProgram;
  getUniforms(): unknown;
}

type GL = Pick<WebGL2RenderingContext,
  'getExtension'|'getProgramParameter'|'isContextLost'|'flush'|'LINK_STATUS'>;

type Options={clock?:()=>number;sleep?:()=>Promise<void>;deadlineMs?:number;assertCurrent?:()=>void;assertLive?: (entry:PendingShadowProgram)=>void};

/** A context can restore with the same JS identity. Events therefore invalidate
 * the entire preparation, not merely the current isContextLost() reading. */
export function beginWarmupContextGuard(target:EventTarget,gl:Pick<GL,'isContextLost'>,getContext:()=>unknown){
 let current=true;
 const invalidate=()=>{current=false;};
 target.addEventListener('webglcontextlost',invalidate);
 target.addEventListener('webglcontextrestored',invalidate);
 const dispose=()=>{
  current=false;
  target.removeEventListener('webglcontextlost',invalidate);
  target.removeEventListener('webglcontextrestored',invalidate);
 };
 const assertCurrent=()=>{
  if(!current||getContext()!==gl||gl.isContextLost())
   throw Error('WebGL context generation changed during shader warmup');
 };
 try{assertCurrent();}catch(error){dispose();throw error;}
 return {assertCurrent,dispose};
}

/** Fail closed if a submitted depth program cannot link or the prewarm times
 * out. Never claim that this proves frame-time or visual-parity acceptance. */
export async function finishWarmShadowPrograms(
  gl:GL, submitted:readonly PendingShadowProgram[], options:Options={}
):Promise<number>{
  options.assertCurrent?.();
  if(!submitted.length)return 0;
  const clock=options.clock??(()=>performance.now());
  const sleep=options.sleep??(()=>new Promise<void>(resolve=>setTimeout(resolve,10)));
  const deadlineMs=options.deadlineMs??15_000;
  if(!Number.isFinite(deadlineMs)||deadlineMs<=0)throw Error('Invalid shadow-program warmup deadline');
  const deadline=clock()+deadlineMs;
  // A synchronous driver call cannot be interrupted by a JS deadline.
  // Check again when it returns, before doing more work or accepting success.
  const assertReadyWindow=()=>{
    options.assertCurrent?.();
    if(gl.isContextLost())throw Error('WebGL context lost while preparing shadow-depth programs');
    if(clock()>=deadline)throw Error('Shadow-depth program preparation timed out');
  };
  assertReadyWindow();
  const parallel=gl.getExtension('KHR_parallel_shader_compile');
  assertReadyWindow();
  const seen=new Set<WebGLProgram>();
  const pending:{entry:PendingShadowProgram;program:WebGLProgram;getUniforms:PendingShadowProgram['getUniforms']}[]=[];
  for(const entry of submitted){
    if(!seen.has(entry.program)){
      seen.add(entry.program);pending.push({entry,program:entry.program,getUniforms:entry.getUniforms});
    }
  }
  assertReadyWindow();
  gl.flush();
  assertReadyWindow();
  let verified=0;
  while(pending.length){
    assertReadyWindow();
    for(let i=0;i<pending.length;){
      assertReadyWindow();
      const {entry,program,getUniforms}=pending[i];
      const assertProgram=()=>{
        assertReadyWindow();
        if(entry.program!==program||entry.getUniforms!==getUniforms)
          throw Error('Shader program identity changed during warmup');
        options.assertLive?.(entry);
      };
      assertProgram();
      if(parallel){
        const complete=gl.getProgramParameter(program,parallel.COMPLETION_STATUS_KHR);
        assertProgram();
        if(!complete){i++;continue;}
      }
      const linked=gl.getProgramParameter(program,gl.LINK_STATUS);
      assertProgram();
      if(!linked)throw Error('Shadow-depth shader failed to link');
      // Three r185 caches uniform/attribute reflection here, rather than at
      // the first ridden shadow draw (the measured native programStatus spike).
      getUniforms.call(entry);
      assertProgram();
      pending.splice(i,1);
      verified++;
    }
    if(pending.length){
      assertReadyWindow();
      await sleep();
    }
  }
  assertReadyWindow();
  return verified;
}

/** Receipts live only inside one title or selected-gameplay preparation.
 * No persistent cache, no shader-key guessing, and no validation suppression. */
export function beginWarmupProgramBatch(target:EventTarget,gl:GL,getContext:()=>unknown,livePrograms:()=>readonly unknown[]){
 const guard=beginWarmupContextGuard(target,gl,getContext);
 const entries=new Map<WebGLProgram,{entry:PendingShadowProgram;program:WebGLProgram;getUniforms:PendingShadowProgram['getUniforms']}>();
 let state:'collecting'|'finishing'|'finished'|'disposed'='collecting';
 const assertCurrent=()=>guard.assertCurrent();
 function remember(entry:PendingShadowProgram){
  assertCurrent();
  if(state!=='collecting')throw Error('Shader warmup batch is not collecting');
  const old=entries.get(entry.program);
  if(old){
   if(old.entry!==entry||old.getUniforms!==entry.getUniforms)
    throw Error('Conflicting shader program identity in warmup batch');
   return;
  }
  entries.set(entry.program,{entry,program:entry.program,getUniforms:entry.getUniforms});
 }
 function assertLive(entry:PendingShadowProgram){
  assertCurrent();
  const receipt=entries.get(entry.program);
  if(!receipt||receipt.entry!==entry||receipt.getUniforms!==entry.getUniforms||!livePrograms().includes(entry))
   throw Error('Shader program was replaced or disposed during warmup');
 }
 function validateEntries(){
  assertCurrent();
  const live=new Set(livePrograms());
  for(const receipt of entries.values())
   if(!live.has(receipt.entry)||receipt.entry.program!==receipt.program||receipt.entry.getUniforms!==receipt.getUniforms)
    throw Error('Shader program was replaced or disposed during warmup');
 }
 async function finish(options:Omit<Options,'assertCurrent'|'assertLive'>={}){
  if(state!=='collecting')throw Error('Shader warmup batch already finished or disposed');
  state='finishing';validateEntries();
  const count=await finishWarmShadowPrograms(gl,Array.from(entries.values(),r=>r.entry),{...options,assertCurrent,assertLive});
  validateEntries();state='finished';return count;
 }
 function dispose(){state='disposed';entries.clear();guard.dispose();}
 return {remember,finish,assertCurrent,dispose};
}
export type WarmupProgramBatch=ReturnType<typeof beginWarmupProgramBatch>;
