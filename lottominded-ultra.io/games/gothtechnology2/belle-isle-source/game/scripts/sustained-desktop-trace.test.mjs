import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {isGameUrl,ORIGINAL_HARNESS_BLOB} from './sustained-desktop-trace-contract.mjs';
import {isGameUrl as phoneDiagnosticUrl} from './sustained-trace-contract.mjs';

test('full desktop trace uses the original locationPerf route, not the reduced scene route',()=>{
 const url='http://127.0.0.1:49188/?profile=1&locationPerf=1';
 assert.ok(isGameUrl(url));
 assert.equal(phoneDiagnosticUrl(url),false);
 assert.equal(isGameUrl('http://127.0.0.1:49188/?profile=1&perfProbe=1'),false);
 assert.equal(isGameUrl('http://127.0.0.1:49188/?profile=1&locationPerf=1&perfProbe=1'),false);
 assert.equal(isGameUrl('https://127.0.0.1:49188/?profile=1&locationPerf=1'),false);
 assert.equal(isGameUrl('http://localhost:49188/?profile=1&locationPerf=1'),false);
 assert.equal(isGameUrl('http://127.0.0.1:49188/?locationPerf=1'),false);
 assert.equal(ORIGINAL_HARNESS_BLOB,'c722b5810a7693e5ece72ed00b4401e7cde7267a');
});
test('desktop collector uses bounded categories and a source-pinned original harness',async()=>{
 const observer=await readFile(new URL('./sustained-desktop-trace-observer.mjs',import.meta.url),'utf8');
 const harness=await readFile(new URL('./sustained-ride-profile.mjs',import.meta.url),'utf8');
 assert.match(observer,/isGameUrl\(args\[0\]\)/);
 assert.match(observer,/isGameUrl\(evidence\.targetAtStart\.targetInfo\.url\)/);
 assert.match(observer,/source\?\.harness\?\.gitBlob===ORIGINAL_HARNESS_BLOB/);
 assert.match(observer,/recordMode:'recordUntilFull'/);
 assert.match(observer,/const categories=\['devtools\.timeline','blink\.user_timing','renderer\.scheduler','viz','disabled-by-default-gpu\.service'\]/);
 assert.match(harness,/locationPerf=1/);
 assert.match(harness,/BELLE_PROFILE_DEVICE/);
 assert.match(harness,/BELLE_PROFILE_MODE/);
 assert.match(harness,/BELLE_PROFILE_SECONDS/);
});
