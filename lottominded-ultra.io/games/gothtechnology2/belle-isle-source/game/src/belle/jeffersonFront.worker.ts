import {buildFrontBuffers,type JeffersonBuildingPlan} from './jeffersonBuildings.ts';

self.onmessage=({data}:MessageEvent<JeffersonBuildingPlan[]>)=>{
 const fronts=buildFrontBuffers(data);
 const transfer=fronts.flatMap(front=>front.parts.flatMap(part=>part.attributes.map(a=>a.buffer as ArrayBuffer)));
 self.postMessage(fronts,{transfer});
};
