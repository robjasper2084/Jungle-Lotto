import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import {fileURLToPath} from 'node:url';
import {pagesDistrictModels} from './pages-district-models.mjs';

test('Pages keeps the two approaching districts local and lossless',async()=>{
 const plugin=pagesDistrictModels(),output=new Map();
 plugin.configResolved({root:fileURLToPath(new URL('../',import.meta.url))});
 const id=plugin.resolveId('./districtModelUrls.ts','/src/belle/detroitAssets.ts');
 const module=await plugin.load.call({emitFile({fileName,source}){
  assert(!output.has(fileName));output.set(fileName,source);
 }},id);
 const urls=JSON.parse(module.slice('export default '.length));
 assert.equal(output.size,2);
 for(const name of ['street-at-sunset','detroit-scenery']){
  const original=await readFile(new URL('../src/belle/districtModels/'+name+'.glb',import.meta.url));
  const digest=createHash('sha256').update(original).digest('hex');
  assert.equal(urls[name],'./assets/district/'+name+'-'+digest.slice(0,12)+'.glb.gz');
  const packed=output.get(urls[name].slice(2));
  assert.deepEqual(gunzipSync(packed),original);
  assert(packed.length<original.length);
 }
 for(const name of ['elmwood-chapel','elmwood-entrance-sign','elmwood-gatehouse']){
  assert.ok(urls[name].startsWith('https://raw.githubusercontent.com/'));
  assert.ok(urls[name].endsWith('/'+name+'.glb'));
 }
});

test('original Race Day initialization and chrome title clips fit the local startup budget',async()=>{
 const clips=[
  ['race-day/0.mp4','25b3fa663085c6dbb350bd4af695ebc66cccf44da66e83cc11cd8db100c95b31'],
  ['explorer-chrome.mp4','0b126b29dbfba5cdd6a47cf97ea22c32f9f376877acd3fedb89dc8b082168f7f']
 ];
 let total=0;
 for(const [name,sha] of clips){
  const bytes=await readFile(new URL('../src/belle/loadingShots/'+name,import.meta.url));
  assert.equal(createHash('sha256').update(bytes).digest('hex'),sha);
  total+=bytes.length;
 }
 assert(total<4*1024*1024);
});
