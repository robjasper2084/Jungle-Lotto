import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtemp,mkdir,readFile,writeFile,rm,symlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {resolve} from 'node:path';
import {FRAME_TARGET_RECEIPT,writeFrameTargetBuildInputs,writeFrameTargetBuildReceipt,verifyFrameTargetBuildReceipt} from './frame-target-build.mjs';

async function fixture(run){
 const root=await mkdtemp(resolve(tmpdir(),'belle-frame-target-build-')),game=resolve(root,'app/game');
 const originalSha=process.env.GITHUB_SHA;
 const git=args=>execFileSync('git',args,{cwd:root,stdio:['ignore','pipe','pipe']});
 try{
  await mkdir(resolve(game,'scripts'),{recursive:true});await mkdir(resolve(root,'app/research'));
  for(const name of ['wintergarden-browser.mjs','sustained-ride-profile.mjs','sustained-hover-v3-profile.mjs'])await writeFile(resolve(game,'scripts',name),await readFile(new URL(name,import.meta.url)));
  await writeFile(resolve(root,'.gitignore'),'app/game/dist/\napp/game/output/\n');
  await writeFile(resolve(root,'app/research/street-detail-stats.json'),JSON.stringify({buildMs:10,boxes:46034}));
  await writeFile(resolve(game,'source.txt'),'unchanged source');
  git(['init','-q']);git(['add','.']);
  git(['-c','user.name=Frame target fixture','-c','user.email=frame-target@example.invalid','commit','-qm','Fixture','--no-gpg-sign']);
  process.env.GITHUB_SHA=git(['rev-parse','HEAD']).toString().trim();
  const timing=resolve(root,'app/research/street-detail-stats.json');
  const build=async()=>{
   await mkdir(resolve(game,'dist/assets'),{recursive:true});
   await writeFile(resolve(game,'dist/index.html'),'<script type="module" src="./assets/main.js"></script>');
   await writeFile(resolve(game,'dist/assets/main.js'),'export const fixture=true;');
   await writeFile(resolve(game,'dist/asset-manifest.json'),'["assets/main.js"]');
   await writeFile(timing,JSON.stringify({buildMs:12,boxes:46034}));
  };
  const restore=()=>git(['restore','--','app/research/street-detail-stats.json']);
  await run({root,game,git,timing,build,restore});
 }finally{
  if(originalSha===undefined)delete process.env.GITHUB_SHA;else process.env.GITHUB_SHA=originalSha;
  await rm(root,{recursive:true,force:true});
 }
}

test('fresh default build verifies source, original scripts, every served file, and restored timing',async()=>fixture(async({game,build,restore})=>{
 const input=await writeFrameTargetBuildInputs(game);await build();
 const receipt=await writeFrameTargetBuildReceipt(game);
 assert.equal(receipt.head,input.head);assert.equal(receipt.tree,input.tree);
 assert.equal(receipt.buildWorkflowSha,process.env.GITHUB_SHA);
 assert.equal(receipt.originalHarnesses.sustained.path,'scripts/sustained-ride-profile.mjs');
 assert.equal(receipt.originalHarnesses.sustained.gitBlob,'c722b5810a7693e5ece72ed00b4401e7cde7267a');
 assert.equal(receipt.originalHarnesses.hoverV3.path,'scripts/sustained-hover-v3-profile.mjs');
 assert.equal(receipt.originalHarnesses.hoverV3.gitBlob,'98b3746fbee0366667bc25499fbb77503eccb33f');
 assert.equal(receipt.originalHarnesses.wintergarden.gitBlob,'119ac85ab3ab947add07d5fc13e632aa127466ff');
 assert.equal(receipt.files.length,3);
 assert.deepEqual(JSON.parse(await readFile(resolve(game,FRAME_TARGET_RECEIPT),'utf8')),receipt);
 await assert.rejects(verifyFrameTargetBuildReceipt(game,receipt),/must be clean/);
 restore();assert.equal(await verifyFrameTargetBuildReceipt(game,receipt),receipt);
}));

test('a directory alias preserves committed timing identity through build and verification',async()=>fixture(async({root,game,build,restore})=>{
 const aliases=await mkdtemp(resolve(tmpdir(),'belle-frame-target-alias-'));
 try{
  await symlink(root,resolve(aliases,'checkout'),'dir');
  const aliasGame=resolve(aliases,'checkout/app/game');
  const input=await writeFrameTargetBuildInputs(aliasGame);await build();
  const receipt=await writeFrameTargetBuildReceipt(aliasGame);restore();
  assert.equal(input.timingBefore.file,'app/research/street-detail-stats.json');
  assert.equal(receipt.generatedTiming.file,input.timingBefore.file);
  assert.equal(await verifyFrameTargetBuildReceipt(aliasGame,receipt),receipt);
  assert.equal(await verifyFrameTargetBuildReceipt(game,receipt),receipt);
 }finally{await rm(aliases,{recursive:true,force:true});}
}));

test('a tracked timing symlink outside the repository is rejected before recording provenance',async()=>fixture(async({game,timing,git})=>{
 const external=await mkdtemp(resolve(tmpdir(),'belle-frame-target-external-'));
 try{
  const outside=resolve(external,'street-detail-stats.json');
  await writeFile(outside,await readFile(timing));await rm(timing);await symlink(outside,timing);
  git(['add','.']);git(['-c','user.name=Frame target fixture','-c','user.email=frame-target@example.invalid','commit','-qm','External timing symlink','--no-gpg-sign']);
  process.env.GITHUB_SHA=git(['rev-parse','HEAD']).toString().trim();
  await assert.rejects(writeFrameTargetBuildInputs(game),/Generated timing source must remain inside the repository/);
 }finally{await rm(external,{recursive:true,force:true});}
}));

test('a stale build cannot receive fresh input provenance',async()=>fixture(async({game,build,restore})=>{
 await build();restore();
 await assert.rejects(writeFrameTargetBuildInputs(game),/preexisting dist\/index.html/);
}));

test('untracked nonignored source is rejected before build, sealing, and verification',async()=>fixture(async({game,build,restore})=>{
 const untracked=resolve(game,'untracked-shader.glsl');
 await writeFile(untracked,'void main() {}');
 await assert.rejects(writeFrameTargetBuildInputs(game),/Untracked nonignored inputs/);
 await rm(untracked);await writeFrameTargetBuildInputs(game);await build();
 await writeFile(untracked,'void main() {}');
 await assert.rejects(writeFrameTargetBuildReceipt(game),/Untracked nonignored inputs/);
 await rm(untracked);const receipt=await writeFrameTargetBuildReceipt(game);restore();
 await writeFile(untracked,'void main() {}');
 await assert.rejects(verifyFrameTargetBuildReceipt(game,receipt),/Untracked nonignored inputs/);
 await rm(untracked);await verifyFrameTargetBuildReceipt(game,receipt);
}));

test('dirty or changed source and a different workflow identity are rejected',async()=>fixture(async({game,build,restore,git})=>{
 await writeFile(resolve(game,'source.txt'),'dirty');
 await assert.rejects(writeFrameTargetBuildInputs(game),/must be clean/);
 git(['restore','--','app/game/source.txt']);
 await writeFrameTargetBuildInputs(game);await build();
 await writeFile(resolve(game,'source.txt'),'changed during build');
 await assert.rejects(writeFrameTargetBuildReceipt(game),/Unexpected tracked/);
 git(['restore','--','app/game/source.txt']);
 const receipt=await writeFrameTargetBuildReceipt(game);restore();
 process.env.GITHUB_SHA='0'.repeat(40);
 await assert.rejects(verifyFrameTargetBuildReceipt(game,receipt),/GITHUB_SHA/);
 process.env.GITHUB_SHA=receipt.head;
 git(['-c','user.name=Frame target fixture','-c','user.email=frame-target@example.invalid','commit','--allow-empty','-qm','Changed head','--no-gpg-sign']);
 process.env.GITHUB_SHA=git(['rev-parse','HEAD']).toString().trim();
 await assert.rejects(verifyFrameTargetBuildReceipt(game,receipt),/mismatch: head/);
 await assert.rejects(writeFrameTargetBuildReceipt(game),/Checkout changed during build/);
}));

test('asset mutation, addition, and omission fail full inventory comparison',async()=>fixture(async({game,build,restore})=>{
 await writeFrameTargetBuildInputs(game);await build();const receipt=await writeFrameTargetBuildReceipt(game);restore();
 const main=resolve(game,'dist/assets/main.js'),original=await readFile(main);
 await writeFile(main,'export const fixture=void;');
 await assert.rejects(verifyFrameTargetBuildReceipt(game,receipt),/inventory mismatch/);
 await writeFile(main,original);await writeFile(resolve(game,'dist/extra.txt'),'unexpected');
 await assert.rejects(verifyFrameTargetBuildReceipt(game,receipt),/inventory mismatch/);
 await rm(resolve(game,'dist/extra.txt'));await rm(main);
 await assert.rejects(verifyFrameTargetBuildReceipt(game,receipt),/inventory mismatch/);
}));

test('non-timing generated changes and forged timing proofs are rejected',async()=>fixture(async({game,timing,build,restore})=>{
 await writeFrameTargetBuildInputs(game);await build();
 await writeFile(timing,JSON.stringify({buildMs:12,boxes:1}));
 await assert.rejects(writeFrameTargetBuildReceipt(game),/changed beyond buildMs/);
 await writeFile(timing,JSON.stringify({buildMs:12,boxes:46034}));
 const receipt=await writeFrameTargetBuildReceipt(game);restore();
 const forged=structuredClone(receipt);forged.generatedTiming.afterSha256='0'.repeat(64);
 await assert.rejects(verifyFrameTargetBuildReceipt(game,forged),/timing proof mismatch/);
}));

test('changed original harnesses, staged assets, missing build files, and symlinks fail closed',async()=>fixture(async({game,build,restore,git})=>{
 for(const name of ['wintergarden-browser.mjs','sustained-ride-profile.mjs','sustained-hover-v3-profile.mjs']){
  const harness=resolve(game,'scripts',name);await writeFile(harness,'changed');
  git(['add','.']);git(['-c','user.name=Frame target fixture','-c','user.email=frame-target@example.invalid','commit','-qm','Changed original','--no-gpg-sign']);
  process.env.GITHUB_SHA=git(['rev-parse','HEAD']).toString().trim();
  await assert.rejects(writeFrameTargetBuildInputs(game),error=>error.message.includes('Original integration/acceptance script changed: scripts/'+name));
  git(['reset','--hard','HEAD~1']);process.env.GITHUB_SHA=git(['rev-parse','HEAD']).toString().trim();
 }
 await writeFrameTargetBuildInputs(game);await build();
 await mkdir(resolve(game,'dist/belle/staged-architecture'),{recursive:true});
 await writeFile(resolve(game,'dist/belle/staged-architecture/manifest.json'),'{}');
 await assert.rejects(writeFrameTargetBuildReceipt(game),/default architecture/);
 await rm(resolve(game,'dist/belle'),{recursive:true});
 await rm(resolve(game,'dist/asset-manifest.json'));
 await assert.rejects(writeFrameTargetBuildReceipt(game),/Incomplete build/);
 await writeFile(resolve(game,'dist/asset-manifest.json'),'[]');
 await symlink('assets/main.js',resolve(game,'dist/copied.js'));
 await assert.rejects(writeFrameTargetBuildReceipt(game),/symlink/);
 restore();
}));
