import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {installLivingSoilPreview} from './livingSoilPreview.ts';

function patch(material:T.MeshStandardMaterial,height=2.012,name=''){
 const geometry=new T.PlaneGeometry(2,2);geometry.rotateX(-Math.PI/2);geometry.translate(0,height,0);
 const mesh=new T.Mesh(geometry,material);mesh.name=name;mesh.receiveShadow=true;return mesh;
}
test('only authored soil materials are dressed during the assembly window',()=>{
 const scene=new T.Scene(),hook=installLivingSoilPreview(scene);
 const grass=new T.MeshStandardMaterial({color:0x8f9b7e,name:'Park lawn'});
 const dirt=grass.clone();dirt.color.set(0x8d8062);
 const original=grass.onBeforeCompile,dirtOriginal=dirt.onBeforeCompile;
 const wrongHeight=dirt.clone();const forest=new T.MeshStandardMaterial({name:'Flatwoods forest floor',color:0x69694a});
 scene.add(patch(grass),patch(wrongHeight,2.5),patch(dirt),patch(dirt),patch(forest,2.006,'Woodland leaf litter 123'));
 assert.deepEqual(hook.stats,{gardenMaterials:1,woodlandMaterials:1});
 assert.equal(grass.onBeforeCompile,original);assert.equal(wrongHeight.onBeforeCompile,dirtOriginal);
 assert.equal(dirt.name,'Organic garden soil');assert.notEqual(dirt.onBeforeCompile,dirtOriginal);
 assert.ok(forest.customProgramCacheKey().endsWith('-woodland'));
 const late=new T.MeshStandardMaterial({name:'Park lawn',color:0x8d8062});hook.release();hook.release();scene.add(patch(late));
 assert.equal(late.name,'Park lawn');assert.deepEqual(hook.stats,{gardenMaterials:1,woodlandMaterials:1});
 scene.traverse(o=>{if(o instanceof T.Mesh)o.geometry.dispose();});
 for(const material of [grass,dirt,wrongHeight,forest,late])material.dispose();
});
