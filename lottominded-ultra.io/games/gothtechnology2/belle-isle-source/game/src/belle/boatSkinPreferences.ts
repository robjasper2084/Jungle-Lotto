import {MARITIME_LIVERIES,parseMaritimeAppearance,type MaritimeAppearance,type MaritimeLivery} from './maritimeAppearance.ts';
import type {BoatKind} from './boatProfiles.ts';
export const BOAT_SKIN_STORAGE='belle-boat-skins-v1';
export const BOAT_SKIN_FINISHES=['factory','maintained','river-worn','weathered'] as const;
export type BoatSkinFinish=typeof BOAT_SKIN_FINISHES[number];
export type BoatSkinSelection={livery:MaritimeLivery|'ghoulies';finish:BoatSkinFinish};
const KINDS=['hydroplane','offshore'] as const;
const FINISH:Readonly<Record<BoatSkinFinish,readonly [number,number]>>={
 factory:[0,0],maintained:[.16,.06],'river-worn':[.46,.23],weathered:[.80,.48]
};
const seed:Readonly<Record<BoatKind,number>>={hydroplane:0x208442d9,offshore:0x208489f3};
const fresh=():BoatSkinSelection=>({livery:'lottomind-2084',finish:'factory'});
function parseSelection(value:unknown):BoatSkinSelection|null{
 if(!value||typeof value!=='object'||Array.isArray(value))return null;
 const p=value as Record<string,unknown>;
 if((p.livery!=='ghoulies'&&!MARITIME_LIVERIES.includes(p.livery as MaritimeLivery))||!BOAT_SKIN_FINISHES.includes(p.finish as BoatSkinFinish))return null;
 return {livery:p.livery as BoatSkinSelection['livery'],finish:p.finish as BoatSkinFinish};
}
/** Separate preferences per real player craft. Invalid saved fields fail closed.
 * No remote assets or network protocol changes, no per-frame random stream. */
export class BoatSkinPreferences{
 private selections:Record<BoatKind,BoatSkinSelection>={hydroplane:fresh(),offshore:fresh()};
 constructor(value:unknown=null){
  if(!value||typeof value!=='object'||Array.isArray(value))return;
  const record=value as Record<string,unknown>;if(record.version!==1)return;
  for(const kind of KINDS){const selected=parseSelection(record[kind]);if(selected&&(kind==='offshore'||selected.livery!=='ghoulies'))this.selections[kind]=selected;}
 }
 get(kind:BoatKind){return {...this.selections[kind]};}
 set(kind:BoatKind,value:unknown){const next=parseSelection(value);if(!next||(next.livery==='ghoulies'&&kind!=='offshore'))return false;this.selections[kind]=next;return true;}
 appearance(kind:BoatKind):MaritimeAppearance|null{
  const selected=this.selections[kind];
  const livery=selected.livery==='ghoulies'?'lottomind-2084':selected.livery;
  if(livery==='lottomind-2084'&&selected.finish==='factory')return null;
  const [wear,salt]=FINISH[selected.finish];
  return {seed:seed[kind],wear,salt,livery};
 }
 serialize(){return{version:1,hydroplane:this.get('hydroplane'),offshore:this.get('offshore')};}
}
export function loadBoatSkins(storage?:Pick<Storage,'getItem'>){try{return new BoatSkinPreferences(JSON.parse(storage?.getItem(BOAT_SKIN_STORAGE)??'null'));}catch{return new BoatSkinPreferences();}}
export function saveBoatSkins(storage:Pick<Storage,'setItem'>|undefined,preferences:BoatSkinPreferences){try{storage?.setItem(BOAT_SKIN_STORAGE,JSON.stringify(preferences.serialize()));}catch{/* storage may be unavailable */}}
/** Shared race authority wins without mutating saved local paint. */
export function resolveBoatSkin(preferences:BoatSkinPreferences,kind:BoatKind,shared:MaritimeAppearance|null,locked:boolean){
 if(locked)return {source:'shared' as const,appearance:parseMaritimeAppearance(shared)};
 return {source:'local' as const,appearance:preferences.appearance(kind)};
}
