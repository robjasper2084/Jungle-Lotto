/** Additive binding for a repaired matched pair; original comparator code is unchanged. */
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFile,writeFile,mkdir,cp} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {manifest,verifyManifest,preserveDiagnostic,verifyDiagnostic,sha256,gitBlob,json} from '../pr248-roof-compare/provenance.mjs';
import {originalBundle,supplementalBundle,originalWorkflow,executedWorkflow,followOnWorkflow} from './workflow.mjs';

const git=(root,args)=>execFileSync('git',args,{cwd:root,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
const gitBytes=(root,args)=>execFileSync('git',args,{cwd:root,stdio:['ignore','pipe','pipe'],maxBuffer:16*1024*1024});
const readJson=async file=>JSON.parse(await readFile(file,'utf8'));
function source(root,expected){
 const actual={head:git(root,['rev-parse','HEAD']),tree:git(root,['rev-parse','HEAD^{tree}'])};
 assert.deepEqual(actual,expected,'Unexpected pinned source checkout');git(root,['diff','HEAD','--exit-code']);return actual;
}
async function committedFile(root,path,head){
 const bytes=await readFile(resolve(root,path)),row={path,bytes:bytes.length,sha256:sha256(bytes),gitBlob:gitBlob(bytes)};
 assert.equal(row.gitBlob,git(root,['rev-parse',head+':'+path]),'Uncommitted source file: '+path);return row;
}
async function committedManifest(root,path,head){
 const value=await manifest(resolve(root,path));
 for(const row of value.files)await committedFile(root,path+'/'+row.path,head);
 return value;
}
async function historicalSnapshot(root,binding){
 const {head,tree:expectedTree}=binding.originalDiagnostic;
 assert.equal(git(root,['rev-parse',head+'^{tree}']),expectedTree,'Pinned historical diagnostic tree is unavailable or changed');
 const files=[];
 for(const entry of tree(root,head,originalBundle).sort((a,b)=>a.path.localeCompare(b.path,'en'))){
  assert(entry.path.startsWith(originalBundle+'/'));assert.equal(entry.type,'blob');assert(['100644','100755'].includes(entry.mode),'Historical source must be a regular file');
  const path=entry.path.slice(originalBundle.length+1),bytes=gitBytes(root,['show',head+':'+entry.path]);assert.equal(gitBlob(bytes),entry.blob);files.push({path,bytes});
 }
 assert(files.length>0);const rows=files.map(({path,bytes})=>({path,bytes:bytes.length,sha256:sha256(bytes)})),sourceManifest={files:rows,sha256:sha256(JSON.stringify(rows))};
 const workflow=gitBytes(root,['show',head+':'+originalWorkflow]),commit=gitBytes(root,['cat-file','-p',head]);
 const pinsBytes=files.find(row=>row.path==='pins.json').bytes;
 // These two old blobs are also checked out at supplemental paths, so a
 // sparse blob-filtered checkout materializes them while authenticated.
 assert(pinsBytes.equals(await readFile(resolve(root,supplementalBundle,'historical/pins.json'))),'Historical source-pin snapshot differs from its pinned Git blob');
 assert(workflow.equals(await readFile(resolve(root,supplementalBundle,'historical/workflow.yml'))),'Historical workflow snapshot differs from its pinned Git blob');
 const receipt={head,tree:expectedTree,manifest:sourceManifest,workflow:{path:originalWorkflow,archivePath:'workflow.yml',bytes:workflow.length,sha256:sha256(workflow),gitBlob:gitBlob(workflow)}};
 return {receipt,files,workflow,commit,pins:JSON.parse(pinsBytes)};
}
async function verifyHistorical(root,binding,out){
 const historical=await historicalSnapshot(root,binding),directory=resolve(out,'historical-diagnostic');
 assert.deepEqual(await readJson(resolve(directory,'diagnostic-source.json')),historical.receipt,'Historical diagnostic receipt changed');
 await verifyManifest(resolve(directory,'diagnostic-source'),historical.receipt.manifest);
 assert((await readFile(resolve(directory,'workflow.yml'))).equals(historical.workflow),'Archived historical workflow changed');
 assert((await readFile(resolve(directory,'diagnostic-commit.txt'))).equals(historical.commit),'Archived historical diagnostic commit changed');
 return historical.receipt;
}
export function assertPinDelta(original,selected,binding){
 assert.deepEqual(Object.keys(binding.sources).sort(),['before','candidate']);
 for(const value of Object.values(binding.sources))for(const key of ['head','tree'])assert.match(value[key],/^[a-f0-9]{40}$/);
 assert.deepEqual(binding.historicalSources,original.sources,'Historical source identities changed');
 assert.deepEqual(selected,{...original,sources:binding.sources},'Only the two selected source identities may change in original pins');
}
export function assertCoreDelta(original,selected){
 assert.deepEqual(original.files.map(row=>row.path),selected.files.map(row=>row.path),'Original comparison module membership changed');
 for(let i=0;i<original.files.length;i++)if(original.files[i].path!=='pins.json')assert.deepEqual(selected.files[i],original.files[i],'Original comparison or test bytes changed: '+original.files[i].path);
}
async function configuration(root){
 const binding=await readJson(resolve(root,supplementalBundle,'binding.json')),pins=await readJson(resolve(root,originalBundle,'pins.json'));
 assert.equal(binding.schema,1);assert.equal(binding.scope,'repaired-matched-roof-pair');assert.equal(binding.historicalBaselinePassClaim,false);
 assert.deepEqual(pins.sources,binding.sources);return {binding,pins};
}
export async function policyReceipt(root,head){
 const {binding,pins}=await configuration(root),selectedSource={head,tree:git(root,['rev-parse','HEAD^{tree}'])};source(root,selectedSource);
 const parents=git(root,['cat-file','-p',head]).split('\n').filter(line=>line.startsWith('parent ')).map(line=>line.slice(7));
 assert.deepEqual(parents,[binding.originalDiagnostic.head],'The follow-on must be a direct child of the pinned historical diagnostic for fetch-depth 2');
 const historical=await historicalSnapshot(root,binding);assertPinDelta(historical.pins,pins,binding);
 const original=historical.receipt.manifest,selected=await committedManifest(root,originalBundle,head);assertCoreDelta(original,selected);
 const actualWorkflow=await committedFile(root,executedWorkflow,head);
 assert.equal(await readFile(resolve(root,executedWorkflow),'utf8'),followOnWorkflow(historical.workflow.toString('utf8'),historical.pins,binding),'Follow-on workflow changed beyond the declared source/binding operations');
 const supplemental=await committedManifest(root,supplementalBundle,head);
 return {schema:1,scope:binding.scope,releaseAcceptance:false,historicalBaselinePassClaim:false,source:selectedSource,binding,
  originalDiagnostic:binding.originalDiagnostic,originalCore:original,selectedCore:selected,
  originalWorkflow:historical.receipt.workflow,executedWorkflow:actualWorkflow,supplemental,
  permittedCoreFileChanges:['pins.json:sources'],originalComparisonAndTestsUnchanged:true,workflowCopyInputBindingChanged:true,originalContractCommandContext:'selected-diagnostic-and-executed-workflow'};
}
export async function verifyFollowOn(root,out,head){
 const saved=await readJson(resolve(out,'follow-on-source.json'));
 assert.deepEqual(await policyReceipt(root,head),saved,'Follow-on policy or source changed');
 await verifyDiagnostic(root,out,head);
 await verifyHistorical(root,saved.binding,out);
 await verifyManifest(resolve(out,'follow-on-source'),saved.supplemental);
 const workflow=await readFile(resolve(out,'follow-on-workflow.yml'));
 assert.equal(workflow.length,saved.executedWorkflow.bytes);assert.equal(sha256(workflow),saved.executedWorkflow.sha256);assert.equal(gitBlob(workflow),saved.executedWorkflow.gitBlob);
 assert(workflow.equals(await readFile(resolve(root,executedWorkflow))),'Archived executed follow-on workflow changed');
 return saved;
}
export async function preserveFollowOn(root,out,head){
 const saved=await policyReceipt(root,head),historical=await historicalSnapshot(root,saved.binding),directory=resolve(out,'historical-diagnostic');
 await mkdir(out,{recursive:true});await mkdir(resolve(directory,'diagnostic-source'),{recursive:true});
 for(const {path,bytes}of historical.files){const target=resolve(directory,'diagnostic-source',path);await mkdir(resolve(target,'..'),{recursive:true});await writeFile(target,bytes);}
 await writeFile(resolve(directory,'workflow.yml'),historical.workflow);await writeFile(resolve(directory,'diagnostic-commit.txt'),historical.commit);await json(resolve(directory,'diagnostic-source.json'),historical.receipt);
 await preserveDiagnostic(root,out,head);
 await cp(resolve(root,supplementalBundle),resolve(out,'follow-on-source'),{recursive:true});
 await cp(resolve(root,executedWorkflow),resolve(out,'follow-on-workflow.yml'));
 await json(resolve(out,'follow-on-source.json'),saved);await verifyFollowOn(root,out,head);return saved;
}
function tree(root,ref='HEAD',scope=null){
 const args=['ls-tree','-rz','--full-tree',ref];if(scope)args.push('--',scope);
 return execFileSync('git',args,{cwd:root,encoding:'utf8',maxBuffer:16*1024*1024}).split('\0').filter(Boolean).map(line=>{
  const tab=line.indexOf('\t'),[mode,type,blob]=line.slice(0,tab).split(' ');return {path:line.slice(tab+1),mode,type,blob};
 }).sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);
}
export async function applicationPairReceipt(root,before,candidate){
 const {binding,pins}=await configuration(root);source(before,binding.sources.before);source(candidate,binding.sources.candidate);
 const parents=git(before,['cat-file','-p','HEAD']).split('\n').filter(line=>line.startsWith('parent ')).map(line=>line.slice(7));
 assert.deepEqual(parents,[binding.sources.candidate.head],'The synthetic control must be derived directly from the final candidate');
 const aa=tree(before),bb=tree(candidate);assert.deepEqual(aa.map(row=>row.path),bb.map(row=>row.path),'Paired source membership changed');
 const differences=aa.flatMap((row,i)=>JSON.stringify(row)===JSON.stringify(bb[i])?[]:[{path:row.path,before:row,candidate:bb[i]}]);
 const loader=pins.gamePath+'/src/belle/stagedLandmarkStudies.ts',roofs=Object.keys(pins.models).filter(name=>name.startsWith('Aquarium_'));
 assert.equal(roofs.length,3);const allowed=[loader,...roofs.map(name=>pins.gamePath+'/public/belle/staged-architecture/'+name)].sort();
 assert.deepEqual(differences.map(row=>row.path).sort(),allowed,'The paired revisions must differ in exactly the three roof GLBs and their source hash literals');
 for(const row of differences){assert.equal(row.before.type,'blob');assert.equal(row.candidate.type,'blob');assert.equal(row.before.mode,row.candidate.mode);}
 const models=[];
 for(const mode of ['before','candidate'])for(const [name,sides]of Object.entries(pins.models)){
  const path=pins.gamePath+'/public/belle/staged-architecture/'+name,bytes=await readFile(resolve(mode==='before'?before:candidate,path)),pin=sides[mode];
  assert.equal(bytes.length,pin.bytes);assert.equal(sha256(bytes),pin.sha256,'Original pinned model bytes changed: '+mode+'/'+name);models.push({mode,path,bytes:bytes.length,sha256:sha256(bytes),gitBlob:gitBlob(bytes)});
 }
 const old=await readFile(resolve(before,loader)),current=await readFile(resolve(candidate,loader));let restored=current.toString('utf8');
 for(const name of roofs){const pair=pins.models[name];assert.equal(restored.split(pair.candidate.sha256).length,2);restored=restored.replace(pair.candidate.sha256,pair.before.sha256);}
 assert(Buffer.from(restored).equals(old),'More than the original three roof hash strings changed in the loader');
 assert.equal(binding.historicalRoofLoader.path,loader);assert.equal(old.length,binding.historicalRoofLoader.bytes);assert.equal(sha256(old),binding.historicalRoofLoader.sha256);assert.equal(gitBlob(old),binding.historicalRoofLoader.gitBlob);
 const remaining=aa.filter(row=>!allowed.includes(row.path));
 return {schema:1,scope:binding.scope,releaseAcceptance:false,historicalBaselinePassClaim:false,syntheticControl:true,sources:binding.sources,
  controlParent:parents[0],treeEntries:aa.length,unchangedTreeSha256:sha256(JSON.stringify(remaining)),differences,models,
  loader:{path:loader,before:{bytes:old.length,sha256:sha256(old),gitBlob:gitBlob(old)},candidate:{bytes:current.length,sha256:sha256(current),gitBlob:gitBlob(current)}},
  originalThreeHashRestorationExact:true};
}
export async function preserveApplicationPair(root,before,candidate,out){const receipt=await applicationPairReceipt(root,before,candidate);await json(resolve(out,'paired-application-source.json'),receipt);return receipt;}
export async function verifyApplicationPair(root,before,candidate,out){const saved=await readJson(resolve(out,'paired-application-source.json'));assert.deepEqual(await applicationPairReceipt(root,before,candidate),saved,'Paired application sources changed');return saved;}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const [command,...args]=process.argv.slice(2);
 if(command==='preserve'){assert.equal(args.length,3);await preserveFollowOn(...args);}
 else if(command==='pair'||command==='verify'){
  assert.equal(args.length,5);const [root,before,candidate,out,head]=args;
  await verifyFollowOn(root,out,head);
  if(command==='pair')await preserveApplicationPair(root,before,candidate,out);else await verifyApplicationPair(root,before,candidate,out);
 }else throw Error('Expected preserve, pair or verify');
 console.log(JSON.stringify({command,passed:true,scope:'repaired-matched-roof-pair',releaseAcceptance:false,historicalBaselinePassClaim:false}));
}
