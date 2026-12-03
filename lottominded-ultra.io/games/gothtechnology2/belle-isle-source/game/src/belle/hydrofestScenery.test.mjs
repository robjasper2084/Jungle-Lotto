import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {selectHydroTreeSites} from './hydrofestSceneryView.mjs';
import {DETROIT_CANDIDATE,TRAINING_COURSE} from './hydrofestDetroitCourse.mjs';

test('Hydrofest keeps the exact existing mapped tree sites, species and authored variation',async()=>{
 const bytes=await readFile(new URL('../../public/belle/nature/placements.json',import.meta.url)),map=JSON.parse(await readFile(new URL('../../public/belle/map.json',import.meta.url))),plan=JSON.parse(bytes);
 assert.equal(createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex'),'bb3185d428998b28a678bf9b2c3e113f0c77668b');
 const before=JSON.stringify(plan),selected=selectHydroTreeSites(map,plan,DETROIT_CANDIDATE);
 assert.equal(selected.length,4183);assert.equal(selected.length,plan.trees.length);
 assert.deepEqual(new Set(selected.map(p=>p.id)),new Set(['maple','willow','pine','birch']));
 selected.forEach((p,i)=>assert.equal(p,plan.trees[i],'No new position, rescaling or replacement record'));
 assert.equal(JSON.stringify(plan),before);assert.deepEqual(selectHydroTreeSites(map,plan,TRAINING_COURSE),[]);
 const sample=plan.trees[0],water=DETROIT_CANDIDATE.coursePoint(0),bad=[
  {...sample,x:water.x,z:water.z}, {...sample,x:NaN}, {...sample,id:'invented-palm'},
  {...sample,scale:0}, {...sample,heightScale:NaN}, {...sample,heightScale:100}
 ];
 assert.deepEqual(selectHydroTreeSites(map,{trees:bad},DETROIT_CANDIDATE),[],'Invalid and on-water display trees must be rejected');
});
