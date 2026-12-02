import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {YACHT,yachtWorld} from './yachtClub.ts';
import {getWorldWeather} from './weatherRegistry.ts';
import {getDisplayedWater,newWaterPose,fixedWaterPose,type DisplayedWaterSurface} from './displayedWater.ts';
import {registerSharedGeometryShader} from './sharedGeometryBuffers.ts';
import {inheritAtmosphereProgram} from './atmosphereProgramIdentity.ts';
import {DRY_MARITIME_FRAME,installMaritimeMaterial,maritimeConditions,maritimeFlagGeometry,maritimeIdentityVariant,maritimeSurface,observeMaritime} from './maritimePresentation.ts';

export const MARINA_BOATS=YACHT.boats.map((boat,index)=>{const p=yachtWorld(boat.u,boat.v);return {...boat,index,x:p.x,z:p.z,heading:boat.yaw-YACHT.angle};});
export const MARINA_VARIANTS=MARINA_BOATS.map(boat=>maritimeIdentityVariant('DYC berth '+boat.index+' '+boat.kind,boat.x,boat.z));
type Owner={index:number;x:number;z:number;length:number;width:number};
/** Each original boat triangle receives one deterministic owner. Reject a bad
 * association instead of bending a pier/building or a face between two boats. */
export function assignMarinaOwners(geometry:T.BufferGeometry,boats:readonly Owner[]=MARINA_BOATS){
 const positions=geometry.getAttribute('position'),owners=new Float32Array(positions.count),pivots=new Float32Array(positions.count*2),counts=new Uint32Array(boats.length);
 for(let i=0;i<positions.count;i++){
  const x=positions.getX(i),z=positions.getZ(i);let best=-1,distance=Infinity;
  for(let j=0;j<boats.length;j++){const boat=boats[j],d=(x-boat.x)**2+(z-boat.z)**2;if(d<distance){distance=d;best=j;}}
  // Existing stern fittings project beyond the nominal length; 0.85 m covers
  // their measured source geometry while remaining inside the berth spacing.
  const owner=boats[best],radius=owner?Math.hypot(owner.length*.5+.85,owner.width*.5+.85):0;
  if(!owner||!Number.isFinite(distance)||distance>radius*radius)throw Error('Marina vertex is outside its full boat envelope');
  owners[i]=best;pivots[i*2]=owner.x;pivots[i*2+1]=owner.z;counts[best]++;
 }
 const index=geometry.index,length=index?.count??positions.count;
 for(let i=0;i<length;i+=3){const a=index?index.getX(i):i,b=index?index.getX(i+1):i+1,c=index?index.getX(i+2):i+2;if(owners[a]!==owners[b]||owners[a]!==owners[c])throw Error('Marina triangle crosses boat owners');}
 geometry.setAttribute('marinaOwner',new T.Float32BufferAttribute(owners,1));geometry.setAttribute('marinaPivot',new T.Float32BufferAttribute(pivots,2));return counts;
}

function attachedScene(root:T.Object3D){for(let p:T.Object3D|null=root;p;p=p.parent)if(p instanceof T.Scene)return p;return undefined;}

/** All 32 craft retain the original eight material batches. Their positions,
 * masts and rigging share the displayed water pose, with no new shadow pass. */
export function installMarinaPresentation(root:T.Object3D){
 const meshes:T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>[]=[];
 root.traverse(o=>{if(o instanceof T.Mesh&&o.name.replaceAll('_',' ').startsWith('DYC moored boats ')&&o.material instanceof T.MeshStandardMaterial)meshes.push(o as T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>);});
 if(meshes.length!==8)throw Error('Expected the eight authored Yacht Club boat batches');
 const original=meshes.map(mesh=>({mesh,geometry:mesh.geometry,material:mesh.material})),tops=MARINA_BOATS.map(()=>({y:-Infinity,x:0,z:0,count:0}));
 const counts=new Uint32Array(MARINA_BOATS.length);
 for(const mesh of meshes){mesh.geometry=mesh.geometry.clone();const own=assignMarinaOwners(mesh.geometry);own.forEach((n,i)=>counts[i]+=n);const pos=mesh.geometry.getAttribute('position'),owner=mesh.geometry.getAttribute('marinaOwner');
  for(let i=0;i<pos.count;i++){const top=tops[owner.getX(i)],y=pos.getY(i);if(y>top.y+.025){top.y=y;top.x=pos.getX(i);top.z=pos.getZ(i);top.count=1;}else if(y>=top.y-.025){top.x+=pos.getX(i);top.z+=pos.getZ(i);top.count++;}}
 }
 const canvas=meshes.find(mesh=>mesh.material.name==='DYC marine canvas')!,flags:T.BufferGeometry[]=[];
 for(const boat of MARINA_BOATS)if(boat.kind==='sail'){
  const top=tops[boat.index],flag=maritimeFlagGeometry(.78,.32);flag.rotateY(boat.heading);flag.translate(top.x/top.count,top.y-.06,top.z/top.count);
  const count=flag.getAttribute('position').count;flag.setAttribute('marinaOwner',new T.Float32BufferAttribute(new Float32Array(count).fill(boat.index),1));const pivot=new Float32Array(count*2);for(let i=0;i<count;i++){pivot[i*2]=boat.x;pivot[i*2+1]=boat.z;}flag.setAttribute('marinaPivot',new T.Float32BufferAttribute(pivot,2));flags.push(flag);
 }
 // The canvas batch receives the pennants, rather than 10 extra objects/draws.
 const canvasGeometry=canvas.geometry;canvasGeometry.setAttribute('marineFlex',new T.Float32BufferAttribute(new Float32Array(canvasGeometry.getAttribute('position').count*3),3));
 const merged=mergeGeometries([canvasGeometry,...flags]);if(!merged)throw Error('Could not retain the marina canvas batch');canvas.geometry=merged;canvasGeometry.dispose();flags.forEach(g=>g.dispose());
 const rotations=MARINA_BOATS.map(()=>new T.Vector4(0,0,0,1)),heaves=new Float32Array(MARINA_BOATS.length),deck={value:0};
 const bindings:ReturnType<typeof installMaritimeMaterial>[]=[],hooks:{material:T.MeshStandardMaterial;compile:T.Material['onBeforeCompile'];key:T.Material['customProgramCacheKey']}[]=[];
 for(const mesh of meshes){
  const material=mesh.material.clone();material.onBeforeCompile=mesh.material.onBeforeCompile;material.customProgramCacheKey=mesh.material.customProgramCacheKey.bind(mesh.material);mesh.material=material;
  const role=maritimeSurface(material.name);if(role)bindings.push(installMaritimeMaterial(material,{role,flex:mesh===canvas,variants:MARINA_VARIANTS}));else material.userData.maritimeSurface=true;
  const compile=material.onBeforeCompile,key=material.customProgramCacheKey,identity=key.call(material);hooks.push({material,compile,key});
  material.onBeforeCompile=function(shader,renderer){
   compile.call(this,shader,renderer);Object.assign(shader.uniforms,{marinaRotations:{value:rotations},marinaHeaves:{value:heaves},marinaDeckNight:deck});
   shader.vertexShader=`attribute float marinaOwner;attribute vec2 marinaPivot;uniform vec4 marinaRotations[32];uniform float marinaHeaves[32];
 vec3 marinaRotate(vec3 p,vec4 q){return p+2.*cross(q.xyz,cross(q.xyz,p)+q.w*p);}\n`+shader.vertexShader;
   shader.vertexShader=shader.vertexShader.replace('#include <beginnormal_vertex>','#include <beginnormal_vertex>\nobjectNormal=marinaRotate(objectNormal,marinaRotations[int(marinaOwner+.5)]);');
   shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvec3 boatPivot=vec3(marinaPivot.x,0.,marinaPivot.y);transformed=marinaRotate(transformed-boatPivot,marinaRotations[int(marinaOwner+.5)])+boatPivot;transformed.y+=marinaHeaves[int(marinaOwner+.5)];');
   if(/warm lamp glass/.test(material.name)){shader.fragmentShader='uniform float marinaDeckNight;\n'+shader.fragmentShader;shader.fragmentShader=shader.fragmentShader.replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\ntotalEmissiveRadiance*=marinaDeckNight;');}
  };
  registerSharedGeometryShader(material,compile);inheritAtmosphereProgram(material,compile);material.customProgramCacheKey=()=>identity+'|belle-marina-water-pose-v1';material.needsUpdate=true;
  // The 0.2 m river envelope sampled across the narrowest hull can tilt a
  // 14 m mast by over 2 m. Include that full sweep in the batch's culling bound.
  mesh.geometry.computeBoundingBox();mesh.geometry.boundingBox!.expandByScalar(3);mesh.geometry.computeBoundingSphere();mesh.geometry.boundingSphere!.radius+=3;
 }
 const pose=newWaterPose(),rotation=new T.Quaternion(),headingRotation=new T.Quaternion(),axis=new T.Vector3(0,1,0);let sequence=-1,visualTime=0,wetness=0,submissions=0,lastSubmittedFrame=-1;
 let sampledSurface:DisplayedWaterSurface|undefined;
 let hulls:ReturnType<typeof fixedWaterPose>[]=[];
 const previousAfter=meshes.map(mesh=>mesh.onAfterRender);meshes.forEach(mesh=>{const old=mesh.onAfterRender;mesh.onAfterRender=function(...args){old.apply(this,args);submissions++;lastSubmittedFrame=args[0].info.render.frame;};});
 const unobserve=observeMaritime(root,'marina',()=>({boats:MARINA_BOATS.length,batches:meshes.length,ownedVertices:Array.from(counts),variations:MARINA_VARIANTS.map(v=>({...v})),riggingFlags:10,riggingMaxDisplacement:.11,visualTime,wetness,deck:deck.value,heaves:Array.from(heaves),rotations:rotations.map(q=>q.toArray()),submissions,lastSubmittedFrame,surfaces:bindings.map(b=>b.snapshot)}));
 return {stats:{boats:MARINA_BOATS.length,batches:meshes.length,riggingFlags:10,ownedVertices:Array.from(counts),extraShadowLights:0},update(){
  const scene=attachedScene(root);if(!scene)return;const weather=getWorldWeather(scene),surface=getDisplayedWater(scene),frame=weather?.getSnapshot()??DRY_MARITIME_FRAME,current=surface?.snapshot().sequence??frame.visualTime;
  const local=weather?.sample(YACHT.center[0],0,YACHT.center[1]),conditions=maritimeConditions(frame,local,{moored:true});deck.value=conditions.deck;wetness=conditions.wetness;visualTime=frame.visualTime;for(const binding of bindings)binding.update(frame,local,{moored:true});
  if(!surface)return;
  if(surface!==sampledSurface){
   sampledSurface=surface;sequence=-1;
   hulls=MARINA_BOATS.map(boat=>fixedWaterPose(surface,boat.x,boat.z,boat.heading,boat.length,boat.width));
  }
  if(sequence===current)return;sequence=current;
  const waterFrame=surface.snapshot();
  for(const boat of MARINA_BOATS){hulls[boat.index](waterFrame,pose);heaves[boat.index]=pose.height;rotation.setFromEuler(new T.Euler(pose.pitch,boat.heading,pose.roll,'YXZ'));headingRotation.setFromAxisAngle(axis,-boat.heading);rotation.multiply(headingRotation);rotations[boat.index].set(rotation.x,rotation.y,rotation.z,rotation.w);}
 },dispose(){unobserve();bindings.forEach(b=>b.dispose());hooks.forEach(({material,compile,key})=>{material.onBeforeCompile=compile;material.customProgramCacheKey=key;material.dispose();});original.forEach(({mesh,geometry,material},i)=>{mesh.geometry.dispose();mesh.geometry=geometry;mesh.material=material;mesh.onAfterRender=previousAfter[i];});}};
}
