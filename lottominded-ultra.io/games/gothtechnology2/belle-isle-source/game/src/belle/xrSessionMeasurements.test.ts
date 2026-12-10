import assert from 'node:assert/strict';
import test from 'node:test';
import {XRSessionMeasurements} from './xrSessionMeasurements.ts';

const resources = {geometries: 2, textures: 3, programs: 4};

test('interruption gaps remain visible in wall time and never masquerade as gameplay stalls', () => {
  const capture = new XRSessionMeasurements('high');
  capture.interrupt();
  capture.rendered(50, 2, 100, resources, 2);
  capture.rendered(60, 4, 100, resources, 2);
  capture.interrupt();
  capture.interrupt();
  capture.rendered(1060, 6, 100, resources, 2);
  capture.rendered(1070, 8, 100, resources, 2);
  const report = capture.finish();
  assert.equal(report.renderedFrames, 4);
  assert.equal(report.frameIntervals, 2);
  assert.equal(report.interruptions, 1);
  assert.equal(report.wallSeconds, 1.02);
  assert.equal(report.activeSeconds, .02);
  assert.equal(report.achievedFps, 100);
  assert.equal(report.longStalls, 0);
  assert.deepEqual(report.frameIntervalMs, {samples: 2, p50: 10, p95: 10, p99: 10, max: 10, truncated: false});
  assert.deepEqual(report.cpuSubmitMs, {samples: 4, p50: 4, p95: 8, p99: 8, max: 8, truncated: false});
});

test('thresholds include measured gameplay gaps and missed opportunities remain an estimate', () => {
  const capture = new XRSessionMeasurements('comfort');
  for (const ms of [0, 50, 101, 351, 602]) capture.rendered(ms, 1, 100, resources, 2);
  const report = capture.finish();
  assert.equal(report.longStalls, 3);
  assert.equal(report.severeStalls, 1);
  assert.equal(report.frameIntervalMs.max, 251);
  assert.equal(report.achievedFps, 4000 / 602);
  assert.deepEqual(report.missedOpportunities, {estimatedMissed: 56, estimatedFraction: 56 / 60, eligibleIntervals: 4, totalIntervals: 4});
});

test('runtime cadence transitions and missing rates reduce estimate coverage while preserving application intervals', () => {
  const capture = new XRSessionMeasurements('ultra');
  capture.rendered(0, 1, 72, resources, 2);
  capture.rendered(14, 1, 72, resources, 2);
  capture.rendered(30, 1, 90, resources, 2);
  capture.rendered(52, 1, 90, resources, 2);
  capture.rendered(64, 1, undefined, resources, 2);
  const report = capture.finish();
  assert.deepEqual(report.runtimeRates, [72, 90]);
  assert.equal(report.unknownRuntimeRateFrames, 1);
  assert.deepEqual(report.missedOpportunities, {estimatedMissed: 1, estimatedFraction: 1 / 3, eligibleIntervals: 2, totalIntervals: 4});
  assert.equal(report.frameIntervals, 4);
  assert.equal(report.achievedFps, 62.5);
});

test('report snapshots counters and marks unavailable physical telemetry', () => {
  const capture = new XRSessionMeasurements('comfort');
  assert.equal(capture.finish().achievedFps, null);
  assert.equal(capture.finish().missedOpportunities.estimatedFraction, null);
  capture.rendered(0, 1, undefined, resources, 1);
  capture.rendered(8, 1, undefined, {geometries: 3, textures: 1, programs: 5}, 2);
  const report = capture.finish();
  assert.deepEqual(report.eyeCounts, [1, 2]);
  assert.deepEqual(report.resourceCounts, {
    first: resources, last: {geometries: 3, textures: 1, programs: 5}, peak: {geometries: 3, textures: 3, programs: 5},
  });
  assert.equal(report.gpuTimingMs, null);
  assert.equal(report.reprojectedFrameRatio, null);
  assert.equal(report.thermalState, null);
  assert.equal(report.jsHeapBytes, null);
  assert.deepEqual(JSON.parse(JSON.stringify(report)), report);
});

test('typed samples cover 30 minutes at 120 Hz and larger captures retain exact maxima', () => {
  const capture = new XRSessionMeasurements('extreme');
  for (let i = 0; i <= 216_000; i++) capture.rendered(i * (1000 / 120), 1, 120, resources, 2);
  const ride = capture.finish();
  assert.ok(Math.abs(ride.activeSeconds - 1800) < 1e-9);
  assert.equal(ride.frameIntervalMs.samples, 216_000);
  assert.equal(ride.frameIntervalMs.truncated, false);
  assert.equal(ride.missedOpportunities.estimatedMissed, 0);
  for (let i = 216_001; i <= 240_001; i++) capture.rendered(i * (1000 / 120), 1, 120, resources, 2);
  capture.rendered(240_001 * (1000 / 120) + 500, 20, 120, resources, 2);
  const report = capture.finish();
  assert.equal(report.frameIntervalMs.samples, 240_000);
  assert.equal(report.frameIntervalMs.truncated, true);
  assert.equal(report.frameIntervalMs.max, 500);
  assert.equal(report.cpuSubmitMs.max, 20);
});
