import {ParkTerrain,type ParkMap} from './terrain.ts';
import {buildRiverGraph,riverSafety} from './riverGraph.ts';
import canyonData from './riverExploration/detroit-river-canyons.json' with {type:'json'};
import {validateRiverBedField,type RiverBedField} from './riverExplorationPlan.ts';

self.onmessage=async({data}:MessageEvent<ParkMap>)=>{
 try{
  const terrain=new ParkTerrain(data,true);
  const field=validateRiverBedField(canyonData as RiverBedField);
  self.postMessage(await buildRiverGraph(field,riverSafety(terrain,field)));
 }catch{self.postMessage(undefined);}
};
