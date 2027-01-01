import test from 'node:test';
import assert from 'node:assert/strict';
import {BoxGeometry,DataTexture,DirectionalLight,Group,InstancedMesh,Mesh,MeshBasicMaterial,MeshStandardMaterial,PerspectiveCamera,PointLight,Scene,SpotLight,type Texture,type Object3D} from 'three';
import {prepareColoredDetailPool,SceneWarmup,warmTrafficPrograms} from './sceneWarmup.ts';
import {warmLandmarkPrograms,verifyWarmDrawPrograms} from './landmarkPrograms.ts';
import {WorldAtmosphere} from './worldAtmosphere.ts';

for(const parallel of [true,false]){
 test('landmark preparation reflects every shared-material variant before drawing, parallel='+parallel,async()=>{
  const model=new Group(),camera=new PerspectiveCamera(),scene=new Scene(),mesh=new Mesh(new BoxGeometry(),new MeshStandardMaterial());
  const material=mesh.material;model.add(mesh);
  const atmosphere=new WorldAtmosphere(scene,new DataTexture());
  const addedVisibility:boolean[]=[];
  scene.addEventListener('childadded',event=>addedVisibility.push(event.child.visible));
  const reflected:number[]=[],linked:number[]=[];
  let flushed=false,firstPoll=true;
  const programs=[1,2].map(program=>({program,getUniforms(){assert(flushed);reflected.push(program);}}));
  const gl={LINK_STATUS:2,isContextLost:()=>false,flush(){flushed=true;},
   getExtension:()=>parallel?{COMPLETION_STATUS_KHR:1}:null,
   getProgramParameter(handle:number,key:number){
    if(key===2){linked.push(handle);return true;}
    assert(parallel);if(handle===1&&firstPoll){firstPoll=false;return false;}return true;
   }};
  const renderer={compile(root:Group,view:PerspectiveCamera,target:Scene){
   assert.equal(root,model);assert.equal(view,camera);assert.equal(target,scene);
   assert.match(material.customProgramCacheKey(),/belle-height-fog-clouds/);return new Set([material]);
  },properties:{get:()=>({programs:new Map(programs.map(p=>[p.program,p])),currentProgram:programs[1]})},getContext:()=>gl};
  await warmLandmarkPrograms(renderer as unknown as Parameters<typeof warmLandmarkPrograms>[0],model,camera,scene);
  assert.deepEqual(reflected,parallel?[2,1]:[1,2]);assert.deepEqual(linked,reflected);
  assert.deepEqual(addedVisibility,[false]);assert.equal(model.parent,null);assert.equal(model.visible,true);
  const preparedKey=material.customProgramCacheKey();
  scene.add(model);await Promise.resolve();assert.equal(material.customProgramCacheKey(),preparedKey);atmosphere.dispose();
 });
}

test('both island lighting variants must finish linking before the island becomes ready',async()=>{
 const {scene,sun,camera}=fixture(),states:boolean[]=[],busy:boolean[]=[];
 const handles=[{},{}],programs:{program:object;getUniforms():void}[]=[],checked=new Set<object>(),polled:object[]=[];
 let notifyPoll=()=>{};const firstPoll=new Promise<void>(resolve=>{notifyPoll=resolve;});
 let firstReady=false,flushes=0;
 const gl={getExtension:()=>({COMPLETION_STATUS_KHR:1}),LINK_STATUS:2,
  flush(){flushes++;},isContextLost:()=>false,getProgramParameter(handle:object,key:number){
   if(key===2){checked.add(handle);return true;}
   polled.push(handle);notifyPoll();return handle===handles[1]||firstReady;
  }};
 const renderer={info:{programs},getContext:()=>gl,compile(){
  states.push(sun.castShadow);programs.push({program:handles[states.length-1],getUniforms(){}});
 },compileAsync(){throw Error('unexpected additional compilation');}};
 const warmup=new SceneWarmup(renderer as unknown as ConstructorParameters<typeof SceneWarmup>[0],scene,camera,b=>busy.push(b),async()=>{});
 const ready=warmup.prepare();
 await firstPoll;assert.deepEqual(polled,[handles[0]]);assert.equal(checked.size,0);
 assert.deepEqual(states,[false,true]);assert.deepEqual(busy,[true]);assert.equal(flushes,2);
 firstReady=true;await ready;assert.equal(checked.size,2);assert.deepEqual(busy,[true,false]);assert.equal(sun.castShadow,true);
});

test('an unlinked island program fails preparation and allows a fresh attempt',async()=>{
 const {scene,sun,camera}=fixture(),programs=[{program:{},getUniforms(){}}];sun.castShadow=false;
 let linked=false;
 const gl={getExtension:()=>({COMPLETION_STATUS_KHR:1}),LINK_STATUS:2,flush(){},isContextLost:()=>false,
  getProgramParameter:(_:unknown,key:number)=>key===1||linked,getProgramInfoLog:()=>'driver error'};
 const renderer={info:{programs},getContext:()=>gl,compile(){},compileAsync(){throw Error('unexpected fallback');}};
 const warmup=new SceneWarmup(renderer as unknown as ConstructorParameters<typeof SceneWarmup>[0],scene,camera,()=>{},async()=>{});
 await assert.rejects(warmup.prepare(),/Island shader link failed: driver error/);assert.equal(sun.castShadow,false);
 linked=true;await warmup.prepare();assert.equal(sun.castShadow,false);
});

test('early mapped submission keeps the current lights and still validates both final variants with late actors',async()=>{
 const {scene,sun,bike,camera}=fixture(),late=new Mesh(),seen:boolean[]=[],busy:boolean[]=[];
 let primes=0,flushes=0;
 const renderer={shadowMap:{enabled:true},getContext:()=>({
  isContextLost:()=>false,getExtension:()=>({}),flush(){flushes++;}
 }),compile(root:Object3D,view:PerspectiveCamera,target:Scene){
  assert.equal(root,scene);assert.equal(view,camera);assert.equal(target,scene);
  assert.equal(sun.castShadow,true);assert.equal(bike.visible,false);assert.equal(root.getObjectById(late.id),undefined);primes++;
 },async compileAsync(root:Object3D){const submitted:Object3D[]=[];root.traverse(o=>submitted.push(o));assert(submitted.includes(late));seen.push(sun.castShadow);return scene;}};
 const warmup=new SceneWarmup(renderer as unknown as ConstructorParameters<typeof SceneWarmup>[0],scene,camera,v=>busy.push(v),async()=>{});
 warmup.primeIsland();assert.equal(primes,1);assert.equal(flushes,1);assert.deepEqual(busy,[]);
 scene.add(late);await warmup.prepare();assert.deepEqual(seen,[false,true]);assert.deepEqual(busy,[true,false]);
 assert.equal(sun.castShadow,true);assert.equal(bike.visible,false);
});

test('early preparation does not submit a full hidden island for Smooth or a synchronous-only backend',()=>{
 const {scene,camera}=fixture();let ext:object|null={},lost=false;
 const renderer={shadowMap:{enabled:false},getContext:()=>({isContextLost:()=>lost,getExtension:()=>ext}),
  compile(){throw Error('unexpected early submission');},compileAsync:async()=>scene};
 const warmup=new SceneWarmup(renderer as unknown as ConstructorParameters<typeof SceneWarmup>[0],scene,camera,()=>{});
 warmup.primeIsland();renderer.shadowMap.enabled=true;ext=null;warmup.primeIsland();ext={};lost=true;warmup.primeIsland();
});

function fixture(){const scene=new Scene(),sun=new DirectionalLight();sun.castShadow=true;scene.add(sun,...Array.from({length:4},()=>new PointLight()));const bike=new Group();bike.visible=false;bike.add(new PointLight(),new SpotLight(),new SpotLight());scene.add(bike);return{scene,sun,bike,camera:new PerspectiveCamera()};}
function topology(scene:Scene){let points=0,spots=0,shadows=0;scene.traverseVisible(o=>{if(o instanceof PointLight)points++;if(o instanceof SpotLight)spots++;if(o instanceof DirectionalLight&&o.castShadow)shadows++;});return{points,spots,shadows};}

test('Smooth island warmup submits bounded batches and retains each visible drawable exactly once',async()=>{
 const {scene,camera}=fixture(),meshes=Array.from({length:150},()=>new Mesh());
 scene.add(...meshes);
 const seen:Object3D[]=[],sizes:number[]=[];
 const renderer={shadowMap:{enabled:false},compileAsync:async(root:Object3D)=>{
  const before=seen.length;
  root.traverse(o=>seen.push(o));
  sizes.push(seen.length-before);
  return scene;
 }};
 await new SceneWarmup(renderer as unknown as ConstructorParameters<typeof SceneWarmup>[0],scene,camera,()=>{},async()=>{}).prepare();
 assert.deepEqual(sizes,[64,64,22]);assert.deepEqual(seen,meshes);
});

test('empty distance-selected pools warm the colored variant before a ride in either shadow mode',async()=>{
 for(const mapped of [true,false]){
  const {scene,camera,bike}=fixture();
  const pool=new InstancedMesh(new BoxGeometry(),new MeshBasicMaterial(),8);
  pool.count=0;pool.visible=false;scene.add(pool);
  const limestone=new InstancedMesh(new BoxGeometry(),new MeshBasicMaterial(),4);
  limestone.count=0;limestone.visible=false;scene.add(limestone);
  const hiddenRide=new Mesh();bike.add(hiddenRide);
  prepareColoredDetailPool(pool);
  const draws:Object3D[]=[];
  const renderer={shadowMap:{enabled:mapped},compileAsync:async(root:Object3D)=>{
   root.traverse(object=>draws.push(object));return scene;
  }};
  await new SceneWarmup(renderer as unknown as ConstructorParameters<typeof SceneWarmup>[0],scene,camera,()=>{},async()=>{}).prepare();
  assert.equal(pool.instanceColor?.count,8);assert.equal(pool.count,0);assert.equal(pool.visible,false);
  assert.equal(limestone.instanceColor,null);
  assert.deepEqual(draws,mapped?[pool,limestone,pool,limestone]:[pool,limestone]);
 }
});

test('contact-only warmup skips mapped shadows and permits a later mapped warmup',async()=>{
 const {scene,sun,camera}=fixture(),calls:boolean[]=[];
 const renderer={shadowMap:{enabled:false},compileAsync:async()=>{calls.push(sun.castShadow);return scene;}};
 const warmup=new SceneWarmup(renderer as unknown as ConstructorParameters<typeof SceneWarmup>[0],scene,camera,()=>{},async()=>{});
 await warmup.prepare();await warmup.prepare();
 assert.deepEqual(calls,[false]);assert.equal(sun.castShadow,true);
 renderer.shadowMap.enabled=true;
 await warmup.prepare();await warmup.prepare();
 assert.deepEqual(calls,[false,false,true]);
});

test('island batches link concurrently within one lighting policy and drain before it changes',async()=>{
 const {scene,camera,sun}=fixture();
 scene.add(...Array.from({length:193},()=>new Mesh()));
 let active=0,peak=0;
 const calls:boolean[]=[];
 const renderer={shadowMap:{enabled:true},compileAsync:async()=>{
  const shadow=sun.castShadow;calls.push(shadow);active++;peak=Math.max(peak,active);
  await new Promise(done=>setTimeout(done,12));
  assert.equal(sun.castShadow,shadow);active--;return scene;
 }};
 await new SceneWarmup(renderer as unknown as ConstructorParameters<typeof SceneWarmup>[0],scene,camera,()=>{},async()=>{}).prepare();
 assert(peak>1&&peak<=4);assert.deepEqual(calls,[false,false,false,false,true,true,true,true]);
});

test('a fixed directional light needs one mapped topology and polls shared programs only once',async()=>{
 const {scene,camera,sun}=fixture();sun.userData.fixedShadowLayout=true;
 scene.add(...Array.from({length:129},()=>new Mesh()));
 const uniforms:number[]=[],programs=[0,1].map(i=>({program:{},getUniforms:()=>uniforms.push(i)})),polls:object[]=[],shadows:boolean[]=[];
 let flushed=0;
 const renderer={shadowMap:{enabled:true},info:{programs},getContext:()=>({
  getExtension:()=>({COMPLETION_STATUS_KHR:0x91b1}),LINK_STATUS:0x8b82,isContextLost:()=>false,flush:()=>flushed++,
  getProgramParameter:(program:object,key:number)=>{if(key===0x8b82)return true;polls.push(program);return polls.length!==1;}
 }),compile:()=>shadows.push(sun.castShadow),compileAsync:()=>{throw Error('unexpected material poll');}};
 await new SceneWarmup(renderer as unknown as ConstructorParameters<typeof SceneWarmup>[0],scene,camera,()=>{},async()=>{}).prepare();
 assert.deepEqual(shadows,[true,true,true]);assert.equal(flushed,1);
 assert.deepEqual(polls,[programs[0].program,programs[0].program,programs[1].program]);
 assert.deepEqual(uniforms,[0,1]);
});

test('vehicle warmup reflects each program before making the ride visible',async()=>{
 const {scene,camera,bike}=fixture();
 const reflected:number[]=[];
 const programs=[0,1].map(i=>({program:{},getUniforms:()=>reflected.push(i)}));
 const renderer={shadowMap:{enabled:false},info:{programs},getContext:()=>({
  getExtension:()=>({COMPLETION_STATUS_KHR:1}),LINK_STATUS:2,isContextLost:()=>false,flush(){},
  getProgramParameter(){assert.equal(bike.visible,false);return true;}
 }),compile(_root:Object3D,view:PerspectiveCamera,target:Scene){
  assert.equal(view,camera);assert.equal(target,scene);assert.equal(bike.visible,true);
 },compileAsync(){throw Error('Unexpected material-only poll');}};
 await new SceneWarmup(renderer as unknown as ConstructorParameters<typeof SceneWarmup>[0],
  scene,camera,()=>{},async()=>{}).prepare(bike);
 assert.deepEqual(reflected,[0,1]);assert.equal(bike.visible,false);
});

test('Smooth prepares active drawables against the actual island lights, with a separate preparation for a hidden ride',async()=>{
 const {scene,bike,camera}=fixture(),island=new Mesh(),detail=new Mesh(),wrongLayer=new Mesh();
 const map=new DataTexture(new Uint8Array([255,255,255,255]),1,1),uploads:Texture[]=[];detail.material=new MeshBasicMaterial({map});
 wrongLayer.layers.set(2);scene.add(island,wrongLayer);bike.add(detail);
 const renderer={shadowMap:{enabled:false},initTexture:(t:Texture)=>{uploads.push(t);},compileAsync:async(root:Object3D,view:PerspectiveCamera,target:Scene)=>{
  assert.equal(view,camera);assert.equal(target,scene);
  const objects:Object3D[]=[];root.traverse(o=>objects.push(o));
  if(!bike.visible){
   assert.deepEqual(objects,[island]);
   const lights:Object3D[]=[];root.traverseVisible(o=>{if('isLight' in o)lights.push(o);});
   assert.equal(lights.length,0);
  }else assert(objects.includes(detail));
  return scene;
 }};
 const warmup=new SceneWarmup(renderer as unknown as ConstructorParameters<typeof SceneWarmup>[0],scene,camera,()=>{},async()=>{});
 await warmup.prepare();assert.deepEqual(uploads,[map]);
 await warmup.prepare(bike);assert.deepEqual(uploads,[map]);
 assert.equal(detail.parent,bike);assert.equal(bike.visible,false);assert.equal(island.parent,scene);
});

test('island and mounted bike warm both shadow variants without drawing or leaving bike visible',async()=>{
 const {scene,sun,bike,camera}=fixture(),calls:ReturnType<typeof topology>[]=[],busy:boolean[]=[];let paints=0;
 const warmup=new SceneWarmup({compileAsync:async()=>{calls.push(topology(scene));return scene;}},scene,camera,v=>busy.push(v),async()=>{paints++;assert.equal(bike.visible,false);});
 await warmup.prepare();await warmup.prepare(bike);
 assert.deepEqual(calls,[{points:4,spots:0,shadows:0},{points:4,spots:0,shadows:1},{points:5,spots:2,shadows:0},{points:5,spots:2,shadows:1}]);
 assert.equal(bike.visible,false);assert.equal(sun.castShadow,true);assert.equal(paints,2);assert.deepEqual(busy,[true,false,true,false]);
 await warmup.prepare(bike);await warmup.prepare();assert.equal(calls.length,4,'already prepared restarts and mounts do no new compilation');
});

test('concurrent mount preparation is shared, stays locked until driver readiness, and restores hidden model immediately',async()=>{
 const {scene,sun,bike,camera}=fixture();let finish:(value:Scene)=>void=()=>{};const busy:boolean[]=[];let calls=0;
 const warmup=new SceneWarmup({compileAsync:()=>{calls++;assert.equal(bike.visible,true);return new Promise<Scene>(resolve=>{finish=resolve;});}},scene,camera,v=>busy.push(v),async()=>{});
 const first=warmup.prepare(bike),second=warmup.prepare(bike);assert.equal(first,second);
 await new Promise(resolve=>setImmediate(resolve));assert.equal(bike.visible,false);assert.deepEqual(busy,[true]);assert.equal(calls,1);
 finish(scene);await new Promise(resolve=>setImmediate(resolve));assert.equal(calls,2);assert.equal(bike.visible,false);assert.deepEqual(busy,[true]);
 finish(scene);await first;assert.deepEqual(busy,[true,false]);assert.equal(sun.castShadow,true);
});

test('failed compilation restores light and visibility state and permits an honest retry',async()=>{
 const {scene,sun,bike,camera}=fixture();sun.castShadow=false;const busy:boolean[]=[];let fail=true,calls=0;
 const warmup=new SceneWarmup({compileAsync:async()=>{calls++;if(fail)throw Error('shader setup failed');return scene;}},scene,camera,v=>busy.push(v),async()=>{});
 await assert.rejects(warmup.prepare(bike),/shader setup failed/);assert.equal(bike.visible,false);assert.equal(sun.castShadow,false);assert.deepEqual(busy,[true,false]);
 fail=false;await warmup.prepare(bike);assert.equal(calls,3);assert.equal(bike.visible,false);assert.equal(sun.castShadow,false);assert.deepEqual(busy,[true,false,true,false]);
});

test('different scene preparations serialize and preserve an already visible vehicle',async()=>{
 const {scene,bike,camera}=fixture();bike.visible=true;let concurrent=0,peak=0;
 const warmup=new SceneWarmup({compileAsync:async()=>{concurrent++;peak=Math.max(peak,concurrent);await new Promise(resolve=>setImmediate(resolve));concurrent--;return scene;}},scene,camera,()=>{},async()=>{});
 await Promise.all([warmup.prepare(),warmup.prepare(bike)]);assert.equal(peak,1);assert.equal(bike.visible,true);
});

test('leaving a preparing ride releases control even when driver readiness never resolves',async()=>{
 const {scene,sun,bike,camera}=fixture(),signal=new AbortController(),busy:boolean[]=[];
 const warmup=new SceneWarmup({compileAsync:()=>new Promise<Scene>(()=>{})},scene,camera,v=>busy.push(v),async()=>{});
 const pending=warmup.prepare(bike,signal.signal);const rejection=assert.rejects(pending,{name:'AbortError'});
 await new Promise(resolve=>setImmediate(resolve));assert.deepEqual(busy,[true]);signal.abort();await rejection;
 assert.deepEqual(busy,[true,false]);assert.equal(bike.visible,false);assert.equal(sun.castShadow,true);
});

test('abort and immediate restart of the same bike cannot cancel the new preparation or clear its lock',async()=>{
 const {scene,sun,bike,camera}=fixture(),firstSignal=new AbortController(),nextSignal=new AbortController(),busy:boolean[]=[];let calls=0;
 const finish:((value:Scene)=>void)[]=[];
 const warmup=new SceneWarmup({compileAsync:()=>{calls++;return new Promise<Scene>(resolve=>finish.push(resolve));}},scene,camera,v=>busy.push(v),async()=>{});
 const first=warmup.prepare(bike,firstSignal.signal),rejection=assert.rejects(first,{name:'AbortError'});
 await new Promise(resolve=>setImmediate(resolve));firstSignal.abort();const next=warmup.prepare(bike,nextSignal.signal);await rejection;
 await new Promise(resolve=>setImmediate(resolve));assert.equal(calls,2);assert.deepEqual(busy,[true,false,true]);
 finish[0](scene);await new Promise(resolve=>setImmediate(resolve));assert.deepEqual(busy,[true,false,true],'late abandoned driver completion cannot release successor');
 finish[1](scene);await new Promise(resolve=>setImmediate(resolve));assert.equal(calls,3);assert.deepEqual(busy,[true,false,true]);
 finish[2](scene);await next;assert.deepEqual(busy,[true,false,true,false]);assert.equal(bike.visible,false);assert.equal(sun.castShadow,true);
 await warmup.prepare(bike,new AbortController().signal);assert.equal(calls,3);
});

test('a queued cancelled caller cannot lock the scene and an unready driver times out with retry available',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 let now=0;
 t.mock.method(performance,'now',()=>now);
 const {scene,bike,camera}=fixture(),busy:boolean[]=[];let ready=false,calls=0;
 const warmup=new SceneWarmup({compileAsync:()=>{calls++;return ready?Promise.resolve(scene):new Promise<Scene>(()=>{});}},scene,camera,v=>busy.push(v),async()=>{},15);
 const first=warmup.prepare(),failure=assert.rejects(first,/preparation took too long while compiling shader batch/);
 const signal=new AbortController(),queued=warmup.prepare(bike,signal.signal),cancelled=assert.rejects(queued,{name:'AbortError'});signal.abort();
 await new Promise(resolve=>setImmediate(resolve));
 now=14;t.mock.timers.tick(14);
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(calls,1);assert.deepEqual(busy,[true]);
 now=15;t.mock.timers.tick(1);
 await Promise.all([failure,cancelled]);assert.deepEqual(busy,[true,false]);assert.equal(calls,1);
 ready=true;await warmup.prepare(bike);assert.equal(calls,3);assert.deepEqual(busy,[true,false,true,false]);
});


test('rider-only warmup compiles the new actors against existing lighting without recompiling the island',async()=>{
 const {scene,camera}=fixture(),riders=new Group();riders.visible=false;scene.add(riders);
 const calls:unknown[][]=[];const warmup=new SceneWarmup({compileAsync:async(...args)=>{calls.push(args);return scene;}},scene,camera,()=>{},async()=>{});
 await warmup.prepare(riders);assert.equal(calls.length,2);
 for(const [root,view,lighting] of calls){assert.equal(root,riders);assert.equal(view,camera);assert.equal(lighting,scene);}
 assert.equal(riders.visible,false);
});

test('preparation flushes pending shaders before waiting on driver completion',async()=>{
 const {scene,camera}=fixture();
 let complete=()=>{},submissions=0;
 const renderer={
  compileAsync:()=>new Promise<Scene>(resolve=>{complete=()=>resolve(scene);}),
  getContext:()=>({flush(){submissions++;complete();}} as WebGL2RenderingContext),
 };
 await new SceneWarmup(renderer,scene,camera,()=>{},async()=>{},1000).prepare();
 assert.equal(submissions,2);
});

test('landmark readiness skips duplicate validation only for the same linked handle and GPU lifetime',async()=>{
 const scene=new Scene(),root=new Group(),camera=new PerspectiveCamera(),material=new MeshBasicMaterial();root.add(new Mesh(new BoxGeometry(),material));
 const canvas=new EventTarget();let linked=true,queries=0,reflections=0,compiles=0;
 const entry={program:{},getUniforms(){reflections++;}};
 const gl={LINK_STATUS:2,getExtension:()=>null,isContextLost:()=>false,flush(){},getProgramParameter(){queries++;return linked;}};
 const renderer={domElement:canvas,compile(){compiles++;return new Set([material]);},properties:{get:()=>({programs:new Map([['variant',entry]])})},getContext:()=>gl} as unknown as Parameters<typeof warmLandmarkPrograms>[0];
 const warm=()=>warmLandmarkPrograms(renderer,root,camera,scene);
 await warm();await warm();assert.equal(compiles,2);assert.equal(queries,1);assert.equal(reflections,1);
 entry.program={};linked=false;await assert.rejects(warm(),/failed to link/);assert.equal(queries,2);assert.equal(reflections,1);
 linked=true;await warm();assert.equal(queries,3);assert.equal(reflections,2);
 canvas.dispatchEvent(new Event('webglcontextlost'));await assert.rejects(warm(),/context lost/);
 canvas.dispatchEvent(new Event('webglcontextrestored'));await warm();assert.equal(queries,4);assert.equal(reflections,3);
});

test('real warmup draw handles are link checked once per GPU lifetime and failures are not cached',async()=>{
 const canvas=new EventTarget();let linked=true,checks=0,reflections=0;
 const entry={program:{},getUniforms(){reflections++;}};
 const gl={LINK_STATUS:2,getExtension:()=>null,isContextLost:()=>false,flush(){},getProgramParameter(){checks++;return linked;}};
 const renderer={domElement:canvas,info:{programs:[entry]},getContext:()=>gl} as unknown as Parameters<typeof verifyWarmDrawPrograms>[0];
 await verifyWarmDrawPrograms(renderer);await verifyWarmDrawPrograms(renderer);
 assert.equal(checks,1);assert.equal(reflections,1);
 entry.program={};linked=false;await assert.rejects(verifyWarmDrawPrograms(renderer),/failed to link/);
 linked=true;await verifyWarmDrawPrograms(renderer);assert.equal(checks,3);assert.equal(reflections,2);
 canvas.dispatchEvent(new Event('webglcontextlost'));await assert.rejects(verifyWarmDrawPrograms(renderer),/context lost/);
 canvas.dispatchEvent(new Event('webglcontextrestored'));await verifyWarmDrawPrograms(renderer);assert.equal(checks,4);assert.equal(reflections,3);
});

test('island, landmark and warm-draw preparation share only exact linked GPU receipts',async()=>{
 const {scene,camera,bike}=fixture(),canvas=new EventTarget(),material=new MeshBasicMaterial(),landmark=new Group();
 landmark.add(new Mesh(new BoxGeometry(),material));
 let links=0,reflections=0,flushes=0,compiles=0,linked=true;
 const entry={program:{},getUniforms(){reflections++;}};
 const programs=[entry];
 const gl={LINK_STATUS:2,getExtension:()=>null,isContextLost:()=>false,flush(){flushes++;},
  getProgramParameter(){links++;return linked;},getProgramInfoLog:()=>'driver error'};
 const renderer={domElement:canvas,info:{programs},shadowMap:{enabled:false},getContext:()=>gl,
  compile(){compiles++;return new Set([material]);},properties:{get:()=>({programs:new Map([['variant',entry]])})},
  compileAsync(){throw Error('unexpected unverified fallback');}};
 const native=renderer as unknown as Parameters<typeof verifyWarmDrawPrograms>[0];
 const warmup=new SceneWarmup(native,scene,camera,()=>{},async()=>{});
 // Existing landmark first: the island still submits its actual topology,
 // but does not repeat link/reflection work for the same wrapper and handle.
 await warmLandmarkPrograms(native,landmark,camera,scene);
 await warmup.prepare();assert.equal(compiles,2);assert.equal(links,1);assert.equal(reflections,1);
 const beforeDrawFlushes=flushes;await verifyWarmDrawPrograms(native);
 assert.equal(flushes,beforeDrawFlushes,'no verification-only flush when all live programs are already verified');
 // A different handle on the same wrapper is not ready.
 entry.program={};linked=false;
 await assert.rejects(warmup.prepare(bike),/Island shader link failed: driver error/);
 assert.equal(links,2);assert.equal(reflections,1);
 linked=true;await warmup.prepare(bike);assert.equal(links,3);assert.equal(reflections,2);
 const afterIslandFlushes=flushes;await verifyWarmDrawPrograms(native);
 assert.equal(links,3);assert.equal(reflections,2);assert.equal(flushes,afterIslandFlushes);
 // Even the same handle on a replacement wrapper requires fresh proof.
 programs[0]={program:entry.program,getUniforms(){reflections++;}};
 await verifyWarmDrawPrograms(native);assert.equal(links,4);assert.equal(reflections,3);
 canvas.dispatchEvent(new Event('webglcontextlost'));
 await assert.rejects(warmup.prepare(),/context lost/);
 canvas.dispatchEvent(new Event('webglcontextrestored'));
 await warmup.prepare();assert.equal(links,5);assert.equal(reflections,4);
 assert.equal(bike.visible,false);
});

test('shared native handle never suppresses a different Three wrapper reflection',async()=>{
 const {scene,camera}=fixture(),handle={},canvas=new EventTarget();let links=0,reflections=0;
 const entries=[{program:handle,getUniforms(){reflections++;}},{program:handle,getUniforms(){reflections++;}}];
 const gl={LINK_STATUS:2,getExtension:()=>null,isContextLost:()=>false,flush(){},getProgramParameter(){links++;return true;}};
 const native={domElement:canvas,info:{programs:entries},shadowMap:{enabled:false},getContext:()=>gl,compile(){},compileAsync(){throw Error('unexpected fallback');}} as unknown as Parameters<typeof verifyWarmDrawPrograms>[0];
 await new SceneWarmup(native,scene,camera,()=>{},async()=>{}).prepare();
 assert.equal(links,2);assert.equal(reflections,2);
 await verifyWarmDrawPrograms(native);assert.equal(links,2);assert.equal(reflections,2);
 entries[0].getUniforms=()=>{reflections++;};
 await verifyWarmDrawPrograms(native);assert.equal(links,3);assert.equal(reflections,3);
});

test('a handle replaced inside a link query cannot acquire a receipt for the new handle',async()=>{
 const original={},replacement={},canvas=new EventTarget();let links=0,reflections=0,mutate=true;
 const entry={program:original,getUniforms(){reflections++;}};
 const gl={LINK_STATUS:2,getExtension:()=>null,isContextLost:()=>false,flush(){},getProgramParameter(handle:object){links++;if(mutate){assert.equal(handle,original);entry.program=replacement;}return true;}};
 const renderer={domElement:canvas,info:{programs:[entry]},getContext:()=>gl} as unknown as Parameters<typeof verifyWarmDrawPrograms>[0];
 await assert.rejects(verifyWarmDrawPrograms(renderer),/program changed during preparation/);
 assert.equal(reflections,0);mutate=false;
 await verifyWarmDrawPrograms(renderer);await verifyWarmDrawPrograms(renderer);assert.equal(links,2);assert.equal(reflections,1);
});

test('final synchronous reflection that overruns the original landmark deadline fails without caching',async t=>{
 let clock=0,links=0,reflections=0,overrun=true;
 t.mock.method(performance,'now',()=>clock);
 const entry={program:{},getUniforms(){reflections++;if(overrun)clock+=45001;}};
 const gl={LINK_STATUS:2,getExtension:()=>null,isContextLost:()=>false,flush(){},getProgramParameter(){links++;return true;}};
 const renderer={domElement:new EventTarget(),info:{programs:[entry]},getContext:()=>gl} as unknown as Parameters<typeof verifyWarmDrawPrograms>[0];
 await assert.rejects(verifyWarmDrawPrograms(renderer),/preparation timed out/);
 assert.equal(links,1);assert.equal(reflections,1);overrun=false;
 await verifyWarmDrawPrograms(renderer);await verifyWarmDrawPrograms(renderer);assert.equal(links,2);assert.equal(reflections,2);
});

test('tablet submission yields between bounded batches without losing hidden meshes or changing lights',async()=>{
 const scene=new Scene(),camera=new PerspectiveCamera(),sun=new DirectionalLight();
 const meshes=Array.from({length:113},()=>new Mesh());
 meshes[72].visible=false;scene.add(sun,...meshes);
 const received:Object3D[]=[],sizes:number[]=[];
 let flushes=0;
 const gl={getExtension:()=>({}),isContextLost:()=>false,flush(){flushes++;}};
 const renderer={shadowMap:{enabled:true},getContext:()=>gl,
  compile(batch:Group,view:PerspectiveCamera,world:Scene){
   assert.equal(view,camera);assert.equal(world,scene);
   const before=received.length;batch.traverse(o=>received.push(o));
   sizes.push(received.length-before);
  }};
 const warmup=new SceneWarmup(renderer as unknown as ConstructorParameters<typeof SceneWarmup>[0],scene,camera,()=>{});
 const pending=warmup.primeIsland(true);
 assert.deepEqual(sizes,[48]);
 await pending;
 assert.deepEqual(sizes,[48,48,17]);assert.equal(flushes,3);
 assert.deepEqual(received,meshes);assert.equal(meshes[72].visible,false);
 assert.equal(sun.parent,scene);assert.ok(meshes.every(m=>m.parent===scene));
});

test('tablet verification moves past pending links but still checks every exact handle',async()=>{
 const scene=new Scene(),camera=new PerspectiveCamera();scene.add(new Mesh());
 const reflected:number[]=[],linked:number[]=[];
 const programs=Array.from({length:37},(_,i)=>({program:{i},getUniforms(){reflected.push(i);}}));
 const gl={getExtension:()=>({COMPLETION_STATUS_KHR:1}),LINK_STATUS:2,isContextLost:()=>false,flush(){},
  getProgramParameter({i}:{i:number},key:number){
   if(key===1)return i!==0||reflected.includes(36);
   linked.push(i);return true;
  }};
 const renderer={shadowMap:{enabled:true},getContext:()=>gl,info:{programs},compile(){}};
 const warmup=new SceneWarmup(renderer as unknown as ConstructorParameters<typeof SceneWarmup>[0],scene,camera,()=>{},async()=>{},1000);
 await warmup.primeIsland(true);await warmup.prepare();
 assert.deepEqual(reflected,[...programs.slice(1).map(p=>p.program.i),0]);
 assert.deepEqual(linked,reflected);
});


test('tablet submits all island batches before doing speculative uniform reflection',async()=>{
 const scene=new Scene(),camera=new PerspectiveCamera();
 scene.add(...Array.from({length:50},()=>new Mesh()));
 const programs:{program:object;getUniforms:()=>void}[]=[];
 let reflected=0,submitted=0;
 const gl={getExtension:()=>({COMPLETION_STATUS_KHR:1}),LINK_STATUS:2,
  isContextLost:()=>false,flush(){},getProgramParameter:()=>true};
 const renderer={info:{programs},getContext:()=>gl,shadowMap:{enabled:true},compile(){
  submitted++;
  programs.push({program:{},getUniforms(){assert.equal(submitted,2);reflected++;}});
 }};
 const warmup=new SceneWarmup(renderer as unknown as ConstructorParameters<typeof SceneWarmup>[0],scene,camera,()=>{});
 await warmup.primeIsland(true);
 assert.equal(submitted,2);assert.equal(reflected,0);
 await warmup.yieldForRiderFit();
 assert.equal(reflected,1);
});


test('joined island checks hidden, late and newly hidden meshes once and rejects a failed link before retry',async()=>{
 const scene=new Scene(),camera=new PerspectiveCamera();
 const early=new Mesh(),hidden=new Mesh(),late=new Mesh(),visible=new Mesh();
 hidden.visible=false;scene.add(early,hidden,visible);
 const seen:Object3D[]=[],linked:object[]=[],reflected:object[]=[];
 const programs:{program:object;getUniforms:()=>void}[]=[];
 let fail=true;
 const gl={getExtension:()=>({COMPLETION_STATUS_KHR:1}),LINK_STATUS:2,
  isContextLost:()=>false,flush(){},getProgramInfoLog:()=>'deliberate link failure',
  getProgramParameter(handle:object,k:number){
   if(k===1)return true;
   linked.push(handle);return !(fail&&handle===hidden);
  }};
 const renderer={info:{programs},getContext:()=>gl,shadowMap:{enabled:true},compile(batch:Group){
  batch.traverse(item=>{
   seen.push(item);
   if(!programs.some(p=>p.program===item))programs.push({program:item,getUniforms(){reflected.push(item);}});
  });
 }};
 const warmup=new SceneWarmup(renderer as unknown as ConstructorParameters<typeof SceneWarmup>[0],scene,camera,()=>{},async()=>{});
 await warmup.primeIsland(true,true);
 assert.equal(seen.length,0);
 early.visible=false;scene.add(late);
 await assert.rejects(warmup.prepare(),/deliberate link failure/);
 fail=false;seen.length=0;
 await warmup.prepare();
 assert.equal(seen.length,4);
 for(const item of [early,hidden,late,visible]){
  assert.ok(seen.includes(item)&&linked.includes(item)&&reflected.includes(item));
 }
 assert.equal(hidden.visible,false);
 assert.equal(early.visible,false);
});


test('pipelined island links cannot skip slow handles, hide link failures or drop a later batch',async()=>{
 const scene=new Scene(),camera=new PerspectiveCamera();
 scene.add(...Array.from({length:87},()=>new Mesh()));
 const programs:{program:{index:number};getUniforms:()=>void}[]=[];
 const reflected=new Set<number>(),linked=new Set<number>();
 let batches=0,firstPending=true;
 const gl={getExtension:()=>({COMPLETION_STATUS_KHR:1}),LINK_STATUS:2,
  isContextLost:()=>false,flush(){},
  getProgramParameter({index}:{index:number},key:number){
   if(key===1&&index===0&&firstPending){firstPending=false;return false;}
   if(key===2)linked.add(index);
   return true;
  }};
 const renderer={info:{programs},getContext:()=>gl,shadowMap:{enabled:true},compile(batch:Group){
  batches++;
  batch.traverse(()=>{
   const index=programs.length;
   programs.push({program:{index},getUniforms(){reflected.add(index);}});
  });
 }};
 const warmup=new SceneWarmup(renderer as unknown as ConstructorParameters<typeof SceneWarmup>[0],scene,camera,()=>{},async()=>{});
 await warmup.primeIsland(true,true);await warmup.prepare();
 assert.equal(batches,2);
 assert.equal(programs.length,87);
 assert.equal(reflected.size,87);assert.equal(linked.size,87);
 assert.ok(reflected.has(0));assert.equal(firstPending,false);
});

test('joined tablet submission keeps its own 45-second limit even with recent verified progress',async t=>{
 let clock=0,batches=0,verified=0;
 t.mock.method(performance,'now',()=>clock);
 const scene=new Scene(),camera=new PerspectiveCamera();
 const meshes=Array.from({length:70},()=>new Mesh());
 for(const m of meshes){m.material=meshes[0].material;m.visible=false;scene.add(m);}
 const programs:{program:object;getUniforms():void}[]=[];
 const gl={LINK_STATUS:2,getExtension:()=>({COMPLETION_STATUS_KHR:1}),isContextLost:()=>false,
  flush(){},getProgramParameter(){return true;}};
 const renderer={info:{programs},getContext:()=>gl,shadowMap:{enabled:true},compile(batch:Group){
  batches++;
  if(batches===1){
   clock=30000;
   batch.traverse(object=>programs.push({program:object,getUniforms(){verified++;}}));
  }else clock=45000;
 }};
 const warmup=new SceneWarmup(renderer as unknown as ConstructorParameters<typeof SceneWarmup>[0],scene,camera,()=>{},async()=>{});
 await warmup.primeIsland(true,true);
 await assert.rejects(warmup.prepare(),/too long during tablet shader submission/);
 assert.equal(batches,2);assert.ok(verified>0);assert.equal(programs.length,64);
});

test('parallel island compilation can submit the next batch before reflecting a burst of ready handles',async()=>{
 const scene=new Scene(),camera=new PerspectiveCamera();
 scene.add(...Array.from({length:70},()=>new Mesh()));
 const programs:{program:{id:number};getUniforms():void}[]=[];
 const linked=new Set<number>(),reflected=new Set<number>();
 let batches=0,beforeSecond=-1;
 const gl={LINK_STATUS:2,getExtension:()=>({COMPLETION_STATUS_KHR:1}),isContextLost:()=>false,flush(){},
  getProgramParameter({id}:{id:number},key:number){if(key===2)linked.add(id);return true;}};
 const renderer={shadowMap:{enabled:true},info:{programs},getContext:()=>gl,compile(batch:Group){
  if(++batches===2)beforeSecond=reflected.size;
  batch.traverse(()=>{
   const id=programs.length;
   programs.push({program:{id},getUniforms(){
    assert.ok(linked.has(id));assert.ok(!reflected.has(id));reflected.add(id);
   }});
  });
 }};
 const warm=new SceneWarmup(renderer as unknown as ConstructorParameters<typeof SceneWarmup>[0],scene,camera,()=>{},async()=>{});
 await warm.primeIsland(true,true);await warm.prepare();
 assert.equal(batches,2);assert.equal(beforeSecond,1);
 assert.equal(programs.length,70);assert.equal(linked.size,70);assert.equal(reflected.size,70);
});

test('a stalled parallel queue reflects ready work while unrelated shaders compile',async()=>{
 const scene=new Scene(),camera=new PerspectiveCamera();
 scene.add(...Array.from({length:64},()=>new Mesh()));
 const programs:{program:{id:number};getUniforms():void}[]=[];
 const reflected=new Set<number>();let waits=0;
 const gl={LINK_STATUS:2,getExtension:()=>({COMPLETION_STATUS_KHR:1}),isContextLost:()=>false,flush(){},
  getProgramParameter({id}:{id:number},key:number){
   if(key===1&&id>=8&&reflected.size<2){
    if(++waits>64)throw Error('idle turn never reflected a ready program');
    return false;
   }
   return true;
  }};
 const renderer={shadowMap:{enabled:true},info:{programs},getContext:()=>gl,compile(batch:Group){
  batch.traverse(()=>{
   const id=programs.length;
   programs.push({program:{id},getUniforms(){reflected.add(id);}});
  });
 }};
 const warm=new SceneWarmup(renderer as unknown as ConstructorParameters<typeof SceneWarmup>[0],scene,camera,()=>{},async()=>{});
 await warm.primeIsland(true,true);await warm.prepare();
 assert.ok(waits>0);assert.equal(reflected.size,64);
});

for(const failure of ['link','reflect','identity'] as const)test('parallel tablet work still rejects a '+failure+' failure',async()=>{
 const scene=new Scene(),camera=new PerspectiveCamera();scene.add(...Array.from({length:65},()=>new Mesh()));
 const programs:{program:{id:number};getUniforms():void}[]=[];
 let batches=0;
 const gl={LINK_STATUS:2,getExtension:()=>({COMPLETION_STATUS_KHR:1}),isContextLost:()=>false,flush(){},
  getProgramInfoLog:()=>'rejected deferred shader',
  getProgramParameter({id}:{id:number},key:number){return !(key===2&&id===4&&failure==='link');}};
 const renderer={shadowMap:{enabled:true},info:{programs},getContext:()=>gl,compile(batch:Group){
  if(++batches===2&&failure==='identity')programs[4].program={id:4};
  batch.traverse(()=>{
   const id=programs.length;
   programs.push({program:{id},getUniforms(){
    if(id===4&&failure==='reflect')throw Error('rejected deferred reflection');
   }});
  });
 }};
 const warm=new SceneWarmup(renderer as unknown as ConstructorParameters<typeof SceneWarmup>[0],scene,camera,()=>{},async()=>{});
 await warm.primeIsland(true,true);
 await assert.rejects(warm.prepare(),failure==='link'?/rejected deferred shader/:failure==='reflect'?/rejected deferred reflection/:/changed|replaced|identity/i);
 assert.equal(batches,failure==='link'?1:2);
});

for(const mode of ['rotating','no-extension','slow','link','lost','timeout'] as const)test('station prelink checks all programs while polling bounded subsets, '+mode,async t=>{
 const scene=new Scene(),camera=new PerspectiveCamera(),objects=Array.from({length:97},()=>new Group());
 const programs:{program:number;getUniforms:()=>void}[]=[],selected:unknown[]=[],poll:number[]=[],link:number[]=[],reflection:number[]=[];
 let lost=false,now=0,flushes=0;
 const cycles=new Map<number,number>(),byTurn:number[][]=[[]];
 const originalTimer=globalThis.setTimeout;
 t.mock.method(globalThis,'setTimeout',((fn:()=>void,delay:number)=>{
  if(delay>0)byTurn.push([]);
  return originalTimer(fn,0);
 }) as typeof setTimeout);
 t.mock.method(performance,'now',()=>now);
 const gl={getExtension:()=>mode==='no-extension'?null:{COMPLETION_STATUS_KHR:1},LINK_STATUS:2,isContextLost:()=>lost,
  flush(){flushes++;},
  getProgramParameter(handle:number,key:number){
   if(key===2){link.push(handle);return mode!=='link'||handle!==3;}
   poll.push(handle);const attempt=1+(cycles.get(handle)??0);cycles.set(handle,attempt);
   if(mode==='lost')lost=true;
   if(mode==='timeout')now=45001;
   const done=mode==='slow'&&handle===1?attempt>10:attempt>1;
   if(!done)byTurn.at(-1)!.push(handle);
   return done;
  },getProgramInfoLog:()=> 'failed shader'};
 const renderer={getContext:()=>gl,info:{programs},compile(root:Group,view:unknown,world:unknown){
  assert.equal(view,camera);assert.equal(world,scene);
  root.traverse(x=>selected.push(x));
  if(!programs.length)for(let i=0;i<14;i++)programs.push({program:i+1,getUniforms:()=>{reflection.push(i+1);}});
 }};
 const run=()=>warmTrafficPrograms(renderer as unknown as import('three').WebGLRenderer,objects,camera,scene,true);
 if(mode==='timeout'){await assert.rejects(run(),/tablet shader submission/);assert.deepEqual(reflection,[]);return;}
 if(mode==='lost'){await assert.rejects(run(),/context lost/i);assert.deepEqual(reflection,[]);return;}
 if(mode==='link'){await assert.rejects(run(),/failed to link/);assert(!reflection.includes(3));return;}
 await run();
 const expected=programs.map(x=>x.program);
 assert.deepEqual(selected,objects);assert(flushes>=3);
 assert.deepEqual([...new Set(link)].sort((a,b)=>a-b),expected);
 assert.deepEqual([...reflection].sort((a,b)=>a-b),expected);
 if(mode==='no-extension')assert.deepEqual(poll,[]);
 else{
  assert.deepEqual(poll.slice(0,14),expected);
  assert(byTurn.every(xs=>xs.length<=8));
  if(mode==='slow')assert((cycles.get(1)??0)>10);
 }
});

for(const parallel of [true,false])for(const perBatch of [10,21])test('station exact inventory, parallel '+parallel+' and batch links '+perBatch,async()=>{
 const inputs=Array.from({length:145},()=>new Group());
 const programs:{program:number;getUniforms:()=>void}[]=[],calls:number[]=[],reflection:number[]=[],links:number[]=[],seen:unknown[]=[];
 let groups=0,flushes=0;
 const gl={getExtension:()=>parallel?{COMPLETION_STATUS_KHR:19}:null,LINK_STATUS:20,isContextLost:()=>false,
  flush(){flushes++;},getProgramParameter(id:number,key:number){
   calls.push(groups);if(key===20)links.push(id);return true;
  }};
 const renderer={info:{programs},getContext:()=>gl,compile(root:Group){
  groups++;root.traverse(o=>seen.push(o));
  if(groups<=3)for(let i=0;i<perBatch;i++){
   const id=programs.length+1;programs.push({program:id,getUniforms(){reflection.push(id);}});
  }
 }};
 await warmTrafficPrograms(renderer as unknown as import('three').WebGLRenderer,inputs,new PerspectiveCamera(),new Scene(),true);
 assert.deepEqual(seen,inputs);assert.equal(groups,4);assert.equal(flushes,5);
 assert.equal(calls[0],!parallel?1:perBatch===10?4:2);
 const all=programs.map(x=>x.program);
 assert.deepEqual(reflection,all);assert.deepEqual([...new Set(links)].sort((a,b)=>a-b),all);
});

for(const mode of ['ready','changed','expired','lost','link','reflection'] as const)test('station uses the final KHR wait for completed variants only, '+mode,async t=>{
 const objects=Array.from({length:97},()=>new Group()),programs:{program:number;getUniforms:()=>void}[]=[];
 let now=0,groups=0,lost=false,released=false,early=0;
 const linked:number[]=[],reflected:number[]=[];
 t.mock.method(performance,'now',()=>now);
 const timer=globalThis.setTimeout;
 t.mock.method(globalThis,'setTimeout',((fn:()=>void,delay:number)=>{
  if(delay>0)released=true;
  return timer(fn,0);
 }) as typeof setTimeout);
 const gl={getExtension:()=>({COMPLETION_STATUS_KHR:1}),LINK_STATUS:2,isContextLost:()=>lost,flush(){},
  getProgramParameter(id:number,key:number){
   if(key===1)return id<=4||released;
   assert(id<=4||released);linked.push(id);
   return mode!=='link'||id!==1;
  }};
 const renderer={info:{programs},getContext:()=>gl,compile(){
  if(++groups!==1)return;
  for(let id=1;id<=16;id++)programs.push({program:id,getUniforms(){
   assert.equal(groups,3);assert(linked.includes(id));reflected.push(id);
   if(!released)early++;
   if(mode==='changed')this.getUniforms=()=>{};
   if(mode==='expired')now=45000;
   if(mode==='lost')lost=true;
   if(mode==='reflection')throw Error('reflection rejected');
  }});
 }};
 const run=()=>warmTrafficPrograms(renderer as unknown as import('three').WebGLRenderer,objects,new PerspectiveCamera(),new Scene(),true);
 if(mode==='ready'){
  await run();assert.equal(early,4);
  assert.deepEqual(linked,programs.map(p=>p.program));
  assert.deepEqual(reflected,linked);
 }else{
  await assert.rejects(run(),mode==='changed'?/changed/:mode==='expired'?/tablet shader submission/:mode==='lost'?/context lost/i:mode==='link'?/failed to link/:/reflection rejected/);
  assert.equal(released,false);
  assert.deepEqual(reflected,mode==='link'?[]:[1]);
 }
});

for(const trial of ['tail','misses','bad-link','lost','deadline'] as const)test('joined lighting inspects the first outstanding rotation before backing off, '+trial,async t=>{
 const scene=new Scene(),camera=new PerspectiveCamera();
 scene.add(...Array.from({length:70},()=>new Mesh()));
 type Handle={id:number};
 const programs:{program:Handle;getUniforms():void}[]=[],links=new Set<number>(),reflections=new Set<number>();
 const turns:number[][]=[[]],sleeps:number[]=[];
 let batches=0,clock=0,lost=false,probes=0;
 t.mock.method(performance,'now',()=>clock);
 const timer=globalThis.setTimeout;
 t.mock.method(globalThis,'setTimeout',((fn:()=>void,ms:number)=>{
  if(ms>=45000)return timer(fn,ms);
  if(ms===12)sleeps.push(probes);
  turns.push([]);clock+=ms;
  return timer(fn,0);
 }) as typeof setTimeout);
 const gl={getExtension:()=>({COMPLETION_STATUS_KHR:1}),LINK_STATUS:2,flush(){},isContextLost:()=>lost,
  getProgramInfoLog:()=>'failed late lighting shader',
  getProgramParameter({id}:Handle,key:number){
   if(key===2){links.add(id);return !(trial==='bad-link'&&id===24);}
   if(batches===1){
    probes++;turns.at(-1)!.push(id);
    if(trial==='lost'&&id===10)lost=true;
    if(trial==='deadline'&&id===10)clock=45000;
    if(trial==='misses')return sleeps.length>0;
    return id>=24;
   }
   return true;
  }};
 const renderer={info:{programs},getContext:()=>gl,shadowMap:{enabled:true},compile(batch:Group){
  batches++;
  batch.traverse(()=>{
   const id=programs.length;
   programs.push({program:{id},getUniforms(){assert.ok(links.has(id));assert.ok(!reflections.has(id));reflections.add(id);}});
  });
 }};
 const warm=new SceneWarmup(renderer as unknown as ConstructorParameters<typeof SceneWarmup>[0],scene,camera,()=>{},async()=>{});
 await warm.primeIsland(true,true);
 if(trial==='lost'||trial==='deadline'||trial==='bad-link'){
  await assert.rejects(warm.prepare(),trial==='lost'?/lost/i:trial==='deadline'?/too long/i:/failed late lighting shader/);
  assert.equal(batches,1);
 }else{
  await warm.prepare();assert.equal(batches,2);
  assert.equal(links.size,70);assert.equal(reflections.size,70);
 }
 assert.ok(turns.every(turn=>turn.length<=8));
 if(trial==='misses')assert.deepEqual(sleeps,[64]);
 else assert.deepEqual(sleeps,[]);
});

for(const mode of ['linked','bad link','throw','custom handler','already disabled','desktop','sync'] as const)
test('tablet first use only elides redundant logs on an explicitly linked program, '+mode,async()=>{
 const scene=new Scene(),camera=new PerspectiveCamera();scene.add(new Mesh());
 let links=0,reflections=0,infoLogs=0,failing=mode==='throw'||mode==='bad link';
 const handler=mode==='custom handler'?()=>{}:null;
 const debug={checkShaderErrors:mode!=='already disabled',onShaderError:handler};
 const before={...debug},seen:boolean[]=[];
 const gl={LINK_STATUS:2,getExtension:()=>mode==='sync'?null:{COMPLETION_STATUS_KHR:1},isContextLost:()=>false,
  flush(){},getProgramInfoLog(){infoLogs++;return 'bad island shader';},
  getProgramParameter(_:object,key:number){if(key===2){links++;return mode!=='bad link'||!failing;}return true;}};
 const programs:{program:object;getUniforms():void}[]=[];
 const renderer={debug,info:{programs},getContext:()=>gl,shadowMap:{enabled:true},compile(){
  assert.deepEqual(debug,before);
  if(!programs.length)programs.push({program:{},getUniforms(){
   assert.ok(links>0);reflections++;seen.push(debug.checkShaderErrors);
   if(failing)throw Error('reflection failed');
  }});
 }};
 const warm=new SceneWarmup(renderer as unknown as ConstructorParameters<typeof SceneWarmup>[0],scene,camera,()=>{},async()=>{});
 if(mode!=='desktop')await warm.primeIsland(true,true);
 if(failing){
  await assert.rejects(warm.prepare(),mode==='bad link'?/bad island shader/:/reflection failed/);
  assert.deepEqual(debug,before);assert.equal(reflections,mode==='throw'?1:0);
  failing=false;
 }
 await warm.prepare();assert.deepEqual(debug,before);
 assert.equal(infoLogs,mode==='bad link'?1:0);
 assert.equal(reflections,mode==='throw'?2:1);
 assert.ok(links>=reflections);
 assert.deepEqual(seen,Array(reflections).fill(['custom handler','desktop','sync'].includes(mode)));
});

for(const mode of ['ready','custom','disabled','sync','desktop','small','link','early failure','late failure','lost'] as const)
test('station diagnostics are scoped to confirmed tablet batch links, '+mode,async t=>{
 const debug={checkShaderErrors:mode!=='disabled',onShaderError:mode==='custom'?()=>{}:null};
 const initial={...debug},linked=new Set<number>(),seen=new Map<number,boolean>();
 const programs:{program:number;getUniforms:()=>void}[]=[];
 let groups=0,released=mode==='desktop'||mode==='small'||mode==='sync',lost=false;
 const timer=globalThis.setTimeout;
 t.mock.method(globalThis,'setTimeout',((fn:()=>void,delay:number)=>{
  assert.deepEqual(debug,initial);
  if(delay>0)released=true;
  return timer(fn,0);
 }) as typeof setTimeout);
 const add=(id:number)=>programs.push({program:id,getUniforms(){
  assert.ok(linked.has(id));assert.equal(seen.has(id),false);seen.set(id,debug.checkShaderErrors);
  if(mode==='ready'&&id===1)assert.equal(released,false);
  if(mode==='lost'&&id===1)lost=true;
  if(mode==='early failure'&&id===1||mode==='late failure'&&id===16)throw Error('reflection rejected');
 }});
 add(100); // Existing wrapper is not part of the staged batch.
 const gl={getExtension:()=>mode==='sync'?null:{COMPLETION_STATUS_KHR:1},LINK_STATUS:2,isContextLost:()=>lost,flush(){},
  getProgramParameter(id:number,key:number){
   assert.deepEqual(debug,initial);
   if(key===1)return id<=4||released;
   assert.ok(id<=4||released);linked.add(id);
   return mode!=='link'||id!==16;
  }};
 const renderer={debug,info:{programs},getContext:()=>gl,compile(){
  if(++groups===1)for(let id=1;id<=16;id++)add(id);
 }};
 const meshes=Array.from({length:mode==='small'?12:97},()=>new Group());
 const run=()=>warmTrafficPrograms(renderer as unknown as import('three').WebGLRenderer,meshes,new PerspectiveCamera(),new Scene(),mode!=='desktop');
 if(mode==='link'||mode==='early failure'||mode==='late failure'||mode==='lost'){
  await assert.rejects(run(),mode==='link'?/failed to link/:mode==='lost'?/context lost/i:/reflection rejected/);
  if(mode==='link')assert.equal(seen.has(16),false);
 }else{
  await run();assert.equal(seen.size,17);assert.equal(linked.size,17);
 }
 assert.deepEqual(debug,initial);
 for(const [id,enabled] of seen){
  const eligible=id!==100&&!['desktop','small','sync','custom'].includes(mode);
  assert.equal(enabled,eligible?false:initial.checkShaderErrors);
 }
});

for(const mode of ['warm','new program','slow','deadline','desktop','missing extension'] as const)
test('tablet lighting groups only cheap batches and still visits every drawable in order, '+mode,async t=>{
 const scene=new Scene(),camera=new PerspectiveCamera();
 const meshes=Array.from({length:576},()=>new Mesh());
 scene.add(...meshes);
 const programs:{program:object;getUniforms:()=>void}[]=[],seen:Object3D[]=[],sizes:number[]=[];
 let clock=0,reflections=0;
 t.mock.method(performance,'now',()=>clock);
 const gl={LINK_STATUS:2,getExtension:()=>mode==='missing extension'?null:{COMPLETION_STATUS_KHR:1},
  isContextLost:()=>false,flush(){},getProgramParameter:()=>true};
 const renderer={info:{programs},getContext:()=>gl,shadowMap:{enabled:true},
  compile(root:Group,view:PerspectiveCamera,target:Scene){
   assert.equal(view,camera);assert.equal(target,scene);
   const before=seen.length;
   root.traverse(mesh=>{
    seen.push(mesh);
    if(mode==='new program'&&seen.length===65)programs.push({program:{},getUniforms(){reflections++;}});
    if(mode==='slow'&&seen.length===65)clock=8;
    if(mode==='deadline'&&seen.length===65)clock=45000;
   });
   sizes.push(seen.length-before);
  }};
 const warm=new SceneWarmup(renderer as unknown as ConstructorParameters<typeof SceneWarmup>[0],scene,camera,()=>{},async()=>{});
 if(mode!=='desktop')await warm.primeIsland(true,true);
 if(mode==='deadline'){
  await assert.rejects(warm.prepare(),/too long/);
  assert.equal(seen.length,128);
  return;
 }
 await warm.prepare();
 assert.deepEqual(seen,meshes);
 if(mode==='desktop'||mode==='missing extension')assert.deepEqual(sizes,Array(9).fill(64));
 else if(mode==='warm')assert.deepEqual(sizes,[256,256,64]);
 else assert.deepEqual(sizes,[128,256,192]);
 assert.equal(reflections,mode==='new program'?1:0);
});
