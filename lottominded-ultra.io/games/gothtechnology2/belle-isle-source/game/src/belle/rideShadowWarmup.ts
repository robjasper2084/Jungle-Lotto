import {
 OrthographicCamera,Vector3,Vector4,WebGLRenderTarget,
 type Camera,type DirectionalLight,type Object3D,type Scene,type WebGLRenderer
} from 'three';
import {GpuFrameGate} from './gpuFramePacing.ts';
import {preparationEpoch,assertPreparationEpoch} from './gpuPreparationEpoch.ts';
import {verifyWarmDrawPrograms,newWarmProgramDiagnostics} from './landmarkPrograms.ts';

type WarmupPass={stage:'depth'|'screen';nested:boolean;target:string;wallMs:number;calls:number|null;triangles:number|null};
type WarmupReceipt={x:number;z:number;view:number[]|null;fullLaunchDraw:boolean;forceAuthoredRoot:boolean;depthWallMs:number;screenWallMs:number;programWallMs:number;programs:ReturnType<typeof newWarmProgramDiagnostics>;programsBefore:number;programsAfter:number;fenceSubmitCpuMs:number;fencePollCpuMs:number;fencePolls:number;fenceWallMs:number;maxPollGapMs:number;passCount:number;passes:WarmupPass[];status:'preparing'|'complete'|'failed';error?:string};
const warmupReceipts=new WeakMap<WebGLRenderer,WarmupReceipt[]>();
export function rideShadowWarmupReceipts(renderer:WebGLRenderer){return (warmupReceipts.get(renderer)??[]).map(receipt=>({...receipt,view:receipt.view?.slice()??null,programs:{...receipt.programs},passes:receipt.passes.map(pass=>({...pass}))}));}
function retainWarmupReceipt(renderer:WebGLRenderer,receipt:WarmupReceipt){const rows=warmupReceipts.get(renderer)??[];rows.push(receipt);if(rows.length>32)rows.shift();warmupReceipts.set(renderer,rows);}
// CPU wall times include synchronous driver work, not GPU execution times.
// The original fence remains the sole readiness proof.

/** Prepare Three's real depth programs while the ride selector covers the view.
 * compile() only visits color materials. The shadow pass chooses its own
 * programs based on the caster, including skinning and the material's maps.
 */
export async function warmRideShadows(renderer:WebGLRenderer,scene:Scene,rider:Object3D,x:number,z:number,launchView?:Camera,fullLaunchDraw=false,forceAuthoredRoot=false){
 const epoch=preparationEpoch(renderer);assertPreparationEpoch(renderer,epoch);
 const gl=renderer.getContext() as WebGL2RenderingContext;
 const light=renderer.shadowMap.enabled
  ?scene.children.find(object=>(object as DirectionalLight).isDirectionalLight&&object.castShadow) as DirectionalLight|undefined
  :undefined;
 if(!light&&!launchView)return;
 const receipt:WarmupReceipt={x,z,view:launchView?.position.toArray()??null,fullLaunchDraw,forceAuthoredRoot,depthWallMs:0,screenWallMs:0,programWallMs:0,programs:newWarmProgramDiagnostics(),programsBefore:renderer.info?.programs?.length??0,programsAfter:0,fenceSubmitCpuMs:0,fencePollCpuMs:0,fencePolls:0,fenceWallMs:0,maxPollGapMs:0,passCount:0,passes:[],status:'preparing'};
 try{
 const camera=new OrthographicCamera(-20,20,20,-20,.1,300);
 camera.position.set(x,120,z+12);camera.lookAt(x,0,z);
 const target=light?new WebGLRenderTarget(1,1):undefined;
 const previousTarget=renderer.getRenderTarget(),cube=renderer.getActiveCubeFace(),mip=renderer.getActiveMipmapLevel();
 const previousScissor=launchView?renderer.getScissor(new Vector4()):undefined;
 const scissorTest=launchView?renderer.getScissorTest():false;
 const draw=renderer.renderBufferDirect,visible=rider.visible,autoUpdate=light?.shadow.autoUpdate;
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
    if(drawScene!==null)return;
    const {start,count}=geometry.drawRange;
    geometry.setDrawRange(start,Math.min(count,3));
    try{draw.call(this,view,drawScene,geometry,material,object,group);}
    finally{geometry.setDrawRange(start,count);}
   };
   renderer.setRenderTarget(target);
   renderer.render(scene,camera);
  }
  if(launchView){
   // A render target uses different color output state from the screen.
   // Scratch views only need to warm shaders and vertex bindings. The actual
   // launch view can also exercise full-viewport rasterization and resolve.
   stage='screen';renderer.renderBufferDirect=draw;
   renderer.setRenderTarget(null);
   if(!fullLaunchDraw)renderer.setScissor(0,0,1,1);
   renderer.setScissorTest(!fullLaunchDraw);
   renderer.render(scene,launchView);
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
 // A driver can return from the warmup with uploads still queued. Let the
 // loading screen paint until those commands retire before accepting input.
 const gate=new GpuFrameGate(gl);
 const fenceStarted=performance.now(),deadline=fenceStarted+3000;
 let lastPoll=fenceStarted;
 const poll=()=>{const now=performance.now();receipt.maxPollGapMs=Math.max(receipt.maxPollGapMs,now-lastPoll);lastPoll=now;receipt.fencePolls++;try{return gate.ready();}finally{receipt.fencePollCpuMs+=performance.now()-now;}};
 try{
  assertPreparationEpoch(renderer,epoch);
  const submittedAt=performance.now();let submitted:boolean;try{submitted=gate.submitted();}finally{receipt.fenceSubmitCpuMs=performance.now()-submittedAt;}
  if(!submitted)throw Error('Graphics context lost before warmup submission');
  let complete=poll();
  while(!complete&&!gl.isContextLost()&&performance.now()<deadline){
   await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()));
   assertPreparationEpoch(renderer,epoch);complete=poll();
  }
  assertPreparationEpoch(renderer,epoch);
  if(!complete)throw Error('Graphics warmup GPU completion timed out');
 }finally{receipt.fenceWallMs=performance.now()-fenceStarted;if(epoch.aborted||gl.isContextLost())gate.forgetLostContext();else gate.clear();}
 receipt.status='complete';
 }catch(error){
  receipt.status='failed';receipt.error=error instanceof Error?error.message:String(error);
  // Retain the exact failed view even if the caller attempts restoration.
  // No additional GPU query, retry, draw, or change to the deadline.
  if(receipt.error==='Graphics warmup GPU completion timed out')console.error('BELLE_WARMUP_TIMEOUT '+JSON.stringify(receipt));
  throw error;
 }finally{retainWarmupReceipt(renderer,receipt);}
}

