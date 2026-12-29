import test from 'node:test';
import assert from 'node:assert/strict';
import {StarCalendar,detroitToday,detroitCivilToUtc,validStarDate,matchesStarInstant} from './starCalendar.ts';
import {normalizeSky,DEFAULT_SKY} from './skyModel.ts';
import {createSkyEnvironment,parseSkyEnvironment,SharedSkyEnvironment} from './skyEnvironment.ts';
import {networkSky} from './onlineProtocol.ts';

test('Detroit dates and UTC conversion do not use the device timezone',()=>{
 assert.equal(detroitToday(Date.parse('2026-12-12T02:00:00Z')),'2026-12-11');
 assert.equal(new Date(detroitCivilToUtc('2026-12-12',0)).toISOString(),'2026-12-12T05:00:00.000Z');
 assert.equal(new Date(detroitCivilToUtc('2026-06-12',0)).toISOString(),'2026-06-12T04:00:00.000Z');
 assert.equal(new Date(detroitCivilToUtc('2026-12-12',23.5)).toISOString(),'2026-12-13T04:30:00.000Z');
});
test('calendar validates dates and bounded optional packet fields',()=>{
 for(const value of ['2026-02-29','2026-13-01','1999-12-31','2101-01-01','2026-1-01','2026-12-12T00:00Z',{},null])assert.equal(validStarDate(value),false);
 assert(validStarDate('2024-02-29'));assert(validStarDate('2100-12-31'));
 assert.deepEqual(normalizeSky({date:'invalid',utcMs:Infinity}),DEFAULT_SKY);
 assert.throws(()=>detroitCivilToUtc('2026-12-12',24),RangeError);
 const settings={...DEFAULT_SKY,hour:0,date:'2026-12-12',utcMs:Date.parse('2026-12-12T05:00:00Z')};
 assert.deepEqual(networkSky(settings),settings);
 assert.equal(networkSky({...settings,utcMs:settings.utcMs+3600000}),undefined);
 const env=createSkyEnvironment(42,settings);assert.deepEqual(parseSkyEnvironment(env),env);
 assert.equal(parseSkyEnvironment({...env,settings:{...settings,date:'invalid'}}),null);
 assert.equal(parseSkyEnvironment({...env,settings:{...settings,utcMs:Infinity}}),null);
});
test('midnight, leap-day and year transitions preserve the actual elapsed instant',()=>{
 for(const [date,next] of [['2026-12-12','2026-12-13'],['2024-02-28','2024-02-29'],['2024-02-29','2024-03-01'],['2026-12-31','2027-01-01']]){
  const c=new StarCalendar(date,23.999);const before=c.utcMs;c.advance(7200);assert.equal(c.date,next);assert(Math.abs(c.hour-.001)<1e-8);assert.equal(c.utcMs-before,7200);
  c.advance(0);assert.equal(c.utcMs-before,7200);
 }
 const upper=new StarCalendar('2100-12-31',23.999);upper.advance(86400000);assert.equal(upper.date,'2100-12-31');assert(upper.hour<24);
 const lower=new StarCalendar('2000-01-01',0);lower.advance(-86400000);assert.equal(lower.date,'2000-01-01');assert.equal(lower.hour,0);
});
test('paused and zero-delta ticks cannot turn floating-point hour rounding into an extra day',()=>{
 for(const hour of [0,7.28,8.02,16.7,23.95]){
  const c=new StarCalendar('2026-12-12',hour),before=c.utcMs;
  for(let i=0;i<500;i++){c.tick(0,DEFAULT_SKY,false);c.tick(.1,DEFAULT_SKY,false);c.tick(0,DEFAULT_SKY,true);c.tick(-1,DEFAULT_SKY,true);c.tick(Infinity,DEFAULT_SKY,true);c.tick(.1,{...DEFAULT_SKY,cycle:false},true);}
  assert.equal(c.utcMs,before);assert.equal(c.date,'2026-12-12');
  c.tick(120,DEFAULT_SKY,true);assert.equal(c.utcMs-before,7200);
 }
});
test('accelerated time crosses Detroit daylight-saving gaps and folds continuously',()=>{
 const spring=new StarCalendar('2026-03-08',1.5),start=spring.utcMs;spring.advance(3600000);
 assert.equal(spring.hour,3.5);assert.equal(spring.utcMs-start,3600000);
 assert.equal(new StarCalendar('2026-03-08',2.5).hour,3.5);
 const autumn=new StarCalendar('2026-11-01',1.5),first=autumn.utcMs;autumn.advance(3600000);
 assert.equal(autumn.hour,1.5);assert.equal(autumn.utcMs-first,3600000);
 assert(matchesStarInstant(autumn.utcMs,autumn.date,autumn.hour));
 const joining=new StarCalendar(autumn.date,autumn.hour,autumn.utcMs);assert.equal(joining.utcMs,autumn.utcMs);
 autumn.advance(3600000);assert.equal(autumn.hour,2.5);
});
test('shared rooms retain host date, UTC instant and midnight progression',()=>{
 const calendar=new StarCalendar('2026-12-31',23.999);
 const settings={...DEFAULT_SKY,date:calendar.date,hour:calendar.hour,utcMs:calendar.utcMs};
 const shared=new SharedSkyEnvironment();shared.synchronize(createSkyEnvironment(7,settings));
 shared.tick(.1,true,false);const frame=shared.frame(16,0,'clear');
 assert.equal(frame.date,'2027-01-01');assert(Math.abs(frame.hour-.001)<1e-8);assert.equal(frame.utcMs,calendar.utcMs+7200);
 shared.tick(.1,false,false);assert.equal(shared.frame(16,0,'clear').utcMs,frame.utcMs);
 shared.tick(.1,true,true);assert.equal(shared.frame(16,0,'clear').utcMs,frame.utcMs);
 shared.synchronize(null);assert.equal(shared.frame(16,0,'clear').hour,16);
});
test('shared rooms preserve the second autumn occurrence when a guest joins',()=>{
 const second=Date.parse('2026-11-01T06:30:00Z');const settings={...DEFAULT_SKY,cycle:false,date:'2026-11-01',hour:1.5,utcMs:second};
 const shared=new SharedSkyEnvironment();shared.synchronize(createSkyEnvironment(8,settings));shared.tick(.1,true,false);
 assert.equal(shared.frame(0,0,'clear').utcMs,second);
});
