import type * as T from 'three';
import type {ParkMap,ParkTerrain} from './terrain.ts';
import type {createWorld} from './world.ts';
import {takeLivingIslandTreeSites} from './nature.ts';
import {addLivingFauna,addIslandUtilityAccess} from './livingIsland.ts';
import {createIslandSoundField} from './islandSoundField.ts';
export {installLivingSoilPreview} from './livingSoilPreview.ts';

type World=Awaited<ReturnType<typeof createWorld>>;
type Options={visual:boolean;spatial:boolean;soil?:{gardenMaterials:number;woodlandMaterials:number}};
/** Optional consumer layer; the original world, terrain, collision and quality controller remain authoritative. */
export function attachLivingIsland(scene:T.Scene,map:ParkMap,terrain:ParkTerrain,world:World,options:Options){
 const trees=takeLivingIslandTreeSites(scene);
 if(!trees)throw Error('Living Island preview requires the actual loaded tree placement plan');
 const fauna=options.visual?addLivingFauna(scene,map,terrain,trees):undefined;
 const utility=options.visual?addIslandUtilityAccess(scene,map,terrain):undefined;
 const soundField=options.spatial?createIslandSoundField(map,terrain,trees,()=>fauna?.audioBirds()??[]):undefined;
 const base=world.update;
 let disposed=false,lastQuality='';
 const update:typeof world.update=(...args)=>{
  base.apply(world,args);
  if(disposed||!fauna)return;
  const quality=world.quality.effective;
  if(quality!==lastQuality){lastQuality=quality;fauna.setQuality(quality);}
  fauna.update(args[0],args[1],args[2]);
 };
 if(fauna)world.update=update;
 const stats={enabled:options.visual,spatial:options.spatial,soil:options.soil,fauna:fauna?.stats,
  utilityAccess:utility?{roadCovers:utility.roadCovers,walkAccess:utility.walkAccess,tiles:utility.tiles,provenance:utility.provenance}:undefined};
 Object.defineProperty(world.stats,'livingIslandPreview',{value:stats,enumerable:true,configurable:true});
 return {soundField,utilitySites:utility?.sites??[],stats,dispose(){
  if(disposed)return;disposed=true;
  if(world.update===update)world.update=base;
  fauna?.dispose();utility?.dispose();
 }};
}
