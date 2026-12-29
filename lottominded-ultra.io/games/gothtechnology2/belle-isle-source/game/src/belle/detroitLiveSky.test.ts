import {test} from 'node:test';
import assert from 'node:assert/strict';
import {detroitSkyAt,DetroitLiveClock} from './detroitLiveEarth.ts';
const at=(iso:string)=>detroitSkyAt(Date.parse(iso));
test('Detroit clock follows EST, EDT, and DST jumps without player GPS',()=>{
 assert.equal(at('2026-12-05T12:31:00Z').label,'07:31 Detroit');
 assert.equal(at('2026-06-21T16:00:00Z').label,'12:00 Detroit');
 assert.equal(at('2026-03-08T06:59:59Z').label,'01:59 Detroit');
 assert.equal(at('2026-03-08T07:00:00Z').label,'03:00 Detroit');
 assert.equal(at('2026-11-01T05:30:00Z').label,'01:30 Detroit');
 assert.equal(at('2026-11-01T06:30:00Z').label,'01:30 Detroit');
});
test('geographic sun is normalized, east in morning, west in afternoon and lower in winter',()=>{
 const winter=at('2026-12-21T17:30:00Z'),summer=at('2026-06-21T17:30:00Z');
 assert.ok(winter.elevationDegrees>20&&winter.elevationDegrees<30);
 assert.ok(summer.elevationDegrees>65&&summer.elevationDegrees<75);
 assert.ok(winter.direction[2]>0&&summer.direction[2]>0);
 assert.ok(at('2026-06-21T12:00:00Z').direction[0]>0);
 assert.ok(at('2026-06-21T22:00:00Z').direction[0]<0);
 assert.ok(at('2026-12-21T05:00:00Z').elevationDegrees<0);
 for(const sample of [winter,summer,at('2026-06-21T12:00:00Z')])assert.ok(Math.abs(Math.hypot(...sample.direction)-1)<1e-12);
});
test('seasonal daylight palettes follow actual solar elevation',()=>{
 assert.ok(at('2026-12-21T23:30:00Z').paletteHour>19);
 assert.ok(at('2026-06-21T23:30:00Z').paletteHour<18.15);
 assert.ok(at('2026-12-21T10:00:00Z').paletteHour<5);
});
test('cache reuses samples within a second and recovers after pause or clock rollback',()=>{
 const clock=new DetroitLiveClock(),t=Date.parse('2026-12-05T12:31:00Z');
 assert.equal(clock.sample(t),clock.sample(t+999));
 assert.notEqual(clock.sample(t),clock.sample(t+1000));
 assert.equal(clock.sample(t+3600000).label,'08:31 Detroit');
 assert.equal(clock.sample(t).label,'07:31 Detroit');
 assert.throws(()=>detroitSkyAt(NaN),RangeError);
});
test('winter palette remains continuous through solar noon',()=>{
 const start=Date.parse('2026-12-21T16:00:00Z');
 let previous=detroitSkyAt(start).paletteHour;
 for(let i=1;i<=180;i++){
  const next=detroitSkyAt(start+i*60000).paletteHour;
  assert.ok(Math.abs(next-previous)<.1);
  previous=next;
 }
});
test('seasonal month follows Detroit midnight instead of UTC',()=>{
 assert.equal(detroitSkyAt(Date.parse('2027-01-01T04:59:59Z')).month,12);
 assert.equal(detroitSkyAt(Date.parse('2027-01-01T05:00:00Z')).month,1);
 assert.equal(detroitSkyAt(Date.parse('2026-07-01T03:59:59Z')).month,6);
 assert.equal(detroitSkyAt(Date.parse('2026-07-01T04:00:00Z')).month,7);
});
