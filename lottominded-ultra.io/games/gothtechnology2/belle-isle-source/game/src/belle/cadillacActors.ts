import {CadillacRide,cadillacModel,cloneCadillacModel,type CadillacVariant} from './cadillacRide.ts';
import {cadillacHeroModel,cadillacMascotDriverModel} from './cadillacHero.ts';
import {boerboelModel} from './parkCompanion.ts';
import type {CarController} from './carController.ts';
import type {ParkTerrain} from './terrain.ts';

export async function cadillacOccupants(variant:CadillacVariant){
 if(variant.startsWith('chrysler')){
  // Keep the rear passenger available even if the optional hero fails to load.
  const [hero,dog]=await Promise.all([cadillacHeroModel().catch(()=>undefined),boerboelModel()]);
  return {hero:hero?.scene,dog,heroClips:hero?.animations};
 }
 if(variant!=='cadillac'&&variant!=='hydraulic-cadillac')return;
 const [hero,dog]=await Promise.all([variant==='cadillac'?cadillacHeroModel():cadillacMascotDriverModel(),boerboelModel()]);
 return {hero:hero.scene,dog,heroClips:hero.animations};
}

export async function prepareCadillacActor(terrain:ParkTerrain,variant:CadillacVariant,controller?:CarController,signal?:AbortSignal){
 const [source,occupants]=await Promise.all([cadillacModel(variant),cadillacOccupants(variant).catch(()=>undefined)]);
 signal?.throwIfAborted();
 const owned=cloneCadillacModel(source);
 try{
  const ride=new CadillacRide(owned.model,terrain,occupants,variant,controller);
  return {ride,dispose(){ride.dispose();ride.model.removeFromParent();owned.dispose();}};
 }catch(error){owned.dispose();throw error;}
}
export type CadillacActor=Awaited<ReturnType<typeof prepareCadillacActor>>;
