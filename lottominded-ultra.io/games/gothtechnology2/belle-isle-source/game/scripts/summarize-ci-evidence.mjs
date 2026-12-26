import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';

function failures(...items) {
  return [...new Set(items.flat().filter(item => typeof item === 'string' && item.trim())
    .map(item => item.split(/\r?\n/, 1)[0]))];
}

function warmupFence(errors) {
  for (const error of errors ?? []) {
    const line = typeof error === 'string' && error.split(/\r?\n/).find(row => row.startsWith('GPU warmup '));
    if (line) return JSON.parse(line.slice('GPU warmup '.length));
  }
  return null;
}

function activityCase(entry) {
  if (typeof entry?.name !== 'string' || typeof entry.passed !== 'boolean') {
    throw new Error('Activity case lacks a name or a pass/fail result.');
  }
  const phases = [];
  for (const event of entry.console ?? []) {
    const match = /^Beach frame evidence (observer entered|fence flushed|fence signaled|paint [12]) (\d+(?:\.\d+)?)$/.exec(event.text);
    if (match) phases.push({phase: match[1], browserMs: Number(match[2]), receivedAt: event.at});
  }
  return {
    case: entry.name, source: entry.source ?? null, run: entry.run ?? null, passed: entry.passed,
    viewport: entry.viewport, browser: entry.metrics?.browserVersion ?? null,
    quality: entry.metrics?.graphics?.quality ?? null,
    failures: failures(entry.failure, entry.errors ?? [], entry.failedRequests ?? [], entry.cleanupFailure),
    beach: {phases, frame: entry.metrics?.beachAudit?.frame ?? null},
  };
}

export function summarizeReport(report) {
  if (Array.isArray(report?.cases) && typeof report.passed === 'boolean') {
    return {type: 'activity', passed: report.passed, browserRuntime: report.browserRuntime ?? null,
      playwrightVersion: report.playwrightVersion ?? null, failures: failures(report.failure),
      cases: report.cases.map(activityCase)};
  }
  if (typeof report?.name === 'string' && report.metrics && Array.isArray(report.screenshots)) {
    return {type: 'activity-case', ...activityCase(report)};
  }
  if (typeof report?.device !== 'string' || typeof report.passed !== 'boolean' ||
      !Number.isFinite(report.requestedSeconds) || !Object.hasOwn(report, 'profile')) {
    throw new Error('Expected an activity result or a sustained ride report.');
  }
  const startup = report.startupAtFailure;
  const profile = report.profile;
  let worstStall = null;
  for (const frame of Array.isArray(profile?.slowFrames) ? profile.slowFrames : []) {
    if (Number.isFinite(frame?.frameMs) && frame.frameMs > (worstStall?.frameMs ?? 250)) {
      worstStall = {frameMs: frame.frameMs, place: frame.place ?? null, x: frame.x ?? null, z: frame.z ?? null};
    }
  }
  return {
    type: 'ride', device: report.device, source: report.sourceHead ?? null, passed: report.passed,
    viewport: report.viewport, backend: report.renderBackend, renderer: report.probeRenderer ?? report.actualGpu ?? null,
    hardware: report.hardware, mode: report.mode, requestedSeconds: report.requestedSeconds,
    measuredFrameMs: profile?.metrics?.frameMs ?? null, frames: profile?.frames ?? null,
    capturedSeconds: profile?.activeSeconds ?? null, stallsOver250Ms: profile?.over250ms ?? null,
    quality: profile?.settings?.effectiveQuality ?? profile?.settings?.quality ?? null, worstStall,
    gpsPassed: report.gpsRegression?.passed ?? null,
    releasePerformanceVerified: report.releasePerformanceVerified ?? null,
    failures: failures(report.errors ?? [], report.failedRequests ?? [], report.gpsRegression?.errors ?? []),
    startup: startup ? {phase: startup.telemetry?.currentPhase ?? null, message: startup.loading ?? null,
      submittedFrames: startup.telemetry?.submittedFrames ?? null,
      unconfirmedPrograms: startup.links?.pending ?? null, fence: warmupFence(report.errors)} : null,
  };
}

export async function readEvidence(path) {
  const bytes = await readFile(path);
  return {path, sha256: createHash('sha256').update(bytes).digest('hex'), summary: summarizeReport(JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/, '')))};
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const paths = process.argv.slice(2);
  if (!paths.length) {
    console.error('Usage: node scripts/summarize-ci-evidence.mjs <result.json|report.json> [...]');
    process.exitCode = 2;
  } else {
    const reports = [];
    for (const path of paths) {
      try { reports.push(await readEvidence(path)); }
      catch (error) { console.error(`${path}: ${error.message}`); process.exitCode = 2; }
    }
    console.log(JSON.stringify(reports, null, 2));
  }
}
