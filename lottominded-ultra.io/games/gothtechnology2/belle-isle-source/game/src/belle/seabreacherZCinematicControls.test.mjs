import {test} from 'node:test';
import assert from 'node:assert/strict';
import {installZCinematicControls} from './seabreacherZCinematicControls.mjs';
test('4K failure is explicit, returns to baseline and releases effect; eligibility never authorizes movement',()=>{
 const original=globalThis.location;globalThis.location={search:'?z-cinematic-evidence=1'};
 const buttons=Object.fromEntries(['z-cinematic','z-4k','z-optics-status'].map(id=>['#'+id,{disabled:false,attrs:{},textContent:'',setAttribute(k,v){this.attrs[k]=v;}}]));
 const dialog={dataset:{},querySelector(s){return buttons[s];}};
 let disposed=0,baselines=0,fail=false;
 const c=installZCinematicControls(dialog,'z',()=>({dispose(){disposed++;},render(_r,o){if(fail)throw Error('4K unavailable');return {mode:o.force4k?'cinematic-4k':'cinematic-native',width:o.force4k?3840:1280,height:o.force4k?2160:800,anisotropy:16,shadowSize:2048};}}));
 try{
  buttons['#z-cinematic'].onclick();assert.equal(c.frame({}, {},()=>baselines++).mode,'cinematic-native');
  buttons['#z-4k'].onclick();assert.equal(c.frame({}, {},()=>baselines++).width,3840);
  fail=true;assert.equal(c.frame({}, {},()=>baselines++),null);assert.equal(dialog.dataset.cinematicMode,'baseline');assert.equal(dialog.dataset.cinematicError,'4K unavailable');assert.match(buttons['#z-optics-status'].textContent,/rejected/);assert.equal(disposed,1);assert.equal(baselines,1);
  c.setEligible(false);assert.equal(buttons['#z-4k'].disabled,true);buttons['#z-4k'].onclick();assert.equal(c.frame({}, {},()=>baselines++),null);assert.equal(dialog.dataset.cinematicMode,'baseline');
 }finally{c.dispose();if(original===undefined)delete globalThis.location;else globalThis.location=original;}
});
