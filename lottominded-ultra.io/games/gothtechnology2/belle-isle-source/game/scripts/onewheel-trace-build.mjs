/** Exact scene-build provenance for the two supplemental native ride lanes.
 * Keep the existing protected phone/default trace receipt contract intact.
 * The Detroit River acceptance build has eight opt-in flags and staged assets;
 * it must NOT be confused with a default-scene full ride.
 */
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {relative,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {buildInventory,generatedTimingReceipt,gitBlob,ORIGINAL_HARNESS_BLOB,RECEIPT,sha256,sourcePin,verifyBuildReceipt} from './sustained-trace-contract.mjs';

export const RIVER_FLAGS=Object.freeze({
 BELLE_PAGES_DISTRICT_ASSETS:'1',VITE_POLYHAVEN_ROCK_PREVIEW:'1',VITE_JEFFERSON_ECOLOGY_PREVIEW:'1',
 VITE_BELLE_LIVING_ISLAND_PREVIEW:'1',VITE_BELLE_SPATIAL_AUDIO_PREVIEW:'1',VITE_STAGED_BELLE_ARCHITECTURE:'1',
 VITE_BELLE_WILDLIFE_PREVIEW:'1',VITE_BELLE_RIVER_REALISM:'1',
});
export const RIVER_VARIANT='detroit-river-opt-in',DEFAULT_VARIANT='default';
const inputPath='output/onewheel-render-trace/river-build-inputs.json';
const script=fileURLToPath(import.meta.url),game=resolve(import.meta.dirname,'..');
const git=(game,args)=>execFileSync('git',args,{cwd:game,encoding:'utf8'}).trim();
const readJson=async file=>JSON.parse(await readFile(file,'utf8'));
const writeJson=async(file,value)=>writeFile(file,JSON.stringify(value,null,2)+'\n');

export function assertRiverFlags(env){
 assert.deepEqual(Object.fromEntries(Object.keys(RIVER_FLAGS).map(key=>[key,env[key]])),RIVER_FLAGS,
  'Detroit River opt-in build must use exactly the eight original production-detail flags');
 const unexpected=Object.keys(env).filter(key=>(key.startsWith('VITE_')||key.startsWith('BELLE_PAGES_'))&&!(key in RIVER_FLAGS));
 assert.deepEqual(unexpected,[],'Unexpected scene build flags');
 return {...RIVER_FLAGS};
}
export function assertRiverAssets(files){
 assert.ok(files.some(row=>row.file==='index.html')&&files.some(row=>row.file==='asset-manifest.json'),'Incomplete build');
 assert.ok(files.some(row=>row.file.startsWith('belle/staged-architecture/')),'Expected staged architecture assets in the Detroit River opt-in build');
}
async function protectedHarness(game){
 const bytes=await readFile(resolve(game,'scripts/sustained-ride-profile.mjs'));
 const hash=gitBlob(bytes);assert.equal(hash,ORIGINAL_HARNESS_BLOB,'Original 90-second harness changed');
 return {gitBlob:hash,sha256:sha256(bytes)};
}
function timingPath(game){
 const root=git(game,['rev-parse','--show-toplevel']);
 return {root,file:relative(root,resolve(game,'../research/street-detail-stats.json')).split('\\').join('/')};
}
function checkRunSha(pin,env){
 assert.equal(pin.head,env.GITHUB_SHA,'Build/checkout must match original GITHUB_SHA');
}
export async function writeRiverBuildInputs(game,env=process.env){
 const source=sourcePin(game);
 assert.deepEqual(source.modifiedTrackedFiles,[],'Tracked inputs must be clean before building');
 checkRunSha(source,env);await protectedHarness(game);
 const inputs={...source,variant:RIVER_VARIANT,flags:assertRiverFlags(env)};
 await mkdir(resolve(game,'output/onewheel-render-trace'),{recursive:true});
 await writeJson(resolve(game,inputPath),inputs);return inputs;
}
export async function makeRiverBuildReceipt(game,env=process.env){
 const pin=sourcePin(game),harness=await protectedHarness(game),flags=assertRiverFlags(env);
 checkRunSha(pin,env);
 const inputs=await readJson(resolve(game,inputPath));
 assert.deepEqual(inputs,{...pin,modifiedTrackedFiles:[],variant:RIVER_VARIANT,flags},'Pre-build source or flags changed');
 const {root,file}=timingPath(game);
 assert.ok(pin.modifiedTrackedFiles.every(path=>path===file),'Unexpected tracked build modification');
 const before=execFileSync('git',['show',pin.head+':'+file],{cwd:game});
 const timing={file,...generatedTimingReceipt(before,await readFile(resolve(root,file)))};
 const files=await buildInventory(resolve(game,'dist'));assertRiverAssets(files);
 return {version:1,head:pin.head,tree:pin.tree,modifiedTrackedFiles:[],buildInputs:inputs,
  buildWorkflowSha:env.GITHUB_SHA,variant:RIVER_VARIANT,flags,harness,files,
  generatedTiming:timing,defaultArchitecture:false};
}
export async function writeRiverBuildReceipt(game,env=process.env){
 const receipt=await makeRiverBuildReceipt(game,env);
 await writeJson(resolve(game,'dist',RECEIPT),receipt);return receipt;
}
export async function verifyRiverBuildReceipt(game,receipt,env=process.env){
 const pin=sourcePin(game),harness=await protectedHarness(game);
 assert.deepEqual(pin.modifiedTrackedFiles,[],'Native observation checkout must be clean');
 checkRunSha(pin,env);
 const files=await buildInventory(resolve(game,'dist'));assertRiverAssets(files);
 const actual={...pin,harness,files,variant:RIVER_VARIANT,flags:{...RIVER_FLAGS},defaultArchitecture:false};
 for(const key of Object.keys(actual))assert.deepEqual(receipt[key],actual[key],'River build/source receipt mismatch: '+key);
 assert.equal(receipt.version,1);
 assert.equal(receipt.buildWorkflowSha,pin.head,'River build workflow SHA mismatch');
 assert.deepEqual(receipt.buildInputs,{...pin,variant:RIVER_VARIANT,flags:{...RIVER_FLAGS}},'Clean opt-in source and flags receipt mismatch');
 const {file}=timingPath(game),timing=receipt.generatedTiming;
 assert.equal(timing?.file,file);
 const before=execFileSync('git',['show',pin.head+':'+file],{cwd:game});
 assert.equal(timing.beforeText,before.toString(),'Generated timing baseline was not pinned source');
 assert.deepEqual(generatedTimingReceipt(before,Buffer.from(timing.afterText)),(({file,...rest})=>rest)(timing),'Generated timing receipt mismatch');
 return {...actual,buildInputs:receipt.buildInputs,generatedTiming:timing,buildWorkflowSha:receipt.buildWorkflowSha};
}
export async function verifyLaneBuildReceipt(game,mode,receipt){
 if(mode==='full')return verifyRiverBuildReceipt(game,receipt);
 assert.equal(mode,'diagnostic','Unexpected lane');
 assert.equal(receipt.variant??DEFAULT_VARIANT,DEFAULT_VARIANT,'Reduced lane requires the default scene receipt');
 const source=await verifyBuildReceipt(game,receipt);
 assert.equal(receipt.buildWorkflowSha,source.head,'Default build workflow SHA mismatch');
 return {...source,variant:DEFAULT_VARIANT,buildWorkflowSha:receipt.buildWorkflowSha};
}
if(process.argv[1]&&resolve(process.argv[1])===script){
 const action=process.argv.slice(2);
 if(action.length===1&&action[0]==='--write-river-build-inputs')await writeRiverBuildInputs(game);
 else if(action.length===1&&action[0]==='--write-river-build-receipt')await writeRiverBuildReceipt(game);
 else throw Error('Choose --write-river-build-inputs or --write-river-build-receipt');
}
