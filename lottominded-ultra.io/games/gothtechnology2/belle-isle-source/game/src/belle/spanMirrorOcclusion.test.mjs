import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {spanMirror,prelinkSpanMirror} from './spanMirror.mjs';
import {addMacArthurSpandrels} from './macArthurSpandrels.ts';
import {finishMacArthurConcrete} from './macArthurSurface.ts';
import {finishMacArthurRailings} from './macArthurRailFinish.ts';
import {cullMacArthurSpans} from './macArthurSpanCulling.ts';
import {WorldAtmosphere} from './worldAtmosphere.ts';
import {installWorldWeather} from './worldWeather.ts';
import {loadRealisticMaterials,applyRealisticMaterials} from './realisticMaterials.ts';
import {applyPhotoReferenceSurfaces} from './photoReferenceSurfaces.ts';
import {setUltraSurfaceQuality} from './ultraSurfacePolicy.ts';

const {bridge:axis}=JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url)));
const [x,z]=axis.a,u=(axis.b[0]-x)/axis.length,v=(axis.b[1]-z)/axis.length;
const limestone='MacArthur_Higgsfield_•_warm_limestone';
const spandrel='MacArthur outer spandrel arches and cutwaters';
const upper=['MacArthur_MacArthur_galvanized_crash_barrier','MacArthur_MacArthur_sidewalk_expansion_joints',
 'MacArthur_Painted_steel_glazing_bars','MacArthur_Patinated_bronze'].sort();
const names=[limestone,spandrel,...upper].sort();
const sources=new T.Group();
test.before(async()=>{
 // Keep actual GLB data and the real shader decorators. No network, canvas or GPU.
 const loader=new GLTFLoader();
 loader.register(()=>({name:'structural-image-skip',loadTexture:()=>Promise.resolve(new T.Texture())}));
 const bytes=readFileSync(new URL('../../public/belle/landmarks.glb',import.meta.url));
 const {scene}=await loader.parseAsync(Uint8Array.from(bytes).buffer,'');
 scene.updateMatrixWorld(true);
 scene.traverse(o=>{
  if(!o.isMesh||!names.includes(o.name))return;
  assert.ok(o.matrixWorld.equals(new T.Matrix4()));
  sources.add(o.clone(false));
 });
 assert.equal(sources.children.length,5);
});

async function fixture(ultra,{prime=true,alterSource,subpixelBits=8}={}){
 const world=new T.Scene(),bridge=new T.Group(),sun=new T.Vector3(.1,.8,.3);
 const source=new T.PerspectiveCamera(60,1.6,.08,22000);
 const boot=new AbortController(),epoch=new AbortController();
 const gl={SUBPIXEL_BITS:0x0d50,DEPTH_BITS:0x0d56,RENDERER:0x1f01,
  getParameter(key){if(key===this.SUBPIXEL_BITS&&subpixelBits===null)throw Error('capability unavailable');if(key===this.SUBPIXEL_BITS)return subpixelBits;if(key===this.DEPTH_BITS)return 24;if(key===this.RENDERER)return 'ANGLE Metal Renderer: Apple';},
  isContextLost:()=>false,getExtension:()=>null};
 let target=null,staged,privateScene,edit,expect,fail,skipAfter,renders=0;
 const original=new Map();
 const meshes=()=>privateScene.children.filter(o=>o.isMesh);
 const name=o=>original.get(o.material);
 const hidden=()=>meshes().filter(o=>!o.visible).map(name).sort();
 const renderer={
  xr:{enabled:true,isPresenting:false},shadowMap:{autoUpdate:false,needsUpdate:true,enabled:true,type:T.PCFShadowMap},
  domElement:new EventTarget(),getContext:()=>gl,outputColorSpace:T.SRGBColorSpace,toneMapping:T.ACESFilmicToneMapping,
  capabilities:{precision:'highp',maxTextureSize:4096,getMaxAnisotropy:()=>8,logarithmicDepthBuffer:false,reversedDepthBuffer:false},
  state:{buffers:{depth:{setMask(){},getReversed:()=>false}}},initTexture(){},
  getRenderTarget:()=>target,setRenderTarget(t){target=t;},getClearAlpha:()=>1,setClearAlpha(){},
  getActiveCubeFace:()=>0,getActiveMipmapLevel:()=>0,getScissorTest:()=>false,
  getCurrentViewport:out=>out.copy(target.viewport),getPixelRatio:()=>1,
  clippingPlanes:[],localClippingEnabled:false,sortObjects:true,autoClear:true,
  autoClearDepth:true,autoClearColor:true,autoClearStencil:true,renderBufferDirect(){},
  compile(batch,camera,scene){
   assert.equal(camera,source);assert.notEqual(scene,world);
   assert.equal(batch.children.length,6);assert.ok(batch.children.every(o=>o.visible));
   assert.equal(staged,undefined);staged=target;
  },
  render(scene,camera){
   renders++;privateScene=scene;
   assert.notEqual(scene,world);assert.notEqual(camera,source);
   assert.equal(target.texture,world.userData.bridgeReflection.biMirror.value);
   assert.equal(target.width,ultra?1536:768);assert.equal(target.height,target.width/2);assert.equal(target.samples,0);
   if(prime)assert.equal(target,staged);
   assert.deepEqual(meshes().map(name).sort(),names);
   assert.deepEqual(hidden(),[],'visibility changed before the private scene hook');
   scene.updateMatrixWorld();camera.updateMatrixWorld();
   const byName=n=>meshes().find(o=>name(o)===n);
   edit?.(byName(limestone),byName(upper[0]),camera,target,scene,this);
   scene.onBeforeRender(this,scene,camera,target);
   assert.deepEqual(hidden(),expect,'only four hidden upper finishes may leave this private pass');
   assert.ok(bridge.children.every(o=>o.visible),'main camera and shadow sources stay visible');
   if(fail)throw new Error('test mirror draw interrupted');
   if(skipAfter)return;
   scene.onAfterRender(this,scene,camera,target);
   assert.deepEqual(hidden(),[],'normal scene completion restores the private copies before returning');
  }
 };
 const load=T.TextureLoader.prototype.loadAsync;
 T.TextureLoader.prototype.loadAsync=async()=>new T.Texture({width:1,height:1});
 try{await loadRealisticMaterials(renderer);}finally{T.TextureLoader.prototype.loadAsync=load;}
 setUltraSurfaceQuality(renderer,ultra);
 world.userData.dayProbe={islandPhoto:{value:.84}};
 world.fog=new T.FogExp2();
 installWorldWeather(world,{height:()=>0},false);
 const atmosphere=new WorldAtmosphere(world,new T.Texture());
 for(const o of sources.children){
  const copy=o.clone(false);copy.material=o.material.clone();
  if(copy.name===limestone)copy.geometry=o.geometry.clone();
  bridge.add(copy);
 }
 world.add(bridge);finishMacArthurConcrete(bridge);finishMacArthurRailings(bridge);
 await Promise.resolve();atmosphere.flush();
 addMacArthurSpandrels(bridge,axis);
 applyRealisticMaterials(world);applyPhotoReferenceSurfaces(world);
 for(const o of bridge.children)original.set(o.material,o.name);
 const privateStone=bridge.getObjectByName(limestone).geometry;
 const mirror=spanMirror(world,bridge,renderer);
 cullMacArthurSpans(bridge);
 // Fault the retained mirror index before prelink validation. The main view
 // has already built a separate span index and need not parse malformed data.
 alterSource?.(privateStone);
 await Promise.resolve();atmosphere.flush();
 if(prime){prelinkSpanMirror(world,renderer,source,ultra,epoch.signal,boot.signal);assert.ok(staged);}
 assert.equal(target,null);assert.equal(renders,0);
 function draw({s=345,w=-4.6,y=6+4*Math.sin((s+4.8)*Math.PI/axis.length)+3.1,changed,omit=false,interrupt=false,missAfter=false}={}){
  const n=renders;
  source.position.set(x+s*u+w*v,y,z+s*v-w*u);
  source.lookAt(source.position.x+4.8*u,y-1.7,source.position.z+4.8*v);
  source.updateMatrixWorld(true);
  edit=changed;expect=omit?upper:[];fail=interrupt;skipAfter=missAfter;
  const run=()=>mirror(source,sun,'high',ultra);
  if(interrupt)assert.throws(run,/test mirror draw interrupted/);else run();
  assert.equal(renders,n+1,'expected a real reflection refresh');
  assert.deepEqual(hidden(),[],'private visibility must be restored on return or throw');
  assert.ok(bridge.children.every(o=>o.visible));
  if(!interrupt)assert.equal(target,null);
 }
 return draw;
}

for(const ultra of [false,true]){
 test((ultra?'Ultra':'High')+' only hides four upper finishes for the current private crossing',async()=>{
  const draw=await fixture(ultra);
  draw({s:-100,y:6});
  draw({omit:true});
  draw({s:370,w:9});
  draw({s:390,omit:true});
  draw({s:410,omit:true,missAfter:true});
  draw({s:430,omit:true,interrupt:true});
 });
}

test('mirror keeps original geometry if the underside strip has a hole before binding',async()=>{
 const draw=await fixture(false,{alterSource:g=>{
  const data=g.index.array,k=(39242+12*116)*3;
  data[k]=data[k+1];g.index.needsUpdate=true;
 }});
 draw();
});
test('unrelated out-of-range limestone index invalidates the draw containing the underside',async()=>{
 const draw=await fixture(false,{alterSource:g=>{
  const j=(39242+12*116-1)*3;
  g.index.array[j]=g.attributes.position.count;
  g.index.needsUpdate=true;
 }});
 draw();
});
test('subpixel precision gates the private reduction at setup',async()=>{
 const four=await fixture(false,{subpixelBits:4});
 four();
 four({s:450,omit:true});
 (await fixture(true,{subpixelBits:4}))({omit:true});
 (await fixture(true,{subpixelBits:3}))({s:450});
 (await fixture(false,{subpixelBits:5}))({omit:true});
 (await fixture(false,{subpixelBits:null}))({s:450});
 (await fixture(false,{subpixelBits:4.1}))({s:450});
});
test('a mirror created outside the prepared desktop path keeps all finishes',async()=>{
 (await fixture(false,{prime:false}))();
});
for(const [label,changed] of [
 ['short limestone normals',stone=>{stone.geometry.setAttribute('normal',new T.BufferAttribute(new Float32Array(9),3));}],
 ['short limestone UVs',stone=>{stone.geometry.setAttribute('uv',new T.BufferAttribute(new Float32Array(6),2));}],
 ['truncated limestone indices',stone=>{stone.geometry.index.count=100;}],
 ['truncated limestone positions',stone=>{stone.geometry.attributes.position.count=10;}],
 ['recompiled limestone',stone=>{stone.material.needsUpdate=true;}],
 ['changed limestone defines',stone=>{stone.material.defines.CUSTOM=1;}],
 ['shifted limestone bounds',stone=>{stone.geometry.boundingSphere.center.set(-2000,0,-2000);}],
 ['different active viewport despite an unchanged target',(_,__,___,____,_____,renderer)=>{
  renderer.getCurrentViewport=out=>out.set(0,0,1,1);
 }],
 ['limestone layer',stone=>stone.layers.set(2)],
 ['replacement limestone index',stone=>stone.geometry.setIndex(stone.geometry.index.clone())],
 ['changed limestone index version',stone=>{stone.geometry.index.needsUpdate=true;}],
 ['changed limestone positions',stone=>{stone.geometry.attributes.position.needsUpdate=true;}],
 ['limestone transform',stone=>{stone.matrixWorld.elements[12]+=.25;}],
 ['limestone depth writes',stone=>{stone.material.depthWrite=false;}],
 ['one-sided limestone',stone=>{stone.material.side=T.FrontSide;}],
 ['upper shader replacement',(_,finish)=>{finish.material.onBeforeCompile=()=>{};}],
 ['upper displacement',(_,finish)=>{finish.material.displacementMap=new T.Texture();}],
 ['altered reflection projection',(_,__,camera)=>{camera.projectionMatrix.elements[14]+=.02;}],
 ['changed private viewport',(_,__,___,target)=>{target.viewport.z=1;}],
 ['private scene override',(_,__,___,____,scene)=>{scene.overrideMaterial=new T.MeshBasicMaterial();}],
])test('mirror falls back for '+label,async()=>{
 const draw=await fixture(false);
 draw({changed});
});
