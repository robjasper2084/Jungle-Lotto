import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Bone,Group,Scene} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {AutonomousUnicyclist} from './autonomousUnicyclist.ts';

test('traffic rig reuses local matrices and restores every world pose after hidden and forced views',async t=>{
 const map=JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8'));
 const scene=new Scene(),native=new Scene();
 scene.matrixAutoUpdate=native.matrixAutoUpdate=false;
 const actor=new AutonomousUnicyclist(scene,{height:()=>2},map);
 const wheel=new Group(),hoodie=new Group();
 const names=['Wheel_Pivot','LeftUpLeg','RightUpLeg','LeftArm','RightArm','Spine'];
 for(const name of names){
  const joint=new Bone();joint.name=name;
  (name==='Wheel_Pivot'?wheel:hoodie).add(joint);
  // Rigid descendants of an animated joint still inherit its complete pose.
  for(let j=0;j<16;j++){
   const part=new Bone();part.position.set(j/17,-j/21,.41);joint.add(part);
  }
 }
 t.mock.method(GLTFLoader.prototype,'loadAsync',async url=>({scene:url.includes('DS_EUC')?wheel:hoodie,animations:[]}));
 const rig=await actor.preload(),baseline=rig.clone();
 native.add(baseline);
 baseline.traverse(o=>o.matrixAutoUpdate=true);
 const observe=root=>{
  const nodes=[];let count=0;
  root.traverse(o=>{
   nodes.push(o);const update=o.updateMatrix;
   o.updateMatrix=function(){count++;update.call(this);};
  });
  return {nodes,read(){const n=count;count=0;return n;}};
 };
 const cached=observe(rig),full=observe(baseline);
 for(const [i,visible] of [true,false,false,false,true].entries()){
  for(const root of [rig,baseline]){
   root.visible=visible;
   if(visible||i===3){
    root.position.set(32+i,6,41-i);
    for(const name of names)root.getObjectByName(name).rotation.z=.06*(1+i);
   }
   root.parent.updateMatrixWorld(i===3);
  }
  assert.deepEqual(cached.nodes.map(n=>n.matrixWorld.elements),full.nodes.map(n=>n.matrixWorld.elements));
  const calls=cached.read(),before=full.read();
  if(i===2)assert.equal(calls,0);
  if(visible){assert(calls<before/3);t.diagnostic(`visible local matrix compositions ${before} -> ${calls}`);}
 }
 actor.dispose();
});
