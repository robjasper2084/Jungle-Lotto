import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import bridge from '../../scripts/bridge-ipad-source-projection-20261230.json' with {type:'json'};
import terrain from '../../scripts/bridge-jefferson-terrain-projection.json' with {type:'json'};
import {terrainParent,reviewedBridgeSource,reviewedSliceSource} from './ultraWorldSourceProjection.test-support.ts';
import slice from '../../scripts/tablet-warmup-slice-projection-20270101.json' with {type:'json'};
import {collisionSourceBlob,historicalCollisionSource,historicalReplayInputs} from './stagedLandmarkCollisionSource.test-support.ts';

const pins={
 "src/belle/facilityPlan.ts": [
  "257b7a114cc8a8865f3ba54d306c444d4842c199",
  "4db3f2e071c7034723f4ee576b61abcaac7eedad",
  4
 ],
 "src/belle/flightCollision.ts": [
  "8fb7c43ca85b78fd9b75d00926875577065b885d",
  "8b73c99b0b98a0af646eabe5141ff0fcca2799b3",
  2
 ],
 "src/belle/playgrounds.ts": [
  "60b8451f8e24ed8634baed7f631d73661f9f3150",
  "6ae5ec1f398f2c16515d0167053a8bdeddfef477",
  3
 ],
 "src/belle/sceneWarmup.ts": [
  "8411e5a3e2eec8d1ee9b61a80359355b03f93e5b",
  "1808e0a41e21859fd5c242a08082a17bd8f2fc48",
  18
 ],
 "src/belle/smallBridges.ts": [
  "a8f86886086a4bdd640b41a53320e0ac87171810",
  "82e117da474c9098543099ca54c3279d50a58a27",
  4
 ],
 "src/belle/terrain.ts": [
  "61a546a0a623ca82689ecf249ea95044a073df52",
  "cd9dfde54ce7295293045639f7c731c76d0a53f0",
  2
 ],
 "src/belle/yachtClub.ts": [
  "07629f80d4b0fdc53fac05ecbb62a92e66b36e3f",
  "b1ee99f6e412471f3857f519bd85cb27b2ce0b9a",
  2
 ]
};
test('only the seven archived inputs changed by the bridge work are projected',()=>{
 assert.deepEqual(Object.keys(bridge.inputs).sort(),Object.keys(pins).sort());
});
test('only the reviewed tablet warmup restores the exact original bridge input',async()=>{
 const file='src/belle/sceneWarmup.ts',live=await readFile(new URL('../../'+file,import.meta.url)),saved=Buffer.from(live);
 assert.equal(collisionSourceBlob(live),'f6e51dce95146ae608be266c3de5be232d076b1d');
 const parent=reviewedSliceSource(file,live);
 assert.equal(collisionSourceBlob(parent),pins[file][0]);
 assert.strictEqual(reviewedSliceSource(file,parent),parent);
 assert.strictEqual(reviewedSliceSource('other/'+file,live),live);
 assert.deepEqual(reviewedBridgeSource(file,live),reviewedBridgeSource(file,parent));
 assert.equal(collisionSourceBlob(historicalCollisionSource(file,live)),historicalReplayInputs[file]);
 assert.equal(slice.inputs[file].edits.length,4);
 for(const {offset,length} of slice.inputs[file].edits){
  for(const i of [offset-1,offset,offset+length-1,offset+length]){
   const altered=Buffer.from(live);altered[i]^=1;
   assert.strictEqual(reviewedBridgeSource(file,altered),altered);
  }
 }
 assert.deepEqual(live,saved);
});
for(const [file,[candidate,prior,count]] of Object.entries(pins)){
 test('exact bridge source and historical replay for '+file,async()=>{
  const live=terrainParent(file,reviewedSliceSource(file,await readFile(new URL('../../'+file,import.meta.url))),'bridge'),saved=Buffer.from(live);
  const pin=bridge.inputs[file];
  assert.equal(collisionSourceBlob(live),candidate);
  assert.equal(pin.integratedBlob,candidate);
  assert.equal(pin.previousBlob,prior);
  assert.equal(pin.edits.length,count);
  const restored=reviewedBridgeSource(file,live);
  assert.equal(collisionSourceBlob(restored),prior);
  assert.strictEqual(reviewedBridgeSource(file,restored),restored);
  assert.strictEqual(reviewedBridgeSource('other/'+file,live),live);
  for(const input of [live,restored]){
   assert.equal(collisionSourceBlob(historicalCollisionSource(file,input)),historicalReplayInputs[file]);
  }
  const offsets=new Set([0,live.length-1]);
  for(const {offset,length,currentText} of pin.edits){
   assert.equal(length,Buffer.byteLength(currentText));
   assert.deepEqual(live.subarray(offset,offset+length),Buffer.from(currentText));
   for(const edge of [offset,offset+length]){
    if(edge>0)offsets.add(edge-1);
    if(edge<live.length)offsets.add(edge);
   }
  }
  const reject=bytes=>assert.strictEqual(reviewedBridgeSource(file,bytes),bytes);
  reject(Buffer.concat([live,Buffer.from('\n')]));
  reject(live.subarray(0,-1));
  for(const i of offsets){const changed=Buffer.from(live);changed[i]^=1;reject(changed);}
  assert.deepEqual(live,saved);
 });
}

test('new tablet suites are required exactly once in the archived runner comparison',async()=>{
 const {projectRecoveryRunner}=await import('../../scripts/staged-landmark-recovery-projection.mjs');
 const source=await readFile(new URL('../../run-tests.mjs',import.meta.url),'utf8');
 const previous=source.slice(0,source.indexOf(",'src/belle/riderQueries.test.ts'"))+
  source.slice(source.indexOf("],{stdio:'inherit'}"));
 assert.equal(collisionSourceBlob(Buffer.from(previous.replace(",'src/belle/serengetiBlock.test.ts','src/belle/serengetiExterior.test.ts'",''))),'0bb0501164827b954291100633d2c503e6592fbb');
 for(const suite of ['serengetiBlock','serengetiExterior','bridgeTrafficDraws']){
  assert.equal(source.split("'src/belle/"+suite+".test."+(suite==='bridgeTrafficDraws'?'mjs':'ts')+"'").length,2);
 }
 const tail=source.slice(previous.indexOf("],{stdio:'inherit'}"),source.indexOf("],{stdio:'inherit'}"));
 const added=tail.match(/,'[^']+'/g);
 assert.equal(added.length,17);
 projectRecoveryRunner(source);
 for(const token of added){
  for(const edit of ['',token+token,",'replacement.test.ts'"]){
   assert.throws(()=>projectRecoveryRunner(source.replace(token,edit)));
  }
 }
});

test('integrated Jefferson and Cadillac contact work reproduces both reviewed terrain files',async()=>{
 const file='src/belle/terrain.ts',bytes=await readFile(new URL('./terrain.ts',import.meta.url));
 assert.equal(collisionSourceBlob(bytes),'3bf6798701e2a8dda4949b79c6edaedd70815510');
 for(const [side,hash] of Object.entries({bridge:'61a546a0a623ca82689ecf249ea95044a073df52',jefferson:'17aa6cc0a7b7588c9f88238fa9a5f9d166ac1f31'})){
  const parent=terrainParent(file,bytes,side);
  assert.equal(collisionSourceBlob(parent),hash);
  assert.deepEqual(historicalCollisionSource(file,bytes),historicalCollisionSource(file,parent));
  assert.strictEqual(terrainParent(file,parent,side),parent);
  for(const {offset,length} of terrain[side].edits){
   for(const i of [offset-1,offset,offset+length-1,offset+length]){
    if(i<0||i>=bytes.length)continue;
    const changed=Buffer.from(bytes);changed[i]^=1;
    assert.strictEqual(terrainParent(file,changed,side),changed);
   }
  }
 }
});
