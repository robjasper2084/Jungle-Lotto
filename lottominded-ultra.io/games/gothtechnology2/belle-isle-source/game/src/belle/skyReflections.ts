import * as T from 'three';
import {presentationBudget,reflectionRequired} from './presentationPolicy.ts';
import {ReflectionStartupGate} from './startupWork.ts';
import {STAR_PROBE_ZERO_MAG_ENERGY} from './catalogStarField.ts';
/** A small, sky-only probe. Never captures the player, world or UI recursively. */
export class SkyReflections {
 private scene:T.Scene;private renderer:T.WebGLRenderer;private generator:T.PMREMGenerator;
 private probeScene=new T.Scene();private probe:T.Mesh<T.SphereGeometry,T.ShaderMaterial>;
 private target:T.WebGLRenderTarget|undefined;private fallback:T.Texture|null;
 private probeStars:T.Points<T.BufferGeometry,T.ShaderMaterial>|undefined;
 private last=-Infinity;private lastHour=0;private lastCoverage=0;private disabled=false;private disposed=false;
 private lastCost=0;private captures=0;private startupGate=new ReflectionStartupGate();
 constructor(scene:T.Scene,renderer:T.WebGLRenderer,source:T.ShaderMaterial,stars?:T.Points<T.BufferGeometry,T.ShaderMaterial>){
  this.scene=scene;this.renderer=renderer;this.fallback=scene.environment;this.generator=new T.PMREMGenerator(renderer);
  const material=source.clone();material.uniforms=source.uniforms;material.toneMapped=false;material.fog=false;material.depthTest=false;
  // Keep a dark ground hemisphere instead of reflecting a bright horizon below.
  material.fragmentShader=material.fragmentShader.replace('gl_FragColor=vec4(max(color,vec3(0.)),1.);','color=mix(vec3(.045,.055,.042)*(.18+.82*daylight),color,smoothstep(-.20,.015,d.y));\n gl_FragColor=vec4(max(color,vec3(0.)),1.);');
  this.probe=new T.Mesh(new T.SphereGeometry(10,16,12),material);this.probe.frustumCulled=false;this.probeScene.add(this.probe);
  if(stars){
   // The existing sky-only capture also sees the catalog. Reuse its immutable
   // vertex buffers and clock/cloud uniforms; add no capture or world pass.
   const starMaterial=stars.material.clone();
   // Only astronomy/cloud/time handles are shared. Probe sizing and angular
   // energy belong to this material and never mutate the main view's uniforms.
   starMaterial.uniforms={...stars.material.uniforms,starProbe:{value:1},starProbeEnergy:{value:STAR_PROBE_ZERO_MAG_ENERGY},
    starProbeViewport:{value:new T.Vector4()},starPixelRatio:{value:1},maxStarPointSize:{value:1}};
   starMaterial.toneMapped=false;
   this.probeStars=new T.Points(stars.geometry,starMaterial);this.probeStars.frustumCulled=false;this.probeStars.renderOrder=stars.renderOrder;
   this.probeStars.onBeforeRender=()=>{renderer.getCurrentViewport(starMaterial.uniforms.starProbeViewport.value);starMaterial.uniformsNeedUpdate=true;};
   this.probeScene.add(this.probeStars);
  }
  renderer.domElement.addEventListener('webglcontextrestored',this.restored);
 }
 private restored=()=>{this.disabled=false;this.last=-Infinity;this.startupGate.protect(performance.now());};
 observe(frameMs:number,eligible:boolean){this.startupGate.observe(frameMs,eligible);}
 protect(){this.startupGate.protect(performance.now());}
 prepare(clock:number,hour:number,coverage:number,quality:string){
  if(this.disposed||this.disabled||this.target||this.renderer.xr.isPresenting||this.renderer.getContext().isContextLost())return;
  // Synchronous GPU submission is deliberate here: loading screen is still locked.
  this.capture(clock,hour,coverage,presentationBudget(quality).reflectionSize);this.protect();
 }
 update(clock:number,hour:number,coverage:number,quality:string,active:boolean){
  if(this.disposed||this.disabled||!active||this.renderer.xr.isPresenting||this.renderer.getContext().isContextLost())return;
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
 private capture(clock:number,hour:number,coverage:number,size:number){
  const renderer=this.renderer,oldTarget=renderer.getRenderTarget(),face=renderer.getActiveCubeFace(),mip=renderer.getActiveMipmapLevel();
  const xr=renderer.xr.enabled,tone=renderer.toneMapping,autoClear=renderer.autoClear;
  const viewport=renderer.getViewport(new T.Vector4()),scissor=renderer.getScissor(new T.Vector4()),scissorTest=renderer.getScissorTest();
  const clear=renderer.getClearColor(new T.Color()),alpha=renderer.getClearAlpha(),begin=performance.now();
  try{
   const next=this.generator.fromScene(this.probeScene,0,.1,100,{size});
   const previous=this.target;this.target=next;this.scene.environment=next.texture;previous?.dispose();
   this.last=clock;this.lastHour=hour;this.lastCoverage=coverage;this.captures++;
  }catch(error){this.disabled=true;console.warn('Dynamic sky reflections unavailable; keeping the last valid environment.',error);}
  finally{
   this.lastCost=performance.now()-begin;
   renderer.setRenderTarget(oldTarget,face,mip);renderer.xr.enabled=xr;renderer.toneMapping=tone;renderer.autoClear=autoClear;
   renderer.setViewport(viewport);renderer.setScissor(scissor);renderer.setScissorTest(scissorTest);renderer.setClearColor(clear,alpha);
  }
 }
 get stats(){return{captures:this.captures,captureCpuMs:this.lastCost,usingFallback:!this.target,disabled:this.disabled,startup:this.startupGate.stats};}
 dispose(){if(this.disposed)return;this.disposed=true;this.renderer.domElement.removeEventListener('webglcontextrestored',this.restored);if(this.scene.environment===this.target?.texture)this.scene.environment=this.fallback;this.target?.dispose();this.generator.dispose();this.probe.geometry.dispose();this.probe.material.dispose();this.probeStars?.material.dispose();}
}
