/** Complete shadow-depth programs already created by the ORIGINAL loading-screen
 * draw. This moves driver link/reflection checks earlier; no shader, material,
 * draw command, geometry, shadow, or graphics quality is changed. */
export interface PendingShadowProgram {
  program: WebGLProgram;
  getUniforms(): unknown;
}

type GL = Pick<WebGL2RenderingContext,
  'getExtension'|'getProgramParameter'|'isContextLost'|'flush'|'LINK_STATUS'>;

type Options={clock?:()=>number;sleep?:()=>Promise<void>;deadlineMs?:number};

/** Fail closed if a submitted depth program cannot link or the prewarm times
 * out. Never claim that this proves frame-time or visual-parity acceptance. */
export async function finishWarmShadowPrograms(
  gl:GL, submitted:readonly PendingShadowProgram[], options:Options={}
):Promise<number>{
  if(!submitted.length)return 0;
  const clock=options.clock??(()=>performance.now());
  const sleep=options.sleep??(()=>new Promise<void>(resolve=>setTimeout(resolve,10)));
  const deadlineMs=options.deadlineMs??15_000;
  if(!Number.isFinite(deadlineMs)||deadlineMs<=0)throw Error('Invalid shadow-program warmup deadline');
  const deadline=clock()+deadlineMs;
  if(gl.isContextLost())throw Error('WebGL context lost while preparing shadow-depth programs');
  const parallel=gl.getExtension('KHR_parallel_shader_compile');
  const seen=new Set<WebGLProgram>();
  const pending:PendingShadowProgram[]=[];
  for(const entry of submitted){
    if(!seen.has(entry.program)){seen.add(entry.program);pending.push(entry);}
  }
  gl.flush();
  let verified=0;
  while(pending.length){
    if(gl.isContextLost())throw Error('WebGL context lost while preparing shadow-depth programs');
    for(let i=0;i<pending.length;){
      const entry=pending[i];
      if(parallel&&!gl.getProgramParameter(entry.program,parallel.COMPLETION_STATUS_KHR)){
        i++;continue;
      }
      if(!gl.getProgramParameter(entry.program,gl.LINK_STATUS))throw Error('Shadow-depth shader failed to link');
      // Three r185 caches uniform/attribute reflection here, rather than at
      // the first ridden shadow draw (the measured native programStatus spike).
      entry.getUniforms();
      pending.splice(i,1);
      verified++;
    }
    if(pending.length){
      if(clock()>=deadline)throw Error('Shadow-depth program preparation timed out');
      await sleep();
    }
  }
  return verified;
}
