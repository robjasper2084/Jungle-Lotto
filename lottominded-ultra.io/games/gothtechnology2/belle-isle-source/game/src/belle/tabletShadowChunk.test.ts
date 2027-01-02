import assert from 'node:assert/strict';
import {test} from 'node:test';
import {REVISION,ShaderChunk} from 'three';
import {tabletShadowChunk,guardGraphics} from './graphicsGuard.ts';

test('tablet PCF preserves both five-tap patterns and every floating point operation',()=>{
 assert.equal(REVISION,'185');
 const original=ShaderChunk.shadowmap_pars_fragment;
 const fixed=tabletShadowChunk(original);
 assert.notEqual(original,fixed);
 assert.doesNotMatch(fixed,/vogelDiskSample|sampleIndex|samplesCount/);
 const signature='vec2 vogelDiskSample( int sampleIndex, int samplesCount, float phi )';
 const start=original.indexOf(signature),end=original.indexOf('}',start)+1;
 const body=original.slice(start+signature.length,end);
 let restored=fixed;
 for(let i=0;i<5;i++){
  const name='belleVogelSample'+i;
  const fn='vec2 '+name+'( float phi )'+body.replaceAll('sampleIndex',String(i)).replaceAll('samplesCount','5')+'\n';
  assert.ok(fixed.includes(fn));
  assert.equal(fixed.split(name+'( phi )').length,3);
  restored=restored.replace(fn,i===0?original.slice(start,end):'').replaceAll(name+'( phi )','vogelDiskSample( '+i+', 5, phi )');
 }
 assert.equal(restored,original);
 assert.equal(tabletShadowChunk(fixed),fixed);
 for(const altered of [original.replace('0, 5, phi','0, 6, phi'),original+'\nvogelDiskSample( idx, 5, phi );',original.replace('int sampleIndex','uint sampleIndex')]){
  assert.equal(tabletShadowChunk(altered),altered);
 }
});

test('a successful native precision check installs the tablet shader before the renderer starts',async()=>{
 const original=ShaderChunk.shadowmap_pars_fragment;
 const canvas=Object.assign(new EventTarget(),{getContext:()=>({VERTEX_SHADER:1,FRAGMENT_SHADER:2,HIGH_FLOAT:3,
  isContextLost:()=>false,getShaderPrecisionFormat:()=>({precision:23})})});
 const guard=guardGraphics(canvas as unknown as HTMLCanvasElement,()=>{});
 try{
  assert.equal(ShaderChunk.shadowmap_pars_fragment,original);
  await guard.checkTabletPrecision(true);
  assert.equal(ShaderChunk.shadowmap_pars_fragment,tabletShadowChunk(original));
  assert.notEqual(ShaderChunk.shadowmap_pars_fragment,original);
 }finally{ShaderChunk.shadowmap_pars_fragment=original;}
});
