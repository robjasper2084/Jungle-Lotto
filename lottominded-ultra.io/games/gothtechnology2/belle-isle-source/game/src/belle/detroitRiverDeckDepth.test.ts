import test from 'node:test';
import assert from 'node:assert/strict';
import {limitGroundDrawRange} from './groundDrawRange.ts';
import * as T from 'three';
import {bindMacArthurDeckDepth,installMacArthurDeckDepth} from './macArthurDeckDepth.ts';

function deck(){
 const scene=new T.Scene(),axis={a:[0,0],b:[0,700]};
 const gl={render(){}} as unknown as T.WebGLRenderer;
 function strip(name:string,width:number){
  const geometry=new T.PlaneGeometry(width,700,1,150);
  const route=[];
  for(let i=0;i<=150;i++)route.push(-width/2,i*700/150,width/2,i*700/150);
  geometry.setAttribute('routeCoord',new T.Float32BufferAttribute(route,2));
  const mesh=new T.Mesh(geometry,new T.MeshStandardMaterial({name}));
  scene.add(mesh);return mesh;
 }
 const base=strip('MacArthur aged concrete',26),road=strip('Island asphalt',20);
 return {scene,axis,gl,base,road,strip};
}

test('only the unique authored deck pair receives the desktop depth hook once',()=>{
 const {scene,axis,gl,base,road}=deck();
 const before=gl.render,old=base.onBeforeRender,order=scene.children.slice();
 bindMacArthurDeckDepth(gl,scene,axis);
 const installed=gl.render;
 assert.notEqual(installed,before);assert.notEqual(base.onBeforeRender,old);
 const v=road.material.version;
 bindMacArthurDeckDepth(gl,scene,axis);
 assert.equal(gl.render,installed);assert.equal(road.material.version,v);assert.deepEqual(scene.children,order);
});

test('absent, ambiguous, altered or batched deck meshes leave the renderer unchanged',()=>{
 for(const alter of [
  (d:D)=>d.scene.remove(d.road),(d:D)=>d.scene.remove(d.base),
  (d:D)=>d.strip('MacArthur aged concrete',26),(d:D)=>d.strip('Island asphalt',20),
  (d:D)=>d.base.geometry.deleteAttribute('routeCoord'),
  (d:D)=>d.road.geometry.getAttribute('routeCoord').setX(3,9),
  (d:D)=>d.road.geometry.translate(0,0,1).setIndex(null),
  (d:D)=>d.base.geometry.addGroup(0,4,0),(d:D)=>d.axis.b[1]++,
  (d:D)=>d.road.material.name='other',(d:D)=>d.road.position.x=4,
 ]){
  const d=deck();alter(d);
  const before=d.gl.render,key=d.road.material.customProgramCacheKey();
  bindMacArthurDeckDepth(d.gl,d.scene,d.axis);
  assert.equal(d.gl.render,before,String(alter));assert.equal(d.road.material.customProgramCacheKey(),key);
 }
});
type D=ReturnType<typeof deck>;

function fixture(mainlandDepth=false,sidewalk=false){
 const scene=new T.Scene(),eye=new T.PerspectiveCamera(60,1.6,.1,5000);
 const mesh=(name:string)=>{
  const m=new T.Mesh(new T.PlaneGeometry(20,700,1,150),new T.MeshStandardMaterial({name}));
  scene.add(m);return m;
 };
 const lawn=mesh('Park lawn'),base=mesh('MacArthur aged concrete'),road=mesh('Island asphalt');
 eye.position.set(0,12,350);eye.updateMatrixWorld();scene.updateMatrixWorld();
 const opaque=[lawn,base,road].map(object=>({object,material:object.material,geometry:object.geometry,group:null as unknown}));
 const draws:boolean[]=[],state={target:false,fail:false,nest:false};
 const renderer={getRenderTarget:()=>state.target?{}:null,xr:{isPresenting:false},clippingPlanes:[],
  render(){
   if(state.nest){state.nest=false;gl.render(scene,eye);}
   base.onBeforeRender(gl,scene,eye,base.geometry,base.material,null!);
  },
  renderLists:{get:()=>({opaque})},renderBufferDirect(c:T.Camera,s:T.Scene,g:T.BufferGeometry,m:T.Material,o:T.Mesh){
   assert.equal(s,scene);assert.equal(c,eye);assert.equal(g,road.geometry);assert.equal(m,road.material);assert.equal(o,road);
   assert.equal(m.colorWrite,false);assert.equal(m.depthWrite,true);assert.equal(m.depthFunc,T.LessEqualDepth);
   assert(road.modelViewMatrix.equals(new T.Matrix4().multiplyMatrices(eye.matrixWorldInverse,road.matrixWorld)));
   draws.push(shader.uniforms.belleDeckDepth.value);
   if(state.fail)throw Error('draw failed');
  }};
 const gl=renderer as unknown as T.WebGLRenderer;
 // The bridge gets its own material during world setup, even though both
 // meshes have the same asphalt material name.
 const g=new T.PlaneGeometry(45,200,1,2),p=new T.Mesh(g,new T.MeshStandardMaterial({name:'Island asphalt'}));
 p.name='Joined island pavement · asphalt';p.receiveShadow=true;scene.add(p);
 limitGroundDrawRange(p,[[6,-10,0,40,10,10,80],[12,-10,0,-140,10,10,-70]]);
 const path=new T.Mesh(g.clone(),new T.MeshStandardMaterial({name:'Concrete pathways'}));
 if(sidewalk){
  path.name='Joined island pavement · concrete';path.receiveShadow=true;scene.add(path);
  limitGroundDrawRange(path,[[6,-10,0,40,10,10,80],[12,-10,0,-140,10,10,-70]]);
 }
 const originalPath={
  compile:path.material.onBeforeCompile,cache:path.material.customProgramCacheKey,
  key:path.material.customProgramCacheKey(),version:path.material.version,
  before:path.onBeforeRender,after:path.onAfterRender,
 };
 const streetProgram=p.material.onBeforeCompile;
 p.material.onBeforeCompile=function(shader,r){assert.equal(this,p.material);streetProgram.call(this,shader,r);};
 const prior=road.material.onBeforeCompile;
 road.material.onBeforeCompile=function(s,r){prior.call(this,s,r);s.fragmentShader='// previous hook\n'+s.fragmentShader;};
 const key=road.material.customProgramCacheKey();
 installMacArthurDeckDepth(gl,scene,base,road,{a:[0,0],b:[0,700]},mainlandDepth);
 const shader={uniforms:{} as Record<string,T.IUniform>,vertexShader:T.ShaderLib.standard.vertexShader,fragmentShader:T.ShaderLib.standard.fragmentShader};
 road.material.onBeforeCompile(shader as Parameters<T.Material['onBeforeCompile']>[0],gl);
 const before=()=>gl.render(scene,eye);
 return {base,road,lawn,eye,scene,renderer,opaque,draws,state,shader,before,key,p,g,path,originalPath};
}

test('deck depth uses the real asphalt program and leaves both colours and road buffers untouched',()=>{
 const {base,road,shader,draws,before,opaque,key}=fixture();
 assert(shader.fragmentShader.includes('// previous hook'));
 assert(shader.fragmentShader.indexOf('if(belleDeckDepth)')>0);
 assert.equal(shader.vertexShader,T.ShaderLib.standard.vertexShader);
 assert.notEqual(road.material.customProgramCacheKey(),key);
 const copy=road.geometry.attributes.position.array.slice(),version=road.material.version;
 const order=opaque.slice();
 before();before();
 assert.deepEqual(draws,[true,true]);assert.deepEqual(opaque,order);
 assert.equal(base.material.colorWrite,true);assert.equal(road.material.colorWrite,true);
 assert.equal(shader.uniforms.belleDeckDepth.value,false);
 assert.equal(road.material.version,version);
 assert.deepEqual(road.geometry.attributes.position.array,copy);
});

test('disabled or changed deck passes keep the original path',()=>{
 for(const change of [
  (f:F)=>{f.eye.position.z=-1;f.eye.updateMatrixWorld();},
  (f:F)=>{f.eye.position.z=701;f.eye.updateMatrixWorld();},
  (f:F)=>{f.eye.position.x=12;f.eye.updateMatrixWorld();},
  (f:F)=>{f.eye.position.y=4;f.eye.updateMatrixWorld();},
  (f:F)=>{f.eye.position.y=110;f.eye.updateMatrixWorld();},
  (f:F)=>{f.road.visible=false;},(f:F)=>{f.road.layers.set(2);},
  (f:F)=>{f.road.material.colorWrite=false;},(f:F)=>{f.road.material.transparent=true;},
  (f:F)=>{f.road.material.depthWrite=false;},(f:F)=>{f.road.material.depthFunc=T.LessDepth;},
  (f:F)=>{f.road.material.wireframe=true;},(f:F)=>{f.road.material.polygonOffset=true;},
  (f:F)=>{f.road.material.alphaTest=.2;},(f:F)=>{f.road.material.side=T.DoubleSide;},
  (f:F)=>{f.road.geometry.setDrawRange(0,0);},(f:F)=>{f.road.geometry=f.road.geometry.clone();},
  (f:F)=>{f.road.material=f.road.material.clone();},(f:F)=>{f.road.onBeforeRender=()=>{};},
  (f:F)=>{f.opaque.pop();},(f:F)=>{f.opaque.reverse();},(f:F)=>{f.opaque[2].group={};},
  (f:F)=>{f.opaque[0].material=f.road.material;},(f:F)=>{f.opaque[2].material=f.lawn.material;},
  (f:F)=>{f.scene.overrideMaterial=new T.MeshBasicMaterial();},
  (f:F)=>{f.renderer.xr.isPresenting=true;},(f:F)=>{f.state.target=true;},
 ]){
  const f=fixture();change(f);f.before();assert.deepEqual(f.draws,[],String(change));
 }
});
type F=ReturnType<typeof fixture>;

test('a failed prepass restores the colour write flag and shader state',()=>{
 const f=fixture();f.state.fail=true;
 assert.throws(f.before,/draw failed/);assert.equal(f.road.material.colorWrite,true);
 assert.equal(f.shader.uniforms.belleDeckDepth.value,false);
 f.state.fail=false;f.before();assert.deepEqual(f.draws,[true,true]);
});

test('nested draws cannot borrow the outer queue, even for the same scene and camera',()=>{
 const f=fixture();f.state.nest=true;f.before();
 assert.deepEqual(f.draws,[true]);
 f.before();assert.deepEqual(f.draws,[true,true]);
});

function mainland(enabled=true){
 const f=fixture(enabled),{g,p}=f;
 const surfaceShader={uniforms:{} as Record<string,T.IUniform>,vertexShader:T.ShaderLib.standard.vertexShader,fragmentShader:T.ShaderLib.standard.fragmentShader};
 p.material.onBeforeCompile(surfaceShader as Parameters<T.Material['onBeforeCompile']>[0],f.renderer as unknown as T.WebGLRenderer);
 f.eye.position.set(0,6,-50);f.eye.updateMatrixWorld();
 f.opaque.push({object:p,material:p.material,geometry:g,group:null});
 f.renderer.renderBufferDirect=(camera,scene,geometry,material,object)=>{
  assert.equal(camera,f.eye);assert.equal(scene,f.scene);assert.equal(geometry,g);assert.equal(object,p);
  assert.equal(material,p.material);assert.notEqual(material,f.road.material);assert.equal(material.colorWrite,false);
  assert.deepEqual(g.drawRange,{start:6,count:6});
  assert(p.modelViewMatrix.equals(new T.Matrix4().multiplyMatrices(f.eye.matrixWorldInverse,p.matrixWorld)));
  f.draws.push(surfaceShader.uniforms.belleDeckDepth.value);
  if(f.state.fail)throw Error('draw failed');
 };
 return {...f,surfaceShader};
}

test('mainland approach replays the queued asphalt range before water and restores every state',()=>{
 const disabled=mainland(false);disabled.before();assert.deepEqual(disabled.draws,[]);
 const f=mainland(),queue=f.opaque.slice();
 f.before();assert.deepEqual(f.draws,[true]);assert.deepEqual(f.opaque,queue);
 f.state.fail=true;assert.throws(f.before,/draw failed/);
 assert.deepEqual(f.g.drawRange,{start:0,count:Infinity});assert.equal(f.p.material.colorWrite,true);
 assert.equal(f.shader.uniforms.belleDeckDepth.value,false);
 assert.equal(f.surfaceShader.uniforms.belleDeckDepth.value,false);
 f.state.fail=false;f.before();assert.deepEqual(f.draws,[true,true,true]);
});

test('absent or changed mainland pavement, distant and secondary cameras keep the original path',()=>{
 type M=ReturnType<typeof mainland>;
 for(const change of [
  (f:M)=>{f.opaque.pop();},(f:M)=>{f.opaque[3].group={};},(f:M)=>{f.p.visible=false;},
  (f:M)=>{f.p.layers.set(2);},(f:M)=>{f.p.material=f.p.material.clone();},(f:M)=>{f.p.name='Other';},
  (f:M)=>{f.p.material.onBeforeCompile=()=>{};},(f:M)=>{f.p.material.depthWrite=false;},
  (f:M)=>{f.p.material.alphaTest=.5;},(f:M)=>{f.p.material.visible=false;},
  (f:M)=>{f.p.onBeforeRender=()=>{};},(f:M)=>{f.p.onAfterRender=()=>{};},(f:M)=>{f.g.setDrawRange(0,3);},
  (f:M)=>{f.g.addGroup(0,3);},(f:M)=>{f.p.geometry=f.g.clone();},(f:M)=>{f.state.target=true;},
  (f:M)=>{f.eye.position.z=-500;f.eye.updateMatrixWorld();},(f:M)=>{f.eye.position.x=120;f.eye.updateMatrixWorld();},
  (f:M)=>{f.scene.overrideMaterial=new T.MeshBasicMaterial();},(f:M)=>{f.renderer.xr.isPresenting=true;}
 ]){
  const f=mainland();change(f);f.before();assert.deepEqual(f.draws,[],String(change));
 }
});

function approach(enabled=true){
 const f=fixture(enabled,true),{path,p,eye,opaque,renderer}=f;
 eye.position.set(0,6,-50);eye.updateMatrixWorld();
 const surfaces=[p,path];
 const programs=surfaces.map(object=>{
  opaque.push({object,material:object.material,geometry:object.geometry,group:null});
  const shader={uniforms:{} as Record<string,T.IUniform>,vertexShader:T.ShaderLib.standard.vertexShader,fragmentShader:T.ShaderLib.standard.fragmentShader};
  object.material.onBeforeCompile(shader as Parameters<T.Material['onBeforeCompile']>[0],renderer as unknown as T.WebGLRenderer);
  return shader;
 });
 const draws:T.Mesh[]=[];
 renderer.renderBufferDirect=(camera,scene,geometry,material,object)=>{
  assert.equal(camera,eye);assert.equal(scene,f.scene);assert.equal(object.geometry,geometry);
  assert.equal(object.material,material);assert.equal(material.colorWrite,false);
  assert.deepEqual(geometry.drawRange,{start:6,count:6});
  assert.equal(object,p);assert(programs[0].uniforms.belleDeckDepth.value);
  draws.push(object);
  if(f.state.fail)throw Error('asphalt failed');
 };
 return {...f,programs,surfaces,draws};
}

test('Jefferson restores asphalt after a failed replay and leaves the queued concrete draw untouched',()=>{
 const f=approach(),queue=f.opaque.slice();
 const clean=()=>{
  for(const mesh of f.surfaces){
   assert(mesh.material.colorWrite);
   assert.deepEqual(mesh.geometry.drawRange,{start:0,count:Infinity});
  }
  assert.equal(f.programs[0].uniforms.belleDeckDepth.value,false);
  const {path,originalPath:original}=f;
  assert.equal(path.material.onBeforeCompile,original.compile);
  assert.equal(path.material.customProgramCacheKey,original.cache);
  assert.equal(path.material.customProgramCacheKey(),original.key);
  assert.equal(path.material.version,original.version);
  assert.equal(path.onBeforeRender,original.before);assert.equal(path.onAfterRender,original.after);
  assert(!f.programs[1].uniforms.belleDeckDepth);
  assert.equal(f.programs[1].vertexShader,T.ShaderLib.standard.vertexShader);
  assert.equal(f.programs[1].fragmentShader,T.ShaderLib.standard.fragmentShader);
  const args=[f.renderer as unknown as T.WebGLRenderer,f.scene,f.eye,path.geometry,path.material,null!] as const;
  path.onBeforeRender(...args);
  assert.deepEqual(path.geometry.drawRange,{start:6,count:6});
  path.onAfterRender(...args);
  assert.deepEqual(path.geometry.drawRange,{start:0,count:Infinity});
  assert.deepEqual(f.opaque,queue);
 };
 f.state.nest=true;f.state.fail=true;
 assert.throws(f.before,/asphalt failed/);assert.deepEqual(f.draws,[f.p]);clean();
 f.state.fail=false;f.draws.length=0;f.before();assert.deepEqual(f.draws,[f.p]);clean();
});

test('changed or missing concrete keeps the original asphalt replay and other backends do not patch concrete',()=>{
 const disabled=approach(false);disabled.before();assert.equal(disabled.draws.length,0);
 assert(!disabled.programs[1].uniforms.belleDeckDepth);
 type A=ReturnType<typeof approach>;
 for(const change of [
  (f:A)=>{f.path.name='other';},(f:A)=>{f.path.visible=false;},(f:A)=>{f.path.layers.set(2);},
  (f:A)=>{f.path.material.alphaTest=.1;},(f:A)=>{f.path.material.depthWrite=false;},
  (f:A)=>{f.path.material.transparent=true;},(f:A)=>{f.path.material=f.path.material.clone();},
  (f:A)=>{f.path.material.onBeforeCompile=()=>{};},(f:A)=>{f.path.onBeforeRender=()=>{};},
  (f:A)=>{f.path.onAfterRender=()=>{};},(f:A)=>{f.path.geometry=f.path.geometry.clone();},
  (f:A)=>{f.path.geometry.setDrawRange(0,3);},(f:A)=>{f.opaque.pop();},(f:A)=>{f.opaque[4].group={};},
 ]){
  const f=approach();change(f);const range={...f.path.geometry.drawRange};f.before();
  assert.deepEqual(f.draws,[f.p],String(change));assert.deepEqual(f.path.geometry.drawRange,range);
 }
});
