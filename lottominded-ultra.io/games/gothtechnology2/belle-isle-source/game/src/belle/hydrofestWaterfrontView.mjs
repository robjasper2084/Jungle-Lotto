import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {dressDetroitSkyline} from './skylineMaterials.ts';
import {loadHydroAssetBuffer,releaseHydroAssetBytes} from './hydrofestAssetBundle.mjs';
import {WATERFRONT_ASSETS,isWaterfrontMesh,waterfrontLocalBoundsAllowed,planWaterfrontBuildings} from './hydrofestWaterfront.mjs';
function disposeTree(root){
 const g=new Set(),m=new Set(),t=new Set();root.traverse(o=>{if(o.geometry)g.add(o.geometry);for(const v of o.material?(Array.isArray(o.material)?o.material:[o.material]):[]){m.add(v);for(const x of Object.values(v))if(x?.isTexture)t.add(x);}});for(const x of g)x.dispose();for(const x of m)x.dispose();for(const x of t)x.dispose();
}
async function loadAsset(def,course){
 const bytes=await loadHydroAssetBuffer(def.path);releaseHydroAssetBytes(def.path);
 if(bytes.byteLength!==def.bytes)throw Error(def.id+' asset size changed');
 // Git's blob identity includes its header; verify exact previously reviewed source.
 const header=new TextEncoder().encode('blob '+bytes.byteLength+'\0'),full=new Uint8Array(header.length+bytes.byteLength);full.set(header);full.set(new Uint8Array(bytes),header.length);
 const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-1',full)),x=>x.toString(16).padStart(2,'0')).join('');
 if(digest!==def.gitBlob)throw Error(def.id+' asset source changed');
 const gltf=await new GLTFLoader().parseAsync(bytes,'./belle/'),original=gltf.scene,selected=new T.Group();original.updateMatrixWorld(true);const meshes=[];
 original.traverse(o=>{if(o.isMesh&&isWaterfrontMesh(def.id,o.name))meshes.push(o);});
 if(!meshes.length){disposeTree(original);throw Error(def.id+' missing exterior groups');}
 const vertex=new T.Vector3();
 for(const o of meshes){const attr=o.geometry.attributes.position;let x0=Infinity,x1=-Infinity,z0=Infinity,z1=-Infinity;
  for(let i=0;i<attr.count;i++){vertex.fromBufferAttribute(attr,i).applyMatrix4(o.matrixWorld);const p=course.toLocal(vertex);x0=Math.min(x0,p.x);x1=Math.max(x1,p.x);z0=Math.min(z0,p.z);z1=Math.max(z1,p.z);}
  if(!waterfrontLocalBoundsAllowed({x0,x1,z0,z1},course)){disposeTree(original);throw Error(def.id+' exterior vertices cross corridor: '+o.name);}
 }
 // Preserve original world transforms, geometry and textures. Only curated,
 // visible exterior groups enter the preview; omit indoor/riverbank geometry.
 const retainedG=new Set(),retainedM=new Set(),retainedT=new Set();
 for(const o of meshes){const n=o.clone(false);n.matrix.copy(o.matrixWorld);n.matrixAutoUpdate=false;n.castShadow=false;n.receiveShadow=false;selected.add(n);retainedG.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:[o.material]){retainedM.add(m);for(const t of Object.values(m))if(t?.isTexture)retainedT.add(t);}}
 const g=new Set(),m=new Set(),t=new Set();original.traverse(o=>{if(o.geometry&&!retainedG.has(o.geometry))g.add(o.geometry);for(const v of o.material?(Array.isArray(o.material)?o.material:[o.material]):[]){if(!retainedM.has(v))m.add(v);for(const x of Object.values(v))if(x?.isTexture&&!retainedT.has(x))t.add(x);}});for(const x of g)x.dispose();for(const x of m)x.dispose();for(const x of t)x.dispose();
 selected.name='Original Detroit '+def.id+' exterior assets';return {group:selected,meshes:meshes.length};
}
function facadeBatch(buildings,omitYacht){
 const group=new T.Group(),batches=new Map(),colors={brick:0x967c69,concrete:0xa9aaa1,stone:0xaeb3b0,glass:0x6b95a6,default:0x9b9a91};let count=0;
 for(const b of buildings){if(omitYacht&&b.id==='264321737')continue;const p=b.points,shape=new T.Shape();p.forEach(([x,z],i)=>i?shape.lineTo(x,-z):shape.moveTo(x,-z));shape.closePath();
  const g=new T.ExtrudeGeometry(shape,{depth:b.height,bevelEnabled:false,steps:1});g.rotateX(-Math.PI/2);g.translate(0,.12,0);
  const kind=Object.hasOwn(colors,b.material)?b.material:'default';if(!batches.has(kind))batches.set(kind,[]);batches.get(kind).push(g);count++;
 }
 for(const [kind,geos] of batches){const merged=mergeGeometries(geos,false);for(const g of geos)g.dispose();if(!merged)throw Error('Mapped facade merge failed');const material=new T.MeshStandardMaterial({color:colors[kind],roughness:.88,name:kind==='glass'?'Detroit reflective blue glass':kind==='brick'?'Detroit brick':'Detroit limestone'}),mesh=new T.Mesh(merged,material);mesh.name='Mapped Detroit '+kind+' facades';group.add(mesh);}
 return {group,count};
}
export async function createHydroWaterfront(map,course,{night={value:0}}={}){
 const root=new T.Group(),results=await Promise.allSettled(WATERFRONT_ASSETS.map(def=>loadAsset(def,course))),loaded=[],errors=[];
 for(let i=0;i<results.length;i++){const r=results[i],def=WATERFRONT_ASSETS[i];if(r.status==='fulfilled'){root.add(r.value.group);loaded.push({id:def.id,meshes:r.value.meshes});}else errors.push(def.id+': '+String(r.reason));}
 const facades=facadeBatch(planWaterfrontBuildings(map,course),loaded.some(x=>x.id==='yacht'));root.add(facades.group);
 // Same continuous window, stone and blue-glass finish as the existing game;
 // world-space facade detail keeps every source silhouette and building site.
 dressDetroitSkyline(root,night);
 root.name='Mapped Detroit waterfront architecture';return {group:root,loaded,errors,facades:facades.count,dispose(){root.removeFromParent();disposeTree(root);}};
}
