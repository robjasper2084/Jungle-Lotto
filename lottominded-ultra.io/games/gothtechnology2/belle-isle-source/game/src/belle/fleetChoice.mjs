import {fitRiverFinish,offshoreWrap} from './riverFinish.ts';
import {raceTeam} from './raceTeams.mjs';
import {fleetAssets} from './riverFleet.mjs';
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
export async function preview(kind,team){
 if(kind==='jetski')return loadJetSki();
 if(kind==='race'){
  const rig=await load(),o=rig.tiers[1].clone(true);rig.style(o,raceTeam(team),false);return o;
 }
 if(kind==='speed'){
  const model=fitRiverFinish((await new GLTFLoader().loadAsync('./belle/vehicles/speedboat.glb')).scene);
  const {loadBoatSkins}=await import('./boatSkinPreferences.ts');
  let use=new URLSearchParams(location.search).get('skin')==='ghoulies';
  try{use ||=loadBoatSkins(localStorage).get('offshore').livery==='ghoulies';}catch{}
  if(use)offshoreWrap(model).set(true);
  return model;
 }
 if(kind!=='red'&&kind!=='silver')throw new Error('Unknown watercraft');
 if(kind==='red')await ready();
 if(kind==='red')return liveZ().root;
 const {root}=createSeabreacherZVisual();
 skin(root.getObjectByName('Streamlined outer hull').material,'Detroit Rise');
 return root;
}
export async function prepareRacer(scene,initialTeam){
 const rig=await load(),root=new T.Group(),hulls=new T.Group();
 let current,shaft=0,level=0;
 // Refit the four LODs from clean templates to avoid recoloring a previous team.
 function setTeam(id){
  const team=raceTeam(id);
  if(current===team)return;
  const models=rig.tiers.map(tier=>{
   const o=tier.clone(true);rig.style(o,team,false);o.visible=false;return o;
  });
  hulls.clear();hulls.add(...models);current=team;
  root.name='U-'+team.number+' · '+team.name;
  shaft=level=0;
 }
 setTeam(initialTeam);root.add(hulls);root.visible=false;scene.add(root);
 return {root,setTeam,get name(){return root.name;},get eye(){return hulls.children[0].getObjectByName('Driver_Eye');},show(sim,first,dt){
  const p=sim.pose,s=sim.telemetry,power=s.powerPercent/100;shaft+=dt*76*power;
  root.visible=true;root.position.set(p.x,p.y,p.z);root.rotation.set(p.pitch,p.heading,p.roll,'YXZ');
  level=rig.animate(hulls,{speedMps:p.speed,planing:s.planing,spool:power,shaft,throttle:s.throttle,helm:-s.steer,wing:Math.max(-1,Math.min(1,-p.pitch*4)),timeSeconds:performance.now()*.001,fuel:1},level,first?0:12,'high',0,first);
  root.updateMatrixWorld(true)
 }};
}
