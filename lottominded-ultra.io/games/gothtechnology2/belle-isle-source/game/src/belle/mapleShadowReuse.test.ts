import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from 'three';
import {WebGLShadowMap} from 'three/src/renderers/webgl/WebGLShadowMap.js';
import {installMapleShadowReuse} from './mapleShadowReuse.ts';

test('tablet PCF keeps native depth on first bind, clone, resize and quality changes',()=>{
 for(const [tabletUltra,cacheAllowed] of [[false,true],[true,true],[true,false]]){
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(),light=new T.DirectionalLight();
  const tree=new T.InstancedMesh(new T.PlaneGeometry(),new T.MeshStandardMaterial(),1);
  tree.castShadow=true;tree.frustumCulled=false;scene.add(tree,light,light.target);scene.updateMatrixWorld();
  light.shadow.mapSize.set(2048,2048);
  let current:T.WebGLRenderTarget|null=null,active=cacheAllowed,copies=0,draws=0;
  const targets=new Set<T.WebGLRenderTarget>(),disposed:T.WebGLRenderTarget[]=[];
  const bind=(target:T.WebGLRenderTarget|null)=>{
   current=target;
   if(!target||targets.has(target))return;
   assert.equal(target.texture.format,tabletUltra?T.RedFormat:T.RGBAFormat);
   assert.equal(target.texture.type,T.UnsignedByteType);
   assert.equal(target.width,light.shadow.mapSize.x);assert.equal(target.height,light.shadow.mapSize.y);
   const depth=target.depthTexture!;
   assert.equal(depth.type,T.UnsignedIntType);assert.equal(depth.format,T.DepthFormat);
   assert.equal(depth.compareFunction,T.LessEqualCompare);
   assert.equal(depth.magFilter,T.LinearFilter);assert.equal(depth.minFilter,T.LinearFilter);
   targets.add(target);target.addEventListener('dispose',()=>disposed.push(target));
  };
  // Use the renderer's actual PCF allocation and shadow traversal, replacing
  // only the GPU operations with observers of the first bound attachment.
  const renderer={
   domElement:new EventTarget(),capabilities:{reversedDepthBuffer:false},xr:{isPresenting:false},
   state:{setBlending(){},setScissorTest(){},viewport(){},buffers:{depth:{getReversed:()=>false,setTest(){}},color:{setClear(){}}}},
   getRenderTarget:()=>current,getActiveCubeFace:()=>0,getActiveMipmapLevel:()=>0,
   setRenderTarget:bind,clear(){},renderBufferDirect(){draws++;},
   copyTextureToTexture(source:T.Texture,dest:T.Texture){
    assert.notEqual(source,dest);assert.equal(dest,light.shadow.map?.depthTexture);copies++;
   }
  } as unknown as T.WebGLRenderer;
  renderer.shadowMap=new WebGLShadowMap(renderer,{update:(o:T.Mesh)=>o.geometry} as never,{maxTextureSize:4096} as never);
  renderer.shadowMap.enabled=true;
  installMapleShadowReuse(renderer,scene,[tree],()=>active,()=>tabletUltra);
  function refresh(){
   renderer.shadowMap.render([light],scene,camera);
   assert.equal(renderer.setRenderTarget,bind);assert.equal(current,null);
  }
  for(let i=0;i<5;i++)refresh();
  if(!cacheAllowed){
   assert.equal(targets.size,1,'tablet Ultra needs just the full resolution primary target');
   assert.equal(copies,0);
   assert.equal(draws,5,'the original tree still casts on every native pass');
   active=true;refresh();refresh();refresh();
   const copy=[...targets][1];
   assert.ok(copy);assert.equal(copies,1);
   active=false;refresh();
   assert(disposed.includes(copy),'a live quality change retires the previous copy');
   assert.equal(light.shadow.map,[...targets][0]);
   light.shadow.map!.dispose();tree.geometry.dispose();tree.material.dispose();
   continue;
  }
  assert.equal(targets.size,2);assert.equal(copies,2);
  const [primary,cache]=[...targets];
  light.shadow.mapSize.set(768,768);primary.setSize(768,768);
  assert(disposed.includes(cache),'sizing the same target releases its former depth cache immediately');
  for(let i=0;i<3;i++)refresh();
  assert.equal(targets.size,3);assert.equal(copies,3);
  const resized=[...targets][2];
  tree.instanceMatrix.array[12]+=2;
  refresh();
  assert.equal(disposed.includes(resized),tabletUltra);
  assert.equal(light.shadow.map,primary);
  assert.equal(copies,3,'moving casters use a complete native refresh');
  refresh();refresh();
  assert.equal(copies,4,'the settled view reconstructs reusable depth');
  assert.equal(targets.size,tabletUltra?4:3);
  const settled=[...targets].at(-1)!;
  tree.count=0;refresh();
  assert.equal(disposed.includes(settled),tabletUltra);
  tree.count=1;refresh();refresh();
  assert.equal(copies,5);
  active=false;refresh();
  assert(disposed.includes([...targets][2]),'leaving High/Ultra frees the replacement cache');
  assert(disposed.includes([...targets].at(-1)!));
  assert.equal(light.shadow.map,primary);
  primary.dispose();tree.geometry.dispose();tree.material.dispose();
 }
});

test('static depth is copied while moving casters are rendered on every refresh',()=>{
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(),light=new T.DirectionalLight();
 const maple=new T.InstancedMesh(new T.PlaneGeometry(),new T.MeshStandardMaterial(),1);
 const actor=new T.Mesh(new T.PlaneGeometry(),new T.MeshStandardMaterial());
 maple.castShadow=true;maple.frustumCulled=false;actor.castShadow=true;
 scene.add(maple,actor,light,light.target);
 scene.updateMatrixWorld(true);
 light.shadow.mapSize.set(16,16);
 light.shadow.map=new T.WebGLRenderTarget(16,16,{depthTexture:new T.DepthTexture(16,16)});
 const main=light.shadow.map;
 const depth=new Map<T.Texture,Set<string>>();
 let target:T.WebGLRenderTarget|null=null,treeDraws=0,actorDraws=0,copies=0,copyFails=false;
 const renderer={
  getRenderTarget:()=>target,
  setRenderTarget:(value:T.WebGLRenderTarget|null)=>{target=value;},
  clear:()=>{depth.set(target!.depthTexture!,new Set());},
  copyTextureToTexture:(source:T.Texture,destination:T.Texture)=>{
   if(copyFails)throw Error('copy unavailable');
   copies++;depth.set(destination,new Set(depth.get(source)));
  },
  renderBufferDirect:(_a:unknown,_b:unknown,_c:unknown,_d:unknown,o:T.Object3D)=>{
   if(o===maple)treeDraws++;else actorDraws++;
   depth.get(target!.depthTexture!)!.add(o.uuid);
  },
  shadowMap:{enabled:true,autoUpdate:false,needsUpdate:true,type:T.PCFShadowMap,render:()=>{
   target=light.shadow.map as T.WebGLRenderTarget;
   renderer.clear();
   for(const mesh of [maple,actor])renderer.renderBufferDirect(null,null,null,null,mesh);
   renderer.shadowMap.needsUpdate=false;
   target=null;
  }},
  xr:{isPresenting:false},capabilities:{reversedDepthBuffer:false},domElement:new EventTarget(),
 };
 const nativeDraw=renderer.renderBufferDirect;
 installMapleShadowReuse(renderer as unknown as T.WebGLRenderer,scene,[maple],()=>true);
 const render=renderer.shadowMap.render as T.WebGLRenderer['shadowMap']['render'];
 function refresh(){
  renderer.shadowMap.needsUpdate=true;
  render.call(renderer.shadowMap,[light],scene,camera);
  assert.equal(light.shadow.map,main);
  assert.equal(renderer.renderBufferDirect,nativeDraw);
  assert.deepEqual(depth.get(main.depthTexture!),new Set([maple.uuid,actor.uuid]));
 }
 for(let i=0;i<6;i++)refresh();
 assert.equal(treeDraws,3);assert.equal(actorDraws,6);assert.equal(copies,4);
 maple.setMatrixAt(0,new T.Matrix4().makeTranslation(1,0,0));
 refresh();
 assert.equal(treeDraws,4);assert.equal(actorDraws,7);assert.equal(copies,4);
 refresh();refresh();
 assert.equal(copies,5,'the updated instance transforms have a replacement cache');
 light.position.set(4,2,3);
 scene.updateMatrixWorld(true);
 refresh();
 assert.equal(copies,5,'a changed light view rebuilds the complete map');
 refresh();refresh();
 assert.equal(copies,6);
 copyFails=true;
 refresh();
 assert.equal(copies,6,'copy failure restores the complete original shadow pass');
 assert.equal(target,null);
});
