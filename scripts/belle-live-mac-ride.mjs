import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const require = createRequire(new URL('../lottominded-ultra.io/games/gothtechnology2/package.json', import.meta.url));
const { chromium, expect: rawExpect } = require('@playwright/test');
const expect = rawExpect.configure({ timeout: 180_000 });

const pages = new URL('https://robjasper2084.github.io/Jungle-Lotto/');
const game = new URL('lottominded-ultra.io/games/gothtechnology2/arcade/belle-isle-explorer/', pages);
const entry = new URL(game);
entry.search = 'profile=manual&locationPerf=1';

const expectedCommit = process.env.BELLE_LIVE_COMMIT;
const viewport = { width: 1440, height: 900 };
const requestedSeconds = 90;
const output = 'output/belle-live-mac-desktop';
await mkdir(output, { recursive: true });

const result = {
  url: entry.href, expectedCommit, testHead: process.env.GITHUB_SHA,
  platform: process.platform, architecture: process.arch, runId: process.env.GITHUB_RUN_ID,
  device: 'desktop', mode: 'full', quality: 'high', viewport, requestedSeconds,
  passed: false, errors: [], failedRequests: [],
};
let browser;

async function readProductionCommit(phase) {
  const url = new URL('pages-artifact-manifest.json', pages);
  url.searchParams.set('check', [process.env.GITHUB_RUN_ID, process.env.GITHUB_RUN_ATTEMPT, phase].join('-'));
  const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(30_000) });
  assert(response.ok, 'Public release manifest returned HTTP ' + response.status);
  const manifest = await response.json();
  assert.equal(manifest.commit, manifest.belleGame?.commit, 'Public release and game list different commits');
  assert.equal(manifest.belleGame.entry, game.pathname.slice(pages.pathname.length) + 'index.html');
  return manifest.commit;
}

async function openSettings(page) {
  if (!await page.locator('#ride-menu').isVisible()) await page.locator('#tools-toggle').click();
  await page.locator('#settings-open').click();
  await expect(page.locator('#settings')).toBeVisible();
}

try {
  assert.equal(process.platform, 'darwin', 'The ride requires a macOS runner');
  assert.match(expectedCommit, /^[a-f0-9]{40}$/);
  result.publicCommitBefore = await readProductionCommit('before');
  assert.equal(result.publicCommitBefore, expectedCommit, 'The live build changed before the ride');

  browser = await chromium.launch({
    channel: 'chrome', headless: false, args: ['--enable-gpu', '--use-gl=angle', '--use-angle=metal'],
  });
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1, reducedMotion: 'reduce' });
  page.setDefaultTimeout(180_000);
  await page.bringToFront();
  page.on('pageerror', error => result.errors.push(String(error)));
  page.on('console', message => {
    if (message.type() === 'error') result.errors.push(message.text());
  });
  page.on('response', response => {
    if (response.status() >= 400) result.errors.push('HTTP ' + response.status() + ' ' + response.url());
  });
  page.on('requestfailed', request => {
    result.failedRequests.push(request.failure()?.errorText + ' ' + request.url());
  });

  await page.addInitScript(() => {
    localStorage.setItem('belle-graphics-v1', JSON.stringify({ quality: 'high', cap: 60, antiAliasing: 'automatic' }));
    const input = window.__liveRideInput = { armed: false, keydowns: 0, keyups: 0, repeats: 0, blurs: 0, hidden: 0 };
    window.addEventListener('keydown', event => {
      if (!input.armed || !event.isTrusted || event.code !== 'KeyW') return;
      if (!input.keydowns) {
        input.downAt = performance.now();
        input.startedForeground = !document.hidden && document.hasFocus();
      }
      input.keydowns++;
      if (event.repeat) input.repeats++;
    }, true);
    window.addEventListener('blur', () => {
      if (input.armed && input.keydowns && !input.keyups) input.blurs++;
    });
    document.addEventListener('visibilitychange', () => {
      if (input.armed && input.keydowns && !input.keyups && document.hidden) input.hidden++;
    });
    window.addEventListener('keyup', event => {
      if (!input.armed || !event.isTrusted || event.code !== 'KeyW') return;
      input.keyups++;
      input.upAt = performance.now();
      input.endedForeground = !document.hidden && document.hasFocus();
      // The production profiler stops manually in Settings. Opening its normal
      // modal on key release excludes subsequent frames from the sample.
      document.getElementById('settings-open').click();
      input.closedRideWindow = document.getElementById('settings').open;
    }, true);
  });

  const response = await page.goto(entry.href, { waitUntil: 'domcontentloaded' });
  assert(response?.ok(), 'Public game did not load');
  assert.equal(page.url(), entry.href, 'The ride must remain at the public game URL');
  await page.waitForFunction(() => ['ready', 'error'].includes(document.querySelector('#welcome')?.dataset.state));
  await expect(page.locator('#welcome')).toHaveAttribute('data-state', 'ready');
  result.renderer = await page.locator('#game').evaluate(canvas => {
    const gl = canvas.getContext('webgl2');
    if (!gl || gl.isContextLost()) throw new Error('Game WebGL2 is unavailable');
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return String(gl.getParameter(ext?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER));
  });
  assert.match(result.renderer, /Metal/i);
  assert.doesNotMatch(result.renderer, /SwiftShader|llvmpipe|software rasterizer/i);
  console.log('Live build', result.publicCommitBefore, 'using', result.renderer);

  await page.locator('.cinema-ride-picker > summary').click();
  await page.locator('.ride-options label').filter({ hasText: 'One wheel' }).click();
  await page.getByRole('button', { name: 'Use this ride', exact: true }).click();
  await page.locator('#start').click();
  await expect(page.locator('body')).not.toHaveClass(/at-start/);
  await page.locator('#location-perf > summary').click();
  await openSettings(page);
  await expect(page.locator('#quality')).toHaveValue('high');
  await expect(page.locator('#performance-probe-warning')).toHaveCount(0);
  const panel = page.locator('#ride-profile');
  await panel.locator('summary').click();
  await panel.getByRole('button', { name: 'Start 10-minute capture', exact: true }).click();
  await page.locator('[data-close="settings"]').click();
  await page.locator('#game').focus();
  await page.evaluate(() => { window.__liveRideInput.armed = true; });

  let pending = Promise.resolve();
  let inFlight = false;
  let heartbeatError;
  console.log('Starting the 90-second foreground One Wheel ride');
  await page.keyboard.down('w');
  const heartbeat = setInterval(() => {
    if (inFlight) return;
    inFlight = true;
    pending = page.keyboard.down('w').catch(error => { heartbeatError = String(error); })
      .finally(() => { inFlight = false; });
  }, 450);
  try {
    await delay(requestedSeconds * 1000);
  } finally {
    clearInterval(heartbeat);
    await pending;
    await page.keyboard.up('w');
  }
  result.input = await page.evaluate(() => window.__liveRideInput);
  result.input.heartbeatError = heartbeatError ?? null;
  result.input.holdMs = result.input.upAt - result.input.downAt;

  await expect(page.locator('#settings')).toBeVisible();
  if (!await panel.evaluate(node => node.open)) await panel.locator('summary').click();
  await panel.getByRole('button', { name: 'Stop and show report', exact: true }).click();
  const profile = result.profile = JSON.parse(await panel.locator('textarea').inputValue());
  await page.locator('[data-close="settings"]').click();
  await page.screenshot({ path: join(output, 'riding-end.png'), timeout: 180_000 });
  result.publicCommitAfter = await readProductionCommit('after');

  assert.equal(result.publicCommitAfter, expectedCommit, 'The live build changed during the ride');
  for (const provenance of [profile.buildAtStart, profile.build]) {
    assert.equal(provenance?.source, 'GitHub Pages release manifest');
    assert.equal(provenance?.marker?.commit, expectedCommit, 'The browser loaded a different game build');
  }
  assert(result.input.keydowns > 0 && result.input.keyups === 1 && !heartbeatError, 'Trusted W input was interrupted');
  assert(result.input.holdMs >= requestedSeconds * 1000, 'Trusted W was held for less than 90 seconds');
  assert(result.input.startedForeground && result.input.endedForeground && result.input.closedRideWindow);
  assert.equal(result.input.hidden + result.input.blurs + profile.visibilityInterruptions, 0, 'The ride lost focus or visibility');
  assert(profile.activeSeconds >= 89 && profile.frames >= 8 && profile.movingSeconds >= 5 && profile.distanceMetres >= 3, 'The full ride did not produce eligible moving samples');
  assert.equal(profile.settingsAtStart.quality, 'high');
  assert.equal(profile.settings.quality, 'high');
  assert.equal(profile.settingsAtStart.vehicle, 'onewheel');
  assert.equal(profile.settings.vehicle, 'onewheel');
  assert(!profile.settingsAtStart.diagnosticReduction && !profile.settings.diagnosticReduction, 'Reduced-scene mode was active');
  assert.equal(result.errors.length + result.failedRequests.length, 0, 'The browser reported errors or failed requests');

  result.validRide = true;
  const p95 = profile.metrics.frameMs.p95;
  result.passed = Number.isFinite(p95) && p95 < 50 && profile.over250ms === 0;
} catch (error) {
  result.errors.push(String(error.stack ?? error));
} finally {
  await writeFile(join(output, 'report.json'), JSON.stringify(result, null, 2) + '\n');
  await browser?.close();
}

console.log(JSON.stringify({
  passed: result.passed, validRide: result.validRide ?? false, renderer: result.renderer,
  holdMs: result.input?.holdMs, activeSeconds: result.profile?.activeSeconds,
  frames: result.profile?.frames, p95: result.profile?.metrics?.frameMs?.p95,
  over250ms: result.profile?.over250ms, longestFrameMs: result.profile?.maxFrameMs,
  places: result.profile?.places, errors: result.errors.slice(0, 5),
  failedRequests: result.failedRequests.slice(0, 5),
}));
if (!result.passed) process.exitCode = 1;
