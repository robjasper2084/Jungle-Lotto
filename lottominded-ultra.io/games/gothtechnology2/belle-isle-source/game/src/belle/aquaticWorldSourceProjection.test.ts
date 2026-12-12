import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import './deerAppearanceWorldSourceProjection.test.ts';
import {reviewedDeerAppearanceWorldSource} from './deerAppearanceWorldSourceProjection.test-support.ts';
import {reviewedAquaticWorldSource,AQUATIC_WORLD_INTEGRATED_BLOB,AQUATIC_WORLD_PREVIOUS_BLOB,CURRENT_AQUATIC_WORLD_INTEGRATED_BLOB,CURRENT_AQUATIC_WORLD_PREVIOUS_BLOB} from './aquaticWorldSourceProjection.test-support.ts';
import {reviewedWarmupOwnerSource} from './productionSourceProjection.test-support.ts';
import {collisionSourceBlob,historicalCollisionSource} from './stagedLandmarkCollisionSource.test-support.ts';
import {wildlifeOriginalIntegratedSource} from './wildlifeSourceProjection.test-support.ts';
import {mergedParentSource} from './mergedSourceProjection.test-support.ts';
import {originalWorldAuthoritySource} from './waterfrontMaterialReadiness.test-support.ts';

const file='src/belle/world.ts';
const current=reviewedDeerAppearanceWorldSource(file,readFileSync(new URL('./world.ts',import.meta.url)));
const readiness=readFileSync(new URL('./waterfrontMaterialReadiness.ts',import.meta.url));
const legacyReceipt=readFileSync(new URL('../../scripts/aquatic-world-source-projection.json',import.meta.url));
const currentReceipt=readFileSync(new URL('../../scripts/aquatic-world-source-projection-20261212.json',import.meta.url));
const legacyFixture=JSON.parse(legacyReceipt.toString()) as {file:string;baseBlob:string;integratedBlob:string;edits:{offset:number;length:number;baseText:string}[]};
const currentFixture=JSON.parse(currentReceipt.toString()) as {file:string;baseCommit:string;baseBlob:string;integratedBlob:string;edits:{offset:number;length:number;baseText:string;currentText:string}[]};

function previousMain(){
 let cursor=0;const sections:Buffer[]=[];
 for(const edit of currentFixture.edits){
  assert(Number.isSafeInteger(edit.offset)&&Number.isSafeInteger(edit.length)&&edit.length>0&&edit.offset>=cursor&&edit.offset+edit.length<=current.length);
  assert.equal(Buffer.byteLength(edit.currentText),edit.length);
  assert.deepEqual(current.subarray(edit.offset,edit.offset+edit.length),Buffer.from(edit.currentText),'Exact merged aquatic preimage');
  sections.push(current.subarray(cursor,edit.offset),Buffer.from(edit.baseText));cursor=edit.offset+edit.length;
 }
 sections.push(current.subarray(cursor));const previous=Buffer.concat(sections);
 assert.equal(collisionSourceBlob(previous),CURRENT_AQUATIC_WORLD_PREVIOUS_BLOB,'Independent reconstruction retains all current-main changes');
 return previous;
}

function legacyWorld(){
 const base=reviewedWarmupOwnerSource(file,previousMain());
 assert.equal(collisionSourceBlob(base),AQUATIC_WORLD_PREVIOUS_BLOB,'The unchanged ownership receipt recovers the original aquatic base');
 // Replay the same four source fragments at their original byte offsets.
 // The old whole-file SHA proves this reconstructs the retained PR406 input;
 // no Git checkout or network access is required by the regression test.
 let cursor=0,shift=0;const sections:Buffer[]=[];
 for(const [index,edit] of legacyFixture.edits.entries()){
  const merged=currentFixture.edits[index],offset=edit.offset-shift,baseText=Buffer.from(edit.baseText),addition=Buffer.from(merged.currentText);
  assert.equal(merged.baseText,edit.baseText,'Rebasing preserves the exact removed source '+index);
  assert.equal(addition.length,edit.length,'Rebasing preserves the original aquatic addition length '+index);
  assert(offset>=cursor&&offset+baseText.length<=base.length);
  assert.deepEqual(base.subarray(offset,offset+baseText.length),baseText,'Exact original aquatic base preimage '+index);
  sections.push(base.subarray(cursor,offset),addition);cursor=offset+baseText.length;shift+=addition.length-baseText.length;
 }
 sections.push(base.subarray(cursor));const legacy=Buffer.concat(sections);
 assert.equal(collisionSourceBlob(legacy),AQUATIC_WORLD_INTEGRATED_BLOB,'The four merged additions are byte-identical to the original aquatic additions');
 return legacy;
}

test('the original aquatic receipt is immutable and the current-main receipt preserves exactly the same four edits',()=>{
 assert.equal(collisionSourceBlob(legacyReceipt),'ca94640571395e7a14fa51ce42feebf86e9be202');
 assert.equal(collisionSourceBlob(currentReceipt),'fa22c79eca5895354c0c0c9892642debd14d719e');
 assert.equal(legacyFixture.file,file);assert.equal(currentFixture.file,file);
 assert.equal(legacyFixture.integratedBlob,AQUATIC_WORLD_INTEGRATED_BLOB);
 assert.equal(legacyFixture.baseBlob,AQUATIC_WORLD_PREVIOUS_BLOB);
 assert.equal(currentFixture.integratedBlob,CURRENT_AQUATIC_WORLD_INTEGRATED_BLOB);
 assert.equal(currentFixture.baseBlob,CURRENT_AQUATIC_WORLD_PREVIOUS_BLOB);
 assert.equal(currentFixture.baseCommit,'4eebef698c5137ca32510789f02a411d20925fb8');
 assert.equal(legacyFixture.edits.length,4);assert.equal(currentFixture.edits.length,4);
 assert.equal(collisionSourceBlob(current),CURRENT_AQUATIC_WORLD_INTEGRATED_BLOB);
 assert.notEqual(CURRENT_AQUATIC_WORLD_PREVIOUS_BLOB,AQUATIC_WORLD_PREVIOUS_BLOB,'Aquatic projection does not remove current-main GPU changes');
 legacyWorld();
});

test('only the complete pinned aquatic world reconstructs exact pre-integration bytes without mutating its input',()=>{
 for(const [source,integratedPin,previousPin] of [[current,CURRENT_AQUATIC_WORLD_INTEGRATED_BLOB,CURRENT_AQUATIC_WORLD_PREVIOUS_BLOB],[legacyWorld(),AQUATIC_WORLD_INTEGRATED_BLOB,AQUATIC_WORLD_PREVIOUS_BLOB]] as const){
  assert.equal(collisionSourceBlob(source),integratedPin);
  const saved=Buffer.from(source),previous=reviewedAquaticWorldSource(file,source);
  assert.equal(collisionSourceBlob(previous),previousPin);
  assert.deepEqual(source,saved);
  assert.equal(reviewedAquaticWorldSource(file,previous),previous,'the exact prior source remains unchanged');
  assert.equal(reviewedAquaticWorldSource('src/belle/other.ts',source),source,'the receipt cannot project another file');
  assert.match(previous.toString(),/addNativeFish\(scene,data,terrain,water\.beachShelf\)/);
  assert.doesNotMatch(previous.toString(),/from '\.\/aquaticEnvironment\.ts'/);
 }
});

test('every new aquatic integration region and unrelated raw-source edits remain rejected by historical guards',()=>{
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
 for(const [raw,fixture] of [[current,currentFixture],[legacyWorld(),legacyFixture]] as const){
  const source=raw.toString();
  const changed=mutations.map(([from,to])=>{const text=source.replace(from,to);assert.notEqual(text,source,'Raw aquatic negative control must mutate '+from);return Buffer.from(text);});
  changed.push(Buffer.concat([raw,Buffer.from('\n')]),raw.subarray(0,-1));
  const unrelated=Buffer.from(raw);unrelated[0]^=1;changed.push(unrelated);
  assert(fixture.edits.every(edit=>edit.offset>0),'The unrelated edit is outside all declared aquatic regions');
  // Exercise both boundaries of all four exact receipt spans, as well as
  // every original semantic mutation, against both supported raw inputs.
  for(const edit of fixture.edits)for(const offset of [edit.offset,edit.offset+edit.length-1]){
   const mutated=Buffer.from(raw);mutated[offset]^=1;changed.push(mutated);
  }
  for(const bytes of changed){
   assert.notDeepEqual(bytes,raw,'Every aquatic control changes the raw input');
   assert.equal(reviewedAquaticWorldSource(file,bytes),bytes,'an unpinned source must never be projected');
   assert.throws(()=>wildlifeOriginalIntegratedSource(file,bytes),/Exact reviewed world wildlife integration/);
   assert.throws(()=>historicalCollisionSource(file,bytes),/Exact reviewed world wildlife integration/);
   assert.throws(()=>originalWorldAuthoritySource(bytes,readiness),/Exact reviewed world wildlife integration/);
   for(const parent of ['branch','main'] as const)assert.throws(()=>mergedParentSource(file,bytes,parent),/Exact reviewed merged source/);
  }
 }
});
