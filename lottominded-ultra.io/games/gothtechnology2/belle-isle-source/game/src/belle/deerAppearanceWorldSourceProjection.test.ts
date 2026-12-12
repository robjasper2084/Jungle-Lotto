import test from 'node:test';
import {canalWorldParent} from './canalWorldIntegration.test-support.ts';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {reviewedDeerAppearanceWorldSource,DEER_APPEARANCE_WORLD_INTEGRATED_BLOB,DEER_APPEARANCE_WORLD_PREVIOUS_BLOB} from './deerAppearanceWorldSourceProjection.test-support.ts';
import {reviewedAquaticWorldSource,CURRENT_AQUATIC_WORLD_INTEGRATED_BLOB,CURRENT_AQUATIC_WORLD_PREVIOUS_BLOB} from './aquaticWorldSourceProjection.test-support.ts';
import {reviewedProductionSource} from './productionSourceProjection.test-support.ts';
import {collisionSourceBlob,historicalCollisionSource} from './stagedLandmarkCollisionSource.test-support.ts';
import {wildlifeOriginalIntegratedSource} from './wildlifeSourceProjection.test-support.ts';
import {mergedParentSource} from './mergedSourceProjection.test-support.ts';
import {originalWorldAuthoritySource} from './waterfrontMaterialReadiness.test-support.ts';

const file='src/belle/world.ts';
// The original four staging spans use their exact pre-woodland coordinates.
const runtime=canalWorldParent(file,readFileSync(new URL('./world.ts',import.meta.url)),'branch');
const readiness=readFileSync(new URL('./waterfrontMaterialReadiness.ts',import.meta.url));
const receipt=readFileSync(new URL('../../scripts/deer-appearance-world-source-projection-20261212.json',import.meta.url));
const fixture=JSON.parse(receipt.toString()) as {version:number;file:string;baseCommit:string;baseBlob:string;integratedBlob:string;edits:{offset:number;length:number;currentText:string;baseText:string}[]};

function precedingAquaticWorld(){
 let cursor=0;const parts:Buffer[]=[];
 for(const edit of fixture.edits){
  assert(Number.isSafeInteger(edit.offset)&&Number.isSafeInteger(edit.length)&&edit.length>0&&edit.offset>=cursor&&edit.offset+edit.length<=runtime.length);
  assert.equal(Buffer.byteLength(edit.currentText),edit.length);
  assert.deepEqual(runtime.subarray(edit.offset,edit.offset+edit.length),Buffer.from(edit.currentText),'Independent exact deer staging preimage');
  parts.push(runtime.subarray(cursor,edit.offset),Buffer.from(edit.baseText));cursor=edit.offset+edit.length;
 }
 parts.push(runtime.subarray(cursor));const preceding=Buffer.concat(parts);
 assert.equal(collisionSourceBlob(preceding),CURRENT_AQUATIC_WORLD_INTEGRATED_BLOB,'The four deer edits preserve every preceding aquatic-world byte');
 return preceding;
}

test('the deer-appearance receipt binds exactly four staging edits to the unchanged preceding aquatic world',()=>{
 assert.equal(collisionSourceBlob(receipt),'50a025507ec009fbc485a52ff98e1c39c685327f');
 assert.equal(fixture.version,1);assert.equal(fixture.file,file);
 assert.equal(fixture.baseCommit,'0ef188353b52c080739012dc07c5c340f0c6743d');
 assert.equal(fixture.integratedBlob,DEER_APPEARANCE_WORLD_INTEGRATED_BLOB);
 assert.equal(fixture.baseBlob,DEER_APPEARANCE_WORLD_PREVIOUS_BLOB);
 assert.equal(fixture.baseBlob,CURRENT_AQUATIC_WORLD_INTEGRATED_BLOB);
 assert.equal(fixture.edits.length,4);
 assert.equal(collisionSourceBlob(runtime),DEER_APPEARANCE_WORLD_INTEGRATED_BLOB,'The original staging controls use the pinned branch world');
 const previous=precedingAquaticWorld();
 // Replay the four additions onto their exact prior byte positions. This
 // verifies both directions without checking out or synthesizing runtime files.
 let cursor=0,shift=0;const parts:Buffer[]=[];
 for(const edit of fixture.edits){
  const offset=edit.offset-shift,before=Buffer.from(edit.baseText),after=Buffer.from(edit.currentText);
  assert(offset>=cursor&&offset+before.length<=previous.length);
  assert.deepEqual(previous.subarray(offset,offset+before.length),before,'Exact preceding deer staging bytes');
  parts.push(previous.subarray(cursor,offset),after);cursor=offset+before.length;shift+=after.length-before.length;
 }
 parts.push(previous.subarray(cursor));assert.deepEqual(Buffer.concat(parts),runtime);
 assert.match(runtime.toString(),/distanceSq<235\*\*2/);
 assert.match(runtime.toString(),/herd\.group\.visible=distanceSq<130\*\*2/);
 assert.match(runtime.toString(),/setTimeout\(\(\)=>\{preparingHerd=false\},10000\)/);
 assert.doesNotMatch(runtime.toString(),/deerAppearanceWorldSourceProjection/,'The runtime never imports the historical inverse');
});

test('only the complete deer staging pin enters the original aquatic, production and historical authority chain',()=>{
 const saved=Buffer.from(runtime),previous=precedingAquaticWorld();
 assert.deepEqual(reviewedDeerAppearanceWorldSource(file,runtime),previous);
 assert.equal(reviewedDeerAppearanceWorldSource(file,previous),previous,'The prior aquatic input remains unchanged');
 assert.equal(reviewedDeerAppearanceWorldSource('src/belle/other.ts',runtime),runtime,'Another source path cannot use the deer receipt');
 assert.deepEqual(reviewedAquaticWorldSource(file,runtime),reviewedAquaticWorldSource(file,previous));
 assert.equal(collisionSourceBlob(reviewedAquaticWorldSource(file,runtime)),CURRENT_AQUATIC_WORLD_PREVIOUS_BLOB);
 assert.equal(collisionSourceBlob(wildlifeOriginalIntegratedSource(file,runtime)),'0c85e9069a4d098640af7ad2f0bd49b87d3b6c85');
 assert.equal(collisionSourceBlob(historicalCollisionSource(file,runtime)),'d5c61693b4c4cd4be9e7d580f2942b5a958338f1');
 assert.equal(collisionSourceBlob(originalWorldAuthoritySource(runtime,readiness)),'5dd2bdc7dc7b8703eb7f5bed184d5e7543f11bc2');
 for(const [parent,pin] of [['branch','b599e78984f1863b07bfbc34638be6fd71dfc555'],['main','779b1b05b8be8229639d1f6013ff8f93d346154a']] as const){
  assert.equal(collisionSourceBlob(mergedParentSource(file,runtime,parent)),pin);
 }
 assert.deepEqual(runtime,saved,'No inverse may mutate the actual runtime bytes');
});

test('actual deer staging mutations, all span boundaries and unrelated bytes remain rejected by every historical authority',()=>{
 const source=runtime.toString();
 const semanticMutations=[
  [' let stagedHerd:typeof herd;\n',''],
  ['function updateReleasedWildlife(time:number,x:number,z:number,camera:T.Camera){','function updateReleasedWildlife(time:number,x:number,z:number){'],
  ['const candidate=stagedHerd??=await prepareHerd','const candidate=await prepareHerd'],
  ['candidate.group.visible=false;','candidate.group.visible=true;'],
  ['await gpuPreparation.run(async()=>{\n     await warmObjectTextures','await sceneryPreparation.run(async()=>{\n     await warmObjectTextures'],
  ['await warmObjectTextures(renderer,candidate.group);',''],
  ['await warmLandmarkPrograms(renderer,candidate.group,camera,scene);',''],
  ['warmLandmarkPrograms(renderer,candidate.group,camera,scene)','warmLandmarkPrograms(renderer,candidate.group,otherCamera,scene)'],
  ['herd=candidate;stagedHerd=undefined;','herd=candidate;'],
  ['herd=candidate;stagedHerd=undefined;','stagedHerd=undefined;'],
  ['updateReleasedWildlife(time,x,z,camera);','updateReleasedWildlife(time,x,z);'],
  ['!preparingHerd&&distanceSq<235**2','!preparingHerd&&distanceSq<234**2'],
  ['herd.group.visible=distanceSq<130**2','herd.group.visible=distanceSq<131**2'],
  ['setTimeout(()=>{preparingHerd=false},10000)','setTimeout(()=>{preparingHerd=false},10001)'],
  ["from './aquaticEnvironment.ts'","from './other-aquatic.ts'"],
  ['mirrorBridge(camera,skyLight.sun,quality.effective);',''],
 ] as const;
 const controls=semanticMutations.map(([from,to])=>{
  assert.equal(source.split(from).length,2,'Each raw deer-world semantic control has one exact target: '+from);
  const changed=source.replace(from,to);assert.notEqual(changed,source);return Buffer.from(changed);
 });
 let boundaryControls=0;
 for(const edit of fixture.edits)for(const offset of [edit.offset-1,edit.offset,edit.offset+edit.length-1,edit.offset+edit.length]){
  assert(offset>=0&&offset<runtime.length);
  const changed=Buffer.from(runtime);changed[offset]^=1;controls.push(changed);boundaryControls++;
 }
 const unrelated=Buffer.from(runtime);unrelated[0]^=1;
 assert(fixture.edits.every(edit=>edit.offset>0),'Unrelated-byte control is outside every reviewed deer span');
 controls.push(unrelated,Buffer.concat([runtime,Buffer.from('\n')]),runtime.subarray(0,-1));
 assert.equal(semanticMutations.length,16);assert.equal(boundaryControls,16);assert.equal(controls.length,35);
 for(const changed of controls){
  assert.notDeepEqual(changed,runtime,'Every raw deer-world control must change source bytes');
  assert.equal(reviewedDeerAppearanceWorldSource(file,changed),changed,'An unpinned deer world is never projected');
  assert.equal(reviewedAquaticWorldSource(file,changed),changed,'An unpinned deer world cannot enter the aquatic inverse');
  assert.equal(reviewedProductionSource(file,changed),changed,'An unpinned deer world cannot enter production inverses');
  assert.throws(()=>wildlifeOriginalIntegratedSource(file,changed),/Exact reviewed world wildlife integration/);
  assert.throws(()=>historicalCollisionSource(file,changed),/Exact reviewed world wildlife integration/);
  assert.throws(()=>originalWorldAuthoritySource(changed,readiness),/Exact reviewed world wildlife integration/);
  for(const parent of ['branch','main'] as const)assert.throws(()=>mergedParentSource(file,changed,parent),/Exact reviewed merged source/);
 }
});
