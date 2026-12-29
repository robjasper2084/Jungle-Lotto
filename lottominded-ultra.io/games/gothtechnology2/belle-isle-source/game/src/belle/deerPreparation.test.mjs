import {forestClearings} from './forestDeer.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {setImmediate as tick} from 'node:timers/promises';

const world=readFileSync(new URL('./world.ts',import.meta.url),'utf8');
const beginning=" function deerHabitat(clearing?:ForestClearing){";
const ending=' const docks=';
assert.equal(world.split(beginning).length,2,'Exactly one actual released-herd state block');
const start=world.indexOf(beginning),end=world.indexOf(ending,start);
assert(end>start,'The actual herd preparation ends before dock initialization');
const actualBlock=world.slice(start,end);
assert.equal(actualBlock.split('function updateReleasedWildlife(').length,2);
const stripped=stripTypeScriptTypes(actualBlock,{mode:'strip'});
const dynamicImport="import('./deerHerd.mjs')";
assert.equal(stripped.split(dynamicImport).length,2,'Replace only the actual runtime dynamic import after stripping its type query');
const executable=stripped.replace(dynamicImport,'loadDeer()');
assert.equal(executable.replace('loadDeer()',dynamicImport),stripped,'No executable staging logic is rewritten');
// Observe the meadow's private closure without changing the update body.
const capture='if (!clearing) state=()=>({herd,stagedHerd:staged,preparingHerd:preparing});';
const observed=executable.replace('return (time',capture+'return (time');
assert.ok(observed.includes(capture));
assert.equal(observed.replace(capture,''),executable);
const evaluate=new Function('dependencies',`
 let state;
 const {forestClearings,scene,T,terrain,mergeGeometries,wildlifePreview,renderer,gpuPreparation,
  warmObjectTextures,warmLandmarkPrograms,setTimeout,loadDeer}=dependencies;
 ${observed}
 return {update:updateReleasedWildlife,state};
`);

function deferred(){
 let resolve,reject;
 const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});
 return {promise,resolve,reject};
}

function createHarness({wildlifePreview=false}={}){
 const scene={userData:{}},T={},terrain={},mergeGeometries=()=>{},renderer={};
 const imports=[],constructions=[],queue=[],textures=[],programs=[],timers=[],poses=[];
 const candidate={group:{visible:true},pose(time,distance){poses.push([time,distance]);scene.userData.herdTargets=[candidate];}};
 let colliderCreations=0;
 const gpuPreparation={run(work){
  const admission=deferred();queue.push({owner:gpuPreparation,admission});
  return admission.promise.then(work);
 }};
 const dependencies={forestClearings,scene,T,terrain,mergeGeometries,wildlifePreview,renderer,gpuPreparation,
  loadDeer(){
   imports.push(true);
   return Promise.resolve({prepareHerd:async options=>{
    constructions.push(options);colliderCreations++;
    assert.deepEqual(Object.keys(options).sort(),['T','clearing','mergeGeometries','scene','terrain']);
    assert.equal(options.clearing,undefined);
    assert.equal(options.scene,scene);assert.equal(options.T,T);
    assert.equal(options.terrain,terrain);assert.equal(options.mergeGeometries,mergeGeometries);
    return candidate;
   }});
  },
  warmObjectTextures(actualRenderer,group){
   assert.equal(actualRenderer,renderer);assert.equal(group,candidate.group);
   assert.equal(group.visible,false,'No texture upload starts with the staged herd visible');
   const completion=deferred();textures.push({actualRenderer,group,completion});return completion.promise;
  },
  warmLandmarkPrograms(actualRenderer,group,camera,actualScene){
   assert.equal(actualRenderer,renderer);assert.equal(group,candidate.group);assert.equal(actualScene,scene);
   assert.equal(group.visible,false,'No shader preparation starts with the staged herd visible');
   const completion=deferred();programs.push({actualRenderer,group,camera,actualScene,completion});return completion.promise;
  },
  setTimeout(callback,delay){timers.push({callback,delay});return timers.length;},
 };
 const actual=evaluate(dependencies);
 const update=(distance,camera,time=0)=>actual.update(time,3078+distance,13,camera);
 function assertSinglePending(attempts=1){
  assert.equal(imports.length,attempts,'Pending preparation never starts another import');
  assert.equal(constructions.length,1,'The herd is constructed only once');
  assert.equal(colliderCreations,1,'Construction-side collider registration happens once');
  assert.equal(queue.length,attempts,'Each attempt uses the one supplied shared GPU queue');
  assert(queue.every(call=>call.owner===gpuPreparation));
  assert.equal(actual.state().herd,undefined,'An unfinished candidate is not committed');
  assert.equal(actual.state().stagedHerd,candidate);
  assert.equal(candidate.group.visible,false);
  assert.equal(poses.length,0,'No unprepared herd is animated or exposed');
 }
 return {actual,update,scene,candidate,imports,constructions,queue,textures,programs,timers,poses,assertSinglePending,get colliderCreations(){return colliderCreations;}};
}

test('actual deer preparation uses the 235/130 m gates and hides one candidate through shared-queue texture and program completion',async()=>{
 const h=createHarness(),camera={name:'starting view'},laterCamera={name:'pending view'};
 h.update(300,camera);h.update(235,camera);
 assert.equal(h.imports.length,0,'The original strict 235 m preparation boundary is preserved');
 h.update(234,camera);
 for(let i=0;i<4;i++)h.update(0,laterCamera,i);
 assert.equal(h.imports.length,1,'Repeated frames cannot duplicate a pending import');
 await tick();h.assertSinglePending();
 assert.equal(h.textures.length,0,'Texture work waits for the shared queue to admit it');
 assert.equal(h.programs.length,0);
 h.update(0,laterCamera);h.assertSinglePending();
 h.queue[0].admission.resolve();await tick();
 assert.equal(h.textures.length,1);assert.equal(h.programs.length,0,'Programs wait for texture preparation');
 h.update(0,laterCamera);h.assertSinglePending();
 h.textures[0].completion.resolve();await tick();
 assert.equal(h.programs.length,1);
 assert.equal(h.programs[0].camera,camera,'Preparation uses the initiating live camera');
 assert.equal(h.programs[0].actualScene,h.scene);
 h.update(0,laterCamera);h.assertSinglePending();
 h.programs[0].completion.resolve();await tick();
 assert.equal(h.actual.state().herd,h.candidate);
 assert.equal(h.actual.state().stagedHerd,undefined);
 assert.equal(h.candidate.group.visible,false,'Completion alone does not expose the herd before the normal distance update');
 assert.equal(h.timers.length,0);
 h.scene.userData.herdTargets=['stale targets'];
 h.update(130,laterCamera,10);
 assert.equal(h.candidate.group.visible,false,'The original strict 130 m visibility boundary is preserved');
 assert.equal(h.scene.userData.herdTargets,undefined);assert.equal(h.poses.length,0);
 h.update(129,laterCamera,11);
 assert.equal(h.candidate.group.visible,true);assert.deepEqual(h.poses,[[11,129]]);
 assert.deepEqual(h.scene.userData.herdTargets,[h.candidate]);
 h.update(130,laterCamera,12);h.update(500,laterCamera,13);
 assert.equal(h.candidate.group.visible,false);assert.equal(h.scene.userData.herdTargets,undefined);
 assert.equal(h.poses.length,1);assert.equal(h.imports.length,1);assert.equal(h.colliderCreations,1);
});

for(const failureStage of ['textures','programs'])test(`actual deer preparation retains the same hidden candidate after ${failureStage} failure and the unchanged 10 s retry`,async()=>{
 const h=createHarness(),firstCamera={name:'first view'},retryCamera={name:'retry view'};
 h.update(0,firstCamera);await tick();h.assertSinglePending();
 h.queue[0].admission.resolve();await tick();
 if(failureStage==='programs'){
  h.textures[0].completion.resolve();await tick();
  assert.equal(h.programs[0].camera,firstCamera);
  h.programs[0].completion.reject(new Error('controlled shader preparation failure'));
 }else h.textures[0].completion.reject(new Error('controlled texture preparation failure'));
 await tick();h.assertSinglePending();
 assert.equal(h.actual.state().preparingHerd,true,'A failed attempt remains gated until the original retry timer fires');
 assert.equal(h.timers.length,1);assert.equal(h.timers[0].delay,10000);
 for(let i=0;i<4;i++)h.update(0,retryCamera,i);
 h.assertSinglePending();
 h.timers[0].callback();
 assert.equal(h.actual.state().preparingHerd,false);
 assert.equal(h.actual.state().stagedHerd,h.candidate,'Retry releases only the preparation gate, not the retained candidate');
 h.update(0,retryCamera,10);await tick();h.assertSinglePending(2);
 h.update(0,firstCamera,11);h.assertSinglePending(2);
 h.queue[1].admission.resolve();await tick();
 assert.equal(h.textures.length,2);h.assertSinglePending(2);
 h.textures[1].completion.resolve();await tick();
 const retryPrograms=h.programs.at(-1);
 assert.equal(retryPrograms.camera,retryCamera);assert.equal(retryPrograms.actualScene,h.scene);
 assert.equal(retryPrograms.group,h.candidate.group);h.assertSinglePending(2);
 retryPrograms.completion.resolve();await tick();
 assert.equal(h.actual.state().herd,h.candidate);assert.equal(h.actual.state().stagedHerd,undefined);
 assert.equal(h.candidate.group.visible,false);
 h.update(0,retryCamera,12);
 assert.equal(h.candidate.group.visible,true);assert.deepEqual(h.poses,[[12,0]]);
 assert.equal(h.constructions.length,1);assert.equal(h.colliderCreations,1);
 assert.equal(h.imports.length,2);assert.equal(h.queue.length,2);assert.equal(h.timers.length,1);
});

test('the actual wildlife-preview branch skips released-herd import, construction, GPU work and target changes',async()=>{
 const h=createHarness({wildlifePreview:true}),camera={name:'preview view'},existingTargets=[{name:'preview wildlife'}];
 h.scene.userData.herdTargets=existingTargets;
 for(const distance of [0,129,130,234,235,300])h.update(distance,camera);
 await tick();
 assert.equal(h.imports.length,0);assert.equal(h.constructions.length,0);assert.equal(h.colliderCreations,0);
 assert.equal(h.queue.length,0);assert.equal(h.textures.length,0);assert.equal(h.programs.length,0);
 assert.equal(h.timers.length,0);assert.equal(h.poses.length,0);
 assert.equal(h.scene.userData.herdTargets,existingTargets);
 assert.deepEqual(h.actual.state(),{herd:undefined,stagedHerd:undefined,preparingHerd:false});
});

test('approaching each forest stages just that pair and clears its targets after travel',async()=>{
 const scene={userData:{}},built=[];
 const actual=evaluate({
  forestClearings,scene,wildlifePreview:false,gpuPreparation:{run:work=>work()},
  loadDeer:async()=>({prepareHerd:async({clearing})=>{
   const group={visible:true},targets=[{id:clearing.id+'-0'},{id:clearing.id+'-1'}];
   built.push({clearing,group,targets});
   return {group,targets,pose(){}};
  }}),
  warmObjectTextures:async()=>{},warmLandmarkPrograms:async()=>{}
 });
 for(const [i,site] of forestClearings.entries()){
  actual.update(1,site.x,site.z,{});
  await tick();
  assert.equal(built.length,i+1);
  assert.equal(built[i].clearing,site);
  assert.equal(built[i].group.visible,false);
  actual.update(2,site.x,site.z,{});
  assert.equal(scene.userData.forestTargets,built[i].targets);
  assert.equal(built[i].group.visible,true);
  actual.update(3,site.x,site.z+60,{});
  assert.equal(scene.userData.forestTargets,undefined);
  actual.update(4,site.x,site.z+130,{});
  assert.equal(built[i].group.visible,false);
  assert.equal(actual.state().preparingHerd,false);
  assert.equal(scene.userData.herdTargets,undefined);
 }
});
