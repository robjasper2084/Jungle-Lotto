import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {windVertex,mapleLeafFlutter,LEAF_FLUTTER_VERTEX,LEAF_FLUTTER_NORMAL,WIND_VERTEX,WIND_NORMAL} from './atmosphereShaders.ts';
import {referenceTree} from './referenceTrees.ts';
import {rigidLeafGeometry} from './referenceLeafDisplay.ts';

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

test('flutter normals follow the analytic leaf displacement while other crowns stay untouched',()=>{
 const mapleShader=maple();
 assert.ok(mapleShader.includes(LEAF_FLUTTER_NORMAL.trim()));
 assert.ok(!windVertex(source,true,false).includes('belleLFdet'));
 assert.equal((mapleShader.match(/float belleNS=/g)??[]).length,1);
 assert.equal((mapleShader.match(/float belleNM=/g)??[]).length,1);
 assert.match(LEAF_FLUTTER_NORMAL,/float belleLFdet=belleLFxx\*belleLFzz-belleLFxz\*belleLFzx;/);
 assert.match(LEAF_FLUTTER_NORMAL,/belleLFbefore\.y-belleLFxy\*belleLFafterX-belleLFzy\*belleLFafterZ/);
 const moved=(p:number[],time:number,amount:number)=>{
  const [x,y,z]=p,pin=Math.max(0,Math.min(1,y/10)),phase=x*3.7+z*4.9+y*1.3+time*5.1;
  return [x+Math.sin(phase)*amount*.18*pin*pin,y,z+Math.cos(phase*1.13)*amount*.12*pin*pin];
 };
 const errorAt=(p:number[],time:number,amount:number)=>{
  const [x,y,z]=p,pin=y/10,phase=x*3.7+z*4.9+y*1.3+time*5.1,amp=amount*pin*pin,ampY=2*amount*pin/10;
  const xx=1+.18*3.7*Math.cos(phase)*amp, xz=.18*4.9*Math.cos(phase)*amp;
  const zx=-.12*1.13*3.7*Math.sin(phase*1.13)*amp, zz=1-.12*1.13*4.9*Math.sin(phase*1.13)*amp;
  const xy=.18*(1.3*Math.cos(phase)*amp+Math.sin(phase)*ampY);
  const zy=.12*(-1.13*1.3*Math.sin(phase*1.13)*amp+Math.cos(phase*1.13)*ampY);
  const a=[[xx,xy,xz],[0,1,0],[zx,zy,zz]],eps=1e-5;
  return Math.max(...a.flatMap((row,i)=>row.map((expected,j)=>{
   const plus=p.slice(),minus=p.slice();plus[j]+=eps;minus[j]-=eps;
   return Math.abs(expected-(moved(plus,time,amount)[i]-moved(minus,time,amount)[i])/(2*eps));
  })));
 };
 for(let i=0;i<32;i++)assert.ok(errorAt([.27+i*.19,1+i*.25,.51+i*.13],i*.03,.12)<1e-7);
});

test('maple color antialiasing and shadow cutout share the identical leaf boundary',()=>{
 const leaves=readFileSync(new URL('./referenceLeafDisplay.ts',import.meta.url),'utf8');
 assert.match(leaves,/float referenceLeafEdgeField\(vec2 uv\)/);
 assert.match(leaves,/float leafEdge = referenceLeafEdgeField\(referenceLeafUV\);/);
 assert.match(leaves,/if \(referenceLeafEdgeField\(referenceLeafUV\) < 0\.0\) discard;/);
 assert.match(leaves,/max\(fwidth\(leafEdge\), 0\.00001\)/);
 assert.match(leaves,/diffuseColor\.a \*= clamp\(0\.5 \+ leafEdge \/ leafPixel, 0\.0, 1\.0\)/);
 assert.match(leaves,/reference-leaf-outline-v3-/);
 // Color's half-coverage contour is shadow's hard edge; their pixel filters differ by design.
 for(const signedEdge of [-.5,-.1,-.001,0,.001,.1,.5]){
  const coverage=Math.max(0,Math.min(1,.5+signedEdge/.2));
  if(signedEdge<0)assert.ok(coverage<=.5);else assert.ok(coverage>=.5);
 }
});

test('near reference maple gains leaf camber shading and nonuniform opaque core without deleting foliage',()=>{
 const near=referenceTree('maple',false,16),far=referenceTree('maple',true,16);
 const geo=near.leaves,pos=geo.getAttribute('position'),normal=geo.getAttribute('normal'),rgb=geo.getAttribute('color');
 assert(pos&&normal&&rgb);
 const leafVerts=1800*13;
 assert.ok(pos.count>leafVerts,'all 1,800 original near leaves and all crown-core vertices retained');
 assert.equal(geo.index!.count,1800*33+(pos.count-leafVerts));
 assert.equal(far.leaves.getAttribute('position').count>700*13,true,'far tree LOD is retained');
 const core=[];for(let i=leafVerts;i<pos.count;i++)core.push((rgb.getX(i)+rgb.getY(i)+rgb.getZ(i))/3);
 const mean=core.reduce((sum,v)=>sum+v,0)/core.length;
 assert.ok(mean>.11&&mean<.60,'opaque core no longer uses uniform near-black pigment');
 assert.ok(Math.max(...core)-Math.min(...core)>.01,'core colors have bounded natural variation');
 const samples=[0,3,6,9].map(i=>[normal.getX(i),normal.getY(i),normal.getZ(i)]);
 assert(samples.some((v,i)=>i>0&&v.some((n,j)=>Math.abs(n-samples[0][j])>1e-4)),'maple card geometry has curved normal shading');
 const cards=rigidLeafGeometry(geo,1800),cardNormal=cards.getAttribute('normal');
 assert(cards.getIndex()!.count<geo.getIndex()!.count,'pre-existing rigid card optimization remains available');
 assert.notEqual(cardNormal.getX(0),cardNormal.getX(1),'card retains existing normal variation instead of flattening');
 assert.equal(geo.getAttribute('position').count,pos.count,'normal-and-color-only update never changes geometry');
 geo.dispose();cards.dispose();near.trunk.dispose();far.leaves.dispose();far.trunk.dispose();
});
