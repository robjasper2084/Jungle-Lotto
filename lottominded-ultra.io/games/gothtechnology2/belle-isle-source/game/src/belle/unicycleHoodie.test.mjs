import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {Group} from 'three';
import {withUnicyclistPreparationPose} from './autonomousUnicyclistWarmup.ts';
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
