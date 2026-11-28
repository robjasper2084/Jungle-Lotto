import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {gitBlob,sha256} from '../contract.mjs';
import {parentHead,parentTree,historicalHead,bundle,directory,workflow,newNames,changedParentPaths,selectedFromParent,
 projectPreload,preloadImport,preloadCall,assertOwnedGpuLineage,verifyHistoricalProof} from './source-policy.mjs';

const root=resolve(fileURLToPath(new URL('../../../../',import.meta.url)));
const manifest=JSON.parse(await readFile(new URL('./baseline.json',import.meta.url),'utf8'));
const binding=JSON.parse(await readFile(new URL('../follow-on/binding.json',import.meta.url),'utf8'));
const parents=new Map(),selected=new Map();
for(const row of manifest.files){parents.set(row.path,await readFile(new URL('./'+row.snapshot,import.meta.url)));selected.set(row.path,await readFile(resolve(root,row.path)));}
const historical=new Map(binding.originalDiagnostic.files.map(row=>[row.path,parents.get(bundle+'/follow-on/'+row.snapshot)]));

test('all27 PR288 snapshots and actual selected files obey only the four declared source extensions',()=>{
 assert.equal(manifest.files.length,27);assert.equal(manifest.parentHead,parentHead);assert.equal(manifest.parentTree,parentTree);
 const changed=[];
 for(const row of manifest.files){const bytes=parents.get(row.path),actual=selected.get(row.path);
  assert.equal(bytes.length,row.bytes);assert.equal(sha256(bytes),row.sha256);assert.equal(gitBlob(bytes),row.gitBlob);
  assert(actual.equals(selectedFromParent(row.path,bytes)),row.path);
  if(!bytes.equals(actual))changed.push(row.path);
 }
 assert.deepEqual(changed.sort(),[...changedParentPaths].sort());
 assert(selected.get(workflow).equals(parents.get(workflow)),'No workflow input, gate, deadline or command may change');
});

test('preload projection preserves every original byte and rejects missing, repeated or modified hook lines',()=>{
 const old=parents.get(bundle+'/preload.mjs').toString(),actual=selected.get(bundle+'/preload.mjs').toString();
 assert.equal(projectPreload(actual),old);
 for(const value of [actual.replace(preloadImport,''),actual+preloadCall,actual.replace('installOwnedGpuStackObserver(chromium','installOwnedGpuStackObserver(other')])assert.throws(()=>projectPreload(value));
 for(const value of [actual.replace("'90'","'89'"),actual.replace('observer.finish()','observer.stop()'),actual+'\nchanged'])
  assert.notEqual(projectPreload(value),old,'Projection cannot hide an unrelated original byte change');
});

test('source derivation rejects native observer, gate, timer, input, parser and prior-test mutations',()=>{
 const cases=[[bundle+'/observer.mjs','interval:1000','interval:2000'],[bundle+'/observer.mjs','+60000','+60001'],
  [bundle+'/contract.mjs','report?.requestedSeconds===90','report?.requestedSeconds===89'],
  [bundle+'/sustained-trace-json.mjs','import','// altered\nimport'],
  [bundle+'/observer.test.mjs',"import test from 'node:test'","import test from 'node:test'; // altered"],
  [workflow,'timeout-minutes: 28','timeout-minutes: 29'],[workflow,"BELLE_PROFILE_SECONDS: '90'","BELLE_PROFILE_SECONDS: '89'"]];
 for(const [path,before,after]of cases){const actual=selected.get(path).toString();assert(actual.includes(before));assert(!Buffer.from(actual.replace(before,after)).equals(selectedFromParent(path,parents.get(path))),path);}
});

test('depth-two parent contract accepts only the exact published PR288 child lineage',()=>{
 const valid={parents:[parentHead],parentCommit:'tree '+parentTree+'\nparent '+historicalHead+'\nauthor synthetic fixture\n',tree:parentTree};
 assertOwnedGpuLineage(valid);
 for(const value of [{...valid,parents:[historicalHead]},{...valid,parents:[parentHead,parentHead]},
  {...valid,tree:'0'.repeat(40)},{...valid,parentCommit:valid.parentCommit.replace(historicalHead,'0'.repeat(40))}])assert.throws(()=>assertOwnedGpuLineage(value));
});

test('original historical12 blobs are proven against the exact commit and five raw Git tree objects',async()=>{
 const commit=await readFile(new URL('./parent/historical-commit.txt',import.meta.url)),proof=JSON.parse(await readFile(new URL('./parent/historical-tree-proof.json',import.meta.url),'utf8'));
 const result=verifyHistoricalProof({commit,proof,originals:historical,binding});assert.equal(result.paths,12);assert.equal(result.treeObjects,5);
 assert.throws(()=>verifyHistoricalProof({commit:Buffer.concat([commit,Buffer.from('changed')]),proof,originals:historical,binding}));
 const corrupted=structuredClone(proof);corrupted.trees[Object.keys(corrupted.trees)[0]]=Buffer.from('changed').toString('base64');
 assert.throws(()=>verifyHistoricalProof({commit,proof:corrupted,originals:historical,binding}));
 const originals=new Map(historical);originals.set(bundle+'/observer.mjs',Buffer.from('changed original'));
 assert.throws(()=>verifyHistoricalProof({commit,proof,originals,binding}));
});

test('entire recursive source membership includes the immutable parent and all additive observer tests',async()=>{
 async function inventory(path){const rows=[];for(const entry of await readdir(resolve(root,path),{withFileTypes:true})){
  const name=path+'/'+entry.name;if(entry.isDirectory())rows.push(...await inventory(name));else{assert(entry.isFile(),'No source symlinks');rows.push(name);}}
  return rows;
 }
 const actual=[...await inventory(bundle),workflow].sort();
 const expected=[...manifest.files.map(row=>row.path),...manifest.files.map(row=>directory+'/'+row.snapshot),...newNames.map(name=>directory+'/'+name)].sort();
 assert.equal(expected.length,66);assert.deepEqual(actual,expected);
});
