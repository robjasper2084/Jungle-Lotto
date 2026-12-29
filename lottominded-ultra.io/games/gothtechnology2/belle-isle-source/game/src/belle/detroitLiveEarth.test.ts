import test from 'node:test';
import assert from 'node:assert/strict';
import {detroitSkyAt,DetroitLiveClock,DetroitCloudObservations,parseDetroitObservation,observationFresh,WEATHER_MAX_AGE_MS,cloudTransition} from './detroitLiveEarth.ts';
import {sunDirection,cloudShape} from './skyModel.ts';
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

test('legacy lamp phase follows the actual solar elevation at both twilight crossings',()=>{
 for(const month of [0,2,5,8,11])for(let minute=0;minute<1440;minute+=5){
  const s=detroitSkyAt(Date.UTC(2026,month,15,0,minute));
  const a=s.direction[1],b=sunDirection(s.lightingHour)[1];
  if(Math.abs(a)<.2)assert(Math.abs(a-b)<1e-9);
  assert.equal(a>=0,b>=0);
 }
});
test('lunar direction is normalized and estimated illumination distinguishes new and full moon',()=>{
 const fresh=at('2024-04-08T18:17:00Z'),full=at('2024-03-25T07:00:00Z');
 assert(fresh.moon.illumination<.03);
 assert(full.moon.illumination>.97);
 for(const s of [fresh,full]){assert(Math.abs(Math.hypot(...s.moon.direction)-1)<1e-9);assert(s.moon.direction.every(Number.isFinite));}
});
test('cloud changes and missing-report fallback ease through the same bounded path',()=>{
 const current=cloudShape('clear',12),storm=cloudShape('overcast',12),original=current.coverage;
 cloudTransition(current,storm,.1);assert(current.coverage>original&&current.coverage<storm.coverage);
 for(let i=0;i<2000;i++)cloudTransition(current,storm,.1);
 assert(Math.abs(current.coverage-storm.coverage)<1e-8);
 const fallback=cloudShape('changing',12),before=current.coverage;
 cloudTransition(current,fallback,.1);assert(current.coverage<before&&current.coverage>fallback.coverage);
 const snapshot={...current};cloudTransition(current,fallback,NaN);assert.deepEqual(current,snapshot);
});

test('Detroit calendar month uses local time even across UTC month boundaries',()=>{
 assert.equal(at('2026-12-01T02:00:00Z').month,11);
 assert.equal(at('2026-12-01T06:00:00Z').month,12);
});

test('cancelled launch observation is rearmed on exploration without overlapping current polls',async t=>{
 const now=Date.now(),timestamp=new Date(now).toISOString();
 const pending:Array<{signal:AbortSignal|null|undefined;resolve:(response:Response)=>void}>=[];
 t.mock.method(globalThis,'fetch',(_url:unknown,init?:RequestInit)=>new Promise<Response>(resolve=>{
  pending.push({signal:init?.signal,resolve});
 }));
 const reply=(description:string)=>new Response(JSON.stringify({properties:{timestamp,textDescription:description,cloudLayers:[{amount:'BKN'}]}}),{status:200});
 const observations=new DetroitCloudObservations();
 try{
  observations.poll(now);assert.equal(pending.length,1);
  observations.cancel();assert.equal(pending[0].signal?.aborted,true);
  observations.poll(now+1);observations.poll(now+2);assert.equal(pending.length,2);
  pending[1].resolve(reply('Current observation'));
  await new Promise<void>(resolve=>setImmediate(resolve));
  assert.equal(observations.fresh(now+2)?.description,'Current observation');
  pending[0].resolve(reply('Cancelled observation'));
  await new Promise<void>(resolve=>setImmediate(resolve));
  assert.equal(observations.fresh(now+2)?.description,'Current observation');
  observations.cancel();observations.poll(now+3);assert.equal(pending.length,2);
 }finally{observations.cancel();for(const request of pending)request.resolve(reply('Cleanup'));}
});

test('weather diagnostics distinguish stale timestamps, HTTP failures, invalid JSON and fetch rejection without accepting them',async t=>{
 const now=Date.now(),old=new Date(now-WEATHER_MAX_AGE_MS-60000).toISOString();
 const cases:Array<{reply:()=>Promise<Response>;outcome:string;httpStatus:number|null;observedAt:number|null}>=[
  {reply:async()=>new Response(JSON.stringify({properties:{timestamp:old}})),outcome:'stale',httpStatus:200,observedAt:Date.parse(old)},
  {reply:async()=>new Response('',{status:429}),outcome:'http-error',httpStatus:429,observedAt:null},
  {reply:async()=>new Response('not JSON'),outcome:'invalid-json',httpStatus:200,observedAt:null},
  {reply:async()=>{throw new TypeError('Failed to fetch');},outcome:'network-error',httpStatus:null,observedAt:null},
  {reply:async()=>new Response(JSON.stringify({properties:{timestamp:'invalid'}})),outcome:'invalid-timestamp',httpStatus:200,observedAt:null}
 ];
 let next=cases[0];t.mock.method(globalThis,'fetch',()=>next.reply());
 for(const item of cases){
  next=item;const observations=new DetroitCloudObservations();
  observations.poll(now);assert.equal(observations.diagnostics(now).outcome,'pending');
  await new Promise<void>(resolve=>setImmediate(resolve));
  const diagnostic=observations.diagnostics(now);
  assert.equal(diagnostic.outcome,item.outcome);assert.equal(diagnostic.httpStatus,item.httpStatus);
  assert.equal(diagnostic.observedAt,item.observedAt);assert.equal(diagnostic.fresh,false);
  assert.equal(observations.fresh(now),null);assert.equal(diagnostic.nextPollAt,now+10*60*1000);
  assert(diagnostic.completedAt!==null);
 }
});

test('one timed-out initial weather request earns one bounded retry without changing freshness or extending the request deadline',async t=>{
 const now=Date.now();
 t.mock.timers.enable({apis:['setTimeout']});
 let calls=0;
 t.mock.method(globalThis,'fetch',(_url:unknown,init?:RequestInit)=>new Promise<Response>((_resolve,reject)=>{
  calls++;init?.signal?.addEventListener('abort',()=>reject(new DOMException('Aborted','AbortError')),{once:true});
 }));
 const observations=new DetroitCloudObservations();
 try{
  observations.poll(now);assert.equal(calls,1);
  t.mock.timers.tick(7999);assert.equal(observations.diagnostics(now).outcome,'pending');
  t.mock.timers.tick(1);await new Promise<void>(resolve=>setImmediate(resolve));
  const first=observations.diagnostics(now);
  assert.equal(first.outcome,'timeout');assert.equal(first.fresh,false);
  assert.equal(first.nextPollAt,first.completedAt!+15000);
  observations.poll(first.nextPollAt!-1);assert.equal(calls,1);
  observations.poll(first.nextPollAt!);assert.equal(calls,2);
  observations.poll(first.nextPollAt!+1);assert.equal(calls,2);
  t.mock.timers.tick(8000);await new Promise<void>(resolve=>setImmediate(resolve));
  const second=observations.diagnostics(now);
  assert.equal(second.outcome,'timeout');assert.equal(second.nextPollAt,first.nextPollAt!+10*60*1000);
  assert.equal(observations.fresh(now),null);
 }finally{observations.cancel();t.mock.timers.reset();}
});

test('an early opt-in station request can finish during preview and supply the first exploration frame without a duplicate fetch',async t=>{
 const now=Date.now(),timestamp=new Date(now).toISOString();
 let calls=0,resolveReport:(response:Response)=>void=()=>{};
 t.mock.method(globalThis,'fetch',()=>new Promise<Response>(resolve=>{calls++;resolveReport=resolve;}));
 const observations=new DetroitCloudObservations();
 try{
  observations.poll(now);
  observations.poll(now+1);observations.poll(now+2);
  assert.equal(calls,1);assert.equal(observations.fresh(now+2),null);
  resolveReport(new Response(JSON.stringify({properties:{timestamp,textDescription:'Clear',cloudLayers:[{amount:'CLR'}]}}),{status:200}));
  await new Promise<void>(resolve=>setImmediate(resolve));
  observations.poll(now+60000);
  assert.equal(calls,1);assert.equal(observations.fresh(now+60000)?.clouds,'clear');
  assert.equal(observations.fresh(now+WEATHER_MAX_AGE_MS+1),null);
 }finally{observations.cancel();}
});
