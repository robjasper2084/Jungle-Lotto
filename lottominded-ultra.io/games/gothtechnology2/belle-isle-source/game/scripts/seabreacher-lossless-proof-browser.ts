import * as T from 'three';
import {createSeabreacherCinematic as baselineEffect} from 'seabreacher-proof:baseline';
import {createSeabreacherCinematic as candidateEffect} from '../src/belle/seabreacherZCinematic.mjs';
import {addBasin,addFish,destroyScene} from 'seabreacher-proof:builders';
import {createSeabreacherZVisual,createSeabreacherBreachEffects} from '../src/belle/seabreacherZVisual.mjs';
import {createZCockpit} from '../src/belle/seabreacherZInteriors.mjs';
import {SeabreacherZController} from '../src/belle/seabreacherZController.mjs';
import {SEABREACHER_TRAINING_BASIN as B,createTrainingBasin} from '../src/belle/seabreacherZTrainingBasin.mjs';
import {zSurfaceState} from '../src/belle/seabreacherZSurface.mjs';
import {rideFrameSlot} from '../src/belle/frameBudget.ts';
import {installShadowMatrixCache} from '../src/belle/shadowMatrixCache.ts';

// This is a separate controlled fixture, never a gameplay/acceptance hook.
// Both alternatives call the actual effect and actual shipped training builders.
// Default-framebuffer reads happen synchronously in the render task, with the
// same preserveDrawingBuffer:false context used for timing. No per-frame fence,
// readback, screenshot, matrix walk or receipt comparison runs in timing blocks.
type Variant='baseline'|'candidate';
type Query={operation:string;category:string;cpuMs:number;threw:boolean};
type Row={id:string;phase:string;variant:Variant;blockIndex:number|null;sequence:number;kind:string;
 rafTimestampMs:number|null;frameIntervalMs:number|null;renderIntervalMs:number|null;entryMs:number;renderCpuMs:number|null;
 queries:Query[];labels:string[];receipt:any;error:string|null;hidden:boolean;focused:boolean;[key:string]:any};
const requireTrue=(condition:unknown,message:string)=>{if(!condition)throw Error(message);};
const copy=<V>(value:V):V=>structuredClone(value);
const errorText=(error:unknown)=>String(error instanceof Error?error.stack||error.message:error);
const canvas=document.querySelector('canvas')!;
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
const renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance',outputBufferType:T.UnsignedByteType,preserveDrawingBuffer:false});
renderer.setPixelRatio(1);renderer.setSize(innerWidth,innerHeight,false);renderer.outputColorSpace=T.SRGBColorSpace;
renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=.85;renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap;
const gl=renderer.getContext() as WebGL2RenderingContext;
const debug=gl.getExtension('WEBGL_debug_renderer_info');
const gpu=String(gl.getParameter(debug?.UNMASKED_RENDERER_WEBGL??gl.RENDERER));
const contextAttributes=gl.getContextAttributes();
requireTrue(contextAttributes&&contextAttributes.preserveDrawingBuffer===false,'Timing must use the shipped non-preserved drawing buffer');
// The same lossless native-Metal uniform cache is installed by main.ts.
const removeShadowCache=installShadowMatrixCache(renderer);
const originalDescriptors=new Map<string,PropertyDescriptor|undefined>();
const native=new Map<string,Function>();
const records:Row[]=[],errors:string[]=[];
let active:Row|null=null,recordId=0,contextGeneration=0,disposed=false;
let timingHandle:number|null=null,stopTiming:(()=>void)|null=null;
let fault:'viewport'|'framebuffer'|null=null;
const restoreHooks:Array<()=>void>=[];

// Install these readers once, before either effect first renders. Reader identity
// stays unchanged across ABBA blocks; the candidate deliberately invalidates on
// identity replacement. Each duration is a native-call CPU observation, not GPU
// execution. Whole-render measurements include these observers' extra work.
function hook(name:string,describe:(args:any[])=>{operation:string;category:string}|null){
 const object=gl as any,method=object[name];requireTrue(typeof method==='function','Missing GL method '+name);
 native.set(name,method);originalDescriptors.set(name,Object.getOwnPropertyDescriptor(object,name));
 const wrapper=function(this:unknown,...args:any[]){
  const row=active,description=row?describe(args):null;let result:any,threw=false;
  const began=description?performance.now():0;
  try{result=Reflect.apply(method,this,args);}
  catch(error){threw=true;throw error;}
  finally{if(description&&row)row.queries.push({...description,cpuMs:performance.now()-began,threw});}
  if(row&&fault==='viewport'&&name==='getParameter'&&args[0]===gl.VIEWPORT)return new Int32Array([0,0,1,1]);
  if(row&&fault==='framebuffer'&&name==='checkFramebufferStatus')return gl.FRAMEBUFFER_INCOMPLETE_ATTACHMENT;
  return result;
 };
 Object.defineProperty(object,name,{configurable:true,writable:true,value:wrapper});
 restoreHooks.push(()=>{const old=originalDescriptors.get(name);if(old)Object.defineProperty(object,name,old);else delete object[name];});
}
hook('getParameter',args=>args[0]===gl.MAX_RENDERBUFFER_SIZE?{operation:'getParameter(MAX_RENDERBUFFER_SIZE)',category:'immutable-limit'}:
 args[0]===gl.MAX_SAMPLES?{operation:'getParameter(MAX_SAMPLES)',category:'allocation-capability'}:
 args[0]===gl.VIEWPORT?{operation:'getParameter(VIEWPORT)',category:'live-viewport'}:null);
hook('getExtension',args=>args[0]==='EXT_color_buffer_float'?{operation:'getExtension(EXT_color_buffer_float)',category:'immutable-extension'}:null);
hook('getContextAttributes',()=>({operation:'getContextAttributes',category:'allocation-capability'}));
hook('isContextLost',()=>({operation:'isContextLost',category:'loss-check'}));
hook('checkFramebufferStatus',()=>({operation:'checkFramebufferStatus',category:'live-framebuffer'}));

function simulatedSnapshot(){
 const env=createTrainingBasin(),sim=new SeabreacherZController(0,-14,0,{porpoising:true});let waterTime=0;
 for(let i=0;i<1080;i++){
  const before=sim.snapshot(),surface={...zSurfaceState(waterTime,before),enabled:true,simulationTime:before.porpoising.clock,reduced};
  env.setSurfaceState(surface);sim.advance(1/60,{dive:i<600?1:0,observe:true},env);if(!reduced)waterTime+=1/60;
 }
 const snapshot=sim.snapshot();requireTrue(snapshot.pose.depth>7&&snapshot.mode==='hover'&&!snapshot.collision,'Actual controller did not reach the submerged fixture');
 return snapshot;
}
const snapshot=simulatedSnapshot();
function sceneFor(variant:Variant){
 // Keep the same construction order as openSeabreacherReview, including the
 // presently empty breach pools and the actual habitat/furniture/fish geometry.
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(62,innerWidth/innerHeight,.06,180),env=createTrainingBasin();
 scene.add(camera);const cockpit=createZCockpit(camera);scene.background=new T.Color(0x91bcc7);scene.fog=new T.FogExp2(0x315e64,.032);
 scene.add(new T.HemisphereLight(0xb0e4ed,0x4a594d,2.1));const sun=new T.DirectionalLight(0xe3f1ed,2.2);sun.position.set(-18,35,12);scene.add(sun);
 const basin=addBasin(scene),vessel=createSeabreacherZVisual();scene.add(vessel.root);const fish=addFish(scene),breach=createSeabreacherBreachEffects(scene);
 const effect=(variant==='baseline'?baselineEffect:candidateEffect)({scene,camera,sun,beds:[scene.getObjectByName('Training basin bed')],
  bounds:{minX:-B.halfWidth,maxX:B.halfWidth,minZ:-B.halfLength,maxZ:B.halfLength,minimumDepth:B.floorDepth},originalSurface:basin.surface,vessel,cockpit});
 return {variant,scene,camera,env,cockpit,sun,basin,vessel,fish,breach,effect,first:true,targetSize:'',generation:-1};
}
const scenes={baseline:sceneFor('baseline'),candidate:sceneFor('candidate')};
const point=new T.Vector3(),focus=new T.Vector3();
function prepare(variant:Variant,view:string,time:number){
 const item=scenes[variant],s=copy(snapshot),p=s.pose,h=p.heading,sin=Math.sin(h),cos=Math.cos(h);
 const surface={...zSurfaceState(reduced?0:time,s),enabled:true,simulationTime:s.porpoising.clock,reduced};
 item.env.setSurfaceState(surface);const waterHeight=item.env.surface(p.x,p.z)?.height??0;
 item.fish(reduced?0:time);item.breach.update(s,reduced);item.vessel.apply(s,waterHeight);
 const first=view==='cockpit';item.vessel.root.visible=!first;item.cockpit.update(s,first);const y=waterHeight-p.depth;
 if(first){point.set(p.x+sin*.65,y+.35,p.z+cos*.65);focus.set(p.x+sin*Math.cos(s.pitch)*10,y+.35+Math.sin(s.pitch)*10,p.z+cos*Math.cos(s.pitch)*10);}
 else{point.set(p.x-sin*6.4,y+2,p.z-cos*6.4);focus.set(p.x+sin*1.1,y,p.z+cos*1.1);}
 item.camera.position.copy(point);item.camera.lookAt(focus);item.camera.aspect=innerWidth/innerHeight;item.camera.updateProjectionMatrix();
 return {item,options:{dt:1/60,reduced,snapshot:s,surfaceState:surface,force4k:true}};
}
function rendererState(camera:T.PerspectiveCamera){
 const target=renderer.getRenderTarget(),viewport=renderer.getViewport(new T.Vector4()).toArray(),scissor=renderer.getScissor(new T.Vector4()).toArray();
 return {target,values:{viewport,scissor,scissorTest:renderer.getScissorTest(),shadow:{enabled:renderer.shadowMap.enabled,autoUpdate:renderer.shadowMap.autoUpdate,
  needsUpdate:renderer.shadowMap.needsUpdate,type:renderer.shadowMap.type},autoClear:renderer.autoClear,outputColorSpace:renderer.outputColorSpace,toneMapping:renderer.toneMapping,
  exposure:renderer.toneMappingExposure,pixelRatio:renderer.getPixelRatio(),transmissionResolutionScale:renderer.transmissionResolutionScale,
  aspect:camera.aspect,projection:camera.projectionMatrix.toArray(),projectionInverse:camera.projectionMatrixInverse.toArray()}};
}
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
function restored(before:ReturnType<typeof rendererState>,camera:T.PerspectiveCamera){const after=rendererState(camera);return before.target===after.target&&same(before.values,after.values);}
function newRow(variant:Variant,phase:string,sequence=0,blockIndex:number|null=null):Row{
 requireTrue(!disposed,'The proof was disposed before another scheduled render');
 const row:Row={id:'render-'+(++recordId),phase,variant,blockIndex,sequence,kind:'render',rafTimestampMs:null,frameIntervalMs:null,renderIntervalMs:null,entryMs:performance.now(),
  renderCpuMs:null,queries:[],labels:[],receipt:null,error:null,hidden:document.hidden,focused:document.hasFocus()};records.push(row);return row;
}
function render(row:Row,view:string,time:number,overrides:Record<string,unknown>={}){
 const {item,options}=prepare(row.variant,view,time);Object.assign(options,overrides);
 if(item.first){row.labels.push('initial-render');item.first=false;}
 const dimensions=innerWidth>innerHeight?'3840x2160':'2160x3840';
 if(options.force4k&&item.targetSize!==dimensions)row.labels.push('target-allocation');
 if(item.generation!==contextGeneration)row.labels.push(contextGeneration?'after-context-restoration':'initial-context');
 const began=performance.now();active=row;
 try{row.receipt=item.effect.render(renderer,options);item.targetSize=options.force4k?dimensions:'';item.generation=contextGeneration;}
 catch(error){row.error=errorText(error);}
 finally{row.renderCpuMs=performance.now()-began;active=null;}
 return row;
}
function resize(){renderer.setSize(innerWidth,innerHeight,false);renderer.setRenderTarget(null);renderer.setViewport(0,0,innerWidth,innerHeight);renderer.setScissor(0,0,innerWidth,innerHeight);renderer.setScissorTest(false);}
async function drainGpu(){
 const began=performance.now(),sync=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);requireTrue(sync,'Boundary GPU fence unavailable');gl.flush();
 try{while(true){const status=gl.clientWaitSync(sync!,0,0);
  if(status===gl.ALREADY_SIGNALED||status===gl.CONDITION_SATISFIED)return {startedAtMs:began,completedAtMs:performance.now(),note:'Outside timing block; observed completion wait, not GPU execution time.'};
  if(status===gl.WAIT_FAILED||gl.isContextLost()||performance.now()-began>30000)throw Error('Boundary GPU fence failed or timed out');
  await new Promise(resolve=>setTimeout(resolve,8));
 }}finally{gl.deleteSync(sync);}
}
async function warmup(){
 const firstId=records.length,row:any={id:'equal-warmup',passed:false,variants:['baseline','candidate','candidate','baseline','baseline','candidate','candidate','baseline']};resize();
 for(const [sequence,variant] of (row.variants as Variant[]).entries()){
  await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()));const r=newRow(variant,'warmup',sequence);r.labels.push('retained-shader-and-target-initialization');render(r,'cockpit',3.25);
 }
 row.passed=records.slice(firstId).length===8&&records.slice(firstId).every(r=>!r.error&&r.receipt?.mode==='cinematic-4k');row.completion=await drainGpu();
 return {row,records:records.slice(firstId)};
}
function describeTarget(target:any){return target?{width:target.width,height:target.height,depth:target.depth,samples:target.samples,depthBuffer:target.depthBuffer,
 stencilBuffer:target.stencilBuffer,resolveDepthBuffer:target.resolveDepthBuffer,resolveStencilBuffer:target.resolveStencilBuffer,
 textures:target.textures.map((texture:any)=>({type:texture.type,format:texture.format,internalFormat:texture.internalFormat,colorSpace:texture.colorSpace,
 minFilter:texture.minFilter,magFilter:texture.magFilter,generateMipmaps:texture.generateMipmaps}))}:null;}
function matrixReceipt(item:typeof scenes.baseline){
 const nodes:any[]=[],values:number[]=[];
 const walk=(node:T.Object3D,path:string)=>{const description:any={path,name:node.name,type:node.type,visible:node.visible,castShadow:node.castShadow,receiveShadow:node.receiveShadow};nodes.push(description);
  values.push(...node.matrix.elements,...node.matrixWorld.elements);
  if(node instanceof T.Camera)values.push(...node.matrixWorldInverse.elements,...node.projectionMatrix.elements,...node.projectionMatrixInverse.elements);
  const instanced=node as T.InstancedMesh;
  if(instanced.isInstancedMesh){
   requireTrue(Number.isInteger(instanced.count)&&instanced.count>=0&&instanced.instanceMatrix.itemSize===16&&instanced.count<=instanced.instanceMatrix.count,'Invalid active instance-matrix span');
   description.instanceCount=instanced.count;description.instanceMatrixValues=instanced.count*16;
   for(let i=0;i<instanced.count*16;i++)values.push(instanced.instanceMatrix.array[i]);
  }
  node.children.forEach((child,index)=>walk(child,path+'/'+index));};walk(item.scene,'scene');
 values.push(...item.sun.shadow.matrix.elements,...item.sun.shadow.camera.matrix.elements,...item.sun.shadow.camera.matrixWorld.elements,
  ...item.sun.shadow.camera.matrixWorldInverse.elements,...item.sun.shadow.camera.projectionMatrix.elements,...item.sun.shadow.camera.projectionMatrixInverse.elements);
 requireTrue(values.every(Number.isFinite),'Non-finite scene or instance matrix');
 return {nodes,values,bytes:new Uint8Array(new Float64Array(values).buffer)};
}
function byteDiff(a:Uint8Array,b:Uint8Array){requireTrue(a.length===b.length,'RGBA dimensions changed');let changed=0,max=0;for(let i=0;i<a.length;i+=4){let differs=false;
 for(let c=0;c<4;c++){const d=Math.abs(a[i+c]-b[i+c]);max=Math.max(max,d);if(d)differs=true;}if(differs)changed++;}return {changed,max};}
async function hash(bytes:Uint8Array){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes as Uint8Array<ArrayBuffer>)),n=>n.toString(16).padStart(2,'0')).join('');}
function capture(row:Row,view:string,time:number,control?:'feature-hidden',overrides:Record<string,unknown>={}){
 const {item}=prepare(row.variant,view,time),before=rendererState(item.camera),events:any[]=[];
 const setTarget=renderer.setRenderTarget;
 renderer.setRenderTarget=function(target,...args){events.push(describeTarget(target));return Reflect.apply(setTarget,this,[target,...args]);};
 let hidden:T.Object3D|undefined,wasVisible:boolean|undefined;
 // render() calls prepare again, so feature hiding happens in a scoped render
 // callback after preparation, before the original renderer draws the scene.
 const originalBefore=item.scene.onBeforeRender;
 if(control){hidden=view==='cockpit'?item.cockpit.root.getObjectByName('Z cockpit screen-space refractive glazing'):item.vessel.root;
  requireTrue(hidden,'Missing positive-control object');wasVisible=hidden!.visible;
  item.scene.onBeforeRender=function(...args){Reflect.apply(originalBefore,this,args);hidden!.visible=false;};}
 let rgba:Uint8Array,png:string;
 try{
  render(row,view,time,overrides);requireTrue(!row.error,row.error||'Render failed');
  // No await before readback or PNG encoding: the browser cannot discard the
  // non-preserved default framebuffer between rendering and this observation.
  rgba=new Uint8Array(gl.drawingBufferWidth*gl.drawingBufferHeight*4);gl.readPixels(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight,gl.RGBA,gl.UNSIGNED_BYTE,rgba);
  requireTrue(gl.getError()===gl.NO_ERROR,'Actual WebGL pixel readback failed');png=canvas.toDataURL('image/png');
 }finally{renderer.setRenderTarget=setTarget;item.scene.onBeforeRender=originalBefore;if(hidden)hidden.visible=wasVisible!;}
 const state=rendererState(item.camera),matrices=matrixReceipt(item),stateRestored=before.target===state.target&&same(before.values,state.values);
 return {rgba:rgba!,png:png!,state:{...state.values,target:describeTarget(state.target),targetEvents:events},matrices,stateRestored,receipt:row.receipt};
}

async function timingBlock({variant,blockIndex,durationMs}:{variant:Variant;blockIndex:number;durationMs:number}){
 requireTrue(['baseline','candidate'].includes(variant)&&durationMs===45000,'Only the predeclared 45-second ABBA blocks are allowed');
 requireTrue(innerWidth===3840&&innerHeight===2160&&devicePixelRatio===1&&canvas.clientWidth===3840&&canvas.clientHeight===2160,'Timing requires native landscape 4K buffer and display');resize();
 const completion=await drainGpu();
 const firstId=records.length;let startedAtMs=0,endedAtMs=0,firstRaf=0,previousRaf:number|null=null,previousRender:number|null=null,lastSlot=-Infinity,sequence=0,poseFrame=0;
 await new Promise<void>((resolve,reject)=>{
  const finish=()=>{if(timingHandle!==null)cancelAnimationFrame(timingHandle);timingHandle=null;stopTiming=null;resolve();};stopTiming=finish;
  const step=(raf:number)=>{
   timingHandle=null;if(disposed){finish();return;}
   try{
    const row=newRow(variant,'timing',sequence++,blockIndex);if(previousRaf===null){startedAtMs=row.entryMs;firstRaf=raf;}
    row.rafTimestampMs=raf;row.frameIntervalMs=previousRaf===null?null:raf-previousRaf;previousRaf=raf;
    const slot=rideFrameSlot(raf,lastSlot,60);
    if(slot===null){row.kind='scheduler-skip';row.labels.push('native-60-fps-cap');}
    else{lastSlot=slot;row.renderIntervalMs=previousRender===null?null:raf-previousRender;previousRender=raf;
     row.poseFrame=poseFrame;render(row,'cockpit',3.25+(poseFrame++%600)/60);}
    endedAtMs=performance.now();
    if(row.error||row.hidden||!row.focused){row.error??='Timing lost foreground/visibility';finish();return;}
    if(row.entryMs-startedAtMs>=durationMs){finish();return;}timingHandle=requestAnimationFrame(step);
   }catch(error){stopTiming=null;errors.push(errorText(error));reject(error);}
  };timingHandle=requestAnimationFrame(step);
 });
 const blockRecords=records.slice(firstId),block={variant,blockIndex,durationMs,startedAtMs,endedAtMs,elapsedMs:endedAtMs-startedAtMs,
  rafElapsedMs:previousRaf===null?0:previousRaf-firstRaf,preBlockCompletion:completion,scheduledRecords:blockRecords.length,renderedRecords:blockRecords.filter(r=>r.kind==='render').length};
 return {block,records:blockRecords};
}

async function parityCase(id:string){
 const firstId=records.length,images:any[]=[];
 const view=id==='chase-4k'?'chase':'cockpit',time=id==='chase-4k'?3.25:5.75;
 const allowed=['chase-4k','cockpit-4k','portrait-cockpit-4k','native-reset-4k','restored-cockpit-4k'];requireTrue(allowed.includes(id),'Unknown parity case');
 resize();const width=innerWidth,height=innerHeight;
 requireTrue(devicePixelRatio===1&&((id==='portrait-cockpit-4k'&&width===2160&&height===3840)||(id!=='portrait-cockpit-4k'&&width===3840&&height===2160)),'Parity viewport is not actual 4K');
 const row:any={id,passed:false,width,height,variants:['baseline','candidate','candidate','baseline'],changedPixels:0,maxChannelDelta:0,exactMatrices:true,exactState:true,
  exactCounts:true,callerStateRestored:true,nonempty:false,positiveControlPixels:0,rgbaSha256s:[],matrixSha256s:[],sceneTriangles:[],drawCalls:[],caseRecords:[]};
 try{
  if(id==='native-reset-4k')for(const variant of ['baseline','candidate'] as Variant[]){const r=newRow(variant,'native-reset');r.labels.push('4k-disabled');render(r,view,time,{force4k:false});requireTrue(!r.error,r.error||'Native reset failed');}
  let reference:ReturnType<typeof capture>|null=null;
  for(const [sequence,variant] of (row.variants as Variant[]).entries()){
   const r=newRow(variant,'parity',sequence);r.labels.push(id);const image=capture(r,view,time);row.caseRecords.push(r.id);
   row.rgbaSha256s.push(await hash(image.rgba));row.matrixSha256s.push(await hash(image.matrices.bytes));row.sceneTriangles.push(image.receipt.triangles);row.drawCalls.push(image.receipt.drawCalls);
   row.callerStateRestored&&=image.stateRestored;
   if(!reference){reference=image;row.receipt=image.receipt;row.state=image.state;row.nodeInventory=image.matrices.nodes;row.nonempty=image.receipt.drawCalls>0&&image.receipt.triangles>0&&image.receipt.particles>0&&
    image.receipt.width===width&&image.receipt.height===height&&image.receipt.displayWidth===width&&image.receipt.displayHeight===height&&
    image.receipt.shadowSize===2048&&image.receipt.screenSpaceTransmission===true&&image.rgba.some((value,i)=>i%4!==3&&value!==image.rgba[i%4]);
    images.push({name:id+'-baseline',png:image.png});}
   else{
    const diff=byteDiff(reference.rgba,image.rgba);row.changedPixels+=diff.changed;row.maxChannelDelta=Math.max(row.maxChannelDelta,diff.max);
    row.exactMatrices&&=same(reference.matrices.nodes,image.matrices.nodes)&&reference.matrices.values.length===image.matrices.values.length&&reference.matrices.values.every((n,i)=>Object.is(n,image.matrices.values[i]));
    row.exactState&&=same(reference.state,image.state)&&same(reference.receipt,image.receipt);
    row.exactCounts&&=reference.receipt.drawCalls===image.receipt.drawCalls&&reference.receipt.triangles===image.receipt.triangles;
    if(sequence===1)images.push({name:id+'-candidate',png:image.png});
    else if(diff.changed||!row.exactMatrices||!row.exactState||!row.exactCounts)images.push({name:id+'-mismatch-'+sequence+'-'+variant,png:image.png});
   }
  }
  const control=newRow('candidate','positive-control');control.labels.push(id,'visible-feature-hidden');const hidden=capture(control,view,time,'feature-hidden');
  row.positiveControlPixels=byteDiff(reference!.rgba,hidden.rgba).changed;images.push({name:id+'-feature-hidden-control',png:hidden.png});
  const returned=newRow('candidate','positive-control-return');returned.labels.push(id);const after=capture(returned,view,time);
  row.controlRestoredPixels=byteDiff(reference!.rgba,after.rgba).changed;
  if(row.controlRestoredPixels)images.push({name:id+'-control-return-mismatch',png:after.png});
  row.passed=row.changedPixels===0&&row.maxChannelDelta===0&&row.exactMatrices&&row.exactState&&row.exactCounts&&row.callerStateRestored&&row.nonempty&&row.positiveControlPixels>0&&row.controlRestoredPixels===0;
 }catch(error){row.error=errorText(error);errors.push(row.error);}
 return {row,records:records.slice(firstId),images};
}

async function restoreContext(){
 const firstId=records.length,row:any={id:'context-restoration',passed:false,lostObserved:false,restoredObserved:false,sameContext:false,lostRendersRejected:false,baselineRequeried:false,candidateRequeried:false};
 try{
  const extension=gl.getExtension('WEBGL_lose_context');requireTrue(extension,'Actual context-restoration extension unavailable');
  const event=(name:string)=>new Promise<void>((resolve,reject)=>{const timeout=setTimeout(()=>{canvas.removeEventListener(name,listener);reject(Error(name+' timed out'));},30000);
   const listener=(e:Event)=>{e.preventDefault();clearTimeout(timeout);canvas.removeEventListener(name,listener);resolve();};canvas.addEventListener(name,listener);});
  const lost=event('webglcontextlost');extension!.loseContext();await lost;row.lostObserved=gl.isContextLost();
  // The listener's promise can resume before native event dispatch completes.
  // WEBGL_lose_context permits restoration only after that dispatch has ended.
  await new Promise<void>(resolve=>setTimeout(resolve,0));
  const lossRows=(['baseline','candidate'] as Variant[]).map(variant=>{const r=newRow(variant,'context-loss');r.labels.push('expected-context-loss-rejection');render(r,'cockpit',5.75);r.expectedError=true;return r;});
  row.lostRendersRejected=lossRows.every(r=>!!r.error);
  const restored=event('webglcontextrestored');extension!.restoreContext();await restored;contextGeneration++;row.restoredObserved=!gl.isContextLost();row.sameContext=renderer.getContext()===gl;resize();
  for(const [sequence,variant] of (['baseline','candidate','candidate','baseline'] as Variant[]).entries()){
   await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()));const r=newRow(variant,'context-restored',sequence);r.labels.push('retained-restoration-warmup');render(r,'cockpit',5.75);
   if(sequence<2)row[variant+'Requeried']=!r.error&&r.queries.some(q=>q.category==='immutable-limit')&&r.queries.some(q=>q.category==='immutable-extension');
   if(r.error)throw Error(r.error);
  }
  row.completion=await drainGpu();
  row.passed=row.lostObserved&&row.restoredObserved&&row.sameContext&&row.lostRendersRejected&&row.baselineRequeried&&row.candidateRequeried;
 }catch(error){row.error=errorText(error);errors.push(row.error);}
 return {row,records:records.slice(firstId)};
}

async function guardControls(){
 const firstId=records.length,rows:any[]=[];resize();
 for(const kind of ['viewport-mutation','framebuffer-mutation','noncanvas-target','reader-replacement'])for(const variant of ['baseline','candidate'] as Variant[]){
  const {item}=prepare(variant,'cockpit',5.75),row:any={id:kind+'-'+variant,passed:false,expectedThrow:kind!=='reader-replacement',threw:false,callerStateRestored:false};
  const priorTarget=renderer.getRenderTarget();let temporary:T.WebGLRenderTarget|null=null;const reader=gl.getParameter;
  if(kind==='noncanvas-target'){temporary=new T.WebGLRenderTarget(16,16);renderer.setRenderTarget(temporary);}
  if(kind==='reader-replacement')Object.defineProperty(gl,'getParameter',{configurable:true,writable:true,value:function(this:WebGL2RenderingContext,...args:any[]){return Reflect.apply(reader,this,args);}});
  const before=rendererState(item.camera);fault=kind==='viewport-mutation'?'viewport':kind==='framebuffer-mutation'?'framebuffer':null;
  try{
   const r=newRow(variant,'guard-control');r.labels.push(kind);render(r,'cockpit',5.75);row.threw=!!r.error;row.errorObserved=r.error;
   row.expectedErrorText=kind==='noncanvas-target'?'4K review requires the canvas target':kind==='reader-replacement'?null:'4K render target not complete at requested resolution';
   row.expectedErrorMatched=row.expectedThrow?!!r.error&&r.error.includes(row.expectedErrorText):r.error===null;r.expectedError=row.expectedThrow&&row.expectedErrorMatched;
   row.callerStateRestored=restored(before,item.camera);row.queryCount=r.queries.filter(q=>['immutable-limit','immutable-extension'].includes(q.category)).length;
   row.immutableLimitQueries=r.queries.filter(q=>q.category==='immutable-limit').length;row.immutableExtensionQueries=r.queries.filter(q=>q.category==='immutable-extension').length;
   row.liveValidationObserved=kind==='viewport-mutation'||kind==='framebuffer-mutation'?r.queries.some(q=>q.category==='live-viewport')&&r.queries.some(q=>q.category==='live-framebuffer'):true;
   row.passed=row.threw===row.expectedThrow&&row.expectedErrorMatched&&row.liveValidationObserved&&row.callerStateRestored&&(row.expectedThrow||(row.immutableLimitQueries>=1&&row.immutableExtensionQueries>=1));
  }catch(error){row.error=errorText(error);errors.push(row.error);}
  finally{fault=null;if(kind==='reader-replacement')Object.defineProperty(gl,'getParameter',{configurable:true,writable:true,value:reader});renderer.setRenderTarget(priorTarget);temporary?.dispose();}
  rows.push(row);
 }
 return {rows,records:records.slice(firstId)};
}
async function info(){return {gpu,threeRevision:T.REVISION,viewport:{width:innerWidth,height:innerHeight,dpr:devicePixelRatio},drawingBuffer:{width:gl.drawingBufferWidth,height:gl.drawingBufferHeight},canvasDisplay:{width:canvas.clientWidth,height:canvas.clientHeight},
 contextAttributes,crossOriginIsolated:globalThis.crossOriginIsolated,motion:reduced?'reduce':'no-preference',rendererSettings:rendererState(scenes.baseline.camera).values,sceneNodes:Object.fromEntries((['baseline','candidate'] as Variant[]).map(v=>[v,matrixReceipt(scenes[v]).nodes])),
 scope:'Actual shipped Seabreacher training scene and cinematic effects in one native WebGL2 context; deterministic fixture frames; not full-island gameplay or release acceptance.',
 measurement:'Whole-effect CPU submission duration includes scoped query observer overhead. Query durations are CPU time. RAF intervals and submitted-render intervals are separate. Timing blocks have no readbacks, screenshots, fences or matrix traversal. Default framebuffer is not preserved.',
 residency:'Both alternatives retain their own training scene and render/transmission resources in the shared context. Results describe this matched paired fixture, not the memory residency or gameplay frame rate of one production scene.',
 workload:'ABBA blocks use the same repeated 600-frame sequence of fixed controller-derived submerged state, with advancing normal-motion wave/fish time or shipped reduced-motion time zero; the sequence restarts in each block.'};}
async function dispose(){if(disposed)return;disposed=true;stopTiming?.();for(const item of Object.values(scenes)){item.effect.dispose();item.breach.dispose();destroyScene(item.scene);}restoreHooks.reverse().forEach(f=>f());removeShadowCache();renderer.dispose();}
(window as any).__seabreacherLosslessProof={info,warmup,timingBlock,parityCase,restoreContext,guardControls,dispose,recover:()=>({records,errors})};
