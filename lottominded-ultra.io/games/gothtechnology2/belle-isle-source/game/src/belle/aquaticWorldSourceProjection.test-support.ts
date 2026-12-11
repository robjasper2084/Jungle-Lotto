/** Test-only inverse of the four reviewed aquatic-world integration edits.
 * Runtime and native evidence always execute the raw current source. Only the
 * complete pinned input can be projected; every other byte sequence remains
 * unchanged for the existing historical source guards to reject. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fixture from '../../scripts/aquatic-world-source-projection.json' with {type:'json'};

export const AQUATIC_WORLD_INTEGRATED_BLOB='154aeb1b71bcd13a501ac5feee440a78162ae882';
export const AQUATIC_WORLD_PREVIOUS_BLOB='f6123b75ea02179f08f5aa3e7fdbf4b12c456833';
const blob=(bytes:Buffer)=>createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
assert.equal(fixture.file,'src/belle/world.ts');
assert.equal(fixture.integratedBlob,AQUATIC_WORLD_INTEGRATED_BLOB);
assert.equal(fixture.baseBlob,AQUATIC_WORLD_PREVIOUS_BLOB);
assert.equal(fixture.edits.length,4);

export function reviewedAquaticWorldSource(file:string,bytes:Buffer):Buffer{
 if(file!==fixture.file||blob(bytes)!==AQUATIC_WORLD_INTEGRATED_BLOB)return bytes;
 let cursor=0;const sections:Buffer[]=[];
 for(const edit of fixture.edits){
  assert(Number.isSafeInteger(edit.offset)&&Number.isSafeInteger(edit.length)&&edit.length>=0&&edit.offset>=cursor&&edit.offset+edit.length<=bytes.length,'Invalid exact aquatic-world inverse edit');
  sections.push(bytes.subarray(cursor,edit.offset),Buffer.from(edit.baseText));cursor=edit.offset+edit.length;
 }
 sections.push(bytes.subarray(cursor));const original=Buffer.concat(sections);
 assert.equal(blob(original),AQUATIC_WORLD_PREVIOUS_BLOB,'Exact previous world bytes after reversing only four aquatic integration edits');
 return original;
}
