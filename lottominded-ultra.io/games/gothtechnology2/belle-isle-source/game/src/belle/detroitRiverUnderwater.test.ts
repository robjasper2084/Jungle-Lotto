import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {registerHooks} from 'node:module';
import test,{type TestContext} from 'node:test';
import * as T from 'three';
import {getDetroitRiverEnvironment,riverTransmittance,setDetroitRiverLighting,updateDetroitRiverEnvironment} from './detroitRiverEnvironment.ts';
import {prepareDetroitRiverPost,riverPreparationOnce} from './detroitRiverPreparation.ts';
import {registerDisplayedWater} from './displayedWater.ts';
import {createHeroWaterOptics,waterRayLength} from './heroWaterOptics.ts';
import type {ParkMap,ParkTerrain} from './terrain.ts';

function fixture(riverRealism:boolean,inlandOptics=true){
 const scene=new T.Scene(),surface=registerDisplayedWater(scene,{
  water:[{points:[[4,4],[8,4],[8,8],[4,8],[4,4]],holes:[]}],
  island:[[0,0],[20,0],[20,20],[0,20],[0,0]],mainland:[],outerIslets:[],
 } as unknown as ParkMap);
 surface.setQuality('smooth');
 const camera=new T.PerspectiveCamera(60,16/9,.1,200);camera.position.set(-5,-1,0);
 const effect=createHeroWaterOptics(scene,{riverRealism,inlandOptics});
 let target:T.WebGLRenderTarget|null=null,capture:T.WebGLRenderTarget|null=null,post:T.ShaderMaterial|null=null;
 let postScene:T.Scene|undefined;
 const viewport=new T.Vector4(12,8,1575,880),scissor=new T.Vector4(22,18,1515,815);
 let scissorTest=true;
 const renderer={xr:{isPresenting:false},extensions:{has:()=>true},capabilities:{maxSamples:4},autoClear:false,
  getContext:()=>({getContextAttributes:()=>({antialias:true})}),
  info:{autoReset:true,render:{calls:0},reset(){this.render.calls=0;}},
  getDrawingBufferSize:(out:T.Vector2)=>out.set(3200,1800),
  getRenderTarget:()=>target,setRenderTarget:(value:T.WebGLRenderTarget|null)=>{target=value;},
  getViewport:(out:T.Vector4)=>out.copy(viewport),getScissor:(out:T.Vector4)=>out.copy(scissor),getScissorTest:()=>scissorTest,
  setViewport:(value:T.Vector4)=>viewport.copy(value),setScissor:(value:T.Vector4)=>scissor.copy(value),setScissorTest:(value:boolean)=>{scissorTest=value;},
  render:(rendered:T.Scene)=>{renderer.info.render.calls++;postScene=rendered;post=(rendered.children[0] as T.Mesh<T.PlaneGeometry,T.ShaderMaterial>).material;},
 };
 return {scene,surface,camera,renderer,effect,viewport,scissor,get postScene(){return postScene;},draw(){
  post=null;
  effect.render(renderer as unknown as T.WebGLRenderer,camera,()=>{capture=target;renderer.info.render.calls+=7;});
  return {capture:capture as T.WebGLRenderTarget|null,post:post as T.ShaderMaterial|null};
 }};
}

test('the opt-out and inland views use the original shader source',()=>{
 const ordinary=fixture(false),realistic=fixture(true);
 const baseline=ordinary.draw().post!;
 const originalHash='86d6b74e4345f9aaf2d2a118385d2e7cd4baba7e5d15fbedc5f149d7fd6ed34a';
 assert.equal(createHash('sha256').update(baseline.fragmentShader).digest('hex'),originalHash);
 assert.equal(ordinary.renderer.info.render.calls,8);
 assert.equal(baseline.uniforms.riverTurbidity,undefined);
 realistic.camera.position.set(6,.4,6);
 const inland=realistic.draw().post!;
 assert.equal(inland.fragmentShader,baseline.fragmentShader);
 assert.equal(realistic.renderer.info.render.calls,8);
 const riverOnly=fixture(true,false);
 riverOnly.camera.position.copy(realistic.camera.position);
 assert.deepEqual(riverOnly.draw(),{capture:null,post:null});
 assert.equal(riverOnly.effect.snapshot().passes,0);
 riverOnly.effect.dispose();
 ordinary.effect.dispose();realistic.effect.dispose();
});

test('river shader preparation shares the rendered material and geometry without adding world or post draws',()=>{
 const ordinary=fixture(false),riverOnly=fixture(true,false),withInland=fixture(true);
 assert.equal(ordinary.effect.preparationRoot,null);
 assert.equal(riverOnly.effect.preparationRoot?.children.length,1);
 const {preparationRoot,preparationCamera}=withInland.effect;
 assert(preparationRoot);assert(preparationCamera.isOrthographicCamera);
 assert.equal(preparationRoot.parent,null);assert.equal(preparationRoot.fog,null);assert.equal(withInland.scene.children.length,0);
 const [river,inland]=preparationRoot.children as T.Mesh<T.PlaneGeometry,T.ShaderMaterial>[];
 assert.equal(preparationRoot.children.length,2);assert.strictEqual(withInland.draw().post,river.material);
 const rendered=withInland.postScene!.children[0] as T.Mesh<T.PlaneGeometry,T.ShaderMaterial>;
 assert.strictEqual(rendered.geometry,river.geometry);assert.strictEqual(river.geometry,inland.geometry);
 assert.notEqual(rendered,river);assert.notEqual(rendered,inland);assert.equal(withInland.postScene!.children.length,1);
 withInland.camera.position.set(6,.4,6);
 assert.strictEqual(withInland.draw().post,inland.material);assert.equal(withInland.postScene!.children.length,1);
 ordinary.effect.dispose();riverOnly.effect.dispose();withInland.effect.dispose();
 assert.equal(preparationRoot.children.length,0);
});

function mockAnimationFrame(t:TestContext){
 const previous=Object.getOwnPropertyDescriptor(globalThis,'requestAnimationFrame');
 Object.defineProperty(globalThis,'requestAnimationFrame',{configurable:true,value:(callback:FrameRequestCallback)=>setImmediate(()=>callback(performance.now()))});
 t.after(()=>{if(previous)Object.defineProperty(globalThis,'requestAnimationFrame',previous);else Reflect.deleteProperty(globalThis,'requestAnimationFrame');});
}

function compileFixture(t:TestContext,onCompile:(target:T.WebGLRenderTarget|null)=>void=()=>{}){
 const f=fixture(true,false),programs:{program:object;getUniforms:()=>object}[]=[];
 t.after(()=>f.effect.dispose());
 const phases:{target:T.WebGLRenderTarget|null;camera:T.Camera;scene:T.Scene}[]=[];
 const renderer=Object.assign(f.renderer,{
  info:{...f.renderer.info,programs},
  getContext:()=>({getContextAttributes:()=>({antialias:true}),getExtension:()=>null,
   isContextLost:()=>false,getProgramParameter:()=>true,flush:()=>{}}),
  compile:(_root:T.Object3D,view:T.Camera,scene:T.Scene)=>{
   const target=f.renderer.getRenderTarget();phases.push({target,camera:view,scene});
   onCompile(target);programs.push({program:{},getUniforms:()=>({})});
  },
 }) as unknown as T.WebGLRenderer;
 return {f,renderer,phases};
}

test('startup warms the actual capture target before compiling the lightless display post',async t=>{
 mockAnimationFrame(t);
 const {f,renderer,phases}=compileFixture(t),busy:boolean[]=[];
 const originalViewport=f.viewport.clone(),originalScissor=f.scissor.clone();
 await prepareDetroitRiverPost(renderer,f.effect,f.scene,f.camera,state=>busy.push(state),performance.now());
 assert.equal(phases.length,2);
 const [capture,display]=phases;
 assert.strictEqual(capture.scene,f.scene);assert.strictEqual(capture.camera,f.camera);
 const target=capture.target;assert(target?.depthTexture instanceof T.DepthTexture);
 assert.equal(target.width,3200);assert.equal(target.height,1800);assert.equal(target.samples,4);
 assert.strictEqual(display.scene,f.effect.preparationRoot);assert.strictEqual(display.camera,f.effect.preparationCamera);
 assert.equal(display.target,null);assert.equal(renderer.getRenderTarget(),null);assert.deepEqual(busy,[true,false,true,false]);
 assert(f.viewport.equals(originalViewport));assert(f.scissor.equals(originalScissor));assert(renderer.getScissorTest());
 assert.equal(renderer.info.render.calls,0);assert.strictEqual(f.draw().capture,target);
});

test('tablet land shader warmup frees its capture and keeps the first underwater frame at full resolution',async t=>{
 mockAnimationFrame(t);
 let disposed=0;
 const {f,renderer,phases}=compileFixture(t,target=>target?.addEventListener('dispose',()=>disposed++));
 await prepareDetroitRiverPost(renderer,f.effect,f.scene,f.camera,()=>{},performance.now(),{releaseLandCapture:true});
 assert.equal(phases.length,2);assert.equal(disposed,1);assert.equal(renderer.getRenderTarget(),null);
 const prepared=phases[0].target!;
 assert.deepEqual([prepared.width,prepared.height,prepared.samples],[3200,1800,4]);
 assert.equal(renderer.info.render.calls,0);
 const {capture,post}=f.draw();assert(capture&&post);assert.notEqual(capture,prepared);
 assert.deepEqual([capture.width,capture.height,capture.samples,capture.texture.type],[3200,1800,4,T.HalfFloatType]);
 assert.equal(capture.depthTexture!.type,T.UnsignedIntType);
 assert.equal(post.uniforms.waterColor.value,capture.texture);assert.equal(post.uniforms.waterDepth.value,capture.depthTexture);
 assert.equal(f.effect.snapshot().passes,2);
 // Never evict a previously active capture during a subsequent preflight.
 f.effect.prepareCapture(renderer,true)();assert.equal(f.draw().capture,capture);
});

test('tablet failed capture compilation restores display and releases the temporary target',async t=>{
 mockAnimationFrame(t);
 let disposed=0;
 const {f,renderer}=compileFixture(t,target=>{target?.addEventListener('dispose',()=>disposed++);throw Error('land capture failed');});
 await assert.rejects(prepareDetroitRiverPost(renderer,f.effect,f.scene,f.camera,()=>{},performance.now(),{releaseLandCapture:true}),/land capture failed/);
 assert.equal(disposed,1);assert.equal(renderer.getRenderTarget(),null);assert(f.draw().capture);
});

test('capture binding, compile failures and the original deadline restore the screen before exit',async t=>{
 mockAnimationFrame(t);
 const failedBinding=fixture(true),bind=failedBinding.renderer.setRenderTarget;
 t.after(()=>failedBinding.effect.dispose());
 failedBinding.renderer.setRenderTarget=target=>{bind(target);if(target)throw Error('attachment failed');};
 assert.throws(()=>failedBinding.effect.prepareCapture(failedBinding.renderer as unknown as T.WebGLRenderer),/attachment failed/);
 assert.equal(failedBinding.renderer.getRenderTarget(),null);

 const failedCompile=compileFixture(t,()=>{
  failedCompile.f.renderer.setViewport(new T.Vector4(1,2,3,4));
  failedCompile.f.renderer.setScissor(new T.Vector4(2,3,4,5));
  failedCompile.f.renderer.setScissorTest(false);
  throw Error('capture compile failed');
 });
 const originalViewport=failedCompile.f.viewport.clone(),originalScissor=failedCompile.f.scissor.clone();
 await assert.rejects(prepareDetroitRiverPost(failedCompile.renderer,failedCompile.f.effect,failedCompile.f.scene,failedCompile.f.camera,()=>{},performance.now()),/capture compile failed/);
 assert.equal(failedCompile.phases.length,1);assert.equal(failedCompile.renderer.getRenderTarget(),null);
 assert(failedCompile.f.viewport.equals(originalViewport));assert(failedCompile.f.scissor.equals(originalScissor));assert(failedCompile.renderer.getScissorTest());

 let now=89_000;
 t.mock.method(performance,'now',()=>now);
 const expired=compileFixture(t,()=>{now=90_000;});
 await assert.rejects(prepareDetroitRiverPost(expired.renderer,expired.f.effect,expired.f.scene,expired.f.camera,()=>{},0),/deadline expired/);
 assert.equal(expired.phases.length,1);assert.equal(expired.renderer.getRenderTarget(),null);
});

test('live river dives keep the swimming FOV and leave scene fog and the legacy overlay inactive',async t=>{
 const css=registerHooks({load(url,context,nextLoad){
  if(url.endsWith('/swimmer.css'))return {format:'module',source:'',shortCircuit:true};
  return nextLoad(url,context);
 }});
 const {Swimmer}=await import('./swimmer.ts').finally(()=>css.deregister());
 const previous=Object.getOwnPropertyDescriptor(globalThis,'document'),classes=new Set<string>();
 Object.defineProperty(globalThis,'document',{configurable:true,value:{
  createElement:()=>({style:{},dataset:{},setAttribute(){},append(){}}),
  body:{append(){},classList:{contains:(value:string)=>classes.has(value),toggle(value:string,on:boolean){
   if(on)classes.add(value);else classes.delete(value);
  }}},
 }});
 t.after(()=>{if(previous)Object.defineProperty(globalThis,'document',previous);else Reflect.deleteProperty(globalThis,'document');});
 const f=fixture(true),fog=new T.FogExp2(0xa6b7bd,.002);
 f.scene.fog=fog;
 const swimmer=new Swimmer(f.scene,{beaches:[],land:()=>false,raycast:()=>null,raycastCamera:()=>null} as unknown as ParkTerrain);
 t.after(()=>{swimmer.submerged.dispose();f.effect.dispose();});
 swimmer.wet=true;
 assert.equal(swimmer.optics(f.camera,true,false),true);
 assert.notEqual(f.scene.fog,fog);assert(classes.has('submerged'));
 const fov=f.camera.fov;assert.equal(fov,48);
 swimmer.submerged.end();
 f.camera.fov=60;assert.equal(swimmer.optics(f.camera,true,true),true);
 assert.equal(f.scene.fog,fog);assert(!classes.has('submerged'));assert.equal(f.camera.fov,fov);
 f.camera.position.set(6,.4,6);assert.equal(swimmer.optics(f.camera,true,true),true);
 assert.notEqual(f.scene.fog,fog);assert(classes.has('submerged'));assert.equal(f.camera.fov,fov);
 swimmer.submerged.end();
 f.camera.position.set(-5,2,0);
 assert.equal(swimmer.optics(f.camera,true,true),false);
 const pose={x:-5,y:-2,z:0,footMode:2,speed:0,headingY:0} as Parameters<typeof swimmer.update>[0];
 swimmer.update(pose,0,true,true);
 assert.equal(swimmer.optics(f.camera,false,true),true,'chase camera above a diving swimmer');
 pose.y=-1.27;swimmer.update(pose,0,true,true);
 assert.equal(swimmer.optics(f.camera,false,true),false,'head back above water');
});

test('suspended sediment and shafts use the same refracted occluder and bounded water interval',()=>{
 const f=fixture(true),material=f.draw().post!,shader=material.fragmentShader;
 assert.match(shader,/sampledDepth=texture2D\(waterDepth,uv\)\.r;\s*vec3 sampledDelta=worldPoint\(uv,min\(sampledDepth,\.99999\)\)-cameraWorld;\s*path=waterPath\(sampledDelta\);\s*wet=smoothstep\(\.005,\.18,path\);\s*color=detroitRiverUnderwater\(color,sampledDelta,path,wet\);/);
 assert.match(shader,/if\(path<=\.005\)return color;/);
 assert.match(shader,/float limit=min\(path,2\.4\);/);
 assert.match(shader,/for\(int i=0;i<3;i\+\+\)/);
 assert.match(shader,/smoothstep\(0\.,\.09,limit-t\)/);
 assert.match(shader,/float reach=min\(path,3\.2\)/);
 assert.equal(waterRayLength(1,0,.4),.4);
 assert.equal(waterRayLength(-.1,-.5,.15),0);
 f.effect.dispose();
});

test('underwater surface follows the live ripple texture and only reflects beyond foreground hits',()=>{
 const f=fixture(true),env=getDetroitRiverEnvironment(f.scene),texture=new T.Texture();
 env.normalMap=texture;
 const {uniforms,fragmentShader}=f.draw().post!;
 assert.strictEqual(uniforms.riverRippleMap.value,texture);
 assert.strictEqual(uniforms.riverSunDirection.value,env.sunDirection);
 assert(uniforms.riverRippleStrength.value>0);
 assert.match(fragmentShader,/reach<path\)\{\s*path=reach;\s*color=riverCeiling\(ray,reach\)/);
 assert.match(fragmentShader,/refract\(ray,-n,waterIOR\)/);
 assert.match(fragmentShader,/reflect\(ray,n\)/);
 assert.match(fragmentShader,/textureLod\(riverSky,skyUV/);
 assert.doesNotMatch(fragmentShader,/float fold=sin\(dot\(hit/);
 f.effect.dispose();texture.dispose();
});

test('realistic optics reuse the full-resolution color/depth target and retain XR bypass',()=>{
 const f=fixture(true),first=f.draw();
 assert(first.capture?.depthTexture instanceof T.DepthTexture);
 assert.equal(first.capture?.width,3200);assert.equal(first.capture?.height,1800);assert.equal(first.capture?.samples,4);
 assert.equal(f.effect.snapshot().passes,2);assert.equal(f.renderer.info.render.calls,8);
 f.camera.position.y=1;
 assert.deepEqual(f.draw(),{capture:null,post:null});
 f.camera.position.y=-1;
 assert.strictEqual(f.draw().capture,first.capture);
 assert.equal(f.renderer.info.render.calls,8);
 f.renderer.xr.isPresenting=true;
 assert.deepEqual(f.draw(),{capture:null,post:null});assert.equal(f.effect.snapshot().passes,0);
 f.effect.dispose();
});

test('wet weather raises bounded extinction, darkness removes sunlight and reduced motion freezes grain drift',()=>{
 const f=fixture(true),sun=new T.Vector3(.6,.8,0);
 setDetroitRiverLighting(f.scene,1,sun,.8);
 const environment=updateDetroitRiverEnvironment(f.scene),clear=riverTransmittance(environment.profile,5);
 f.surface.prepare(1,-5,0,2);
 const post=f.draw().post!,uniforms=post.uniforms;
 assert.equal(uniforms.waterTime.value,2);assert.equal(uniforms.riverSunlight.value,.8);
 assert(Math.abs(uniforms.riverSunInWater.value.length()-1)<1e-12);
 assert(uniforms.riverSunInWater.value.y>sun.y);
 assert.strictEqual(uniforms.riverCurrent.value,getDetroitRiverEnvironment(f.scene).current);
 const clearTurbidity=uniforms.riverTurbidity.value;
 setDetroitRiverLighting(f.scene,.12,sun,.8);
 updateDetroitRiverEnvironment(f.scene,{rain:1,wetness:1,night:1});
 f.surface.prepare(2,-5,0,20,true,true);
 assert.strictEqual(f.draw().post,post);
 assert.equal(uniforms.waterTime.value,2);assert.equal(uniforms.riverSunlight.value,0);
 assert(uniforms.riverAmbient.value<.3);
 assert(uniforms.riverTurbidity.value>clearTurbidity&&uniforms.riverTurbidity.value<=1);
 const storm=riverTransmittance(environment.profile,5),deep=riverTransmittance(environment.profile,30);
 for(const channel of [0,1,2]){
  assert(Number.isFinite(storm[channel]));
  assert(storm[channel]>0&&storm[channel]<clear[channel]);
  assert(deep[channel]>0&&deep[channel]<.001);
 }
 assert.notEqual(storm[0],storm[1]);assert.notEqual(storm[1],storm[2]);
 f.effect.dispose();
});

test('water readiness coalesces launches, retries failure and invalidates on context replacement',async()=>{
 const calls:number[]=[];
 const warm=riverPreparationOnce(async started=>{calls.push(started);if(started===1)throw Error('capture failed');});
 const first=new AbortController(),second=new AbortController();
 await assert.rejects(warm(first.signal,1),/capture failed/);
 const active=warm(first.signal,2);
 assert.equal(warm(first.signal,3),active);await active;
 assert.equal(warm(first.signal,4),active);
 first.abort();assert.throws(()=>warm(first.signal,5));
 await warm(second.signal,6);
 assert.deepEqual(calls,[1,2,6]);
});

test('iPad land preparation frees a temporary capture even before the Automatic to native switch',async t=>{
 mockAnimationFrame(t);
 const main=readFileSync(new URL('./main.ts',import.meta.url),'utf8');
 const start=main.indexOf('const warmRiver=riverPreparationOnce('),end=main.indexOf('const ensureRiverOptics=',start);
 assert(start>=0&&end>start);
 // Exercise the game wiring as well as the real linear/post warmup and release.
 const setup=new Function('world','appleTablet','softwareStartup','startup','heroOptics','scene','camera','renderer',
  'riverPreparationOnce','prepareDetroitRiverPost',
  'let scenePreparing=false,resetFrameClock=false;const clear=()=>{};'+main.slice(start,end)+'return warmRiver;');
 for(const preset of ['automatic','high','ultra'])for(const [tablet,software,water] of [
  [true,false,''],[true,false,'red'],[false,true,''],[false,false,''],
 ] as const){
  let freed=0;
  const {f,renderer,phases}=compileFixture(t,target=>target?.addEventListener('dispose',()=>freed++));
  const pools=new Set(),submerged=new Set();
  const world={quality:{ultraActive:preset==='ultra'},aquaticPools:pools,riverExploration:{submergedMaterials:submerged},
   prepareScene:(run:()=>Promise<void>)=>run()};
  let observed;
  const run=setup(world,tablet,software,{choice:{water}},f.effect,f.scene,f.camera,renderer,riverPreparationOnce,
   (...args:Parameters<typeof prepareDetroitRiverPost>)=>{observed=args[6];return prepareDetroitRiverPost(...args);});
  await run(new AbortController().signal,performance.now());
  assert.equal(phases.length,2);assert.equal(renderer.getRenderTarget(),null);
  assert.equal(freed,Number(tablet&&!water));
  if(tablet||software)assert.deepEqual(observed,{releaseLandCapture:tablet&&!water,deferEmpty:water?undefined:pools,submerged:water?undefined:submerged});
  else assert.equal(observed,undefined);
  if(tablet&&!water)f.renderer.getDrawingBufferSize=out=>out.set(2388,1480);
  const {capture,post}=f.draw();assert(capture&&post);
  if(tablet&&!water){
   assert.notEqual(capture,phases[0].target);
   assert.deepEqual([capture.width,capture.height,capture.samples,capture.texture.type],[2388,1480,4,T.HalfFloatType]);
   assert.equal(capture.depthTexture!.type,T.UnsignedIntType);
  }else assert.equal(capture,phases[0].target);
 }
});
