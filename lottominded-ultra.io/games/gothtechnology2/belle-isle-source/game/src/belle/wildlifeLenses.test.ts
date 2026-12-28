import test from 'node:test';
import assert from 'node:assert/strict';
import {LENSES,lensBarrelLength,lensFov,lensLookScale} from './photoMath.ts';

test('wildlife lenses narrow the optical field in the same 3:2 frame',()=>{
 for(const mm of [300,600]){
  assert.ok(LENSES.some(lens=>lens.mm===mm));
  const vertical=lensFov(mm);
  assert.ok(vertical<lensFov(135));
  assert.ok(Math.abs(Math.tan(vertical*Math.PI/360)*mm-12)<1e-10);
  const crop=lensFov(mm,1,844,225);
  assert.ok(Math.abs(Math.tan(crop*Math.PI/360)*225/844*mm-12)<1e-10);
 }
 assert.ok(Math.abs(lensFov(600)-lensFov(300,2))<1e-10);
});

test('aiming compensates for focal length and zoom without speeding up wide angles',()=>{
 assert.equal(lensLookScale(18,1),1);
 assert.equal(lensLookScale(35,1),1);
 for(const mm of [35,135,300,600]){
  for(const zoom of [1,2,4]){
   const speed=lensLookScale(mm,zoom);
   assert.ok(speed>0&&speed<=1);
   assert.ok(Math.abs(speed*mm*zoom-35)<1e-10);
  }
 }
 assert.equal(lensLookScale(600,8),lensLookScale(600,4));
 assert.equal(lensLookScale(NaN,NaN),1);
});

test('handheld rig keeps previous optics and bounds super-telephoto length',()=>{
 let previous=0;
 for(const {mm} of LENSES){
  const length=lensBarrelLength(mm);
  assert.ok(length>previous&&length<.42);
  if(mm<=135)assert.equal(length,.035+mm/135*.14);
  previous=length;
 }
 assert.equal(lensBarrelLength(900),lensBarrelLength(600));
 assert.equal(lensBarrelLength(NaN),lensBarrelLength(35));
});
