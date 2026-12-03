import {mapleColorWindVertex,mapleShadowWindVertex} from './mapleShadowWind.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from 'three';
import {applyReferenceMapleLighting} from './referenceMapleLighting.ts';
import {windVertex,mapleLeafFlutter,LEAF_FLUTTER_VERTEX,LEAF_FLUTTER_NORMAL,WIND_VERTEX,WIND_NORMAL} from './atmosphereShaders.ts';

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
 assert.match(world,/this\.patchWind\(depth,wind,wind\.crownPhase\)/);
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

test('opt-in maple relief changes color and shading only, preserving leaf geometry and shadows',()=>{
 const material=new T.MeshStandardMaterial({vertexColors:true,alphaTest:.36,alphaToCoverage:true,side:T.DoubleSide});
 const key=material.customProgramCacheKey(),alpha=material.alphaTest,coverage=material.alphaToCoverage;
 applyReferenceMapleLighting(material);
 assert.notEqual(material.customProgramCacheKey(),key);
 assert.equal(material.alphaTest,alpha);
 assert.equal(material.alphaToCoverage,coverage);
 const shader={vertexShader:T.ShaderLib.standard.vertexShader,fragmentShader:T.ShaderLib.standard.fragmentShader,uniforms:{}} as Parameters<T.Material['onBeforeCompile']>[0];
 material.onBeforeCompile(shader,{} as T.WebGLRenderer);
 assert.match(shader.vertexShader,/float belleMapleLeaf=/);
 assert.match(shader.vertexShader,/objectNormal=normalize\(objectNormal\+belleMapleLeaf/);
 assert.ok(shader.vertexShader.includes('dot(color.rgb,vec3('));
 assert.ok(shader.fragmentShader.includes('dot(vColor.rgb,vec3('));
 assert.match(shader.fragmentShader,/float belleMapleCore=/);
 assert.match(shader.fragmentShader,/diffuseColor.rgb\*=mix\(1.0,belleMapleRelief,belleMapleCore\);/);
 const lighting=shader.vertexShader.split('// Normal-only camber')[1].split('#endif')[0];
 assert.ok(!/transformed|gl_Position|modelMatrix|instanceMatrix/.test(lighting));
 const core=shader.fragmentShader.split('// Keep every opaque')[1].split('#endif')[0];
 assert.ok(!/discard|alphaTest|diffuseColor.a|gl_FragDepth/.test(core));
 const source=readFileSync(new URL('./nature.ts',import.meta.url),'utf8');
 assert.ok(source.includes("entry.id==='maple'&&part==='leaves'&&!low&&new URLSearchParams(location.search).has('maple-crown-review')"));
});

test('optimized maple color and depth retain identical secondary displacement',()=>{
 for(const patch of [mapleColorWindVertex,mapleShadowWindVertex]){
  const shader=patch(source,true);
  assert.ok(shader.includes('belleMapleWindBasis'));
  assert.ok(shader.includes(LEAF_FLUTTER_VERTEX.trim()));
  assert.ok(!patch(source).includes('belleLeafPhase'));
 }
 assert.ok(mapleColorWindVertex(source,true).includes(LEAF_FLUTTER_NORMAL.trim()));
});
