import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Vector3} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {driverPose,lodIndex} from './riverFleet.mjs';

test('Hydrofest drivers hold the wheel at full lock in both directions',async()=>{
 // The solo boat uses a fixed 12 m third-person camera on both platforms.
 assert.equal(lodIndex(12,0,false),0);
 const loader=new GLTFLoader().register(()=>({name:'GeometryOnly',loadTexture:async()=>null}));
 for(let tier=0;tier<4;tier++){
  const bytes=await readFile(new URL('./loadingShots/hydroplane-lod'+tier+'.glb',import.meta.url));
  const {scene}=await loader.parseAsync(Uint8Array.from(bytes).buffer,'');
  const source=driverPose(n=>scene.getObjectByName(n));
  if(tier>=2){assert.equal(source,undefined);continue;}
  const boat=scene.clone(true),get=n=>boat.getObjectByName(n);
  const pose=driverPose(get),wheel=get('Helm_Wheel');
  for(const side of ['L','R']){
   const glove=get('Glove'+side);
   assert.equal(glove.parent,wheel);
   assert.equal(glove.geometry,scene.getObjectByName(glove.name).geometry);
   assert(glove.geometry.getAttribute('position').array.every(Number.isFinite));
   assert(glove.geometry.getAttribute('normal').array.every(Number.isFinite));
  }
  boat.position.set(412,.38,-263);boat.rotation.set(.1,-1.12,-.17);
  for(let i=0;i<=120;i++){
   const turn=Math.sin(i*Math.PI/60);
   wheel.rotation.z=-turn*.64;
   pose(turn,.4,.8,false,false);
   boat.updateMatrixWorld(true);
   for(const [key,s] of [['L',1],['R',-1]]){
    const fore=get('PilotFore'+key),upper=get('PilotUpper'+key);
    assert(Math.abs(upper.position.distanceTo(fore.position)-.39)<1e-5);
    const wrist=fore.localToWorld(new Vector3(0,.36,0));
    const cuff=wheel.localToWorld(new Vector3(s*.221,-.006,-.071));
    assert(wrist.distanceTo(cuff)<.001);
    const direction=new Vector3(0,1,0).transformDirection(fore.matrixWorld);
    assert(direction.angleTo(new Vector3(0,0,1).transformDirection(wheel.matrixWorld))<.57);
   }
  }
  assert(get('PilotHelmet').visible);
  pose(0,0,0,true,true);
  assert(!get('PilotHelmet').visible&&!get('PilotBootL').visible);
 }
});
