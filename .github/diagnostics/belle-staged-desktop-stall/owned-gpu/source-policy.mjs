/** Exact, declared extension of the immutable PR288 diagnostic, with no workflow edit. */
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {gitBlob,sha256} from '../contract.mjs';

export const parentHead='77b97fee4cd8f9a69422a95e8dcdb1ba603d4d5c';
export const parentTree='719a154e922ec2174fed49cb36a04a53bbbe8e5f';
export const historicalHead='2a238fdc9985290a0efc9ab05c96504704f9dec9';
export const historicalTree='d24fb71a394c1fd3dfa6fb9ab578c2b66404127e';
export const bundle='.github/diagnostics/belle-staged-desktop-stall';
export const directory=bundle+'/owned-gpu';
export const workflow='.github/workflows/belle-staged-desktop-stall-attribution.yml';
export const newNames=['README.md','baseline.json','source-policy.mjs','source-policy.test.mjs','identity.mjs','identity.test.mjs',
 'observer.mjs','observer.test.mjs','supervisor.mjs','supervisor.test.mjs','parent/historical-commit.txt','parent/historical-tree-proof.json'];
export const changedParentPaths=[bundle+'/README.md',bundle+'/preload.mjs',bundle+'/follow-on/binding.mjs',bundle+'/follow-on/binding.test.mjs'];
export const preloadImport="import {installOwnedGpuStackObserver} from './owned-gpu/observer.mjs';\n";
export const preloadCall=' installOwnedGpuStackObserver(chromium,{observer,output,source,diagnosticSource});\n';
const gitBytes=(root,args)=>execFileSync('git',args,{cwd:root,maxBuffer:8*1024*1024,stdio:['ignore','pipe','pipe']});
const git=(root,args)=>gitBytes(root,args).toString('utf8').trim();
const objectHash=(type,bytes)=>createHash('sha1').update(type+' '+bytes.length+'\0').update(bytes).digest('hex');

export function replaceOnce(text,before,after){assert.equal(text.split(before).length,2,'Exactly one declared extension site is required');return text.replace(before,after);}
export function extendPreload(text){
 text=replaceOnce(text,"import {installStagedDesktopStallTrace} from './observer.mjs';\n","import {installStagedDesktopStallTrace} from './observer.mjs';\n"+preloadImport);
 return replaceOnce(text,' observer=await installStagedDesktopStallTrace(chromium,{game,output,source,driver,diagnosticSource});\n',
  ' observer=await installStagedDesktopStallTrace(chromium,{game,output,source,driver,diagnosticSource});\n'+preloadCall);
}
export function projectPreload(text){return replaceOnce(replaceOnce(text,preloadImport,''),preloadCall,'');}

export function extendReadme(text){return `# Additive owned-GPU native stack observation\n\n`+
 `This isolated diagnostic is a direct child of published PR288 \`${parentHead}\`. The executed workflow YAML, C3 application/build inputs, original observer/parser/strict driver/GPS, all 39 original tests, full 90-second trace, requested 1 ms renderer sampling, categories, buffer and 60-second collection deadline remain byte-identical to PR288.\n\n`+
 `The only preload extension is one explicit import and one synchronous installation call for an independently bounded native GPU-process stack observer. It selects only the original browser's CDP GPU PID, verifies ordinary-user ownership/start identity/direct ancestry, and requests 50 seconds of /usr/bin/sample at 10 ms intervals after the first original W-down completes. Separate supervision bounds the child; missing permissions, metadata, stacks or interval containment remain unavailable outcomes. No privilege, browser flag, native input, original deadline or performance threshold changes.\n\n`+
 `See [owned-gpu/README.md](owned-gpu/README.md) for lifecycle, overhead and interpretation limits. Sampling can perturb the run. Aggregate native stacks do not identify a particular slow frame or certify a repair. Original untraced and PR288 failures remain separate. No GPU observer has yet run merely because this source exists.\n\n`+
 `All 27 PR288 source files, its original binding policy/tests and inherited historical snapshots are archived under owned-gpu/parent with Git/SHA-256 identities. The new binding requires sole parent PR288 with depth 2, and verifies a small historical Git-tree proof without requiring a third checkout generation. The inherited six binding contracts gain only the exact permitted preload/source-policy transformation and additive negative controls.\n\n`+
 `## Preserved PR288 description below\n\nThe following is the unchanged parent description. Its statement that no GPU sampler is installed describes PR288, not this explicit child extension.\n\n---\n\n`+text;}

const extendedReceipt=`export async function sourceBindingReceipt(root,head){
 const binding=await readJson(resolve(root,supplemental,'binding.json'));assertBinding(binding);
 const inventory=await diagnosticInventory(root,head);
 const baseline=await verifyOwnedGpuSource(root,head,inventory,binding),originals=baseline.historicalOriginals,selected=new Map();
 for(const path of originalPaths)selected.set(path,await readFile(resolve(root,path)));
 assertSelectedDerivation(originals,selected,binding);
 return {schema:1,scope:binding.scope,releaseAcceptance:false,historicalResultReplaced:false,binding,diagnostic:inventory,
  originalFiles:originalPaths.length,byteIdenticalOriginalFiles:originalPaths.filter(path=>originals.get(path).equals(selected.get(path))),
  literalBindingFiles:[bundle+'/contract.mjs',bundle+'/download-build.py'],originalObserverAndValidatorsUnchanged:true,
  originalPreloadUnchanged:false,exactPreloadProjection:true,ownedGpuExtension:baseline.receipt,
  exactWorkflowTransformation:true,originalContractCommandContext:'selected-diagnostic-and-executed-workflow'};
}
`;

export function extendParentBinding(text){
 const boundary="import {diagnosticInventory,verifyDiagnosticSource} from '../archive-source.mjs';\n";
 text=replaceOnce(text,boundary,boundary+"import {extendPreload,extendReadme,verifyOwnedGpuSource,historicalCommitBytes} from '../owned-gpu/source-policy.mjs';\nimport {verifyOwnedGpuEvidence} from '../owned-gpu/observer.mjs';\n");
 text=replaceOnce(text," else if(path===bundle+'/README.md')text=selectedReadme(text,binding);",
  " else if(path===bundle+'/preload.mjs')text=extendPreload(text);\n else if(path===bundle+'/README.md')text=extendReadme(selectedReadme(text,binding));");
 const start=text.indexOf('export async function sourceBindingReceipt(root,head){'),end=text.indexOf('export async function preserveBinding(',start);
 assert(start>=0&&end>start,'Original source receipt boundary is missing');text=text.slice(0,start)+extendedReceipt+text.slice(end);
 const commit="gitBytes(root,['cat-file','-p',historicalHead])";
 assert.equal(text.split(commit).length,3,'Both retained historical commit checks remain');
 text=text.split(commit).join('await historicalCommitBytes(root)');
 return replaceOnce(text,"assert.deepEqual(await inputBindingReceipt(root,game,evidence,head),saved,'Selected source or immutable staged build changed');return saved;}",
  "assert.deepEqual(await inputBindingReceipt(root,game,evidence,head),saved,'Selected source or immutable staged build changed');await verifyOwnedGpuEvidence(evidence);return saved;}");
}

export function extendParentBindingTest(text){
 const boundary="import {PIN} from '../contract.mjs';\n";
 text=replaceOnce(text,boundary,boundary+"import {projectPreload} from '../owned-gpu/source-policy.mjs';\n");
 text=replaceOnce(text,"assert.equal(originalPaths.filter(path=>originals.get(path).equals(selected.get(path))).length,8);",
  "assert.equal(originalPaths.filter(path=>originals.get(path).equals(selected.get(path))).length,7);\n assert.equal(projectPreload(selected.get(bundle+'/preload.mjs').toString()),originals.get(bundle+'/preload.mjs').toString(),'Only the two declared additive preload lines may differ');");
 text=replaceOnce(text,"['observer.mjs','preload.mjs','validate-evidence.mjs'","['observer.mjs','validate-evidence.mjs'");
 return text+"\n// Additive owned-GPU contracts execute through the unchanged workflow command.\nimport '../owned-gpu/identity.test.mjs';\nimport '../owned-gpu/observer.test.mjs';\nimport '../owned-gpu/supervisor.test.mjs';\nimport '../owned-gpu/source-policy.test.mjs';\n";
}

export function selectedFromParent(path,bytes){
 const text=bytes.toString('utf8');
 if(path===bundle+'/preload.mjs')return Buffer.from(extendPreload(text));
 if(path===bundle+'/README.md')return Buffer.from(extendReadme(text));
 if(path===bundle+'/follow-on/binding.mjs')return Buffer.from(extendParentBinding(text));
 if(path===bundle+'/follow-on/binding.test.mjs')return Buffer.from(extendParentBindingTest(text));
 return bytes;
}

function parseTree(bytes){
 const entries=new Map();let offset=0;
 while(offset<bytes.length){const space=bytes.indexOf(32,offset),nul=bytes.indexOf(0,space+1);assert(space>offset&&nul>space&&nul+21<=bytes.length,'Malformed historical Git tree');
  const mode=bytes.subarray(offset,space).toString(),name=bytes.subarray(space+1,nul).toString(),id=bytes.subarray(nul+1,nul+21).toString('hex');
  assert(!entries.has(name)&&name&&!name.includes('/'),'Ambiguous historical Git tree name');entries.set(name,{mode,id});offset=nul+21;
 }return entries;
}

export function verifyHistoricalProof({commit,proof,originals,binding}){
 assert.equal(objectHash('commit',commit),historicalHead,'Historical commit bytes changed');
 assert.equal(commit.toString().split('\n')[0],'tree '+historicalTree,'Historical commit tree differs');
 assert.equal(proof.schema,1);assert.equal(proof.head,historicalHead);assert.equal(proof.tree,historicalTree);
 const decoded=new Map(),used=new Set();
 for(const [id,encoded]of Object.entries(proof.trees)){const bytes=Buffer.from(encoded,'base64');assert.equal(objectHash('tree',bytes),id,'Historical tree object changed');decoded.set(id,parseTree(bytes));}
 for(const row of binding.originalDiagnostic.files){
  const parts=row.path.split('/');let tree=historicalTree;
  for(let i=0;i<parts.length;i++){
   const entries=decoded.get(tree);assert(entries,'Missing historical Git path proof');used.add(tree);
   const entry=entries.get(parts[i]);assert(entry,'Historical path absent from its original Git tree');
   if(i<parts.length-1){assert.equal(entry.mode,'40000');tree=entry.id;}
   else{assert.equal(entry.mode,'100644');assert.equal(entry.id,row.gitBlob);assert.equal(gitBlob(originals.get(row.path)),entry.id,'Historical blob differs from original Git tree');}
  }
 }
 assert.deepEqual([...decoded.keys()].sort(),[...used].sort(),'Unexpected historical tree-proof objects');
 return {head:historicalHead,tree:historicalTree,paths:binding.originalDiagnostic.files.length,treeObjects:used.size,commitSha256:sha256(commit)};
}

export const historicalCommitBytes=root=>readFile(resolve(root,directory,'parent/historical-commit.txt'));

export function assertOwnedGpuLineage({parents,parentCommit,tree}){
 assert.deepEqual(parents,[parentHead],'Owned-GPU revision must be a direct child of exact PR288');
 assert.equal(parentCommit.split('\n')[0],'tree '+parentTree,'Parent tree changed');
 assert.deepEqual(parentCommit.split('\n').filter(row=>row.startsWith('parent ')),['parent '+historicalHead],'Parent historical lineage changed');
 assert.equal(tree,parentTree,'Parent tree changed');
}

export async function verifyOwnedGpuSource(root,head,inventory,binding){
 const manifest=JSON.parse(await readFile(resolve(root,directory,'baseline.json'),'utf8'));
 assert.equal(manifest.schema,1);assert.equal(manifest.scope,'additive-owned-GPU-native-stack-observer');
 assert.equal(manifest.parentHead,parentHead);assert.equal(manifest.parentTree,parentTree);assert.equal(manifest.parentHistoricalHead,historicalHead);
 assert.equal(manifest.workflowByteIdenticalToParent,true);assert.equal(manifest.appInputUnchanged,true);
 const parents=git(root,['cat-file','-p',head]).split('\n').filter(row=>row.startsWith('parent ')).map(row=>row.slice(7));
 const parentCommit=git(root,['cat-file','-p',parentHead]);
 assertOwnedGpuLineage({parents,parentCommit,tree:git(root,['rev-parse',parentHead+'^{tree}'])});
 const paths=git(root,['ls-tree','-r','--name-only',parentHead,'--',bundle,workflow]).split('\n').filter(Boolean).sort();
 assert.equal(paths.length,27);assert.deepEqual(manifest.files.map(row=>row.path).sort(),paths);
 const parentFiles=new Map(),actualFiles=new Map();
 for(const row of manifest.files){
  assert.equal(row.snapshot,'parent/'+row.path.slice('.github/'.length),'Unexpected parent snapshot location');
  const original=gitBytes(root,['show',parentHead+':'+row.path]),snapshot=await readFile(resolve(root,directory,row.snapshot));
  assert.deepEqual({bytes:original.length,sha256:sha256(original),gitBlob:gitBlob(original)},
   {bytes:row.bytes,sha256:row.sha256,gitBlob:row.gitBlob},'Parent Git metadata changed');
  assert(snapshot.equals(original),'Parent snapshot bytes changed: '+row.path);
  const actual=await readFile(resolve(root,row.path));assert(actual.equals(selectedFromParent(row.path,original)),'Changed beyond the declared owned-GPU extension: '+row.path);
  parentFiles.set(row.path,original);actualFiles.set(row.path,actual);
 }
 const historicalOriginals=new Map();
 for(const row of binding.originalDiagnostic.files){const path=bundle+'/follow-on/'+row.snapshot;
  assert(parentFiles.has(path),'Inherited historical file missing');historicalOriginals.set(row.path,parentFiles.get(path));}
 const commit=await historicalCommitBytes(root),proof=JSON.parse(await readFile(resolve(root,directory,manifest.historicalTreeProof),'utf8'));
 assert.equal(manifest.historicalTreeProof,'parent/historical-tree-proof.json');
 assert.deepEqual(manifest.historicalCommit,{snapshot:'parent/historical-commit.txt',bytes:commit.length,sha256:sha256(commit),gitCommit:historicalHead});
 const historicalProof=verifyHistoricalProof({commit,proof,originals:historicalOriginals,binding});
 const allowed=[...paths,...manifest.files.map(row=>directory+'/'+row.snapshot),...newNames.map(name=>directory+'/'+name)].sort();
 assert.deepEqual(inventory.files.map(row=>row.path).sort(),allowed,'Owned-GPU source membership changed');
 assert.equal(actualFiles.get(workflow).equals(parentFiles.get(workflow)),true,'Executed workflow changed');
 return {historicalOriginals,receipt:{scope:manifest.scope,parentHead,parentTree,parentFiles:paths.length,
  changedParentFiles:changedParentPaths,byteIdenticalParentFiles:paths.filter(path=>actualFiles.get(path).equals(parentFiles.get(path))),
  workflowByteIdentical:true,appAndBuildInputUnchanged:true,exactPreloadProjection:true,
  inheritedHistoricalProof:historicalProof,diagnosticFiles:allowed.length,sourceArchiveIncludesEntireExtension:true}};
}
