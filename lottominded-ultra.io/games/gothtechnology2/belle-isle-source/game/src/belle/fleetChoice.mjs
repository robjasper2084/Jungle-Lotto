import {fitRiverFinish,offshoreWrap} from './riverFinish.ts';
import {fleetAssets,roster} from './riverFleet.mjs';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {liveZ} from './zLive.mjs';
import {createSeabreacherZVisual} from './seabreacherZVisual.mjs';
import {skin} from './zSkins.mjs';
import {ready} from './zHost.mjs';
let fleet;
const load=()=>fleet??=fleetAssets().catch(e=>{fleet=null;throw e});
export async function loadJetSki(){
 return fitRiverFinish((await new GLTFLoader().loadAsync(new URL('./jet-ski.glb',import.meta.url).href)).scene);
}
export async function preview(kind){
 if(kind==='jetski')return loadJetSki();
 if(kind==='race'){
  const rig=await load(),o=rig.tiers[1].clone(true);rig.style(o,roster[0],false);return o;
 }
 if(kind==='speed'){
  const model=fitRiverFinish((await new GLTFLoader().loadAsync('./belle/vehicles/speedboat.glb')).scene);
  const {loadBoatSkins}=await import('./boatSkinPreferences.ts');
  let use=new URLSearchParams(location.search).get('skin')==='ghoulies';
  try{use ||=loadBoatSkins(localStorage).get('offshore').livery==='ghoulies';}catch{}
  if(use)offshoreWrap(model).set(true);
  return model;
 }
 if(kind==='red')await ready();
 if(kind==='red')return liveZ().root;
 const {root}=createSeabreacherZVisual();
 skin(root.getObjectByName('Streamlined outer hull').material,'Detroit Rise');
 return root;
}
export async function prepareRacer(scene){
 const rig=await load(),root=new T.Group();
 for(const tier of rig.tiers){
  const o=tier.clone(true);rig.style(o,roster[0],false);root.add(o);o.visible=false
 }
 root.visible=false;scene.add(root);
 let shaft=0,level=0;
 return {root,eye:root.children[0].getObjectByName('Driver_Eye'),show(sim,first,dt){
  const p=sim.pose,s=sim.telemetry,power=s.powerPercent/100;shaft+=dt*76*power;
  root.visible=true;root.position.set(p.x,p.y,p.z);root.rotation.set(p.pitch,p.heading,p.roll,'YXZ');
  level=rig.animate(root,{speedMps:p.speed,planing:s.planing,spool:power,shaft,throttle:s.throttle,helm:-s.steer,wing:Math.max(-1,Math.min(1,-p.pitch*4)),timeSeconds:performance.now()*.001,fuel:1},level,first?0:12,'high',0,first);
  root.updateMatrixWorld(true)
 }};
}
