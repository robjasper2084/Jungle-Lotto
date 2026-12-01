import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {makeCanalEcologyPlan} from '../src/belle/canalEcologyPlan.ts';
import {createCanalFloraModel,CANAL_FLORA_SPECIES} from '../src/belle/canalFloraModels.ts';
const map=JSON.parse(await readFile(new URL('../public/belle/map.json',import.meta.url),'utf8'));
const envelopes={},models=[];
for(const species of CANAL_FLORA_SPECIES){
 let radius=0;
 for(const detail of ['near','far']){
  const model=createCanalFloraModel(species,detail);
  radius=Math.max(radius,model.bounds.radiusMeters);
  models.push({species,detail,triangles:model.triangleCount,leaves:model.leafCount,flowers:model.flowerCount,bounds:model.bounds});
  model.geometry.dispose();model.material.dispose();
 }
 envelopes[species]=Math.ceil((radius+.02)*1000)/1000;
}
const plan=makeCanalEcologyPlan(map,envelopes);
const bytes=JSON.stringify(plan)+'\n',target=new URL('../src/belle/canalEcologyPlacements.json',import.meta.url);
if(process.argv.includes('--check')){
 if(await readFile(target,'utf8')!==bytes)throw Error('Committed canal ecology plan differs from its deterministic source builder');
}else await writeFile(target,bytes);
console.log(JSON.stringify({sha256:createHash('sha256').update(bytes).digest('hex'),plants:plan.plants.length,
 species:plan.plants.reduce((a,p)=>(a[p.species]=(a[p.species]||0)+1,a),{}),zones:plan.zones,views:plan.views,models},null,2));
