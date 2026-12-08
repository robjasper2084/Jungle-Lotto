import {
 OrthographicCamera,Vector3,Vector4,WebGLRenderTarget,
 type Camera,type DirectionalLight,type Object3D,type Scene,type WebGLRenderer
} from 'three';
import {GpuFrameGate} from './gpuFramePacing.ts';
import {beginWarmupContextGuard,finishWarmShadowPrograms,type PendingShadowProgram,type WarmupProgramBatch} from './shadowProgramReadiness.ts';

/** Prepare Three's real depth programs while the ride selector covers the view.
 * compile() only visits color materials. The shadow pass chooses its own
 * programs based on the caster, including skinning and the material's maps.
 */
export async function warmRideShadows(renderer:WebGLRenderer,scene:Scene,rider:Object3D,x:number,z:number,launchView?:Camera,fullLaunchDraw=false,primeDepthProgramStatus=false,transaction?:{batch:WarmupProgramBatch;finish:boolean;requireGpuCompletion?:boolean}){
 const gl=renderer.getContext() as WebGL2RenderingContext;
 if(gl.isContextLost()){
  if(primeDepthProgramStatus)throw Error('WebGL context lost before shader warmup');
  return;
 }
 const light=renderer.shadowMap.enabled
  ?scene.children.find(object=>(object as DirectionalLight).isDirectionalLight&&object.castShadow) as DirectionalLight|undefined
  :undefined;
 if(!light&&!launchView){
  if(transaction?.finish)await transaction.batch.finish();
  return;
 }
 const contextGuard=!transaction&&primeDepthProgramStatus&&renderer.domElement
  ?beginWarmupContextGuard(renderer.domElement,gl,()=>renderer.getContext()):undefined;
 const assertCurrent=()=>{contextGuard?.assertCurrent();transaction?.batch.assertCurrent();};
 try{
 assertCurrent();
 const camera=new OrthographicCamera(-20,20,20,-20,.1,300);
 camera.position.set(x,120,z+12);camera.lookAt(x,0,z);
 const target=light?new WebGLRenderTarget(1,1):undefined;
 const previousTarget=renderer.getRenderTarget(),cube=renderer.getActiveCubeFace(),mip=renderer.getActiveMipmapLevel();
 const previousScissor=launchView?renderer.getScissor(new Vector4()):undefined;
 const scissorTest=launchView?renderer.getScissorTest():false;
 const draw=renderer.renderBufferDirect,visible=rider.visible,autoUpdate=light?.shadow.autoUpdate;
 // Collect real selected color AND depth programs from the original draws.
 // Include already-created variants without adding a draw or mutating a key.
 const depthPrograms:PendingShadowProgram[]=[];
 const seenDepthPrograms=new Set<WebGLProgram>();
 const rememberDepthProgram=(candidate:unknown)=>{
  if(!candidate||typeof candidate!=='object')return;
  const entry=candidate as Partial<PendingShadowProgram>;
  if(!entry.program||typeof entry.getUniforms!=='function')return;
  transaction?.batch.remember(entry as PendingShadowProgram);
  if(seenDepthPrograms.has(entry.program))return;
  seenDepthPrograms.add(entry.program);depthPrograms.push(entry as PendingShadowProgram);
 };
 const observeDraw:WebGLRenderer['renderBufferDirect']=function(this:WebGLRenderer,view,drawScene,geometry,material,object,group){
  assertCurrent();
  const previousProgramCount=renderer.info.programs?.length??0;
  draw.call(this,view,drawScene,geometry,material,object,group);
  assertCurrent();
  const properties=renderer.properties?.get(material) as {currentProgram?:unknown}|undefined;
  rememberDepthProgram(properties?.currentProgram);
  const programs=renderer.info.programs??[];
  for(let i=previousProgramCount;i<programs.length;i++)rememberDepthProgram(programs[i]);
 };
 const offset=light?new Vector3(x-light.target.position.x,0,z-light.target.position.z):undefined;
 if(light&&offset){
  light.position.add(offset);light.target.position.add(offset);
  light.shadow.autoUpdate=true;renderer.shadowMap.needsUpdate=true;
 }
 rider.visible=true;
 try{
  if(target){
   renderer.renderBufferDirect=function(view,drawScene,geometry,material,object,group){
    // Three r185 passes a null scene for a depth draw. Submit only the first
    // triangle so the driver prepares the actual vertex and depth pipeline.
    if(drawScene!==null)return;
    const {start,count}=geometry.drawRange;
    geometry.setDrawRange(start,Math.min(count,3));
    try{(primeDepthProgramStatus?observeDraw:draw).call(this,view,drawScene,geometry,material,object,group);}
    finally{geometry.setDrawRange(start,count);}
   };
   renderer.setRenderTarget(target);
   renderer.render(scene,camera);
  }
  if(launchView){
   // A render target uses different color output state from the screen.
   // Scratch views only need to warm shaders and vertex bindings. The actual
   // launch view can also exercise full-viewport rasterization and resolve.
   renderer.renderBufferDirect=primeDepthProgramStatus?observeDraw:draw;
   renderer.setRenderTarget(null);
   if(!fullLaunchDraw)renderer.setScissor(0,0,1,1);
   renderer.setScissorTest(!fullLaunchDraw);
   renderer.render(scene,launchView);
  }
 }finally{
  renderer.renderBufferDirect=draw;rider.visible=visible;
  if(light&&offset){
   light.position.sub(offset);light.target.position.sub(offset);light.shadow.autoUpdate=autoUpdate!;
   renderer.shadowMap.needsUpdate=true;
  }
  renderer.setRenderTarget(previousTarget,cube,mip);
  if(previousScissor){renderer.setScissor(previousScissor);renderer.setScissorTest(scissorTest);}
  target?.dispose();
 }
 // Verify each selected program once per preparation transaction, before its
 // final original GPU fence. Stock Three.js error validation is untouched.
 assertCurrent();
 if(transaction){
  if(transaction.finish)await transaction.batch.finish();
 }else if(primeDepthProgramStatus&&depthPrograms.length)
  await finishWarmShadowPrograms(gl,depthPrograms,{assertCurrent});
 assertCurrent();
 // A driver can return from the warmup with uploads still queued. Let the
 // loading screen paint until those commands retire before accepting input.
 const gate=new GpuFrameGate(gl);
 const deadline=performance.now()+3000;
 try{
  const submitted=gate.submitted();
  if(transaction?.requireGpuCompletion&&!submitted)throw Error('Flight warmup GPU fence was not submitted');
  while(!gate.ready()&&!gl.isContextLost()&&performance.now()<deadline){
   assertCurrent();
   await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()));
   assertCurrent();
  }
  assertCurrent();
  if(transaction?.requireGpuCompletion&&gate.pending)throw Error('Flight warmup GPU fence did not retire before the existing deadline');
 }finally{gate.clear();}
 }finally{contextGuard?.dispose();}
}

