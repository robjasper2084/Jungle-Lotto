import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {gzipSync} from 'node:zlib';
import {build} from 'esbuild';
const directory=fileURLToPath(new URL('.',import.meta.url));
test('the authored hydraulic Cadillac matches its Pages delivery pin',async()=>{
 const pins=JSON.parse(await readFile(new URL('./hydraulicCadillacPins.json',import.meta.url),'utf8'));
 const model=pins.files.find(entry=>entry.path==='belle/vehicles/hydraulics-cadillac.glb');
 const bytes=await readFile(new URL('../../public/belle/vehicles/hydraulics-cadillac.glb',import.meta.url));
 assert.equal(model.bytes,bytes.length);
 assert.equal(model.sha256,createHash('sha256').update(bytes).digest('hex'));
});
test('nature delivery pins match the exact source bytes behind Vite filenames',async()=>{
 const pins=JSON.parse(await readFile(new URL('./naturePins.json',import.meta.url),'utf8'));
 assert.equal(new Set(pins.files.map(entry=>entry.path)).size,9);
 for(const entry of pins.files){
  assert.match(entry.path,/^assets\/[\w-]+\.(webp|jpg|glb)$/);
  const bytes=await readFile(new URL(entry.source,import.meta.url));
  assert.equal(bytes.length,entry.bytes,entry.source);
  assert.equal(createHash('sha256').update(bytes).digest('hex'),entry.sha256,entry.source);
 }
});
test('Detroit fleet pins match both GLBs and the unicyclist texture',async()=>{
 const pins=JSON.parse(await readFile(new URL('./fleetModelPins.json',import.meta.url),'utf8'));
 assert.deepEqual(pins.files.map(model=>model.path),['belle/vehicles/speedboat.glb','belle/vehicles/silver-cadillac.glb','shared-textures/3eb32749f2744030d25fb9f4226623ea7d6363b343195a16e6deb614d43ce109.webp']);
 for(const model of pins.files){
  const bytes=await readFile(new URL('../../public/'+model.path,import.meta.url));
  assert.equal(model.bytes,bytes.length);
  assert.equal(model.sha256,createHash('sha256').update(bytes).digest('hex'));
 }
});
const pinSets=await Promise.all(['assetPins.json','vehicles/assetPins.json','cadillacHeroPins.json','hydraulicCadillacPins.json','fleetModelPins.json','naturePins.json','polyhavenRockPins.json','jeffersonTexturePins.json','jeffersonApproachPins.json'].map(file=>readFile(new URL(file,import.meta.url),'utf8').then(JSON.parse)));
async function compileClient(production){
 const compiled=await build({stdin:{contents:"import {DefaultLoadingManager} from 'three';import {configureAssetDelivery} from './assetDelivery.ts';export {loadStartupModel,loadStartupBytes,packedStartupUrl,stageStartupModel} from './startupAssets.ts';export {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';export function resolve(url){DefaultLoadingManager.setURLModifier();configureAssetDelivery();return DefaultLoadingManager.resolveURL(url);}export function prepare(){DefaultLoadingManager.setURLModifier();configureAssetDelivery();}",resolveDir:directory,sourcefile:'delivery-test-entry.ts'},bundle:true,write:false,platform:'node',format:'esm',define:{'import.meta.env.PROD':String(production),'import.meta.env.VITE_POLYHAVEN_ROCK_PREVIEW':'"1"'},logLevel:'error'});
 return import('data:text/javascript;base64,'+Buffer.from(compiled.outputFiles[0].text).toString('base64'));
}
const [client,authoring]=await Promise.all([compileClient(true),compileClient(false)]);
function deliveryDocument(t,hostname='robjasper2084.github.io'){
 const previous={document:globalThis.document,location:globalThis.location},links=[];
 globalThis.document={baseURI:'https://'+hostname+'/Jungle-Lotto/game/',
  head:{querySelectorAll:()=>links,append:link=>links.push(link)},
  createElement:()=>({dataset:{},href:'',rel:'',as:'',crossOrigin:'',fetchPriority:''})};
 globalThis.location={hostname};
 t.after(()=>Object.assign(globalThis,previous));
 return links;
}
test('production resolver delivers Belle Isle scenery, vehicles and textures from exact immutable commits',()=>{
 const previous={document:globalThis.document,location:globalThis.location};globalThis.document={baseURI:'https://robjasper2084.github.io/Jungle-Lotto/game/'};globalThis.location={hostname:'robjasper2084.github.io'};
 try{for(const pins of pinSets)for(const entry of pins.files){const local=new URL('./'+entry.path,document.baseURI).href;assert.equal(client.resolve(local+'?v=1#asset'),pins.base+(entry.source??entry.path));}const unrelated=new URL('./belle/new-local.glb',document.baseURI).href;assert.equal(client.resolve(unrelated),unrelated);}
 finally{Object.assign(globalThis,previous);}
});
test('a GLTF image relative to the unicyclist uses the same release pin as a direct texture URL',t=>{
 deliveryDocument(t);
 const pins=pinSets.find(group=>group.files.some(entry=>entry.path==='belle/vehicles/speedboat.glb'));
 const texture=pins.files.find(entry=>entry.path.startsWith('shared-textures/'));
 assert.equal(client.resolve('./exports/glb/DS_Hoodie_Woman_01/../../../'+texture.path),pins.base+texture.path);
});
test('authoring and local acceptance retain self-contained model URLs',()=>{
 const previous={document:globalThis.document,location:globalThis.location};
 try{for(const hostname of ['localhost','127.0.0.1']){globalThis.document={baseURI:'http://'+hostname+':8315/'};globalThis.location={hostname};for(const pins of pinSets)for(const entry of pins.files){const url=new URL('./'+entry.path,document.baseURI).href;assert.equal(client.resolve(url),url);}}}
 finally{Object.assign(globalThis,previous);}
});

test('production skyline preload matches the real packed fetch and parses the original GLB bytes',async t=>{
 const links=deliveryDocument(t);
 const bytes=await readFile(new URL('../../public/belle/detroit-skyline.glb',import.meta.url));
 const requests=[];
 t.mock.method(globalThis,'fetch',async (url,options)=>{
  requests.push(new Request(new URL(url,document.baseURI),options));
  return new Response(gzipSync(bytes));
 });
 const loader=new client.GLTFLoader(),parse=loader.parseAsync.bind(loader);
 let parses=0;
 loader.parseAsync=(decoded,base)=>{
  parses++;
  assert.deepEqual(Buffer.from(decoded),bytes,'packing must preserve every original model byte');
  assert.equal(base,'./belle/','relative model resources keep their original base');
  return parse(decoded,base);
 };
  client.prepare();client.prepare();
  const connections=links.filter(link=>link.rel==='preconnect');
  const preloads=links.filter(link=>link.rel==='preload');
  assert.equal(connections.length,1);
  assert.equal(connections[0].href,'https://raw.githubusercontent.com/');
  assert.equal(preloads.length,1);
  assert.equal(preloads[0].href,new URL('./belle/detroit-skyline.glb.gz',document.baseURI).href);
  assert.equal(preloads[0].as,'fetch');
  assert.equal(preloads[0].crossOrigin,'anonymous');
  assert.equal(preloads[0].fetchPriority,'high');
  assert.ok(!links.some(link=>link.href.includes('landmarks-delivery.glb')));
  assert.ok(!links.some(link=>link.href===pinSets[0].base+'belle/detroit-skyline.glb'),'the unused raw GLB must not consume another preload');
 const model=await client.loadStartupModel(loader,'./belle/detroit-skyline.glb');
 assert.equal(requests.length,1);
 assert.equal(requests[0].url,preloads[0].href);
 // crossorigin=anonymous and fetch defaults both use CORS with same-origin credentials.
 assert.equal(requests[0].mode,'cors');assert.equal(requests[0].credentials,'same-origin');
 assert.equal(parses,1);
 const json=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)).toString('utf8'));
 assert.deepEqual(model.parser.json,json);
 assert.equal(model.scene.children.length,json.scenes[json.scene??0].nodes.length);
});

test('development and localhost keep delivery hints off and authoring models unpacked',async t=>{
 const links=deliveryDocument(t,'localhost');
 client.prepare();assert.equal(links.length,0);
 location.hostname='127.0.0.1';client.prepare();assert.equal(links.length,0);
 location.hostname='robjasper2084.github.io';authoring.prepare();assert.equal(links.length,0);
 t.mock.method(globalThis,'fetch',()=>{throw Error('Authoring model must use its supplied loader');});
 const path='./belle/detroit-skyline.glb?test=authoring',loaded={original:true};
 assert.equal(authoring.packedStartupUrl(path),undefined);
 let loads=0;
 const result=await authoring.loadStartupModel({loadAsync(url){loads++;assert.equal(url,path);return Promise.resolve(loaded);},parseAsync(){assert.fail('Authoring must not parse a packed asset');}},path);
 assert.equal(result,loaded);assert.equal(loads,1);
});

test('packed requests preserve all query and fragment text, including additional question marks',async t=>{
 const paths=[
  './belle/detroit-skyline.glb',
  './belle/detroit-skyline.glb?',
  './belle/detroit-skyline.glb?v=1?variant=2#model',
  './belle/detroit-skyline.glb#model',
 ];
 const original=new Uint8Array([0,1,2,3]),requests=[];
 t.mock.method(globalThis,'fetch',async url=>{requests.push(url);return new Response(original);});
 for(const path of paths){
  const expected=path.replace('.glb','.glb.gz');
  assert.equal(client.packedStartupUrl(path),expected);
  assert.deepEqual(new Uint8Array(await client.loadStartupBytes(path)),original);
  assert.equal(requests.at(-1),expected);
 }
 assert.equal(client.packedStartupUrl('./belle/detroit-skyline.glb.gz'),undefined);
 assert.equal(client.packedStartupUrl('./belle/unlisted.glb?v=1'),undefined);
});

test('an HTTP-decoded packed model is not decompressed twice or requested again',async t=>{
 const original=new Uint8Array([0x67,0x6c,0x54,0x46,2,0,0,0]),requests=[];
 t.mock.method(globalThis,'fetch',async url=>{requests.push(url);return new Response(original,{headers:{'Content-Encoding':'gzip'}});});
 let parses=0;
 const model={ready:true},loader={loadAsync(){assert.fail('Packed startup must not download the raw GLB');},parseAsync(bytes,base){parses++;assert.deepEqual(new Uint8Array(bytes),original);assert.equal(base,'./belle/');return Promise.resolve(model);}};
 assert.equal(await client.loadStartupModel(loader,'./belle/detroit-skyline.glb?v=2'),model);
 assert.deepEqual(requests,['./belle/detroit-skyline.glb.gz?v=2']);
 assert.equal(parses,1);
});

test('unlisted production models retain their loader and URL modifier path',async t=>{
 deliveryDocument(t);
 client.prepare();
 const local='./belle/vehicles/hydraulics-cadillac.glb?finish=original',model={unchanged:true};
 t.mock.method(globalThis,'fetch',()=>{assert.fail('Unpacked model loading belongs to GLTFLoader');});
 let loads=0;
 const result=await client.loadStartupModel({loadAsync(url){loads++;assert.equal(url,local);return Promise.resolve(model);},parseAsync(){assert.fail('Unpacked model cannot enter the packed parser');}},local);
 assert.equal(result,model);assert.equal(loads,1);
 const pins=pinSets.find(group=>group.files.some(file=>file.path==='belle/vehicles/hydraulics-cadillac.glb'));
 const entry=pins.files.find(file=>file.path==='belle/vehicles/hydraulics-cadillac.glb');
 assert.equal(client.resolve(new URL(local,document.baseURI).href),pins.base+(entry.source??entry.path));
});

test('failed packed transfers and decoding reject without a raw fallback, then allow a real retry',async t=>{
 const path='./belle/detroit-skyline.glb',requests=[];
 let response=()=>new Response('missing',{status:404}),parses=0;
 t.mock.method(globalThis,'fetch',async url=>{requests.push(url);return response();});
 const loader={loadAsync(){assert.fail('Failure must not hide itself by fetching a different asset');},parseAsync(bytes){parses++;return Promise.resolve(new Uint8Array(bytes));}};
 await assert.rejects(client.loadStartupModel(loader,path),/Startup asset unavailable: .*\.glb\.gz \(404\)/);
 assert.equal(parses,0);assert.equal(requests.length,1);
 response=()=>new Response(new Uint8Array([0x1f,0x8b,0x08]));
 await assert.rejects(client.loadStartupModel(loader,path));
 assert.equal(parses,0);assert.equal(requests.length,2);
 const original=new Uint8Array([5,8,13,21]);
 response=()=>new Response(gzipSync(original));
 assert.deepEqual(await client.loadStartupModel(loader,path),original);
 assert.equal(parses,1);assert.equal(requests.length,3);
 assert.ok(requests.every(url=>url===path+'.gz'));
});

test('staged landmark transfer reuses bytes once and retries a failed fetch using the original URL',async t=>{
 const client=await compileClient(true);
 const path='./belle/landmarks.glb?v=walkthrough-20261103',requests=[];
 const original=globalThis.fetch;
 t.after(()=>{globalThis.fetch=original;});
 globalThis.fetch=async url=>{
  requests.push(url);
  return requests.length===2?new Response(null,{status:503}):new Response(gzipSync(Buffer.from('actual bytes')));
 };
 let parsed=0;
 const loader={parseAsync(bytes,base){assert.equal(base,'./belle/');parsed++;return new TextDecoder().decode(bytes);}};
 const first=client.stageStartupModel(path,true);
 assert.equal(requests.length,1);assert.equal(parsed,0);
 assert.equal(await first(loader),'actual bytes');assert.equal(requests.length,1);
 assert.equal(await client.stageStartupModel(path,true)(loader),'actual bytes');
 assert.equal(parsed,2);
 assert.deepEqual(requests,Array(3).fill('./belle/landmarks.glb.gz?v=walkthrough-20261103'));
 const lazy=client.stageStartupModel(path,false);assert.equal(requests.length,3);
 assert.equal(await lazy(loader),'actual bytes');assert.equal(requests.length,4);
});

test('a packed model parser failure is reported to the caller',async t=>{
 t.mock.method(globalThis,'fetch',async ()=>new Response(new Uint8Array([1,2,3,4])));
 const failure=Error('Malformed model');
 await assert.rejects(client.loadStartupModel({loadAsync(){assert.fail('Packed model cannot use a raw fallback');},parseAsync(){return Promise.reject(failure);}},'./belle/detroit-skyline.glb'),error=>error===failure);
});

test('the nine East Jefferson files resolve from the original Blender revision without a second Pages copy',async t=>{
 const links=deliveryDocument(t);
 const pins=pinSets.find(p=>p.files.some(f=>f.path==='belle/approach/district.bin'));
 assert.equal(pins.commit,'f3110240fc79491f7e2ea5ecc1498ccc9c63486b');
 assert.equal(pins.base,'https://raw.githubusercontent.com/robjasper2084/Jungle-Lotto/'+pins.commit+'/lottominded-ultra.io/games/gothtechnology2/belle-isle-source/game/public/');
 const names=['Jefferson_Sky.hdr','ashlar.webp','brick.webp','concrete.webp','district.bin','honey.webp','mural.webp','rest.bin','textures.bin'];
 assert.deepEqual(pins.files.map(f=>f.path),names.map(name=>'belle/approach/'+name));
 for(const entry of pins.files){
  const bytes=await readFile(new URL('../../public/'+entry.path,import.meta.url));
  assert.equal(bytes.length,entry.bytes);
  assert.equal(createHash('sha256').update(bytes).digest('hex'),entry.sha256);
  assert.equal(client.resolve('./'+entry.path),pins.base+entry.path);
  assert.equal(authoring.resolve('./'+entry.path),'./'+entry.path);
 }
 assert.equal(links.filter(link=>link.rel==='preconnect').length,1);
});

test('production district loads use the shared URLs for both the direct binary request and Three textures',async t=>{
 deliveryDocument(t);
 const compiled=await build({stdin:{contents:`
   import {TextureLoader} from 'three';
   import {configureAssetDelivery} from './assetDelivery.ts';
   import {preloadJeffersonAssets} from './jeffersonBlocks.ts';
   export async function simulate(){
    configureAssetDelivery(false);
    const calls=[];
    TextureLoader.prototype.loadAsync=async function(url){calls.push(this.manager.resolveURL(url));return {};};
    const assets=preloadJeffersonAssets();
    await Promise.all([assets.bytes,assets.maps]);
    return calls;
   }
 `,resolveDir:directory,sourcefile:'jefferson-delivery-test.ts'},bundle:true,write:false,platform:'node',format:'esm',define:{'import.meta.env.PROD':'true','import.meta.env.VITE_POLYHAVEN_ROCK_PREVIEW':'"1"'},logLevel:'error'});
 const live=await import('data:text/javascript;base64,'+Buffer.from(compiled.outputFiles[0].text).toString('base64'));
 const direct=[];
 t.mock.method(globalThis,'fetch',async url=>{direct.push(url);return new Response(new Uint8Array(1));});
 const images=await live.simulate();
 const pins=pinSets.find(p=>p.files.some(f=>f.path==='belle/approach/district.bin'));
 assert.deepEqual(direct,[pins.base+'belle/approach/district.bin']);
 assert.deepEqual(images.sort(),pins.files.filter(f=>f.path.endsWith('.webp')).map(f=>pins.base+f.path).sort());
 assert.equal(document.head.querySelectorAll().some(l=>l.rel==='preload'),false);
});
