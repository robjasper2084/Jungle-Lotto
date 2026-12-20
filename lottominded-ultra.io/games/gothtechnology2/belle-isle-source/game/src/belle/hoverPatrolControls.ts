import type {Object3D} from 'three';
import {equipPoliceHover} from './policeHover.ts';
import {armSiren,sirenMuted,sirenSound} from './patrolAudio.mjs';

/** Keep each unit's warning lights and siren independent, including split views. */
export function hoverPatrolControls(model:Object3D){
 const equipment=equipPoliceHover(model);
 let elapsed=0,lights=false,disposed=false;
 let tone:0|1|2=0;
 function show(dt:number,reduced:boolean){
  if(dt>0&&Number.isFinite(dt))elapsed+=dt;
  equipment.update(elapsed,lights,reduced);
 }
 function quiet(){
  if(disposed)return;
  lights=false;tone=0;elapsed=0;
  sirenSound(model,0);
  show(0,false);
 }
 show(0,false);
 return {
  get lights(){return lights;},
  get siren(){return sirenMuted()?0:tone;},
  action(command:'beacon'|'wail'|'yelp'){
   if(disposed)return;
   if(command==='beacon'){lights=!lights;return;}
   const mode=command==='wail'?1:2;
   tone=tone===mode&&!sirenMuted()?0:mode;
   if(tone)armSiren();else sirenSound(model,0);
  },
  update(dt:number,mounted:boolean,suspended:boolean,reduced:boolean){
   if(disposed)return;
   if(!mounted){quiet();return;}
   if(sirenMuted())tone=0;
   show(suspended?0:dt,reduced);
   sirenSound(model,suspended?0:tone);
  },
  updateRemote(dt:number,beacon:boolean,siren:number,distance:number,reduced:boolean){
   if(disposed)return;
   // Remote updates never arm local audio or override the listener's mute.
   lights=beacon;tone=siren===1||siren===2?siren:0;
   show(dt,reduced);
   sirenSound(model,tone,distance,true);
  },
  quiet,
  dispose(){
   if(disposed)return;
   quiet();disposed=true;equipment.dispose();
  }
 };
}
