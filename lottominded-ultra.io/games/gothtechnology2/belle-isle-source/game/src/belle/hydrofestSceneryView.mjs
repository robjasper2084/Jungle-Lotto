import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {finishMacArthurConcrete} from './macArthurSurface.ts';
import {finishMacArthurRailings} from './macArthurRailFinish.ts';
import {addMacArthurSpandrels} from './macArthurSpandrels.ts';
import {canopyProfile} from './habitatPolicy.ts';
import {canopyTint} from './sunsetCanopy.ts';
import {loadHydroAssetBuffer,releaseHydroAssetBytes} from './hydrofestAssetBundle.mjs';

const BRIDGE=Object.freeze({path:'./dev-assets/hydrofest/macarthur-bridge.glb',bytes:10104436,sha256:'32dcd903e45aebaeab141ea23c002e9e202d50e7826c9f1f6cc1eff8da35806c',sourceGitBlob:'8319c6e16be404ac8316754e4459d1f864532220'});
const NATURE='./belle/nature/';
const CARD_SOURCES=Object.freeze({
 maple:{bytes:352775,gitBlob:'10204655109a91bbabe5ac463eca7eeafcd71275'},
 willow:{bytes:335945,gitBlob:'712280148137857402ad1e0b34c0097c2d683085'},
 birch:{bytes:289933,gitBlob:'004291ab88b2b8b7b9e1809cf1ddaa4126989e16'},
 pine:{bytes:297193,gitBlob:'4dd1b699fd1ad8113a84425d7803aec5cbe8db21'}
});
async function exactBytes(path,{bytes,sha256,gitBlob}){
 const buffer=await loadHydroAssetBuffer(path);releaseHydroAssetBytes(path);
 if(buffer.byteLength!==bytes)throw Error('Scenery asset size changed: '+path);
 let input=buffer;
 if(gitBlob){const header=new TextEncoder().encode('blob '+buffer.byteLength+'\0'),blob=new Uint8Array(header.length+buffer.byteLength);blob.set(header);blob.set(new Uint8Array(buffer),header.length);input=blob;}
 const digest=Array.from(new Uint8Array(await crypto.subtle.digest(gitBlob?'SHA-1':'SHA-256',input)),x=>x.toString(16).padStart(2,'0')).join('');
 if(digest!==(gitBlob??sha256))throw Error('Scenery source identity changed: '+path);return buffer;
}
function disposeScene(root){
 const geometries=new Set(),materials=new Set(),textures=new Set();root.traverse(o=>{if(o.geometry)geometries.add(o.geometry);for(const m of o.material?(Array.isArray(o.material)?o.material:[o.material]):[]){materials.add(m);for(const t of Object.values(m))if(t?.isTexture)textures.add(t);}if(o.isInstancedMesh)o.dispose();});
 root.removeFromParent();for(const g of geometries)g.dispose();for(const m of materials)m.dispose();for(const t of textures)t.dispose();
}
const triangles=root=>{let n=0;root.traverse(o=>{if(o.isMesh)n+=(o.geometry.index?.count??o.geometry.attributes.position.count)/3;});return n;};
async function loadMacArthur(map){
 const bytes=await exactBytes(BRIDGE.path,BRIDGE),asset=await new GLTFLoader().parseAsync(bytes,'./dev-assets/hydrofest/'),root=asset.scene,original=[];
 root.traverse(o=>{if(o.isMesh)original.push(o);});
 if(original.length!==5||original.some(o=>!/^MacArthur[ _]/.test(o.name))||triangles(root)!==154088){disposeScene(root);throw Error('Unexpected MacArthur display subset');}
 const before=new Set(original.flatMap(o=>Array.isArray(o.material)?o.material:[o.material]));
 finishMacArthurConcrete(root);finishMacArthurRailings(root);
 // Use the same concrete side faces as the existing Belle Isle world.
 addMacArthurSpandrels(root,map.bridge);
 const after=new Set();root.traverse(o=>{if(!o.isMesh)return;o.castShadow=true;o.receiveShadow=true;o.geometry.computeBoundingSphere();for(const m of Array.isArray(o.material)?o.material:[o.material]){after.add(m);if(m.map)m.map.anisotropy=4;}});
 // The surface decorators clone their targets; dispose only unreferenced
 // material containers, retaining the textures used by the decorated copies.
 for(const m of before)if(!after.has(m))m.dispose();
 root.name='MacArthur Bridge · original authored crossing';root.updateMatrixWorld(true);root.traverse(o=>{o.matrixAutoUpdate=false;});
 return {group:root,stats:{verified:true,sourceGitBlob:BRIDGE.sourceGitBlob,bytes:BRIDGE.bytes,sourceMeshes:original.length,detailMeshes:root.children.length-original.length,meshes:root.children.length,sourceTriangles:154088,triangles:triangles(root)}};
}
function pointInside(x,z,ring){
 let inside=false;for(let i=0,j=ring.length-1;i<ring.length;j=i++){const a=ring[i],b=ring[j];if((a[1]>z)!==(b[1]>z)&&x<(b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0])inside=!inside;}return inside;
}
function polygon(ring){return {ring,x0:Math.min(...ring.map(p=>p[0])),x1:Math.max(...ring.map(p=>p[0])),z0:Math.min(...ring.map(p=>p[1])),z1:Math.max(...ring.map(p=>p[1]))};}
const contains=(p,poly)=>p.x>=poly.x0&&p.x<=poly.x1&&p.z>=poly.z0&&p.z<=poly.z1&&pointInside(p.x,p.z,poly.ring);

/** Original mapped sites only. The preview has a flat display ground, so the
 * source x/z, species, crown scale, yaw and tint survive; display roots sit on
 * that visible plane. This does not edit the source plan or tree colliders. */
export function selectHydroTreeSites(map,plan,course){
 if(course.synthetic)return [];
 if(!Array.isArray(plan?.trees)||!Array.isArray(map?.island)||!Array.isArray(map?.mainland))throw Error('Mapped tree sites unavailable');
 const land=[map.island,map.mainland,...(map.outerIslets??[]).map(p=>p.points)].map(polygon),water=(map.water??[]).map(w=>({shell:polygon(w.points),holes:(w.holes??[]).map(polygon)}));
 return plan.trees.filter(p=>{
  if(!CARD_SOURCES[p.id]||![p.x,p.z,p.scale,p.yaw,p.tint].every(Number.isFinite)||p.scale<=0||p.scale>4||(p.heightScale!==undefined&&(!Number.isFinite(p.heightScale)||p.heightScale<=0||p.heightScale>4)))return false;
  if(!land.some(poly=>contains(p,poly))||water.some(w=>contains(p,w.shell)&&!w.holes.some(h=>contains(p,h))))return false;
  const q=course.toLocal(p),nearest=Math.hypot(q.x,q.z-Math.max(-course.straightM/2,Math.min(course.straightM/2,q.z)));
  return nearest>course.radiusM+course.widthM/2+3;
 });
}
async function loadTreeCards(map,course,{groundY,maxAnisotropy}){
 const [manifestBytes,planBytes]=await Promise.all([
  exactBytes(NATURE+'manifest.json',{bytes:3220,gitBlob:'3bcbc0e6f3eafe0ac7ed61527cb0f72fd1718d10'}),
  exactBytes(NATURE+'placements.json',{bytes:1080179,gitBlob:'bb3185d428998b28a678bf9b2c3e113f0c77668b'})
 ]),decode=bytes=>JSON.parse(new TextDecoder().decode(bytes)),manifest=decode(manifestBytes),sites=selectHydroTreeSites(map,decode(planBytes),course),root=new T.Group(),species=[];
 root.name='Mapped Detroit shoreline trees';
 try{
  for(const entry of manifest.trees){
   const plants=sites.filter(p=>p.id===entry.id);if(!plants.length)continue;
   if(entry.card!==entry.id+'-far.png'||!Number.isFinite(entry.cardSize)||entry.cardSize<4||entry.cardSize>40||!Array.isArray(entry.cardCenter)||entry.cardCenter.length!==3||!entry.cardCenter.every(Number.isFinite))throw Error('Unexpected tree atlas definition');
   const bytes=await exactBytes(NATURE+entry.card,CARD_SOURCES[entry.id]),url=URL.createObjectURL(new Blob([bytes],{type:'image/png'}));let texture;
   try{texture=await new T.TextureLoader().loadAsync(url);}finally{URL.revokeObjectURL(url);}
   texture.colorSpace=T.SRGBColorSpace;texture.anisotropy=Math.max(1,Math.min(4,maxAnisotropy));
   const a=new T.PlaneGeometry(entry.cardSize,entry.cardSize),b=a.clone().rotateY(Math.PI/2),geometry=mergeGeometries([a,b]);a.dispose();b.dispose();if(!geometry){texture.dispose();throw Error('Tree card geometry unavailable');}
   geometry.translate(...entry.cardCenter);
   const material=new T.MeshBasicMaterial({map:texture,alphaTest:.30,alphaToCoverage:true,side:T.DoubleSide,toneMapped:true,fog:true});
   const mesh=new T.InstancedMesh(geometry,material,plants.length),dummy=new T.Object3D(),color=new T.Color();mesh.name='Mapped '+entry.id+' tree crowns';
   plants.forEach((p,i)=>{const g=canopyProfile(p),leaning=p.id==='willow'||p.id==='birch',tilt=leaning?.035*Math.sin(p.x*.017+p.z*.013):0,spread=(leaning?1.06:1)*1.09;
    dummy.position.set(p.x,groundY,p.z);dummy.rotation.set(tilt,p.yaw,tilt*.63);dummy.scale.set(p.scale*g.width*spread,p.scale*(p.heightScale??1)*g.height,p.scale*g.width*spread);dummy.updateMatrix();mesh.setMatrixAt(i,dummy.matrix);
    const c=canopyTint(p.tint,p.canopyTone);mesh.setColorAt(i,color.setRGB(c[0]*g.tint,c[1]*g.tint,c[2]*g.tint));
   });mesh.computeBoundingBox();mesh.computeBoundingSphere();mesh.matrixAutoUpdate=false;root.add(mesh);species.push({id:entry.id,instances:plants.length});
  }
 }catch(error){disposeScene(root);throw error;}
 return {group:root,stats:{instances:sites.length,batches:species.length,species,groundY,source:'Original Belle Isle placements and species atlases',representation:'Crossed photographic distant-tree cards'}};
}

/** Material-only variation for the existing mapped land shapes. Derivative
 * filtering removes subpixel grain; no extra pass, texture or terrain mesh. */
export function createHydroGroundMaterial(_options={}){
 const material=new T.MeshStandardMaterial({name:'Detroit riverfront grass and soil',color:0x667657,roughness:1,metalness:0,side:T.DoubleSide});
 material.onBeforeCompile=shader=>{
  shader.vertexShader='varying vec3 hydroGroundWorld;\n'+shader.vertexShader.replace('#include <worldpos_vertex>','#include <worldpos_vertex>\nhydroGroundWorld=(modelMatrix*vec4(transformed,1.)).xyz;');
  shader.fragmentShader='varying vec3 hydroGroundWorld;\n'+shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
vec2 groundP=hydroGroundWorld.xz;
float groundPatch=.5+.23*sin(dot(groundP,vec2(.031,.019)))+.17*sin(dot(groundP,vec2(-.053,.027)));
float groundSoil=smoothstep(.57,.84,.5+.25*sin(dot(groundP,vec2(.079,.051)))+.25*sin(dot(groundP,vec2(-.023,.093))));
float groundFootprint=length(fwidth(groundP));
float groundFine=1.-smoothstep(.15,.8,groundFootprint);
float groundGrain=fract(sin(dot(floor(groundP*5.),vec2(12.9898,78.233)))*43758.5453);
diffuseColor.rgb*=mix(.70,1.14,groundPatch);
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.15,.126,.08),groundSoil*.28);
diffuseColor.rgb*=1.+(groundGrain-.5)*.15*groundFine;
`);
 };
 material.customProgramCacheKey=()=>'hydrofest-mapped-ground-v1';return material;
}

export async function createHydroScenery(map,course,{groundY=.12,maxAnisotropy=4}={}){
 const group=new T.Group(),stats={bridge:null,trees:null},errors=[];group.name='Detroit Hydrofest original scenery';
 if(course.synthetic)return {group,stats,errors,dispose(){disposeScene(group);}};
 if(!Number.isFinite(groundY)||!Number.isFinite(maxAnisotropy))throw Error('Invalid scenery display configuration');
 const results=await Promise.allSettled([loadMacArthur(map),loadTreeCards(map,course,{groundY,maxAnisotropy})]);
 for(let i=0;i<results.length;i++){const key=i===0?'bridge':'trees',result=results[i];if(result.status==='fulfilled'){group.add(result.value.group);stats[key]=result.value.stats;}else errors.push(key+': '+String(result.reason));}
 return {group,stats,errors,dispose(){disposeScene(group);}};
}
