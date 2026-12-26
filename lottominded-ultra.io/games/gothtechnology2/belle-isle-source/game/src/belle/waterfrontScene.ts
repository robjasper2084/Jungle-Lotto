import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import * as T from 'three';
import layout from './waterfrontLayout.json';
import {connectSouthPier} from './southPierScene.ts';
import {stageStartupModel} from './startupAssets.ts';
import {cacheStaticLocalTransform} from './staticLocalTransform.ts';
import type {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
export async function addWaterfront(scene:T.Scene,loader:GLTFLoader,loadModel=stageStartupModel('./belle/waterfront-detail.glb',false)){
 const [asset,lights]=await Promise.all([loadModel(loader),fetch('./belle/waterfront-lamps.json').then(r=>{if(!r.ok)throw Error('Waterfront lighting missing');return r.json();})]);
 connectSouthPier(asset.scene);
 const clubRails:T.Object3D[]=[];asset.scene.traverse(o=>{if(/Waterfront_1071929(34|40).*enamel/.test(o.name))clubRails.push(o);});for(const o of clubRails)o.removeFromParent();
 // The real club approach bridges have pale masonry balustrades.
 const railMaterial=new T.MeshStandardMaterial({name:'Boat Club bridge ivory balustrade',color:0xd2cfc2,roughness:.86});
 for(const b of layout.bridges.filter(b=>['107192934','107192940'].includes(b.id))){const a=b.points[0],z=b.points[1],dx=z[0]-a[0],dz=z[1]-a[1],length=Math.hypot(dx,dz),yaw=Math.atan2(dx,dz),g=new T.Group();g.name='Boat Club mapped approach balustrade';g.position.set((a[0]+z[0])/2,2,(a[1]+z[1])/2);g.rotation.y=yaw;for(const side of [-1,1]){for(const y of [.13,1.0]){const rail=new T.Mesh(new T.BoxGeometry(.16,.15,length),railMaterial);rail.position.set(side*1.22,y,0);g.add(rail);}for(let v=-length/2;v<=length/2;v+=.46){const post=new T.Mesh(new T.BoxGeometry(.10,.78,.1),railMaterial);post.position.set(side*1.22,.56,v);g.add(post);}}g.updateMatrixWorld(true);const geometries=g.children.map(o=>(o as T.Mesh).geometry.clone().applyMatrix4(o.matrixWorld));const mesh=new T.Mesh(mergeGeometries(geometries)!,railMaterial);mesh.name=g.name;asset.scene.add(mesh);geometries.forEach(geo=>geo.dispose());g.children.forEach(o=>(o as T.Mesh).geometry.dispose());}
 // Pier edits and rail placement are complete. Night lighting, visibility
 // and moving ancestors do not change any of these local transforms.
 asset.scene.traverse(cacheStaticLocalTransform);
 asset.scene.updateMatrixWorld(true);
 const meshes:{mesh:T.Mesh;center:T.Vector3;radius:number}[]=[],bulbs=new Set<T.MeshStandardMaterial>();
 asset.scene.traverse(o=>{const m=o as T.Mesh;if(!m.isMesh)return;m.receiveShadow=true;m.castShadow=false;m.geometry.computeBoundingSphere();meshes.push({mesh:m,center:m.geometry.boundingSphere!.center.clone().applyMatrix4(m.matrixWorld),radius:m.geometry.boundingSphere!.radius});for(const mat of (Array.isArray(m.material)?m.material:[m.material]) as T.MeshStandardMaterial[]){mat.side=T.DoubleSide;if(mat.name==='Pier warm lamp lenses'){bulbs.add(mat);mat.toneMapped=false;}if(mat.map&&/Higgsfield/.test(mat.name)){mat.bumpMap=mat.map;mat.bumpScale=.008;}}});scene.add(asset.scene);
 // Fixed pools are part of the night lighting, never triggered by player proximity.
 const canvas=document.createElement('canvas');canvas.width=canvas.height=64;const ctx=canvas.getContext('2d')!;const gradient=ctx.createRadialGradient(32,32,0,32,32,32);gradient.addColorStop(0,'rgba(255,223,154,.32)');gradient.addColorStop(.45,'rgba(255,223,154,.15)');gradient.addColorStop(1,'rgba(255,223,154,0)');ctx.fillStyle=gradient;ctx.fillRect(0,0,64,64);const poolMaterial=new T.MeshBasicMaterial({map:new T.CanvasTexture(canvas),transparent:true,depthWrite:false,blending:T.AdditiveBlending,opacity:0});const poolGeometry=new T.PlaneGeometry(3,9);poolGeometry.rotateX(-Math.PI/2);const pools=new T.InstancedMesh(poolGeometry,poolMaterial,lights.lamps.length);const dummy=new T.Object3D();lights.lamps.forEach((p:{x:number;z:number},i:number)=>{let best=Infinity,cx=p.x,cz=p.z,yaw=0;for(const pier of layout.piers)for(let j=1;j<pier.points.length;j++){const a=pier.points[j-1],b=pier.points[j],dx=b[0]-a[0],dz=b[1]-a[1],t=Math.max(0,Math.min(1,((p.x-a[0])*dx+(p.z-a[1])*dz)/(dx*dx+dz*dz))),x=a[0]+dx*t,z=a[1]+dz*t,d=Math.hypot(p.x-x,p.z-z);if(d<best){best=d;cx=x;cz=z;yaw=Math.atan2(dx,dz);}}dummy.position.set(cx,2.057,cz);dummy.rotation.y=yaw;dummy.updateMatrix();pools.setMatrixAt(i,dummy.matrix);});pools.computeBoundingSphere();pools.name='Persistent fishing pier light pools';scene.add(pools);
 cacheStaticLocalTransform(pools);
 return {stats:{meshes:meshes.length,lamps:lights.lamps.length},update(x:number,z:number,night:number){for(const item of meshes){const distance=Math.hypot(x-item.center.x,z-item.center.z);item.mesh.visible=distance<650+item.radius;item.mesh.castShadow=item.mesh.visible&&distance<90+item.radius;}for(const m of bulbs){m.emissive.setRGB(1,.72,.3);m.emissiveIntensity=.12+night*2.2;}poolMaterial.opacity=night;}};
}
