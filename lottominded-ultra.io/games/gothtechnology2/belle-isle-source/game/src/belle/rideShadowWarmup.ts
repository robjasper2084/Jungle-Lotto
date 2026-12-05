import {
 OrthographicCamera,Vector3,Vector4,WebGLRenderTarget,
 type Camera,type DirectionalLight,type Object3D,type Scene,type WebGLRenderer
} from 'three';
import {waitForGpuPreparation} from './gpuPreparation.ts';
import {captureStartupContext,checkStartupAbort,checkStartupContext} from './startupWork.ts';
import {warmLaunchResources} from './warmLaunchResources.ts';

/** Prepare Three's real depth programs while the ride selector covers the view.
 * compile() only visits color materials. The shadow pass chooses its own
 * programs based on the caster, including skinning and the material's maps.
 */
export async function warmRideShadows(renderer:WebGLRenderer,scene:Scene,rider:Object3D,x:number,z:number,launchView?:Camera,fullLaunchDraw=false,signal?:AbortSignal,
 prepareStage=(_stage:string,work:()=>void|Promise<void>)=>work(),{prepareLaunchResources=false}:{prepareLaunchResources?:boolean}={}){
 const stamp=captureStartupContext(renderer),check=()=>{checkStartupAbort(signal);checkStartupContext(renderer,stamp,'shadow preparation');};
 const checkReportedPrograms=()=>{
  // Three reports a failed first-use depth program without throwing. Retiring
  // its GPU commands cannot turn that known link failure into a ready view.
  // Read existing diagnostics only; absence of a report is not validation.
  for(const program of renderer.info?.programs??[]){
   const entry=program as {name?:string;type?:string;diagnostics?:{runnable?:boolean}};
   if(entry.diagnostics?.runnable===false)throw new Error('Shader program failed during shadow preparation: '+(entry.type||entry.name||'unnamed program'));
  }
 };
 check();
 const light=renderer.shadowMap.enabled
  ?scene.children.find(object=>(object as DirectionalLight).isDirectionalLight&&object.castShadow) as DirectionalLight|undefined
  :undefined;
 if(!light&&!launchView)return;
 // Earlier texture/buffer work must retire before adding the first shadow
 // draw. Shader readiness remains the scene compiler's separate responsibility.
 await prepareStage('prior-retirement',()=>waitForGpuPreparation(renderer,{signal,stage:'prior graphics preparation'}));check();
 const camera=new OrthographicCamera(-20,20,20,-20,.1,300);
 camera.position.set(x,120,z+12);camera.lookAt(x,0,z);
 let launchShadowUpdate:boolean|undefined;
 function drawPass(target?:WebGLRenderTarget,preparingLaunch=false){
  check();
  const previousTarget=renderer.getRenderTarget(),cube=renderer.getActiveCubeFace(),mip=renderer.getActiveMipmapLevel();
  const previousScissor=launchView?renderer.getScissor(new Vector4()):undefined;
  const scissorTest=launchView?renderer.getScissorTest():false;
  const draw=renderer.renderBufferDirect,visible=rider.visible,autoUpdate=light?.shadow.autoUpdate;
  const lightPosition=light?.position.clone(),lightTarget=light?.target.position.clone();
  const culling:{object:Object3D;descriptor:PropertyDescriptor|undefined}[]=[];
  let failed=false,failure:unknown;
  const cleanup=(work:()=>void)=>{try{work();}catch(error){if(!failed){failed=true;failure=error;}}};
  try{
   if(light){
    const offset=new Vector3(x-light.target.position.x,0,z-light.target.position.z);
    light.position.add(offset);light.target.position.add(offset);
    light.shadow.autoUpdate=true;
    // The bounded depth pass consumes the manual shadow request. Retain that
    // result for launch even though restoring the live view marks it dirty.
    renderer.shadowMap.needsUpdate=target?true:launchShadowUpdate??true;
   }
   rider.visible=true;
   // Crossing views move the camera, not the actor. Include its existing rigid
   // drawables as well as uncullable skinned meshes in the real light layout.
   // Hidden materials include wheel batching's authored originals: leave them
   // alone so native projection does not upload their unused geometry.
   rider.traverseVisible(object=>{
    const drawable=object as Object3D&{isMesh?:boolean;isLine?:boolean;isPoints?:boolean;isSprite?:boolean;material?:{visible:boolean}|{visible:boolean}[]};
    if(!(drawable.isMesh||drawable.isLine||drawable.isPoints||drawable.isSprite))return;
    const material=drawable.material;
    if(!(Array.isArray(material)?material.some(value=>value?.visible):material?.visible))return;
    const descriptor=Object.getOwnPropertyDescriptor(object,'frustumCulled');
    culling.push({object,descriptor});
    Object.defineProperty(object,'frustumCulled',descriptor&&'value' in descriptor?{...descriptor,value:false}:
     {value:false,writable:true,enumerable:descriptor?.enumerable??true,configurable:descriptor?.configurable??true});
   });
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
    renderer.setRenderTarget(target);renderer.render(scene,camera);
    launchShadowUpdate=renderer.shadowMap.needsUpdate;
   }else{
    // A render target uses different color output state from the screen.
    // Resource batches use that same output path behind the loading overlay.
    // The final launch retains its original full/scissored view.
    renderer.setRenderTarget(null);
    const fullView=fullLaunchDraw&&!preparingLaunch;
    if(!fullView)renderer.setScissor(0,0,1,1);
    renderer.setScissorTest(!fullView);renderer.render(scene,launchView!);
   }
   check();checkReportedPrograms();
  }catch(error){failed=true;failure=error;}
  finally{
   // Restore the captured objects even if a render hook reparents them. Do not
   // leave culling or renderer mutations in place across any GPU wait.
   for(const {object,descriptor} of culling)cleanup(()=>{
    if(descriptor)Object.defineProperty(object,'frustumCulled',descriptor);
    else if(!Reflect.deleteProperty(object,'frustumCulled'))throw new Error('Could not restore actor frustum culling');
   });
   cleanup(()=>{renderer.renderBufferDirect=draw;});cleanup(()=>{rider.visible=visible;});
   if(light)cleanup(()=>{
    light.position.copy(lightPosition!);light.target.position.copy(lightTarget!);light.shadow.autoUpdate=autoUpdate!;
    renderer.shadowMap.needsUpdate=true;
   });
   cleanup(()=>renderer.setRenderTarget(previousTarget,cube,mip));
   if(previousScissor)cleanup(()=>{renderer.setScissor(previousScissor);renderer.setScissorTest(scissorTest);});
  }
  if(failed)throw failure;
 }
 if(light){
  await prepareStage('depth-draw',()=>{
   const target=new WebGLRenderTarget(1,1);
   try{drawPass(target);}
   finally{
    let current=true;try{checkStartupContext(renderer,stamp,'shadow preparation');}catch{current=renderer.getContext().isContextLost();}
    if(current)target.dispose();
   }
  });check();
  await prepareStage('depth-retirement',()=>waitForGpuPreparation(renderer,{signal,stage:'shadow depth preparation'}));check();
 }
 if(launchView){
  if(prepareLaunchResources){
   await warmLaunchResources(renderer,scene,launchView,()=>drawPass(undefined,true),{signal,prepareStage});check();
  }
  await prepareStage('launch-draw',()=>drawPass());check();
  await prepareStage('launch-retirement',()=>waitForGpuPreparation(renderer,{signal,stage:'launch view preparation'}));check();
 }
}

