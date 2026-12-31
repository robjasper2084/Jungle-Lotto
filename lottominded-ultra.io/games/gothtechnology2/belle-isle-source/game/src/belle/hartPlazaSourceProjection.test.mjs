import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {reviewedHartPlazaSource} from './ultraWorldSourceProjection.test-support.ts';
import {collisionSourceBlob, historicalCollisionSource} from './stagedLandmarkCollisionSource.test-support.ts';

const file = 'src/belle/terrain.ts';
const terrain = await readFile(new URL('./terrain.ts', import.meta.url));

test('only historical replay recovers the exact terrain from before the walkable plaza', () => {
  const live = Buffer.from(terrain);
  const previous = reviewedHartPlazaSource(file, live);
  assert.equal(collisionSourceBlob(previous), '17aa6cc0a7b7588c9f88238fa9a5f9d166ac1f31');
  assert.equal(reviewedHartPlazaSource(file, previous), previous);
  assert.equal(reviewedHartPlazaSource('src/belle/world.ts', live), live);
  const archived = historicalCollisionSource(file, live);
  assert.equal(collisionSourceBlob(archived), '41726e77171ac9e866510b169927e935d6dfefaf');
  assert.deepEqual(archived, historicalCollisionSource(file, previous));
  assert.deepEqual(live, terrain);
  assert.equal(collisionSourceBlob(live), 'ea2cc045801baec3a446a851c4278c804094d587');
});

test('edits to either addition, unrelated terrain, or trailing bytes still fail historical replay', () => {
  const mutations = [0, 53, 54, 16585, 16586, 16607, 16608].map(offset => {
    const copy = Buffer.from(terrain);
    copy[offset] ^= 1;
    return copy;
  });
  mutations.push(Buffer.concat([terrain, Buffer.from('\n')]));
  for (const bytes of mutations) {
    assert.equal(reviewedHartPlazaSource(file, bytes), bytes);
    assert.throws(() => historicalCollisionSource(file, bytes), /Exact reviewed wildlife source/);
  }
});
