import test from 'node:test';import assert from 'node:assert/strict';
import {Group,Mesh,InstancedMesh,MeshStandardMaterial,BoxGeometry,Texture,ShaderMaterial,Scene,PerspectiveCamera,DirectionalLight} from 'three';
import {startupPool,startupResource,warmTextureList,warmObjectTextures,ReflectionStartupGate} from './startupWork.ts';
import {preloadIslandAssets} from './islandPreload.ts';
import {StartupTelemetry} from './startupTelemetry.ts';import {SceneWarmup} from './sceneWarmup.ts';
const sleep=(n:number)=>new Promise<void>(r=>setTimeout(r,n));
const texture=()=>{const t=new Texture({width:2,height:2});return t;};
test('surface requests yield to playback, stay bounded and stop on skip',t=>{
 const images:{src:string;crossOrigin:string;fetchPriority:string;onload:()=>void;onerror:()=>void}[]=[];
 const page={hidden:false};
 for(const key of ['Image','document']){
  const old=Object.getOwnPropertyDescriptor(globalThis,key);
  t.after(()=>{if(old)Object.defineProperty(globalThis,key,old);else Reflect.deleteProperty(globalThis,key);});
 }
 Object.assign(globalThis,{document:page,Image:class {
  src='';crossOrigin='';fetchPriority='';onload=()=>{};onerror=()=>{};
  constructor(){images.push(this);}
 }});
 let end=5;
 const film=Object.assign(new EventTarget(),{currentTime:2,paused:false,readyState:4,
  buffered:{length:1,start:()=>0,end:()=>end}});
 const tick=()=>film.dispatchEvent(new Event('timeupdate'));
 preloadIslandAssets(null)();
 const stop=preloadIslandAssets(film as unknown as HTMLVideoElement);
 assert.equal(images.length,0);
 end=12;tick();tick();assert.equal(images.length,2);
 assert.equal(images[0].fetchPriority,'low');assert.equal(images[0].crossOrigin,'anonymous');
 film.paused=true;images[0].onload();assert.equal(images.length,2);
 film.paused=false;page.hidden=true;tick();assert.equal(images.length,2);
 page.hidden=false;tick();assert.equal(images.length,3);
 images[1].onerror();assert.equal(images.length,4);
 assert.equal(new Set(images.map(img=>img.src)).size,4);
 stop();tick();images[2].onload();images[3].onerror();assert.equal(images.length,4);
});
test('asset pool caps concurrency at three pairs and preserves order',async()=>{let active=0,peak=0;const out=await startupPool(Array.from({length:28},(_,i)=>i),3,async n=>{active++;peak=Math.max(peak,active);await sleep(1);active--;return n*2;});assert.equal(peak,3);assert.deepEqual(out,Array.from({length:28},(_,i)=>i*2));});
test('pool stops dispatch on first failure and waits for issued operations',async()=>{let started=0,done=0;await assert.rejects(startupPool([0,1,2,3,4,5],2,async n=>{started++;if(n===0)throw Error('load failed');await sleep(5);done++;return n;}),/load failed/);assert(started<=2);assert.equal(done,1);});
test('pool rejects invalid limits and pre-cancel without starting work',async()=>{let calls=0;const c=new AbortController();c.abort();await assert.rejects(startupPool([1],3,async()=>{calls++;},c.signal));assert.equal(calls,0);await assert.rejects(startupPool([1],0,async()=>1));});
test('resource deadline disposes late completion instead of publishing stale data',async()=>{
 let dispose=0,complete!:(value:number)=>void;
 const pending=new Promise<number>(resolve=>{complete=resolve;});
 await assert.rejects(startupResource(pending,5,'texture',()=>dispose++),/deadline/);
 // Resolve only after the deadline has fired; host load cannot reverse two timers.
 assert.equal(dispose,0);complete(1);await Promise.resolve();assert.equal(dispose,1);
});
test('cancelled resource disposes late data and settles promptly',async()=>{let disposal=0;const c=new AbortController();const p=startupResource(sleep(15).then(()=>1),100,'test',()=>disposal++,c.signal);c.abort(new Error('closed'));await assert.rejects(p,/closed/);await sleep(20);assert.equal(disposal,1);});
test('successful resource belongs to caller and is not later disposed by timeout',async()=>{let disposal=0;assert.equal(await startupResource(Promise.resolve(4),10,'test',()=>disposal++),4);await sleep(15);assert.equal(disposal,0);});
test('texture warmup deduplicates references and yields every two fast submissions',async t=>{
 t.mock.method(performance,'now',()=>0);
 const textures=Array.from({length:5},texture);
 const uploads:Texture[]=[],yieldAfter:number[]=[];
 const renderer={initTexture:(value:Texture)=>{uploads.push(value);}};
 const count=await warmTextureList(renderer,[...textures,textures[0]],undefined,async()=>{yieldAfter.push(uploads.length);});
 assert.equal(count,5);
 assert.deepEqual(uploads,textures);
 assert.deepEqual(yieldAfter,[2,4]);
});
test('a texture upload reaching four milliseconds yields before the next submission',async t=>{
 let now=0,uploads=0;
 t.mock.method(performance,'now',()=>now);
 const yieldAfter:number[]=[];
 const renderer={initTexture(){
  uploads++;
  now+=uploads===1?4:1;
 }};
 const count=await warmTextureList(renderer,Array.from({length:5},texture),undefined,async()=>{yieldAfter.push(uploads);});
 assert.equal(count,5);
 assert.deepEqual(yieldAfter,[1,3,5]);
});
test('unchanged textures never upload again; modified versions do',async()=>{const t=texture();let count=0;const r={initTexture:()=>{count++;}};await warmTextureList(r,[t]);await warmTextureList(r,[t]);assert.equal(count,1);t.needsUpdate=true;await warmTextureList(r,[t]);assert.equal(count,2);});
test('texture ownership is renderer-specific',async()=>{const t=texture();let count=0;await warmTextureList({initTexture:()=>{count++;}},[t]);await warmTextureList({initTexture:()=>{count++;}},[t]);assert.equal(count,2);});
test('framebuffer textures and images not ready yet are not forced into uploads',async()=>{const t=texture();t.isRenderTargetTexture=true;let count=0;await warmTextureList({initTexture:()=>{count++;}},[t,new Texture()]);assert.equal(count,0);});
test('aborted uploads stop before the next resource and can retry cached work safely',async t=>{
 t.mock.method(performance,'now',()=>0);
 const c=new AbortController(),ts=[texture(),texture(),texture()];
 let count=0;
 const r={initTexture:()=>{count++;}};
 await assert.rejects(warmTextureList(r,ts,c.signal,async()=>c.abort()));
 assert.equal(count,2);
 await warmTextureList(r,ts);
 assert.equal(count,3);
});
test('material and shader uniform textures are collected without drawing or mutating visibility',async()=>{const t=texture(),u=texture(),root=new Group();root.visible=false;root.add(new Mesh(new BoxGeometry(),new MeshStandardMaterial({map:t,roughnessMap:t})),new Mesh(new BoxGeometry(),new ShaderMaterial({uniforms:{a:{value:u},b:{value:[u,t]}}})));let count=0;await warmObjectTextures({initTexture:()=>{count++;}},root);assert.equal(count,2);assert.equal(root.visible,false);});
test('covered tablet views compile the scene without forcing hidden uploads or claiming full preparation',async()=>{
 const scene=new Scene(),geometry=new BoxGeometry(),[visibleMap,hiddenMap,uniformMap]=[texture(),texture(),texture()];
 const visible=new Mesh(geometry,new MeshStandardMaterial({map:visibleMap}));
 const hidden=new Group(),submerged=new Mesh(geometry,new MeshStandardMaterial({map:hiddenMap}));
 const shader=new Mesh(geometry,new ShaderMaterial({uniforms:{detail:{value:uniformMap}}}));
 hidden.visible=false;hidden.add(submerged,shader);scene.add(visible,hidden);
 const sent:Texture[]=[];let compiles=0;
 const renderer={initTexture:(map:Texture)=>{sent.push(map);},compileAsync:async()=>{compiles++;return scene;}};
 const warm=new SceneWarmup(renderer,scene,new PerspectiveCamera(),()=>{},async()=>{});
 await warm.prepare(undefined,undefined,undefined,undefined,true,'covered-draws');
 assert.ok(compiles>0);assert.deepEqual(sent,[]);
 assert.equal(visible.material.map,visibleMap);assert.equal(submerged.material.map,hiddenMap);
 assert.equal(shader.material.uniforms.detail.value,uniformMap);assert.equal(hidden.visible,false);
 // Explicit vehicle and water preparations retain their full upload policy,
 // even on the same graphics lifetime as the covered land pass.
 await warm.prepare(hidden,undefined,undefined,undefined,true,'covered-draws');
 assert.deepEqual(sent,[hiddenMap,uniformMap]);assert.equal(hidden.visible,false);
 await warm.prepare();
 assert.deepEqual(sent,[hiddenMap,uniformMap,visibleMap]);
});
test('land warmup can defer only nominated empty hidden pools until a full water warmup',async()=>{
 const scene=new Scene(),maps=Array.from({length:5},texture),geometry=new BoxGeometry();
 const pools=maps.map(map=>new InstancedMesh(geometry,new MeshStandardMaterial({map}),1));
 for(const pool of pools){pool.visible=false;pool.count=0;scene.add(pool);}
 pools[1].visible=true;pools[2].count=1;
 scene.add(new Mesh(geometry,pools[3].material));
 const sent=new Set<Texture>();
 const renderer={initTexture:(map:Texture)=>{sent.add(map);},compileAsync:async()=>scene};
 const warm=()=>new SceneWarmup(renderer,scene,new PerspectiveCamera(),()=>{},async()=>{});
 await warm().prepare(undefined,undefined,new Set(pools.slice(0,4)));
 // Map 3 is requested by the shared owner after pool 4.
 const first=[maps[1],maps[2],maps[4],maps[3]];
 assert.deepEqual([...sent],first);
 assert.equal(pools[0].material.map,maps[0]);assert.equal(pools[0].visible,false);
 await warm().prepare();
 assert.deepEqual([...sent],[...first,maps[0]]);
});
test('land startup warms visible copies, then water launch uploads hidden creature and canyon maps once',async()=>{
 const scene=new Scene(),hidden=new Group(),geometry=new BoxGeometry();
 const textures=Array.from({length:4},texture);
 const [skin,stone,shared,ordinary]=textures.map(map=>new MeshStandardMaterial({map}));
 hidden.visible=false;
 hidden.add(new Mesh(geometry,skin),new Mesh(geometry,shared));
 const canyon=new Mesh(geometry,stone);canyon.visible=false;
 const unrelated=new Mesh(geometry,ordinary);unrelated.visible=false;
 scene.add(hidden,canyon,unrelated,new Mesh(geometry,shared));
 const sent:Texture[]=[];
 const renderer={initTexture:(texture:Texture)=>{sent.push(texture);},compileAsync:async()=>scene};
 const warm=()=>new SceneWarmup(renderer,scene,new PerspectiveCamera(),()=>{},async()=>{});
 await warm().prepare(undefined,undefined,undefined,new Set([skin,stone,shared]));
 assert.deepEqual(sent,[textures[3],textures[2]]);
 assert.equal(skin.map,textures[0]);assert.equal(stone.map,textures[1]);
 await warmObjectTextures(renderer,hidden);
 await warmTextureList(renderer,[textures[1]]);
 await warm().prepare();
 assert.deepEqual(sent,[textures[3],textures[2],textures[0],textures[1]]);
 assert.equal(hidden.visible,false);assert.equal(canyon.visible,false);
});
test('upload failure is not marked cached and surfaces for honest retry',async()=>{const t=texture();let fail=true,count=0;const r={initTexture:()=>{count++;if(fail)throw Error('GPU refused');}};await assert.rejects(warmTextureList(r,[t]),/GPU refused/);fail=false;await warmTextureList(r,[t]);assert.equal(count,2);});
test('scene preparation submits textures before shader variants and clears busy after failure',async()=>{const scene=new Scene(),sun=new DirectionalLight();scene.add(sun);scene.add(new Mesh(new BoxGeometry(),new MeshStandardMaterial({map:texture()})));const events:string[]=[],busy:boolean[]=[];const r={initTexture:()=>{events.push('upload');},compileAsync:async()=>{events.push('compile');return scene;}};await new SceneWarmup(r,scene,new PerspectiveCamera(),v=>busy.push(v),async()=>{}).prepare();assert.equal(events[0],'upload');assert.deepEqual(busy,[true,false]);});
test('reflection captures are prohibited throughout the initial 30 seconds even on fast frames',()=>{const g=new ReflectionStartupGate();g.protect(1000);for(let i=0;i<120;i++)g.observe(16,true);assert.equal(g.allowed(30999),false);assert.equal(g.allowed(31000),true);});
test('slow frames and pause invalidate the capture stability streak',()=>{const g=new ReflectionStartupGate();for(let i=0;i<30;i++)g.observe(33,true);assert(g.allowed(50000));g.observe(250,true);assert.equal(g.allowed(50000),false);for(let i=0;i<30;i++)g.observe(16,true);g.observe(16,false);assert.equal(g.allowed(50000),false);});
test('recovery/session transition renews protected window without making time go backwards',()=>{const g=new ReflectionStartupGate();g.protect(50000);g.protect(1000);for(let i=0;i<30;i++)g.observe(16,true);assert.equal(g.allowed(79999),false);assert(g.allowed(80000));});
test('telemetry records first-30-second bands and excludes pause interval from frame samples',()=>{let t=0;const p=new StartupTelemetry(()=>t);t=10;p.stage('assets');t=100;p.begin('solo');p.sample(2,10,3,4,5,true);t=116;p.sample(2,11,3,4,5,true);t=10000;p.sample(2,11,3,4,5,false);t=15000;p.sample(2,11,3,4,5,true);t=15016;p.sample(2,11,3,4,5,true);const s=p.snapshot();assert.equal(s.windows[0].medianMs,16);assert.equal(s.windows[1].frames,1);assert.equal(s.windows[1].worstMs,16);assert(s.phases.some(x=>x.name==='assets'&&x.ms===90));p.dispose();});
test('switching to co-op starts a separate window rather than mixing with solo metrics',()=>{let t=0;const p=new StartupTelemetry(()=>t);p.begin('solo');p.sample(1,100,0,0,0,true);t=16;p.sample(1,100,0,0,0,true);p.begin('coop');assert.equal(p.snapshot().windows[0].frames,0);assert.equal(p.snapshot().mode,'coop');p.dispose();});

test('disposed texture uploads renew and context restoration invalidates only the affected renderer',async()=>{
 const canvas=new EventTarget() as HTMLCanvasElement,t=texture();let count=0,otherCount=0,lost=false;
 const r={domElement:canvas,getContext:()=>({isContextLost:()=>lost}),initTexture:()=>{count++;}},other={initTexture:()=>{otherCount++;}};
 await warmTextureList(r,[t]);await warmTextureList(other,[t]);await warmTextureList(r,[t]);assert.equal(count,1);
 t.dispose();await warmTextureList(r,[t]);await warmTextureList(other,[t]);assert.equal(count,2);assert.equal(otherCount,2);
 lost=true;canvas.dispatchEvent(new Event('webglcontextlost'));await assert.rejects(warmTextureList(r,[t]),/context lost/);
 lost=false;canvas.dispatchEvent(new Event('webglcontextrestored'));await warmTextureList(r,[t]);await warmTextureList(other,[t]);assert.equal(count,3);assert.equal(otherCount,2);
});
test('a context loss during a texture submission does not create a stale upload receipt',async()=>{
 const canvas=new EventTarget() as HTMLCanvasElement,t=texture();let count=0,lost=false;
 const r={domElement:canvas,getContext:()=>({isContextLost:()=>lost}),initTexture:()=>{count++;if(count===1){lost=true;canvas.dispatchEvent(new Event('webglcontextlost'));}}};
 await assert.rejects(warmTextureList(r,[t]),/context lost/);lost=false;canvas.dispatchEvent(new Event('webglcontextrestored'));
 await warmTextureList(r,[t]);assert.equal(count,2);
});
