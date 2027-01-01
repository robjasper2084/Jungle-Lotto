import { appendFileSync, readFileSync } from 'node:fs'
import routes from './paths.json' with { type: 'json' }

// The original positive filters only use literal segments, * and trailing /**.
// Match dotfiles, deleted paths and both sides of renames. A new kind of glob
// must not silently exclude a check.
export function matcher(pattern) {
  if (!/^[A-Za-z0-9_./*-]+$/.test(pattern) || /\*\*./.test(pattern)) {
    throw new Error('Unsupported Belle path filter: ' + pattern)
  }
  const rx = pattern.replaceAll('.', '\\.').replace(/\*\*?/g, x => x === '**' ? '[^]*' : '[^/]*')
  return new RegExp('^' + rx + '$')
}

export function route(files) {
  const paths = files.flatMap(f => [f.filename, f.previous_filename].filter(Boolean))
  return Object.keys(routes).filter(id => routes[id].some(pattern => {
    const re = matcher(pattern)
    return paths.some(path => re.test(path))
  }))
}

export async function changed(pr, get) {
  if (!Number.isInteger(pr.number) || !Number.isInteger(pr.changed_files) ||
      pr.changed_files <= 0 || pr.changed_files > 3000) throw new Error('Incomplete pull request file count')
  const files = [], pages = Math.ceil(pr.changed_files / 100), width = 3
  // Overlap up to three file requests, retaining page order. Check sizes
  // individually and fetch the revision only after every page resolves.
  for (let first = 1; first <= pages; first += width) {
    const requests = []
    for (let page = first; page < first + width && page <= pages; page++) {
      requests.push(get('pulls/' + pr.number + '/files?per_page=100&page=' + page))
    }
    for (const batch of await Promise.all(requests)) {
      if (!Array.isArray(batch) || batch.length !== Math.min(100, pr.changed_files - files.length)) {
        throw new Error('Incomplete pull request file page')
      }
      files.push(...batch)
    }
  }
  const current = await get('pulls/' + pr.number)
  if (current.head.sha !== pr.head.sha || current.base.sha !== pr.base.sha ||
      current.changed_files !== pr.changed_files || files.length !== pr.changed_files ||
      new Set(files.map(f => f.filename)).size !== files.length ||
      files.some(f => !f.filename || (f.status === 'renamed' && !f.previous_filename))) {
    throw new Error('PR changed or GitHub truncated the changed files')
  }
  return files
}

export async function select(pr, get, warn = console.warn) {
  try {
    return route(await changed(pr, get))
  } catch {
    warn('::warning::Could not establish the full PR diff. Scheduling every comparison.')
    return Object.keys(routes)
  }
}

export function decision(lanes) {
  // GDS captures also cover two other games. Those changes alone need no island ride.
  return { metal: lanes.some(x => x !== 'gds-real-capture'), lanes: '|' + lanes.join('|') + '|' }
}

if (import.meta.main) {
  const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'))
  const lanes = await select(event.pull_request, async path => {
    const response = await fetch(process.env.GITHUB_API_URL + '/repos/' + process.env.GITHUB_REPOSITORY + '/' + path, {
      headers: { authorization: 'Bearer ' + process.env.GH_TOKEN },
      signal: AbortSignal.timeout(15000)
    })
    if (!response.ok) throw new Error('PR lookup failed')
    return response.json()
  })
  const plan = decision(lanes)
  console.log('Applicable workflows:', lanes.join(', '))
  appendFileSync(process.env.GITHUB_OUTPUT, 'metal=' + plan.metal + '\nlanes=' + plan.lanes + '\n')
}
