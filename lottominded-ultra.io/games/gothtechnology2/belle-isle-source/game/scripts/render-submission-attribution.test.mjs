import test from 'node:test';
import assert from 'node:assert/strict';
import {attributionUrl,installAttribution} from './render-submission-attribution.mjs';
test('the diagnostic query never changes other URLs or the full-scene selection',()=>{
 const original='http://127.0.0.1:8301/?profile=1&locationPerf=1';
 assert.equal(attributionUrl(original),original+'&renderTrace=1');
 for(const url of [original+'&perfProbe=1',original+'&renderTrace=1',original+'&profile=1',original+'#wrong','http://localhost:8301/?profile=1&locationPerf=1','https://127.0.0.1:8301/?profile=1&locationPerf=1','about:blank',null])assert.equal(attributionUrl(url),url);
});
test('observer forwards launch, page options, navigation options, results and failures',async()=>{
 const observed=[],failure=Error('original page failure');
 const page={goto(...args){observed.push(['goto',this,args]);if(args[1]==='fail')throw failure;return 'original response';}};
 const browser={async newPage(...args){observed.push(['newPage',this,args]);return page;}};
 const chromium={async launch(...args){observed.push(['launch',this,args]);return browser;}};
 const launch=chromium.launch,hook=installAttribution(chromium),options={headless:false},view={viewport:{width:1440,height:900}};
 const p=await (await chromium.launch(options)).newPage(view);
 const url='http://127.0.0.1:8301/?profile=1&locationPerf=1',nav={waitUntil:'domcontentloaded'};
 assert.equal(p.goto(url,nav),'original response');
 assert.throws(()=>p.goto('about:blank','fail'),error=>error===failure);
 assert.deepEqual(observed,[['launch',chromium,[options]],['newPage',browser,[view]],['goto',page,[url+'&renderTrace=1',nav]],['goto',page,['about:blank','fail']]]);
 assert.deepEqual(hook.evidence.navigations,[{original:url,observed:url+'&renderTrace=1'}]);
 hook.restore();assert.equal(chromium.launch,launch);
});
