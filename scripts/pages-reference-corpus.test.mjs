import assert from 'node:assert/strict';
import test from 'node:test';
import { findReferenceTokens } from './pages-reference-corpus.mjs';

async function assertParity(contents, tokens) {
  const corpus = contents.join('\n').toLowerCase();
  const expected = [...new Set(tokens)].filter(token => corpus.includes(token)).sort();
  const actual = [...await findReferenceTokens(contents, tokens)].sort();
  assert.deepEqual(actual, expected);
}

test('keeps exact path, basename, percent-encoded and case-insensitive substring behavior', async () => {
  await assertParity([
    '"assets/River View.PNG"', 'x%20y.mp4', 'CAMEL%20CASE.JPG',
    'abcBird.WEBP-other', 'no-reference', 'İSTANBUL.png', 'ΟΣ.png',
  ], [
    'assets/river view.png', 'river view.png', 'assets/river%20view.png',
    'x%20y.mp4', 'x y.mp4', 'camel%20case.jpg', 'camel case.jpg',
    'bird.webp', 'missing.png', 'i\u0307stanbul.png', 'ος.png',
    'river view.png', 'no-reference\n', '',
  ]);
});

test('preserves separators, empty files and literal-newline path tokens without joining the corpus', async () => {
  await assertParity(['AA', '', 'bb', 'C', ''], [
    'aa\n\nbb\nc\n', 'a\n\nb', '\nbb\n', '\n\n', '\n', 'aa\nbb',
    'aabb', 'bb\nc', '\nc\n', 'c\n\n', '',
  ]);
  await assertParity([], ['', '\n', 'asset.png']);
  await assertParity([''], ['', '\n', 'asset.png']);
  await assertParity(['', ''], ['', '\n', '\n\n']);
  await assertParity(['', ''], ['\n']);
});

test('matches the old corpus predicate on every substring of mixed Unicode and file boundaries', async () => {
  const contents = ['AΣ', 'AΣ\u0301', '', 'İZ', '😀.PNG', 'A\nB', ''];
  const corpus = contents.join('\n').toLowerCase();
  const tokens = ['missing.png'];
  for (let i = 0; i < corpus.length; i++) {
    for (let j = i + 1; j <= corpus.length; j++) tokens.push(corpus.slice(i, j));
  }
  await assertParity(contents, tokens);
});

test('scans all inputs without retaining a corpus and propagates late read failures', async () => {
  let read = 0;
  async function* contents() {
    for (let i = 0; i < 128; i++) {
      read++;
      yield i === 0 ? 'HIT.PNG' : 'x'.repeat(65536);
    }
  }
  assert.deepEqual([...await findReferenceTokens(contents(), ['hit.png'])], ['hit.png']);
  assert.equal(read, 128);
  const failure = new Error('unreadable reference');
  async function* failed() { yield 'hit.png'; throw failure; }
  await assert.rejects(findReferenceTokens(failed(), ['hit.png']), failure);
});
