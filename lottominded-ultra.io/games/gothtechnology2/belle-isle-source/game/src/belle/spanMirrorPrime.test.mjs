import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {registerAtmosphereProgram} from './atmosphereProgramIdentity.ts';
import {prelinkSpanMirror,spanMirror} from './spanMirror.mjs';

function fixture(duplicate=false){
 const world=new T.Scene(),bridge=new T.Group(),sun=new T.Vector3(.1,.8,.3);
 world.userData.dayProbe={islandPhoto:{value:1}};
 const names=['MacArthur_Higgsfield_•_warm_limestone','MacArthur_MacArthur_galvanized_crash_barrier',
  'MacArthur_MacArthur_sidewalk_expansion_joints','MacArthur_Painted_steel_glazing_bars',
  'MacArthur_Patinated_bronze','MacArthur outer spandrel arches and cutwaters'];
 if(duplicate)names[0]=names[1];
 const geometry=new T.BoxGeometry();geometry.clearGroups();
 for(const name of names){
  const m=new T.MeshStandardMaterial(),o=new T.Mesh(geometry,m);
  m.customProgramCacheKey=function(){assert.equal(this,m);return name;};
  m.onBeforeCompile=function(){assert.equal(this,m);};
  o.name=name;bridge.add(o);
 }
 const camera=new T.PerspectiveCamera(60,1.6,.08,22000);
 camera.position.set(208,12,365);camera.lookAt(210,9,370);
 const epoch=new AbortController(),boot=new AbortController();
 let target=null;
 const log={draws:0,links:0,disposed:0,freed:0};
 const r={
  xr:{enabled:true,isPresenting:false},shadowMap:{autoUpdate:true,needsUpdate:true},
  capabilities:{maxTextureSize:4096,precision:'highp'},domElement:new EventTarget(),state:{buffers:{depth:{setMask(){}}}},
  getClearAlpha:()=>1,setClearAlpha(){},getRenderTarget:()=>target,setRenderTarget(t){target=t;},
  getActiveCubeFace:()=>0,getActiveMipmapLevel:()=>0,getScissorTest:()=>false,
  clippingPlanes:[],localClippingEnabled:false,sortObjects:true,autoClear:true,
  compile(batch,c,scene){
   assert.equal(c,camera);assert.equal(scene.children.filter(o=>o.isLight).length,2);
   assert.equal(batch.children.length,6);log.links++;log.staged=target;
   target.addEventListener('dispose',()=>log.freed++);
   batch.children.forEach(({geometry:g,material:m},i)=>{
    const source=bridge.children[i];
    assert.equal(g,source.geometry);assert.notEqual(m,source.material);
    assert.equal(m.customProgramCacheKey(),source.name);m.onBeforeCompile();
    m.addEventListener('dispose',()=>log.disposed++);
   });
  },
  render(scene){log.draws++;log.drawn=target;
   assert.ok(scene.children.filter(o=>o.isMesh).every((o,i)=>o.material===bridge.children[i].material));
  }
 };
 const mirror=spanMirror(world,bridge,r);
 return {world,bridge,r,camera,epoch,boot,log,
  prime:(ultra=false)=>prelinkSpanMirror(world,r,camera,ultra,epoch.signal,boot.signal),
  draw:(ultra=false)=>mirror(camera,sun,'high',ultra)};
}
test('first mirror borrows the same target without publishing or drawing early',()=>{
 for(const ultra of [false,true]){
  const {prime,draw,r,world,log,boot}=fixture();
  prime(ultra);prime(ultra);assert.equal(log.links,1);assert.equal(log.draws,0);
  assert.equal(log.staged.width,ultra?1536:768);assert.equal(log.staged.samples,0);
  assert.equal(r.getRenderTarget(),null);assert.equal(world.userData.bridgeReflection.biMirror.value,null);
  assert.equal(log.disposed,0);draw(ultra);boot.abort();prime(ultra);
  assert.equal(log.links,1);assert.equal(log.draws,1);assert.equal(log.disposed,6);assert.equal(log.freed,0);
  assert.equal(log.drawn,log.staged);assert.equal(world.userData.bridgeReflection.biMirror.value,log.drawn.texture);
  assert.equal(r.getRenderTarget(),null);
 }
});
test('skip prelink outside the fixed mirror, camera and renderer conditions',()=>{
 const duplicate=fixture(true);duplicate.prime();assert.equal(duplicate.log.links,0);
 for(const change of [f=>f.camera.zoom=2,f=>f.camera.aspect=NaN,f=>f.camera.aspect=0,f=>f.world.userData.dayProbe.islandPhoto.value=0,
  f=>f.r.xr.isPresenting=true,f=>f.r.setRenderTarget({}),f=>f.r.getScissorTest=()=>true,
  f=>f.bridge.children[1].material.onBeforeCompile=()=>{},f=>f.epoch.abort(),f=>f.boot.abort()]){
  const f=fixture();change(f);const before=f.r.getRenderTarget();
  f.prime();assert.equal(f.log.links,0);assert.equal(f.r.getRenderTarget(),before);
 }
});
test('aborts, unused targets and failed compilation release only temporary owners',()=>{
 for(const cancel of [f=>f.epoch.abort(),f=>f.boot.abort(),f=>{f.camera.position.y=-3;f.draw();}]){
  const f=fixture();f.prime();cancel(f);f.boot.abort();f.epoch.abort();
  assert.equal(f.log.disposed,6);assert.equal(f.log.freed,1);
  f.camera.position.y=12;f.draw();assert.notEqual(f.log.drawn,f.log.staged);assert.equal(f.log.draws,1);
 }
 const {r,log,prime}=fixture(),compile=r.compile;
 r.compile=(...args)=>{compile(...args);throw Error('injected');};
 assert.throws(()=>prime(),/injected/);assert.equal(r.getRenderTarget(),null);
 assert.equal(log.disposed,6);assert.equal(log.freed,1);
});
test('the shared bronze finish permits only its known still atmosphere and original program key',()=>{
 for(const change of ['none','owner','wind','key','unknown']){
  const f=fixture(),m=f.bridge.children[4].material,owner={},base=m.onBeforeCompile,key=m.customProgramCacheKey;
  registerAtmosphereProgram(m,owner,false,T.Material.prototype.onBeforeCompile);
  m.onBeforeCompile=function(){base.call(this);};
  m.customProgramCacheKey=function(){return key.call(this)+(change==='key'?'!':'');};
  if(change!=='unknown')registerAtmosphereProgram(m,change==='owner'?{}:owner,change==='wind',base);
  f.prime();assert.equal(f.log.links,change==='none'?1:0);f.boot.abort();
 }
});

test('non-plain user data leaves the original reflection usable without cloning',()=>{
 for(const state of ['cycle','bigint','getter']){
  const f=fixture(),data=f.bridge.children[4].material.userData;
  if(state==='getter')Object.defineProperty(data,'extra',{enumerable:true,get(){throw Error('unexpected metadata access');}});
  else data.extra=state==='cycle'?data:1n;
  f.prime();assert.equal(f.log.links,0);assert.equal(f.r.getRenderTarget(),null);
  f.draw();assert.equal(f.log.draws,1);f.boot.abort();
 }
});
