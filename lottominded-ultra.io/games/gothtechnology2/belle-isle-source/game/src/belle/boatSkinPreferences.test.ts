import test from 'node:test';
import assert from 'node:assert/strict';
import {BoatSkinPreferences,loadBoatSkins,saveBoatSkins,resolveBoatSkin,BOAT_SKIN_STORAGE} from './boatSkinPreferences.ts';
test('factory defaults preserve exact authored materials; invalid storage cannot activate a skin',()=>{
 for(const invalid of [null,{},[],{version:2,hydroplane:{livery:'crimson',finish:'weathered'}},{version:1,hydroplane:{livery:'https://bad.invalid',finish:'factory'}}]){
  const p=new BoatSkinPreferences(invalid);assert.equal(p.appearance('hydroplane'),null);assert.equal(p.appearance('offshore'),null);
 }
 assert.equal(loadBoatSkins({getItem(){throw Error('disabled');}}).appearance('hydroplane'),null);
});
test('each boat retains an independent livery and finish across save and reload',()=>{
 const p=new BoatSkinPreferences();assert(p.set('hydroplane',{livery:'crimson',finish:'river-worn'}));
 assert(p.set('offshore',{livery:'charcoal',finish:'maintained'}));
 let raw='';saveBoatSkins({setItem(key,value){assert.equal(key,BOAT_SKIN_STORAGE);raw=value;}},p);
 const reload=loadBoatSkins({getItem(key){assert.equal(key,BOAT_SKIN_STORAGE);return raw;}});
 assert.deepEqual(reload.serialize(),p.serialize());assert.notEqual(reload.appearance('hydroplane')!.seed,reload.appearance('offshore')!.seed);
 assert.deepEqual(reload.appearance('hydroplane'),p.appearance('hydroplane'));
 const choice=reload.get('hydroplane');choice.finish='factory';assert.equal(reload.get('hydroplane').finish,'river-worn');
 assert(!reload.set('hydroplane',{livery:'crimson',finish:'bogus'}));assert.deepEqual(reload.serialize(),p.serialize());
});
test('shared environment overrides and clears without replacing local choices',()=>{
 const p=new BoatSkinPreferences();p.set('offshore',{livery:'charcoal',finish:'weathered'});
 const local=p.appearance('offshore'),shared={seed:7,wear:.2,salt:.1,livery:'lottomind-2084' as const};
 const race=resolveBoatSkin(p,'offshore',shared,true);assert.equal(race.source,'shared');assert.deepEqual(race.appearance,shared);
 assert.equal(resolveBoatSkin(p,'offshore',null,true).appearance,null);
 assert.deepEqual(resolveBoatSkin(p,'offshore',null,false).appearance,local);
 p.set('offshore',{livery:'lottomind-2084',finish:'factory'});assert.equal(p.appearance('offshore'),null);
});
