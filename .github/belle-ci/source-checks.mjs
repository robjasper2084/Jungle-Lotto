import { appendFileSync, readFileSync } from 'node:fs'
import { execFileSync, execSync } from 'node:child_process'
import { createHash } from 'node:crypto'

const digest = data => createHash('sha256').update(data).digest('hex')
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim()
const hex = /^[0-9a-f]{40}$/

// The fingerprint identifies a clean checkout, install, toolchain and feature
// flags. Only the explicitly grouped CPU checks below can share this proof.
export function fingerprint({ tree, lock, install, node, npm, env }) {
  const machine = [env.RUNNER_OS, env.RUNNER_ARCH, env.ImageOS, env.ImageVersion]
  if (!hex.test(tree) || ![...machine, lock, install, node, npm].every(Boolean)) return ''
  const flags = Object.entries(env).filter(([k]) =>
    /^(VITE_|BELLE_|NODE_OPTIONS$|NODE_ENV$|CI$|TS_NODE_|npm_config_)/i.test(k)).sort()
  return digest(JSON.stringify({ tree, lock, install, node, npm, machine, flags }))
}

function identify() {
  git('diff', '--quiet', 'HEAD', '--')
  const tree = git('rev-parse', 'HEAD^{tree}')
  const key = fingerprint({
    tree, env: process.env, node: process.version,
    npm: execSync('npm --version', { encoding: 'utf8' }).trim(),
    lock: digest(readFileSync('package-lock.json')),
    install: digest(readFileSync('node_modules/.package-lock.json'))
  })
  return { tree, key, sha: git('rev-parse', 'HEAD') }
}

// Never accept a PR's artifacts or a cached performance measurement. For
// type checking only, require the GitHub record of a real successful tsc
// step on identical source, CI code, dependencies, flags and hosted image.
export async function priorTypecheck({ event, tree, key, runId, get }) {
  if (!key || !hex.test(tree) || event.pull_request.head.repo?.id !== event.repository.id) return
  const path = '.github/workflows/belle-detroit-river.yml'
  const rows = await get('actions/workflows/belle-detroit-river.yml/runs?event=pull_request&per_page=30')
  for (const run of rows.workflow_runs) {
    const previous = run.pull_requests?.[0]
    if (!previous || previous.number === event.number || String(run.id) === String(runId) ||
        run.event !== 'pull_request' || run.path !== path || run.head_repository?.id !== event.repository.id ||
        run.head_commit?.tree_id !== tree || run.head_commit?.id !== run.head_sha ||
        previous.head?.sha !== run.head_sha || previous.base?.sha !== event.pull_request.base.sha ||
        run.run_attempt !== 1 || run.status !== 'completed' || run.conclusion !== 'success') continue
    const result = await get('actions/runs/' + run.id + '/jobs?per_page=100')
    const job = result.jobs.find(j =>
      j.run_id === run.id && j.head_sha === run.head_sha && j.name === 'Default source checks' &&
      j.conclusion === 'success' && j.labels?.includes('ubuntu-latest') &&
      j.steps?.some(s => s.name === 'TypeScript ' + key && s.conclusion === 'success'))
    if (job) return { run: run.id, job: job.id, pr: previous.number }
  }
}

export function sameRun(expected, actual, runId) {
  return !!actual.key && expected === [runId, actual.sha, actual.key].join('.')
}

if (import.meta.main) {
  const mode = process.argv[2]
  const env = process.env
  const identity = (() => {
    try { return identify() } catch { return { key: '' } }
  })()
  if (mode === 'match') {
    // A manual dispatch, partial checkout, different runner or missing proof
    // takes the original local test path.
    const ok = sameRun(process.argv[3], identity, env.GITHUB_RUN_ID)
    if (ok) console.log('Validated the shared source checks for', identity.sha)
    else console.log('No matching proof. Running the original checks here.')
    process.exitCode = ok ? 0 : 1
  } else if (mode === 'publish' || mode === 'lookup') {
    let previous
    if (mode === 'lookup' && identity.key) {
      try {
        const event = JSON.parse(readFileSync(env.GITHUB_EVENT_PATH, 'utf8'))
        previous = await priorTypecheck({ ...identity, event, runId: env.GITHUB_RUN_ID, get: async path => {
          const response = await fetch(env.GITHUB_API_URL + '/repos/' + env.GITHUB_REPOSITORY + '/' + path, {
            headers: { authorization: 'Bearer ' + env.GH_TOKEN }, signal: AbortSignal.timeout(5000)
          })
          if (!response.ok) throw new Error('No verified result')
          return response.json()
        } })
      } catch {
        console.log('No verified GitHub record. Running TypeScript locally.')
      }
    }
    if (previous) {
      const url = env.GITHUB_SERVER_URL + '/' + env.GITHUB_REPOSITORY + '/actions/runs/' + previous.run + '/job/' + previous.job
      const message = 'Verified the identical TypeScript check from #' + previous.pr + ' at ' + url
      console.log(message)
      appendFileSync(env.GITHUB_STEP_SUMMARY, message + '\n')
    }
    const proof = identity.key ? [env.GITHUB_RUN_ID, identity.sha, identity.key].join('.') : ''
    appendFileSync(env.GITHUB_OUTPUT, 'key=' + identity.key + '\nproof=' + proof + '\nverified=' + Boolean(previous) + '\n')
  } else {
    throw new Error('Expected match, publish or lookup')
  }
}
