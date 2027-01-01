/** Test-only exact reconstruction of the pre-Ultra production world.
 * Historical replay uses archived inputs; application and native evidence use
 * the live source. Unknown candidates are never qualified by this projection. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import bridge from '../../scripts/bridge-ipad-source-projection-20261230.json' with {type:'json'};
import slice from '../../scripts/tablet-warmup-slice-projection-20270101.json' with {type:'json'};
import fixture from '../../scripts/ultra-world-source-projection.json' with {type:'json'};
import joinedWarmup from '../../scripts/tablet-joined-warmup-source-projection-20261227.json' with {type:'json'};
import tabletWarmup from '../../scripts/tablet-warmup-source-projection-20261227.json' with {type:'json'};
import joinedTerrain from '../../scripts/bridge-jefferson-terrain-projection.json' with {type:'json'};
import terrain from '../../scripts/jefferson-terrain-source-projection-20261229.json' with {type:'json'};
import safari from '../../scripts/safari-source-projection-20261220.json' with {type:'json'};
const blob=(bytes:Buffer)=>createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
type Projection=Pick<typeof fixture,'integratedBlob'|'previousBlob'|'edits'>;
export const safariProjectionInputs:Readonly<Partial<Record<string,Projection>>>=safari.inputs;
export const ultraWorldProjectionInput=fixture;

/** Recover only the seven exact #466 inputs used in archived route tests.
 * Active game checks always import the live modules directly. */
const bridgeInputs:Readonly<Partial<Record<string,Projection>>>=bridge.inputs;
export function terrainParent(file:string,bytes:Buffer,side:'bridge'|'jefferson'):Buffer{
 return file==='src/belle/terrain.ts'?reverseExact(file,bytes,joinedTerrain[side]):bytes;
}
/** The bridge receipt predates the adjacent-batch change. Preserve its
 * original input byte for byte and leave unrelated files untouched. */
export function reviewedSliceSource(file:string,bytes:Buffer):Buffer{
 return file==='src/belle/sceneWarmup.ts'?reverseExact(file,bytes,slice.inputs[file]):bytes;
}
export function reviewedBridgeSource(file:string,bytes:Buffer):Buffer{
 bytes=reviewedSliceSource(file,bytes);
 bytes=terrainParent(file,bytes,'bridge');
 return reverseExact(file,bytes,bridgeInputs[file]);
}

/** Undo the exact joined island preparation and tablet task dispatch edits
 * before replaying the earlier warmup and Safari receipts. */
export function reviewedJoinedWarmupSource(file:string,bytes:Buffer):Buffer{
 bytes=reviewedBridgeSource(file,bytes);
 return file==='src/belle/sceneWarmup.ts'||file==='src/belle/startupWork.ts'
  ?reverseExact(file,bytes,joinedWarmup.inputs[file]):bytes;
}
/** Reverse only the reviewed queue and reflection scheduling edits before
 * applying the original Safari release receipt. */
export function reviewedTabletWarmupSource(file:string,bytes:Buffer):Buffer{
 const prior=reviewedJoinedWarmupSource(file,bytes);
 return file==='src/belle/sceneWarmup.ts'?reverseExact(file,prior,tabletWarmup.inputs[file]):prior;
}
export function reviewedSafariSource(file:string,bytes:Buffer):Buffer{
 return reverseExact(file,reviewedTabletWarmupSource(file,bytes),safariProjectionInputs[file]);
}
export function reviewedUltraWorldSource(file:string,bytes:Buffer):Buffer{
 // This exact draft introduced spatial bounds around the original terrain
 // contacts. Historical collision tests still require the pre-bounds bytes.
 if(file==='src/belle/terrain.ts')bytes=reverseExact(file,bytes,terrain);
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
