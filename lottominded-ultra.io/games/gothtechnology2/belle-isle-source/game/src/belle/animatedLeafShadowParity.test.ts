import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {windVertex,mapleLeafFlutter,LEAF_FLUTTER_VERTEX,WIND_VERTEX,WIND_NORMAL} from './atmosphereShaders.ts';

const source=`#include <beginnormal_vertex>
#include <begin_vertex>
#include <worldpos_vertex>`;
const maple=()=>windVertex(source,true,mapleLeafFlutter('Nearby maple leaves',true));

test('only the existing near maple crown adds secondary leaf flutter',()=>{
 assert.equal(mapleLeafFlutter('Nearby maple leaves',true),true);
 for(const name of ['Nearby birch leaves','Nearby willow leaves','Nearby pine leaves','Distant maple leaves','Nearby maple trunk']){
  assert.equal(mapleLeafFlutter(name,true),false,name);
 }
 assert.equal(mapleLeafFlutter('Nearby maple leaves',false),false);
 const originalCrown=windVertex(source,true);
 assert.equal(windVertex(source,true,false),originalCrown);
 assert.ok(!originalCrown.includes('belleLeafPhase'));
 assert.ok(!windVertex(source,false,false).includes('belleLeafPhase'));
 assert.ok(maple().includes(LEAF_FLUTTER_VERTEX.trim()));
});

test('maple flutter reuses the existing crown taper without extra height calculations',()=>{
 const vertex=maple();
 assert.ok(vertex.includes('bellePin=clamp('));
 assert.match(LEAF_FLUTTER_VERTEX,/belleWindAmount\*\.18\*bellePin\*bellePin/);
 assert.match(LEAF_FLUTTER_VERTEX,/belleWindAmount\*\.12\*bellePin\*bellePin/);
 assert.ok(!LEAF_FLUTTER_VERTEX.includes('belleLeafTip'));
 assert.equal((vertex.match(/float belleSpan=/g)??[]).length,1);
 assert.equal((vertex.match(/float bellePin=/g)??[]).length,1);
 assert.ok(vertex.includes('if (belleWindAmount != 0.0)'));
 assert.ok(!/discard|alphaTest|shadowMap|texture2D|instanceMatrix/.test(LEAF_FLUTTER_VERTEX));
 assert.equal((vertex.match(/belleLeafPhase/g)??[]).length,3);
 assert.ok(vertex.includes(WIND_VERTEX.split('\n')[3]));
 assert.ok(vertex.includes(WIND_NORMAL.split('\n')[1]));
});

test('color and both actual shadow material paths use the same maple deformation',()=>{
 const world=readFileSync(new URL('./worldAtmosphere.ts',import.meta.url),'utf8');
 assert.match(world,/flutter:mapleLeafFlutter\(mesh\.name,crown\)/);
 assert.match(world,/this\.patch\(c,wind\)/);
 assert.match(world,/this\.patchWind\(depth,wind\)/);
 assert.match(world,/this\.patchWind\(distance,wind\)/);
 assert.match(world,/shader\.vertexShader=windVertex\(shader\.vertexShader,wind\.crown,wind\.flutter\)/);
 assert.match(world,/belle-maple-flutter-v1/);
 assert.equal(maple(),windVertex(source,true,true),'same shared function powers all three materials');
});
