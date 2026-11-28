import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFile,writeFile,mkdtemp,mkdir,cp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {assertPinDelta,assertCoreDelta,policyReceipt,preserveFollowOn,verifyFollowOn,applicationPairReceipt} from './provenance.mjs';
import {originalBundle,supplementalBundle,originalWorkflow,executedWorkflow,followOnWorkflow} from './workflow.mjs';

const root=resolve(fileURLToPath(new URL('../../../',import.meta.url))),readJson=async path=>JSON.parse(await readFile(path,'utf8'));
const selectedPins=await readJson(resolve(root,originalBundle,'pins.json')),binding=await readJson(resolve(root,supplementalBundle,'binding.json'));
const historicalPins=await readJson(resolve(root,supplementalBundle,'historical/pins.json'));
const originalYaml=await readFile(resolve(root,supplementalBundle,'historical/workflow.yml'),'utf8');
const git=(path,args)=>execFileSync('git',args,{cwd:path,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
const commit=(path,amend=false)=>{git(path,['add','-A']);git(path,['-c','user.name=Diagnostic Contract','-c','user.email=diagnostic-contract@example.invalid','commit','--quiet',...(amend?['--amend']:[]),'-m','Immutable test fixture']);return {head:git(path,['rev-parse','HEAD']),tree:git(path,['rev-parse','HEAD^{tree}'])};};
const writeJson=(path,value)=>writeFile(path,JSON.stringify(value,null,2)+'\n');

async function fixture(){
 const directory=await mkdtemp(resolve(tmpdir(),'repaired-roof-provenance-')),original=resolve(directory,'original'),selected=resolve(directory,'selected'),out=resolve(directory,'evidence');
 await mkdir(resolve(original,'.github/workflows'),{recursive:true});await cp(resolve(root,originalBundle),resolve(original,originalBundle),{recursive:true});
 await writeFile(resolve(original,originalWorkflow),originalYaml);await cp(resolve(root,supplementalBundle,'historical/pins.json'),resolve(original,originalBundle,'pins.json'));git(original,['init','--quiet']);const originalSource=commit(original);
 git(directory,['clone','--quiet','--no-hardlinks','--local',original,selected]);await cp(resolve(root,originalBundle),resolve(selected,originalBundle),{recursive:true});
 await cp(resolve(root,supplementalBundle),resolve(selected,supplementalBundle),{recursive:true});
 const configured={...binding,originalDiagnostic:originalSource};await writeJson(resolve(selected,supplementalBundle,'binding.json'),configured);
 await writeFile(resolve(selected,executedWorkflow),followOnWorkflow(originalYaml,historicalPins,configured));const selectedSource=commit(selected);
 return {directory,original,selected,out,head:selectedSource.head,binding:configured};
}

test('only exact source identities change while original archive, models, cameras, construction and helper pins remain binding',()=>{
 assertPinDelta(historicalPins,selectedPins,binding);
 const changes=[p=>p.artifact.bytes++,p=>p.viewport.width++,p=>p.construction.seed='unreviewed',
  p=>p.models[Object.keys(p.models)[0]].before.sha256='0'.repeat(64),p=>p.helpers[Object.keys(p.helpers)[0]].sha256='0'.repeat(64),
  p=>p.nativeBeforeEvidence.views[0].camera.projection.fov++];
 for(const change of changes){const modified=structuredClone(selectedPins);change(modified);assert.throws(()=>assertPinDelta(historicalPins,modified,binding),/Only the two selected source identities/);}
});

test('every original implementation and test file remains exact, with no added comparator modules',()=>{
 const old={files:[{path:'contract.mjs',bytes:1,sha256:'original'},{path:'contract.test.mjs',bytes:2,sha256:'test'},{path:'pins.json',bytes:3,sha256:'old-pins'}]};
 const next=structuredClone(old);next.files[2].sha256='new-pins';assertCoreDelta(old,next);
 for(const index of [0,1]){const changed=structuredClone(next);changed.files[index].sha256='changed';assert.throws(()=>assertCoreDelta(old,changed),/Original comparison or test bytes changed/);}
 const extra=structuredClone(next);extra.files.push({path:'replacement.mjs',bytes:1,sha256:'extra'});assert.throws(()=>assertCoreDelta(old,extra),/module membership changed/);
});

test('the actual follow-on workflow is exactly the declared transformation of the original native workflow',async()=>{
 const actual=await readFile(resolve(root,executedWorkflow),'utf8');assert.equal(actual,followOnWorkflow(originalYaml,historicalPins,binding));
 for(const text of ['runs-on: macos-15','timeout-minutes: 45','timeout-minutes: 30',
  'node "$bundle/driver.mjs" "$GITHUB_WORKSPACE/before" "$GITHUB_WORKSPACE/candidate" "$GITHUB_WORKSPACE/shared-assets" "$out"',
  'gh api repos/robjasper2084/Jungle-Lotto/actions/artifacts/15149060140/zip'])assert(actual.includes(text));
 assert(!actual.includes('workflow_dispatch'));assert(actual.includes(binding.sources.before.head));assert(actual.includes(binding.sources.candidate.head));
 assert.equal((actual.match(/persist-credentials: false/g)||[]).length,3);assert.equal((actual.match(/uses: actions\/checkout@v4/g)||[]).length,3);
 assert(actual.includes('fetch-depth: 2'));assert(actual.includes("github.event.pull_request.head.ref == 'upgrade-redesign-pr248-roof-comparison-20261126'"));
});

test('selected source, historical source, and the actually executed new workflow are all archived and mutation-checked',async()=>{
 const f=await fixture();
 try{
  const saved=await preserveFollowOn(f.selected,f.out,f.head);assert.equal(saved.originalComparisonAndTestsUnchanged,true);assert.equal(saved.originalContractCommandContext,'selected-diagnostic-and-executed-workflow');
  assert.equal(saved.originalWorkflow.path,originalWorkflow);assert.equal(saved.executedWorkflow.path,executedWorkflow);
  for(const path of ['follow-on-workflow.yml','follow-on-source/workflow.mjs','historical-diagnostic/workflow.yml','diagnostic-source/contract.mjs']){
   const file=resolve(f.out,path),bytes=await readFile(file);await writeFile(file,Buffer.concat([bytes,Buffer.from('\nchanged')]));
   await assert.rejects(verifyFollowOn(f.selected,f.out,f.head));await writeFile(file,bytes);
  }
  await verifyFollowOn(f.selected,f.out,f.head);
 }finally{await rm(f.directory,{recursive:true,force:true});}
});

test('even newly committed comparator, protected-pin and deadline edits fail the explicit follow-on policy',async()=>{
 const f=await fixture();
 try{
  const cases=[
   {path:originalBundle+'/contract.mjs',change:text=>text+'\n// changed predicate source\n',error:/Original comparison or test bytes changed/},
   {path:originalBundle+'/pins.json',change:text=>{const p=JSON.parse(text);p.artifact.bytes++;return JSON.stringify(p,null,2)+'\n';},error:/Only the two selected source identities/},
   {path:executedWorkflow,change:text=>text.replace('timeout-minutes: 45','timeout-minutes: 46'),error:/Follow-on workflow changed beyond/},
   {path:supplementalBundle+'/historical/pins.json',change:text=>text+'\n',error:/Historical source-pin snapshot differs/},
   {path:supplementalBundle+'/historical/workflow.yml',change:text=>text+'\n',error:/Historical workflow snapshot differs/}
  ];
  for(const row of cases){
   const path=resolve(f.selected,row.path),before=await readFile(path,'utf8');await writeFile(path,row.change(before));const changed=commit(f.selected,true);
   await assert.rejects(policyReceipt(f.selected,changed.head),row.error);await writeFile(path,before);commit(f.selected,true);
  }
 }finally{await rm(f.directory,{recursive:true,force:true});}
});

test('the whole-tree application gate rejects unrelated edits before any fixture or native rendering',async()=>{
 const f=await fixture();
 try{
  const candidate=resolve(f.directory,'app-candidate'),before=resolve(f.directory,'app-before'),game=selectedPins.gamePath;
  await mkdir(resolve(candidate,game,'src/belle'),{recursive:true});await mkdir(resolve(candidate,game,'public/belle/staged-architecture'),{recursive:true});
  for(const name of Object.keys(selectedPins.models))await writeFile(resolve(candidate,game,'public/belle/staged-architecture',name),'candidate '+name);
  await writeFile(resolve(candidate,game,'src/belle/stagedLandmarkStudies.ts'),Object.values(selectedPins.models).map(v=>v.candidate.sha256).join('\n'));
  await writeFile(resolve(candidate,'unrelated.txt'),'original');git(candidate,['init','--quiet']);const c=commit(candidate);
  git(f.directory,['clone','--quiet','--no-hardlinks','--local',candidate,before]);
  for(const name of Object.keys(selectedPins.models).filter(name=>name.startsWith('Aquarium_')))await writeFile(resolve(before,game,'public/belle/staged-architecture',name),'before '+name);
  const loader=resolve(before,game,'src/belle/stagedLandmarkStudies.ts');let text=await readFile(loader,'utf8');
  for(const [name,pin]of Object.entries(selectedPins.models))if(name.startsWith('Aquarium_'))text=text.replace(pin.candidate.sha256,pin.before.sha256);
  await writeFile(loader,text);await writeFile(resolve(before,'unrelated.txt'),'unreviewed extra change');const b=commit(before);
  const configured={...f.binding,sources:{before:b,candidate:c}};await writeJson(resolve(f.selected,supplementalBundle,'binding.json'),configured);await writeJson(resolve(f.selected,originalBundle,'pins.json'),{...selectedPins,sources:configured.sources});
  await assert.rejects(applicationPairReceipt(f.selected,before,candidate),/must differ in exactly the three roof GLBs/);
 }finally{await rm(f.directory,{recursive:true,force:true});}
});
