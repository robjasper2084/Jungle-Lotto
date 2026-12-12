/** Test-only inverse of the four reviewed aquatic-world integration edits.
 * Runtime and native evidence always execute the raw current source. Only the
 * complete pinned input can be projected; every other byte sequence remains
 * unchanged for the existing historical source guards to reject. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fixture from '../../scripts/aquatic-world-source-projection.json' with {type:'json'};
import currentMain from '../../scripts/aquatic-world-source-projection-20261212.json' with {type:'json'};
import {reviewedDeerAppearanceWorldSource} from './deerAppearanceWorldSourceProjection.test-support.ts';

export const AQUATIC_WORLD_INTEGRATED_BLOB='154aeb1b71bcd13a501ac5feee440a78162ae882';
export const AQUATIC_WORLD_PREVIOUS_BLOB='f6123b75ea02179f08f5aa3e7fdbf4b12c456833';
export const CURRENT_AQUATIC_WORLD_INTEGRATED_BLOB='4ce702dc75c2c24814921c1b0e82e36c4f35450d';
export const CURRENT_AQUATIC_WORLD_PREVIOUS_BLOB='e71334441f8cf897e607572f53cd4a41f4e78f53';
type Projection={file:string;integratedBlob:string;baseBlob:string;edits:{offset:number;length:number;baseText:string;currentText?:string}[]};
const blob=(bytes:Buffer)=>createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
assert.equal(fixture.file,'src/belle/world.ts');
assert.equal(fixture.integratedBlob,AQUATIC_WORLD_INTEGRATED_BLOB);
assert.equal(fixture.baseBlob,AQUATIC_WORLD_PREVIOUS_BLOB);
assert.equal(fixture.edits.length,4);
assert.equal(currentMain.file,fixture.file);
assert.equal(currentMain.integratedBlob,CURRENT_AQUATIC_WORLD_INTEGRATED_BLOB);
assert.equal(currentMain.baseBlob,CURRENT_AQUATIC_WORLD_PREVIOUS_BLOB);
assert.equal(currentMain.edits.length,4);
const projections:readonly Projection[]=[fixture,currentMain];

export function reviewedAquaticWorldSource(file:string,bytes:Buffer):Buffer{
 if(file!==fixture.file)return bytes;
 bytes=reviewedDeerAppearanceWorldSource(file,bytes);
 // The old integration retains its own receipt. The merged source reverses
 // only the same four aquatic edits, leaving every current-main GPU repair
 // for the separate, immutable ownership and production projection stages.
 const input=blob(bytes),projection=projections.find(candidate=>candidate.integratedBlob===input);
 if(!projection)return bytes;
 let cursor=0;const sections:Buffer[]=[];
 for(const edit of projection.edits){
  assert(Number.isSafeInteger(edit.offset)&&Number.isSafeInteger(edit.length)&&edit.length>=0&&edit.offset>=cursor&&edit.offset+edit.length<=bytes.length,'Invalid exact aquatic-world inverse edit');
  if(edit.currentText!==undefined)assert.deepEqual(bytes.subarray(edit.offset,edit.offset+edit.length),Buffer.from(edit.currentText),'Exact current-main aquatic edit preimage');
  sections.push(bytes.subarray(cursor,edit.offset),Buffer.from(edit.baseText));cursor=edit.offset+edit.length;
 }
 sections.push(bytes.subarray(cursor));const original=Buffer.concat(sections);
 assert.equal(blob(original),projection.baseBlob,'Exact previous world bytes after reversing only four aquatic integration edits');
 return original;
}
