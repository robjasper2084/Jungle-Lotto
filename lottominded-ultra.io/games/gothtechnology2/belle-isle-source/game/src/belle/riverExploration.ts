import {surfaceAnisotropy} from './displayClarity.ts';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import canyonData from './riverExploration/detroit-river-canyons.json' with {type:'json'};
import type {ParkTerrain} from './terrain.ts';
import {type LocalLightPool} from './localLighting.ts';
import {attachDetroitRiverBed} from './detroitRiverBedFoam.ts';
import {getDetroitRiverPresentation} from './detroitRiverEnvironment.ts';
import {registerRiverCanyonBed,unregisterRiverCanyonBed} from './riverCanyonBed.ts';
import {conservativeRiverBedDepth,sampleRiverBedHeight,validateRiverBedField,type RiverBedField} from './riverExplorationPlan.ts';
import {RiverMonsterController} from './riverMonsterController.ts';
import {warmObjectTextures,warmTextureList,startupResource,yieldStartupTask} from './startupWork.ts';
import type {RiverMonsterAudioFrame} from './riverMonsterAudio.ts';

type Point={x:number;y:number;z:number};
type Ray=(origin:Point,direction:Point,distance:number,radius:number)=>number|null;
type Node=Point&{neighbors:number[]};
const field=canyonData as RiverBedField;
const monsterUrl=new URL('./riverExploration/detroit-river-monster.glb',import.meta.url).href;
const stoneUrl=new URL('./riverExploration/river-canyon-limestone-basecolor.jpg',import.meta.url).href;

/** Uses the existing scene depth/turbidity pass. The creature has ordinary PBR
 * materials and receives precisely the same underwater treatment as the hull. */
export async function createRiverExploration(scene:T.Scene,renderer:T.WebGLRenderer,terrain:ParkTerrain,lights:LocalLightPool,options:{random?:()=>number;landLaunch?:boolean}={}){
 validateRiverBedField(field);
 const ownedGeometries=new Set<T.BufferGeometry>(),ownedMaterials=new Set<T.Material>(),ownedTextures=new Set<T.Texture>();
 const releaseModel=(model:{scene:T.Group})=>model.scene.traverse(object=>{if(!(object instanceof T.Mesh))return;object.geometry.dispose();
  for(const material of Array.isArray(object.material)?object.material:[object.material]){for(const value of Object.values(material))if(value instanceof T.Texture)value.dispose();material.dispose();}});
 const results=await Promise.allSettled([
  startupResource(new GLTFLoader().loadAsync(monsterUrl),45_000,'River creature asset',releaseModel),
  startupResource(new T.TextureLoader().loadAsync(stoneUrl),45_000,'River valley material',texture=>texture.dispose())
 ]);
 if(results.some(result=>result.status==='rejected')){
  if(results[0].status==='fulfilled')releaseModel(results[0].value);
  if(results[1].status==='fulfilled')results[1].value.dispose();
  throw (results.find(result=>result.status==='rejected') as PromiseRejectedResult).reason;
 }
 const model=(results[0] as PromiseFulfilledResult<Awaited<ReturnType<GLTFLoader['loadAsync']>>>).value;
 const stone=(results[1] as PromiseFulfilledResult<T.Texture>).value;
 const detach:(()=>void)[]=[];let disposed=false;
 const dispose=()=>{if(disposed)return;disposed=true;
  for(const release of detach.reverse())try{release();}catch{/* Continue releasing independent owned resources. */}
  for(const geometry of ownedGeometries)geometry.dispose();for(const material of ownedMaterials)material.dispose();for(const texture of ownedTextures)texture.dispose();
 };
 const skeletons=new Set<T.Skeleton>();
 model.scene.traverse(object=>{if(!(object instanceof T.Mesh))return;ownedGeometries.add(object.geometry);
  if(object instanceof T.SkinnedMesh)skeletons.add(object.skeleton);
  for(const material of Array.isArray(object.material)?object.material:[object.material]){ownedMaterials.add(material);for(const value of Object.values(material))if(value instanceof T.Texture)ownedTextures.add(value);}});
 ownedTextures.add(stone);detach.push(()=>{for(const skeleton of skeletons)skeleton.dispose();});
 try{

 stone.colorSpace=T.SRGBColorSpace;stone.wrapS=stone.wrapT=T.RepeatWrapping;stone.anisotropy=surfaceAnisotropy(renderer);ownedTextures.add(stone);
 const clock={value:0},canyonMaterial=new T.MeshStandardMaterial({name:'Higgsfield silty limestone canyon',map:stone,roughness:.94,metalness:0});
 canyonMaterial.userData.maritimeSurface=true;
 attachDetroitRiverBed(scene,canyonMaterial,clock,undefined,true);ownedMaterials.add(canyonMaterial);
 registerRiverCanyonBed(scene,{field,material:canyonMaterial,clock});detach.push(()=>unregisterRiverCanyonBed(scene));
 const root=model.scene;root.name='Detroit River Monster · fictional rare wildlife';root.visible=false;root.userData.warmIslandShaders=true;scene.add(root);detach.push(()=>root.removeFromParent());
 const materials:T.MeshStandardMaterial[]=[];
 root.traverse(object=>{
  if(!(object instanceof T.Mesh))return;ownedGeometries.add(object.geometry);object.userData.warmIslandShaders=true;
  object.castShadow=false;object.receiveShadow=true;object.frustumCulled=false;
  for(const material of Array.isArray(object.material)?object.material:[object.material]){
   ownedMaterials.add(material);for(const value of Object.values(material))if(value instanceof T.Texture)ownedTextures.add(value);
   if(material instanceof T.MeshStandardMaterial){material.userData.maritimeSurface=true;material.alphaHash=true;material.transparent=false;material.opacity=1;materials.push(material);}
  }
 });
 const mixer=new T.AnimationMixer(root),clip=T.AnimationClip.findByName(model.animations,'Deep_Channel_Swim');
 detach.push(()=>{mixer.stopAllAction();mixer.uncacheRoot(root);});
 if(!clip)throw Error('River creature is missing its Blender swim animation');
 mixer.clipAction(clip).play();mixer.setTime(0);
 let trafficRay:Ray=()=>null;
 const wet=(x:number,z:number)=>!terrain.land(x,z,0)&&!terrain.map.water.some(w=>terrain.contains(x,z,w.points)&&!w.holes.some(h=>terrain.contains(x,z,h)));
 const depth=(x:number,z:number,radius=0)=>conservativeRiverBedDepth(field,{minX:x-radius,maxX:x+radius,minZ:z-radius,maxZ:z+radius})??0;
 const safePoint=(p:Point,radius:number)=>{
  if(![p.x,p.y,p.z,radius].every(Number.isFinite)||radius<0||p.y>.2)return false;
  const margin=Math.max(5,radius);
  for(let i=0;i<8;i++){const angle=i*Math.PI/4;if(!wet(p.x+margin*Math.sin(angle),p.z+margin*Math.cos(angle)))return false;}
  if(-p.y+1.45>depth(p.x,p.z,margin))return false;
  const origin={x:p.x,y:p.y-1.4,z:p.z},up={x:0,y:1,z:0};
  return terrain.raycastFlight(origin,up,2.8,margin)===null&&trafficRay(origin,up,2.8,margin)===null;
 };
 const clearSegment=(a:Point,b:Point,radius:number,check=safePoint)=>{
  const length=Math.hypot(b.x-a.x,b.y-a.y,b.z-a.z),count=Math.max(1,Math.ceil(length/3));
  if(!Number.isFinite(length)||count>96)return false;
  const p={x:0,y:0,z:0};
  for(let i=0;i<=count;i++){const t=i/count;p.x=a.x+(b.x-a.x)*t;p.y=a.y+(b.y-a.y)*t;p.z=a.z+(b.z-a.z)*t;if(!check(p,radius))return false;}
  return true;
 };
 const nodes:Node[]=[],tileNodes:number[][]=[];
 for(const tile of field.tiles){
  // Reverse edges revisit the same probes. Only memoize exact coordinates
  // while building this static tile, before traffic attaches. Runtime and
  // swept-motion queries retain the live safety checks.
  const samples=new Map<string,boolean>();
  const graphSafe=(p:Point,radius:number)=>{
   const key=p.x+','+p.y+','+p.z+','+radius;
   const known=samples.get(key);
   if(known!==undefined)return known;
   const valid=safePoint(p,radius);samples.set(key,valid);return valid;
  };
  const ids:number[]=[],grid=new Map<string,number>();
  for(let row=5;row<tile.rows-5;row+=6){for(let col=5;col<tile.cols-5;col+=6){
   const x=tile.originX+col*field.step,z=tile.originZ+row*field.step,bottom=depth(x,z,5);
   if(bottom<8.2)continue;const node:Node={x,y:Math.max(-10.3,-bottom+2.0),z,neighbors:[]};
   if(!graphSafe(node,5))continue;const index=nodes.length;grid.set(col+','+row,index);nodes.push(node);ids.push(index);
  }await yieldStartupTask();}
  let edgeBatch=0;
  for(const [key,index] of grid){const [col,row]=key.split(',').map(Number);
   for(const [dx,dz] of [[6,0],[0,6],[-6,0],[0,-6],[6,6],[-6,6],[6,-6],[-6,-6]]){
    const neighbor=grid.get((col+dx)+','+(row+dz));
    if(neighbor!==undefined&&clearSegment(nodes[index],nodes[neighbor],5,graphSafe))nodes[index].neighbors.push(neighbor);
   }
   if(++edgeBatch%8===0)await yieldStartupTask();
  }
  tileNodes.push(ids);
 }
 const controller=new RiverMonsterController({nodes,safePoint,clearSegment,surfaceHeight:()=>0,certifiedGraph:true},options);
 const beaconGeometry=new T.IcosahedronGeometry(.09,1),housingGeometry=new T.CylinderGeometry(.055,.10,.35,6);
 const beaconMaterial=new T.MeshStandardMaterial({name:'Dim valley survey beacon',color:0x91ab86,emissive:0x789c70,emissiveIntensity:.42,roughness:.75});
 const housingMaterial=new T.MeshStandardMaterial({name:'Weathered valley beacon housing',color:0x414943,roughness:.96});
 beaconMaterial.userData.maritimeSurface=housingMaterial.userData.maritimeSurface=true;
 ownedGeometries.add(beaconGeometry);ownedGeometries.add(housingGeometry);ownedMaterials.add(beaconMaterial);ownedMaterials.add(housingMaterial);
 const beacons=new T.InstancedMesh(beaconGeometry,beaconMaterial,field.tiles.length*3),housings=new T.InstancedMesh(housingGeometry,housingMaterial,field.tiles.length*3);
 beacons.name='Faint canyon wayfinding lights';housings.name='Canyon survey beacon bases';scene.add(beacons,housings);
 detach.push(()=>{beacons.removeFromParent();housings.removeFromParent();beacons.dispose();housings.dispose();});
 const dummy=new T.Object3D(),siteLights:ReturnType<LocalLightPool['registerInterior']>[]=[];
 let count=0;
 for(let t=0;t<field.tiles.length;t++){
  const ids=tileNodes[t];if(ids.length<3)throw Error('Canyon lacks a safe exploration corridor');
  const chosen=[ids[Math.floor(ids.length*.2)],ids[Math.floor(ids.length*.5)],ids[Math.floor(ids.length*.8)]];
  const definitions=chosen.map(index=>{const p=nodes[index],y=sampleRiverBedHeight(field,p.x,p.z)+.38;
   dummy.position.set(p.x,y,p.z);dummy.updateMatrix();beacons.setMatrixAt(count,dummy.matrix);
   dummy.position.y=y-.18;dummy.updateMatrix();housings.setMatrixAt(count,dummy.matrix);count++;
   return {position:[p.x,y+.1,p.z],color:0x8aaa79,intensity:2.2,distance:12,decay:2};});
  siteLights.push(lights.registerInterior(definitions));
 }
 beacons.instanceMatrix.needsUpdate=true;housings.instanceMatrix.needsUpdate=true;
 const eye=new T.Vector3(),forward=new T.Vector3(),audio:RiverMonsterAudioFrame={playing:false,underwater:false,signal:0,serial:0,distance:Infinity,pan:0,x:0,z:0};
 detach.push(()=>{audio.playing=false;audio.signal=0;});
 const observer={position:eye,forward,underwater:false,onWater:false,running:false,reducedMotion:false,hidden:false};
 let lastTime=NaN,animationTime=0;
 // Keep the decoded maps attached. A land launch can postpone the GPU
 // copies until the boat/sub preparation lock or an earlier visible draw.
 const submergedMaterials=new Set<T.Material>([...materials,canyonMaterial]);
 async function prepareTextures(){
  await warmObjectTextures(renderer,root);
  await warmTextureList(renderer,[stone]);
 }
 if(!options.landLaunch)await prepareTextures();
 await warmObjectTextures(renderer,beacons);
 return {field,root,controller,prepareTextures,submergedMaterials,sites:field.tiles.map((tile,i)=>({id:tile.id,name:tile.name,nodes:tileNodes[i].length,x:tile.originX+(tile.cols-1)*field.step/2,z:tile.originZ+(tile.rows-1)*field.step/2})),
  bed:(bounds:Parameters<typeof conservativeRiverBedDepth>[1])=>conservativeRiverBedDepth(field,bounds),
  setTrafficRay(ray:Ray){trafficRay=ray;},audioFrame:()=>audio,
  snapshot:()=>({creature:controller.snapshot(),sites:field.tiles.length,navigationNodes:nodes.length,blenderAnimation:clip.name,existingPointLightCount:lights.lights.length}),
  update(time:number,camera:T.Camera,running:boolean,reducedMotion=false){
   if(disposed)return;
   camera.getWorldPosition(eye);camera.getWorldDirection(forward);
   const presentation=getDetroitRiverPresentation(scene),reduced=reducedMotion||!!presentation?.reducedMotion;
   observer.onWater=eye.y<6&&wet(eye.x,eye.z);observer.underwater=eye.y<-.1&&observer.onWater;
   observer.running=running;observer.reducedMotion=reduced;observer.hidden=typeof document!=='undefined'&&(document.hidden||!document.hasFocus());
   const pose=controller.update(time,observer);
   root.visible=pose.visible;root.position.set(pose.position.x,pose.position.y,pose.position.z);root.rotation.y=pose.heading;
   for(const material of materials)material.opacity=pose.opacity;
   const elapsed=Number.isFinite(lastTime)?time-lastTime:0;lastTime=time;
   if(running&&!reduced&&!observer.hidden&&elapsed>0&&elapsed<=.25&&pose.visible){animationTime+=elapsed;mixer.setTime(animationTime);}
   const dx=pose.position.x-eye.x,dz=pose.position.z-eye.z;
   audio.playing=running&&!observer.hidden&&!reduced;audio.underwater=observer.underwater;audio.signal=pose.signal;audio.serial=pose.serial;
   audio.x=eye.x;audio.z=eye.z;audio.distance=Math.hypot(dx,pose.position.y-eye.y,dz);audio.pan=(dx*-forward.z+dz*forward.x)/Math.max(1,audio.distance);
   for(let i=0;i<field.tiles.length;i++){const tile=field.tiles[i];siteLights[i].request(observer.underwater&&eye.x>tile.originX&&eye.x<tile.originX+(tile.cols-1)*field.step&&eye.z>tile.originZ&&eye.z<tile.originZ+(tile.rows-1)*field.step);}
   clock.value=presentation?.time??time;
  },
  silence(){audio.playing=false;audio.signal=0;},
  dispose
 };
 }catch(error){dispose();throw error;}
}
