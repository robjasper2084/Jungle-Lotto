import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fixture from '../../scripts/staged-landmark-integrated-collision-source.json' with {type:'json'};
import shaderProjection from '../../scripts/staged-landmark-shader-source-projection.json' with {type:'json'};
import {wildlifeOriginalIntegratedSource,historicalMaterialRulesSource} from './wildlifeSourceProjection.test-support.ts';
import {isReviewedMergedSource,mergedParentSource,previousBranchCollisionSource} from './mergedSourceProjection.test-support.ts';

export const historicalReplayInputs: Readonly<Record<string, string>> = fixture.historicalReplayInputs;
const changedInputs: Readonly<Partial<Record<string, {
  historicBlob: string;
  integratedBlob: string;
  edits: {offset: number; length: number; historicText: string}[];
}>>> = fixture.changedInputs;

export function collisionSourceBlob(bytes: Buffer) {
  return createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
}

/** Recover the reviewed historical input from the exact integrated source.
 * These edits are used only by historical fixture tests. */
export function historicalCollisionSource(file: string, integrated: Buffer) {
  // Historical collision replay must execute the exact archived shader helper,
  // not the current runtime repair. No original pin or collision check changes.
  const change = changedInputs[file] ?? (file===shaderProjection.file &&
    collisionSourceBlob(integrated)!==shaderProjection.historicBlob ? shaderProjection : undefined);
  if(isReviewedMergedSource(file,integrated))integrated=mergedParentSource(file,integrated,'main');
  if(!change||collisionSourceBlob(integrated)!==change.integratedBlob){
    integrated=historicalMaterialRulesSource(file,wildlifeOriginalIntegratedSource(file,integrated));
    const previous=previousBranchCollisionSource(file,integrated);
    if(previous){assert.equal(collisionSourceBlob(previous),change?.historicBlob,'Both parent projections retain the same archived collision source '+file);return previous;}
    // The branch's FlightSolids input already is this unchanged historical
    // blob. Accept only that exact result, never an unqualified source shape.
    if(file==='src/belle/flightCollision.ts'&&change&&collisionSourceBlob(integrated)===change.historicBlob)return integrated;
  }
  if (!change) return integrated;
  const label = file === 'src/belle/world.ts' ? 'Exact reviewed world integration' : 'Exact reviewed integrated collision source';
  assert.equal(collisionSourceBlob(integrated), change.integratedBlob, label+' '+file);
  let cursor = 0;
  const sections: Buffer[] = [];
  for (const {offset, length, historicText} of change.edits) {
    assert(offset >= cursor && offset + length <= integrated.length, 'Invalid historical edit in '+file);
    sections.push(integrated.subarray(cursor, offset), Buffer.from(historicText));
    cursor = offset + length;
  }
  sections.push(integrated.subarray(cursor));
  const historical = Buffer.concat(sections);
  assert.equal(collisionSourceBlob(historical), change.historicBlob, 'Exact archived collision source '+file);
  return historical;
}
