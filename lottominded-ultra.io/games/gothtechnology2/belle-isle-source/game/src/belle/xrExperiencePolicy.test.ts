import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getXRExperienceCapabilities,
  hasVerifiedXRHeadroom,
  recommendXRExperiencePreset,
  requestXRExperienceRefreshRate,
  resolveXRExperiencePreset,
  XR_EXPERIENCE_PRESETS,
} from './xrExperiencePolicy.ts';
import type {XRExperienceEvidence, XRExperiencePresetId} from './xrExperiencePolicy.ts';

const capabilities = {
  supportedFrameRates: Float32Array.of(72, 80, 90, 119.88),
  canUpdateTargetFrameRate: true,
  reportedFrameRate: 72,
};

function evidenceFor(presetId: XRExperiencePresetId): XRExperienceEvidence {
  const hz = XR_EXPERIENCE_PRESETS[presetId].targetHz;
  return {
    source: 'physical-immersive-xr', presetId, completedRepresentativeRoute: true,
    durationSeconds: 600, reportedHz: hz, achievedFps: hz * .998,
    p99FrameIntervalMs: 1000 / hz, maxFrameMs: 1100 / hz, missedFraction: 0, p95CpuMs: 600 / hz, p95GpuMs: 700 / hz,
    reprojectedFrameRatio: 0,
  };
}

test('preset targets are distinct from visual tradeoffs', () => {
  const {comfort, high, ultra, extreme} = XR_EXPERIENCE_PRESETS;
  assert.deepEqual([comfort.targetHz, high.targetHz, ultra.targetHz, extreme.targetHz], [72, 90, 90, 120]);
  assert.deepEqual([comfort.shadows, high.shadows, ultra.shadows, extreme.shadows], [false, true, true, true]);
  assert.ok(comfort.framebufferScale < high.framebufferScale && high.framebufferScale < ultra.framebufferScale);
  assert.ok(high.fixedFoveation > ultra.fixedFoveation && extreme.fixedFoveation > ultra.fixedFoveation);
});

test('supported rates do not qualify unmeasured upgrades beyond the native cadence', () => {
  for (const id of ['high', 'ultra'] as const) {
    const plan = resolveXRExperiencePreset(id, capabilities);
    assert.equal(plan.preset.id, id);
    assert.equal(plan.targetHz, null);
    assert.equal(plan.reason, 'headroom-unverified');
  }
  assert.equal(resolveXRExperiencePreset('comfort', {...capabilities, reportedFrameRate: 60}).targetHz, null);
  assert.equal(resolveXRExperiencePreset('comfort', {...capabilities, reportedFrameRate: undefined}).targetHz, null);
  assert.equal(resolveXRExperiencePreset('comfort', {...capabilities, reportedFrameRate: 90}).targetHz, 72);
  assert.equal(recommendXRExperiencePreset(capabilities), 'comfort');
});

test('missing refresh-control capabilities preserve runtime cadence and selected visuals', () => {
  const fallback = resolveXRExperiencePreset('ultra', {canUpdateTargetFrameRate: false}, evidenceFor('ultra'));
  assert.equal(fallback.preset.id, 'ultra');
  assert.equal(fallback.targetHz, null);
  assert.equal(fallback.reason, 'refresh-unavailable');
  const alreadyActive = resolveXRExperiencePreset('high', {canUpdateTargetFrameRate: false, reportedFrameRate: 90});
  assert.equal(alreadyActive.preset.id, 'high');
  assert.equal(alreadyActive.targetHz, 90);
});

test('verified headroom authorizes only the measured tier and supports a measured recommendation', () => {
  const evidence = evidenceFor('high');
  assert.equal(resolveXRExperiencePreset('high', capabilities, evidence).targetHz, 90);
  assert.equal(resolveXRExperiencePreset('ultra', capabilities, evidence).targetHz, null);
  assert.equal(recommendXRExperiencePreset(capabilities, evidence), 'high');
  assert.equal(recommendXRExperiencePreset({canUpdateTargetFrameRate: false}, evidence), 'comfort');
});

test('Extreme requires a supported 120 Hz rate and sustained rendered performance at that tier', () => {
  const proof = {...evidenceFor('extreme'), reportedHz: 119.88};
  const plan = resolveXRExperiencePreset('extreme', capabilities, proof);
  assert.equal(plan.preset.id, 'extreme');
  assert.equal(plan.targetHz, 120);
  assert.equal(recommendXRExperiencePreset(capabilities, proof), 'comfort');
  const unsupported = resolveXRExperiencePreset('extreme', {...capabilities, supportedFrameRates: [72, 90]}, proof);
  assert.equal(unsupported.preset.id, 'comfort');
  assert.equal(unsupported.reason, 'refresh-unavailable');
  const unverified = resolveXRExperiencePreset('extreme', {...capabilities, reportedFrameRate: 120});
  assert.equal(unverified.preset.id, 'comfort');
  assert.equal(unverified.reason, 'extreme-unverified');
});

test('refresh rate, quick samples, nonfinite metrics and synthetic frames cannot establish headroom', () => {
  const proof = evidenceFor('extreme');
  const incompleteMeasurements: Partial<XRExperienceEvidence>[] = [
    {completedRepresentativeRoute: false}, {durationSeconds: 299}, {durationSeconds: Infinity},
    {reportedHz: 90}, {achievedFps: 60}, {achievedFps: Infinity},
    {p99FrameIntervalMs: 18}, {maxFrameMs: 251}, {maxFrameMs: 1}, {missedFraction: .01},
    {p95CpuMs: 7.5}, {p95GpuMs: NaN}, {p95GpuMs: 0},
    {reprojectedFrameRatio: .5}, {reprojectedFrameRatio: NaN},
  ];
  for (const measurements of incompleteMeasurements) {
    assert.equal(hasVerifiedXRHeadroom(XR_EXPERIENCE_PRESETS.extreme, {...proof, ...measurements}), false);
  }
});

test('refresh requests use the advertised fractional rate and report the actual session rate independently', async () => {
  const session = {
    supportedFrameRates: capabilities.supportedFrameRates,
    frameRate: 72,
    async updateTargetFrameRate(hz: number) {
      assert.equal(this, session);
      assert.equal(hz, session.supportedFrameRates[3]);
    },
  };
  const plan = resolveXRExperiencePreset('extreme', getXRExperienceCapabilities(session), evidenceFor('extreme'));
  assert.deepEqual(await requestXRExperienceRefreshRate(session, plan), {
    status: 'requested', requestedHz: session.supportedFrameRates[3], reportedHz: 72,
  });
});

test('request rechecks native cadence, treats the current rate as a no-op and handles rejection', async () => {
  let calls = 0;
  const session = {
    supportedFrameRates: [72, 90], frameRate: 90,
    async updateTargetFrameRate() {calls++; throw new Error('headset rejected');},
  };
  const plan = resolveXRExperiencePreset('high', getXRExperienceCapabilities(session));
  assert.equal((await requestXRExperienceRefreshRate(session, plan)).status, 'already-active');
  session.frameRate = 72;
  assert.equal((await requestXRExperienceRefreshRate(session, plan)).status, 'unavailable');
  assert.equal(calls, 0);
  const verified = resolveXRExperiencePreset('high', getXRExperienceCapabilities(session), evidenceFor('high'));
  assert.deepEqual(await requestXRExperienceRefreshRate(session, verified), {
    status: 'rejected', requestedHz: 90, reportedHz: 72,
  });
  assert.equal(calls, 1);
});
