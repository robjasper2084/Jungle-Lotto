import assert from 'node:assert/strict';
import {closeSync,openSync,readSync,readFileSync} from 'node:fs';
import {test} from 'node:test';
import * as T from 'three';
import {registerAtmosphereProgram} from './atmosphereProgramIdentity.ts';
import {installMacArthurDeckDepth} from './macArthurDeckDepth.ts';
import {hasDeckDepth,masonryIndex} from './macArthurMasonry.ts';
import {cullMacArthurSpans} from './macArthurSpanCulling.ts';

const axis=JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8')).bridge;
const [x,z]=axis.a,length=axis.length,u=(axis.b[0]-x)/length,v=(axis.b[1]-z)/length;
const grade=(s:number)=>6+4*Math.sin(Math.PI*s/length);
function strip(){
 const vertices:number[]=[],indices:number[]=[];
 for(let j=0;j<=150;j++){
  const s=length*j/150;
  for(const side of [-13,13])vertices.push(x+s*u+side*v,grade(s)+.015,z+s*v-side*u);
  const a=j*2;
  if(j)indices.push(a-2,a,a-1,a,a+1,a-1);
 }
 return new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(vertices,3)).setIndex(indices);
}

// Only fetch the two needed accessor ranges from the original GLB.
function limestone(){
 const fd=openSync(new URL('../../public/belle/landmarks.glb',import.meta.url),'r');
 try{
  const header=Buffer.alloc(20);
  readSync(fd,header,0,20,0);
  const data=Buffer.alloc(header.readUInt32LE(12));
  readSync(fd,data,0,data.length,20);
  const glb=JSON.parse(data.toString());
  const node=glb.nodes.find((o:{name:string})=>o.name==='MacArthur_Higgsfield • warm limestone');
  const primitive=glb.meshes[node.mesh].primitives[0];
  function read(i:number,width:number){
   const a=glb.accessors[i],view=glb.bufferViews[a.bufferView];
   assert.equal(a.componentType,width===3?5126:5125);
   const bytes=Buffer.alloc(a.count*width*4);
   assert.equal(bytes.length,view.byteLength);
   assert.equal(readSync(fd,bytes,0,bytes.length,28+data.length+view.byteOffset),bytes.length);
   return bytes.buffer;
  }
  return new T.BufferGeometry()
   .setAttribute('position',new T.BufferAttribute(new Float32Array(read(primitive.attributes.POSITION,3)),3))
   .setIndex(new T.BufferAttribute(new Uint32Array(read(primitive.indices,1)),1));
 }finally{closeSync(fd);}
}
const source=limestone();

test('every omitted limestone triangle is under the deck, all other triangles retain their exact order',()=>{
 const deck=strip(),stone=source.clone(),idx=masonryIndex(deck,stone,axis)!;
 assert.equal(idx.n,5980*3);
 const p=stone.attributes.position,order=stone.index!.array;
 let n=0;
 for(let j=0;j<order.length;j+=3){
  assert.equal(idx.offsets[j/3],n);
  if(idx.offsets[j/3+1]===n){
   for(let k=0;k<3;k++){
    const i=order[j+k],a=p.getX(i)-x,b=p.getZ(i)-z,s=a*u+b*v;
    assert.ok(s>.5&&s<length-.5&&Math.abs(a*v-b*u)<13.0001&&p.getY(i)>=-.51&&p.getY(i)<grade(s)-.0399);
   }
  }else for(let k=0;k<3;k++)assert.equal(idx.order.array[n++],order[j+k]);
 }
 assert.equal(idx.n,n);
 assert.deepEqual(order,source.index!.array);
 const eye=(s:number,w:number,h:number)=>idx.eye(x+s*u+w*v,grade(s)+h,z+s*v-w*u);
 assert.ok(eye(200,5.99,1.51));
 for(const [s,w,h] of [[.99,0,2],[length-.99,0,2],[100,6.01,2],[100,0,1.49],[100,0,3.51]])assert.ok(!eye(s,w,h));
 deck.attributes.position.needsUpdate=true;
 assert.ok(!idx.stable());
 deck.attributes.position.setY(40,0);
 assert.equal(masonryIndex(deck,stone,axis),undefined);
 const reversed=strip();
 reversed.index!.array.reverse();
 assert.equal(masonryIndex(reversed,stone,axis),undefined);
 stone.index!.array[0]=p.count;
 assert.equal(masonryIndex(strip(),stone,axis),undefined);
});

test('all accepted rays cross inside the deck before the buried sample, with raster and depth margins',()=>{
 // At q of the way from stone to eye, the grade exceeds the interpolated
 // grade by a nonnegative sine gap. As a function of the lower endpoint
 // angle its second derivative is minus itself, so the minimum is at one
 // of the two ends. Both endpoint gaps increase with separation.
 assert.ok(.015-4*Math.PI**2/(8*150**2)-.0002-Math.hypot(.0002,.0002)*4*Math.PI/length>.014);
 assert.ok(.08*Math.sqrt(1+5/3)<1.5-.016); // near plane stays above the deck
 for(let d=0;d<length;d++){
  const q=.0013+.000117*d/7,a=d*Math.PI/length;
  const sag=4*Math.min(Math.sin(q*a)-q*Math.sin(a),Math.sin((1-q)*a)-(1-q)*Math.sin(a));
  const r=Math.hypot(d+1,19.01,14.1);
  // Opposing nearest 4-bit subpixel rounding, up to two pixels of aspect
  // mismatch and a 2 mm allowance for model, projection and strip rounding.
  const travel=r*Math.SQRT2/(16*900*Math.sqrt(3)/2*(900/902))+.002;
  assert.ok(.0399+.014-q*(3.5+.0399)+sag-travel*1.001>.002);
  assert.ok(q*7-.0001-travel>.004);
  assert.ok(.5-travel>0);
  assert.ok(q/(1-q)*.08*(2**24-1)/r>25);
 }
});

function fixture(){
 const scene=new T.Scene(),group=new T.Group();
 function surface(name:string){
  const m=new T.MeshStandardMaterial({name});
  m.onBeforeCompile=()=>{};
  registerAtmosphereProgram(m,scene,false,T.Material.prototype.onBeforeCompile);
  m.customProgramCacheKey=()=>T.Material.prototype.onBeforeCompile.toString()+
   '-belle-bridge-weather-v3-aged-concrete|belle-pbr-v1|belle-height-fog-clouds-v2|belle-local-weather-v1-higgsfield-surface-v5';
  return m;
 }
 const deck=new T.Mesh(strip(),surface('MacArthur aged concrete'));
 const road=new T.Mesh(strip(),surface('Island asphalt'));
 const mesh=new T.Mesh(source.clone(),surface('MacArthur masonry'));
 mesh.material.side=T.DoubleSide;
 mesh.name='MacArthur_Higgsfield_•_warm_limestone';
 group.add(mesh);scene.add(group,deck,road);
 cullMacArthurSpans(group);scene.updateMatrixWorld(true);
 const camera=new T.PerspectiveCamera(60,1.6,.08,22000);
 camera.position.set(207.20507188994068,12.669247597757671,374.3006298944894);
 camera.lookAt(209.53,10.969247597757672,378.5);
 camera.updateMatrixWorld(true);
 const opaque=[new T.Mesh(),deck,road,mesh].map(object=>({object,geometry:object.geometry,material:object.material,group:null}));
 const info={calls:0,triangles:0},viewport=new T.Vector4(0,0,1440,900);
 const config={bits:24,reads:0,deckTriangles:300,fail:false,afterReplay:()=>{},afterDeck:()=>{}};
 const gl={drawingBufferWidth:1440,drawingBufferHeight:900,DEPTH_BITS:1,SUBPIXEL_BITS:2,
  getParameter:(e:number)=>{config.reads++;return e===1?config.bits:4;}};
 const seen:{start:number;count:number;index:T.BufferAttribute|null}[]=[];
 const owner={
  capabilities:{precision:'highp'},getContext:()=>gl,getCurrentViewport:(v:T.Vector4)=>v.copy(viewport),
  info:{render:info},clear(){},getRenderTarget:()=>null,getScissorTest:()=>false,xr:{isPresenting:false},
  clippingPlanes:[],renderLists:{get:()=>({opaque})},
  render(){
   deck.onBeforeRender(owner,scene,camera,deck.geometry,deck.material,null!);
   config.afterReplay();
   owner.renderBufferDirect(camera,scene,deck.geometry,deck.material,deck,null!);
   config.afterDeck();
   const g=mesh.geometry;
   mesh.onBeforeRender(owner,scene,camera,g,mesh.material,null!);
   const range={...g.drawRange},index=g.index;
   try{owner.renderBufferDirect(camera,scene,g,mesh.material,mesh,null!);}
   finally{
    assert.equal(g.index,index);assert.deepEqual(g.drawRange,range);
    mesh.onAfterRender(owner,scene,camera,g,mesh.material,null!);
   }
  },
  renderBufferDirect(_camera:T.Camera,_world:T.Scene,g:T.BufferGeometry,_m:T.Material,o:T.Object3D){
   info.calls++;info.triangles+=o===deck?config.deckTriangles:300;
   if(o===mesh){seen.push({...g.drawRange,index:g.index});if(config.fail)throw Error('driver error');}
  }
 } as unknown as T.WebGLRenderer;
 return {owner,mesh,camera,deck,config,viewport,seen,run:()=>owner.render(scene,camera),
  install:(desktop=true)=>installMacArthurDeckDepth(owner,scene,deck,road,axis,desktop)};
}

test('desktop bridge view submits 4,100 of 31,692 span triangles and restores the original index even on throw',()=>{
 const {mesh,config,install,seen,run}=fixture();
 const before=mesh.geometry.index;
 install();
 assert.equal(config.reads,2);
 run();config.fail=true;assert.throws(run,/driver error/);config.fail=false;run();
 for(const item of seen){
  assert.notEqual(item.index,before);
  assert.equal(item.index,seen[0].index);
  assert.equal(item.start,5640);assert.equal(item.count,4100*3);
 }
 assert.equal(seen.length,3);
 assert.equal(config.reads,2);
 assert.equal(mesh.geometry.index,before);
 assert.equal(mesh.geometry.drawRange.count,Infinity);
});

test('the original span survives unaudited hooks, incomplete or cleared depth and changed camera or display state',()=>{
 for(const reason of ['disabled','depth','compile','partial','clear','camera','viewport','side','dispose','mutated','wireframe']){
  const {owner,mesh,config,install,camera,deck,viewport,seen,run}=fixture();
  const original=mesh.geometry.index;
  if(reason==='depth')config.bits=16;
  if(reason==='compile')mesh.material.onBeforeCompile=()=>{};
  install(reason!=='disabled');
  if(reason==='partial')config.deckTriangles=299;
  if(reason==='side')config.afterReplay=()=>{deck.material.side=T.BackSide;};
  if(reason==='clear')config.afterDeck=()=>owner.clear(false,true,false);
  if(reason==='camera')config.afterDeck=()=>{camera.projectionMatrix.elements[0]+=.00001;};
  if(reason==='viewport')config.afterDeck=()=>{viewport.z--;};
  if(reason==='dispose')config.afterDeck=()=>mesh.geometry.dispose();
  if(reason==='mutated')config.afterDeck=()=>{mesh.geometry.attributes.position.needsUpdate=true;};
  if(reason==='wireframe')config.afterDeck=()=>{mesh.material.wireframe=true;};
  run();
  assert.equal(seen[0].index,original,reason);
  assert.equal(seen[0].start,47916,reason);assert.equal(seen[0].count,31692*3,reason);
 }
});

test('near water may rely only on this pass, original bridge, unchanged camera and an intact deck draw',()=>{
 for(const reason of ['valid','partial','depth','camera','viewport','dispose','moved']){
  const {owner,camera,deck,config,install,run,viewport}=fixture();
  const proven=()=>hasDeckDepth(owner,camera,deck,axis);
  install();
  assert.equal(proven(),false);
  if(reason==='partial')config.deckTriangles=299;
  let checks=0;
  config.afterReplay=()=>assert.equal(proven(),false);
  config.afterDeck=()=>{
   checks++;
   assert.equal(proven(),reason!=='partial');
   assert.equal(hasDeckDepth(owner,camera.clone(),deck,axis),false);
   assert.equal(hasDeckDepth(owner,camera,deck.clone(),axis),false);
   assert.equal(hasDeckDepth(owner,camera,deck,{...axis}),false);
   if(reason==='depth')owner.clear(false,true,false);
   if(reason==='camera')camera.matrixWorld.elements[13]+=.1;
   if(reason==='viewport')viewport.w--;
   if(reason==='dispose')deck.geometry.dispose();
   if(reason==='moved')deck.matrixWorld.elements[12]=10;
   assert.equal(proven(),reason==='valid',reason);
  };
  run();assert.equal(checks,1);
  assert.equal(proven(),false);
 }
});
