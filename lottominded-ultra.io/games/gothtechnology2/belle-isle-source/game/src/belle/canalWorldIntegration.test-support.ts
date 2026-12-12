/** Test-only. Each parent has a separate exact inverse. Unknown bytes pass
 * through unchanged so the original authority checks reject them. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fixture from '../../scripts/canal-world-integration-20261212.json' with {type:'json'};

const blob=(bytes:Buffer)=>createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
assert.equal(fixture.version,1);
assert.equal(fixture.file,'src/belle/world.ts');
assert.equal(fixture.integratedBlob,'ae76cd503cebfc32f76dc9204ba995a936ef79b3');
assert.equal(fixture.branch.blob,'a2d165b1c8cfd9d9ed7c06cbdbb6f93e149506f6');
assert.equal(fixture.main.blob,'1c42ef761509a21da7b32b32c7d0c2ae67615dc5');
assert.equal(fixture.branch.edits.length,6);
assert.equal(fixture.main.edits.length,4);

export function canalWorldParent<Backing extends ArrayBufferLike>(file:string,bytes:Buffer<Backing>,parent:'branch'|'main'):Buffer<Backing|ArrayBuffer>{
 if(file!==fixture.file||blob(bytes)!==fixture.integratedBlob)return bytes;
 const target=fixture[parent],parts:Buffer[]=[];
 let cursor=0;
 for(const {offset,length,currentText,previousText} of target.edits){
  assert(Number.isSafeInteger(offset)&&Number.isSafeInteger(length)&&length>0&&offset>=cursor&&offset+length<=bytes.length);
  assert.equal(Buffer.byteLength(currentText),length);
  assert.deepEqual(bytes.subarray(offset,offset+length),Buffer.from(currentText),'Exact '+parent+' inverse preimage');
  parts.push(bytes.subarray(cursor,offset),Buffer.from(previousText));
  cursor=offset+length;
 }
 parts.push(bytes.subarray(cursor));
 const restored=Buffer.concat(parts);
 assert.equal(blob(restored),target.blob,'Exact world from '+target.commit);
 return restored;
}
