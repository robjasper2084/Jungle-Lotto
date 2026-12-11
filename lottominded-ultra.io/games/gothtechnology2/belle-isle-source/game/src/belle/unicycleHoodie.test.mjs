import {loadOwnedModelPair,releaseOwnedModel} from './unicyclistAssetPreparation.ts';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
const rider=new URL('../../public/exports/glb/DS_Hoodie_Woman_01/DS_Hoodie_Woman_01_LOD1.glb',import.meta.url);
const texture=new URL('../../public/shared-textures/3eb32749f2744030d25fb9f4226623ea7d6363b343195a16e6deb614d43ce109.webp',import.meta.url);
const implementation=new URL('./autonomousUnicyclist.ts',import.meta.url);
test('the unicyclist reuses the actual Swoop Detroit female Detroit-hoodie avatar',()=>{
 assert(existsSync(rider),'the authored rider model is packaged with Belle Isle');
 assert(existsSync(texture),'its original hoodie artwork must be available at the resolved URL');
 const data=readFileSync(rider);
 assert.equal(data.toString('utf8',0,4),'glTF');
 const jsonLen=data.readUInt32LE(12);
 const gltf=JSON.parse(data.toString('utf8',20,20+jsonLen));
 const root=gltf.nodes.find(n=>n.name==='DS_Hoodie_Woman_01');
 assert(root,'must be the original woman character, not a procedural replacement');
 assert.match(root.extras?.garment??'',/Detroit heart skyline hoodie.*313/i);
 assert(gltf.skins?.length>0,'preserve original rider skeleton for Cycling_Balance');
 assert(gltf.nodes.some(n=>n.name==='LeftUpLeg'));
 const expected='../../../shared-textures/3eb32749f2744030d25fb9f4226623ea7d6363b343195a16e6deb614d43ce109.webp';
 assert(gltf.images.some(image=>image.uri===expected),'preserve the source hoodie image pointer');
 const src=readFileSync(implementation,'utf8');
 assert.match(src,/createFemaleRider\(hoodie.scene\)/);
 assert.match(src,/setMeshoptDecoder\(MeshoptDecoder\)/);
 assert.doesNotMatch(src,/function createFemaleRider\(\)/);
});

const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return{promise,resolve,reject};};

test('a successful authored pair is handed to the owner unchanged',async()=>{
 const wheel={},rider={},released=[];
 const pair=await loadOwnedModelPair(async()=>wheel,async()=>rider,value=>released.push(value),()=>false);
 assert.equal(pair[0],wheel);assert.equal(pair[1],rider);assert.deepEqual(released,[]);
});

test('pair failure releases an acquired model and any late arrival exactly once',async()=>{
 const wheel={},late={},released=[];const pending=deferred();
 await assert.rejects(loadOwnedModelPair(async()=>wheel,async()=>{throw Error('hoodie failed');},v=>released.push(v),()=>false),/hoodie failed/);
 assert.deepEqual(released,[wheel]);
 await assert.rejects(loadOwnedModelPair(()=>pending.promise,async()=>{throw Error('wheel failed');},v=>released.push(v),()=>false),/wheel failed/);
 pending.resolve(late);await Promise.resolve();await Promise.resolve();assert.deepEqual(released,[wheel,late]);
});

test('disposed owners do not publish models and release late resources',async()=>{
 const a=deferred(),b=deferred(),wheel={},rider={},released=[];let disposed=false;
 const pair=loadOwnedModelPair(()=>a.promise,()=>b.promise,v=>released.push(v),()=>disposed);
 a.resolve(wheel);await Promise.resolve();disposed=true;b.resolve(rider);
 assert.equal(await pair,undefined);assert.equal(released.length,2);assert.ok(released.includes(wheel)&&released.includes(rider));
 let requests=0;assert.equal(await loadOwnedModelPair(async()=>{requests++;},async()=>{requests++;},()=>{},()=>true),undefined);assert.equal(requests,0);
});

test('actor-owned geometry, material, texture and skeleton are released once across roots',()=>{
 const disposed=[];const resource=name=>({dispose(){disposed.push(name);}});
 const geometry=resource('geometry'),texture={...resource('texture'),isTexture:true},material={...resource('material'),map:texture,normalMap:texture},skeleton=resource('skeleton');
 const root={traverse:visit=>{visit({});visit({geometry,material,skeleton});visit({geometry,material:[material],skeleton});}};
 const released=new WeakSet();releaseOwnedModel(root,released);releaseOwnedModel(root,released);
 assert.deepEqual(disposed.sort(),['geometry','material','skeleton','texture']);
});

test('production bridge warmup and navigation remain on the original actor and lifecycle cleanup is wired',()=>{
 const src=readFileSync(implementation,'utf8');
 assert.match(src,/export function preloadBridgeUnicyclist/);
 assert.match(src,/return stageBridgeWarmupActor\(this.group,\[this.wheel,this.rider.root\],this.fallback,px,y,pz,heading\)/);
 assert.match(src,/if\(this.preparation\)return this.preparation/);
 assert.match(src,/loadOwnedModelPair\(\(\)=>loader.loadAsync\(EUC_ASSET\),\(\)=>loader.loadAsync\(RIDER_ASSET\)/);
 assert.match(src,/releaseOwnedModel\(root,this.releasedResources\)/);
 assert.match(src,/this.releaseModel\(this.group\)/);
 assert.match(src,/this.explorer.step\(step,vehicles/);
 assert.match(src,/wheel.visible=false;rider.root.visible=false/);
 assert.match(src,/wheel.userData.warmIslandShaders=true;rider.root.userData.warmIslandShaders=true/);
});
