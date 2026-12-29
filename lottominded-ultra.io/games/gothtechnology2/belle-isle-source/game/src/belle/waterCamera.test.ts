import test from 'node:test';
import assert from 'node:assert/strict';
import {surfaceViews,diveViews,viewIndex} from './waterCamera.ts';

test('one press selects a water camera without cycling through intermediate views',()=>{
 const key=(code:string)=>({code,ctrlKey:false,altKey:false,shiftKey:false,metaKey:false});
 for(const prefix of ['Digit','Numpad']){
  const views=[1,2,3,4,5].map(i=>viewIndex(key(prefix+i)));
  assert.deepEqual(views.map(i=>surfaceViews[i]),['chase','fpp','wide','low','elevated']);
  assert.deepEqual(views.map(i=>diveViews[i]),['chase','cockpit','orbit','follow','periscope']);
 }
 for(const code of ['KeyV','KeyC','Digit6','Digit0','F1','ArrowDown'])assert.equal(viewIndex(key(code)),-1);
 for(const mod of ['ctrlKey','altKey','shiftKey','metaKey'])assert.equal(viewIndex({...key('Digit3'),[mod]:true}),-1);
});
