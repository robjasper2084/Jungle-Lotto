import {build} from 'esbuild';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';

const game = fileURLToPath(new URL('..', import.meta.url));
const output = resolve(game, '.test/secureRandomUuid.test.mjs');
await build({absWorkingDir: game, entryPoints: ['src/belle/secureRandomUuid.test.ts'], outfile: output,
  bundle: true, platform: 'node', format: 'esm', logLevel: 'error'});
const result = spawnSync(process.execPath, ['--test', output], {cwd: game, stdio: 'inherit'});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
