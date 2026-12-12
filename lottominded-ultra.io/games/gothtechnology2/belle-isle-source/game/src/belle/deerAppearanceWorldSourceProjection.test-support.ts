/** Test-only inverse of the four reviewed deer-appearance staging edits.
 * Runtime and native drivers execute the actual world source. Only its exact
 * whole-file pin can recover the preceding aquatic world; unknown bytes are
 * left untouched for the unchanged historical authorities to reject. */
import {canalWorldParent} from './canalWorldIntegration.test-support.ts';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fixture from '../../scripts/deer-appearance-world-source-projection-20261212.json' with {type:'json'};

export const DEER_APPEARANCE_WORLD_INTEGRATED_BLOB='a2d165b1c8cfd9d9ed7c06cbdbb6f93e149506f6';
export const DEER_APPEARANCE_WORLD_PREVIOUS_BLOB='4ce702dc75c2c24814921c1b0e82e36c4f35450d';
const blob=(bytes:Buffer)=>createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
assert.equal(fixture.version,1);
assert.equal(fixture.file,'src/belle/world.ts');
assert.equal(fixture.baseCommit,'0ef188353b52c080739012dc07c5c340f0c6743d');
assert.equal(fixture.integratedBlob,DEER_APPEARANCE_WORLD_INTEGRATED_BLOB);
assert.equal(fixture.baseBlob,DEER_APPEARANCE_WORLD_PREVIOUS_BLOB);
assert.equal(fixture.edits.length,4);

export function reviewedDeerAppearanceWorldSource<Backing extends ArrayBufferLike>(file:string,runtime:Buffer<Backing>):Buffer<Backing|ArrayBuffer>{
 const bytes=canalWorldParent(file,runtime,'branch');
 if(file!==fixture.file||blob(bytes)!==DEER_APPEARANCE_WORLD_INTEGRATED_BLOB)return bytes;
 let cursor=0;const sections:Buffer[]=[];
 for(const edit of fixture.edits){
  assert(Number.isSafeInteger(edit.offset)&&Number.isSafeInteger(edit.length)&&edit.length>0&&edit.offset>=cursor&&edit.offset+edit.length<=bytes.length,'Invalid exact deer-appearance inverse edit');
  assert.equal(Buffer.byteLength(edit.currentText),edit.length,'Exact deer-appearance preimage length');
  assert.deepEqual(bytes.subarray(edit.offset,edit.offset+edit.length),Buffer.from(edit.currentText),'Exact deer-appearance edit preimage');
  sections.push(bytes.subarray(cursor,edit.offset),Buffer.from(edit.baseText));cursor=edit.offset+edit.length;
 }
 sections.push(bytes.subarray(cursor));const previous=Buffer.concat(sections);
 assert.equal(blob(previous),DEER_APPEARANCE_WORLD_PREVIOUS_BLOB,'Exact preceding aquatic world after reversing only four deer-appearance edits');
 return previous;
}
