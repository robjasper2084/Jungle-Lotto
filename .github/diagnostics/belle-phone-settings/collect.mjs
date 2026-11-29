import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdir, readFile, readdir, writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {relative, resolve} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {pathToFileURL} from 'node:url';

const [applicationPath, mode, evidencePath] = process.argv.slice(2);
assert.ok(applicationPath && evidencePath && ['default', 'staged'].includes(mode));
assert.equal(process.platform, 'darwin', 'Native Metal and the owned GPU sampler require macOS');
const source = {head: 'bee9bea2756994a3719d0e6969356f0b8ee793c8', tree: 'b0762d2e8fd1d97e8657c82fce8bf3582d44414a'};
const game = resolve(applicationPath, 'lottominded-ultra.io/games/gothtechnology2/belle-isle-source/game');
const out = resolve(evidencePath);
const dist = resolve(game, 'dist');
const require = createRequire(resolve(game, '../../package.json'));
const {chromium, expect: baseExpect} = require('@playwright/test');
const expect = baseExpect.configure({timeout: 90_000});
const helper = name => import(pathToFileURL(resolve(game, 'scripts', name)).href);
const {installSettingsTrace, installSettingsPageEvidence, settingsCausalPassed} = await helper('staged-landmark-settings-trace.mjs');
const {SETTINGS_TRACE_LIMITS: limits} = await helper('staged-landmark-settings-trace-contract.mjs');
const {assertSourceAssets, assertGeneratedTimingChange} = await helper('staged-landmark-comparison-contract.mjs');
const {selectNativeByLabel} = await helper('native-select-typeahead.mjs');
const {installLandmarkComparisonObserver} = await helper('landmark-comparison-observer.mjs');
const {createCoopStaticServer} = await helper('coop-static-server.mjs');
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const git = (...args) => execFileSync('git', args, {cwd: game, encoding: 'utf8'}).trim();
const report = {workload: 'independent-phone-settings-dwell', source, layout: 'phone', mode,
  harness: process.env.GITHUB_SHA, run: process.env.GITHUB_RUN_ID, attempt: process.env.GITHUB_RUN_ATTEMPT,
  diagnosticOnly: true, releaseAcceptance: false, passed: false, errors: [], nativeSelections: []};

function checkCheckout() {
  assert.equal(git('rev-parse', 'HEAD'), source.head);
  assert.equal(git('rev-parse', 'HEAD^{tree}'), source.tree);
  assert.equal(git('status', '--porcelain', '--untracked-files=no'), '');
}

async function collectBundles(dir) {
  const bundles = [];
  for (const entry of await readdir(dir, {withFileTypes: true})) {
    const file = resolve(dir, entry.name);
    if (entry.isDirectory()) bundles.push(...await collectBundles(file));
    else if (/\.(js|css)$/.test(entry.name)) {
      const bytes = await readFile(file);
      bundles.push({file: relative(dist, file), bytes: bytes.length, sha256: sha256(bytes)});
    }
  }
  return bundles;
}

async function buildGame() {
  checkCheckout();
  const flag = mode === 'staged' ? '1' : '0';
  const timingFile = resolve(game, '../research/street-detail-stats.json');
  const before = await readFile(timingFile);
  try {
    execFileSync('npm', ['run', 'build'], {cwd: game, stdio: 'inherit', timeout: 25 * 60_000,
      env: {...process.env, VITE_STAGED_BELLE_ARCHITECTURE: flag}});
  } finally {
    const after = await readFile(timingFile);
    assertGeneratedTimingChange(before, after);
    if (!before.equals(after)) await writeFile(timingFile, before);
  }
  checkCheckout();
  const assetDir = 'belle/staged-architecture';
  const manifest = JSON.parse(await readFile(resolve(game, 'public', assetDir, 'manifest.json')));
  const assets = manifest.models.flatMap(model => model.lods.map(lod => ({
    site: model.placement.gameMapId || model.placement.gameRoadId, lod: lod.lod, file: lod.file, bytes: lod.bytes, sha256: lod.sha256
  }))).sort((a, b) => a.file.localeCompare(b.file));
  assertSourceAssets(assets);
  const builtStagedAssets = [];
  for (const asset of assets) {
    const original = await readFile(resolve(game, 'public', assetDir, asset.file));
    assert.equal(sha256(original), asset.sha256);
    assert.equal(original.length, asset.bytes);
    const file = resolve(dist, assetDir, asset.file);
    if (mode === 'staged') {
      assert.ok((await readFile(file)).equals(original));
      builtStagedAssets.push(asset);
    } else await assert.rejects(readFile(file), {code: 'ENOENT'});
  }
  const stagedManifest = resolve(dist, assetDir, 'manifest.json');
  if (mode === 'staged') assert.deepEqual(JSON.parse(await readFile(stagedManifest)), manifest);
  else await assert.rejects(readFile(stagedManifest), {code: 'ENOENT'});
  return {sourceSha: source.head, sourceTree: source.tree, flag, mode, sourceAssets: assets,
    builtStagedAssets, stagedManifestPresent: mode === 'staged', compiled: await collectBundles(dist)};
}

// The pinned collector publishes this receipt after draining the trace and
// analyzing the sample. Keep the foreground game alive throughout its own bounds.
async function waitForCollector(deadline) {
  const file = resolve(out, 'settings-causal/receipt.json');
  for (;;) {
    let receipt;
    try { receipt = JSON.parse(await readFile(file, 'utf8')); }
    catch (error) { if (error.code !== 'ENOENT' && !(error instanceof SyntaxError)) throw error; }
    if (receipt?.stop?.completionSettledHostMs) return;
    const remaining = deadline - performance.now();
    if (remaining <= 0) throw Error('Independent settings collector did not settle within its observation and drain budgets');
    await delay(Math.min(250, remaining));
  }
}

await mkdir(out, {recursive: true});
let browser, server, trace, page, collectorDeadline;
try {
  const build = await buildGame();
  await writeFile(resolve(out, 'build.json'), JSON.stringify(build, null, 2));
  server = createCoopStaticServer(dist);
  await new Promise((yes, no) => { server.once('error', no); server.listen(0, '127.0.0.1', yes); });
  browser = await chromium.launch({channel: 'chrome', headless: false, args: ['--use-angle=metal']});
  const context = await browser.newContext({viewport: {width: 390, height: 844}, deviceScaleFactor: 1,
    isMobile: true, hasTouch: true, reducedMotion: 'reduce', serviceWorkers: 'block'});
  await context.addInitScript(installLandmarkComparisonObserver, {historyLimit: 8});
  await context.addInitScript(installSettingsPageEvidence, {enabled: true});
  await context.addInitScript(() => {
    const losses = [];
    Object.defineProperty(window, '__belleDwellLosses', {value: () => losses.slice()});
    document.addEventListener('webglcontextlost', e => {
      if (e.isTrusted && e.target?.id === 'game') losses.push({type: e.type, atMs: performance.now()});
    }, true);
  });
  page = await context.newPage();
  page.setDefaultTimeout(90_000);
  page.on('pageerror', e => report.errors.push(String(e)));
  page.on('console', message => { if (message.type() === 'error') report.errors.push(message.text()); });
  page.on('requestfailed', r => report.errors.push(r.url() + ' ' + r.failure()?.errorText));
  page.on('response', r => { if (r.status() >= 400) report.errors.push(r.status() + ' ' + r.url()); });
  const client = await context.newCDPSession(page);
  trace = installSettingsTrace({browser, context, page, client, game, out, mode, source, build});
  await page.goto('http://127.0.0.1:' + server.address().port + '/?profile=1', {waitUntil: 'domcontentloaded'});
  await page.bringToFront();
  await expect(page.locator('#welcome')).toHaveAttribute('data-state', 'ready', {timeout: 180_000});
  const motion = page.locator('#startup-motion');
  if (await motion.getAttribute('aria-pressed') !== 'true') await motion.click();
  await page.locator('.cinema-ride-picker > summary').click();
  await page.locator('.ride-options label').filter({hasText: 'One wheel'}).click();
  await page.getByRole('button', {name: 'Use this ride', exact: true}).click();
  await page.locator('#start').click();
  await expect(page.locator('body')).not.toHaveClass(/at-start/, {timeout: 90_000});
  await page.waitForFunction(() => window.__landmarkComparisonObserver?.canArm(), null, {polling: 100, timeout: 90_000});
  report.renderer = await page.locator('#game').evaluate(canvas => {
    const gl = canvas.getContext('webgl2');
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    return gl.getParameter(info?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER);
  });
  assert.match(report.renderer, /Metal/i);
  assert.equal(await trace.armBeforeConfigure(), true, 'The owned sample failed to arm');
  collectorDeadline = performance.now() + limits.observationMs + limits.traceCompletionMs + 2_000;
  if (!await page.locator('#settings-open').isVisible()) await page.locator('#tools-toggle').click();
  await page.locator('#settings-open').click();
  const cycle = page.locator('#sky-cycle');
  if (await cycle.isChecked()) await cycle.uncheck();
  for (const [selector, value] of [['#sky-preset','12'], ['#sky-clouds','clear'], ['#quality','smooth'], ['#fps','30']]) {
    report.nativeSelections.push(await selectNativeByLabel(page, expect, selector, value));
  }
  await page.locator('[data-close="settings"]').click();
  await page.locator('#game').focus();
  await expect(page.locator('#profile')).toHaveAttribute('data-quality', 'smooth');
  await expect(page.locator('#profile')).toHaveAttribute('data-effective-quality', 'smooth');
  checkCheckout();
  report.passed = report.errors.length === 0;
} catch (error) {
  report.errors.push(String(error.stack || error));
} finally {
  if (collectorDeadline !== undefined) {
    try { await waitForCollector(collectorDeadline); }
    catch (error) { report.errors.push(String(error.stack || error)); }
  }
  try {
    const lifecycle = page && !page.isClosed() ? await page.evaluate(() => window.__belleDwellLosses()) : [];
    report.endStateDiagnostic = {browser: {liveness: {lifecycle}}};
  } catch (error) { report.errors.push(String(error)); }
  report.passed &&= report.errors.length === 0;
  report.phase = 'independent-workload-end';
  try { report.settingsCausalDiagnostic = trace?.snapshotAndStop(report); }
  finally {
    try { await browser?.close(); } catch (error) { report.errors.push(String(error)); }
    if (server?.listening) {
      server.closeAllConnections();
      await new Promise(yes => server.close(yes));
    }
    report.sampleComplete = settingsCausalPassed(report);
    await writeFile(resolve(out, 'diagnostic.json'), JSON.stringify(report, null, 2));
    if (!report.passed || !report.sampleComplete || report.errors.length) process.exitCode = 1;
  }
}
