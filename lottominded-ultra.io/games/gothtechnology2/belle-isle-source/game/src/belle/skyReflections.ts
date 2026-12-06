import * as T from 'three';
import {presentationBudget,reflectionRequired} from './presentationPolicy.ts';
import {ReflectionStartupGate,captureStartupContext,checkStartupContext,checkStartupAbort} from './startupWork.ts';
// Keep CPU uniform values, not a second pixel buffer or cloned source textures.
// A restored probe must reproduce the last captured sky, including its time.
function copyUniformValue(value:unknown):unknown{
 if(value instanceof T.Texture)return value;
 if(Array.isArray(value))return value.map(copyUniformValue);
 if(value&&typeof value==='object'&&'clone' in value&&typeof value.clone==='function')return value.clone();
 return value;
}
const copyUniforms=(uniforms:T.ShaderMaterial['uniforms'])=>Object.fromEntries(Object.entries(uniforms).map(([key,uniform])=>[key,{value:copyUniformValue(uniform.value)}]));
/** A small, sky-only probe. Never captures the player, world or UI recursively. */
export class SkyReflections {
 private scene:T.Scene;private renderer:T.WebGLRenderer;private generator:T.PMREMGenerator;
 private probeScene=new T.Scene();private probe:T.Mesh<T.SphereGeometry,T.ShaderMaterial>;
 private target:T.WebGLRenderTarget|undefined;private fallback:T.Texture|null;
 private last=-Infinity;private lastHour=0;private lastCoverage=0;private disabled=false;private disposed=false;
 private lastCost=0;private captures=0;private startupGate=new ReflectionStartupGate();
 private interrupted=false;
 private resourcesRetired=false;
 private lastCapture:{clock:number;hour:number;coverage:number;size:number;uniforms:T.ShaderMaterial['uniforms']}|undefined;
 constructor(scene:T.Scene,renderer:T.WebGLRenderer,source:T.ShaderMaterial){
  this.scene=scene;this.renderer=renderer;this.fallback=scene.environment;this.generator=new T.PMREMGenerator(renderer);
  const material=source.clone();material.uniforms=source.uniforms;material.toneMapped=false;material.fog=false;material.depthTest=false;
  // Keep a dark ground hemisphere instead of reflecting a bright horizon below.
  material.fragmentShader=material.fragmentShader.replace('gl_FragColor=vec4(max(color,vec3(0.)),1.);','color=mix(vec3(.045,.055,.042)*(.18+.82*daylight),color,smoothstep(-.20,.015,d.y));\n gl_FragColor=vec4(max(color,vec3(0.)),1.);');
  this.probe=new T.Mesh(new T.SphereGeometry(10,16,12),material);this.probe.frustumCulled=false;this.probeScene.add(this.probe);
  renderer.domElement.addEventListener('webglcontextlost',this.restored);
  renderer.domElement.addEventListener('webglcontextrestored',this.restored);
 }
 private restored=()=>{
  this.interrupted=true;this.startupGate.protect(performance.now());
  // Three replaces its caches on restoration, but old resource dispose
  // listeners retain the old native handles. Retire them while GL is lost.
  if(this.renderer.getContext().isContextLost())this.retireResources();
 };
 private retireResources(){
  if(this.resourcesRetired)return;this.resourcesRetired=true;
  this.generator.dispose();this.target?.dispose();
  this.probe.geometry.dispose();this.probe.material.dispose();
 }
 observe(frameMs:number,eligible:boolean){this.startupGate.observe(frameMs,eligible);}
 protect(){this.startupGate.protect(performance.now());}
 prepare(clock:number,hour:number,coverage:number,quality:string){
  if(this.disposed||this.disabled||this.interrupted||this.target||this.renderer.xr.isPresenting||this.renderer.getContext().isContextLost())return;
  // Synchronous GPU submission is deliberate here: loading screen is still locked.
  this.capture(clock,hour,coverage,presentationBudget(quality).reflectionSize);this.protect();
 }
 update(clock:number,hour:number,coverage:number,quality:string,active:boolean){
  if(this.disposed||this.disabled||this.interrupted||!active||this.renderer.xr.isPresenting||this.renderer.getContext().isContextLost())return;
  if(!this.startupGate.allowed(performance.now()))return;
  const budget=presentationBudget(quality),interval=this.lastCost>40?Math.max(120,budget.reflectionInterval):budget.reflectionInterval;
  if(!reflectionRequired(clock,this.last,hour,this.lastHour,coverage,this.lastCoverage,interval))return;
  // Three bakes CubeUV atlas dimensions into every lit material program.
  // Refresh the sky at the current atlas size while the player is riding.
  // Smooth still selects its smaller probe at startup and its slower cadence.
  const environment=this.scene.environment;
  const atlas=environment?.image as {height:number}|undefined;
  const faceSize=environment?.mapping===T.CubeUVReflectionMapping&&atlas ? atlas.height/4 : 0;
  this.capture(clock,hour,coverage,faceSize||budget.reflectionSize);
 }
 /** Called by the main recovery boundary after Three has rebuilt its context.
  * No GPU work is submitted from a lost/restored event listener. */
 ownsEnvironment(texture:T.Texture|null){return !!this.target&&texture===this.target.texture;}
 recoverGraphics(fallback:T.Texture|null,publishEnvironment:boolean,signal?:AbortSignal){
  if(this.disposed)throw Error('Sky reflections were disposed during graphics recovery');
  const stamp=captureStartupContext(this.renderer),check=()=>{checkStartupAbort(signal);checkStartupContext(this.renderer,stamp,'sky reflection recovery');};
  check();
  const environment=this.scene.environment,captured=this.lastCapture,uniforms=this.probe.material.uniforms;
  this.fallback=fallback;this.retireResources();this.generator=new T.PMREMGenerator(this.renderer);
  this.target=undefined;this.resourcesRetired=false;this.disabled=false;
  try{
   if(captured){
    this.probe.material.uniforms=captured.uniforms;
    this.capture(captured.clock,captured.hour,captured.coverage,captured.size,check);
   }
   check();this.interrupted=false;
  }finally{
   this.probe.material.uniforms=uniforms;
   if(!publishEnvironment)this.scene.environment=environment;
  }
 }
 private capture(clock:number,hour:number,coverage:number,size:number,verify?:()=>void){
  const renderer=this.renderer,oldTarget=renderer.getRenderTarget(),face=renderer.getActiveCubeFace(),mip=renderer.getActiveMipmapLevel();
  const xr=renderer.xr.enabled,tone=renderer.toneMapping,autoClear=renderer.autoClear;
  const viewport=renderer.getViewport(new T.Vector4()),scissor=renderer.getScissor(new T.Vector4()),scissorTest=renderer.getScissorTest();
  const clear=renderer.getClearColor(new T.Color()),alpha=renderer.getClearAlpha(),begin=performance.now();
  const stamp=captureStartupContext(renderer);
  let next:T.WebGLRenderTarget|undefined;
  try{
   verify?.();next=this.generator.fromScene(this.probeScene,0,.1,100,{size});
   checkStartupContext(renderer,stamp,'sky reflection capture');verify?.();
   const previous=this.target;this.target=next;this.scene.environment=next.texture;previous?.dispose();
   next=undefined;
   this.last=clock;this.lastHour=hour;this.lastCoverage=coverage;this.captures++;
   this.lastCapture={clock,hour,coverage,size,uniforms:copyUniforms(this.probe.material.uniforms)};
  }catch(error){
   // A candidate not yet returned by PMREM cannot be retired by the owner
   // listener. A completed loss/restore already freed its native allocation.
   let current=true;try{checkStartupContext(renderer,stamp);}catch{current=renderer.getContext().isContextLost();}
   if(current)next?.dispose();this.disabled=true;if(verify)throw error;console.warn('Dynamic sky reflections unavailable; keeping the last valid environment.',error);
  }
  finally{
   this.lastCost=performance.now()-begin;
   renderer.setRenderTarget(oldTarget,face,mip);renderer.xr.enabled=xr;renderer.toneMapping=tone;renderer.autoClear=autoClear;
   renderer.setViewport(viewport);renderer.setScissor(scissor);renderer.setScissorTest(scissorTest);renderer.setClearColor(clear,alpha);
  }
 }
 get stats(){return{captures:this.captures,captureCpuMs:this.lastCost,usingFallback:!this.target,disabled:this.disabled,startup:this.startupGate.stats};}
 dispose(){if(this.disposed)return;this.disposed=true;this.renderer.domElement.removeEventListener('webglcontextlost',this.restored);this.renderer.domElement.removeEventListener('webglcontextrestored',this.restored);if(this.scene.environment===this.target?.texture)this.scene.environment=this.fallback;this.retireResources();}
}
