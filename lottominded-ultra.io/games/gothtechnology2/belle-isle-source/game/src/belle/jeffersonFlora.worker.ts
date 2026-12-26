import {createJeffersonFloraModel,JEFFERSON_FLORA_SPECIES,JEFFERSON_FLORA_SPECS} from './jeffersonFloraModels.ts';
import type {PreparedPlant} from './jeffersonFloraPreload.ts';

self.onmessage=()=>{
 const plants:PreparedPlant[]=[],transfer:ArrayBuffer[]=[];
 for(const species of JEFFERSON_FLORA_SPECIES)for(const variant of ['near','far','flight'] as const){
  const compact=variant==='flight';
  if(compact&&JEFFERSON_FLORA_SPECS[species].kind!=='tree')continue;
  const {geometry,material,...plant}=createJeffersonFloraModel(species,variant==='near'?'near':'far',compact);
  const {min,max}=geometry.boundingBox!,{center,radius}=geometry.boundingSphere!;
  const attributes=Object.entries(geometry.attributes).map(([name,a])=>{
   const array=a.array as Float32Array;
   transfer.push(array.buffer as ArrayBuffer);
   return {name,array,size:a.itemSize};
  });
  plants.push({...plant,compact,attributes,name:geometry.name,metadata:geometry.userData,
   box:[...min.toArray(),...max.toArray()],sphere:[...center.toArray(),radius]});
  geometry.dispose();material.dispose();
 }
 self.postMessage(plants,{transfer});
};
