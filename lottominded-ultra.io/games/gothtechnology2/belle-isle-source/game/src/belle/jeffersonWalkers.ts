import * as T from 'three';
import {clone as cloneRig} from 'three/addons/utils/SkeletonUtils.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {cadillacHeroModel} from './cadillacHero.ts';
import {installPatrolBounds} from './pilotBounds.ts';
import {sharePatrolPalettes} from './patrolPilotBatches.ts';
import {walkerSphere} from './jeffersonSphere.ts';
import type {ParkTerrain} from './terrain.ts';
import {walkerRoutes,walkJoints,walkCycles} from './jeffersonWalkData.ts';

// One cached source per actor. The man uses the Cadillac loader's shared
// promise. Both GLBs already ship with the game, including this hoodie rig.
type Sources=readonly [T.Object3D|undefined,T.Object3D] & {suitReady?:Promise<void>};
let hoodie:Promise<T.Object3D>|undefined;
async function sources():Promise<Sources>{
 hoodie??=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  .loadAsync('./exports/glb/DS_Hoodie_Woman_01/DS_Hoodie_Woman_01_LOD1.glb')
  .then(g=>g.scene).catch(error=>{hoodie=undefined;throw error;});
 // Ordinary range loading remains nonblocking for the optional suit. The
 // covered iPad launch can also await that very same request before drawing.
 const pair:[T.Object3D|undefined,T.Object3D]&{suitReady?:Promise<void>}=[undefined,await hoodie];
 pair.suitReady=cadillacHeroModel().then(asset=>{
  if(walkJoints.every(name=>asset.scene.getObjectByName(name)))pair[0]=asset.scene;
 }).catch(()=>{ /* Keep the self-contained rig in service. */ });
 return pair;
}

type Route=typeof walkerRoutes[number];
const ease=(x:number)=>x*x*(3-2*x);
const turn=1.24,range=96,preloadDistance=192;
function heightAt(profile:number[],u:number){
 const t=Math.max(0,Math.min(1,u))*10000;
 let j=2;
 while(j<profile.length-2&&profile[j]<t)j+=2;
 return (profile[j-1]+(profile[j+1]-profile[j-1])*(t-profile[j-2])/(profile[j]-profile[j-2]))*.001;
}

// On the private desktop clones, reduced motion can hold one pose for
// many frames. Run Three's original matrix math every time, but dirty the
// texture only when its exact upload changed. No GL state is cached here.
function holdWalkerPalette(skin:T.Skeleton){
 const native=T.Skeleton.prototype.update;
 if(T.REVISION!=='185'||skin.constructor!==T.Skeleton||skin.update!==native||
    Object.hasOwn(skin,'update')||!Object.isExtensible(skin))return;
 let last:T.DataTexture|undefined,source:T.DataTexture['source']|undefined,image:T.DataTexture['image']|undefined;
 let words:Uint32Array|undefined,previous:Uint32Array|undefined,version=-1,sourceVersion=-1;
 function update(this:T.Skeleton){
  const texture=this.boneTexture,matrices=this.boneMatrices;
  if(this!==skin||!texture||texture.constructor!==T.DataTexture||texture.onUpdate||
     texture.updateRanges.length||!texture.source.dataReady||!(matrices instanceof Float32Array)||
     texture.image?.data!==matrices){
   previous=undefined;
   return native.call(this);
  }
  this.boneTexture=null;
  try{native.call(this);}finally{this.boneTexture=texture;}
  if(!words||words.buffer!==matrices.buffer||words.byteOffset!==matrices.byteOffset||words.length!==matrices.length){
   words=new Uint32Array(matrices.buffer,matrices.byteOffset,matrices.length);
   previous=undefined;
  }
  if(previous&&last===texture&&source===texture.source&&image===texture.image&&
     version===texture.version&&sourceVersion===texture.source.version){
   let i=0;
   while(i<words.length&&previous[i]===words[i])i++;
   if(i===words.length)return;
  }
  texture.needsUpdate=true;
  if(previous)previous.set(words);else previous=words.slice();
  last=texture;source=texture.source;image=texture.image;
  version=texture.version;sourceVersion=texture.source.version;
 }
 Object.defineProperty(skin,'update',{value:update,writable:true,configurable:true});
 return ()=>{if(skin.update===update)Reflect.deleteProperty(skin,'update');};
}

export function createActor(source:T.Object3D,kind:number,desktopPalettes=false){
 const root=cloneRig(source),cycle=walkCycles[kind];
 const skeletons=new Set<T.Skeleton>();
 root.traverse(object=>{
  if(object instanceof T.Mesh){object.castShadow=true;object.receiveShadow=true;}
  if(object instanceof T.SkinnedMesh)skeletons.add(object.skeleton);
 });
 // Each quaternion is a Blender pose-basis delta, not an absolute rotation.
 // Multiplication in the imported joint's own rest frame keeps both sets of
 // limbs, hands and the man's fitted aviators on their original skeletons.
 const joints=walkJoints.map((joint,j)=>{
  const node=root.getObjectByName(joint);
  if(!node)throw Error('Incomplete Jefferson walking rig: '+joint);
  const rest=node.quaternion.clone(),values=cycle.deltas[j];
  const keys=Array.from({length:13},(_,k)=>new T.Quaternion().fromArray(values,k*4).normalize().premultiply(rest));
  return {node,rest,keys};
 });
 function pose(phase:number,weight:number){
  const frame=phase*12,i=Math.floor(frame);
  for(const {node,rest,keys} of joints){
   if(weight===0){node.quaternion.copy(rest);continue;}
   node.quaternion.slerpQuaternions(keys[i],keys[i+1],frame-i);
   if(weight<1)node.quaternion.slerp(rest,1-weight);
  }
  const k=Math.floor(2*frame),lift=cycle.lift;
  return T.MathUtils.lerp(cycle.restY,T.MathUtils.lerp(lift[k],lift[k+1],2*frame-k),weight);
 }
 // The first visible pose differs from the covered launch pose. Reuse the
 // patrol's exact per-bone products on this private clone for both queries.
 const restoreBounds=installPatrolBounds(root,walkerSphere);
 // The suit and its two gloves share a skin. SkeletonUtils creates one
 // palette per primitive. Keep each walker independent and restore the
 // original owners before disposing the rig.
 const restorePalettes=desktopPalettes&&kind===0?sharePatrolPalettes(root):undefined;
 let held:ReturnType<typeof holdWalkerPalette>[]|undefined;
 function hold(still:boolean){
  if(!desktopPalettes)return;
  if(still)held??=Array.from(skeletons,holdWalkerPalette);
  else if(held){for(const restore of held)restore?.();held=undefined;}
 }
 return {root,kind,pose,hold,dispose(){hold(false);restoreBounds();restorePalettes?.();root.removeFromParent();for(const s of skeletons)s.dispose();}};
}
type Actor=ReturnType<typeof createActor>;

function routeInfo(r:Route,index:number,terrain:ParkTerrain){
 const dx=r.b[0]-r.a[0],dz=r.b[1]-r.a[1],length=Math.hypot(dx,dz);
 // The outbound and return legs use whole strides. A half-stride of run-in
 // at the endpoints makes foot motion slow down with actual ground speed.
 const strides=Math.round(length/((r.woman?1.20:1.28)*r.scale));
 // The baked sidewalk samples include the curb ramps and deck joints.
 // Rebase on the live terrain if the local ground datum changes.
 const base=terrain.height(r.a[0],r.a[1]);
 const elevation=base-(index>=22?r.h[1]*.001-.026:2);
 const duration=length/(1.28+(index%6)*.031)+.64;
 return {r,index,elevation,kind:r.woman?1:0,dx,dz,yaw:Math.atan2(dx,dz),duration,strides,
  midX:(r.a[0]+r.b[0])/2,midZ:(r.a[1]+r.b[1])/2,half:length/2,
  offset:(.15+(index*.61803398875%1)*.7)*duration,actor:undefined as Actor|undefined};
}

export function installJeffersonWalkers(scene:T.Scene,terrain:ParkTerrain,load:()=>Promise<Sources>=sources,reuseHeldPalette=false){
 const root=new T.Group();root.name='East Jefferson · sidewalk, Riverwalk and bridge pedestrians';
 scene.add(root);
 const routes=walkerRoutes.map((r,index)=>routeInfo(r,index,terrain));
 const pool:Actor[][]=[[],[]],actors:Actor[]=[];
 const desktopPalettes=scene.userData.batchOpaqueLandmarks===true&&
  typeof matchMedia==='function'&&!matchMedia('(pointer:coarse)').matches;
 let models:Sources|undefined,loading:Promise<void>|undefined,disposed=false,clock=0,retryAt=0;
 const frustum=new T.Frustum(),projection=new T.Matrix4(),sphere=new T.Sphere(new T.Vector3(),1.6);
 const stats={routes:routes.length,active:0,loaded:false,errors:0};
 function preload():Promise<void>{
  if(disposed||models)return Promise.resolve();
  if(!loading)loading=load().then(result=>{
   if(disposed)return;
   for(const model of result)for(const bone of walkJoints)if(model&&!model.getObjectByName(bone))throw Error('Missing pedestrian joint '+bone);
   models=result;stats.loaded=true;
  }).catch(error=>{loading=undefined;retryAt=clock+15;stats.errors++;throw error;});
  return loading;
 }
 async function preloadLaunch(){
  // A failed transfer should still use the existing proximity retry. Do
  // not leave the entire ride stuck on a failed pedestrian request.
  try{await preload();await models?.suitReady;}
  catch(error){console.warn('Jefferson pedestrian preparation unavailable',error);}
 }
 function acquire(kind:number){
  let actor=pool[kind].pop();
  if(!actor){
   actor=createActor(models![kind]!,kind,desktopPalettes);
   actors.push(actor);
  }
  return actor;
 }
 // Only used in the launch GPU lane. Draw both real skins with the selected
 // lighting at the covered spawn. Do not move the route clock or borrow an
 // actor that is already assigned to a path.
 function stageLaunch(x:number,y:number,z:number,heading:number){
  const staged:Actor[]=[],meshes:T.Mesh[]=[];
  // A temporary first draw can populate a skinned mesh's pose-dependent
  // bounding sphere. Do not carry a launch pose into the live pool.
  const bounds=new Map<T.SkinnedMesh,T.SkinnedMesh['boundingSphere']>();
  function restore(){
   for(const [mesh,sphere] of bounds)mesh.boundingSphere=sphere;
   bounds.clear();
   for(const actor of staged){
    actor.root.removeFromParent();
    if(!disposed)pool[actor.kind].push(actor);
   }
   staged.length=0;
  }
  try{
   if(models&&!disposed)for(const kind of [0,1]){
    if(!models[kind])continue;
    const actor=acquire(kind),side=kind-.5;
    staged.push(actor);
    actor.root.position.set(x+4*Math.sin(heading)+side*Math.cos(heading),
     y+actor.pose(0,1),z+4*Math.cos(heading)-side*Math.sin(heading));
    actor.root.rotation.y=heading;
    actor.root.scale.setScalar(1);
    root.add(actor.root);
    actor.root.traverseVisible(child=>{
     if(child instanceof T.SkinnedMesh)bounds.set(child,child.boundingSphere);
     if(child instanceof T.Mesh)meshes.push(child);
    });
   }
   return {meshes,restore};
  }catch(error){restore();throw error;}
 }
 function release(route:ReturnType<typeof routeInfo>){
  if(!route.actor)return;
  route.actor.hold(false);
  route.actor.root.removeFromParent();
  pool[route.actor.kind].push(route.actor);
  route.actor=undefined;
 }
 function update(dt:number,reduced:boolean,x:number,z:number,camera?:T.Camera){
  if(disposed)return;
  if(!reduced&&Number.isFinite(dt)&&dt>0)clock+=dt;
  stats.active=0;
  let projected=false;
  for(const route of routes){
   const {r,index,dx,dz,kind,midX,midZ,half,duration}=route;
   const square=(midX-x)**2+(midZ-z)**2;
   if(!models){
    if(!loading&&clock>=retryAt&&square<(preloadDistance+half)**2)void preload().catch(error=>console.warn('Jefferson pedestrians unavailable',error));
    continue;
   }
   if(square>(range+half)**2){release(route);continue;}
   const leg=duration+turn,t=(clock+route.offset)%(2*leg),reverse=t>=leg;
   const elapsed=reverse?t-leg:t;
   const walking=Math.min(duration,elapsed);
   const ramp=Math.min(walking,duration-walking);
   const travelled=ramp<.64?ramp*ramp/1.28:ramp-.32;
   const forward=walking<=duration*.5?travelled/(duration-.64):1-travelled/(duration-.64);
   const fraction=reverse?1-forward:forward;
   const px=r.a[0]+dx*fraction,pz=r.a[1]+dz*fraction;
   const py=heightAt(r.h,fraction)+route.elevation;
   if(camera&&!projected){
    frustum.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    projected=true;
   }
   sphere.center.set(px,py+.94,pz);
   if((px-x)**2+(pz-z)**2>range*range||(camera&&!frustum.intersectsSphere(sphere))){
    release(route);continue;
   }
   if(!route.actor){
    // Keep a visible figure on the same rig if delivery finishes mid-stride.
    const costume=kind===0&&models[0]?0:1;
    const actor=acquire(costume);
    actor.root.name='Jefferson walker '+index;
    actor.root.scale.setScalar(r.scale);
    root.add(actor.root);route.actor=actor;
   }
   const actor=route.actor;
   if(reuseHeldPalette)actor.hold(reduced);
   const phase=forward*route.strides;
   const lift=actor.pose(phase-Math.floor(phase),reduced?0:ease(Math.min(1,ramp/.64)));
   const yaw=route.yaw+(reverse?Math.PI:0)+Math.PI*ease(Math.max(0,(elapsed-duration)/turn));
   actor.root.position.set(px,py+lift*r.scale,pz);
   actor.root.rotation.y=yaw;
   stats.active++;
  }
 }
 function dispose(){
  if(disposed)return;
  disposed=true;stats.active=0;stats.loaded=false;models=undefined;
  for(const actor of actors)actor.dispose();
  root.removeFromParent();
 }
 return {root,update,preload,preloadLaunch,stageLaunch,dispose,stats};
}
