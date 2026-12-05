import test from 'node:test';
import assert from 'node:assert/strict';
import {JASPER_SETTING_KEYS,readJasperPreference,writeJasperPreference} from './jasperPreferences.ts';
const storage=(entries={})=>{
 const values=new Map(Object.entries(entries));
 return {values,getItem:key=>values.has(key)?values.get(key):null,setItem:(key,value)=>values.set(key,value)};
};
test('Jasper voice preference migrates older hazard voice setting and persists',()=>{
 const store=storage({'belle-hazard-voice':'off'});
 assert.equal(readJasperPreference(store,'voice',true),false);
 assert.equal(store.values.get('belle-jasper-voice'),'off');
 writeJasperPreference(store,'voice',true);
 assert.equal(readJasperPreference(store,'voice',false),true);
 assert.equal(store.values.get('belle-hazard-voice'),'off');
 assert.equal(JASPER_SETTING_KEYS.voice.current,'belle-jasper-voice');
});
test('Jasper assist remains opt-in unless a legacy state was enabled',()=>{
 const fresh=storage();assert.equal(readJasperPreference(fresh,'assist',false),false);
 const legacy=storage({'belle-jarvs-assist':'on'});
 assert.equal(readJasperPreference(legacy,'assist',false),true);
 assert.equal(legacy.values.get('belle-jasper-assist'),'on');
 writeJasperPreference(legacy,'assist',false);
 assert.equal(readJasperPreference(legacy,'assist',true),false);
});
test('unavailable storage falls back safely',()=>{
 const blocked={getItem(){throw Error('private');},setItem(){throw Error('private');}};
 assert.equal(readJasperPreference(blocked,'voice',true),true);
 assert.equal(readJasperPreference(blocked,'assist',false),false);
 assert.doesNotThrow(()=>writeJasperPreference(blocked,'assist',true));
});
