import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Camera,Texture,TextureLoader} from 'three';
import {preloadJeffersonAssets,loadJeffersonArchitecture} from './jeffersonBlocks.ts';
import index from './jeffersonDistrict.json' with {type:'json'};

test('tablet loads each mandatory source once, handles early errors, and creates meshes only at handoff',async t=>{
 const urls:string[]=[];
 const raw=readFileSync(new URL('../../public/belle/approach/district.bin',import.meta.url));
 t.mock.method(TextureLoader.prototype,'loadAsync',async (url:string)=>{urls.push(url);return new Texture();});
 const fetcher=t.mock.method(globalThis,'fetch',async (url:string)=>{urls.push(url);return new Response(raw);});
 const cam=new Camera();
 const pending=preloadJeffersonAssets();
 assert.equal(urls.length,6);assert.equal(new Set(urls).size,6);
 assert.equal(urls.some(s=>s.includes('rest.bin')||s.includes('textures.bin')),false);
 const [bytes,maps]=await Promise.all([pending.bytes,pending.maps]);
 assert.equal(bytes.byteLength,raw.length);assert.equal(maps.length,index.maps.length);
 assert.equal(new Camera().id,cam.id+1);
 const district=await loadJeffersonArchitecture(cam,true,pending);
 assert.equal(district.root.children.length,index.tiles.length);
 assert.equal(urls.length,6);
 fetcher.mock.mockImplementation(async()=>new Response('',{status:503}));
 const failed=preloadJeffersonAssets();
 await new Promise(resolve=>setTimeout(resolve,10));
 await assert.rejects(loadJeffersonArchitecture(cam,true,failed),/unavailable \(503\)/);
});
