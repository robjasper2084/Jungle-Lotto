import {TrialRun, type TrialCourse, type TrialPose} from './trialRules.ts';
import {trialGhostFingerprint} from './trialGhost.ts';
import {WingmanLink, parseWingmanSnapshot, type WingmanSnapshot, type WingmanClearance} from './wingman.ts';

export const SKY_CIRCUIT_PROTOCOL = 'belle-sky-circuit-v1';
export type CircuitPlayer = {id: string; name: string};
export type CircuitPlan = {kind: 'offer'; protocol: typeof SKY_CIRCUIT_PROTOCOL; id: string; host: string; course: string; baseCourse: string; laps: 1 | 2 | 3; fingerprint: string; players: [CircuitPlayer, CircuitPlayer]};
export type CircuitFlight = {speed: number; airborne: boolean; requestBoost: boolean; brake: boolean; throttle: number; collision: boolean};
export type CircuitPhase = 'waiting' | 'countdown' | 'racing' | 'paused' | 'finished' | 'cancelled';
type Motion = {pose: TrialPose; flight: CircuitFlight; paused: boolean; received: number; revision: number};
type Observation = {pose: TrialPose; time: number};
type ObservationTrack = {pending: Motion[]; queued: Observation[]; anchor: TrialPose; time: number};
type PeerSample = {pose: TrialPose; received: number};
/** The host judges both riders behind the same bounded observation window.
 * Arrival bursts may shift a segment's sample time, never its position or gates. */
export const SKY_CIRCUIT_OBSERVATION = Object.freeze({playoutSeconds: .2, maximumCorrection: .25, maximumSamples: 64});
type Progress = {id: string; next: number; finish: number | null; invalid: boolean};
export type CircuitState = {kind: 'state'; protocol: typeof SKY_CIRCUIT_PROTOCOL; id: string; seq: number; phase: CircuitPhase; countdown: number; elapsed: number; racers: Progress[]; wingman: WingmanSnapshot; reason: string};
type Packet = Record<string, any>;
const object = (value: unknown): Packet | undefined => value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Packet : undefined;
const identity = (value: unknown): value is string => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,96}$/.test(value);
const finite = (value: unknown, low: number, high: number): value is number => typeof value === 'number' && Number.isFinite(value) && value >= low && value <= high;
const emptyFlight = (): CircuitFlight => ({speed: 0, airborne: true, requestBoost: false, brake: false, throttle: 0, collision: false});
const spawn = (course: TrialCourse): TrialPose => ({...course.start, vehicle: 'hoverbike', onFoot: false});

/** A layout fingerprint detects incompatible clients; it is not a security signature. */
export function circuitPlan(value: unknown, host: string, members: readonly string[], course: TrialCourse): CircuitPlan | null {
  const p = object(value);
  if (!p || p.kind !== 'offer' || p.protocol !== SKY_CIRCUIT_PROTOCOL || !identity(p.id) || p.host !== host
    || course.vehicle !== 'hoverbike' || !course.finishAtStart || p.course !== course.id || !identity(p.baseCourse)
    || ![1, 2, 3].includes(p.laps) || p.laps !== (course.laps ?? 1) || p.fingerprint !== trialGhostFingerprint(course)
    || !Array.isArray(p.players) || p.players.length !== 2 || p.players[0]?.id !== host
    || p.players[0]?.id === p.players[1]?.id || !p.players.every((v: any) => identity(v?.id) && members.includes(v.id)
      && typeof v.name === 'string' && v.name.length > 0 && v.name.length <= 24 && !/[\u0000-\u001f<>]/.test(v.name))) return null;
  return {kind: 'offer', protocol: SKY_CIRCUIT_PROTOCOL, id: p.id, host, course: course.id, baseCourse: p.baseCourse,
    laps: p.laps, fingerprint: p.fingerprint, players: p.players.map((v: CircuitPlayer) => ({id: v.id, name: v.name})) as CircuitPlan['players']};
}

export function createCircuitPlan(id: string, host: string, baseCourse: string, course: TrialCourse, players: [CircuitPlayer, CircuitPlayer]): CircuitPlan {
  const plan = circuitPlan({kind: 'offer', protocol: SKY_CIRCUIT_PROTOCOL, id, host, baseCourse, course: course.id,
    laps: course.laps ?? 1, fingerprint: trialGhostFingerprint(course), players}, host, players.map(p => p.id), course);
  if (!plan) throw new RangeError('A Sky Circuit needs two room members and one matching closed course.');
  return plan;
}

function motionPacket(value: Packet, now: number): Motion | null {
  const p = object(value.pose), f = object(value.flight);
  if (!p || !f || !finite(p.x, -20000, 20000) || !finite(p.z, -20000, 20000) || !finite(p.y, -100, 3000)
    || !finite(p.heading, -1e6, 1e6) || p.vehicle !== 'hoverbike' || p.onFoot !== false
    || !finite(f.speed, -150, 150) || !finite(f.throttle, -1, 1)
    || !['airborne', 'requestBoost', 'brake', 'collision'].every(k => typeof f[k] === 'boolean') || typeof value.paused !== 'boolean') return null;
  return {pose: {x: p.x, y: p.y, z: p.z, heading: p.heading, vehicle: 'hoverbike', onFoot: false,
    ...(finite(p.pitch, -Math.PI, Math.PI) ? {pitch: p.pitch} : {}), ...(finite(p.roll, -Math.PI, Math.PI) ? {roll: p.roll} : {})},
    flight: {speed: f.speed, airborne: f.airborne, requestBoost: f.requestBoost, brake: f.brake, throttle: f.throttle, collision: f.collision},
    paused: value.paused, received: now, revision: value.seq};
}

/** Two trusted friends, with the elected room host owning timing, gates and energy.
 * Transport may use a direct data channel for poses. No received progress or
 * energy field ever changes the host model. This is not server-side anti-cheat. */
export class SkyCircuitRace {
  readonly plan: CircuitPlan;
  readonly course: TrialCourse;
  readonly self: string;
  private readonly send: (message: unknown) => void;
  private readonly lineClear: WingmanClearance;
  readonly runs = new Map<string, TrialRun>();
  readonly wingman = new WingmanLink();
  phase: CircuitPhase = 'waiting';
  reason = '';
  elapsed = 0;
  countdown = 3;
  private resumePhase: 'countdown' | 'racing' = 'countdown';
  private readyPlayers = new Set<string>();
  private motions = new Map<string, Motion>();
  private seen = new Map<string, number>();
  private observations = new Map<string, ObservationTrack>();
  private peerSamples: PeerSample[] = [];
  private sequence = 0;
  private stateSequence = -1;
  private lastPose = -Infinity;
  private lastState = -Infinity;
  private lastHost = -Infinity;
  private lastStateReceipt = -Infinity;
  private created = NaN;
  private receivedWingman: WingmanSnapshot = this.wingman.snapshot();
  private wasPaused = false;
  private terminalAck = false;
  private finishedAt = NaN;
  constructor(plan: CircuitPlan, course: TrialCourse, self: string,
    send: (message: unknown) => void, lineClear: WingmanClearance = () => true) {
    if (!plan.players.some(p => p.id === self) || !circuitPlan(plan, plan.host, plan.players.map(p => p.id), course)) throw new RangeError('Invalid circuit participant or course.');
    this.plan = plan; this.course = course; this.self = self; this.send = send; this.lineClear = lineClear;
    for (const player of plan.players) this.runs.set(player.id, new TrialRun(course));
  }
  get isHost() { return this.self === this.plan.host; }
  get localRun() { return this.runs.get(this.self)!; }
  get energy() { return this.isHost ? this.wingman.snapshot() : this.receivedWingman; }
  get active() { return this.phase !== 'cancelled' && this.phase !== 'finished'; }
  /** Bounded interpolation of genuine peer observations for camera/proximity
   * presentation only. Scoring uses the independent observation queue below. */
  peerPose(now: number): TrialPose | null {
    const peer = this.plan.players.find(p => p.id !== this.self)!, motion = this.motions.get(peer.id);
    if (!Number.isFinite(now) || !motion || now < motion.received || now - motion.received >= 500 || motion.paused || this.phase === 'cancelled') return null;
    const samples = this.peerSamples, target = now - 130;
    if (!samples.length) return {...motion.pose};
    if (target <= samples[0].received) return {...samples[0].pose};
    for (let index = 1; index < samples.length; index++) {
      const a = samples[index - 1], b = samples[index];
      if (target > b.received) continue;
      const alpha = b.received > a.received ? Math.max(0, Math.min(1, (target - a.received) / (b.received - a.received))) : 1;
      const lerp = (left: number, right: number) => left + (right - left) * alpha;
      const turn = Math.atan2(Math.sin(b.pose.heading - a.pose.heading), Math.cos(b.pose.heading - a.pose.heading));
      return {x: lerp(a.pose.x, b.pose.x), y: lerp(a.pose.y, b.pose.y), z: lerp(a.pose.z, b.pose.z),
        heading: a.pose.heading + turn * alpha, pitch: lerp(a.pose.pitch ?? 0, b.pose.pitch ?? 0), roll: lerp(a.pose.roll ?? 0, b.pose.roll ?? 0), vehicle: 'hoverbike', onFoot: false};
    }
    return {...samples.at(-1)!.pose}; // Hold the last observed position; never extrapolate.
  }
  racers(now: number) {
    return this.plan.players.flatMap(player => { const m = this.motions.get(player.id); return m && now - m.received < 1500
      ? [{id: player.id, name: player.name, ...m.pose, speed: m.flight.speed, next: this.runs.get(player.id)!.next, finish: this.runs.get(player.id)!.finish}] : []; });
  }
  markReady(pose: TrialPose, now: number) {
    if (this.phase !== 'waiting' || this.readyPlayers.has(this.self) || !Number.isFinite(now)) return;
    const seq = ++this.sequence, message = {kind: 'ready', protocol: SKY_CIRCUIT_PROTOCOL, id: this.plan.id, seq, pose, flight: emptyFlight(), paused: false};
    const motion = motionPacket(message, now); if (!motion || !this.active) return;
    this.motions.set(this.self, motion); this.readyPlayers.add(this.self); this.localRun.restart(pose);
    this.send(message);
  }
  submit(pose: TrialPose, flight: CircuitFlight, paused: boolean, now: number) {
    if (!this.active || !Number.isFinite(now)) return;
    const message = {kind: this.phase === 'waiting' && this.readyPlayers.has(this.self) ? 'ready' : 'pose', protocol: SKY_CIRCUIT_PROTOCOL, id: this.plan.id, seq: ++this.sequence, pose, flight, paused};
    const motion = motionPacket(message, now); if (!motion) return;
    this.motions.set(this.self, motion);
    this.observe(this.self, motion);
    // Immediate pause edges; regular flight telemetry is bounded to 10 Hz.
    if (now - this.lastPose >= 100 || paused !== this.wasPaused) { this.lastPose = now; this.send(message); }
    this.wasPaused = paused;
  }
  receive(sender: string, value: unknown, now: number) {
    if (this.phase === 'cancelled') return false;
    const m = object(value);
    if (!m || sender === this.self || !this.plan.players.some(p => p.id === sender) || m.protocol !== SKY_CIRCUIT_PROTOCOL || m.id !== this.plan.id
      || !Number.isSafeInteger(m.seq) || m.seq < 0 || !Number.isFinite(now)) return false;
    if (m.kind === 'state') return sender === this.plan.host && !this.isHost && this.acceptState(m, now);
    if (m.seq <= (this.seen.get(sender) ?? -1)) return false;
    if (m.kind === 'ack' && this.isHost && this.phase === 'finished') { this.seen.set(sender, m.seq); this.terminalAck = true; return true; }
    if (m.kind === 'leave') {
      this.seen.set(sender, m.seq);
      // Leaving the results screen cannot revoke an already completed race on
      // the other rider's screen. It also ends a host's terminal retry window.
      if (this.phase === 'finished') { this.terminalAck = true; return true; }
      this.cancel('Your wingman left the race.', false); return true;
    }
    if (m.kind !== 'ready' && m.kind !== 'pose') return false;
    const motion = motionPacket(m, now); if (!motion || !this.active) return false;
    const previous = this.motions.get(sender);
    // Reject spatial jumps using actual receive intervals; no client clock can
    // grant travel, skipped gates or extra energy. Jitter allowance is bounded.
    if (previous && this.phase !== 'waiting') {
      const seconds = Math.max(0, (now - previous.received) / 1000), travel = Math.hypot(motion.pose.x - previous.pose.x, motion.pose.y - previous.pose.y, motion.pose.z - previous.pose.z);
      if (travel > this.course.maxSpeed * Math.min(seconds + .15, 1.5) + .5) return false;
      // Derive draft speed from displacement rather than trusting a speed claim.
      motion.flight.speed = Math.min(Math.max(0, motion.flight.speed), seconds > .001 ? travel / seconds : 0, this.course.maxSpeed);
    }
    if (m.kind === 'ready' && this.phase !== 'waiting') return false;
    this.seen.set(sender, m.seq); this.motions.set(sender, motion);
    if (motion.paused || (this.peerSamples.at(-1)?.received ?? -Infinity) > now) this.peerSamples.length = 0;
    this.peerSamples.push({pose: motion.pose, received: now});
    while (this.peerSamples.length > 24 || this.peerSamples.length > 2 && now - this.peerSamples[1].received > 700) this.peerSamples.shift();
    this.observe(sender, motion);
    if (m.kind === 'ready') { this.readyPlayers.add(sender); this.runs.get(sender)!.restart(motion.pose); }
    if (!this.isHost && sender === this.plan.host) this.lastHost = now;
    return true;
  }
  advance(seconds: number, now: number, members: readonly string[]) {
    if (this.phase === 'finished' && this.isHost && !this.terminalAck && Number.isFinite(now) && now - this.finishedAt < 30000 && now - this.lastState >= 500) {
      this.lastState = now; this.send(this.snapshot());
    }
    if (!this.active) return;
    if (!finite(seconds, 0, 30) || !Number.isFinite(now)) { this.cancel('The race clock was interrupted. Start a new race.'); return; }
    if (!Number.isFinite(this.created)) this.created = now;
    if (this.plan.players.some(p => !members.includes(p.id))) { this.cancel('A rider disconnected. Return to the room to race again.'); return; }
    if (!this.isHost) {
      if (now - Math.max(this.lastStateReceipt, this.created) > 15000) this.cancel('The race host stopped sending race state.', false);
      else if (this.phase === 'racing' && now - this.lastStateReceipt > 1500) { this.phase = 'paused'; this.receivedWingman = {...this.receivedWingman, boost: 0, engaged: false}; }
      return;
    }
    if (this.phase === 'waiting') {
      if (this.readyPlayers.size === 2) { this.phase = 'countdown'; this.lastState = -Infinity; }
      else if (now - this.created > 90000) this.cancel('Both riders must be ready. Choose the course again.');
    }
    const motion = this.plan.players.map(p => this.motions.get(p.id));
    if (motion.some(m => m && now - m.received > 15000)) this.cancel('A rider stopped sending movement. Return to the room.');
    if (!this.active) return;
    if (this.phase !== 'waiting') {
      const paused = motion.some(m => !m || m.paused || now - m.received > 1500);
      if (paused && this.phase !== 'paused') {
        // Credit only already observed, non-future motion before freezing. The
        // queued lead-in must not vanish merely because focus changes during
        // the 200 ms presentation window.
        if (this.phase === 'racing' && !this.advanceObservations(now, this.elapsed)) return;
        this.resumePhase = this.phase === 'countdown' ? 'countdown' : 'racing'; this.phase = 'paused';
        this.observations.clear(); this.wingman.suspend(); this.lastState = -Infinity;
      }
      if (!paused && this.phase === 'paused') {
        this.phase = this.resumePhase; this.lastState = -Infinity;
        this.resetObservations();
      }
      if (this.phase === 'countdown') {
        this.countdown = Math.max(0, this.countdown - seconds);
        for (const player of this.plan.players) { const run = this.runs.get(player.id)!; run.suspend(this.motions.get(player.id)!.pose); run.countdown = this.countdown; }
        if (this.countdown <= 1e-9) { this.phase = 'racing'; this.countdown = 0; this.lastState = -Infinity; for (const run of this.runs.values()) run.status = 'running'; this.resetObservations(); }
      } else if (this.phase === 'racing') {
        this.elapsed += seconds;
        if (this.elapsed > 21600) { this.cancel('The endurance session reached its time limit.'); return; }
        if (!this.advanceObservations(now)) return;
        this.wingman.advance(seconds, this.plan.players.map(p => { const m = this.motions.get(p.id)!; return {id: p.id, ...m.pose,
          ...m.flight, active: this.runs.get(p.id)!.status === 'running', connected: true}; }), false, this.lineClear);
      }
    }
    if ([...this.runs.values()].every(r => r.status === 'finished')) { this.phase = 'finished'; this.finishedAt = now; this.wingman.suspend(); this.lastState = -Infinity; }
    if (now - this.lastState >= 200) { this.lastState = now; this.send(this.snapshot()); }
  }
  snapshot(): CircuitState {
    return {kind: 'state', protocol: SKY_CIRCUIT_PROTOCOL, id: this.plan.id, seq: ++this.sequence, phase: this.phase,
      elapsed: this.elapsed, countdown: this.countdown, racers: this.plan.players.map(p => { const r = this.runs.get(p.id)!;
        return {id: p.id, next: r.next, finish: r.finish, invalid: r.status === 'invalid'}; }), wingman: this.energy, reason: this.reason};
  }
  cancel(reason = 'The race ended.', notify = true) {
    if (this.phase === 'cancelled') return;
    this.phase = 'cancelled'; this.reason = reason.slice(0, 180); this.wingman.reset();
    this.receivedWingman = this.wingman.snapshot();
    this.observations.clear();
    this.peerSamples.length = 0;
    if (notify) this.send({kind: 'leave', protocol: SKY_CIRCUIT_PROTOCOL, id: this.plan.id, seq: ++this.sequence});
  }
  private observe(id: string, motion: Motion) {
    if (!this.isHost || this.phase !== 'racing' || motion.paused || this.runs.get(id)!.status === 'finished') return;
    const track = this.observations.get(id); if (!track) return;
    if (track.pending.length + track.queued.length >= SKY_CIRCUIT_OBSERVATION.maximumSamples) {
      this.cancel('The movement stream exceeded its observation window. Start a new race.'); return;
    }
    track.pending.push(motion);
  }
  private resetObservations() {
    this.observations.clear();
    for (const player of this.plan.players) {
      const run = this.runs.get(player.id)!, motion = this.motions.get(player.id)!;
      // Re-anchor on GO/resume. Samples received during a pause cannot sweep a
      // checkpoint, and held positions never become fabricated movement frames.
      run.suspend(motion.pose);
      this.observations.set(player.id, {pending: [], queued: [], anchor: motion.pose, time: run.elapsed});
    }
  }
  private advanceObservations(now: number, cutoff = this.elapsed - SKY_CIRCUIT_OBSERVATION.playoutSeconds) {
    for (const player of this.plan.players) {
      const run = this.runs.get(player.id)!, track = this.observations.get(player.id)!;
      if (run.status === 'finished') { track.pending.length = track.queued.length = 0; continue; }
      for (const motion of track.pending) {
        const previous = track.queued.at(-1) ?? {pose: track.anchor, time: track.time};
        const nominal = Math.max(0, this.elapsed - Math.max(0, (now - motion.received) / 1000));
        const travel = Math.hypot(motion.pose.x - previous.pose.x, motion.pose.y - previous.pose.y, motion.pose.z - previous.pose.z);
        // Use only host elapsed/receipt clocks. Client timestamps, reported
        // progress and claimed energy cannot grant travel time. A compressed
        // packet arrival waits until its real segment fits the original course
        // speed ceiling; TrialRun's independent speed and gate checks remain.
        const time = Math.max(nominal, previous.time + travel / this.course.maxSpeed);
        if (time - nominal > SKY_CIRCUIT_OBSERVATION.maximumCorrection + 1e-9) {
          this.cancel(player.name + ': Movement exceeded the bounded observation window.'); return false;
        }
        track.queued.push({pose: motion.pose, time});
      }
      track.pending.length = 0;
      while (track.queued[0]?.time <= cutoff + 1e-9) {
        const sample = track.queued.shift()!;
        run.step(Math.max(0, sample.time - track.time), sample.pose);
        track.anchor = sample.pose; track.time = sample.time;
        if (run.status === 'invalid') { this.cancel(player.name + ': ' + run.reason); return false; }
        if (run.finish !== null) { track.queued.length = 0; break; }
      }
    }
    return true;
  }
  private acceptState(m: Packet, now: number) {
    if (this.phase === 'finished' && m.phase !== 'finished') return false;
    const energy = parseWingmanSnapshot(m.wingman);
    if (m.seq <= this.stateSequence || !['waiting', 'countdown', 'racing', 'paused', 'finished', 'cancelled'].includes(m.phase)
      || !finite(m.elapsed, 0, 21600) || m.elapsed + 1e-6 < this.elapsed || !finite(m.countdown, 0, 3)
      || typeof m.reason !== 'string' || m.reason.length > 180 || !energy || energy.pair && energy.pair.some((id, i) => id !== this.plan.players[i].id)
      || !Array.isArray(m.racers) || m.racers.length !== 2 || !m.racers.every((r: any, i: number) => r?.id === this.plan.players[i].id
        && Number.isInteger(r.next) && r.next >= this.runs.get(r.id)!.next && r.next <= this.course.gates.length
        && typeof r.invalid === 'boolean' && (r.finish === null || finite(r.finish, 0, m.elapsed) && r.next === this.course.gates.length))
      || m.phase === 'finished' && m.racers.some((r: Progress) => r.finish === null)) return false;
    this.stateSequence = m.seq; this.lastHost = this.lastStateReceipt = now; this.phase = m.phase; this.reason = m.reason; this.elapsed = m.elapsed; this.countdown = m.countdown;
    this.receivedWingman = m.phase === 'racing' ? energy : {...energy, boost: 0, engaged: false};
    for (const p of m.racers as Progress[]) { const run = this.runs.get(p.id)!; run.next = p.next; run.finish = p.finish; run.elapsed = p.finish ?? this.elapsed;
      run.countdown = this.countdown; run.status = p.invalid || m.phase === 'cancelled' ? 'invalid' : p.finish !== null ? 'finished' : m.phase === 'countdown' || m.phase === 'waiting' ? 'countdown' : 'running'; run.reason = this.reason; }
    if (this.phase === 'finished') this.send({kind: 'ack', protocol: SKY_CIRCUIT_PROTOCOL, id: this.plan.id, seq: ++this.sequence});
    return true;
  }
}
