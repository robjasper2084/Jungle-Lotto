export type XRExperiencePresetId = 'comfort' | 'high' | 'ultra' | 'extreme';
type XRExperienceTargetHz = 72 | 90 | 120;

export interface XRExperiencePreset {
  readonly id: XRExperiencePresetId;
  readonly label: string;
  readonly targetHz: XRExperienceTargetHz;
  readonly framebufferScale: number;
  readonly fixedFoveation: number;
  readonly shadows: boolean;
}

export const XR_EXPERIENCE_PRESETS = {
  comfort: {id: 'comfort', label: 'Comfort', targetHz: 72, framebufferScale: .8, fixedFoveation: 1, shadows: false},
  high: {id: 'high', label: 'High', targetHz: 90, framebufferScale: .9, fixedFoveation: .65, shadows: true},
  ultra: {id: 'ultra', label: 'Ultra', targetHz: 90, framebufferScale: 1, fixedFoveation: .35, shadows: true},
  extreme: {id: 'extreme', label: 'Extreme', targetHz: 120, framebufferScale: 1, fixedFoveation: .5, shadows: true},
} as const satisfies Readonly<Record<XRExperiencePresetId, XRExperiencePreset>>;

export interface XRExperienceCapabilities {
  readonly supportedFrameRates?: ArrayLike<number> | null;
  readonly canUpdateTargetFrameRate: boolean;
  readonly reportedFrameRate?: number;
}

/** Pass evidence only for this build and equivalent headset, browser and render settings.
 * Application FPS counts rendered frames. Compositor refresh and synthetic frames are separate. */
export interface XRExperienceEvidence {
  readonly source: 'physical-immersive-xr';
  readonly presetId: XRExperiencePresetId;
  readonly completedRepresentativeRoute: boolean;
  readonly durationSeconds: number;
  readonly reportedHz: number;
  readonly achievedFps: number;
  readonly p99FrameIntervalMs: number;
  readonly maxFrameMs: number;
  readonly missedFraction: number;
  readonly p95CpuMs: number;
  readonly p95GpuMs: number;
  readonly reprojectedFrameRatio: number;
}

export interface XRExperiencePlan {
  readonly preset: XRExperiencePreset;
  readonly targetHz: XRExperienceTargetHz | null;
  readonly verifiedHeadroom: boolean;
  readonly reason: 'refresh-ready' | 'refresh-unavailable' | 'headroom-unverified' | 'extreme-unverified';
}

interface XRRefreshSession {
  readonly supportedFrameRates?: ArrayLike<number> | null;
  readonly frameRate?: number;
  updateTargetFrameRate?(rate: number): Promise<void>;
}

export interface XRRefreshOutcome {
  readonly status: 'native' | 'already-active' | 'unavailable' | 'requested' | 'rejected';
  readonly requestedHz: number | null;
  readonly reportedHz: number | null;
}

const HZ_TOLERANCE = .15; // Fractional display rates, such as 119.88 Hz.
const isRate = (hz: unknown): hz is number => typeof hz === 'number' && Number.isFinite(hz) && hz > 0;
const matchesRate = (a: number, b: number) => Math.abs(a - b) <= HZ_TOLERANCE;
const validTiming = (ms: number, limit: number) => Number.isFinite(ms) && ms > 0 && ms <= limit;

export function hasVerifiedXRHeadroom(preset: XRExperiencePreset, evidence?: XRExperienceEvidence): boolean {
  if (evidence?.source !== 'physical-immersive-xr' || evidence.presetId !== preset.id || !evidence.completedRepresentativeRoute) return false;
  const budgetMs = 1000 / preset.targetHz;
  // Allow clock jitter while requiring an application's rendered cadence and CPU/GPU margin.
  return Number.isFinite(evidence.durationSeconds) && evidence.durationSeconds >= 300
    && matchesRate(evidence.reportedHz, preset.targetHz)
    && Number.isFinite(evidence.achievedFps) && evidence.achievedFps >= preset.targetHz * .99
    && evidence.achievedFps <= preset.targetHz * 1.01
    && validTiming(evidence.p99FrameIntervalMs, budgetMs * 1.1)
    && validTiming(evidence.maxFrameMs, 250) && evidence.maxFrameMs >= evidence.p99FrameIntervalMs
    && evidence.missedFraction >= 0 && evidence.missedFraction < .01
    && validTiming(evidence.p95CpuMs, budgetMs * .8) && validTiming(evidence.p95GpuMs, budgetMs * .8)
    && evidence.reprojectedFrameRatio >= 0 && evidence.reprojectedFrameRatio <= .01;
}

function advertisedRate(rates: ArrayLike<number> | null | undefined, hz: number): number | undefined {
  return rates ? Array.from(rates).find(rate => isRate(rate) && matchesRate(rate, hz)) : undefined;
}

function canUseRate(capabilities: XRExperienceCapabilities, hz: number): boolean {
  const reported = capabilities.reportedFrameRate;
  return (isRate(reported) && matchesRate(reported, hz))
    || (capabilities.canUpdateTargetFrameRate && advertisedRate(capabilities.supportedFrameRates, hz) !== undefined);
}

function isAtOrBelowReportedRate(targetHz: number, reported?: number): boolean {
  return isRate(reported) && targetHz <= reported + HZ_TOLERANCE;
}

export function getXRExperienceCapabilities(session: XRRefreshSession): XRExperienceCapabilities {
  return {
    supportedFrameRates: session.supportedFrameRates,
    reportedFrameRate: session.frameRate,
    canUpdateTargetFrameRate: typeof session.updateTargetFrameRate === 'function',
  };
}

export function resolveXRExperiencePreset(
  id: XRExperiencePresetId,
  capabilities: XRExperienceCapabilities,
  evidence?: XRExperienceEvidence,
): XRExperiencePlan {
  const preset = XR_EXPERIENCE_PRESETS[id];
  const verifiedHeadroom = hasVerifiedXRHeadroom(preset, evidence);
  const rateAvailable = canUseRate(capabilities, preset.targetHz);
  if (id === 'extreme' && (!rateAvailable || !verifiedHeadroom)) {
    const fallback = resolveXRExperiencePreset('comfort', capabilities);
    return {...fallback, reason: rateAvailable ? 'extreme-unverified' : 'refresh-unavailable'};
  }
  if (!rateAvailable) return {preset, targetHz: null, verifiedHeadroom, reason: 'refresh-unavailable'};
  if (!verifiedHeadroom && !isAtOrBelowReportedRate(preset.targetHz, capabilities.reportedFrameRate)) {
    return {preset, targetHz: null, verifiedHeadroom, reason: 'headroom-unverified'};
  }
  return {preset, targetHz: preset.targetHz, verifiedHeadroom, reason: 'refresh-ready'};
}

export function recommendXRExperiencePreset(
  capabilities: XRExperienceCapabilities,
  evidence?: XRExperienceEvidence,
): XRExperiencePresetId {
  if (evidence?.presetId === 'high' || evidence?.presetId === 'ultra') {
    const plan = resolveXRExperiencePreset(evidence.presetId, capabilities, evidence);
    if (plan.verifiedHeadroom && plan.targetHz !== null) return plan.preset.id;
  }
  return 'comfort';
}

/** Call after setSession. Read the session again because cadence and support may have changed. */
export async function requestXRExperienceRefreshRate(session: XRRefreshSession, plan: XRExperiencePlan): Promise<XRRefreshOutcome> {
  const reported = () => isRate(session.frameRate) ? session.frameRate : null;
  const target = plan.targetHz;
  if (target === null) return {status: 'native', requestedHz: null, reportedHz: reported()};
  const current = reported();
  if (current !== null && matchesRate(current, target)) {
    return {status: 'already-active', requestedHz: null, reportedHz: current};
  }
  const requestedHz = advertisedRate(session.supportedFrameRates, target);
  if (requestedHz === undefined || typeof session.updateTargetFrameRate !== 'function'
      || (!plan.verifiedHeadroom && !isAtOrBelowReportedRate(target, session.frameRate))) {
    return {status: 'unavailable', requestedHz: null, reportedHz: reported()};
  }
  try {
    await session.updateTargetFrameRate(requestedHz);
    return {status: 'requested', requestedHz, reportedHz: reported()};
  } catch {
    return {status: 'rejected', requestedHz, reportedHz: reported()};
  }
}
