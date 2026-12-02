import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdir, writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

const [repository, revision] = process.argv.slice(2);
assert.match(revision, /^[0-9a-f]{40}$/);
const site = 'https://robjasper2084.github.io/Jungle-Lotto/';
const output = resolve('public-bridge-ride');
const require = createRequire(resolve(repository, 'lottominded-ultra.io/games/gothtechnology2/package.json'));
const {chromium, expect: rawExpect} = require('@playwright/test');
const expect = rawExpect.configure({timeout: 120000});
const {verifyBelleRelease} = await import(pathToFileURL(resolve(repository, 'scripts/belle-release-pages.mjs')));
const report = {revision, passed: false, errors: [], input: {}, profile: null};
await mkdir(output, {recursive: true});
let browser;

try {
  const release = await verifyBelleRelease(site, revision);
  report.release = {commit: release.commit, game: release.game, verifiedFiles: release.verifiedFiles.length};
  const fileHashes = new Map(release.verifiedFiles.map(file => [new URL(file.path, site).pathname, file.sha256]));
  const checkedFiles = new Set();
  const checks = [];
  browser = await chromium.launch({
    channel: 'chrome', headless: false,
    args: ['--enable-gpu', '--use-gl=angle', '--use-angle=metal'],
  });
  const page = await browser.newPage({viewport: {width: 1440, height: 900}, deviceScaleFactor: 1, reducedMotion: 'reduce'});
  page.setDefaultTimeout(120000);
  await page.bringToFront();
  page.on('pageerror', error => report.errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error') report.errors.push(message.text());
  });
  page.on('requestfailed', request => report.errors.push(request.failure()?.errorText + ' ' + request.url()));
  page.on('response', response => {
    if (response.status() >= 400) report.errors.push('HTTP ' + response.status() + ' ' + response.url());
    const url = new URL(response.url());
    const expected = url.origin === new URL(site).origin && fileHashes.get(url.pathname);
    if (expected) checks.push(response.body().then(body => {
      assert.equal(createHash('sha256').update(body).digest('hex'), expected, url.pathname);
      checkedFiles.add(url.pathname);
    }).catch(error => report.errors.push(String(error))));
  });
  await page.addInitScript(() => {
    localStorage.setItem('belle-graphics-v1', JSON.stringify({quality: 'high', cap: 60, antiAliasing: 'automatic'}));
    const input = window.belleBridgeTestInput = {downs: 0, ups: 0};
    addEventListener('keydown', event => { if (event.isTrusted && event.code === 'KeyW') input.downs++; }, true);
    addEventListener('keyup', event => { if (event.isTrusted && event.code === 'KeyW') input.ups++; }, true);
  });
  const url = new URL(release.game);
  url.searchParams.set('profile', '1');
  url.searchParams.set('verify', revision);
  await page.goto(url.href);
  await expect(page.locator('#welcome')).toHaveAttribute('data-state', 'ready');
  const graphics = await page.locator('#game').evaluate(canvas => {
    const gl = canvas.getContext('webgl2');
    const info = gl?.getExtension('WEBGL_debug_renderer_info');
    return {
      renderer: info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : '',
      drawingBuffer: gl ? [gl.drawingBufferWidth, gl.drawingBufferHeight] : [],
    };
  });
  report.renderer = graphics.renderer;
  report.drawingBuffer = graphics.drawingBuffer;
  assert.match(report.renderer, /Metal/i);
  assert.doesNotMatch(report.renderer, /SwiftShader|llvmpipe|software rasterizer/i);
  assert.deepEqual(report.drawingBuffer, [1440, 900]);
  await page.locator('.cinema-ride-picker > summary').click();
  await page.locator('.ride-options label').filter({hasText: 'One wheel'}).click();
  await page.getByRole('button', {name: 'Use this ride', exact: true}).click();
  await page.locator('#start').click();
  await expect(page.locator('body')).not.toHaveClass(/at-start/);
  const settings = async () => {
    if (!await page.locator('#ride-menu').isVisible()) await page.locator('#tools-toggle').click();
    await page.locator('#settings-open').click();
    await expect(page.locator('#quality')).toHaveValue('high');
  };
  await settings();
  const profile = page.locator('#ride-profile');
  await profile.locator('summary').click();
  await profile.getByRole('button', {name: 'Start 10-minute capture', exact: true}).click();
  await page.locator('[data-close="settings"]').click();
  await page.locator('#game').focus();
  await page.keyboard.down('w');
  let pending = null;
  const heartbeat = setInterval(() => {
    if (!pending) pending = page.keyboard.down('w').catch(error => report.errors.push(String(error))).finally(() => { pending = null; });
  }, 450);
  try {
    await new Promise(done => setTimeout(done, 90000));
  } finally {
    clearInterval(heartbeat);
    await pending;
    await page.keyboard.up('w');
  }
  report.input = await page.evaluate(() => window.belleBridgeTestInput);
  await settings();
  if (!await profile.evaluate(panel => panel.open)) await profile.locator('summary').click();
  await profile.getByRole('button', {name: 'Stop and show report', exact: true}).click();
  const stats = report.profile = JSON.parse(await profile.locator('textarea').inputValue());
  await page.locator('[data-close="settings"]').click();
  await page.screenshot({path: resolve(output, 'ride-end.png')});
  await Promise.all(checks);
  report.checkedBrowserFiles = [...checkedFiles];
  assert.ok(checkedFiles.has(new URL(release.game).pathname), 'Browser HTML was not verified');
  assert.ok([...checkedFiles].some(path => /\/assets\/index-[^/]+\.js$/.test(path)), 'Browser game bundle was not verified');
  assert.deepEqual(stats.viewport, [1440, 900, 1]);
  for (const settings of [stats.settingsAtStart, stats.settings]) {
    assert.equal(settings.quality, 'high');
    assert.equal(settings.effectiveQuality, 'high');
    assert.equal(settings.pixelRatio, 1);
    assert.equal(settings.adaptiveScale, 1);
    assert.equal(settings.diagnosticReduction, false);
  }
  assert.ok(report.input.downs > 0 && report.input.ups > 0, 'Trusted W input was not detected');
  assert.ok(stats.activeSeconds >= 88, 'The requested foreground ride did not run for 90 seconds');
  assert.ok(stats.places.some(place => /MacArthur Bridge island landing/i.test(place)), 'The rider did not reach the island landing');
  assert.deepEqual(report.errors, []);
  assert.ok(stats.metrics.frameMs.p95 <= 50 && stats.over250ms === 0, 'The ride missed the 50 ms p95 or zero-stall limit');
  report.passed = true;
} catch (error) {
  report.errors.push(String(error.stack || error));
} finally {
  await browser?.close().catch(() => {});
  await writeFile(resolve(output, 'report.json'), JSON.stringify(report, null, 2) + '\n');
}
console.log(JSON.stringify({
  passed: report.passed, revision, renderer: report.renderer,
  seconds: report.profile?.activeSeconds, distance: report.profile?.distanceMetres,
  p95Ms: report.profile?.metrics?.frameMs.p95, stallsOver250Ms: report.profile?.over250ms,
  errors: report.errors.slice(0, 8),
}));
if (!report.passed) process.exitCode = 1;
