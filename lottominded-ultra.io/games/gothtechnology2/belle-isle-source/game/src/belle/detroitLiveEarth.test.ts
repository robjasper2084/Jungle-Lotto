import test from 'node:test';
import assert from 'node:assert/strict';
import {detroitSkyAt,DetroitLiveClock,parseDetroitObservation,observationFresh,WEATHER_MAX_AGE_MS} from './detroitLiveEarth.ts';
const at=(s:string)=>detroitSkyAt(Date.parse(s));
test('Detroit civil clock respects winter, summer, spring jump and fall repeat',()=>{
 assert.equal(at('2026-12-05T12:31:00Z').clock,'07:31');
 assert.equal(at('2026-07-04T12:31:00Z').clock,'08:31');
 assert.equal(at('2026-03-08T06:59:00Z').clock,'01:59');
 assert.equal(at('2026-03-08T07:00:00Z').clock,'03:00');
 assert.equal(at('2026-11-01T05:59:00Z').clock,'01:59');
 assert.equal(at('2026-11-01T06:00:00Z').clock,'01:00');
});
test('sun points east in the morning, west in the evening, and accounts for seasons',()=>{
 const winter=at('2026-12-05T17:30:00Z'),summer=at('2026-06-21T17:30:00Z');
 assert(winter.direction[1]>.35&&winter.direction[1]<.5);
 assert(summer.direction[1]>.9&&summer.direction[1]>winter.direction[1]);
 assert(at('2026-12-05T14:00:00Z').direction[0]>0);
 assert(at('2026-12-05T20:00:00Z').direction[0]<0);
 assert(at('2026-12-05T12:31:00Z').direction[1]<0);
 for(let h=0;h<24;h++){const s=detroitSkyAt(Date.UTC(2026,11,5,h));assert(Math.abs(Math.hypot(...s.direction)-1)<1e-9);assert(s.paletteHour>=0&&s.paletteHour<24);}
});
test('clock caches within one second and jumps to wall time after resuming',()=>{
 const clock=new DetroitLiveClock(),n=Date.parse('2026-12-05T12:31:00Z');
 assert.equal(clock.sample(n),clock.sample(n+999));
 assert.equal(clock.sample(n+3600000).clock,'08:31');
});
test('cloud observations use strongest reported layer, never invent missing or stale reports',()=>{
 const now=Date.parse('2026-12-05T12:31:00Z'),timestamp='2026-12-05T12:10:00Z';
 const payload=(amounts:string[])=>({properties:{timestamp,textDescription:'Mostly Cloudy',cloudLayers:amounts.map(amount=>({amount}))}});
 assert.equal(parseDetroitObservation(payload(['FEW','BKN']),now)?.clouds,'layered');
 assert.equal(parseDetroitObservation(payload(['OVC']),now)?.clouds,'overcast');
 assert.equal(parseDetroitObservation(payload(['CLR']),now)?.clouds,'clear');
 assert.equal(parseDetroitObservation(payload([]),now)?.clouds,null);
 assert.equal(parseDetroitObservation({},now),null);
 assert.equal(parseDetroitObservation(payload(['OVC']),now+WEATHER_MAX_AGE_MS),null);
 assert.equal(observationFresh({observedAt:now+600000},now),false);
});
