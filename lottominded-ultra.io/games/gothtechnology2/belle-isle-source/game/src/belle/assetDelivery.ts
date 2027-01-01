import {DefaultLoadingManager} from 'three';
import {packedStartupUrl} from './startupAssets.ts';
import pins from './assetPins.json' with {type:'json'};
import vehiclePins from './vehicles/assetPins.json' with {type:'json'};
import cadillacHeroPins from './cadillacHeroPins.json' with {type:'json'};
import fleetModelPins from './fleetModelPins.json' with {type:'json'};
import naturePins from './naturePins.json' with {type:'json'};
import hydraulicCadillacPins from './hydraulicCadillacPins.json' with {type:'json'};
import polyhavenRockPins from './polyhavenRockPins.json' with {type:'json'};
import jeffersonApproachPins from './jeffersonApproachPins.json' with {type:'json'};
import jeffersonTexturePins from './jeffersonTexturePins.json' with {type:'json'};
// Pin exact Vite-emitted heroes as well as public models. A future filename
// or binary change fails Pages integrity validation until its pin is updated.
const pinSets=[pins,vehiclePins,cadillacHeroPins,hydraulicCadillacPins,fleetModelPins,naturePins,jeffersonTexturePins,jeffersonApproachPins];
if(import.meta.env.VITE_POLYHAVEN_ROCK_PREVIEW==='1')pinSets.push(polyhavenRockPins);

/** Keep the local authoring build self-contained; production uses exact committed bytes. */
export function configureAssetDelivery(preloadSkyline=true){
 if(!import.meta.env.PROD||['127.0.0.1','localhost'].includes(location.hostname))return;
 const urls=new Map(pinSets.flatMap(group=>group.files.map(file=>[new URL('./'+file.path,document.baseURI).href,group.base+((file as {source?:string}).source??file.path)] as const)));

 // The skyline is a modest, required first-view model. Begin its transfer
 // early; do not preload the 30 MB landmark archive or every selectable vehicle.
 // Match the loader's exact request so the browser can reuse its preload.
 const head=document.head;
 if(head){
  const hinted=new Set(Array.from(head.querySelectorAll<HTMLLinkElement>('link[data-belle-asset-hint]')).map(link=>link.href));
  const hint=(rel:'preconnect'|'preload',href:string)=>{
   if(hinted.has(href))return;
   const link=document.createElement('link');link.rel=rel;link.href=href;link.crossOrigin='anonymous';
   if(rel==='preload'){link.as='fetch';link.fetchPriority='high';}
   link.dataset.belleAssetHint=rel;head.append(link);hinted.add(href);
  };
  for(const origin of new Set(pinSets.map(group=>new URL(group.base).origin+'/')))hint('preconnect',origin);
  const skylinePath='./belle/detroit-skyline.glb',packedSkyline=packedStartupUrl(skylinePath);
  // Packed startup assets use fetch directly, bypassing the pinned GLTF URLs.
  const skyline=packedSkyline?new URL(packedSkyline,document.baseURI).href:urls.get(new URL(skylinePath,document.baseURI).href);
  if(preloadSkyline&&skyline)hint('preload',skyline);
 }
 DefaultLoadingManager.setURLModifier(url=>{const canonical=new URL(url,document.baseURI);canonical.search='';canonical.hash='';return urls.get(canonical.href)??url;});
}
