import type {XRExperiencePresetId} from './xrExperiencePolicy.ts';

interface XRResourceCounts {
  geometries: number;
  textures: number;
  programs: number;
}

const SAMPLE_LIMIT = 240_000; // More than 30 minutes of samples at 120 Hz.
const LONG_STALL_MS = 50;
const SEVERE_STALL_MS = 250;

class TimingSamples {
  private values = new Float64Array(4096);
  private size = 0;
  private max = 0;
  private truncated = false;

  add(ms: number) {
    this.max = Math.max(this.max, ms);
    if (this.size === SAMPLE_LIMIT) {
      this.truncated = true;
      return;
    }
    if (this.size === this.values.length) {
      const buffer = new Float64Array(Math.min(this.size * 2, SAMPLE_LIMIT));
      buffer.set(this.values);
      this.values = buffer;
    }
    this.values[this.size++] = ms;
  }

  summary() {
    const ordered = this.values.slice(0, this.size).sort();
    const percentile = (p: number) => this.size ? ordered[Math.ceil(this.size * p) - 1] : null;
    return {
      samples: this.size, p50: percentile(.5), p95: percentile(.95), p99: percentile(.99),
      max: this.size ? this.max : null, truncated: this.truncated,
    };
  }
}

/** Records submitted application frames during opt-in immersive gameplay capture. */
export class XRSessionMeasurements {
  private readonly presetId: XRExperiencePresetId;
  private readonly intervals = new TimingSamples();
  private readonly cpu = new TimingSamples();
  private readonly runtimeRates = new Set<number>();
  private readonly eyeCounts = new Set<number>();
  private firstCallbackMs: number | undefined;
  private lastCallbackMs: number | undefined;
  private lastRate: number | undefined;
  private interrupted = false;
  private interruptions = 0;
  private renderedFrames = 0;
  private frameIntervals = 0;
  private activeMs = 0;
  private longStalls = 0;
  private severeStalls = 0;
  private eligibleIntervals = 0;
  private estimatedMissed = 0;
  private estimatedOpportunities = 0;
  private unknownRuntimeRateFrames = 0;
  private firstResources: XRResourceCounts | null = null;
  private lastResources: XRResourceCounts | null = null;
  private peakResources: XRResourceCounts | null = null;

  constructor(presetId: XRExperiencePresetId) {
    this.presetId = presetId;
  }

  rendered(callbackMs: number, cpuSubmitMs: number, reportedHz: number | undefined, resources: XRResourceCounts, eyeCount: number) {
    if (!Number.isFinite(callbackMs) || (this.lastCallbackMs !== undefined && callbackMs <= this.lastCallbackMs)) return;
    const hz = reportedHz !== undefined && Number.isFinite(reportedHz) && reportedHz > 0 ? reportedHz : undefined;
    if (hz === undefined) this.unknownRuntimeRateFrames++;
    else this.runtimeRates.add(hz);
    if (Number.isInteger(eyeCount) && eyeCount > 0) this.eyeCounts.add(eyeCount);
    if (Number.isFinite(cpuSubmitMs) && cpuSubmitMs >= 0) this.cpu.add(cpuSubmitMs);
    this.renderedFrames++;
    this.firstCallbackMs ??= callbackMs;

    if (this.lastCallbackMs !== undefined && !this.interrupted) {
      const interval = callbackMs - this.lastCallbackMs;
      this.activeMs += interval;
      this.frameIntervals++;
      this.intervals.add(interval);
      if (interval > LONG_STALL_MS) this.longStalls++;
      if (interval > SEVERE_STALL_MS) this.severeStalls++;

      // Skip estimates across unknown cadence and runtime rate changes.
      if (hz !== undefined && this.lastRate === hz) {
        const opportunities = Math.max(1, Math.round(interval * hz / 1000));
        this.eligibleIntervals++;
        this.estimatedOpportunities += opportunities;
        this.estimatedMissed += opportunities - 1;
      }
    }

    this.interrupted = false;
    this.lastCallbackMs = callbackMs;
    this.lastRate = hz;
    this.firstResources ??= {...resources};
    this.lastResources ??= {...resources};
    Object.assign(this.lastResources, resources);
    this.peakResources ??= {...resources};
    this.peakResources.geometries = Math.max(this.peakResources.geometries, resources.geometries);
    this.peakResources.textures = Math.max(this.peakResources.textures, resources.textures);
    this.peakResources.programs = Math.max(this.peakResources.programs, resources.programs);
  }

  interrupt() {
    if (!this.interrupted && this.lastCallbackMs !== undefined) {
      this.interruptions++;
      this.interrupted = true;
    }
  }

  get applicationFps() { return this.activeMs ? this.frameIntervals * 1000 / this.activeMs : null; }

  finish() {
    const elapsedMs = (this.lastCallbackMs ?? 0) - (this.firstCallbackMs ?? 0);
    return {
      presetId: this.presetId,
      renderedFrames: this.renderedFrames,
      frameIntervals: this.frameIntervals,
      activeSeconds: this.activeMs / 1000,
      wallSeconds: elapsedMs / 1000,
      interruptions: this.interruptions,
      achievedFps: this.applicationFps,
      frameIntervalMs: this.intervals.summary(),
      cpuSubmitMs: this.cpu.summary(),
      longStalls: this.longStalls,
      severeStalls: this.severeStalls,
      runtimeRates: [...this.runtimeRates].sort((a, b) => a - b),
      unknownRuntimeRateFrames: this.unknownRuntimeRateFrames,
      missedOpportunities: {
        estimatedMissed: this.eligibleIntervals ? this.estimatedMissed : null,
        estimatedFraction: this.estimatedOpportunities ? this.estimatedMissed / this.estimatedOpportunities : null,
        eligibleIntervals: this.eligibleIntervals,
        totalIntervals: this.frameIntervals,
      },
      eyeCounts: [...this.eyeCounts].sort((a, b) => a - b),
      resourceCounts: {
        first: this.firstResources && {...this.firstResources},
        last: this.lastResources && {...this.lastResources},
        peak: this.peakResources && {...this.peakResources},
      },
      gpuTimingMs: null,
      reprojectedFrameRatio: null,
      thermalState: null,
      jsHeapBytes: null,
    };
  }
}
