import {launchPoint,riverPilot} from './riverPilot.mjs';
import {loadZ} from './zLive.mjs';
import modelURL from './Z21-Play.glb?url';
import {BOAT_CLUB,CLUB_PIERS,CLUB_BERTHS,clubLocal} from './boatClubPlan.ts';
let model;
export function ready(){
 return model??=fetch(modelURL).then(async r=>{
  if(!r.ok)throw Error('Unable to load No. 21');
  await loadZ(new Uint8Array(await r.arrayBuffer()));
 }).catch(e=>{model=undefined;throw e});
}
export function boatLayout(){
 return {center:[BOAT_CLUB.x,BOAT_CLUB.z],angle:Math.PI-BOAT_CLUB.heading,deck:.87,
  piers:CLUB_PIERS.map(p=>({u:-p.u,start:-p.v+p.length/2,end:-p.v-p.length/2,width:p.width})),
  boats:Object.values(CLUB_BERTHS).map(p=>{const {u,v}=clubLocal(p.x,p.z);return {u:-u,v:-v,yaw:0,length:14,width:4.6}})};
}
import {berthPlan,mooring} from './zBerth.mjs';
export function boardExplorerSub(map,host,kind,exit){
 const index=kind==='red'?0:1;
 const berth=mooring(berthPlan(boatLayout(),map),index===0?-1:1,1,0);
 const point=launchPoint(host.terrain,berth,kind);
 if(!point)throw Error('Club exit blocked');
 return riverPilot(host,point,{...berth,club:1,index,menu:true},exit);
}
