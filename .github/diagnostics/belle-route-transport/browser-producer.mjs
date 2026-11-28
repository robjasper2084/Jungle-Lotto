// The original source modules are transformed by Vite without source edits.
import {ParkTerrain} from '/src/belle/terrain.ts';
import {readStagedRouteGround,readStagedRouteSweeps} from '/src/belle/stagedLandmarkGroundFit.ts';

export function installOriginalRouteProducer({map,solids,registeredBoulderIndices}){
 const terrain=new ParkTerrain(map),registered=new Set(registeredBoulderIndices);let rocks=0;
 if(registered.size!==90||registeredBoulderIndices.length!==90||!registeredBoulderIndices.every(index=>Number.isInteger(index)&&index>=0&&index<solids.length&&solids[index].kind==='rock'))throw Error('Invalid original boulder registration binding');
 // Replay the original source-owned additions in their exact retained order.
 // registerBoulders also adds its rock to flightSolids, so never add it twice.
 for(const [index,solid]of solids.entries()){
  if(registered.has(index)){const {x,z,bottom,top,radius}=solid;terrain.registerBoulders([{x,z,bottom,top,radius}]);rocks++;}
  else terrain.flightSolids.add(solid);
 }
 const seen=new WeakSet(),stack=[map,solids];while(stack.length){const value=stack.pop();if(value===null||typeof value!=='object'||seen.has(value))continue;seen.add(value);for(const child of Object.values(value))stack.push(child);Object.freeze(value);}
 Object.freeze(terrain);
 globalThis.__routeProducerCalls=0;globalThis.__routeProducerRecords=[];globalThis.__lastRouteInput=null;
 const call=(method,values)=>{
  globalThis.__routeProducerCalls++;globalThis.__lastRouteInput=values;
  const record={ordinal:globalThis.__routeProducerCalls,method,inputRows:values.length,startedAt:performance.now(),finishedAt:null,elapsedMs:null,error:null};globalThis.__routeProducerRecords.push(record);
  try{return method==='routeGround'?readStagedRouteGround(terrain,values):readStagedRouteSweeps(terrain,values);}
  catch(error){record.error=String(error);throw error;}
  finally{record.finishedAt=performance.now();record.elapsedMs=record.finishedAt-record.startedAt;}
 };
 globalThis.__stagedLandmarkProof=Object.freeze({routeGround:values=>call('routeGround',values),routeSweeps:values=>call('routeSweeps',values)});
 return{producer:'Unmodified readStagedRouteGround/readStagedRouteSweeps with original ParkTerrain',solids:solids.length,boulders:rocks,directRockFlightSolids:solids.filter(s=>s.kind==='rock').length-rocks,originalAdditionOrderPreserved:true,
  sourceConstruction:'Same ParkTerrain(map) and source-owned additions as originalExteriorTerrain; no mainland-mode extension, actors, scene rendering or gameplay loop',immutableGeometry:true,cacheScope:'Original deterministic internal polygon cache only; no added query/result cache'};
}
