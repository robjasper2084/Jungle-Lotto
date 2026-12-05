import {
 Frustum,Layers,Matrix4,WebGLCoordinateSystem,
 type BufferGeometry,type Camera,type Object3D,type Scene,type WebGLRenderer
} from 'three';
import {waitForGpuPreparation} from './gpuPreparation.ts';
import {captureStartupContext,checkStartupAbort,checkStartupContext,yieldStartupTask} from './startupWork.ts';

type PrepareStage=(stage:string,work:()=>void|Promise<void>)=>void|Promise<void>;
export type LaunchResourceOptions={signal?:AbortSignal;prepareStage?:PrepareStage;maxDrawables?:number;maxBytes?:number};
export type LaunchResourceBatch={index:number;selected:number;estimatedBytes:number;oversized:boolean;firstObject:string};
export type LaunchPreparationReceipt={batches:LaunchResourceBatch[];selected:number;estimatedBytes:number};
type Drawable=Object3D&{isMesh?:boolean;isLine?:boolean;isPoints?:boolean;isSprite?:boolean;geometry:BufferGeometry};
const gatedSourceLayers=new WeakMap<Object3D,Layers>();
/** Merged presentation owners read authored source eligibility, while the native
 * projection still sees the temporary gate. Records exist only during a draw. */
export const matchesLaunchSourceLayers=(object:Object3D,layers:Layers)=>
 (gatedSourceLayers.get(object)??object.layers).test(layers);
const drawable=(object:Object3D):object is Drawable=>{
 const value=object as Drawable;return !!(value.isMesh||value.isLine||value.isPoints||value.isSprite);
};
const restore=(object:object,key:PropertyKey,descriptor:PropertyDescriptor|undefined)=>{
 if(descriptor)Object.defineProperty(object,key,descriptor);else Reflect.deleteProperty(object,key);
};

/** Public CPU storage estimate, not measured GPU bytes. Shared pool page indices,
 * native morph/wireframe allocations and internal render targets can add work.
 * Keep a single oversized object intact and identify it in the receipt. */
function estimateBytes(object:Drawable){
 const seen=new Set<object>();let bytes=0;
 const array=(value:unknown)=>{
  if(!ArrayBuffer.isView(value)||seen.has(value))return;
  seen.add(value);bytes+=value.byteLength;
 };
 const attribute=(value:unknown)=>{
  if(!value||typeof value!=='object')return;
  const a=value as {array?:unknown;data?:{array?:unknown}};array(a.array??a.data?.array);
 };
 const texture=(value:unknown)=>{
  if(!value||typeof value!=='object')return;
  array((value as {image?:{data?:unknown}}).image?.data);
 };
 const geometry=object.geometry;
 for(const value of Object.values(geometry.attributes))attribute(value);
 attribute(geometry.index);
 for(const values of Object.values(geometry.morphAttributes))for(const value of values??[])attribute(value);
 const owner=object as Drawable&{
  instanceMatrix?:unknown;instanceColor?:unknown;morphTexture?:unknown;
  _matricesTexture?:unknown;_indirectTexture?:unknown;_colorsTexture?:unknown;
  skeleton?:{boneTexture?:unknown;bones:{length:number};boneMatrices?:unknown};
 };
 attribute(owner.instanceMatrix);attribute(owner.instanceColor);
 for(const value of [owner.morphTexture,owner._matricesTexture,owner._indirectTexture,owner._colorsTexture])texture(value);
 if(owner.skeleton){
  if(owner.skeleton.boneTexture)texture(owner.skeleton.boneTexture);
  else {const side=Math.max(4,Math.ceil(Math.sqrt(owner.skeleton.bones.length*4)/4)*4);bytes+=side*side*16;}
 }
 return bytes;
}

/** Prime the real launch view in small drawable groups before its full draw.
 * The caller owns the paused/loading boundary and supplies the existing real
 * default-framebuffer, one-pixel-scissored draw with its normal pose restoration.
 *
 * Filtering happens AFTER existing scene hooks choose LODs/batches/instances and
 * BEFORE Three projectObject uploads geometry. Only nonselected drawable Layers
 * references are replaced; lights, visibility, hierarchy, materials, transforms
 * and selected object hooks remain native. Native nested renderer.render calls
 * are rejected rather than allowed to bypass the preparation budget.
 *
 * Count and estimated CPU storage bound dispatch, not GPU duration or allocations.
 * Each whole object retains its full native draw (including BatchedMesh draws).
 * A retired fence proves completion of submitted work, not future-view coverage.
 */
export async function warmLaunchResources(renderer:WebGLRenderer,scene:Scene,camera:Camera,drawLaunch:()=>void,
 {signal,prepareStage=(_stage,work)=>work(),maxDrawables=24,maxBytes=8*1024*1024}:LaunchResourceOptions={}):Promise<LaunchPreparationReceipt>{
 if(!Number.isSafeInteger(maxDrawables)||maxDrawables<1||maxDrawables>64||!Number.isSafeInteger(maxBytes)||maxBytes<1||maxBytes>64*1024*1024)
  throw new Error('Invalid launch resource batch budget');
 if((camera as Camera&{isArrayCamera?:boolean}).isArrayCamera||renderer.xr?.isPresenting)
  throw new Error('Launch resource preparation requires a single non-XR view');
 const stamp=captureStartupContext(renderer),prepared=new Set<Object3D>();
 const receipt:LaunchPreparationReceipt={batches:[],selected:0,estimatedBytes:0};
 const check=()=>{checkStartupAbort(signal);checkStartupContext(renderer,stamp,'launch resource preparation');};
 check();
 for(let index=1;index<=2048;index++){
  check();
  const selected:Drawable[]=[];
  const batch:LaunchResourceBatch={index,selected:0,estimatedBytes:0,oversized:false,firstObject:'none'};
  let completed=false;
  await prepareStage('launch-resources-'+index+'-draw',()=>{
   check();
   const before=scene.onBeforeRender,after=scene.onAfterRender,render=renderer.render;
   const beforeDescriptor=Object.getOwnPropertyDescriptor(scene,'onBeforeRender');
   const afterDescriptor=Object.getOwnPropertyDescriptor(scene,'onAfterRender');
   const renderDescriptor=Object.getOwnPropertyDescriptor(renderer,'render');
   const shadow=renderer.shadowMap,autoUpdate=shadow.autoUpdate,needsUpdate=shadow.needsUpdate;
   const gated:{object:Drawable;layers:Layers}[]=[];
   let inside=false,renders=0,beforeEntered=false,beforeComplete=false,afterEntered=false,failed=false;
   let failure:unknown;
   const cleanup=(work:()=>void)=>{try{work();}catch(error){if(!failed){failed=true;failure=error;}}};
   const restoreLayers=()=>{
    let restoreFailed=false,restoreFailure:unknown;
    for(const entry of gated){
     try{entry.object.layers=entry.layers;}
     catch(error){if(!restoreFailed){restoreFailed=true;restoreFailure=error;}}
     finally{gatedSourceLayers.delete(entry.object);}
    }
    gated.length=0;
    if(restoreFailed)throw restoreFailure;
   };
   const restoreShadows=()=>{
    shadow.autoUpdate=autoUpdate;shadow.needsUpdate=needsUpdate;
    // Restoration can replace Three's shadow owner while inheriting a temporary
    // public setting. Do not leave that new owner in preparation-only policy.
    if(renderer.shadowMap!==shadow){renderer.shadowMap.autoUpdate=autoUpdate;renderer.shadowMap.needsUpdate=needsUpdate;}
   };
   try{
    shadow.autoUpdate=false;shadow.needsUpdate=false;
    renderer.render=function(root,view){
     if(inside)throw new Error('Nested render is unsupported during launch resource preparation');
     if(this!==renderer||root!==scene||view!==camera||renders++)throw new Error('Unexpected render during launch resource preparation');
     inside=true;try{return render.call(this,root,view);}finally{inside=false;}
    };
    scene.onBeforeRender=function(...args){
     if(!inside||args[0]!==renderer||args[1]!==scene||args[2]!==camera||renderer.getRenderTarget()!==null)
      throw new Error('Launch resource preparation requires the real default-framebuffer view');
     beforeEntered=true;before.apply(this,args);beforeComplete=true;check();
     // A normal world hook can request animated shadows. This phase primes
     // color resources only; the caller retains the final full shadow policy.
     renderer.shadowMap.autoUpdate=false;renderer.shadowMap.needsUpdate=false;
     const projection=new Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
     const frustum=new Frustum().setFromProjectionMatrix(projection,WebGLCoordinateSystem,camera.reversedDepth);
     const visit=(object:Object3D)=>{
      if(!object.visible)return;
      if(object.layers.test(camera.layers)){
       const lod=object as Object3D&{isLOD?:boolean;autoUpdate?:boolean;update?:(view:Camera)=>void};
       if(lod.isLOD&&lod.autoUpdate)lod.update!(camera);
       if(drawable(object)&&(!object.frustumCulled||(object.isSprite?frustum.intersectsSprite(object as Parameters<Frustum['intersectsSprite']>[0]):frustum.intersectsObject(object)))){
        if(!prepared.has(object)){
         const bytes=estimateBytes(object);
         if(selected.length<maxDrawables&&(selected.length===0||batch.estimatedBytes+bytes<=maxBytes)){
          selected.push(object);batch.estimatedBytes+=bytes;
         }
        }
       }
      }
      for(const child of object.children)visit(child);
     };
     visit(scene);
     batch.selected=selected.length;batch.oversized=batch.estimatedBytes>maxBytes;
     if(selected[0])batch.firstObject=(selected[0].type+':'+selected[0].id+':'+selected[0].name).replace(/[^\w .:-]/g,'_').slice(0,38);
     const admitted=new Set<Object3D>(selected);
     scene.traverse(object=>{
      if(!drawable(object)||admitted.has(object))return;
      const layers=new Layers();layers.mask=0;
      gated.push({object,layers:object.layers});gatedSourceLayers.set(object,object.layers);object.layers=layers;
     });
    };
    scene.onAfterRender=function(...args){
     restoreLayers();afterEntered=true;return after.apply(this,args);
    };
    drawLaunch();check();
    if(renders!==1||!beforeComplete||!afterEntered)throw new Error('Launch resource draw did not complete its native scene hooks');
    for(const program of renderer.info?.programs??[])
     if((program as {diagnostics?:{runnable?:boolean}}).diagnostics?.runnable===false)
      throw new Error('Shader program failed during launch resource preparation');
    completed=selected.length===0;
   }catch(error){failed=true;failure=error;}
   finally{
    cleanup(restoreLayers);
    cleanup(()=>{
     // Native render exceptions can skip scene.onAfterRender. Balance the
     // completed before chain once so existing view owners restore their state.
     if(beforeEntered&&!afterEntered){afterEntered=true;(after as unknown as (renderer:WebGLRenderer,scene:Scene,camera:Camera)=>void).call(scene,renderer,scene,camera);}
    });
    cleanup(()=>restore(scene,'onBeforeRender',beforeDescriptor));cleanup(()=>restore(scene,'onAfterRender',afterDescriptor));
    cleanup(()=>restore(renderer,'render',renderDescriptor));cleanup(restoreShadows);
   }
   if(failed)throw failure;
  });
  check();
  const label='launch-resources-'+index+'-retire n'+batch.selected+' b'+batch.estimatedBytes+' over'+Number(batch.oversized)+' '+batch.firstObject;
  await prepareStage(label,()=>waitForGpuPreparation(renderer,{signal,stage:'launch resource batch '+index}));check();
  for(const object of selected)prepared.add(object);
  receipt.batches.push(batch);receipt.selected+=batch.selected;receipt.estimatedBytes+=batch.estimatedBytes;
  // A signaled fence can resolve in microtasks. Always give UI/input a real task
  // boundary, with every hook/layer/shadow mutation already restored.
  await yieldStartupTask();check();
  if(completed)return receipt;
 }
 throw new Error('Launch resource preparation did not reach a stable view');
}
