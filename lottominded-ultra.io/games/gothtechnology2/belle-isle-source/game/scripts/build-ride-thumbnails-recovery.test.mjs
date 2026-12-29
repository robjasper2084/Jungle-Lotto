/** Exercise the real generator against an existing, verified capture artifact.
 * No browser is launched and no synthetic images are created.
 * node scripts/build-ride-thumbnails-recovery.test.mjs /path/to/ride-thumbnails
 */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {copyFile,mkdir,mkdtemp,readFile,realpath,rm,symlink,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {dirname,resolve} from 'node:path';
import {test} from 'node:test';

assert(process.argv[2],'Pass the directory containing the actual PNGs and generation-receipt.json');
const sourceGame=resolve(import.meta.dirname,'..'),captures=resolve(process.argv[2]);
const original=await readFile(resolve(captures,'generation-receipt.json'));
const receipt=JSON.parse(original);
const temporary=await mkdtemp(resolve(tmpdir(),'belle-thumbnail-recovery-'));
const game=resolve(temporary,'belle-isle-source/game');
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');

async function copy(source,target){await mkdir(dirname(target),{recursive:true});await copyFile(source,target);}
await copy(resolve(sourceGame,'scripts/build-ride-thumbnails.mjs'),resolve(game,'scripts/build-ride-thumbnails.mjs'));
for(const path of Object.keys(receipt.sourceHashes))await copy(resolve(sourceGame,path),resolve(game,path));
for(const path of Object.keys(receipt.modelInputs)){
 const relative=path.startsWith('/src/')||path.startsWith('/public/')?'.'+path:'public'+path;
 await copy(resolve(sourceGame,relative),resolve(game,relative));
}
await symlink(await realpath(resolve(sourceGame,'node_modules')),resolve(game,'node_modules'),'dir');

let sequence=0;
async function runCase(change,environment={}){
 const directory=resolve(temporary,'case-'+sequence++),input=resolve(directory,'captures'),output=resolve(directory,'output');
 await mkdir(input,{recursive:true});
 for(const tile of receipt.tiles)await copyFile(resolve(captures,tile.filename),resolve(input,tile.filename));
 const candidate=structuredClone(receipt);
 await change?.(candidate,input);
 await writeFile(resolve(input,'generation-receipt.json'),JSON.stringify(candidate,null,2)+'\n');
 const env=Object.fromEntries(Object.entries(process.env).filter(([key])=>!key.startsWith('BELLE_THUMBNAIL_')));
 const result=spawnSync(process.execPath,[resolve(game,'scripts/build-ride-thumbnails.mjs'),'--pack-captures',input],{cwd:game,env:{...env,BELLE_THUMBNAIL_OUTPUT:output,...environment},encoding:'utf8',timeout:60000,maxBuffer:4*1024*1024});
 assert.ifError(result.error);
 const report=JSON.parse(await readFile(resolve(output,'packing-recovery-receipt.json'),'utf8'));
 return {input,output,report,status:result.status,stdout:result.stdout,stderr:result.stderr};
}

await test('capture recovery validations',async t=>{
 t.after(()=>rm(temporary,{recursive:true,force:true}));
await t.test('packs all seven actual captures losslessly and preserves the original failure record',async()=>{
 const result=await runCase();
 assert.equal(result.status,0,result.stderr+result.stdout);assert.equal(result.report.passed,true);
 assert.equal(result.report.atlas.pixelExact,true);assert.equal(result.report.atlas.decodedRgbaBytes,4887040);
 assert.equal(result.report.tiles.length,7);assert.equal(result.report.sourceRevision,receipt.sourceRevision);
 assert.equal(result.report.capture.originalPassed,receipt.passed);assert.deepEqual(result.report.capture.originalErrors,receipt.errors);
 assert.deepEqual(result.report.sourceHashes,receipt.sourceHashes);
 const inputReceipt=await readFile(resolve(result.input,'generation-receipt.json'));
 assert.equal(hash(await readFile(resolve(result.output,'capture-generation-receipt.json'))),hash(inputReceipt));
 assert.equal(hash(await readFile(resolve(game,'src/belle/assets/ride-thumbnails.capture-receipt.json'))),hash(inputReceipt));
 assert.equal(hash(await readFile(resolve(game,'src/belle/assets/ride-thumbnails.webp'))),result.report.atlas.sha256);
});

const cases=[
 ['rejects a changed PNG',async(_receipt,input)=>{const path=resolve(input,'onewheel.png'),bytes=await readFile(path);bytes[bytes.length-1]^=1;await writeFile(path,bytes);},/onewheel PNG hash differs/],
 ['rejects different preview sources',candidate=>{candidate.sourceHashes['src/belle/ridePreview.ts']='0'.repeat(64);},/preview sources differ/],
 ['rejects changed crop order',candidate=>{candidate.manifest.vehicles.reverse();},/tile layout\/order differs/],
 ['rejects missing vehicle capture',candidate=>{candidate.tiles.pop();},/Every expected vehicle/],
 ['rejects a browser error instead of treating it as packaging failure',candidate=>{candidate.errors.push('WebGL context lost during rendering');},/rendering or unsupported failure/],
 ['rejects absent GPU completion evidence',candidate=>{delete candidate.tiles[0].gpu.completedAt;},/Missing GPU completion evidence/],
 ['rejects a changed recorded model input',candidate=>{candidate.modelInputs[Object.keys(candidate.modelInputs)[0]].sha256='0'.repeat(64);},/model-input hash differs/],
 ['rejects a model-input path traversal',candidate=>{candidate.modelInputs['/%2e%2e/escape.json']={bytes:1,sha256:'0'.repeat(64)};},/Invalid local model request/],
];
for(const[name,change,expected]of cases)await t.test(name,async()=>{
 const before=hash(await readFile(resolve(game,'src/belle/assets/ride-thumbnails.webp')));
 const result=await runCase(change);assert.equal(result.status,1);assert.equal(result.report.passed,false);
 assert.match(result.report.errors.join('\n'),expected);
 assert.equal(hash(await readFile(resolve(game,'src/belle/assets/ride-thumbnails.webp'))),before,'Rejected evidence must not replace the published atlas');
});

await t.test('enforces the capture receipt evidence pin',async()=>{
 const result=await runCase(undefined,{BELLE_THUMBNAIL_CAPTURE_RECEIPT_SHA256:'0'.repeat(64)});
 assert.equal(result.status,1);assert.match(result.report.errors.join('\n'),/Capture receipt hash differs/);
});
await t.test('enforces the captured source revision evidence pin',async()=>{
 const result=await runCase(undefined,{BELLE_THUMBNAIL_SOURCE_REVISION:'0'.repeat(40)});
 assert.equal(result.status,1);assert.match(result.report.errors.join('\n'),/Captured source revision differs/);
});

});
