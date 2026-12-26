import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';

// Exercise the actual startup functions with controlled network completion.
// The model loader and scene graph are independent of these requests.
const source=readFileSync(new URL('./nature.ts',import.meta.url),'utf8');
const functions=source.slice(source.indexOf('function stageNatureJson'),source.indexOf('export async function addNature'));
const fixture=new Function('fetch','stageStartupModel','SUNSET_REFERENCE',
 stripTypeScriptTypes(functions.replace('export function stageNatureModels','function stageNatureModels'))+
 '\nreturn {stageNatureModels,treeCardRequests}');

test('nature JSON starts alongside tablet model transfers and each plan belongs to one scene',async()=>{
 const requests=[];
 const {stageNatureModels}=fixture(async url=>{
  requests.push(url);
  return Response.json({trees:[url]});
 },()=>{},false);
 const staged=stageNatureModels(true);
 assert.deepEqual(requests,['./belle/nature/manifest.json','./belle/nature/placements.json']);
 const [manifest,plan]=await Promise.all([staged.loadManifest(),staged.loadPlacements()]);
 assert.deepEqual([manifest.trees[0],plan.trees[0]],requests);
 plan.trees.length=0;
 assert.deepEqual((await staged.loadPlacements()).trees,['./belle/nature/placements.json']);
 assert.equal(requests.length,3);
 stageNatureModels(false);
 assert.equal(requests.length,3);
});

test('failed early transfer retries at consumption and reports a persistent error',async()=>{
 let attempts=0;
 const {stageNatureModels}=fixture(async url=>{
  if(url.endsWith('manifest.json'))return Response.json({});
  attempts++;
  return new Response('',{status:503});
 },()=>{},false);
 const staged=stageNatureModels(true);
 assert.equal(attempts,1);
 await assert.rejects(staged.loadPlacements(),/Nature asset placements.json: 503/);
 assert.equal(attempts,2);
});

test('card lookahead stays one ahead, preserves order and releases unused images on abort',async()=>{
 const {treeCardRequests}=fixture();
 const entries=['maple','willow','birch','pine'].map(card=>({card}));
 const calls=[],disposed=[];
 const textures={loadAsync(url){
  calls.push(url);
  return Promise.resolve({url,dispose(){disposed.push(url);}});
 }};
 const seen=[];
 for(const {entry,takeImage} of treeCardRequests(entries,textures,'/',true)){
  assert.equal(calls.length,seen.length+2);
  const image=await takeImage();
  assert.equal(image.url,'/'+entry.card);
  seen.push(entry.card);
  if(seen.length===2)break;
 }
 await Promise.resolve();
 assert.deepEqual(seen,['maple','willow']);
 assert.deepEqual(calls,['/maple','/willow','/birch']);
 assert.deepEqual(disposed,['/birch']);
});

test('a rejected lookahead reports the exact texture error after the preceding card',async()=>{
 const {treeCardRequests}=fixture();
 const entries=['maple','willow'].map(card=>({card}));
 const failure=new Error('willow unavailable');
 const textures={loadAsync:url=>url==='maple'?Promise.resolve({url}):Promise.reject(failure)};
 const seen=[];
 await assert.rejects(async()=>{
  for(const {takeImage} of treeCardRequests(entries,textures,'',true))seen.push((await takeImage()).url);
 },error=>error===failure);
 assert.deepEqual(seen,['maple']);
});
