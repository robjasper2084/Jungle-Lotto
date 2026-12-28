import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {livingSkyFragment} from './skyAtmosphere.ts';
import {LiveCloudMotion} from './liveCloudMotion.ts';
const run=(m:LiveCloudMotion,wind:Parameters<LiveCloudMotion['tick']>[3],n=600)=>{for(let i=0;i<n;i++)m.tick(.1,true,true,wind);};
test('station wind advects clouds downwind in both shader paths',()=>{
 for(const [from,sx,sz] of [[0,0,-1],[90,1,0],[180,0,1],[270,-1,0]]){
  const m=new LiveCloudMotion(),w={speed:12,fromDegrees:from};run(m,w);const a={...m.volume},b={...m.layered};run(m,w,100);
  const x=(m.volume.x-a.x)/10+9,z=(m.volume.z-a.z)/10+3,lx=(m.layered.x-b.x)/10+.00028,lz=(m.layered.z-b.z)/10+.00011;
  assert.ok(Math.abs(x-12*sx)<.02&&Math.abs(z-12*sz)<.02);
  assert.ok(Math.abs(lx-12*(.94*sx+.342*sz)*.000031)<.000001&&Math.abs(lz-12*(-.342*sx+.94*sz)*.000031)<.000001);
 }
});
test('changing and losing observations preserve phase and smoothly restore authored velocity',()=>{
 const m=new LiveCloudMotion();run(m,{speed:14,fromDegrees:270});const a={...m.volume};m.tick(.1,true,true,{speed:14,fromDegrees:90});assert.ok(Math.abs(m.volume.x-a.x)<4.1);
 run(m,null,1200);const b={...m.volume};run(m,null,100);assert.ok(Math.abs(m.volume.x-b.x)<.001);assert.notEqual(m.volume.x,0);
});
test('calm observations stop advection; missing bearing does not pretend to know direction',()=>{
 const m=new LiveCloudMotion();run(m,{speed:0,fromDegrees:null},1200);const a={...m.volume};run(m,{speed:0,fromDegrees:null},100);assert.ok(Math.abs((m.volume.x-a.x)/10+9)<.001);
 const n=new LiveCloudMotion();run(n,{speed:5,fromDegrees:null});assert.deepEqual(n.volume,{x:0,z:0});assert.deepEqual(n.layered,{x:0,z:0});
});
test('pause, reduced motion, invalid time, and mode exit do not accumulate travel',()=>{
 const m=new LiveCloudMotion(),w={speed:15,fromDegrees:90};run(m,w);const a={...m.volume},b={...m.layered};m.tick(600,true,false,w);m.tick(NaN,true,true,w);assert.deepEqual(m.volume,a);assert.deepEqual(m.layered,b);
 m.tick(.1,false,false,w);assert.deepEqual(m.volume,{x:0,z:0});assert.deepEqual(m.layered,{x:0,z:0});
});
test('frame step is bounded and extreme reported winds are visually capped',()=>{
 const a=new LiveCloudMotion(),b=new LiveCloudMotion();a.tick(60,true,true,{speed:100,fromDegrees:90});b.tick(.1,true,true,{speed:30,fromDegrees:90});assert.deepEqual(a.volume,b.volume);assert.deepEqual(a.layered,b.layered);
});

test('the sky uses observed drift only in shaders declaring the wind uniform',()=>{
 const src=readFileSync(new URL('./islandSky.ts',import.meta.url),'utf8');
 const fragment=src.match(/const fragment=\x60([\s\S]*?)\x60;/)![1];
 const wind=livingSkyFragment(fragment);
 assert.equal(wind.split('+liveCloudOffset;').length,2);
 const calm=livingSkyFragment(fragment.replace('uniform vec2 liveCloudOffset;',''));
 assert.equal(calm,wind.replace('uniform vec2 liveCloudOffset;','').replace('+liveCloudOffset;',';'));
});

test('traced and layered skies supply color and cover before shared moon and meteor shading',()=>{
 const src=readFileSync(new URL('./islandSky.ts',import.meta.url),'utf8');
 const shader=livingSkyFragment(src.match(/const fragment=\x60([\s\S]*?)\x60;/)![1]);
 const ready=shader.indexOf('if(volumeReady>.5){'),fallback=shader.indexOf('else {',ready);
 const night=shader.indexOf('if(night>.01',fallback);
 assert.ok(ready>0&&fallback>ready&&night>fallback);
 assert.match(shader.slice(ready,fallback),/texture2D\(volumeRadiance,panorama\);color=traced.rgb;cover=traced.a;/);
 const layer=shader.slice(fallback,night);
 for(const token of ['color=mix(horizon,zenith','photoScatter','float halo=','+liveCloudOffset','cover=clamp(cover+veil']){
  assert.ok(layer.includes(token),token);
 }
 const openBlocks=(source:string)=>[...source].reduce((n,c)=>n+Number(c==='{')-Number(c==='}'),0);
 assert.equal(openBlocks(shader.slice(ready,night)),0);
 assert.equal(openBlocks(shader),0);
 assert.ok(shader.slice(night).includes('meteorOpacity'));
});
