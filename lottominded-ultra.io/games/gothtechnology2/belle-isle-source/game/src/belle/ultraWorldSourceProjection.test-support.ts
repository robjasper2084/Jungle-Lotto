/** Test-only exact reconstruction of the pre-Ultra production world.
 * Historical replay uses archived inputs; application and native evidence use
 * the live source. Unknown candidates are never qualified by this projection. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fixture from '../../scripts/ultra-world-source-projection.json' with {type:'json'};
import safari from '../../scripts/safari-source-projection-20261220.json' with {type:'json'};
import wildlifeRelease from '../../scripts/wildlife-release-source-projection-20261226.json' with {type:'json'};
const blob=(bytes:Buffer)=>createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
type Projection=Pick<typeof fixture,'integratedBlob'|'previousBlob'|'edits'>;
export const safariProjectionInputs:Readonly<Partial<Record<string,Projection>>>=safari.inputs;
export const ultraWorldProjectionInput=fixture;

// The animal clock and private HTTP verifier postdate the Safari fixture.
export const wildlifeReleaseInputs:Readonly<Partial<Record<string,Projection>>>=wildlifeRelease.inputs;
export function reviewedWildlifeReleaseSource(file:string,bytes:Buffer):Buffer{
 return reverseExact(file,bytes,wildlifeReleaseInputs[file]);
}
export function reviewedSafariSource(file:string,bytes:Buffer):Buffer{
 const previous=file==='src/belle/world.ts'?reviewedWildlifeReleaseSource(file,bytes):bytes;
 return reverseExact(file,previous,safariProjectionInputs[file]);
}
export function reviewedUltraWorldSource(file:string,bytes:Buffer):Buffer{
 const previous=reviewedSafariSource(file,bytes);
 return file==='src/belle/world.ts'?reverseExact(file,previous,fixture):previous;
}
function reverseExact(file:string,bytes:Buffer,pin:Projection|undefined):Buffer{
 if(!pin||blob(bytes)!==pin.integratedBlob)return bytes;
 let cursor=0;const parts:Buffer[]=[];
 for(const edit of pin.edits){
  assert(Number.isSafeInteger(edit.offset)&&Number.isSafeInteger(edit.length)&&edit.length>=0&&edit.offset>=cursor&&edit.offset+edit.length<=bytes.length,'Invalid projection edit '+file);
  assert.deepEqual(bytes.subarray(edit.offset,edit.offset+edit.length),Buffer.from(edit.currentText),'Exact edit preimage '+file);
  parts.push(bytes.subarray(cursor,edit.offset),Buffer.from(edit.previousText));cursor=edit.offset+edit.length;
 }
 parts.push(bytes.subarray(cursor));const restored=Buffer.concat(parts);
 assert.equal(blob(restored),pin.previousBlob,'Exact previous production source '+file);
 return restored;
}
