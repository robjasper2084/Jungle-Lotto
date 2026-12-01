import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {alignScottMap} from './fountainLayout.ts';
import {ParkTerrain, type ParkMap} from './terrain.ts';
import {trialCourses, withTrialLaps} from './trialCourses.ts';
import {trialGhostFingerprint} from './trialGhost.ts';
import {TrialRecords, TRIAL_STORAGE_KEY} from './trialRecords.ts';
import {type TrialCourse, type TrialPoint, type TrialPose} from './trialRules.ts';
import {SKY_CIRCUIT_PROTOCOL, SkyCircuitRace, circuitPlan, createCircuitPlan, type CircuitFlight, type CircuitState} from './skyCircuitNetwork.ts';

// These are transport/model tests using the authored course geometry. Positions
// follow a sampled route; this is not a browser, vehicle-physics or FPS test.
const map = JSON.parse(fs.readFileSync(new URL('../../public/belle/map.json', import.meta.url), 'utf8')) as ParkMap;
alignScottMap(map);
const base = trialCourses(map, new ParkTerrain(map)).find(c => c.id === 'sky-bridge-v1')!;
const course = withTrialLaps(base, 2);
const members = ['host', 'guest'] as const;
const players: [{id: string; name: string}, {id: string; name: string}] = [{id: 'host', name: 'Host rider'}, {id: 'guest', name: 'Guest rider'}];
const pose = (point: TrialPoint = course.start, heading = course.start.heading): TrialPose => ({...point, heading, vehicle: 'hoverbike', onFoot: false});
const flight = (overrides: Partial<CircuitFlight> = {}): CircuitFlight => ({speed: 0, airborne: true, requestBoost: false, brake: false, throttle: 0, collision: false, ...overrides});
type Wire = Record<string, any>;
type Delivery = {from: string; to: string; body: Wire; sent: number; due: number; order: number};
type Policy = (from: string, body: Wire, ordinal: number) => number | null;

/** No shared race objects or synchronous delivery: each endpoint receives a
 * copied packet through a deterministic latency/loss/reordering queue. */
class Pair {
  now = 0;
  readonly host: SkyCircuitRace;
  readonly guest: SkyCircuitRace;
  readonly packets: Delivery[] = [];
  readonly delivered: Array<Delivery & {accepted: boolean}> = [];
  readonly pending: Delivery[] = [];
  hostPose = pose();
  guestPose = pose();
  hostFlight = flight();
  guestFlight = flight();
  hostPaused = false;
  guestPaused = false;
  submitHost = true;
  submitGuest = true;
  roster: readonly string[] = members;
  policy: Policy;
  private ordinal = 0;
  constructor(policy: Policy = () => 0) {
    this.policy = policy;
    const plan = createCircuitPlan('queued-race', 'host', base.id, course, players);
    const send = (from: string) => (message: unknown) => {
      const body = structuredClone(message) as Wire, order = ++this.ordinal;
      const delay = this.policy(from, body, order);
      const item = {from, to: from === 'host' ? 'guest' : 'host', body, sent: this.now, due: this.now + (delay ?? Infinity), order};
      this.packets.push(item);
      if (delay !== null) this.pending.push(item);
    };
    this.host = new SkyCircuitRace(structuredClone(plan), structuredClone(course), 'host', send('host'));
    this.guest = new SkyCircuitRace(structuredClone(plan), structuredClone(course), 'guest', send('guest'));
  }
  flush() {
    this.pending.sort((a, b) => a.due - b.due || a.order - b.order);
    while (this.pending[0]?.due <= this.now) {
      const item = this.pending.shift()!;
      const receiver = item.to === 'host' ? this.host : this.guest;
      this.delivered.push({...item, accepted: receiver.receive(item.from, structuredClone(item.body), this.now)});
    }
  }
  ready() {
    this.host.markReady(this.hostPose, this.now);
    this.guest.markReady(this.guestPose, this.now);
    this.flush();
  }
  step(ms = 20) {
    this.now += ms;
    this.flush();
    if (this.submitHost) this.host.submit(this.hostPose, this.hostFlight, this.hostPaused, this.now);
    if (this.submitGuest) this.guest.submit(this.guestPose, this.guestFlight, this.guestPaused, this.now);
    this.flush();
    this.host.advance(ms / 1000, this.now, this.roster);
    this.guest.advance(ms / 1000, this.now, this.roster);
    this.flush();
  }
  until(condition: () => boolean, budgetMs = 6000, ms = 20) {
    const end = this.now + budgetMs;
    while (!condition() && this.now < end) this.step(ms);
    assert(condition(), `condition not reached in ${budgetMs} ms; host=${this.host.phase} (${this.host.reason}), guest=${this.guest.phase} (${this.guest.reason})`);
  }
  start() {
    this.ready();
    this.until(() => this.host.phase === 'racing' && this.guest.phase === 'racing');
  }
}

const lengths = [0];
for (let i = 1; i < course.path.length; i++) {
  const a = course.path[i - 1], b = course.path[i];
  lengths.push(lengths.at(-1)! + Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z));
}
const routeLength = lengths.at(-1)!;
function along(distance: number): TrialPose {
  if (distance >= routeLength) {
    const extra = distance - routeLength;
    return pose({x: course.start.x + Math.sin(course.start.heading) * extra, y: course.start.y, z: course.start.z + Math.cos(course.start.heading) * extra});
  }
  let end = 1;
  while (lengths[end] < distance) end++;
  const a = course.path[end - 1], b = course.path[end], t = Math.max(0, (distance - lengths[end - 1]) / (lengths[end] - lengths[end - 1]));
  return pose({x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t}, Math.atan2(b.x - a.x, b.z - a.z));
}
function offset(point: TrialPose, meters: number): TrialPose {
  return {...point, x: point.x + Math.sin(point.heading) * meters, z: point.z + Math.cos(point.heading) * meters};
}
function complete(pair: Pair, speed = 18, stopGuestBeforeFinish = false) {
  let hostDistance = 0, guestDistance = 0, returned = 0, previous = 0;
  const ms = 20, end = pair.now + (routeLength / speed + 8) * 1000;
  while (pair.now < end && pair.host.phase !== 'finished' && pair.host.phase !== 'cancelled') {
    if (pair.host.phase === 'racing') hostDistance = Math.min(routeLength + 2, hostDistance + speed * ms / 1000);
    if (pair.guest.phase === 'racing') guestDistance = Math.min(routeLength + (stopGuestBeforeFinish ? -1 : 2), guestDistance + speed * ms / 1000);
    pair.hostPose = along(hostDistance); pair.guestPose = along(guestDistance);
    pair.hostFlight = flight({speed, throttle: 1}); pair.guestFlight = flight({speed, throttle: 1});
    pair.step(ms);
    const progress = pair.host.localRun.next;
    if (previous < course.gatesPerLap! && progress >= course.gatesPerLap!) {
      returned++;
      assert.equal(pair.host.phase, 'racing', 'the first start-line return cannot end a two-lap race');
      assert.equal(pair.host.localRun.finish, null);
    }
    previous = progress;
  }
  assert.equal(returned, 1, 'the host observed the intermediate start-line return');
}

test('plans bind both room members to the exact authored two-lap layout', () => {
  const plan = createCircuitPlan('course-agreement', 'host', base.id, course, players);
  assert.equal(plan.laps, 2); assert.equal(plan.fingerprint, trialGhostFingerprint(course));
  assert(circuitPlan(plan, 'host', members, structuredClone(course)));
  const bad = [
    {...plan, host: 'guest'}, {...plan, course: base.id}, {...plan, laps: 1}, {...plan, fingerprint: trialGhostFingerprint(base)},
    {...plan, players: [players[0], players[0]]}, {...plan, players: [players[0], {...players[1], name: '<script>'}]},
    {...plan, id: '../another-race'}, {...plan, protocol: 'old-protocol'},
  ];
  for (const item of bad) assert.equal(circuitPlan(item, 'host', members, course), null);
  assert.equal(circuitPlan(plan, 'host', ['host'], course), null);
  assert.throws(() => new SkyCircuitRace(plan, course, 'observer', () => {}), RangeError);
});

test('two queued peers wait for both ready messages and recover a dropped first ready packet', () => {
  const first = new Set<string>();
  const pair = new Pair((from, body) => {
    if (body.kind === 'ready' && !first.has(from)) { first.add(from); return null; }
    return 60;
  });
  pair.host.markReady(pair.hostPose, pair.now);
  for (let i = 0; i < 30; i++) pair.step();
  assert.equal(pair.host.phase, 'waiting'); assert.equal(pair.host.countdown, 3); assert.equal(pair.host.elapsed, 0);
  pair.guest.markReady(pair.guestPose, pair.now);
  pair.until(() => pair.host.phase === 'countdown');
  const started = pair.now;
  assert(pair.host.countdown > 2.9);
  assert.equal(pair.host.localRun.next, 0);
  pair.until(() => pair.host.phase === 'racing' && pair.guest.phase === 'racing');
  assert(pair.now - started >= 2960);
  assert(pair.host.elapsed < .3, 'countdown frames are not charged as race time');
  assert.notEqual(pair.host.course, pair.guest.course);
  assert.notEqual(pair.host.localRun, pair.guest.localRun);
});

test('host computes both two-lap finishes through every gate despite latency and occasional lost packets', () => {
  let posePackets = 0, statePackets = 0;
  const pair = new Pair((_from, body) => {
    if (body.kind === 'pose' && ++posePackets % 13 === 0) return null;
    if (body.kind === 'state' && body.phase !== 'finished' && ++statePackets % 9 === 0) return null;
    return 55;
  });
  pair.start(); complete(pair);
  assert.equal(pair.host.phase, 'finished', pair.host.reason);
  pair.until(() => pair.guest.phase === 'finished', 2500);
  for (const id of members) {
    const authoritative = pair.host.runs.get(id)!, mirrored = pair.guest.runs.get(id)!;
    assert.equal(authoritative.next, course.gates.length);
    assert.equal(authoritative.splits.length, course.gates.length);
    assert(authoritative.splits.every((time, i, all) => i === 0 || time > all[i - 1]));
    assert.equal(mirrored.finish, authoritative.finish);
    assert.equal(mirrored.next, authoritative.next);
  }
  assert(pair.packets.some(p => !Number.isFinite(p.due)), 'the transport actually dropped packets');
  assert(pair.host.localRun.finish! > routeLength / 18 - .3);
  assert(Math.abs(pair.host.runs.get('guest')!.finish! - pair.host.localRun.finish!) < .5, 'constant network latency has a bounded finish-time effect');
});

test('race remains active when one rider has not crossed the final return plane', () => {
  const pair = new Pair(); pair.start(); complete(pair, 18, true);
  assert.equal(pair.host.localRun.status, 'finished');
  const guest = pair.host.runs.get('guest')!;
  assert.equal(guest.next, course.gates.length - 1); assert.equal(guest.finish, null);
  assert.equal(pair.host.phase, 'racing');
  pair.guestPose = along(routeLength + .1);
  pair.until(() => pair.host.phase === 'finished', 1000);
  assert.equal(guest.splits.length, course.gates.length);
});

test('host ignores client progress and energy, replayed packets, wrong senders, malformed motion and teleports', () => {
  const pair = new Pair(); pair.start();
  const latest = pair.packets.filter(p => p.from === 'guest' && p.body.kind === 'pose').at(-1)!;
  assert(latest);
  const message: Wire = {...structuredClone(latest.body), seq: 100_000, next: course.gates.length, finish: .001, elapsed: 900,
    wingman: {...pair.host.energy, energy: 1, boost: 1}, progress: {next: course.gates.length, finished: true}};
  assert.equal(pair.host.receive('guest', message, pair.now + 20), true, 'untrusted extra fields never become authority');
  assert.equal(pair.host.localRun.next, 0); assert.equal(pair.host.runs.get('guest')!.next, 0);
  assert.equal(pair.host.energy.energy, 0); assert.equal(pair.host.energy.boost, 0);
  assert.equal(pair.host.receive('guest', message, pair.now + 30), false, 'same sequence cannot be replayed');
  assert.equal(pair.host.receive('intruder', {...message, seq: 100_001}, pair.now + 40), false);
  assert.equal(pair.host.receive('guest', {...pair.host.snapshot(), seq: 100_002}, pair.now + 50), false, 'clients cannot send authoritative state');
  const corrupt = [
    {pose: {...message.pose, x: NaN}}, {pose: {...message.pose, y: Infinity}}, {pose: {...message.pose, heading: '0'}},
    {pose: {...message.pose, vehicle: 'onewheel'}}, {pose: {...message.pose, onFoot: true}},
    {flight: {...message.flight, speed: Infinity}}, {flight: {...message.flight, throttle: 2}},
    {flight: {...message.flight, requestBoost: 1}}, {paused: 'false'}, {protocol: 'wrong'}, {id: 'different-race'}, {seq: Number.MAX_SAFE_INTEGER + 1},
  ];
  for (const [i, changes] of corrupt.entries()) assert.equal(pair.host.receive('guest', {...message, seq: 100_100 + i, ...changes}, pair.now + 100), false);
  const before = pair.host.peerPose(pair.now + 100)!;
  assert.equal(pair.host.receive('guest', {...message, seq: 101_000, pose: {...message.pose, x: message.pose.x + 1000}}, pair.now + 120), false);
  assert.deepEqual(pair.host.peerPose(pair.now + 120), before);
  assert.equal(pair.host.phase, 'racing');
});

test('stationary telemetry cannot earn draft energy from a claimed speed', () => {
  const pair = new Pair();
  pair.guestPose = offset(pair.hostPose, -12);
  pair.start();
  pair.hostFlight = pair.guestFlight = flight({speed: 30, throttle: 1});
  for (let i = 0; i < 150; i++) pair.step();
  assert.equal(pair.host.energy.energy, 0);
  assert.equal(pair.host.energy.draftStrength, 0);
  assert.equal(pair.host.runs.get('guest')!.next, 0);
});

test('observed tandem flight charges one authoritative reserve and pause cancels held boost intent', () => {
  const pair = new Pair();
  pair.guestPose = offset(pair.hostPose, -12); pair.start();
  let distance = 0;
  const fly = (frames: number, requestBoost: boolean) => {
    for (let i = 0; i < frames; i++) {
      if (!pair.guestPaused) distance += 18 * .02;
      pair.hostPose = along(distance); pair.guestPose = offset(pair.hostPose, -12);
      pair.hostFlight = pair.guestFlight = flight({speed: 18, throttle: 1, requestBoost});
      pair.step();
    }
  };
  fly(200, false);
  assert(pair.host.energy.energy > .25); assert.equal(pair.host.energy.drafting, 'guest');
  assert.equal(pair.host.energy.leader, 'host');
  const reserve = pair.host.energy.energy;
  fly(20, true);
  assert.equal(pair.host.energy.engaged, true); assert(pair.host.energy.boost > .8);
  assert(pair.host.energy.energy < reserve, 'both requests spend the shared pool');
  assert.equal(pair.guest.energy.engaged, true, 'guest displays the host-owned reserve');
  pair.guestPaused = true; fly(1, true);
  assert.equal(pair.host.phase, 'paused'); assert.equal(pair.host.energy.boost, 0);
  const frozen = pair.host.energy.energy;
  fly(50, true); assert.equal(pair.host.energy.energy, frozen);
  pair.guestPaused = false; fly(60, true);
  assert.equal(pair.host.energy.engaged, false, 'held requests do not replay after focus returns');
  assert.equal(pair.host.energy.boost, 0);
  fly(60, false); fly(20, true);
  assert.equal(pair.host.energy.engaged, true, 'fresh coordinated presses can engage again');
});

test('pause and focus-loss frames freeze timing and energy, then re-anchor without sweeping a gate', () => {
  const pair = new Pair(); pair.start();
  const gate = course.gates[0], before = offset(pose(gate, gate.heading), -.3), after = offset(pose(gate, gate.heading), .3);
  // Reach the first gate through observed, bounded movement.
  const span = Math.hypot(before.x - course.start.x, before.y - course.start.y, before.z - course.start.z);
  const steps = Math.ceil(span / .4);
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    pair.hostPose = pose({x: course.start.x + (before.x - course.start.x) * t, y: course.start.y + (before.y - course.start.y) * t, z: course.start.z + (before.z - course.start.z) * t});
    pair.guestPose = {...pair.hostPose}; pair.step();
  }
  assert.equal(pair.host.localRun.next, 0);
  pair.guestPaused = true; pair.step();
  assert.equal(pair.host.phase, 'paused');
  const elapsed = pair.host.elapsed, energy = pair.host.energy.energy;
  pair.hostPose = after; pair.guestPose = after;
  for (let i = 0; i < 100; i++) pair.step();
  assert.equal(pair.host.elapsed, elapsed); assert.equal(pair.host.energy.energy, energy);
  assert.equal(pair.host.localRun.next, 0); assert.equal(pair.host.runs.get('guest')!.next, 0);
  assert.equal(pair.host.energy.boost, 0);
  pair.guestPaused = false; pair.step();
  assert.equal(pair.host.phase, 'racing');
  assert.equal(pair.host.localRun.next, 0, 'a paused crossing is not replayed on resume');
  assert.equal(pair.host.runs.get('guest')!.next, 0);
});

test('host does not fabricate peer motion and pauses after movement telemetry stops', () => {
  const pair = new Pair(); pair.start(); pair.step();
  pair.submitGuest = false;
  // First drain the genuine packet already held in the bounded playout queue.
  for (let i = 0; i < 15; i++) pair.step();
  const run = pair.host.runs.get('guest')!;
  const next = run.next, finish = run.finish, observedElapsed = run.elapsed;
  for (let i = 0; i < 85; i++) pair.step();
  assert.equal(run.next, next); assert.equal(run.finish, finish); assert.equal(run.elapsed, observedElapsed);
  assert.equal(pair.host.phase, 'paused'); assert.equal(pair.host.peerPose(pair.now), null);
  const pausedAt = pair.host.elapsed;
  for (let i = 0; i < 30; i++) pair.step();
  assert.equal(pair.host.elapsed, pausedAt);
  pair.until(() => pair.host.phase === 'cancelled', 15000);
  assert.equal(pair.host.energy.energy, 0);
});

test('stale authoritative snapshots freeze the guest even while host pose packets continue', () => {
  const pair = new Pair(); pair.start();
  // A valid host-owned energy snapshot isolates display staleness from charging.
  const state: CircuitState = {...pair.host.snapshot(), wingman: {version: 1, pair: members, energy: .6, boost: .8, drafting: 'guest', leader: 'host', draftStrength: 1, ready: false, engaged: true, waitingForPartner: false, cooldown: 0}};
  assert.equal(pair.guest.receive('host', state, pair.now), true);
  const elapsed = pair.guest.elapsed;
  pair.policy = (_from, body) => body.kind === 'state' ? null : 0;
  for (let i = 0; i < 90; i++) pair.step();
  assert.equal(pair.guest.phase, 'paused'); assert.equal(pair.guest.elapsed, elapsed);
  assert.equal(pair.guest.energy.boost, 0); assert.equal(pair.guest.energy.engaged, false);
  assert(pair.guest.peerPose(pair.now), 'ordinary host poses continued arriving');
  pair.until(() => pair.guest.phase === 'cancelled', 15000);
  assert.equal(pair.guest.energy.energy, 0);
});

test('disconnect cancels both peers and delayed state cannot resurrect a cancelled guest', () => {
  const pair = new Pair(); pair.start();
  const delayed = pair.host.snapshot();
  pair.roster = ['guest']; pair.step();
  assert.equal(pair.host.phase, 'cancelled'); assert.equal(pair.guest.phase, 'cancelled');
  assert.equal(pair.guest.receive('host', {...delayed, seq: delayed.seq + 1000}, pair.now + 100), false);
  assert.equal(pair.guest.phase, 'cancelled');
  assert.equal(pair.guest.energy.boost, 0);
});

test('guest rejects malformed, replayed and unauthenticated state without changing displayed progress', () => {
  const pair = new Pair(); pair.start(); pair.step();
  const state = pair.host.snapshot();
  assert(pair.guest.receive('host', state, pair.now));
  const before = {phase: pair.guest.phase, elapsed: pair.guest.elapsed, next: pair.guest.localRun.next, energy: pair.guest.energy};
  const corrupt = [
    {seq: state.seq}, {elapsed: -1}, {elapsed: NaN}, {countdown: 4}, {phase: 'teleported'}, {reason: 'x'.repeat(181)},
    {racers: []}, {racers: [state.racers[1], state.racers[0]]},
    {racers: state.racers.map(r => ({...r, next: course.gates.length + 1}))},
    {racers: state.racers.map(r => ({...r, finish: .001}))},
    {wingman: {...state.wingman, energy: Infinity}},
    {wingman: {...state.wingman, pair: ['host', 'intruder']}}, {phase: 'finished'},
  ];
  for (const [i, changes] of corrupt.entries()) assert.equal(pair.guest.receive('host', {...state, seq: state.seq + 100 + i, ...changes}, pair.now + 10), false);
  assert.equal(pair.guest.receive('intruder', {...state, seq: state.seq + 500}, pair.now + 20), false);
  assert.deepEqual({phase: pair.guest.phase, elapsed: pair.guest.elapsed, next: pair.guest.localRun.next, energy: pair.guest.energy}, before);
});

test('late ready calls cannot restart an in-progress local run', () => {
  const pair = new Pair(); pair.start();
  for (let i = 0; i < 25; i++) pair.step();
  const before = {status: pair.host.localRun.status, elapsed: pair.host.localRun.elapsed, countdown: pair.host.countdown};
  pair.host.markReady(pair.hostPose, pair.now);
  assert.deepEqual({status: pair.host.localRun.status, elapsed: pair.host.localRun.elapsed, countdown: pair.host.countdown}, before);
});

test('normal flight survives bounded arrival jitter, reorder and a dropped pose without inventing progress', () => {
  const counts: Record<string, number> = {host: 0, guest: 0};
  const delays = [135, 25, 85, 45, 165, 55];
  const pair = new Pair((from, body) => {
    if (body.kind !== 'pose') return 45;
    const count = counts[from]++;
    return count % 17 === 16 ? null : delays[count % delays.length];
  });
  pair.start();
  let distance = 0;
  for (let i = 0; i < 1000 && pair.host.phase !== 'cancelled'; i++) {
    distance += 24 * .02;
    pair.hostPose = pair.guestPose = along(distance);
    pair.hostFlight = pair.guestFlight = flight({speed: 24, throttle: 1});
    pair.step();
  }
  assert.equal(pair.host.phase, 'racing', pair.host.reason);
  assert.equal(pair.guest.phase, 'racing', pair.guest.reason);
  assert(pair.host.runs.get('guest')!.next > 0);
  assert(Math.abs(pair.host.localRun.next - pair.host.runs.get('guest')!.next) <= 1);
  assert(pair.delivered.some(p => p.body.kind === 'pose' && !p.accepted), 'at least one stale pose arrived after its successor');
});

test('observation delay stays bounded at 30, 60 and 120 Hz and never awards a future gate', () => {
  for (const hz of [30, 60, 120]) {
    const pair = new Pair(() => 55); pair.start();
    let distance = 0;
    for (let i = 0; i < hz * 8; i++) {
      const ms = 1000 / hz;
      distance += 18 * ms / 1000;
      pair.hostPose = pair.guestPose = along(distance);
      pair.hostFlight = pair.guestFlight = flight({speed: 18, throttle: 1}); pair.step(ms);
      assert.equal(pair.host.phase, 'racing', `${hz} Hz: ${pair.host.reason}`);
      for (const run of pair.host.runs.values()) {
        assert(run.elapsed <= pair.host.elapsed + 1e-8, 'no sampled position gets future clock credit');
        if (i > hz) assert(pair.host.elapsed - run.elapsed < .45, `${hz} Hz: observations fell more than 450 ms behind`);
      }
    }
    assert(pair.host.localRun.next > 0); assert(pair.host.runs.get('guest')!.next > 0);
  }
});

test('recent observed checkpoint crossings survive a pause edge', () => {
  const pair = new Pair(); pair.start();
  const first = course.gates[0];
  const firstDistance = Math.hypot(first.x - course.start.x, first.y - course.start.y, first.z - course.start.z);
  let distance = 0;
  while (distance < firstDistance + 1) {
    distance += .36; pair.hostPose = pair.guestPose = along(distance);
    pair.hostFlight = pair.guestFlight = flight({speed: 18, throttle: 1}); pair.step();
  }
  assert.equal(pair.host.localRun.next, 0, 'the recent physical crossing is still inside the observation window');
  pair.hostPaused = pair.guestPaused = true; pair.step();
  assert.equal(pair.host.phase, 'paused');
  assert.equal(pair.host.localRun.next, 1, 'an already observed pre-pause crossing is retained');
  const next = pair.host.localRun.next;
  for (let i = 0; i < 30; i++) pair.step();
  assert.equal(pair.host.localRun.next, next, 'held paused poses cannot produce more checkpoints');
});

test('client clocks cannot buy travel and sustained impossible motion exhausts the bounded observation budget', () => {
  const pair = new Pair(); pair.start(); pair.submitGuest = false;
  const latest = pair.packets.filter(p => p.from === 'guest' && p.body.kind === 'pose').at(-1)!.body;
  let point = {...pair.guestPose};
  for (let i = 0; i < 8 && pair.host.active; i++) {
    pair.now += 100; point = offset(point, 8);
    const claimedTime = (i + 1) * 1_000_000;
    pair.host.receive('guest', {...latest, seq: 100_000 + i, pose: point,
      sentAt: claimedTime, elapsed: claimedTime, dt: claimedTime, time: claimedTime, flight: flight({speed: 35, throttle: 1})}, pair.now);
    pair.host.submit(pair.hostPose, flight(), false, pair.now);
    pair.host.advance(.1, pair.now, members);
  }
  assert.equal(pair.host.phase, 'cancelled');
  assert.match(pair.host.reason, /bounded observation window/);
  assert(pair.host.elapsed < 1); assert.equal(pair.host.runs.get('guest')!.next, 0);
  assert.equal(pair.host.energy.energy, 0);
});

test('an oversized observation burst fails closed without an unbounded movement queue', () => {
  const pair = new Pair(); pair.start();
  const latest = pair.packets.filter(p => p.from === 'guest' && p.body.kind === 'pose').at(-1)!.body;
  for (let i = 0; i < 100; i++) pair.host.receive('guest', {...latest, seq: 100_000 + i}, pair.now + .01);
  assert.equal(pair.host.phase, 'cancelled'); assert.match(pair.host.reason, /observation window/);
  assert.equal(pair.host.runs.get('guest')!.next, 0); assert.equal(pair.host.energy.energy, 0);
});

test('peer presentation interpolates real packets smoothly and stops at the last observation', () => {
  const pair = new Pair(() => 55); pair.start();
  let distance = 0, previous: TrialPose | null = null, maximumStep = 0;
  for (let i = 0; i < 200; i++) {
    distance += .36; pair.hostPose = pair.guestPose = along(distance);
    pair.hostFlight = pair.guestFlight = flight({speed: 18, throttle: 1}); pair.step();
    const current = pair.host.peerPose(pair.now);
    if (i > 25 && current && previous) maximumStep = Math.max(maximumStep, Math.hypot(current.x - previous.x, current.z - previous.z));
    previous = current;
  }
  assert(maximumStep > .3 && maximumStep < .5, '20 ms camera samples interpolate instead of jumping the 1.8 m between 10 Hz packets');
  pair.submitGuest = false;
  for (let i = 0; i < 14; i++) pair.step();
  const held = pair.host.peerPose(pair.now); assert(held);
  for (let i = 0; i < 4; i++) pair.step();
  assert.deepEqual(pair.host.peerPose(pair.now), held, 'missing telemetry never extrapolates the teammate');
  for (let i = 0; i < 15; i++) pair.step();
  assert.equal(pair.host.peerPose(pair.now), null, 'camera/proximity ignores observations at least 500 ms old');
});

test('the completed result survives a lost final snapshot and finished guests cannot regress', () => {
  let dropped = false, droppedAck = false;
  const pair = new Pair((_from, body) => {
    if (body.kind === 'state' && body.phase === 'finished' && !dropped) { dropped = true; return null; }
    if (body.kind === 'ack' && !droppedAck) { droppedAck = true; return null; }
    return 0;
  });
  pair.start(); complete(pair);
  assert.equal(pair.host.phase, 'finished', pair.host.reason); assert(dropped);
  pair.until(() => pair.guest.phase === 'finished', 2500);
  const result = pair.guest.localRun.finish;
  const finalState = pair.packets.filter(p => p.from === 'host' && p.body.kind === 'state' && p.body.phase === 'finished').at(-1)!.body;
  assert.equal(pair.guest.receive('host', {...finalState, seq: 1_000_000, phase: 'racing'}, pair.now + 100), false);
  assert.equal(pair.guest.phase, 'finished'); assert.equal(pair.guest.localRun.finish, result);
  pair.until(() => pair.delivered.some(p => p.body.kind === 'ack' && p.accepted), 2500);
  const terminalPackets = pair.packets.filter(p => p.body.kind === 'state' && p.body.phase === 'finished').length;
  for (let i = 0; i < 100; i++) pair.step();
  assert.equal(pair.packets.filter(p => p.body.kind === 'state' && p.body.phase === 'finished').length, terminalPackets, 'acknowledged results stop retransmitting');
  assert(droppedAck);
  pair.host.cancel(); pair.flush();
  assert.equal(pair.guest.phase, 'finished', 'a partner leaving their result screen cannot revoke the completed result');
  assert.equal(pair.guest.localRun.finish, result);
});

test('invalid clocks and local teleport cancel safely while zero time cannot award travel', () => {
  for (const seconds of [NaN, Infinity, -1, 31]) {
    const pair = new Pair(); pair.start(); pair.host.advance(seconds, pair.now, members);
    assert.equal(pair.host.phase, 'cancelled'); assert.equal(pair.host.energy.boost, 0);
  }
  const pair = new Pair(); pair.start(); pair.step();
  const elapsed = pair.host.elapsed, next = pair.host.localRun.next;
  pair.host.advance(0, pair.now, members);
  assert.equal(pair.host.elapsed, elapsed); assert.equal(pair.host.localRun.next, next);
  pair.hostPose = {...pair.hostPose, x: pair.hostPose.x + 1000}; pair.step();
  assert.equal(pair.host.phase, 'cancelled');
  assert.equal(pair.host.localRun.finish, null);
});

test('online model completion leaves the saved solo record and storage untouched', () => {
  const data = new Map<string, string>();
  let writes = 0;
  const storage = {getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => { writes++; data.set(key, value); }};
  const records = new TrialRecords(storage);
  assert(records.save(base, base.targetSeconds!).saved);
  const original = data.get(TRIAL_STORAGE_KEY), originalWrites = writes;
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {configurable: true, value: storage});
  try {
    const pair = new Pair(); pair.start(); complete(pair);
    assert.equal(pair.host.phase, 'finished');
    assert.equal(writes, originalWrites); assert.equal(data.get(TRIAL_STORAGE_KEY), original);
    assert.equal(new TrialRecords(storage).best(base), base.targetSeconds!);
    assert.equal(new TrialRecords(storage).best(course), null);
  } finally {
    if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor);
    else Reflect.deleteProperty(globalThis, 'localStorage');
  }
});
