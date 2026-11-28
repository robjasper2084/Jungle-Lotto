/** Explicit input rebinding; the original observer, gates and validators stay intact. */
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {gitBlob,sha256,verifyPinnedInputs} from '../contract.mjs';
import {diagnosticInventory,verifyDiagnosticSource} from '../archive-source.mjs';

export const bundle='.github/diagnostics/belle-staged-desktop-stall';
export const workflow='.github/workflows/belle-staged-desktop-stall-attribution.yml';
export const supplemental=bundle+'/follow-on';
export const historicalHead='2a238fdc9985290a0efc9ab05c96504704f9dec9';
export const historicalTree='d24fb71a394c1fd3dfa6fb9ab578c2b66404127e';
export const historicalInput=Object.freeze({head:'28ca0a857cc114a976c86fd0bd6fc86c93747e62',tree:'0dbb01f0a5ba125c106502fe894dbfeef84a36db',
 runId:45966515259,artifactId:15182819328,artifactBytes:176938133,artifactSha256:'8cc39ea5f1aa3e4a5a41b05bedf2b03106bc6349f901133305c69d562bd4f89f'});
const originalNames=['README.md','archive-source.mjs','contract.mjs','download-build.py','observer.mjs','observer.test.mjs','preload.mjs','source.test.mjs','sustained-trace-json.mjs','sustained-trace-json.test.mjs','validate-evidence.mjs'];
export const originalPaths=[...originalNames.map(name=>bundle+'/'+name),workflow].sort();
const git=(root,args)=>execFileSync('git',args,{cwd:root,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
const gitBytes=(root,args)=>execFileSync('git',args,{cwd:root,maxBuffer:8*1024*1024,stdio:['ignore','pipe','pipe']});
const readJson=async path=>JSON.parse(await readFile(path,'utf8'));
const json=(path,value)=>writeFile(path,JSON.stringify(value,null,2)+'\n');
const snapshotPath=path=>'historical/'+path.slice('.github/'.length);
const fileReceipt=(path,bytes)=>({path,snapshot:snapshotPath(path),bytes:bytes.length,sha256:sha256(bytes),gitBlob:gitBlob(bytes)});

export function assertBinding(binding){
 assert.equal(binding.schema,1);assert.equal(binding.scope,'unchanged-staged-desktop-observer-follow-on');
 assert.equal(binding.releaseAcceptance,false);assert.equal(binding.historicalResultReplaced,false);
 assert.equal(binding.originalDiagnostic.head,historicalHead);assert.equal(binding.originalDiagnostic.tree,historicalTree);
 assert.deepEqual(binding.historicalInput,historicalInput,'Historical input identity changed');
 assert.deepEqual(binding.originalDiagnostic.files.map(row=>row.path),originalPaths,'Original twelve-file membership changed');
 assert.deepEqual(Object.keys(binding.source).sort(),['head','tree']);
 for(const value of Object.values(binding.source))assert.match(value,/^[a-f0-9]{40}$/);
 const a=binding.artifact;
 for(const value of [a.id,a.runId,a.bytes])assert(Number.isSafeInteger(value)&&value>0);
 assert.equal(a.name,'belle-staged-architecture-verified-build');
 for(const value of [a.sha256,a.indexSha256])assert.match(value,/^[a-f0-9]{64}$/);
}
function replaceExact(source,before,after,count=1){
 assert.equal(source.split(before).length-1,count,'Unexpected historical literal count: '+before);
 return source.split(before).join(after);
}
export function selectedReadme(original,binding){
 const s=binding.source,a=binding.artifact;
 return `# Final repaired-source staged desktop attribution\n\n`+
 `This follow-on selects the exact final repaired application and its newly verified staged build. It uses the original #271 observer, original strict driver, original GPS checker and every original native coverage and verdict predicate. No GPU process sampler is installed. No performance repair or release acceptance is asserted.\n\n`+
 `| Selected input | Pin |\n|---|---|\n| Application head | \`${s.head}\` |\n| Application tree | \`${s.tree}\` |\n| Staged run | \`${a.runId}\` |\n| Staged artifact | \`${a.id}\`, \`${a.name}\` |\n| ZIP bytes | \`${a.bytes}\` |\n| ZIP SHA-256 | \`${a.sha256}\` |\n| Index SHA-256 | \`${a.indexSha256}\` |\n\n`+
 `The final source/build selection is explicit. The earlier C run retained p95 83 ms and one 251.3 ms eligible interval; that failed report and the historical #266/#271 evidence remain separate. This new diagnostic does not overwrite them or claim that their causes are known.\n\n`+
 `All twelve historical #271 files, including its workflow, are preserved byte for byte under \`follow-on/historical/\`, with Git blob/SHA-256 identities in \`follow-on/binding.json\`. The new revision is a direct child of historical \`${historicalHead}\`; a depth-two diagnostic checkout supplies that historical commit. The snapshots also materialize its blobs during authenticated sparse checkout.\n\n`+
 `The executed contract differs only in explicit application/build PIN values. The downloader differs only in the corresponding constants and provenance identities. This README adds this selected-input preamble. The executed workflow changes only those source bindings, the descriptive build-step name, depth-two source checkout, and additive provenance/tests. The original observer, preload, parser, archive implementation, validator and all three original test files remain byte-identical. Exact transformation checks reject changes to any native gate, timeout, category, buffer, input, quality setting or observer body.\n\n`+
 `The original recursive source archive includes all added binding code and historical snapshots. Original tests execute unmodified in the selected context, with a separate supplemental binding test command. Original process-exit precedence is unchanged. Both the original source verification and the supplemental source/build verification run after capture. No rebuild or asset substitution is permitted.\n\n`+
 `The full 90-second trace, 1 ms renderer sampling, seven categories, 256 MiB buffer, native W-keyup stop and 60-second post-stop collection deadline are unchanged. Observer overhead prevents treating this run as uninstrumented acceptance.\n\n`+
 `---\n\n## Historical #271 description and inputs (preserved below)\n\nThe following text describes the historical experiment, not the selected final-source build above.\n\n`+original;
}
export function selectedWorkflow(original,binding){
 const s=binding.source;let text=original;
 text=replaceExact(text,historicalInput.head,s.head,3);
 text=replaceExact(text,historicalInput.tree,s.tree);
 text=replaceExact(text,'          path: diagnostic\n','          path: diagnostic\n          fetch-depth: 2\n');
 text=replaceExact(text,'      - name: Verify source and restore the exact failed build artifact','      - name: Verify source and restore the selected immutable staged build');
 const archive='          node "$bundle/archive-source.mjs" capture "$GITHUB_WORKSPACE/diagnostic" "$evidence"';
 text=replaceExact(text,archive,archive+'\n          node "$bundle/follow-on/binding.mjs" preserve "$GITHUB_WORKSPACE/diagnostic" "$evidence" "$DIAGNOSTIC_EXPECTED_HEAD"');
 const download='          python3 "$bundle/download-build.py"';
 text=replaceExact(text,download,download+`\n          GITHUB_SHA=${s.head} node "$bundle/follow-on/binding.mjs" input "$GITHUB_WORKSPACE/diagnostic" "$game" "$evidence" "$DIAGNOSTIC_EXPECTED_HEAD"`);
 const tests='          node --test "$bundle/observer.test.mjs" "$bundle/sustained-trace-json.test.mjs" "$bundle/source.test.mjs" 2>&1 | tee "$evidence/observer-checks.log"';
 text=replaceExact(text,tests,tests+'\n          node --test "$bundle/follow-on/binding.test.mjs" 2>&1 | tee "$evidence/follow-on-checks.log"');
 const upload='      - uses: actions/upload-artifact@v4';
 text=replaceExact(text,upload,`      - name: Verify unchanged follow-on source and final build binding
        if: always()
        env:
          DIAGNOSTIC_EXPECTED_HEAD: \${{ github.event.pull_request.head.sha || github.sha }}
        run: |
          set -euo pipefail
          bundle="$GITHUB_WORKSPACE/diagnostic/${bundle}"
          game="$GITHUB_WORKSPACE/app/lottominded-ultra.io/games/gothtechnology2/belle-isle-source/game"
          export GITHUB_SHA=${s.head}
          node "$bundle/follow-on/binding.mjs" verify "$GITHUB_WORKSPACE/diagnostic" "$game" "$GITHUB_WORKSPACE/evidence" "$DIAGNOSTIC_EXPECTED_HEAD"
`+upload);
 return text;
}
export function selectedFile(path,original,binding){
 const s=binding.source,a=binding.artifact;let text=original.toString('utf8');
 if(path===bundle+'/contract.mjs'){
  for(const [before,after,count]of [[historicalInput.head,s.head,2],[historicalInput.tree,s.tree,1],['runId:'+historicalInput.runId,'runId:'+a.runId,1],['artifactId:'+historicalInput.artifactId,'artifactId:'+a.id,1],['artifactBytes:'+historicalInput.artifactBytes,'artifactBytes:'+a.bytes,1],[historicalInput.artifactSha256,a.sha256,1]])text=replaceExact(text,before,after,count);
 }else if(path===bundle+'/download-build.py'){
  for(const [before,after,count]of [['ARTIFACT_ID = '+historicalInput.artifactId,'ARTIFACT_ID = '+a.id,1],['RUN_ID = '+historicalInput.runId,'RUN_ID = '+a.runId,1],['EXPECTED_BYTES = '+historicalInput.artifactBytes,'EXPECTED_BYTES = '+a.bytes,1],[historicalInput.artifactSha256,a.sha256,1],[historicalInput.head,s.head,2],[historicalInput.tree,s.tree,1]])text=replaceExact(text,before,after,count);
 }else if(path===workflow)text=selectedWorkflow(text,binding);
 else if(path===bundle+'/README.md')text=selectedReadme(text,binding);
 return Buffer.from(text);
}
export function assertHistoricalSnapshots(originals,binding){
 assertBinding(binding);assert.deepEqual([...originals.keys()].sort(),originalPaths,'Historical snapshot membership changed');
 for(const row of binding.originalDiagnostic.files)assert.deepEqual(fileReceipt(row.path,originals.get(row.path)),row,'Historical snapshot bytes changed: '+row.path);
}
export function assertSelectedDerivation(originals,selected,binding){
 assertHistoricalSnapshots(originals,binding);assert.deepEqual([...selected.keys()].sort(),originalPaths,'Selected original file membership changed');
 for(const path of originalPaths)assert(selected.get(path).equals(selectedFile(path,originals.get(path),binding)),'Selected source changed beyond declared binding: '+path);
}
export async function sourceBindingReceipt(root,head){
 const binding=await readJson(resolve(root,supplemental,'binding.json'));assertBinding(binding);
 const inventory=await diagnosticInventory(root,head);
 const parents=git(root,['cat-file','-p',head]).split('\n').filter(row=>row.startsWith('parent ')).map(row=>row.slice(7));
 assert.deepEqual(parents,[historicalHead],'Follow-on must be a direct child of historical #271');
 assert.equal(git(root,['rev-parse',historicalHead+'^{tree}']),historicalTree,'Historical tree changed or unavailable');
 const paths=git(root,['ls-tree','-r','--name-only',historicalHead,'--',bundle,workflow]).split('\n').filter(Boolean).sort();assert.deepEqual(paths,originalPaths);
 const originals=new Map(),selected=new Map();
 for(const row of binding.originalDiagnostic.files){
  const original=gitBytes(root,['show',historicalHead+':'+row.path]);assert.deepEqual(fileReceipt(row.path,original),row,'Historical Git identity differs from binding');
  const snapshot=await readFile(resolve(root,supplemental,row.snapshot));assert(snapshot.equals(original),'Historical snapshot differs from pinned Git bytes');
  originals.set(row.path,original);selected.set(row.path,await readFile(resolve(root,row.path)));
 }
 assertSelectedDerivation(originals,selected,binding);
 const allowed=[...originalPaths,...['binding.json','binding.mjs','binding.test.mjs'].map(path=>supplemental+'/'+path),...binding.originalDiagnostic.files.map(row=>supplemental+'/'+row.snapshot)].sort();
 assert.deepEqual(inventory.files.map(row=>row.path).sort(),allowed,'Follow-on source membership changed');
 return {schema:1,scope:binding.scope,releaseAcceptance:false,historicalResultReplaced:false,binding,diagnostic:inventory,
  originalFiles:originalPaths.length,byteIdenticalOriginalFiles:originalPaths.filter(path=>originals.get(path).equals(selected.get(path))),
  literalBindingFiles:[bundle+'/contract.mjs',bundle+'/download-build.py'],originalObserverAndValidatorsUnchanged:true,
  exactWorkflowTransformation:true,originalContractCommandContext:'selected-diagnostic-and-executed-workflow'};
}
export async function preserveBinding(root,evidence,head){
 const receipt=await sourceBindingReceipt(root,head),archived=await readJson(resolve(evidence,'diagnostic-source-receipt.json'));
 assert.deepEqual(archived,receipt.diagnostic,'Original source archive does not bind the executed follow-on');
 await writeFile(resolve(evidence,'historical-diagnostic-commit.txt'),gitBytes(root,['cat-file','-p',historicalHead]),{flag:'wx'});
 await json(resolve(evidence,'follow-on-binding-source.json'),receipt);return receipt;
}
async function verifySourceBinding(root,evidence,head){
 const saved=await readJson(resolve(evidence,'follow-on-binding-source.json'));assert.deepEqual(await sourceBindingReceipt(root,head),saved,'Follow-on source binding changed');
 assert((await readFile(resolve(evidence,'historical-diagnostic-commit.txt'))).equals(gitBytes(root,['cat-file','-p',historicalHead])),'Historical commit archive changed');
 await verifyDiagnosticSource(root,evidence);return saved;
}
export async function inputBindingReceipt(root,game,evidence,head){
 const saved=await verifySourceBinding(root,evidence,head),source=await verifyPinnedInputs(game,evidence);
 assert.equal(source.stagedBuild.indexSha256,saved.binding.artifact.indexSha256,'Selected staged index differs from independently verified build');
 return {schema:1,scope:saved.scope,releaseAcceptance:false,diagnosticHead:head,source};
}
export async function preserveInputBinding(root,game,evidence,head){const receipt=await inputBindingReceipt(root,game,evidence,head);await json(resolve(evidence,'follow-on-input-binding.json'),receipt);return receipt;}
export async function verifyBinding(root,game,evidence,head){const saved=await readJson(resolve(evidence,'follow-on-input-binding.json'));assert.deepEqual(await inputBindingReceipt(root,game,evidence,head),saved,'Selected source or immutable staged build changed');return saved;}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const [command,...args]=process.argv.slice(2);
 if(command==='preserve'){assert.equal(args.length,3);await preserveBinding(...args);}
 else if(command==='input'||command==='verify'){assert.equal(args.length,4);await (command==='input'?preserveInputBinding:verifyBinding)(...args);}
 else throw Error('Expected preserve, input or verify');
 console.log(JSON.stringify({command,passed:true,scope:'unchanged-staged-desktop-observer-follow-on',releaseAcceptance:false,historicalResultReplaced:false}));
}
