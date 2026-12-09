import test from 'node:test';
import assert from 'node:assert/strict';
import {secureRandomUuid} from './secureRandomUuid.ts';
import {BELLE_PROTOCOL, explorerRoster} from './onlineProtocol.ts';
import {parseRoomInvitation, roomInvitationLink} from '../../runtime/ride-core/src/roomInvitation.ts';
import {validChatMessage} from '../../runtime/ride-core/src/roomChat.ts';
import {validRacePlan} from './raceRules.ts';
import {circuitPlan, createCircuitPlan} from './skyCircuitNetwork.ts';
import type {TrialCourse} from './trialRules.ts';

type UuidCrypto = Partial<Pick<Crypto, 'randomUUID' | 'getRandomValues'>>;
const uuidV4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/** A LAN-like Crypto object: secure bytes are available, randomUUID is absent. */
function byteProvider(fill: (bytes: Uint8Array) => void): UuidCrypto {
  const source: UuidCrypto = {
    getRandomValues<T extends ArrayBufferView | null>(array: T): T {
      assert.equal(this, source, 'The Web Crypto receiver must be preserved');
      assert(array instanceof Uint8Array);
      assert.equal(array.byteLength, 16);
      fill(array);
      return array;
    },
  };
  return source;
}

test('native UUID generation keeps its receiver and does not draw fallback bytes', () => {
  const expected = '01234567-89ab-4cde-8fab-0123456789ab';
  let nativeCalls = 0;
  const source: UuidCrypto = {
    randomUUID() {
      assert.equal(this, source);
      nativeCalls++;
      return expected;
    },
    getRandomValues() {
      throw new Error('Native generation must not also use the fallback');
    },
  };
  assert.equal(secureRandomUuid(source), expected);
  assert.equal(nativeCalls, 1);
});

test('LAN fallback preserves random payload bits and sets the UUIDv4 version and variant', () => {
  const vectors: {bytes: Uint8Array; expected: string}[] = [
    {bytes: Uint8Array.from({length: 16}, (_, index) => index), expected: '00010203-0405-4607-8809-0a0b0c0d0e0f'},
    {bytes: new Uint8Array(16), expected: '00000000-0000-4000-8000-000000000000'},
    {bytes: new Uint8Array(16).fill(255), expected: 'ffffffff-ffff-4fff-bfff-ffffffffffff'},
  ];
  for (const {bytes, expected} of vectors) {
    let calls = 0;
    const source = byteProvider(target => { calls++; target.set(bytes); });
    assert.equal(source.randomUUID, undefined);
    const actual = secureRandomUuid(source);
    assert.equal(actual, expected);
    assert.match(actual, uuidV4);
    assert.equal(calls, 1);
  }
});

test('every fallback identity obtains fresh bytes without reusing a mutable buffer', () => {
  const buffers: Uint8Array[] = [];
  const source = byteProvider(bytes => { buffers.push(bytes); bytes.fill(buffers.length); });
  const ids = Array.from({length: 3}, () => secureRandomUuid(source));
  assert.deepEqual(ids, [
    '01010101-0101-4101-8101-010101010101',
    '02020202-0202-4202-8202-020202020202',
    '03030303-0303-4303-8303-030303030303',
  ]);
  assert.equal(buffers.length, 3);
  assert.equal(new Set(buffers).size, 3);
  assert.equal(buffers[0][0], 1);
  assert.equal(buffers[1][0], 2);
});

test('missing cryptographic randomness fails explicitly, including the default global source', () => {
  assert.throws(() => secureRandomUuid({}), /Cryptographic random generation is unavailable/);
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
  Object.defineProperty(globalThis, 'crypto', {configurable: true, value: undefined});
  try {
    assert.throws(() => secureRandomUuid(), /Cryptographic random generation is unavailable/);
  } finally {
    if (descriptor) Object.defineProperty(globalThis, 'crypto', descriptor);
    else Reflect.deleteProperty(globalThis, 'crypto');
  }
});

test('native and secure-byte generator failures propagate without substituting weak identities', () => {
  const nativeError = new Error('Native entropy failure');
  let fallbackCalls = 0;
  const nativeSource: UuidCrypto = {
    randomUUID() { throw nativeError; },
    getRandomValues<T extends ArrayBufferView | null>(array: T): T { fallbackCalls++; return array; },
  };
  assert.throws(() => secureRandomUuid(nativeSource), error => error === nativeError);
  assert.equal(fallbackCalls, 0);

  const byteError = new Error('Secure byte generation failed');
  assert.throws(() => secureRandomUuid(byteProvider(() => { throw byteError; })), error => error === byteError);
});

test('fallback identities retain real lobby, invitation, chat and race protocol contracts', () => {
  let sequence = 0;
  const source = byteProvider(bytes => bytes.fill(++sequence));
  const host = secureRandomUuid(source), guest = secureRandomUuid(source);
  const members = [host, guest].map((id, index) => ({
    id, name: index ? 'Guest' : 'Host', joined: 1000 + index,
    protocol: BELLE_PROTOCOL, voice: false, circuit: 1,
  }));
  assert.deepEqual(explorerRoster(members).map(member => member.id), [host, guest]);

  // Both private and public creation retain the existing 32-hex room code.
  const codes = [secureRandomUuid(source), secureRandomUuid(source)].map(id => id.replaceAll('-', ''));
  assert.notEqual(codes[0], codes[1]);
  for (const code of codes) {
    assert.match(code, /^[0-9a-f]{32}$/);
    assert.deepEqual(parseRoomInvitation(code, 32), {code});
    const invite = roomInvitationLink('http://10.0.0.100:8417/ride?profile=manual', code);
    assert.deepEqual(parseRoomInvitation(invite, 32), {code});
    assert.equal(new URL(invite).searchParams.get('profile'), 'manual');
    assert.equal(new URLSearchParams(new URL(invite).hash.slice(1)).get('room'), code);
  }

  const chat = {id: secureRandomUuid(source), player: host, name: 'Host', text: 'Ready', at: 2000};
  assert.deepEqual(validChatMessage(chat), chat);
  const plan = {
    type: 'plan', id: secureRandomUuid(source), host, course: 'island-shoreline-v1', laps: 1,
    entries: members.map(member => ({id: member.id, name: member.name, ai: false})),
  };
  assert(validRacePlan(plan, host, [host, guest]));
  assert.equal(validRacePlan(plan, guest, [host, guest]), false, 'Host validation remains required');
});

test('fallback host, guest and session IDs survive the actual Sky Circuit offer parser', () => {
  let sequence = 30;
  const source = byteProvider(bytes => bytes.fill(++sequence));
  const host = secureRandomUuid(source), guest = secureRandomUuid(source), session = secureRandomUuid(source);
  // Minimal closed-course protocol fixture; no renderer or live room is created.
  const course: TrialCourse = {
    id: 'uuid-circuit-v1', vehicle: 'hoverbike', name: 'UUID circuit', description: 'Protocol fixture',
    distance: 120, laps: 1, gatesPerLap: 4, finishAtStart: true, color: '#62e0d1', maxSpeed: 120,
    start: {x: 0, y: 20, z: 0, heading: 0},
    gates: [
      {x: 0, y: 20, z: 20, heading: 0, radius: 5, halfHeight: 4},
      {x: 20, y: 20, z: 20, heading: Math.PI / 2, radius: 5, halfHeight: 4},
      {x: 20, y: 20, z: -20, heading: Math.PI, radius: 5, halfHeight: 4},
      {x: 0, y: 20, z: 0, heading: 0, radius: 5, halfHeight: 4},
    ],
    path: [
      {x: 0, y: 20, z: 0}, {x: 0, y: 20, z: 20}, {x: 20, y: 20, z: 20},
      {x: 20, y: 20, z: -20}, {x: 0, y: 20, z: -20}, {x: 0, y: 20, z: 0},
    ],
  };
  const offer = createCircuitPlan(session, host, course.id, course, [{id: host, name: 'Host'}, {id: guest, name: 'Guest'}]);
  assert.equal(offer.id, session);
  assert.deepEqual(circuitPlan(offer, host, [host, guest], course), offer);
  assert.equal(circuitPlan(offer, host, [host], course), null, 'Room membership remains required');
});
