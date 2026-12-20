import {prepareCoveredLaunchPrograms} from './softwareLaunchPrograms.ts';
import {warmTrafficPrograms} from './sceneWarmup.ts';
import {yieldStartupTask} from './startupWork.ts';
import {takePatrolDraw} from './stagePatrol.ts';
import {renderCoveredScreenWarmup} from './berthLampView.ts';
import {
 OrthographicCamera,Vector3,Vector4,WebGLRenderTarget,
 type Camera,type DirectionalLight,type Object3D,type Scene,type WebGLRenderer
} from 'three';
import {GpuFrameGate} from './gpuFramePacing.ts';
import {preparationEpoch,assertPreparationEpoch} from './gpuPreparationEpoch.ts';
import {verifyWarmDrawPrograms,newWarmProgramDiagnostics} from './landmarkPrograms.ts';

type WarmupPass={stage:'depth'|'screen';nested:boolean;target:string;wallMs:number;calls:number|null;triangles:number|null};
type FenceMetrics={fenceSubmitCpuMs:number;fencePollCpuMs:number;fencePolls:number;fenceWallMs:number;maxPollGapMs:number};
type WarmupReceipt={prelink?:{drawables:number;wallMs:number;programsBefore:number;programsAfter:number};x:number;z:number;view:number[]|null;fullLaunchDraw:boolean;forceAuthoredRoot:boolean;depthWallMs:number;screenWallMs:number;programWallMs:number;programs:ReturnType<typeof newWarmProgramDiagnostics>;programsBefore:number;programsAfter:number;fenceSubmitCpuMs:number;fencePollCpuMs:number;fencePolls:number;fenceWallMs:number;maxPollGapMs:number;passCount:number;passes:WarmupPass[];status:'preparing'|'complete'|'failed';error?:string;failedBatch?:SoftwareBatch;failedBatchFence?:FenceMetrics};
const warmupReceipts=new WeakMap<WebGLRenderer,WarmupReceipt[]>();
export function rideShadowWarmupReceipts(renderer:WebGLRenderer){return (warmupReceipts.get(renderer)??[]).map(receipt=>({...receipt,view:receipt.view?.slice()??null,programs:{...receipt.programs},...(receipt.prelink?{prelink:{...receipt.prelink}}:{}),...(receipt.failedBatch?{failedBatch:{...receipt.failedBatch}}:{}),...(receipt.failedBatchFence?{failedBatchFence:{...receipt.failedBatchFence}}:{}),passes:receipt.passes.map(pass=>({...pass}))}));}
function retainWarmupReceipt(renderer:WebGLRenderer,receipt:WarmupReceipt){const rows=warmupReceipts.get(renderer)??[];rows.push(receipt);if(rows.length>32)rows.shift();warmupReceipts.set(renderer,rows);}
// CPU wall times include synchronous driver work, not GPU execution times.
// The original fence remains the sole readiness proof.

function sampleDraw(renderer:WebGLRenderer,draw:WebGLRenderer['renderBufferDirect']){
 return (sampleSize:number,...args:Parameters<WebGLRenderer['renderBufferDirect']>)=>{
  const [,,geometry,,,group]=args;
  const {start,count}=geometry.drawRange;
  // Three intersects the draw range with the current material group.
  const first=Math.max(start,group?.start??start);
  const end=Math.min(start+count,group?group.start+group.count:Infinity);
  geometry.setDrawRange(first,Math.max(0,Math.min(sampleSize,end-first)));
  try{draw.call(renderer,...args);}
  finally{geometry.setDrawRange(start,count);}
 };
}

// ANGLE specializes Metal pipelines at the first draw, even for linked
// shaders. Submit the bridge bindings before the island texture and light
// preparation so the driver can work concurrently. No wait or new fence.
export function primeMetalPipelines(renderer:WebGLRenderer,scene:Scene,bridgeView:Camera,litActor?:Object3D){
 const epoch=preparationEpoch(renderer);
 assertPreparationEpoch(renderer,epoch);
 const draw=renderer.renderBufferDirect,sample=sampleDraw(renderer,draw);
 const target=renderer.getRenderTarget(),face=renderer.getActiveCubeFace(),level=renderer.getActiveMipmapLevel();
 const scissor=renderer.getScissor(new Vector4()),test=renderer.getScissorTest();
 const shadow=renderer.shadowMap,auto=shadow.autoUpdate,needs=shadow.needsUpdate;
 const visible=litActor?.visible;
 try{
  if(litActor)litActor.visible=true;
  shadow.autoUpdate=false;shadow.needsUpdate=false;
  renderer.setRenderTarget(null);renderer.setScissor(0,0,1,1);renderer.setScissorTest(true);
  renderer.renderBufferDirect=function(camera,world,geometry,material,object,group){
   if(camera!==bridgeView||world!==scene||renderer.getRenderTarget()!==null){
    draw.call(this,camera,world,geometry,material,object,group);
    return;
   }
   sample('isPoints' in object?1:'isLine' in object?2:3,camera,world,geometry,material,object,group);
  };
  renderCoveredScreenWarmup(renderer,scene,bridgeView);
  renderer.getContext().flush();
  assertPreparationEpoch(renderer,epoch);
 }finally{
  if(litActor)litActor.visible=visible!;
  renderer.renderBufferDirect=draw;shadow.autoUpdate=auto;shadow.needsUpdate=needs;
  renderer.setRenderTarget(target,face,level);renderer.setScissor(scissor);renderer.setScissorTest(test);
 }
}

// Native cold-view preparation retains the existing covered hull and road
// draws, but never waits on intermediate batches. All submitted work is
// covered by the caller's unchanged final native completion check.
function submitNativeColdView(renderer:WebGLRenderer,scene:Scene,view:Camera,epoch:AbortSignal,extra:Object3D[]){
 const gl=renderer.getContext(),draw=renderer.renderBufferDirect;
 const target=renderer.getRenderTarget(),face=renderer.getActiveCubeFace(),level=renderer.getActiveMipmapLevel();
 const scissor=renderer.getScissor(new Vector4()),clipped=renderer.getScissorTest();
 const shadow=renderer.shadowMap,auto=shadow.autoUpdate,needs=shadow.needsUpdate;
 const forced=extra.filter(o=>o.parent&&o.frustumCulled);
 let submitted=0;
 assertPreparationEpoch(renderer,epoch);
 try{
  shadow.autoUpdate=false;shadow.needsUpdate=false;
  renderer.setRenderTarget(null);renderer.setScissor(0,0,1,1);renderer.setScissorTest(true);
  for(const object of forced)object.frustumCulled=false;
  renderer.renderBufferDirect=function(camera,world,geometry,material,object,group){
   draw.call(this,camera,world,geometry,material,object,group);
   if(camera===view&&world===scene&&renderer.getRenderTarget()===null&&++submitted%16===0)gl.flush();
  };
  renderer.render(scene,view);
  gl.flush();
  assertPreparationEpoch(renderer,epoch);
 }finally{
  for(const object of forced)object.frustumCulled=true;
  renderer.renderBufferDirect=draw;shadow.autoUpdate=auto;shadow.needsUpdate=needs;
  renderer.setRenderTarget(target,face,level);renderer.setScissor(scissor);renderer.setScissorTest(clipped);
 }
}

// A private preparation camera can request prelinking for one covered view.
// Consume it before yielding so the restore-to-spawn pass stays unchanged.
const prelinkViews=new WeakMap<Camera,{coldView:boolean;extra:Object3D[]}>();
export function queueLaunchPrelink(view:Camera,coldView=false,extra:Object3D[]=[]){prelinkViews.set(view,{coldView,extra});}

/** Prepare Three's real depth programs while the ride selector covers the view.
 * compile() only visits color materials. The shadow pass chooses its own
 * programs based on the caster, including skinning and the material's maps.
 */
export async function warmRideShadows(renderer:WebGLRenderer,scene:Scene,rider:Object3D,x:number,z:number,launchView?:Camera,fullLaunchDraw=false,forceAuthoredRoot=false,softwareStartup=false,desktopMetal=false){
 const epoch=preparationEpoch(renderer);assertPreparationEpoch(renderer,epoch);
 const gl=renderer.getContext() as WebGL2RenderingContext;
 const light=renderer.shadowMap.enabled
  ?scene.children.find(object=>(object as DirectionalLight).isDirectionalLight&&object.castShadow) as DirectionalLight|undefined
  :undefined;
 if(!light&&!launchView)return;
 const receipt:WarmupReceipt={x,z,view:launchView?.position.toArray()??null,fullLaunchDraw,forceAuthoredRoot,depthWallMs:0,screenWallMs:0,programWallMs:0,programs:newWarmProgramDiagnostics(),programsBefore:renderer.info?.programs?.length??0,programsAfter:0,fenceSubmitCpuMs:0,fencePollCpuMs:0,fencePolls:0,fenceWallMs:0,maxPollGapMs:0,passCount:0,passes:[],status:'preparing'};
 try{
 const stageColour=launchView?takePatrolDraw(launchView):undefined;
 const queued=launchView&&prelinkViews.get(launchView);
 const prelink=queued&&new Set(queued.extra);
 if(launchView)prelinkViews.delete(launchView);
 const camera=new OrthographicCamera(-20,20,20,-20,.1,300);
 camera.position.set(x,120,z+12);camera.lookAt(x,0,z);
 const target=light?new WebGLRenderTarget(1,1):undefined;
 const previousTarget=renderer.getRenderTarget(),cube=renderer.getActiveCubeFace(),mip=renderer.getActiveMipmapLevel();
 const previousScissor=launchView?renderer.getScissor(new Vector4()):undefined;
 const scissorTest=launchView?renderer.getScissorTest():false;
 const draw=renderer.renderBufferDirect,visible=rider.visible,autoUpdate=light?.shadow.autoUpdate;
 const drawSample=sampleDraw(renderer,draw);
 const offset=light?new Vector3(x-light.target.position.x,0,z-light.target.position.z):undefined;
 if(light&&offset){
  light.position.add(offset);light.target.position.add(offset);
  light.shadow.autoUpdate=true;renderer.shadowMap.needsUpdate=true;
 }
 rider.visible=true;
 const culling:{object:Object3D;value:boolean}[]=[];
 const nativeRender=renderer.render;let nesting=0,stage:'depth'|'screen'='depth';
 try{
  renderer.render=function(drawScene,view){
   const nested=nesting++>0,started=performance.now(),target=this.getRenderTarget();
   const targetLabel=target?target.width+'x'+target.height+(target.texture?.name?' '+target.texture.name:''):'screen';
   try{nativeRender.call(this,drawScene,view);}
   finally{nesting--;const elapsed=performance.now()-started;receipt.passCount++;
    if(!nested){if(stage==='depth')receipt.depthWallMs+=elapsed;else receipt.screenWallMs+=elapsed;}
    if(receipt.passes.length<16||!nested){if(receipt.passes.length>=16)receipt.passes.shift();receipt.passes.push({stage,nested,target:targetLabel,wallMs:elapsed,calls:this.info?.render?.calls??null,triangles:this.info?.render?.triangles??null});}
   }
  };
  // Submit the explicitly selected actor's original mesh/skin bindings even
  // when its navigation has not yet started. Restore every temporary flag.
  if(forceAuthoredRoot)rider.traverse(object=>{if((object as Object3D&{isMesh?:boolean}).isMesh){culling.push({object,value:object.frustumCulled});object.frustumCulled=false;}});
  if(target){
   renderer.renderBufferDirect=function(view,drawScene,geometry,material,object,group){
    // Three r185 passes a null scene for a depth draw. Submit only the first
    // triangle so the driver prepares the actual vertex and depth pipeline.
    if(drawScene!==null){
     // Three has already applied LOD, layers, visibility and frustum tests.
     if(drawScene===scene&&view===launchView)prelink?.add(object);
     return;
    }
    drawSample(3,view,drawScene,geometry,material,object,group);
   };
   renderer.setRenderTarget(target);
   // SwiftShader can compile dozens of depth pipelines before the first
   // color fence. Prime them in small covered groups. Keep the complete
   // depth pass below so its final shadow map and draw order are unchanged.
   let depthComplete=false;
   if(softwareStartup&&launchView&&!fullLaunchDraw&&!prelink){
    const submit=renderer.renderBufferDirect,depthCamera=launchView;
    // Do not charge queued selector uploads to the first cold shadow draws.
    // SwiftShader specializes depth pipelines on first use. Start with two
    // samples, then resume eight at a time. Keep the complete redraw below.
    await waitForWarmupGpu(renderer,epoch,x,z,false,true,{phase:'before-depth'});
    let end=Infinity;
    try{
     for(let first=0;first<end;){
      const size=first===0?2:8;
      let index=0;
      renderer.renderBufferDirect=function(view,world,geometry,material,object,group){
       if(world!==null)return;
       const slot=index++;
       if(slot>=first&&slot<first+size)submit.call(this,view,world,geometry,material,object,group);
      };
      renderer.shadowMap.needsUpdate=true;
      renderer.render(scene,depthCamera);
      renderer.renderBufferDirect=submit;
      if(first===0&&index<=size){depthComplete=true;break;}
      end=Math.min(end,index);
      await waitForWarmupGpu(renderer,epoch,x,z,false,true,{phase:'depth',first,draws:Math.max(0,Math.min(size,end-first)),total:end});
      first+=size;
     }
    }finally{
     renderer.renderBufferDirect=submit;
     if(!depthComplete)renderer.shadowMap.needsUpdate=true;
    }
   }
   // Scene hooks select and upload vegetation for the active view. Use the
   // actual launch view so the depth pass does not upload an unrelated
   // overhead selection immediately before replacing it for the color pass.
   // Three still renders depth with each light's own shadow camera.
   if(!depthComplete)renderer.render(scene,launchView??camera);
   // Let the driver process the depth draws while Three prepares the screen
   // draw. The final fence still verifies both passes before accepting input.
   if(launchView)gl.flush();
  }
  if(launchView){
   // A render target uses different color output state from the screen.
   // Scratch views only need to warm shaders and vertex bindings. The actual
   // launch view can also exercise full-viewport rasterization and resolve.
   stage='screen';renderer.renderBufferDirect=draw;
   renderer.setRenderTarget(null);
   if(prelink){
    // Smooth has no depth traversal. Limit that case to the selected model.
    if(!target)rider.traverseVisible(o=>{if('material' in o&&launchView.layers.test(o.layers))prelink.add(o);});
    await yieldStartupTask();
    assertPreparationEpoch(renderer,epoch);
    const started=performance.now(),before=renderer.info?.programs?.length??0;
    try{await warmTrafficPrograms(renderer,[...prelink],launchView,scene,true);}
    finally{
     receipt.prelink={drawables:prelink.size,wallMs:performance.now()-started,
      programsBefore:before,programsAfter:renderer.info?.programs?.length??0};
    }
    // Keep the longer bounded helper software-only. Native cold views submit
    // their covered bindings without waiting; the original final fence owns
    // completion, including these submissions.
    if(queued?.coldView){
     if(softwareStartup)await prepareCoveredLaunchPrograms(renderer,scene,rider,launchView,true,queued.extra);
     else submitNativeColdView(renderer,scene,launchView,epoch,queued.extra);
    }
    await yieldStartupTask();
    assertPreparationEpoch(renderer,epoch);
   }
   if(!fullLaunchDraw)renderer.setScissor(0,0,1,1);
   renderer.setScissorTest(!fullLaunchDraw);
   const restore=stageColour?.();
   try{
    // The covered one-pixel Metal pass only needs each original program and
    // vertex binding. Full-screen views and auxiliary passes render normally.
    if(desktopMetal&&!softwareStartup&&!fullLaunchDraw){
     renderer.renderBufferDirect=function(view,drawScene,geometry,material,object,group){
      if(view!==launchView||drawScene!==scene){
       draw.call(this,view,drawScene,geometry,material,object,group);
       return;
      }
      const primitiveSize='isPoints' in object?1:'isLine' in object?2:3;
      drawSample(primitiveSize,view,drawScene,geometry,material,object,group);
     };
    }
    if(prelink&&!softwareStartup&&!desktopMetal){
     // WebKit can otherwise accumulate the entire cold bridge view up to
     // fenceSync. Flush inside the same render, preserving every draw, its
     // order, target, coverage and hooks. The final GPU gate is unchanged.
     let submitted=0;
     renderer.renderBufferDirect=function(view,world,geometry,material,object,group){
      draw.call(this,view,world,geometry,material,object,group);
      if(view===launchView&&world===scene&&++submitted%16===0)gl.flush();
     };
    }
    if(softwareStartup&&!fullLaunchDraw)await submitSoftwareView(renderer,scene,launchView,epoch,x,z);
    else renderCoveredScreenWarmup(renderer,scene,launchView);
   }finally{restore?.();}
  }
 }finally{
  renderer.render=nativeRender;renderer.renderBufferDirect=draw;rider.visible=visible;
  for(const {object,value} of culling)object.frustumCulled=value;
  if(light&&offset){
   light.position.sub(offset);light.target.position.sub(offset);light.shadow.autoUpdate=autoUpdate!;
   renderer.shadowMap.needsUpdate=true;
  }
  renderer.setRenderTarget(previousTarget,cube,mip);
  if(previousScissor){renderer.setScissor(previousScissor);renderer.setScissorTest(scissorTest);}
  target?.dispose();
 }
 receipt.programsAfter=renderer.info?.programs?.length??0;
 if(renderer.info?.programs?.length){const started=performance.now();try{await verifyWarmDrawPrograms(renderer,epoch,receipt.programs);}finally{receipt.programWallMs=performance.now()-started;}}
 await waitForWarmupGpu(renderer,epoch,x,z,fullLaunchDraw,!!launchView,undefined,receipt);
 receipt.status='complete';
 }catch(error){
  receipt.status='failed';receipt.error=error instanceof Error?error.message:String(error);
  if(error instanceof Error&&'failedBatch' in error&&error.failedBatch)receipt.failedBatch=error.failedBatch as SoftwareBatch;
  if(error instanceof Error&&'failedBatchFence' in error&&error.failedBatchFence)receipt.failedBatchFence=error.failedBatchFence as FenceMetrics;
  // Retain the exact failed view even if the caller attempts restoration.
  // No additional GPU query, retry, draw, or change to the deadline.
  if(receipt.error==='Graphics warmup GPU completion timed out')console.error('BELLE_WARMUP_TIMEOUT '+JSON.stringify(receipt));
  throw error;
 }finally{retainWarmupReceipt(renderer,receipt);}
}

// SwiftShader queues a large amount of CPU work even for a one-pixel scissor.
// Submit each original color draw exactly once, in order. Keep the same target
// and depth contents across slices. Full-screen and hardware draws stay atomic.
async function submitSoftwareView(renderer:WebGLRenderer,scene:Scene,view:Camera,epoch:AbortSignal,x:number,z:number){
 const draw=renderer.renderBufferDirect;
 const autoClear=renderer.autoClear;
 // On cold CPU renderers the selector and depth pass can still be in flight
 // at Start. Drain those commands separately from the first shader bindings.
 await waitForWarmupGpu(renderer,epoch,x,z,false,true,{phase:'before-color'});
 const batchSize=8;
 const order:{object:Object3D;material:unknown;geometry:unknown;group:unknown}[]=[];
 for(let first=0;;first+=batchSize){
  assertPreparationEpoch(renderer,epoch);
  let index=0;
  try{
   if(first>0)renderer.autoClear=false;
   renderer.renderBufferDirect=function(camera,drawScene,geometry,material,object,group){
    if(camera!==view||!drawScene){
     draw.call(this,camera,drawScene,geometry,material,object,group);
     return;
    }
    const slot=index++;
    if(first===0)order.push({object,material,geometry,group});
    else{
     const expected=order[slot];
     if(expected?.object!==object||expected.material!==material||expected.geometry!==geometry||expected.group!==group){
      throw Error('Launch scene changed during software preparation');
     }
    }
    if(slot>=first&&slot<first+batchSize)draw.call(this,camera,drawScene,geometry,material,object,group);
   };
   renderCoveredScreenWarmup(renderer,scene,view);
  }finally{
   renderer.renderBufferDirect=draw;
   renderer.autoClear=autoClear;
  }
  if(index!==order.length)throw Error('Launch draw count changed during software preparation');
  if(first+batchSize>=index)return;
  // The caller verifies every program and fences the last slice.
  await waitForWarmupGpu(renderer,epoch,x,z,false,true,{phase:'color',first,draws:batchSize,total:index});
 }
}

type SoftwareBatch={phase:'before-depth'|'before-color'}|{phase:'depth'|'color';first:number;draws:number;total:number};
async function waitForWarmupGpu(renderer:WebGLRenderer,epoch:AbortSignal,x:number,z:number,fullLaunchDraw:boolean,launchView:boolean,software?:SoftwareBatch,receipt?:FenceMetrics){
 const gl=renderer.getContext() as WebGL2RenderingContext;
 // A driver can return from the warmup with uploads still queued. Let the
 // loading screen paint until those commands retire before accepting input.
 const gate=new GpuFrameGate(gl);
 const startedAt=performance.now(),deadline=startedAt+3000;
 // Before-depth and the other software batch gates have separate receipts.
 // Retain these on failure without mislabelling the final native fence.
 if(software)receipt??={fenceSubmitCpuMs:0,fencePollCpuMs:0,fencePolls:0,fenceWallMs:0,maxPollGapMs:0};
 let polls=0,lastPoll=startedAt;
 try{
  assertPreparationEpoch(renderer,epoch);
  const submitted=gate.submitted();
  if(receipt)receipt.fenceSubmitCpuMs=performance.now()-startedAt;
  if(!submitted)throw Error('Graphics context lost before warmup submission');
  while(performance.now()<deadline){
   assertPreparationEpoch(renderer,epoch);
   const now=performance.now();
   const complete=gate.ready();
   polls++;
   if(receipt){
    receipt.fencePolls=polls;
    receipt.maxPollGapMs=Math.max(receipt.maxPollGapMs,now-lastPoll);
    receipt.fencePollCpuMs+=performance.now()-now;
    lastPoll=now;
   }
   assertPreparationEpoch(renderer,epoch);
   const remaining=deadline-performance.now();
   if(remaining<=0)break;
   if(complete)return;
   // A busy compositor can withhold animation callbacks even after the GPU
   // signals. Yield between zero-timeout polls while the loading screen paints.
   await new Promise<void>(resolve=>setTimeout(resolve,Math.min(16,remaining)));
  }
  assertPreparationEpoch(renderer,epoch);
  const error=Object.assign(Error('Graphics warmup GPU completion timed out'),{failedBatch:software,failedBatchFence:software?receipt:undefined});
  // Preserve the player-facing message and expose the failed view in native CI.
  error.stack+='\nGPU warmup '+JSON.stringify({x,z,fullLaunchDraw,launchView:!!launchView,polls,elapsedMs:performance.now()-startedAt,software});
  throw error;
 }finally{
  if(receipt)receipt.fenceWallMs=performance.now()-startedAt;
  if(epoch.aborted||gl.isContextLost())gate.forgetLostContext();else gate.clear();
 }
}

