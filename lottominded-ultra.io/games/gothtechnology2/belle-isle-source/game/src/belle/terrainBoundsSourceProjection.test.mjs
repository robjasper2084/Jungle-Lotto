import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import fixture from './terrainBoundsSourceProjection.test-support.json' with {type:'json'};
import {reviewedBridgeSource} from './ultraWorldSourceProjection.test-support.ts';
import {reviewedProductionSource,reviewedTerrainBoundsSource} from './productionSourceProjection.test-support.ts';
import {collisionSourceBlob,historicalCollisionSource,historicalReplayInputs} from './stagedLandmarkCollisionSource.test-support.ts';

// Pre-bounds versions must continue through the existing flight and club projections.
const parents={
 'src/belle/activitiesPlan.ts':'bb6e9b13e41a8b95a8e59a724a395f73ff007ff1',
 'src/belle/aquarium.ts':'1aebb164f9d761d7d8dea5171196f2a86638283f',
 'src/belle/boatClubPlan.ts':'529de7636da1bd849a093630abc0cc200de653d6',
 'src/belle/yachtClub.ts':'111614ff303efc1db473223ce3e10afcf09508b1',
};
test('terrain bounds have exactly four pinned parent sources',()=>{
 assert.deepEqual(Object.keys(fixture.inputs).sort(),Object.keys(parents).sort());
});
for(const [file,parent] of Object.entries(parents)){
 test('only the exact terrain bounds edit restores '+file,async()=>{
  const raw=reviewedBridgeSource(file,await readFile(new URL('../../'+file,import.meta.url))),saved=Buffer.from(raw);
  const pin=fixture.inputs[file];
  assert.equal(collisionSourceBlob(raw),pin.integratedBlob);
  assert.equal(pin.previousBlob,parent);
  assert.equal(pin.edits.length,1);
  const original=reviewedTerrainBoundsSource(file,raw);
  assert.equal(collisionSourceBlob(original),parent);
  assert.deepEqual(raw,saved);
  assert.strictEqual(reviewedTerrainBoundsSource(file,original),original);
  assert.strictEqual(reviewedTerrainBoundsSource('other/'+file,raw),raw);
  assert.deepEqual(reviewedProductionSource(file,raw),reviewedProductionSource(file,original));
  assert.equal(collisionSourceBlob(historicalCollisionSource(file,raw)),historicalReplayInputs[file]);

  const {offset,length}=pin.edits[0];
  const changed=[Buffer.concat([raw,Buffer.from('\n')]),raw.subarray(0,-1)];
  for(const index of new Set([0,offset-1,offset,offset+length-1,raw.length-1])){
   const bytes=Buffer.from(raw);
   bytes[index]^=1;
   changed.push(bytes);
  }
  for(const mutation of changed){
   assert.strictEqual(reviewedTerrainBoundsSource(file,mutation),mutation);
   assert.deepEqual(reviewedProductionSource(file,mutation),mutation);
   if(file.endsWith('/boatClubPlan.ts')||file.endsWith('/yachtClub.ts')){
    assert.throws(()=>historicalCollisionSource(file,mutation),/Exact reviewed integrated collision source/);
   }else{
    // Unchanged historical files are checked by the original solids loader's final blob comparison.
    assert.notEqual(collisionSourceBlob(historicalCollisionSource(file,mutation)),historicalReplayInputs[file]);
   }
  }
 });
}
