import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {caughtFish} from './fishingModels.ts';
import {FISH} from './fishingPlan.ts';

type Shoal={x:number,z:number,y:number,kind:number,seed:number};
// One instanced draw per species. Reuse the fishing models' anatomy and
// markings, dropping fin rays and reducing tessellation at swimming scale.
export function swimFish(scene:T.Scene){
 const time={value:0},dummy=new T.Object3D();
 const coat=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.46});
 coat.onBeforeCompile=s=>{
  s.uniforms.swimTime=time;
  s.vertexShader='uniform float swimTime;\n'+s.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
   transformed.z+=pow(max(0.,.14-position.x),2.)*.24*sin(swimTime*11.+position.x*6.+instanceMatrix[3].x);
  `);
 };
 const source=caughtFish(true).group;
 let banks:T.InstancedMesh[];
 try{
  banks=source.children.map((fish,i)=>{
   const parts:T.BufferGeometry[]=[];
   try{
    fish.scale.setScalar(1);fish.updateMatrixWorld(true);
    fish.traverse(o=>{
     if(!(o instanceof T.Mesh))return;
     const g:T.BufferGeometry=o.geometry.index?o.geometry.toNonIndexed():o.geometry.clone();
     g.applyMatrix4(o.matrixWorld);g.deleteAttribute('uv');
     if(!g.hasAttribute('color')){
      const c=new Float32Array(g.attributes.position.count*3);
      for(let k=0;k<c.length;k+=3)o.material.color.toArray(c,k);
      g.setAttribute('color',new T.BufferAttribute(c,3));
     }
     parts.push(g);
    });
    const mesh=new T.InstancedMesh(mergeGeometries(parts)!,coat,60);
    mesh.name=FISH[i].name+' · swimming';mesh.count=0;scene.add(mesh);
    return mesh;
   }finally{
    // mergeGeometries owns fresh buffers; transformed construction copies are private.
    for(const geometry of parts)geometry.dispose();
   }
  });
 }finally{
  // This private hierarchy never enters the scene. Its materials may reference
  // shared skin textures, which remain owned by their existing asset cache.
  const geometries=new Set<T.BufferGeometry>(),materials=new Set<T.Material>();
  source.traverse(object=>{
   if(object instanceof T.Mesh||object instanceof T.Line){
    geometries.add(object.geometry);
    for(const material of Array.isArray(object.material)?object.material:[object.material])materials.add(material);
   }
  });
  for(const geometry of geometries)geometry.dispose();
  for(const material of materials)material.dispose();
 }
 let last=-Infinity;
 return (t:number,groups:Shoal[])=>{
  time.value=t;
  if(groups.length&&Math.abs(t-last)<1/15)return;
  last=groups.length?t:-Infinity;
  for(const m of banks)m.count=0;
  for(const {x,z,y,kind,seed} of groups){
   const m=banks[kind],large=kind%2===1;
   for(let i=0,n=large?2:12;i<n&&m.count<60;i++){
    const a=t*(large?.14:.29)+seed+i*.129+.17*Math.sin(i*3.8);
    const r=1.4+(i%3)*.35+.12*Math.sin(t*.5+i);
    dummy.position.set(x+Math.cos(a)*r,y+.12*Math.sin(i*1.4+t*.66),z+Math.sin(a)*r);
    dummy.rotation.set(0,-a-Math.PI/2,.05*Math.cos(t*.66+i*1.4));
    dummy.scale.setScalar(FISH[kind].cm/121*(large?1.24:.70+.067*(i%5)));
    dummy.updateMatrix();m.setMatrixAt(m.count++,dummy.matrix);
   }
  }
  for(const m of banks){
   m.visible=m.count>0;
   if(m.visible){m.instanceMatrix.needsUpdate=true;m.computeBoundingSphere()}
  }
 };
}
