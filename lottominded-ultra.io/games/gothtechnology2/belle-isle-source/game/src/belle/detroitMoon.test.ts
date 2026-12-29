import {test} from 'node:test';
import assert from 'node:assert/strict';
import {detroitSkyAt,DetroitLiveClock} from './detroitLiveEarth.ts';
const detroitMoonAt=(timestamp:number)=>detroitSkyAt(timestamp).moon;
const at=(iso:string)=>detroitMoonAt(Date.parse(iso));
// US Naval Observatory, Dates of Primary Phases of the Moon, 2026 (UTC).
// https://aa.usno.navy.mil/calculated/moon/phases?year=2026
 test('lunar illumination matches USNO new, quarter and full moon dates',()=>{
 for(const [iso,expected] of [['2026-12-09T00:52:00Z',0],['2026-12-17T05:42:00Z',.5],['2026-12-24T01:28:00Z',1],['2026-12-30T18:59:00Z',.5],['2026-06-29T23:56:00Z',1]] as const)assert.ok(Math.abs(at(iso).illumination-expected)<.03,iso);
});
test('moon is a normalized continuous geographic vector and rises and sets',()=>{
 const start=Date.parse('2026-12-24T00:00:00Z');let previous=detroitMoonAt(start),min=1,max=-1;
 for(let n=1;n<=1440;n++){const next=detroitMoonAt(start+n*60000);assert.ok(Math.abs(Math.hypot(...next.direction)-1)<1e-12);assert.ok(Math.hypot(...next.direction.map((x,i)=>x-previous.direction[i]))<.01);assert.ok(next.illumination>=0&&next.illumination<=1);min=Math.min(min,next.direction[1]);max=Math.max(max,next.direction[1]);previous=next;}
 assert.ok(min<0&&max>0);
});
test('lunar clock caches and resumes from UTC time rather than simulation time',()=>{
 const clock=new DetroitLiveClock(),t=Date.parse('2026-12-05T12:31:00Z');assert.equal(clock.sample(t),clock.sample(t+999));assert.notEqual(clock.sample(t),clock.sample(t+1000));assert.deepEqual(clock.sample(t+86400000).moon,detroitMoonAt(t+86400000));assert.throws(()=>detroitMoonAt(NaN),RangeError);
});
