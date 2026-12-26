import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from 'three';
import {addMacArthurSpandrels} from './macArthurSpandrels.ts';
import {cullMacArthurSpans} from './macArthurSpanCulling.ts';
import {spanMirror} from './spanMirror.mjs';

test('bridge arches preserve every vertex bit, triangle and original picking face',()=>{
 const bridge=JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8')).bridge;
 const root=new T.Group();addMacArthurSpandrels(root,bridge);
 const mesh=root.children[0] as T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>,source=mesh.geometry;
 const p=source.getAttribute('position'),a=new T.Vector3().fromBufferAttribute(p,0);
 const b=new T.Vector3().fromBufferAttribute(p,1),c=new T.Vector3().fromBufferAttribute(p,2);
 const midpoint=a.clone().add(b).add(c).multiplyScalar(1/3);
 const normal=new T.Triangle(a,b,c).getNormal(new T.Vector3());
 const ray=new T.Raycaster(midpoint.clone().addScaledVector(normal,.02),normal.clone().negate(),0,.1);
 const before=ray.intersectObject(mesh,false);assert(before.length>0);
 cullMacArthurSpans(root);
 const display=mesh.geometry,index=display.getIndex()!;
 assert.notEqual(source,display);assert.equal(index.count,p.count);assert(display.attributes.position.count<p.count);
 for(const attr of Object.keys(source.attributes)){
  const input=source.getAttribute(attr) as T.BufferAttribute,packed=display.getAttribute(attr) as T.BufferAttribute;
  const original=new Uint32Array(input.array.buffer,input.array.byteOffset,input.array.length);
  const compact=new Uint32Array(packed.array.buffer,packed.array.byteOffset,packed.array.length);
  const expanded=new Uint32Array(original.length);
  for(let i=0;i<index.count;i++){
   const at=index.getX(i)*input.itemSize;
   expanded.set(compact.subarray(at,at+input.itemSize),i*input.itemSize);
  }
  assert.deepEqual(expanded,original,attr);
 }
 assert.deepEqual(ray.intersectObject(mesh,false),before);
 assert.deepEqual(display.boundingSphere,source.boundingSphere);
});

test('the real bridge mirror trims only invisible arch blocks and keeps its own draw range',()=>{
 const bridge=JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8')).bridge;
 const world=new T.Scene(),root=new T.Group(),copies=new Map<T.Mesh,T.Mesh>();
 world.userData.dayProbe={islandPhoto:{value:1}};
 addMacArthurSpandrels(root,bridge);
 const arch=root.children[0] as T.Mesh,original=arch.geometry;
 const camera=new T.PerspectiveCamera(60,1.6,.08,22000);
 let target:T.WebGLRenderTarget|null=null,draws=0,trimmed=0,wide=false;
 const adapter={
  xr:{enabled:false,isPresenting:false},shadowMap:{autoUpdate:true,needsUpdate:true},capabilities:{maxTextureSize:4096},
  domElement:{addEventListener(){}},state:{buffers:{depth:{setMask(){}}}},
  getClearAlpha:()=>1,setClearAlpha(){},getRenderTarget:()=>target,setRenderTarget(t:T.WebGLRenderTarget|null){target=t;},
  render(scene:T.Scene,reflected:T.Camera){
   assert(target);assert.equal(target.width,wide?1536:768);assert.equal(target.height,target.width/2);
   assert.notEqual(reflected,camera);assert(reflected.position.y<0);
   scene.updateMatrixWorld(true);
   const copy=scene.children.find(o=>o instanceof T.Mesh) as T.Mesh;
   assert(copies.get(arch)===copy,'mirror has no registered arch copy');assert.equal(copy.material,arch.material);
   assert(!Array.isArray(copy.material));
   const g=copy.geometry;
   assert.notEqual(g,original);assert.notEqual(g,arch.geometry);
   assert.equal(g.index,arch.geometry.index);
   for(const key of ['position','normal','uv'])assert.equal(g.attributes[key],arch.geometry.attributes[key]);
   const args=[renderer,scene,reflected,g,copy.material,null!] as const;
   copy.onBeforeRender(...args);
   const {start,count}=g.drawRange;
   assert.equal(start%3,0);assert.equal(count%3,0);assert(start+count<=original.attributes.position.count);
   assert.deepEqual(arch.geometry.drawRange,{start:0,count:Infinity});
   // Test the original corners in homogeneous clip space, independently
   // of the implementation's local bounding boxes and cached frustum.
   const clip=reflected.projectionMatrix.clone().multiply(reflected.matrixWorldInverse).multiply(copy.matrixWorld);
   const pos=original.attributes.position,v=new T.Vector4();
   function outside(i:number){
    v.set(pos.getX(i),pos.getY(i),pos.getZ(i),1).applyMatrix4(clip);
    const {x,y,z,w}=v;
    return +(x< -w)|+(x>w)<<1|+(y< -w)<<2|+(y>w)<<3|+(z< -w)<<4|+(z>w)<<5;
   }
   for(let i=0;i<pos.count;i+=3){
    if(i>=start&&i<start+count)continue;
    assert(outside(i)&outside(i+1)&outside(i+2),'mirror removed a potentially visible triangle');
   }
   if(count<pos.count)trimmed++;
   draws++;
   copy.onAfterRender(...args);
   assert.deepEqual(g.drawRange,{start:0,count:Infinity});
   assert.deepEqual(original.drawRange,{start:0,count:Infinity});
  }
 };
 const renderer=adapter as unknown as T.WebGLRenderer;
 const render=spanMirror(world,root,renderer,copies);
 cullMacArthurSpans(root,undefined,copies);
 for(const ultra of [false,true]){
  wide=ultra;
  const before=trimmed;
  for(const [x,z,dir] of [[191,336,1],[311,562,1],[390,707,-1],[311,562,-1]]){
   camera.position.set(x,12,z);camera.lookAt(x+34*dir,5,z+61*dir);
   render(camera,new T.Vector3(1,1,0),ultra?'ultra':'high',ultra);
   assert.equal(target,null);assert(adapter.shadowMap.needsUpdate);
  }
  assert(trimmed>before);
 }
 assert.equal(draws,8);
});

test('indexed mirror keeps authored order and falls back outside its static reflection pass',()=>{
 const geometry=new T.BufferGeometry(),material=new T.MeshStandardMaterial();
 const positions:number[]=[],indices:number[]=[];
 for(const x of [120,0,-120]){
  const i=positions.length/3;
  positions.push(x-1,0,-4,x+1,0,-4,x,1,-4);
  for(let j=0;j<64;j++)indices.push(i,i+1,i+2);
 }
 geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));geometry.setIndex(indices);
 const main=new T.Mesh(geometry,material),copy=new T.Mesh(geometry,material);
 main.name='MacArthur mirrored test spans';
 copy.position.x=20;copy.updateMatrixWorld();
 cullMacArthurSpans(main,undefined,new Map([[main,copy]]));
 assert.equal(copy.geometry.index,geometry.index);assert.equal(copy.geometry.attributes.position,geometry.attributes.position);
 assert.notEqual(copy.geometry,geometry);assert.notEqual(copy.geometry,main.geometry);
 const camera=new T.OrthographicCamera(-2,2,2,-2,.1,10),scene=new T.Scene();
 let target=true;
 const renderer={xr:{isPresenting:false},getRenderTarget:()=>target?{}:null};
 function check(x:number,start:number,count:number){
  camera.position.x=x;camera.updateMatrixWorld();
  const args=[renderer as unknown as T.WebGLRenderer,scene,camera,copy.geometry,material,null!] as const;
  copy.onBeforeRender(...args);
  assert.deepEqual(copy.geometry.drawRange,{start,count});
  assert.deepEqual(main.geometry.drawRange,{start:0,count:Infinity});
  assert.deepEqual(geometry.drawRange,{start:0,count:Infinity});
  copy.onAfterRender(...args);assert.deepEqual(copy.geometry.drawRange,{start:0,count:Infinity});
 }
 check(20,192,192);check(140,0,192);check(-100,384,192);check(80,0,0);
 target=false;check(20,0,Infinity);target=true;
 renderer.xr.isPresenting=true;check(20,0,Infinity);renderer.xr.isPresenting=false;
 material.displacementMap=new T.Texture();check(20,0,Infinity);
});

test('the original two-call world setup binds each reflection to its own bridge exactly once',async()=>{
 const {takeSpanMirrorCopies}=await import('./spanMirror.mjs');
 const bridge=JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8')).bridge;
 const a=new T.Group(),b=new T.Group(),world=new T.Scene(),renderer={} as T.WebGLRenderer;
 addMacArthurSpandrels(a,bridge);addMacArthurSpandrels(b,bridge);
 const first=a.children[0] as T.Mesh,second=b.children[0] as T.Mesh;
 const left=new Map<T.Mesh,T.Mesh>(),right=new Map<T.Mesh,T.Mesh>();
 spanMirror(world,a,renderer,left);spanMirror(world,b,renderer,right);
 const copy=left.get(first)!,other=right.get(second)!;
 assert.equal(copy.geometry,first.geometry);assert.equal(other.geometry,second.geometry);
 const original=first.geometry;
 cullMacArthurSpans(a);
 assert.notEqual(copy.geometry,original,'the original world call must still install reflection ranges');
 assert.equal(other.geometry,second.geometry);
 const originalB=second.geometry;
 cullMacArthurSpans(b);
 assert.notEqual(other.geometry,originalB);
 assert.deepEqual(copy.geometry.drawRange,{start:0,count:Infinity});
 assert.deepEqual(other.geometry.drawRange,{start:0,count:Infinity});
 assert.equal(takeSpanMirrorCopies(a),undefined);
 assert.equal(takeSpanMirrorCopies(b),undefined);
 const plain=new T.Group();
 const arch=new T.Mesh(original,first.material);arch.name=first.name;plain.add(arch);
 spanMirror(world,plain,renderer);
 assert.equal(takeSpanMirrorCopies(plain)?.get(arch)?.geometry,original);
 assert.equal(takeSpanMirrorCopies(plain),undefined);
});
