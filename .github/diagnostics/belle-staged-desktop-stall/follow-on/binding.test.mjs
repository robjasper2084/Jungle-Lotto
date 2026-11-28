import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {PIN} from '../contract.mjs';
import {projectPreload} from '../owned-gpu/source-policy.mjs';
import {bundle,workflow,originalPaths,assertBinding,assertHistoricalSnapshots,assertSelectedDerivation,selectedFile,selectedWorkflow} from './binding.mjs';

const root=resolve(fileURLToPath(new URL('../../../../',import.meta.url)));
const binding=JSON.parse(await readFile(new URL('./binding.json',import.meta.url),'utf8'));
const originals=new Map(),selected=new Map();
for(const row of binding.originalDiagnostic.files){originals.set(row.path,await readFile(new URL('./'+row.snapshot,import.meta.url)));selected.set(row.path,await readFile(resolve(root,row.path)));}
function changed(map,path,before,after){const result=new Map(map),text=result.get(path).toString('utf8');assert(text.includes(before),'Mutation target missing');result.set(path,Buffer.from(text.replace(before,after)));return result;}

test('selected original files derive exactly from the pinned twelve historical snapshots',()=>{
 assert.equal(originals.size,12);assertBinding(binding);assertHistoricalSnapshots(originals,binding);assertSelectedDerivation(originals,selected,binding);
 assert.equal(originalPaths.filter(path=>originals.get(path).equals(selected.get(path))).length,7);
 assert.equal(projectPreload(selected.get(bundle+'/preload.mjs').toString()),originals.get(bundle+'/preload.mjs').toString(),'Only the two declared additive preload lines may differ');
 for(const name of ['observer.mjs','validate-evidence.mjs','archive-source.mjs','sustained-trace-json.mjs','observer.test.mjs','source.test.mjs','sustained-trace-json.test.mjs'])assert(selected.get(bundle+'/'+name).equals(originals.get(bundle+'/'+name)));
});

test('all new executable PIN values are exactly the verified source and immutable build binding',()=>{
 assert.deepEqual(PIN,{head:binding.source.head,candidate:binding.source.head,tree:binding.source.tree,
  harness:'c722b5810a7693e5ece72ed00b4401e7cde7267a',gpsHarness:'1ef56565ceb8892fb918a6848972ea8b9f37c2fd',
  runId:binding.artifact.runId,artifactId:binding.artifact.id,artifactName:binding.artifact.name,
  artifactBytes:binding.artifact.bytes,artifactSha256:binding.artifact.sha256});
 const old=originals.get(bundle+'/contract.mjs').toString(),next=selected.get(bundle+'/contract.mjs').toString();
 const removePin=text=>text.replace(/export const PIN=Object\.freeze\(\{[\s\S]*?\}\);/,'<explicit-input-binding>');
 assert.notEqual(old,next);assert.equal(removePin(next),removePin(old),'Only the PIN declaration may differ');
});

test('workflow preserves every original execution command and adds independent checks without replacing tests',()=>{
 const actual=selected.get(workflow).toString(),old=originals.get(workflow).toString();assert.equal(actual,selectedWorkflow(old,binding));
 for(const literal of ['runs-on: macos-15','timeout-minutes: 35','timeout-minutes: 28',"BELLE_PROFILE_SECONDS: '90'",'BELLE_PROFILE_DEVICE: desktop','BELLE_PROFILE_MODE: full',
  'node --import "$bundle/preload.mjs" scripts/sustained-ride-profile.mjs > "$evidence/original-driver.log" 2>&1 || original_status=$?',
  'node --test "$bundle/observer.test.mjs" "$bundle/sustained-trace-json.test.mjs" "$bundle/source.test.mjs" 2>&1 | tee "$evidence/observer-checks.log"',
  'if [ "$original_status" -ne 0 ]; then exit "$original_status"; fi','if [ "$diagnostic_status" -ne 0 ]; then exit "$diagnostic_status"; fi','exit "$source_status"'])assert(actual.includes(literal),literal);
 assert.equal((actual.match(/uses: actions\/checkout@v4/g)||[]).length,2);assert.equal((actual.match(/persist-credentials: false/g)||[]).length,2);
 assert(actual.includes('node --test "$bundle/follow-on/binding.test.mjs"'));assert(actual.includes('fetch-depth: 2'));
});

test('native gate, coverage, observer, parser, test and timeout mutations all fail the exact binding policy',()=>{
 const mutations=[
  [bundle+'/contract.mjs','report?.requestedSeconds===90','report?.requestedSeconds===89'],
  [bundle+'/contract.mjs',"'renderer.scheduler'","'changed.category'"],
  [bundle+'/observer.mjs','+60000','+60001'],
  [bundle+'/observer.mjs','interval:1000','interval:2000'],
  [bundle+'/validate-evidence.mjs','originalStatus,report.passed?0:1','originalStatus,0'],
  [bundle+'/preload.mjs',"'90'","'89'"],
  [bundle+'/sustained-trace-json.mjs','import','// modified\nimport'],
  [bundle+'/observer.test.mjs',"import test from 'node:test'","import test from 'node:test' /* altered original test */"],
  [workflow,'timeout-minutes: 35','timeout-minutes: 36'],
  [workflow,'timeout-minutes: 28','timeout-minutes: 29']
 ];
 for(const [path,before,after]of mutations)assert.throws(()=>assertSelectedDerivation(originals,changed(selected,path,before,after),binding),/changed beyond declared binding/);
});

test('tampered historical bytes, identities and missing or added original files fail closed',()=>{
 for(const path of originalPaths){const altered=new Map(originals);altered.set(path,Buffer.concat([altered.get(path),Buffer.from('\nchanged')]));assert.throws(()=>assertHistoricalSnapshots(altered,binding),/Historical snapshot bytes changed/);}
 for(const paths of [new Map([...originals].slice(1)),new Map([...originals,['extra.mjs',Buffer.from('extra')]])])assert.throws(()=>assertHistoricalSnapshots(paths,binding),/membership changed/);
 const altered=structuredClone(binding);altered.originalDiagnostic.files[0].gitBlob='0'.repeat(40);assert.throws(()=>assertHistoricalSnapshots(originals,altered),/Historical snapshot bytes changed/);
 const wrongParent=structuredClone(binding);wrongParent.originalDiagnostic.head='0'.repeat(40);assert.throws(()=>assertBinding(wrongParent));
});

test('mixed source/build selection and changed replacement sites cannot pass as literal rebinding',()=>{
 for(const [path,before,after]of [[bundle+'/contract.mjs',binding.artifact.sha256,'0'.repeat(64)],
  [bundle+'/download-build.py',String(binding.artifact.id),String(binding.artifact.id+1)],
  [workflow,binding.source.head,binding.historicalInput.head]])assert.throws(()=>assertSelectedDerivation(originals,changed(selected,path,before,after),binding),/changed beyond declared binding/);
 const path=bundle+'/contract.mjs';assert.throws(()=>selectedFile(path,Buffer.concat([originals.get(path),Buffer.from('\n'+binding.historicalInput.head)]),binding),/historical literal count/);
 const absent=new Map(selected);absent.delete(bundle+'/source.test.mjs');assert.throws(()=>assertSelectedDerivation(originals,absent,binding),/Selected original file membership/);
});

// Additive owned-GPU contracts execute through the unchanged workflow command.
import '../owned-gpu/identity.test.mjs';
import '../owned-gpu/observer.test.mjs';
import '../owned-gpu/supervisor.test.mjs';
import '../owned-gpu/source-policy.test.mjs';
