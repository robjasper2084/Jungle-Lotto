import assert from 'node:assert/strict';
import test from 'node:test';
import {randomUuid} from './randomUuid.ts';

const uuidV4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

test('native randomUUID keeps its Crypto receiver and takes priority', () => {
  const expected = '01234567-89ab-4cde-8f01-23456789abcd';
  let calls = 0;
  const source = {
    randomUUID() { assert.equal(this, source); calls++; return expected; },
    getRandomValues() { assert.fail('Native UUID generation must not consume fallback entropy'); },
  };
  assert.equal(randomUuid(source), expected);
  assert.equal(calls, 1);
});

test('HTTP LAN fallback uses bound getRandomValues and preserves canonical wire formats', () => {
  let calls = 0;
  const source = {
    getRandomValues(bytes: Uint8Array) {
      assert.equal(this, source);
      assert(bytes instanceof Uint8Array);
      assert.equal(bytes.length, 16);
      calls++;
      bytes.set(Array.from({length: 16}, (_, i) => i));
      return bytes;
    },
  };
  const id = randomUuid(source);
  assert.equal(id, '00010203-0405-4607-8809-0a0b0c0d0e0f');
  assert.match(id, uuidV4);
  assert.match(id.replaceAll('-', ''), /^[0-9a-f]{32}$/);
  assert.equal(calls, 1);
});

test('fallback retains entropy outside the UUID version and variant bits', () => {
  for (const value of [0x00, 0x3f, 0x40, 0x7f, 0x80, 0xbf, 0xc0, 0xff]) {
    const id = randomUuid({getRandomValues(bytes) { return bytes.fill(value); }});
    assert.match(id, uuidV4);
    const bytes = Array.from(id.replaceAll('-', '').matchAll(/../g), ([byte]) => parseInt(byte, 16));
    assert.deepEqual(bytes, Array.from({length: 16}, (_, i) => i === 6 ? (value & 0x0f) | 0x40 : i === 8 ? (value & 0x3f) | 0x80 : value));
  }
});

test('every fallback UUID requests fresh entropy', () => {
  let calls = 0;
  const source = {getRandomValues(bytes: Uint8Array) { return bytes.fill(++calls); }};
  assert.notEqual(randomUuid(source), randomUuid(source));
  assert.equal(calls, 2);
});

test('missing secure entropy fails clearly instead of using weak randomness', () => {
  for (const source of [null, {}]) {
    assert.throws(() => randomUuid(source), /secure Web Crypto randomness is unavailable/);
  }
});

test('native UUID errors propagate without silently switching providers', () => {
  const failure = new Error('Native entropy failure');
  assert.throws(() => randomUuid({
    randomUUID() { throw failure; },
    getRandomValues() { assert.fail('A failing native implementation must not be hidden'); },
  }), error => error === failure);
});

test('fallback entropy errors propagate without generating a UUID', () => {
  const failure = new Error('Entropy unavailable');
  assert.throws(() => randomUuid({getRandomValues() { throw failure; }}), error => error === failure);
});
