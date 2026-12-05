import {test} from 'node:test';
import assert from 'node:assert/strict';
import {waterOptics,cinematic4K,filterLimit,wakeStrength,particleVolume,Z_OPTICS} from './seabreacherZOptics.mjs';
test('red attenuates faster than green and blue, with deeper indigo fog blend',()=>{
 const a=waterOptics(0),b=waterOptics(8);
 assert.deepEqual(a.transmittance,[1,1,1]);assert.ok(b.transmittance[0]<b.transmittance[1]&&b.transmittance[1]<b.transmittance[2]);assert.ok(b.blend>a.blend&&b.fogDensity>a.fogDensity);
});
test('fixed 4K independent of viewport/UI size, with aspect-preserving fit',()=>{
 const gpu={maxTextureSize:8192,maxRenderbufferSize:8192,halfFloatColor:true};
 const a=cinematic4K(1280,800,gpu),b=cinematic4K(390,844,gpu);
 assert.equal(a.width,3840);assert.equal(a.height,2160);assert.equal(b.width,2160);assert.equal(b.height,3840);assert.ok(a.fitX<=1&&a.fitY<=1&&b.fitX<=1&&b.fitY<=1);assert.ok(Math.abs(a.fitX/a.fitY*1280/800-3840/2160)<1e-9);assert.ok(Math.abs(b.fitX/b.fitY*390/844-2160/3840)<1e-9);
});
test('unsupported HDR or dimension is rejected, not downscaled',()=>{for(const gpu of [{maxTextureSize:2048,maxRenderbufferSize:8192,halfFloatColor:true},{maxTextureSize:8192,maxRenderbufferSize:2048,halfFloatColor:true},{maxTextureSize:8192,maxRenderbufferSize:8192,halfFloatColor:false}])assert.throws(()=>cinematic4K(390,844,gpu));});
test('anisotropy uses 16x when available and never exceeds capability',()=>{assert.equal(filterLimit(32),16);assert.equal(filterLimit(8),8);assert.equal(filterLimit(NaN),1);});
test('localized wake is bounded and depth attenuated',()=>{assert.equal(wakeStrength(0,0),0);assert.equal(wakeStrength(4,0),Z_OPTICS.maxWake);assert.ok(wakeStrength(4,4)<wakeStrength(4,1));assert.ok(wakeStrength(100,0)<=Z_OPTICS.maxWake);assert.equal(wakeStrength(4,-1),0);});
test('particle volume keeps drift reserve above bed and below datum',()=>{const v=particleVolume({minX:0,maxX:15,minZ:5,maxZ:20,minimumDepth:2});assert.equal(v.minY,-1.7);assert.ok(v.minY+.0> -2&&v.maxY<0&&v.minX>0&&v.maxZ<20);assert.equal(particleVolume({minX:0,maxX:15,minZ:0,maxZ:15,minimumDepth:.3}),null);});
