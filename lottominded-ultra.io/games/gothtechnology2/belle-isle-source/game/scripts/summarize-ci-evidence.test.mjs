import assert from 'node:assert/strict';
import test from 'node:test';
import {summarizeReport} from './summarize-ci-evidence.mjs';

test('preserves an outer timeout and the last observed GPU phase without inferring completion', () => {
  const entry = {name: 'desktop', source: 'merge-sha', passed: false, metrics: {}, screenshots: [],
    failure: 'Error: Beach frame evidence exceeded 50 seconds\n    at Timer',
    console: [{text: 'Beach frame evidence fence flushed 253.75', at: 'wall-time'}]};
  const summary = summarizeReport({passed: false, cases: [entry]});
  assert.equal(summary.cases[0].source, 'merge-sha');
  assert.deepEqual(summary.cases[0].failures, ['Error: Beach frame evidence exceeded 50 seconds']);
  assert.deepEqual(summary.cases[0].beach, {phases: [{phase: 'fence flushed', browserMs: 253.75, receivedAt: 'wall-time'}], frame: null});
  assert.equal(summarizeReport(entry).passed, false);
});

test('keeps startup failure distinct from a measured gameplay profile', () => {
  const summary = summarizeReport({sourceHead: 'native-sha', passed: false, device: 'phone', requestedSeconds: 90,
    profile: null, releasePerformanceVerified: false, errors: ['warmup timeout\nGPU warmup {"polls":6,"elapsedMs":3001}'], startupAtFailure: {
      telemetry: {currentPhase: 'Preparing rider shadows', submittedFrames: 0}, links: {pending: 2}}});
  assert.equal(summary.measuredFrameMs, null);
  assert.equal(summary.stallsOver250Ms, null);
  assert.equal(summary.worstStall, null);
  assert.equal(summary.releasePerformanceVerified, false);
  assert.equal(summary.startup.submittedFrames, 0);
  assert.equal(summary.startup.unconfirmedPrograms, 2);
  assert.deepEqual(summary.startup.fence, {polls: 6, elapsedMs: 3001});
});

test('reports a failed zero-stall gate even with a good p95 and passing GPS', () => {
  const profile = {frames: 2000, activeSeconds: 91, over250ms: 2, metrics: {frameMs: {p95: 16.8}},
    settings: {quality: 'high'}, slowFrames: [
      {frameMs: 300, x: 1, z: 2}, {frameMs: 1800, place: 'MacArthur Bridge', x: 192, z: 347}
    ]};
  const input = {passed: false, device: 'desktop', requestedSeconds: 90, profile, gpsRegression: {passed: true}};
  const result = summarizeReport(input);
  assert.equal(result.frames, 2000);
  assert.equal(result.stallsOver250Ms, 2);
  assert.deepEqual(result.worstStall, profile.slowFrames[1]);
  assert.equal(result.gpsPassed, true);
  assert.equal(result.passed, false);
  const clean = summarizeReport({...input, profile: {...profile, over250ms: 0, slowFrames: [{frameMs: 250}]}});
  assert.equal(clean.stallsOver250Ms, 0);
  assert.equal(clean.worstStall, null);
});

test('preserves a driver failure even when no browser cases could start', () => {
  const result = summarizeReport({passed: false, cases: [], failure: 'Browser missing'});
  assert.deepEqual(result.failures, ['Browser missing']);
  assert.equal(result.passed, false);
  assert.throws(() => summarizeReport({passed: true}), /Expected/);
  assert.throws(() => summarizeReport({passed: true, cases: [{}]}), /case lacks/);
});
