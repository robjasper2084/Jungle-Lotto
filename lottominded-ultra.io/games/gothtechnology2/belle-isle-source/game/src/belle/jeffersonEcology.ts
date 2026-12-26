import * as T from 'three';
import placementData from './jeffersonEcologyPlacements.json' with {type:'json'};
import type {JeffersonEcologyPlan} from './jeffersonEcologyPlan.ts';
import type {ParkTerrain} from './terrain.ts';
import {addJeffersonFlora} from './jeffersonFlora.ts';
import {moveTunnelPlant} from './tunnelPlanting.ts';
import {addJeffersonFauna} from './jeffersonFauna.ts';
import {installJeffersonShallows} from './jeffersonShallows.ts';
import canalPlacementData from './canalEcologyPlacements.json' with {type:'json'};
import {addCanalEcology} from './canalEcology.ts';
import type {CanalEcologyPlan} from './canalEcologyPlan.ts';
const plan=placementData as unknown as JeffersonEcologyPlan;
export const jeffersonEcologyReplacements:ReadonlySet<string>=new Set(plan.replacedTrees);

/** Loaded only by VITE_JEFFERSON_ECOLOGY_PREVIEW=1. Ordinary builds keep their
 * original models, world initialization, water shaders and Guide destinations. */
export async function addJeffersonEcology(scene:T.Scene,terrain:ParkTerrain){
 const flora=await addJeffersonFlora(scene,plan.plants.map(p=>moveTunnelPlant(p,terrain)));
 const shallows=installJeffersonShallows(scene,terrain,plan.shallows);
 // A rejected visibility shoal also rejects its fish. Invisible underwater
 // models must not be counted as a completed aquatic integration.
 const fishVisible=(p:typeof plan.fauna[number])=>p.species!=='bass'&&p.species!=='perch'||shallows.stats.sites.some(s=>Math.hypot(p.x-s.x,p.z-s.z)+p.radius+.55<s.radius);
 const fauna=addJeffersonFauna(scene,terrain,plan.fauna.filter(fishVisible));
 const canalPlan=canalPlacementData as unknown as CanalEcologyPlan;
 const canal=await addCanalEcology(scene,terrain,canalPlan,{realism:import.meta.env.VITE_BELLE_CANAL_REALISM==='1'});
 const snapshot=()=>({enabled:true,islandGroves:structuredClone(plan.islandGroves),flora:structuredClone(flora.stats),fauna:structuredClone(fauna.stats),shallows:structuredClone(shallows.stats),canal:structuredClone(canal.stats),animation:fauna.animationSnapshot()});
 const observe=typeof location!=='undefined'&&new URLSearchParams(location.search).has('gds-capture');
 if(observe)Object.defineProperty(window,'__jeffersonEcology',{value:snapshot,writable:false,configurable:true});
 return {views:[...plan.views,...canalPlan.views],stats:{islandGroves:plan.islandGroves,flora:flora.stats,fauna:fauna.stats,shallows:shallows.stats,canal:canal.stats,productionAccepted:false},
  update(time:number,x:number,z:number,running:boolean){flora.update(x,z);fauna.update(time,x,z,running);shallows.update(x,z);canal.update(x,z);},
  setQuality(value:string){flora.setQuality(value);fauna.setQuality(value);shallows.setQuality();canal.setQuality(value);},
  dispose(){canal.dispose();flora.dispose();fauna.dispose();shallows.dispose();if(observe)Reflect.deleteProperty(window,'__jeffersonEcology');},
 };
}
