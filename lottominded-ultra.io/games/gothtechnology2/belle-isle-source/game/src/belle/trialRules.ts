/** Solo trial rules. Positions are metres and all clock values are seconds. */
export type TrialVehicle = 'hoverbike' | 'onewheel';
export type TrialPoint = {x: number; y: number; z: number};
export type TrialPose = TrialPoint & {heading: number; vehicle: TrialVehicle; onFoot: boolean; pitch?: number; roll?: number};
export type TrialGate = TrialPoint & {heading: number; radius: number; halfHeight: number};
export type TrialCourse = {
  id: string;
  vehicle: TrialVehicle;
  name: string;
  description: string;
  distance: number;
  /** Featured whole-island circuits are separate from the original practice sprints. */
  category?: 'island' | 'practice' | 'grandprix';
  /** Logical lap count versus the one physical set of track gates. */
  laps?: number;
  gatesPerLap?: number;
  /** Each ordered lap closes through the directed gate at start, not its last sector. */
  finishAtStart?: boolean;
  /** Authored guide pace, never a player record or claimed leaderboard time. */
  targetSeconds?: number;
  start: TrialPoint & {heading: number};
  gates: TrialGate[];
  path: TrialPoint[];
  color: string;
  maxSpeed: number;
};
export type TrialStatus = 'countdown' | 'running' | 'finished' | 'invalid';

const pointIsFinite = (point: TrialPoint) => [point.x, point.y, point.z].every(Number.isFinite);
const copyPoint = (point: TrialPoint): TrialPoint => ({x: point.x, y: point.y, z: point.z});

/** A small physical allowance outside the drawn Sky ring, in metres. */
export const SKY_GATE_PADDING = .6;

/**
 * Fraction of the segment that crosses the gate's forward plane inside its
 * lateral/vertical ellipse. Being near a gate, crossing backwards, or flying
 * above/below its opening does not count. Endpoints may both be outside it.
 */
export function trialGateCrossing(from: TrialPoint, to: TrialPoint, gate: TrialGate, padding = 0): number | null {
  if (!pointIsFinite(from) || !pointIsFinite(to) || !pointIsFinite(gate)
    || ![gate.heading, gate.radius, gate.halfHeight].every(Number.isFinite)
    || gate.radius <= 0 || gate.halfHeight <= 0 || !Number.isFinite(padding) || padding < 0) return null;
  const nx = Math.sin(gate.heading), nz = Math.cos(gate.heading);
  const before = (from.x - gate.x) * nx + (from.z - gate.z) * nz;
  const after = (to.x - gate.x) * nx + (to.z - gate.z) * nz;
  if (before >= 0 || after < 0) return null;
  const fraction = -before / (after - before);
  const x = from.x + (to.x - from.x) * fraction - gate.x;
  const y = from.y + (to.y - from.y) * fraction - gate.y;
  const z = from.z + (to.z - from.z) * fraction - gate.z;
  const lateral = x * nz - z * nx;
  return (lateral / (gate.radius + padding)) ** 2 + (y / (gate.halfHeight + padding)) ** 2 <= 1 + 1e-9 ? fraction : null;
}

/** Fail closed if an authored circuit accidentally ends at a sector marker. */
function circuitFinish(course: TrialCourse): TrialGate | null {
  if (!course.finishAtStart) return null;
  const laps = course.laps ?? 1, perLap = course.gatesPerLap ?? course.gates.length;
  const segments = (course.path.length - 1) / laps;
  const atStart = (p: TrialPoint) => Math.hypot(p.x - course.start.x, p.y - course.start.y, p.z - course.start.z) <= 1e-6;
  const facingStart = (heading: number) => Math.abs(Math.atan2(Math.sin(heading - course.start.heading), Math.cos(heading - course.start.heading))) <= 1e-7;
  if (perLap < 2 || perLap * laps !== course.gates.length || !Number.isInteger(segments) || segments < 3
    || course.path.some(p => !pointIsFinite(p)) || !atStart(course.path[0])) {
    throw new RangeError('A circuit needs complete ordered laps and a closed path at start/finish');
  }
  const finish = course.gates[perLap - 1], nx = Math.sin(course.start.heading), nz = Math.cos(course.start.heading);
  for (let lap = 0; lap < laps; lap++) {
    const gate = course.gates[(lap + 1) * perLap - 1], end = (lap + 1) * segments;
    const approach = course.path[end - 1], departure = course.path[lap * segments + 1];
    if (!atStart(gate) || !facingStart(gate.heading) || gate.radius !== finish.radius || gate.halfHeight !== finish.halfHeight
      || !atStart(course.path[end]) || atStart(course.gates[lap * perLap])
      || (course.start.x - approach.x) * nx + (course.start.z - approach.z) * nz <= 0
      || (departure.x - course.start.x) * nx + (departure.z - course.start.z) * nz <= 0) {
      throw new RangeError('Every circuit lap must return through the same forward start/finish gate');
    }
  }
  return {...finish, ...course.start};
}

export class TrialRun {
  readonly course: TrialCourse;
  status: TrialStatus = 'countdown';
  countdown = 3;
  elapsed = 0;
  next = 0;
  splits: number[] = [];
  finish: number | null = null;
  reason = '';
  private previous: TrialPoint | null = null;
  private readonly finishGate: TrialGate | null;
  private readonly gatesPerLap: number;

  constructor(course: TrialCourse) {
    if (!course.gates.length || !pointIsFinite(course.start) || !Number.isFinite(course.start.heading)
      || !Number.isFinite(course.maxSpeed) || course.maxSpeed <= 0
      || !['hoverbike', 'onewheel'].includes(course.vehicle)
      || (course.laps !== undefined && (!Number.isInteger(course.laps) || course.laps < 1 || course.laps > 8))
      || (course.gatesPerLap !== undefined && (!Number.isInteger(course.gatesPerLap) || course.gatesPerLap < 1 || course.gatesPerLap * (course.laps ?? 1) !== course.gates.length))
      || (course.finishAtStart !== undefined && typeof course.finishAtStart !== 'boolean')
      || course.gates.some(gate => !pointIsFinite(gate)
        || ![gate.heading, gate.radius, gate.halfHeight].every(Number.isFinite)
        || gate.radius <= 0 || gate.halfHeight <= 0)) {
      throw new RangeError('A trial needs a valid start, forward gates and a positive speed limit');
    }
    this.course = course;
    this.finishGate = circuitFinish(course);
    this.gatesPerLap = course.gatesPerLap ?? course.gates.length;
    this.restart();
  }

  /** The caller resets the actual vehicle before restarting the rules. */
  restart(pose?: TrialPose): void {
    this.status = 'countdown';
    this.countdown = 3;
    this.elapsed = 0;
    this.next = 0;
    this.splits = [];
    this.finish = null;
    this.reason = '';
    this.previous = copyPoint(pose && pointIsFinite(pose) ? pose : this.course.start);
  }

  /** Re-anchor on pause/visibility edges; paused movement never sweeps a gate. */
  suspend(pose: TrialPose): void {
    this.previous = pointIsFinite(pose) ? copyPoint(pose) : null;
  }

  private invalidate(reason: string): void {
    this.status = 'invalid';
    this.reason = reason;
  }

  /**
   * Supply actual active wall time after the physics update, never its capped
   * simulation delta. Freeze movement during countdown. GO takes effect at the
   * end of that frame, so countdown overshoot cannot charge an unmoving rider.
   */
  step(seconds: number, pose: TrialPose, running = true): void {
    if (this.status === 'finished' || this.status === 'invalid') return;
    if (!running) { this.suspend(pose); return; }
    if (!pointIsFinite(pose) || !Number.isFinite(pose.heading)) {
      this.invalidate('Position unavailable. Restart this run.'); return;
    }
    if (pose.vehicle !== this.course.vehicle || pose.onFoot !== false) {
      this.invalidate('Stay on the course vehicle. Restart this run.'); return;
    }
    if (!Number.isFinite(seconds) || seconds < 0 || !Number.isFinite(this.elapsed + seconds)) {
      this.invalidate('Timing was interrupted. Restart this run.'); return;
    }
    if (this.status === 'countdown') {
      this.suspend(pose);
      this.countdown = Math.max(0, this.countdown - seconds);
      if (this.countdown < 1e-9) { this.countdown = 0; this.status = 'running'; }
      return;
    }
    const from = this.previous;
    this.previous = copyPoint(pose);
    if (from) {
      // RideCore may carry one fixed physics step across render boundaries.
      const tolerance = this.course.maxSpeed / 60 + .05;
      const distance = Math.hypot(pose.x - from.x, pose.y - from.y, pose.z - from.z);
      if (distance > this.course.maxSpeed * seconds + tolerance) {
        this.invalidate('Travel or recovery interrupted the course. Restart this run.'); return;
      }
    }
    if (seconds === 0) return;
    const before = this.elapsed;
    this.elapsed += seconds;
    if (!from) return;
    let lastFraction = -1;
    while (this.next < this.course.gates.length) {
      const closingLap = this.finishGate && (this.next + 1) % this.gatesPerLap === 0;
      const gate = closingLap ? this.finishGate! : this.course.gates[this.next];
      const fraction = trialGateCrossing(from, pose, gate, this.course.vehicle === 'hoverbike' ? SKY_GATE_PADDING : 0);
      // A later gate crossed earlier on the segment cannot be awarded out of order.
      if (fraction === null || fraction + 1e-9 < lastFraction) break;
      lastFraction = fraction;
      const split = before + seconds * fraction;
      this.splits.push(split);
      this.next++;
      if (this.next === this.course.gates.length) {
        this.finish = split;
        this.elapsed = split;
        this.status = 'finished';
        break;
      }
    }
  }
}

/** Round once in centiseconds so 59.999 seconds displays as 1:00.00. */
export function formatTrialTime(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds) || seconds < 0) return '—';
  const hundredths = Math.round(seconds * 100);
  if (!Number.isSafeInteger(hundredths)) return '—';
  return `${Math.floor(hundredths / 6000)}:${String(Math.floor(hundredths / 100) % 60).padStart(2, '0')}.${String(hundredths % 100).padStart(2, '0')}`;
}

export function formatTrialSplit(delta: number | null): string {
  if (delta === null || !Number.isFinite(delta)) return '—';
  const rounded = Math.round(Math.abs(delta) * 100);
  return `${rounded === 0 ? '±' : delta < 0 ? '−' : '+'}${formatTrialTime(Math.abs(delta))}`;
}
