/** Source and served-build identity for the additive frame-target integration lane. */
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {realpathSync} from 'node:fs';
import {lstat,readFile,writeFile,mkdir} from 'node:fs/promises';
import {dirname,isAbsolute,relative,resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {sourcePin,generatedTimingReceipt,buildInventory,sha256,gitBlob,RECEIPT as LEGACY_RECEIPT} from './sustained-trace-contract.mjs';

export const FRAME_TARGET_RECEIPT='output/frame-targets/build-receipt.json';

// Vite now emits main-*.js for both the HTML entry and the lazy game.
// Demand three distinct, byte-verified responses, even when two names share a prefix.
export function verifyConsumedFrameModules(html,modules,files){
 const entries=[...html.matchAll(/<script\b[^>]*\btype="module"[^>]*\bsrc="(?:\.?\/)?(assets\/(?:index|main)-[\w-]+\.js)"[^>]*>/g)];
 assert.equal(entries.length,1,'Expected exactly one game entry in the verified HTML');
 const entry=entries[0][1];
 const verified=modules.filter(row=>{
  const expected=files.get(row.file);
  return expected&&row.status===200&&row.bytes===expected.bytes&&row.sha256&&row.sha256===expected.sha256;
 });
 assert(verified.some(row=>row.file===entry),'Missing browser-consumed HTML entry');
 for(const name of ['main','wintergarden']){
  const format=new RegExp('^assets/'+name+'-[\\w-]+\\.js$');
  assert(verified.some(row=>row.file!==entry&&format.test(row.file)),'Missing browser-consumed '+name+' module');
 }
 return entry;
}
const INPUTS='output/frame-targets/build-inputs.json';
const ORIGINALS={
 wintergarden:{path:'scripts/wintergarden-browser.mjs',gitBlob:'119ac85ab3ab947add07d5fc13e632aa127466ff'},
 sustained:{path:'scripts/sustained-ride-profile.mjs',gitBlob:'c722b5810a7693e5ece72ed00b4401e7cde7267a'},
 sustainedV3:{path:'scripts/sustained-flight-v3-profile.mjs',gitBlob:'98b3746fbee0366667bc25499fbb77503eccb33f'},
};
const git=(game,args)=>execFileSync('git',args,{cwd:game});
const workflowSha=()=>process.env.GITHUB_SHA||null;
function checkWorkflow(head){if(workflowSha())assert.equal(head,workflowSha(),'Checkout must match actual GITHUB_SHA');}
function checkUntrackedInputs(game){
 const root=git(game,['rev-parse','--show-toplevel']).toString().trim();
 const files=git(root,['ls-files','--others','--exclude-standard','-z']).toString().split('\0').filter(Boolean);
 assert.deepEqual(files,[],'Untracked nonignored inputs cannot be bound to the committed source tree');
}
async function absent(file,message){
 try{await lstat(file);}catch(error){if(error.code==='ENOENT')return;throw error;}
 assert.fail(message);
}
async function originals(game){
 const rows={};
 for(const [name,pin] of Object.entries(ORIGINALS)){
  const bytes=await readFile(resolve(game,pin.path));
  assert.equal(gitBlob(bytes),pin.gitBlob,'Original integration/acceptance script changed: '+pin.path);
  rows[name]={...pin,sha256:sha256(bytes)};
 }
 return rows;
}
function timingSource(game,head){
 // Git resolves directory aliases such as macOS /var -> /private/var. Resolve
 // both paths before comparing them, while rejecting a timing-file escape.
 const root=realpathSync(git(game,['rev-parse','--show-toplevel']).toString().trim());
 const localFile=relative(root,realpathSync(resolve(game,'../research/street-detail-stats.json')));
 assert.ok(localFile&&localFile!=='..'&&!localFile.startsWith('..'+sep)&&!isAbsolute(localFile),
  'Generated timing source must remain inside the repository');
 const file=localFile.split(sep).join('/');
 const bytes=git(game,['show',head+':'+file]);
 return {root,file,bytes};
}
async function inventory(game){
 // The generic inventory excludes its historical receipt. This lane creates no
 // receipt inside dist, so forbid that excluded path to cover every served file.
 await absent(resolve(game,'dist',LEGACY_RECEIPT),'Unexpected legacy receipt inside the frame-target build');
 const files=await buildInventory(resolve(game,'dist'));
 for(const name of ['index.html','asset-manifest.json'])assert.ok(files.some(row=>row.file===name&&row.bytes>0),'Incomplete build: '+name);
 assert.ok(!files.some(row=>row.file.startsWith('belle/staged-architecture/')),'Expected the default architecture build');
 return files;
}
async function save(game,file,value){
 await mkdir(dirname(resolve(game,file)),{recursive:true});
 await writeFile(resolve(game,file),JSON.stringify(value,null,2)+'\n');
 return value;
}

export async function writeFrameTargetBuildInputs(game){
 const pin=sourcePin(game);checkWorkflow(pin.head);
 assert.deepEqual(pin.modifiedTrackedFiles,[],'Tracked inputs must be clean before building');
 checkUntrackedInputs(game);
 await absent(resolve(game,'dist/index.html'),'A preexisting dist/index.html cannot be sealed as a fresh build');
 const originalHarnesses=await originals(game),timing=timingSource(game,pin.head);
 assert.deepEqual(await readFile(resolve(timing.root,timing.file)),timing.bytes,'Generated timing source differs from HEAD');
 return save(game,INPUTS,{...pin,workflowSha:workflowSha(),originalHarnesses,
  timingBefore:{file:timing.file,text:timing.bytes.toString(),sha256:sha256(timing.bytes)}});
}

export async function writeFrameTargetBuildReceipt(game){
 const source=sourcePin(game);checkWorkflow(source.head);
 checkUntrackedInputs(game);
 const buildInputs=JSON.parse(await readFile(resolve(game,INPUTS),'utf8'));
 assert.deepEqual(buildInputs.modifiedTrackedFiles,[],'Build did not start from clean tracked inputs');
 for(const key of ['head','tree'])assert.equal(source[key],buildInputs[key],'Checkout changed during build: '+key);
 assert.equal(buildInputs.workflowSha,workflowSha(),'Build workflow identity changed');
 const originalHarnesses=await originals(game);
 assert.deepEqual(originalHarnesses,buildInputs.originalHarnesses,'Original script identity changed during build');
 const timing=timingSource(game,source.head);
 assert.deepEqual(buildInputs.timingBefore,{file:timing.file,text:timing.bytes.toString(),sha256:sha256(timing.bytes)},'Input timing provenance mismatch');
 assert.ok(source.modifiedTrackedFiles.every(file=>file===timing.file),'Unexpected tracked build input modification');
 const generatedTiming={file:timing.file,...generatedTimingReceipt(timing.bytes,await readFile(resolve(timing.root,timing.file)))};
 const files=await inventory(game);
 return save(game,FRAME_TARGET_RECEIPT,{version:1,kind:'frame-target-integration',head:source.head,tree:source.tree,
  buildWorkflowSha:buildInputs.workflowSha,buildInputs,originalHarnesses,generatedTiming,files,defaultArchitecture:true});
}

export async function verifyFrameTargetBuildReceipt(game,receipt){
 assert.equal(receipt?.version,1,'Unsupported frame-target receipt version');
 assert.equal(receipt.kind,'frame-target-integration','Wrong build receipt kind');
 const pin=sourcePin(game);checkWorkflow(pin.head);
 assert.deepEqual(pin.modifiedTrackedFiles,[],'Frame-target checkout must be clean');
 checkUntrackedInputs(game);
 for(const key of ['head','tree'])assert.equal(pin[key],receipt[key],'Build/source receipt mismatch: '+key);
 assert.deepEqual(receipt.buildInputs?.modifiedTrackedFiles,[],'Build did not start from clean tracked inputs');
 for(const key of ['head','tree'])assert.equal(receipt.buildInputs[key],pin[key],'Clean input provenance mismatch: '+key);
 assert.equal(receipt.buildWorkflowSha,receipt.buildInputs.workflowSha,'Build workflow provenance mismatch');
 if(workflowSha())assert.equal(receipt.buildWorkflowSha,workflowSha(),'Build receipt GITHUB_SHA mismatch');
 const originalHarnesses=await originals(game);
 assert.deepEqual(receipt.originalHarnesses,originalHarnesses,'Original script receipt mismatch');
 assert.deepEqual(receipt.buildInputs.originalHarnesses,originalHarnesses,'Original script input provenance mismatch');
 const timing=timingSource(game,pin.head);
 assert.deepEqual(receipt.buildInputs.timingBefore,{file:timing.file,text:timing.bytes.toString(),sha256:sha256(timing.bytes)},'Input timing provenance mismatch');
 assert.equal(receipt.generatedTiming?.file,timing.file,'Generated timing path mismatch');
 assert.equal(receipt.generatedTiming.beforeText,timing.bytes.toString(),'Generated timing was not based on pinned source');
 const {file,...timingProof}=receipt.generatedTiming;
 assert.deepEqual(generatedTimingReceipt(timing.bytes,Buffer.from(timingProof.afterText)),timingProof,'Generated timing proof mismatch');
 assert.deepEqual(await readFile(resolve(timing.root,file)),timing.bytes,'Generated timing must be restored before verification');
 assert.equal(receipt.defaultArchitecture,true,'Expected default architecture provenance');
 assert.deepEqual(await inventory(game),receipt.files,'Served build inventory mismatch');
 return receipt;
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const action=process.argv[2],game=resolve(import.meta.dirname,'..');
 assert.ok(['--write-build-inputs','--write-build-receipt'].includes(action),'Expected --write-build-inputs or --write-build-receipt');
 const result=await (action==='--write-build-inputs'?writeFrameTargetBuildInputs:writeFrameTargetBuildReceipt)(game);
 console.log(JSON.stringify({head:result.head,tree:result.tree,files:result.files?.length??null,integrationOnly:true}));
}
