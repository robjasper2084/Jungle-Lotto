import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {reviewedProductionSource,productionProjectionInputs} from './productionSourceProjection.test-support.ts';
import {reviewedAquaticWorldSource} from './aquaticWorldSourceProjection.test-support.ts';
import {AUTONOMOUS_WORLD_INTEGRATED_BLOB} from './autonomousWorldSourceProjection.test-support.ts';
import {collisionSourceBlob,historicalCollisionSource,historicalReplayInputs} from './stagedLandmarkCollisionSource.test-support.ts';

const game=new URL('../../',import.meta.url);
const receipt=readFileSync(new URL('scripts/production-source-projection-20261209.json',game));
const read=(file:string)=>readFileSync(new URL(file,game));
const world='src/belle/world.ts';
const previousWorld='d5c61693b4c4cd4be9e7d580f2942b5a958338f1';

test('the production inverse is the independently retained six-file receipt and preserves every original historical pin',()=>{
 // This exact receipt was first retained in 13e424c8ca90293ddef0387ddf52376a606ba986.
 // Its inputs have separately been checked against production ca26f829 and its
 // outputs against the original Git objects; tests need no network or Git data.
 assert.equal(collisionSourceBlob(receipt),'1eb228b5c1bf2faf077c6c1b8c4b7f23c5f785c9');
 const fixture=JSON.parse(receipt.toString());
 assert.equal(fixture.sourceRevision,'ca26f829f311adc5f39cd6024e7a35938ca627e9');
 assert.equal(fixture.version,1);
 assert.equal(Object.keys(productionProjectionInputs).length,6);
 assert.equal(Object.values(productionProjectionInputs).reduce((n,p)=>n+p!.edits.length,0),36);
 for(const [file,pin] of Object.entries(productionProjectionInputs)){
  assert(pin);
  assert.equal(pin.previousBlob,file===world?AUTONOMOUS_WORLD_INTEGRATED_BLOB:historicalReplayInputs[file],file);
 }
});

test('all six current source files reconstruct the exact reviewed production predecessors without changing runtime bytes',()=>{
 for(const [file,pin] of Object.entries(productionProjectionInputs)){
  assert(pin);
  const raw=read(file),saved=Buffer.from(raw),production=reviewedAquaticWorldSource(file,raw);
  assert.equal(collisionSourceBlob(production),pin.integratedBlob,'Exact production input '+file);
  const prior=reviewedProductionSource(file,production);
  assert.equal(collisionSourceBlob(prior),pin.previousBlob,'Exact original predecessor '+file);
  assert.deepEqual(raw,saved,'Projection must not mutate current source '+file);
  assert.equal(reviewedProductionSource(file,prior),prior,'A historical input remains unchanged '+file);
  assert.equal(reviewedProductionSource('unreviewed/'+file,production),production,'Another file cannot use this receipt '+file);
  assert.equal(collisionSourceBlob(historicalCollisionSource(file,raw)),file===world?previousWorld:historicalReplayInputs[file],
   'The original loader receives its exact historical input '+file);
 }
});

test('all 36 declared production regions and whole-file mutations remain rejected by the original historical source authority',()=>{
 let regionControls=0,wholeFileControls=0;
 for(const [file,pin] of Object.entries(productionProjectionInputs)){
  assert(pin);
  const production=reviewedAquaticWorldSource(file,read(file));
  const controls:Buffer[]=[];
  for(const edit of pin.edits){
   assert(edit.length>0,'This retained receipt has no empty preimages');
   const mutated=Buffer.from(production);mutated[edit.offset]^=1;controls.push(mutated);regionControls++;
  }
  const unrelated=Buffer.from(production);unrelated[0]^=1;
  controls.push(unrelated,Buffer.concat([production,Buffer.from('\n')]),production.subarray(0,-1));wholeFileControls+=3;
  for(const mutated of controls){
   assert.notDeepEqual(mutated,production,'Every control must actually change its input');
   assert.equal(reviewedProductionSource(file,mutated),mutated,'An unknown complete preimage cannot qualify '+file);
   assert.throws(()=>assert.equal(collisionSourceBlob(historicalCollisionSource(file,mutated)),file===world?previousWorld:historicalReplayInputs[file]),{code:'ERR_ASSERTION'},
    'The original historical assertion must reject changed source '+file);
  }
 }
 assert.equal(regionControls,36);assert.equal(wholeFileControls,18);
});
