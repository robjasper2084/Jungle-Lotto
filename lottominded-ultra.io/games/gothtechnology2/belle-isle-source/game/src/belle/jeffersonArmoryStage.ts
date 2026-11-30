import * as T from 'three';
import type {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {createApproachDetail} from './approachDetail.ts';
import {JEFFERSON_ARMORY,prepareJeffersonArmoryStudy} from './jeffersonArmory.ts';
import {JEFFERSON_ARMORY_FALLBACK_NAME} from './serviceBuildings.ts';
import {warmLandmarkPrograms} from './landmarkPrograms.ts';
import {warmObjectTextures} from './startupWork.ts';
import type {createWorld} from './world.ts';

export function installJeffersonArmoryStage(world:Pick<Awaited<ReturnType<typeof createWorld>>,'update'>,scene:T.Scene,renderer:T.WebGLRenderer,loader:GLTFLoader){
 const jeffersonFallback=scene.getObjectByName(JEFFERSON_ARMORY_FALLBACK_NAME);
 if(!jeffersonFallback)throw Error('Missing the mapped Armory fallback for the staged preview');
 // Capture-only render hooks count actual model submissions; native riding is not instrumented.
 const armoryGpuEvidenceEnabled=new URLSearchParams(window.location.search).has('gds-capture');
 let armorySwapCommitted=false;
 let armoryPostSwapOldDraws=0;
 let armoryPostSwapNewDraws=0;
 function countDraws(root:T.Object3D,record:()=>void){
  if(!armoryGpuEvidenceEnabled)return;
  root.traverse(object=>{
   if(!(object instanceof T.Mesh))return;
   const original=object.onBeforeRender;
   object.onBeforeRender=(...args)=>{
    if(armorySwapCommitted)record();
    original.apply(object,args);
   };
  });
 }
 countDraws(jeffersonFallback,()=>{armoryPostSwapOldDraws++;});
 const jeffersonStudy=createApproachDetail(scene,[JEFFERSON_ARMORY.center],JEFFERSON_ARMORY.triggerM,async(stage,camera)=>{
  const study=await prepareJeffersonArmoryStudy(loader,stage);
  await warmObjectTextures(renderer,stage);
  await warmLandmarkPrograms(renderer,stage,camera,scene);
  countDraws(study.lod,()=>{armoryPostSwapNewDraws++;});
  return study;
 },()=>{
  jeffersonFallback.removeFromParent();
  armorySwapCommitted=true;
 });
 // Read the actual scene graph and real draw callbacks, not just load success.
 Object.defineProperty(window,'__jeffersonStageStatus',{
  value:()=>{
   const model=scene.getObjectByName('JEFFERSON_ARMORY_STUDY__UNSURVEYED_HEIGHT');
   const inScene=(node:T.Object3D|undefined)=>{for(let p=node;p;p=p.parent??undefined)if(p===scene)return true;return false;};
   let stagedMeshCount=0;model?.traverse(o=>{if(o instanceof T.Mesh)stagedMeshCount++;});
   const legacyVisible=inScene(jeffersonFallback),modelVisible=inScene(model)&&!!model?.visible;
   return {ready:jeffersonStudy.ready,legacyVisible,modelVisible,
    overlappingGroups:legacyVisible&&modelVisible,stagedMeshCount,
    postSwapOldDraws:armoryPostSwapOldDraws,postSwapNewDraws:armoryPostSwapNewDraws,
    gpuSubmissionCountersEnabled:armoryGpuEvidenceEnabled,swapCommitted:armorySwapCommitted,
    sourceModel:'Naval_Armory_Jefferson_All_LODs.glb',collisionChanged:false,sourceHeightCertified:false};
  },configurable:false});
 const updateWorld=world.update.bind(world);
 world.update=(time,x,z,camera,running=true,allowDeferred=true)=>{
  updateWorld(time,x,z,camera,running,allowDeferred);
  jeffersonStudy.update(x,z,camera,running&&allowDeferred);
 };
}
