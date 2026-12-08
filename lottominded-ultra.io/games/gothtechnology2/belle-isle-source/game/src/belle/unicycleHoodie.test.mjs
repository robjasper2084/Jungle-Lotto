import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {Group} from 'three';
import {withUnicyclistPreparationPose} from './autonomousUnicyclistWarmup.ts';
import {shareModelPreparation,loadOwnedModelPair,releaseOwnedModel} from './unicyclistAssetPreparation.ts';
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

test('the authored hoodie rider is an explicit compiled-game runtime asset',()=>{
 const config=readFileSync(new URL('../../vite.config.ts',import.meta.url),'utf8');
 const list=config.match(/^const assets=\[(.*)\];$/m);
 assert.ok(list,'the production copier must retain its explicit runtime asset list');
 assert.ok(/['"]exports\/glb\/DS_Hoodie_Woman_01\/DS_Hoodie_Woman_01_LOD1\.glb['"]/.test(list[1]),
  'include the exact authored GLB in the production copier, not only the development server');
});

test('unicyclist actual preparation restores original transforms and all visibility on success and error',async()=>{
 const group=new Group(),fallback=new Group(),wheel=new Group(),riderRoot=new Group();
 group.add(fallback,wheel,riderRoot);
 group.position.set(11,2,19);group.rotation.set(.1,.2,.3);
 group.visible=false;fallback.visible=true;wheel.visible=false;riderRoot.visible=false;
 const snapshot=()=>({position:group.position.toArray(),rotation:group.rotation.toArray(),
  matrix:group.matrixWorld.toArray(),visibility:[group.visible,fallback.visible,wheel.visible,riderRoot.visible]});
 group.updateMatrixWorld(true);const before=snapshot();
 const pose={x:100,y:5,z:208,heading:0};
 const checkDraw=()=>{
  assert.deepEqual(group.position.toArray(),[100,5,208]);
  assert.deepEqual([group.visible,fallback.visible,wheel.visible,riderRoot.visible],[true,false,true,true]);
 };
 await withUnicyclistPreparationPose(group,fallback,wheel,riderRoot,pose,async()=>checkDraw());
 assert.deepEqual(snapshot(),before);
 await assert.rejects(withUnicyclistPreparationPose(group,fallback,wheel,riderRoot,pose,async()=>{checkDraw();throw Error('draw failed');}),/draw failed/);
 assert.deepEqual(snapshot(),before);
});
test('startup warms the real actor in island compilation and existing shadow draw views without moving its navigation',()=>{
 const main=readFileSync(new URL('./main.ts',import.meta.url),'utf8');
 const actor=readFileSync(implementation,'utf8');
 assert.match(main,/world\.update\(clock,x,z,view,false,false\)/);
 assert.match(main,/const draw=\(\)=>warmRideShadows\(renderer,scene,rider,x,z,view,fullLaunchDraw\)/);
 assert.match(main,/if\(warmCrossing\|\|primeGameplay\)await withPreparedAutonomousUnicyclist\(scene,x,y,z,heading,draw\)/);
 assert.match(main,/await withPreparedAutonomousUnicyclist\(scene,initialWarmupPose\.x,initialWarmupPose\.y,initialWarmupPose\.z,initialWarmupPose\.headingY,\(\)=>sceneWarmup\.prepare\(\)\)/);
 const preparation=actor.slice(actor.indexOf(' async withPreparationView('),actor.indexOf(' update(time:'));
 assert.match(preparation,/await this\.prepare\(\)/);
 assert.match(preparation,/withUnicyclistPreparationPose\(this.group,this.fallback,wheel,rider/);
 assert.doesNotMatch(preparation,/explorer\.(start|step)\(|this\.actor\./);
});

const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return{promise,resolve,reject};};

test('overlapping preparation callers await one model load and failed loads can clear the flight',async()=>{
 const run=shareModelPreparation(),pending=deferred();let calls=0;
 const first=run(async()=>{calls++;await pending.promise;}),second=run(async()=>{calls++;});
 assert.equal(first,second);await Promise.resolve();assert.equal(calls,1);
 pending.resolve();await Promise.all([first,second]);
 await assert.rejects(run(async()=>{throw Error('load failed');}),/load failed/);
 await run(async()=>{calls++;});assert.equal(calls,2);
});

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
