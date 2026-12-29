import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {canalWorldParent} from './canalWorldIntegration.test-support.ts';
import {reviewedAquaticWorldSource} from './aquaticWorldSourceProjection.test-support.ts';
import {reviewedWoodlandSource,reviewedProductionSource} from './productionSourceProjection.test-support.ts';
import {collisionSourceBlob,historicalCollisionSource} from './stagedLandmarkCollisionSource.test-support.ts';
import {wildlifeOriginalIntegratedSource} from './wildlifeSourceProjection.test-support.ts';
import {mergedParentSource} from './mergedSourceProjection.test-support.ts';
import {originalWorldAuthoritySource} from './waterfrontMaterialReadiness.test-support.ts';
import fixture from '../../scripts/canal-world-integration-20261212.json' with {type:'json'};
import aquatic from '../../scripts/aquatic-world-source-projection-20261212.json' with {type:'json'};
import river from '../../scripts/river-source-projection-20261212.json' with {type:'json'};

const file='src/belle/world.ts';
const runtime=readFileSync(new URL('./world.ts',import.meta.url));
const readiness=readFileSync(new URL('./waterfrontMaterialReadiness.ts',import.meta.url));
const parents=['branch','main'] as const;

test('both exact world parents replay the combined runtime and converge before GPU ownership projection',()=>{
 const receipt=readFileSync(new URL('../../scripts/canal-world-integration-20261212.json',import.meta.url));
 assert.equal(collisionSourceBlob(receipt),'d7906fbbe84f32ebf26f9dac0d3cbccdb71222a6');
 assert.equal(fixture.branch.commit,'f5626141760dd0e5a7488a93db9807741c4389e7');
 assert.equal(fixture.main.commit,'615b0772dafd3c1c3a0e3d589c30460461606760');
 assert.equal(collisionSourceBlob(runtime),fixture.integratedBlob);
 const saved=Buffer.from(runtime);
 for(const parent of parents){
  const source=canalWorldParent(file,runtime,parent);
  assert.equal(collisionSourceBlob(source),fixture[parent].blob);
  assert.equal(canalWorldParent('src/belle/other.ts',runtime,parent),runtime);
  for(const other of parents)assert.equal(canalWorldParent(file,source,other),source);
  // Forward replay checks the opposite preimages in each recovered parent.
  let cursor=0,shift=0;
  const chunks:Buffer[]=[];
  for(const edit of fixture[parent].edits){
   const offset=edit.offset-shift,before=Buffer.from(edit.previousText),after=Buffer.from(edit.currentText);
   assert(offset>=cursor&&offset+before.length<=source.length);
   assert.deepEqual(source.subarray(offset,offset+before.length),before);
   chunks.push(source.subarray(cursor,offset),after);
   cursor=offset+before.length;shift+=after.length-before.length;
  }
  chunks.push(source.subarray(cursor));
  assert.deepEqual(Buffer.concat(chunks),runtime);
  assert.deepEqual(historicalCollisionSource(file,source),historicalCollisionSource(file,runtime));
  assert.deepEqual(originalWorldAuthoritySource(source,readiness),originalWorldAuthoritySource(runtime,readiness));
 }
 const branch=reviewedAquaticWorldSource(file,canalWorldParent(file,runtime,'branch'));
 const main=reviewedWoodlandSource(file,canalWorldParent(file,runtime,'main'));
 assert.equal(collisionSourceBlob(branch),'e71334441f8cf897e607572f53cd4a41f4e78f53');
 assert.deepEqual(main,branch,'Both parents must preserve every warmup-owner byte');
 assert.deepEqual(runtime,saved);
});

test('all four aquatic edits retain the exact production river gate and both other river insertions',()=>{
 const gate='||DETROIT_RIVER_REALISM_ENABLED';
 const withGate=(text:string)=>text.replace('water.beachShelf?', 'water.beachShelf'+gate+'?');
 assert.equal(fixture.main.edits.length,aquatic.edits.length);
 for(const [i,edit] of aquatic.edits.entries()){
  assert.equal(fixture.main.edits[i].currentText,withGate(edit.currentText));
  assert.equal(fixture.main.edits[i].previousText,withGate(edit.baseText));
 }
 const insertions=fixture.branch.edits.filter(edit=>edit.previousText===''&&edit.offset>0);
 assert.deepEqual(insertions.map(edit=>edit.currentText),river.inputs[file].edits.map(edit=>edit.currentText));
 assert.equal(insertions[1].currentText,gate);
});

test('every merged span boundary, staging control and unrelated edit is rejected by both parent and historical checks',()=>{
 const controls:Buffer[]=[];
 for(const parent of parents)for(const {offset,length} of fixture[parent].edits){
  for(const index of [offset-1,offset,offset+length-1,offset+length]){
   if(index<0)continue; // The forest import starts at byte zero.
   assert(index<runtime.length);
   const changed=Buffer.from(runtime);changed[index]^=1;controls.push(changed);
  }
 }
 assert.equal(controls.length,39);
 const text=runtime.toString();
 for(const [from,to] of [
  ['water.beachShelf||DETROIT_RIVER_REALISM_ENABLED?', 'water.beachShelf?'],
  ['!wildlifePreview&&!nativeFish','!wildlifePreview'],
  ['wakes:()=>fishWakes.wakes','wakes:()=>[]'],
  ['sampleAuthoredWaterCurrent(waterY,out);',''],
  ['if(nativeFish)fishWakes.update(shipWakes);',''],
  ['forestClearings.map(deerHabitat)','[]'],
  ['const candidate=staged??=await prepareHerd','const candidate=await prepareHerd'],
  ['candidate.group.visible=false;','candidate.group.visible=true;'],
  ['await gpuPreparation.run(async()=>{\n      await warmObjectTextures','await sceneryPreparation.run(async()=>{\n      await warmObjectTextures'],
  ['await warmObjectTextures(renderer,candidate.group);',''],
  ['await warmLandmarkPrograms(renderer,candidate.group,camera,scene);',''],
  ['herd=candidate;staged=undefined;','staged=undefined;'],
  ['herd=candidate;staged=undefined;','herd=candidate;'],
  ['!preparing&&distanceSq<235**2','!preparing&&distanceSq<234**2'],
  ['herd.group.visible=distanceSq<130**2','herd.group.visible=distanceSq<131**2'],
  ['clearing&&distanceSq<60**2','clearing&&distanceSq<61**2'],
  ['setTimeout(()=>{preparing=false},10000)','setTimeout(()=>{preparing=false},10001)'],
  ['updateReleasedWildlife(time,x,z,camera);','updateReleasedWildlife(time,x,z);'],
  ['mirrorBridge(camera,skyLight.sun,quality.effective);',''],
 ]){
  assert.equal(text.split(from).length,2,from);
  controls.push(Buffer.from(text.replace(from,to)));
 }
 controls.push(runtime.subarray(0,-1),Buffer.concat([runtime,Buffer.from('\n')]));
 assert.equal(controls.length,60);
 for(const changed of controls){
  assert.notDeepEqual(changed,runtime);
  for(const parent of parents){
   assert.equal(canalWorldParent(file,changed,parent),changed);
   assert.throws(()=>mergedParentSource(file,changed,parent),/Exact reviewed merged source/);
  }
  assert.equal(reviewedAquaticWorldSource(file,changed),changed);
  assert.equal(reviewedProductionSource(file,changed),changed);
  assert.throws(()=>wildlifeOriginalIntegratedSource(file,changed),/Exact reviewed world wildlife integration/);
  assert.throws(()=>historicalCollisionSource(file,changed),/Exact reviewed world wildlife integration/);
  assert.throws(()=>originalWorldAuthoritySource(changed,readiness),/Exact reviewed world wildlife integration/);
 }
});
