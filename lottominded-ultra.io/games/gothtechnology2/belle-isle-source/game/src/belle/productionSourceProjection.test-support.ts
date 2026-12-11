/** Exact test-only reverse projection of known production additions.
 * No application or native evidence path imports this module. Each input and
 * reconstructed output is pinned; an unreviewed edit is returned unchanged so
 * the original historical or merged-source assertion rejects it. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {reviewedUltraWorldSource} from './ultraWorldSourceProjection.test-support.ts';
import fixture from '../../scripts/production-source-projection-20261209.json' with {type:'json'};
type Projection={integratedBlob:string;previousBlob:string;edits:{offset:number;length:number;currentText:string;previousText:string}[]};
const inputs:Readonly<Partial<Record<string,Projection>>>=fixture.inputs;
const blob=(bytes:Buffer)=>createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
export const productionProjectionInputs=inputs;
export function reviewedProductionSource(file:string,bytes:Buffer):Buffer{
 bytes=reviewedUltraWorldSource(file,bytes);
 const projection=inputs[file];if(!projection||blob(bytes)!==projection.integratedBlob)return bytes;
 let cursor=0;const sections:Buffer[]=[];
 for(const edit of projection.edits){
  assert(Number.isSafeInteger(edit.offset)&&Number.isSafeInteger(edit.length)&&edit.length>=0&&edit.offset>=cursor&&edit.offset+edit.length<=bytes.length,'Invalid production projection '+file);
  assert.deepEqual(bytes.subarray(edit.offset,edit.offset+edit.length),Buffer.from(edit.currentText),'Exact production edit preimage '+file);
  sections.push(bytes.subarray(cursor,edit.offset),Buffer.from(edit.previousText));cursor=edit.offset+edit.length;
 }
 sections.push(bytes.subarray(cursor));const restored=Buffer.concat(sections);
 assert.equal(blob(restored),projection.previousBlob,'Exact prior reviewed source '+file);
 return restored;
}
