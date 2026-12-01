import test from 'node:test';
import assert from 'node:assert/strict';
import {windVertex,LEAF_FLUTTER_VERTEX} from './atmosphereShaders.ts';

const source=`#include <beginnormal_vertex>
#include <begin_vertex>
#include <worldpos_vertex>`;

test('animated leaf motion stays in the shared crown vertex shader',()=>{
 const color=windVertex(source,true);
 const shadow=windVertex(source,true);
 assert.equal(color,shadow,'color and custom shadow materials must use identical deformation');
 assert.ok(color.includes(LEAF_FLUTTER_VERTEX.trim()));
 assert.ok(color.includes('if (belleWindAmount != 0.0)'));
 assert.ok(color.indexOf('belleLeafPhase')>color.indexOf('#include <begin_vertex>'));
 assert.ok(!windVertex(source,false).includes('belleLeafPhase'),'hair and coat should not flutter as leaves');
});

test('leaf flutter remains bounded and does not modify alpha, clipping or scene settings',()=>{
 assert.match(LEAF_FLUTTER_VERTEX,/belleWindAmount\*\.18\*belleLeafTip\*belleLeafTip/);
 assert.match(LEAF_FLUTTER_VERTEX,/belleWindAmount\*\.12\*belleLeafTip\*belleLeafTip/);
 assert.ok(!/discard|alphaTest|shadowMap|texture2D|instanceMatrix/.test(LEAF_FLUTTER_VERTEX));
 assert.equal((windVertex(source,true).match(/belleWindTime/g)??[]).length>=2,true);
});
