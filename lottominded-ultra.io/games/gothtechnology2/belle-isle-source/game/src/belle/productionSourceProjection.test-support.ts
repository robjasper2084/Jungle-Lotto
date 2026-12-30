import {reviewedUltraWorldSource,reviewedBridgeSource} from './ultraWorldSourceProjection.test-support.ts';
/** Exact test-only reverse projection of known production additions.
 * No application or native evidence path imports this module. Each input and
 * reconstructed output is pinned; an unreviewed edit is returned unchanged so
 * the original historical or merged-source assertion rejects it. */
import assert from 'node:assert/strict';
import ipadStartup from '../../scripts/ipad-startup-source-projection-20261212.json' with {type:'json'};
import {createHash} from 'node:crypto';
import fixture from '../../scripts/production-source-projection-20261209.json' with {type:'json'};
import landmarkFlight from '../../scripts/landmark-flight-source-projection.json' with {type:'json'};
import terrainBounds from './terrainBoundsSourceProjection.test-support.json' with {type:'json'};
import gpuCandidate from '../../scripts/gpu-candidate-source-projection-20261210.json' with {type:'json'};
import river from '../../scripts/river-source-projection-20261212.json' with {type:'json'};
import shore from '../../scripts/shore-source-projection-20261212.json' with {type:'json'};
import exploration from '../../scripts/river-exploration-source-projection-20261212.json' with {type:'json'};
import woodland from '../../scripts/woodland-source-projection-20261212.json' with {type:'json'};
import warmupOwner from '../../scripts/warmup-owner-source-projection-20261211.json' with {type:'json'};
type Projection={integratedBlob:string;previousBlob:string;edits:{offset:number;length:number;currentText:string;previousText:string}[]};
const inputs:Readonly<Partial<Record<string,Projection>>>={...fixture.inputs,...landmarkFlight.inputs};
const blob=(bytes:Buffer)=>createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
export const productionProjectionInputs=inputs;
function reverseExact(file:string,bytes:Buffer,projection:Projection|undefined):Buffer{
 if(!projection||blob(bytes)!==projection.integratedBlob)return bytes;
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

const gpuInputs:Readonly<Partial<Record<string,Projection>>>=gpuCandidate.inputs;
const ownerInputs:Readonly<Partial<Record<string,Projection>>>=warmupOwner.inputs;
const riverInputs:Readonly<Partial<Record<string,Projection>>>=river.inputs;
const shoreInputs:Readonly<Partial<Record<string,Projection>>>=shore.inputs;
const explorationInputs:Readonly<Partial<Record<string,Projection>>>=exploration.inputs;
const ipadStartupInputs:Readonly<Partial<Record<string,Projection>>>=ipadStartup.inputs;
export function reviewedIpadStartupSource(file:string,bytes:Buffer):Buffer{
 return reverseExact(file,reviewedUltraWorldSource(file,bytes),ipadStartupInputs[file]);
}
export function reviewedExplorationSource(file:string,bytes:Buffer):Buffer{
 return reverseExact(file,reviewedIpadStartupSource(file,bytes),explorationInputs[file]);
}
export function reviewedShoreSource(file:string,bytes:Buffer):Buffer{
 return reverseExact(file,reviewedExplorationSource(file,bytes),shoreInputs[file]);
}
export function reviewedRiverSource(file:string,bytes:Buffer):Buffer{
 return reverseExact(file,reviewedShoreSource(file,bytes),riverInputs[file]);
}
const woodlandInputs:Readonly<Partial<Record<string,Projection>>>=woodland.inputs;
export function reviewedWoodlandSource(file:string,bytes:Buffer):Buffer{
 return reverseExact(file,reviewedRiverSource(file,bytes),woodlandInputs[file]);
}
export function reviewedWarmupOwnerSource(file:string,bytes:Buffer):Buffer{
 return reverseExact(file,reviewedWoodlandSource(file,bytes),ownerInputs[file]);
}
const terrainBoundsInputs:Readonly<Partial<Record<string,Projection>>>=terrainBounds.inputs;
export function reviewedTerrainBoundsSource(file:string,bytes:Buffer):Buffer{
 return reverseExact(file,reviewedBridgeSource(file,bytes),terrainBoundsInputs[file]);
}
export function reviewedProductionSource(file:string,bytes:Buffer):Buffer{
 // Restore the four bounds checks before the older aquarium flight and club projections.
 const prior=reviewedTerrainBoundsSource(file,bytes);
 return reverseExact(file,reverseExact(file,reviewedWarmupOwnerSource(file,prior),gpuInputs[file]),inputs[file]);
}
