import {GLTFLoader,type GLTF} from 'three/addons/loaders/GLTFLoader.js';
import {applyRealisticMaterials} from './realisticMaterials.ts';

// Reuse the original long-haired, black-suited hero. Vite packages these exact
// repository bytes locally for on-demand use by the Cadillac and Chrysler.
const heroUrl=new URL('../../../../swoop-source/public/exports/rigged-heroes/DS_Man_01.glb',import.meta.url).href;
const mascotUrl=new URL('../../../../swoop-source/public/exports/rigged-heroes/DS_Mascot_Suit_01.glb',import.meta.url).href;
let source:Promise<GLTF>|undefined;
let mascotSource:Promise<GLTF>|undefined;
export function cadillacHeroModel(){
 return source??=new GLTFLoader().loadAsync(heroUrl).then(asset=>{
  applyRealisticMaterials(asset.scene,'actor');return asset;
 }).catch(error=>{source=undefined;throw error;});
}

export function cadillacMascotDriverModel(){
 return mascotSource??=new GLTFLoader().loadAsync(mascotUrl).catch(error=>{mascotSource=undefined;throw error;});
}
