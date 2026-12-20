import assert from 'node:assert/strict';
import {test} from 'node:test';
import {execFileSync} from 'node:child_process';
import {mkdtemp,readFile,writeFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {resolve} from 'node:path';
import {RECEIPT,verifyBuildReceipt} from './sustained-trace-contract.mjs';
import {RIVER_FLAGS,RIVER_VARIANT,assertRiverFlags,assertRiverAssets,writeRiverBuildInputs,writeRiverBuildReceipt,verifyRiverBuildReceipt,verifyLaneBuildReceipt} from './onewheel-trace-build.mjs';

test('require exact Detroit River opt-in flags, not default or different Vite flags',()=>{
 assert.deepEqual(assertRiverFlags(RIVER_FLAGS),RIVER_FLAGS);
 for(const key of Object.keys(RIVER_FLAGS)){
  assert.throws(()=>assertRiverFlags({...RIVER_FLAGS,[key]:undefined}));
  assert.throws(()=>assertRiverFlags({...RIVER_FLAGS,[key]:'0'}));
 }
 assert.throws(()=>assertRiverFlags({...RIVER_FLAGS,VITE_OTHER_PREVIEW:'1'}));
 assert.throws(()=>assertRiverFlags({...RIVER_FLAGS,BELLE_PAGES_OTHER_ASSETS:'1'}));
});
test('require complete staged opt-in inventory, not a default build',()=>{
 const base=[{file:'index.html'},{file:'asset-manifest.json'}];
 assert.throws(()=>assertRiverAssets(base));
 assert.throws(()=>assertRiverAssets([{file:'belle/staged-architecture/model.glb'}]));
 assert.doesNotThrow(()=>assertRiverAssets([...base,{file:'belle/staged-architecture/model.glb'}]));
});
async function fixture(t){
 const root=await mkdtemp(resolve(tmpdir(),'belle-onewheel-receipt-'));
 t.after(()=>rm(root,{force:true,recursive:true}));
 const game=resolve(root,'game'),timing=resolve(root,'research/street-detail-stats.json');
 await mkdir(resolve(game,'scripts'),{recursive:true});
 await mkdir(resolve(root,'research'),{recursive:true});
 await writeFile(resolve(game,'scripts/sustained-ride-profile.mjs'),await readFile(resolve(import.meta.dirname,'sustained-ride-profile.mjs')));
 const originalTiming='{"buildMs":1,"roadCount":7}\n',newTiming='{"buildMs":2,"roadCount":7}\n';
 await writeFile(timing,originalTiming);
 const git=args=>execFileSync('git',args,{cwd:root,encoding:'utf8'}).trim();
 git(['init','-q']);git(['add','.']);git(['-c','user.name=Trace test','-c','user.email=trace@example.invalid','commit','-qm','exact test fixture']);
 const head=git(['rev-parse','HEAD']),env={...RIVER_FLAGS,GITHUB_SHA:head};
 await writeRiverBuildInputs(game,env);
 const dist=resolve(game,'dist');
 await mkdir(resolve(dist,'belle/staged-architecture'),{recursive:true});
 await writeFile(resolve(dist,'index.html'),'<html>test</html>');
 await writeFile(resolve(dist,'asset-manifest.json'),'{}');
 const geometry=resolve(dist,'belle/staged-architecture/model.glb');
 await writeFile(geometry,'original geometry');
 await writeFile(timing,newTiming);
 const receipt=await writeRiverBuildReceipt(game,env);
 await writeFile(timing,originalTiming); // Separate native checkout is clean.
 return {game,root,env,head,receipt,geometry,timing,originalTiming,newTiming,dist};
}
test('River receipt pins clean built source, original driver, exact flags and every asset',async t=>{
 const f=await fixture(t);
 const verified=await verifyRiverBuildReceipt(f.game,f.receipt,f.env);
 assert.equal(verified.head,f.head);
 assert.equal(verified.variant,RIVER_VARIANT);
 assert.equal(verified.defaultArchitecture,false);
 assert.deepEqual(verified.flags,RIVER_FLAGS);
 assert.equal(verified.files.length,3);
 assert.ok(verified.generatedTiming.onlyBuildMsChanged);
 assert.deepEqual(JSON.parse(await readFile(resolve(f.dist,RECEIPT),'utf8')),f.receipt);
 // A default-only verifier must reject this staged scene.
 await assert.rejects(()=>verifyBuildReceipt(f.game,f.receipt));
 await assert.rejects(()=>verifyLaneBuildReceipt(f.game,'diagnostic',f.receipt));
});
test('River receipt fails on source, flag, timing, harness or byte substitutions',async t=>{
 const f=await fixture(t);
 for(const change of [
  r=>{r.buildWorkflowSha='wrong';},
  r=>{r.tree='wrong';},
  r=>{r.flags.VITE_BELLE_RIVER_REALISM='0';},
  r=>{r.variant='default';},
  r=>{r.buildInputs.flags.VITE_STAGED_BELLE_ARCHITECTURE='0';},
  r=>{r.generatedTiming.beforeText='{}';},
  r=>{r.harness.gitBlob='wrong';},
  r=>{r.files[0].sha256='wrong';}
 ]){
  const updated=structuredClone(f.receipt);change(updated);
  await assert.rejects(()=>verifyRiverBuildReceipt(f.game,updated,f.env));
 }
 await assert.rejects(()=>verifyRiverBuildReceipt(f.game,f.receipt,{...f.env,GITHUB_SHA:'wrong'}));
 await writeFile(f.geometry,'substituted geometry');
 await assert.rejects(()=>verifyRiverBuildReceipt(f.game,f.receipt,f.env));
 await writeFile(f.geometry,'original geometry');
 await writeFile(f.timing,f.newTiming);
 await assert.rejects(()=>verifyRiverBuildReceipt(f.game,f.receipt,f.env));
 await writeFile(f.timing,f.originalTiming);
 const harness=resolve(f.game,'scripts/sustained-ride-profile.mjs');
 await writeFile(harness,'modified protected harness');
 await assert.rejects(()=>verifyRiverBuildReceipt(f.game,f.receipt,f.env));
});
