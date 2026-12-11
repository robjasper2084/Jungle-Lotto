import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {reviewedAquaticWorldSource,AQUATIC_WORLD_INTEGRATED_BLOB,AQUATIC_WORLD_PREVIOUS_BLOB} from './aquaticWorldSourceProjection.test-support.ts';
import {collisionSourceBlob,historicalCollisionSource} from './stagedLandmarkCollisionSource.test-support.ts';
import {wildlifeOriginalIntegratedSource} from './wildlifeSourceProjection.test-support.ts';
import {mergedParentSource} from './mergedSourceProjection.test-support.ts';
import {originalWorldAuthoritySource} from './waterfrontMaterialReadiness.test-support.ts';

const file='src/belle/world.ts';
const current=readFileSync(new URL('./world.ts',import.meta.url));
const readiness=readFileSync(new URL('./waterfrontMaterialReadiness.ts',import.meta.url));

test('only the complete pinned aquatic world reconstructs exact pre-integration bytes without mutating its input',()=>{
 assert.equal(collisionSourceBlob(current),AQUATIC_WORLD_INTEGRATED_BLOB);
 const saved=Buffer.from(current),previous=reviewedAquaticWorldSource(file,current);
 assert.equal(collisionSourceBlob(previous),AQUATIC_WORLD_PREVIOUS_BLOB);
 assert.deepEqual(current,saved);
 assert.equal(reviewedAquaticWorldSource(file,previous),previous,'the exact prior source remains unchanged');
 assert.equal(reviewedAquaticWorldSource('src/belle/other.ts',current),current,'the receipt cannot project another file');
 assert.match(previous.toString(),/addNativeFish\(scene,data,terrain,water\.beachShelf\)/);
 assert.doesNotMatch(previous.toString(),/from '\.\/aquaticEnvironment\.ts'/);
});

test('every new aquatic integration region and unrelated raw-source edits remain rejected by historical guards',()=>{
 const source=current.toString();
 const mutations=[
  ["from './aquaticEnvironment.ts'","from './other-aquatic.ts'"],
  ['const shipWakes:PhysicalShipWake[]=[];','const shipWakes:PhysicalShipWake[]=otherWakes;'],
  ['createFishWakeBridge((x,z)=>getDisplayedWater(scene)?.datum(x,z)??0)','createFishWakeBridge(()=>0)'],
  ['{wakes:()=>fishWakes.wakes,sampleCurrent:','{wakes:()=>[],sampleCurrent:'],
  ['sampleAuthoredWaterCurrent(waterY,out);','out.x=out.z=0;'],
  ['let playerWake:PhysicalShipWake|null=null;','let playerWake:PhysicalShipWake|null=otherWake;'],
  ['collectShipWakes(shipWakes,playerWake,scene.userData.fleetWakes,','collectShipWakes(shipWakes,null,undefined,'],
  ['water.setShipWakes(shipWakes);','water.setShipWakes([]);'],
  ['if(nativeFish)fishWakes.update(shipWakes);','if(nativeFish)fishWakes.update([]);'],
  ['mirrorBridge(camera,skyLight.sun,quality.effective);',''],
 ] as const;
 const changed=mutations.map(([from,to])=>{const text=source.replace(from,to);assert.notEqual(text,source,'Raw aquatic negative control must mutate '+from);return Buffer.from(text);});
 changed.push(Buffer.concat([current,Buffer.from('\n')]));
 for(const bytes of changed){
  assert.equal(reviewedAquaticWorldSource(file,bytes),bytes,'an unpinned source must never be projected');
  assert.throws(()=>wildlifeOriginalIntegratedSource(file,bytes),/Exact reviewed world wildlife integration/);
  assert.throws(()=>historicalCollisionSource(file,bytes),/Exact reviewed world wildlife integration/);
  assert.throws(()=>originalWorldAuthoritySource(bytes,readiness),/Exact reviewed world wildlife integration/);
  for(const parent of ['branch','main'] as const)assert.throws(()=>mergedParentSource(file,bytes,parent),/Exact reviewed merged source/);
 }
});
