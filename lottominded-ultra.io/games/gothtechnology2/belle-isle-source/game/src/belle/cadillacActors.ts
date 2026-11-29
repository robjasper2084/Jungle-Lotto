import {CadillacRide,cadillacModel,cloneCadillacModel,type CadillacVariant} from './cadillacRide.ts';
import {cadillacHeroModel,cadillacHoodieDriverModel} from './cadillacHero.ts';
import {boerboelModel} from './parkCompanion.ts';
import type {CarController} from './carController.ts';
import type {ParkTerrain} from './terrain.ts';

export async function prepareCadillacActor(terrain:ParkTerrain,variant:CadillacVariant,controller?:CarController,signal?:AbortSignal){
 const [source,occupants,driver]=await Promise.all([
  cadillacModel(variant),
  variant==='cadillac'?Promise.all([cadillacHeroModel(),boerboelModel()]).then(([hero,dog])=>({hero:hero.scene,dog,heroClips:hero.animations})).catch(()=>undefined):undefined,
  variant==='hydraulic-cadillac'?cadillacHoodieDriverModel().catch(()=>undefined):undefined,
 ]);
 signal?.throwIfAborted();
 const owned=cloneCadillacModel(source);
 try{
  const ride=new CadillacRide(owned.model,terrain,occupants,variant,driver,controller);
  return {ride,dispose(){ride.dispose();ride.model.removeFromParent();owned.dispose();}};
 }catch(error){owned.dispose();throw error;}
}
export type CadillacActor=Awaited<ReturnType<typeof prepareCadillacActor>>;
