import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Group,Scene,Mesh,BoxGeometry,MeshBasicMaterial} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {AutonomousUnicyclist} from './autonomousUnicyclist.ts';
import {readFileSync} from 'node:fs';

const map=JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8'));
for(const mode of ['loaded','dispose','throw','detach'])test('owned rider pair during attachment · '+mode,async t=>{
 const stage=new Scene(),actor=new AutonomousUnicyclist(stage,{height:()=>0},map);
 const group=stage.children[0],fallback=group.children[0],retired=[];
 const make=name=>{
  const scene=new Group(),mesh=new Mesh(new BoxGeometry(),new MeshBasicMaterial());
  scene.add(mesh);
  for(const item of [mesh.geometry,mesh.material])item.addEventListener('dispose',()=>retired.push(name));
  return {scene};
 };
 const wheel=make('wheel'),hoodie=make('hoodie');
 t.mock.method(GLTFLoader.prototype,'loadAsync',async url=>url.includes('DS_EUC')?wheel:hoodie);
 if(mode==='throw'||mode==='detach')t.mock.method(console,'warn',()=>{});
 const observed=[];
 group.addEventListener('childadded',({child})=>{
  observed.push([child.visible,actor.diagnostics.assetLoaded]);
  if(observed.length===1){
   if(mode==='dispose')actor.dispose();
   if(mode==='throw')throw Error('attachment failed');
   if(mode==='detach')child.removeFromParent();
  }
 });
 const [first,second]=await Promise.all([actor.preload(),actor.preload()]);
 assert.equal(first,second);assert.equal(first,mode==='loaded'?group:undefined);
 assert.equal(observed.length,mode==='throw'?1:2);
 assert(observed.every(([visible,loaded])=>!visible&&!loaded));
 assert.equal(actor.diagnostics.assetLoaded,mode==='loaded');
 if(mode==='loaded'){
  assert.deepEqual(group.children,[fallback,wheel.scene,hoodie.scene.parent]);
  assert.equal(retired.length,0);
  const restore=actor.stageForBridge(0,0,0);
  assert.equal(wheel.scene.visible,true);assert.equal(hoodie.scene.parent.visible,true);
  restore();assert.equal(wheel.scene.visible,false);assert.equal(hoodie.scene.parent.visible,false);
 }else{
  assert.equal(wheel.scene.parent,null);assert.equal(hoodie.scene.parent,null);
  assert.equal(group.children.length,mode==='dispose'?0:1);
  assert.equal(actor.stageForBridge(0,0,0),undefined);
 }
 actor.dispose();actor.dispose();
 assert.equal(stage.children.length,0);assert.equal(group.children.length,0);
 assert.deepEqual(retired.sort(),['hoodie','hoodie','wheel','wheel']);
});
