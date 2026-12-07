import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {deriveIpadEmulation,originalDriverBlob} from './sustained-ipad-emulator.mjs';

const originalBytes=readFileSync(new URL('./sustained-ride-profile.mjs',import.meta.url));
const original=originalBytes.toString('utf8');
const gitBlob=bytes=>createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');

test('original 90-second Chrome Metal rider driver is exact pinned source',()=>{
 assert.equal(gitBlob(originalBytes),originalDriverBlob);
 assert(original.includes("const quality=device==='phone'?'smooth':'high';"));
 assert(original.includes('trusted-W-keyup'));
});

test('iPad viewport and real touch emulation are the only three driver edits',()=>{
 const next=deriveIpadEmulation(original);
 assert.notEqual(next,original);
 const replacements=[
  ["const device=process.env.BELLE_PROFILE_DEVICE==='phone'?'phone':'desktop';",
   "const device=process.env.BELLE_PROFILE_DEVICE==='ipad'?'ipad':process.env.BELLE_PROFILE_DEVICE==='phone'?'phone':'desktop';"],
  ["const viewport=device==='phone'?{width:390,height:844}:{width:1440,height:900};",
   "const viewport=device==='ipad'?{width:834,height:1194}:device==='phone'?{width:390,height:844}:{width:1440,height:900};"],
  ["page=await browser.newPage({viewport,deviceScaleFactor:1,isMobile:device==='phone',hasTouch:device==='phone',reducedMotion:'reduce'});",
   "page=await browser.newPage({viewport,deviceScaleFactor:device==='ipad'?2:1,isMobile:device==='phone'||device==='ipad',hasTouch:device==='phone'||device==='ipad',reducedMotion:'reduce'});"]
 ];
 let restored=next;
 for(const [before,after] of replacements){
  assert.equal(restored.split(after).length-1,1);
  restored=restored.replace(after,before);
 }
 assert.equal(restored,original,'Game path, trusted key release, quality and all thresholds remain byte-identical');
 assert.equal(next.split("const quality=device==='phone'?'smooth':'high';").length-1,1);
 assert.equal(next.split('trusted-W-keyup').length-1,original.split('trusted-W-keyup').length-1);
});

test('unknown or duplicated source markers fail instead of silently changing a different harness',()=>{
 assert.throws(()=>deriveIpadEmulation(original.replace("const device=process.env.BELLE_PROFILE_DEVICE==='phone'?'phone':'desktop';",'')),/Unrecognized/);
 assert.throws(()=>deriveIpadEmulation(original+original),/Unrecognized/);
});
