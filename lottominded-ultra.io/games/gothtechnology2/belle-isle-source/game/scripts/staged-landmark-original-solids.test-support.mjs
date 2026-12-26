import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
import {isAbsolute,relative,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {collisionSourceBlob,historicalCollisionSource,historicalReplayInputs} from '../src/belle/stagedLandmarkCollisionSource.test-support.ts';

const game = new URL('../', import.meta.url);
const root = fileURLToPath(game);
const snapshot = '?historicalCollisionReplay';
const entry = new URL('./staged-landmark-terrain.test-support.mjs'+snapshot, import.meta.url);
let historicalModule;

function projectPath(url) {
  if (!url.startsWith('file:')) return;
  const file = relative(root, fileURLToPath(url));
  if (file === '..' || file.startsWith('..'+sep) || isAbsolute(file) || file.startsWith('node_modules'+sep)) return;
  return file.split(sep).join('/');
}

// The four returns changed only six Jefferson plant heights. Require the
// exact new file, then recover the original data for the archived walk.
const placements='public/belle/nature/placements.json';
function originalPlants(bytes) {
  assert.equal(collisionSourceBlob(bytes),'dce6afda78bd0289f7b521282fe97182e5e62eb4');
  const plan=JSON.parse(bytes);
  plan.trees[4076].y=5.304;
  for(const [i,y] of [4.618,5.504,5.669,5.109,5.322].entries())plan.ground[7084+i].y=y;
  return Buffer.from(JSON.stringify(plan));
}

async function loadHistoricalTerrain() {
  const plants=originalPlants(readFileSync(new URL(placements,game)));
  for (const file of ['public/belle/map.json','public/belle/nature/manifest.json','public/belle/nature/placements.json']) {
    const bytes=file===placements?plants:readFileSync(new URL(file, game));
    assert.equal(collisionSourceBlob(bytes), historicalReplayInputs[file], 'Historical replay data '+file);
  }
  // Only imports in this fixture's module graph carry the query. Production
  // modules and other tests continue to load their normal on-disk source.
  const hooks = registerHooks({
    resolve(specifier, context, nextResolve) {
      const resolved = nextResolve(specifier, context);
      if (context.parentURL?.endsWith(snapshot) && projectPath(resolved.url) !== undefined) {
        resolved.url += snapshot;
      }
      return resolved;
    },
    load(url, context, nextLoad) {
      const loaded = nextLoad(url, context);
      if (!url.endsWith(snapshot)) return loaded;
      const file = projectPath(url);
      const pin = historicalReplayInputs[file];
      assert(pin, 'Missing historical replay source pin for '+file);
      const source = historicalCollisionSource(file, readFileSync(new URL(url)));
      assert.equal(collisionSourceBlob(source), pin, 'Historical replay source '+file);
      if(file==='scripts/staged-landmark-terrain.test-support.mjs'){
        // Supply the pinned historical bytes only to this verified module.
        const read="await json('../"+placements+"')";
        const parts=source.toString().split(read);
        assert.equal(parts.length,2,'Expected one placement read in original terrain');
        return {...loaded,source:parts.join('JSON.parse('+JSON.stringify(plants.toString())+')')};
      }
      return {...loaded, source};
    },
  });
  try {
    return await import(entry.href);
  } finally {
    hooks.deregister();
  }
}

export async function originalExteriorTerrain(map) {
  const {originalExteriorTerrain} = await (historicalModule ??= loadHistoricalTerrain());
  return originalExteriorTerrain(map);
}
