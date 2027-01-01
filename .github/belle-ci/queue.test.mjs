import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { matcher, route, changed, select, decision } from './plan.mjs'
import { fingerprint, sameRun, priorTypecheck } from './source-checks.mjs'
import paths from './paths.json' with { type: 'json' }

const game = 'lottominded-ultra.io/games/gothtechnology2/belle-isle-source/game/'
const workflow = file => readFileSync(new URL('../workflows/' + file, import.meta.url), 'utf8')
const caller = workflow('belle-detroit-river.yml')
const all = Object.keys(paths)
const fileOf = id => (id === 'gds-real-capture' ? '' : 'belle-') + id + '.yml'
const block = id => caller.split('\n  ' + id + ':\n')[1]?.split(/\n  [a-z][\w-]+:\n/)[0]

test('warmup verifies the head once before building all three diagnostic revisions', () => {
  const file = workflow('belle-warmup-diagnostic.yml')
  const [guard, builds] = file.split('\n  build:\n')
  assert.match(guard, /\n  guards:\n/)
  for (const command of ['--check scripts/warmup-diagnostic-probe.js', '--check scripts/warmup-diagnostic-runner.mjs', '--test scripts/warmup-diagnostic.test.mjs']) {
    assert.ok(guard.includes('node ' + command))
    assert.equal(file.split('node ' + command).length, 2)
  }
  assert.match(builds, /^    needs: guards\n/)
  assert.ok(builds.includes('revision: [baseline, candidate, staged-hover]'))
  assert.ok(builds.includes('Verify the unmodified source and focused original preparation contracts'))
  assert.ok(builds.includes('Apply guarded observations only in the diagnostic copy'))
})

test('only the warmup guard narrows checkout before the three diagnostic builds', () => {
  const [guard, builds] = workflow('belle-warmup-diagnostic.yml').split('\n  build:\n')
  assert.match(guard, /sparse-checkout-cone-mode: false/)
  const checkout = guard.split('sparse-checkout: |\n')[1].split('\n      - uses:')[0]
  const files = checkout.trim().split(/\n\s*/)
  assert.deepEqual(files, [
    'package.json', 'scripts/warmup-diagnostic*', 'src/belle/rideShadowWarmup.ts',
    'src/belle/main.ts', 'src/belle/landmarkPrograms.ts', 'src/belle/startupWork.ts',
    'src/belle/detroitAssets.ts'
  ].map(path => '/' + game + path))
  assert.doesNotMatch(builds.split('\n  native:\n')[0], /sparse-checkout/)
})

test('co-op shares only successful default checks and keeps both suites per device', () => {
  const file = fileOf('coop')
  assert.deepEqual(route([{ filename: '.github/workflows/' + file }]), ['coop'])
  assert.ok(block('default-source').includes("'|coop|'"))
  const job = block('coop')
  assert.match(job, /needs: \[plan, native-desktop, default-source\]/)
  assert.match(job, /source_proof: .*needs\.default-source\.result == 'success' && needs\.default-source\.outputs\.proof \|\| ''/)
  const review = workflow(file)
  assert.match(review, /source_proof:\s+type: string\s+default: ''/)
  assert.match(review, /SOURCE_PROOF: .*inputs\.source_proof/)
  assert.match(review, /fail-fast: false\s+matrix:\s+device: \[desktop, phone\]/)
  assert.match(review, /npm ci[^]*assetBridge\.mjs[^]*match "\$SOURCE_PROOF"[^]*\n        run: npm run build/)
  for (const suite of ['euc', 'hover']) {
    assert.ok(review.split('\n').some(line => line.trim().startsWith('BELLE_COOP_SUITE=' + suite + ' ') &&
      line.endsWith('scripts/coop-browser-smoke.mjs')))
  }
  assert.match(review, /if: always\(\)\s+with:\s+name: belle-coop-gameplay-/)
})

// Run the actual co-op shell block with stand-ins for the proof command and
// expensive suite. Exercise the same error handling as a hosted run step.
if (process.platform === 'linux') test('co-op fallback runs both checks and propagates failures', () => {
  const review = workflow(fileOf('coop'))
  const script = review.split('SOURCE_PROOF:')[1].split('run: |\n')[1].split('\n      - name:')[0]
  const commands = [
    'node() { [[ "$2" == match && "$3" == valid ]]; }',
    'npm() { echo "$*"; if [[ "$*" == "$FAIL" ]]; then return 42; fi; }',
    script
  ].join('\n')
  for (const [proof, fail, calls] of [
    ['valid', '', ''], ['', '', 'run check\ntest'], ['stale', '', 'run check\ntest'],
    ['', 'run check', 'run check'], ['', 'test', 'run check\ntest']
  ]) {
    const result = spawnSync('bash', ['-e'], {
      input: commands, encoding: 'utf8', env: { ...process.env, SOURCE_PROOF: proof, FAIL: fail }
    })
    assert.equal(result.status, fail ? 42 : 0, result.stderr)
    assert.equal(result.stdout.trim(), calls)
  }
})

test('CI branch validation cannot start a render, and every shared check has a local fallback', () => {
  const planner = workflow('belle-ci-plan.yml')
  assert.match(planner, /runs-on: ubuntu-latest/)
  assert.doesNotMatch(planner, /macos-|uses: \.\/\.github\/workflows\//)
  assert.match(block('plan'), /uses: \.\/\.github\/workflows\/belle-ci-plan.yml/)
  let guarded = 0
  for (const file of [...all.map(fileOf), 'belle-ci-plan.yml']) {
    for (const match of workflow(file).matchAll(/^        run: (?:\|\n((?:          .*\n)+)|(.+)$)/gm)) {
      const script = match[1] || match[2]
      if (!script.includes('.github/belle-ci/')) continue
      if (script.includes('match "$SOURCE_PROOF"')) {
        assert.match(script, /if ! node "[^"]+" match "\$SOURCE_PROOF"; then\s+npm run check\s+(?:npm test\s+)?fi\b/)
        guarded++
      }
      if (process.platform === 'linux') execFileSync('bash', ['-n'], { input: script })
    }
  }
  assert.equal(guarded, 11)
})

test('exactly one PR entry for each original filter and one protected Mac ride', () => {
  const triggers = [...caller.split('  workflow_dispatch:')[0].matchAll(/- '([^']+)'/g)].map(m => matcher(m[1]))
  assert.ok(all.length > 30)
  assert.equal((caller.match(/runs-on: macos-15/g) || []).length, 1)
  const primary = block('native-desktop')
  assert.ok(primary.includes("!cancelled() && needs.build.result == 'success'"))
  assert.ok(block('build').includes("!cancelled() && needs.plan.outputs.metal != 'false'"))
  for (const value of ['needs: build','runs-on: macos-15','timeout-minutes: 35','timeout-minutes: 28',
    "BELLE_PROFILE_SECONDS: '90'", 'BELLE_PROFILE_DEVICE: desktop','BELLE_PROFILE_MODE: full',
    'c722b5810a7693e5ece72ed00b4401e7cde7267a', 'if: always()', 'name: detroit-river-native-desktop']) {
    assert.ok(primary.includes(value), value)
  }
  assert.doesNotMatch(primary, /continue-on-error|source_proof/)
  for (const [id, rules] of Object.entries(paths)) {
    for (const pattern of rules) {
      const sample = pattern.replaceAll('**','a/b').replaceAll('*','fixture')
      assert.ok(triggers.some(r => r.test(sample)), pattern + ' missing from caller')
      assert.ok(route([{ filename: sample }]).includes(id))
    }
    if (id === 'detroit-river') continue
    const job = block(id)
    assert.match(job, /needs: \[plan, native-desktop[,\]]/, id)
    assert.ok(job.includes('!cancelled()') && job.includes("github.event_name == 'pull_request'"))
    assert.ok(job.includes("needs.plan.result != 'success'") && job.includes("'|" + id + "|'"))
    assert.doesNotMatch(job, /needs\.native-desktop\.result|continue-on-error|\bsuccess\(\)/)
    assert.ok(job.includes('uses: ./.github/workflows/' + fileOf(id)))
    const called = workflow(fileOf(id))
    assert.match(called, /^  workflow_call:/m)
    assert.doesNotMatch(called, /^  pull_request:/m)
    if (called.includes('inputs.source_proof')) {
      assert.ok(job.includes('default-source') && block('default-source').includes("'|" + id + "|'"))
      assert.match(called, /if ! node .* match "\$SOURCE_PROOF"; then\s+npm run check\s+npm test\s+fi/)
    }
  }
})

test('match slashes, hidden files, deleted paths and both sides of a rename', () => {
  assert.equal(matcher('src/water*.ts').test('src/water/other.ts'), false)
  assert.equal(matcher('src/**').test('src/a/.asset'), true)
  assert.equal(matcher('file.ts').test('fileXts'), false)
  assert.throws(() => matcher('!src/**'))
  const lanes = route([{ filename: 'README.md', previous_filename: game + 'src/belle/main.ts' },
    { filename: game + 'src/belle/water.ts', status: 'removed' }])
  assert.equal(new Set(lanes).size, lanes.length)
  for (const id of ['detroit-river','staged-architecture-native','sustained-profile',
    'warmup-diagnostic','gds-real-capture','environment-gallery','jefferson-gallery']) assert.ok(lanes.includes(id))
  assert.equal(decision(lanes).metal, true)
  assert.equal(decision(route([{ filename: game + 'src/belle/other.ts' }])).metal, true)
  assert.equal(decision(['gds-real-capture']).metal, false)
  assert.equal(decision([]).metal, false)
  assert.equal(decision(route([{ filename: '.github/belle-ci/plan.mjs' }])).metal, true)
})

test('pagination beyond 300 files, stale revisions, unavailable API and incomplete data', async () => {
  const pr = { number: 466, changed_files: 301, head: {sha: 'a'}, base: {sha: 'b'} }
  const files = Array.from({ length: 300 }, (_, i) => ({ filename: 'docs/' + i }))
  files.push({ filename: game + 'src/belle/main.ts' })
  const get = async path => {
    if (path === 'pulls/466') return pr
    const page = Number(path.split('=').at(-1))
    return files.slice((page-1)*100, page*100)
  }
  const expected = route(files)
  assert.notDeepEqual(expected, all)
  assert.deepEqual(await select(pr,get), expected)
  for (const bad of [
    async () => { throw Error('offline') }, async () => [],
    async p => p === 'pulls/466' ? {...pr, head:{sha:'new'}} : get(p),
    async p => p === 'pulls/466' ? {...pr, base:{sha:'new'}} : get(p),
    async p => p.endsWith('page=4') ? [files[0]] : get(p)
  ]) assert.deepEqual(await select(pr,bad,()=>{}), all)
  assert.deepEqual(await select({...pr, changed_files: 3001},get,()=>{}), all)
})

test('large PRs have at most three page lookups at once and recheck the revision last', async () => {
  const pr = { number: 474, changed_files: 3000, head: {sha: 'a'}, base: {sha: 'b'} }
  const files = Array.from({ length: pr.changed_files }, (_, i) => ({ filename: 'docs/' + i }))
  const seen = [], finished = []
  let pending = 0, peak = 0, checks = 0
  const get = async path => {
    if (path === 'pulls/474') {
      assert.equal(pending, 0)
      assert.equal(finished.length, 30)
      checks++
      return pr
    }
    const page = Number(path.split('=').at(-1))
    seen.push(page)
    peak = Math.max(peak, ++pending)
    // Complete siblings out of order without relying on wall-clock timing.
    if (page % 3 === 1) await new Promise(resolve => setImmediate(resolve))
    else await Promise.resolve()
    pending--
    finished.push(page)
    return files.slice((page-1)*100, page*100)
  }
  assert.deepEqual(await changed(pr, get), files)
  assert.deepEqual(seen, Array.from({length:30}, (_, i) => i+1))
  assert.equal(peak, 3)
  assert.equal(checks, 1)
})

test('a truncated page cannot be hidden by a later oversized page', async () => {
  const pr = { number: 474, changed_files: 101, head: {sha: 'a'}, base: {sha: 'b'} }
  const files = Array.from({ length: 101 }, (_, i) => ({ filename: 'docs/' + i }))
  const get = async path => path === 'pulls/474' ? pr :
    path.endsWith('page=1') ? files.slice(0,99) : files.slice(99)
  assert.deepEqual(await select(pr, get, () => {}), all)
})

const tree = '1'.repeat(40)
const sha = '2'.repeat(40)
const env = {RUNNER_OS:'Linux',RUNNER_ARCH:'X64',ImageOS:'ubuntu24',ImageVersion:'1',CI:'true'}
const input = {tree,lock:'lock',install:'install',node:'24',npm:'11',env}
const key = fingerprint(input)

test('source, lock, dependency install, feature, runtime, image, OS and run mismatch force a local check', () => {
  const proof = '123.' + sha + '.' + key
  assert.ok(key && sameRun(proof,{key,sha},'123'))
  assert.equal(sameRun(proof,{key,sha},'124'),false)
  assert.equal(sameRun(proof,{key,sha:tree},'123'),false)
  assert.equal(sameRun('',{key:'',sha},'123'),false)
  for (const next of [{tree:sha},{lock:'other'},{install:'other'},{node:'22'},{npm:'10'},
    ...[{ImageOS:'different'},{ImageVersion:''},{ImageVersion:'2'},{RUNNER_OS:'macOS'},
      {RUNNER_ARCH:'ARM64'},{BELLE_PAGES_DISTRICT_ASSETS:'1'},{VITE_BELLE_RIVER_REALISM:'1'},
      {NODE_OPTIONS:'--jitless'}].map(change=>({env:{...env,...change}}))]) {
    const actual = {sha,key:fingerprint({...input,...next})}
    assert.equal(sameRun(proof,actual,'123'),false)
  }
})

test('only real successful TypeScript steps from matching same-repository PR builds can be reused', async () => {
  const event = {number: 466,repository:{id:1},pull_request:{head:{repo:{id:1}},base:{sha:'base'}}}
  const step = {name:'TypeScript ' + key, conclusion:'success'}
  const job = {id:2, run_id:1, head_sha:sha, name:'Default source checks',
    labels:['ubuntu-latest'],conclusion:'success',steps:[step]}
  const run = {id:1,event:'pull_request',conclusion:'success',status:'completed',run_attempt:1,
    path:'.github/workflows/belle-detroit-river.yml',head_repository:{id:1},head_sha:sha,
    head_commit:{id:sha,tree_id:tree},pull_requests:[{number:470,head:{sha},base:{sha:'base'}}]}
  const lookup = (patch={}, jobPatch={}, eventPatch={}) => priorTypecheck({
    event:{...event,...eventPatch},tree,key,runId:'3',get:async p => p.includes('/jobs?')
      ? {jobs:[{...job,...jobPatch}]} : {workflow_runs:[{...run,...patch}]}
  })
  assert.deepEqual(await lookup(),{pr:470,run:1,job:2})
  for (const bad of [{path:'other'},{run_attempt:2},{head_repository:{id:7}},{event:'push'},
    {status:'queued'},{conclusion:'failure'},{head_commit:{id:sha,tree_id:sha}},
    {pull_requests:[]},{pull_requests:[{number:470,head:{sha},base:{sha:'new'}}]}]) assert.equal(await lookup(bad),undefined)
  for (const bad of [{labels:['macos-15']},{name:'native-desktop'},{steps:[]},{run_id:2},
    {steps:[{...step,conclusion:'skipped'}]},{steps:[{...step,name:'TypeScript other'}]},
    {conclusion:'cancelled'}]) assert.equal(await lookup({},bad),undefined)
  assert.equal(await lookup({},{},{number:470}),undefined)
})
