/** Test-only bridge from exact wildlife and optional rock-support source to the already reviewed source.
 * Runtime/native evidence execute raw files. Original authority pins and the
 * archived collision fixture remain immutable. The pre-existing DYC material
 * classifications have their own prior stage, separate from the new fur rule. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fixture from '../../scripts/wildlife-source-projection.json' with {type:'json'};
import {isReviewedMergedSource,mergedParentSource} from './mergedSourceProjection.test-support.ts';
import {reviewedAquaticWorldSource} from './aquaticWorldSourceProjection.test-support.ts';

type Projection={baseBlob:string;integratedBlob:string;edits:{offset:number;length:number;baseText:string}[]};
const inputs:Readonly<Partial<Record<string,Projection>>>=fixture.inputs;
const priorMaterialRules=fixture.priorMaterialRules;
const blob=(bytes:Buffer)=>createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
function recover(file:string,integrated:Buffer,projection:Projection,label:string){
 const actual=blob(integrated);if(actual===projection.baseBlob)return integrated;
 assert.equal(actual,projection.integratedBlob,label+' '+file);
 let cursor=0;const sections:Buffer[]=[];
 for(const edit of projection.edits){
  assert(Number.isSafeInteger(edit.offset)&&Number.isSafeInteger(edit.length)&&edit.length>=0&&edit.offset>=cursor&&edit.offset+edit.length<=integrated.length,'Invalid source projection edit '+file);
  sections.push(integrated.subarray(cursor,edit.offset),Buffer.from(edit.baseText));cursor=edit.offset+edit.length;
 }
 sections.push(integrated.subarray(cursor));const original=Buffer.concat(sections);
 assert.equal(blob(original),projection.baseBlob,'Exact prior integrated source '+file);
 return original;
}
export function wildlifeOriginalIntegratedSource(file:string,integrated:Buffer){
 integrated=reviewedAquaticWorldSource(file,integrated);
 if(isReviewedMergedSource(file,integrated))integrated=mergedParentSource(file,integrated,'branch');
 const projection=inputs[file];if(!projection)return integrated;
 // Already archived inputs remain valid; no unpinned intermediate is accepted.
 if(file===priorMaterialRules.file&&blob(integrated)===priorMaterialRules.baseBlob)return integrated;
 const label=file==='src/belle/world.ts'?'Exact reviewed world wildlife integration':'Exact reviewed wildlife source';
 return recover(file,integrated,projection,label);
}
export function historicalMaterialRulesSource(file:string,integrated:Buffer){
 return file===priorMaterialRules.file?recover(file,integrated,priorMaterialRules,'Exact prior reviewed DYC material rules'):integrated;
}
