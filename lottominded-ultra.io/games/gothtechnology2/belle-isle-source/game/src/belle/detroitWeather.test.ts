import {test} from 'node:test';import assert from 'node:assert/strict';
import {parseDetroitObservation as parse,DetroitCloudObservations,WEATHER_MAX_AGE_MS,WEATHER_POLL_MS} from './detroitLiveEarth.ts';
import {windToward as weatherWindDirection,observationSettings,snowIntensity} from './detroitObservedWeather.ts';
function parseDetroitObservation(payload:unknown,stamp:number){
 const report=parse(payload,stamp);if(!report)return null;
 const w=report.weather,snow=snowIntensity(w);
 const covers={clear:0,wispy:.1875,scattered:.4375,layered:.75,overcast:1};
 return {...w,weather:w,cloudCover:report.clouds?covers[report.clouds as keyof typeof covers]:null,
  visibilityMetres:w.visibility,rain:observationSettings(w).rain,snow:snow>0,snowIntensity:snow};
}
const observationWeather=(o:NonNullable<ReturnType<typeof parseDetroitObservation>>)=>observationSettings(o.weather);
const now=Date.parse('2026-12-05T13:00:00Z');
const quantity=(value:number|null,unitCode:string)=>({value,unitCode});
const fixture=(overrides:Record<string,unknown>={})=>({properties:{timestamp:new Date(now).toISOString(),cloudLayers:[{amount:'FEW'},{amount:'BKN'}],windSpeed:quantity(36,'wmoUnit:km_h-1'),windDirection:quantity(270,'wmoUnit:degree_(angle)'),visibility:quantity(4000,'wmoUnit:m'),relativeHumidity:quantity(85,'wmoUnit:percent'),temperature:quantity(5,'wmoUnit:degC'),textDescription:'Light Rain',rawMessage:'METAR KDET 051300Z 27020KT 2SM -RA BKN020 05/03 A3000 RMK AO2',...overrides}});
test('station observation maps cloud category, units and meteorological wind to game coordinates',()=>{const o=parseDetroitObservation(fixture(),now)!;assert.equal(o.cloudCover,.75);assert.equal(o.windSpeed,10);assert.equal(o.visibilityMetres,4000);assert.equal(o.humidity,.85);assert.equal(o.rain,.25);const w=observationWeather(o);assert.equal(w.mode,'rain');assert.ok(Math.abs(Math.sin(w.windDirection!)-1)<1e-9);assert.equal(weatherWindDirection(0),0);assert.ok(Math.abs(weatherWindDirection(90)-3*Math.PI/2)<1e-9);});
test('stale, future and malformed data are rejected; unknown units remain unknown',()=>{assert.equal(parseDetroitObservation(fixture({timestamp:new Date(now-WEATHER_MAX_AGE_MS-1).toISOString()}),now),null);assert.equal(parseDetroitObservation(fixture({timestamp:new Date(now+120000).toISOString()}),now),null);assert.equal(parseDetroitObservation({},now),null);const o=parseDetroitObservation(fixture({cloudLayers:[],windSpeed:quantity(null,'wmoUnit:km_h-1'),visibility:quantity(100,'bogus')}),now)!;assert.equal(o.cloudCover,null);assert.equal(o.windSpeed,null);assert.equal(o.visibilityMetres,null);});
test('snow is reported separately, not fabricated as rain or measured accumulation',()=>{const o=parseDetroitObservation(fixture({textDescription:'Snow',rawMessage:'KDET 051300Z 00000KT 1SM SN OVC005 M03/M04 A3000'}),now)!;assert.equal(o.snow,true);assert.equal(o.rain,0);assert.equal(observationWeather(o).mode,'clear');});
test('feed throttles and rejects stale cached observations without losing manual fallback',async t=>{
 let count=0,clock=now;
 t.mock.method(Date,'now',()=>clock);
 t.mock.method(globalThis,'fetch',async()=>{count++;return new Response(JSON.stringify(fixture()),{status:200});});
 const feed=new DetroitCloudObservations();
 feed.poll(clock);feed.poll(clock);await new Promise(resolve=>setImmediate(resolve));
 assert.equal(count,1);assert.ok(feed.fresh(clock));clock+=WEATHER_POLL_MS-1;
 feed.poll(clock);assert.equal(count,1);clock=now+WEATHER_MAX_AGE_MS+1;assert.equal(feed.fresh(clock),null);feed.cancel();
});
test('late completion after cancellation cannot install observations',async t=>{
 let resolve!:(r:Response)=>void;
 t.mock.method(Date,'now',()=>now);
 t.mock.method(globalThis,'fetch',()=>new Promise<Response>(r=>{resolve=r;}));
 const feed=new DetroitCloudObservations();feed.poll(now);feed.cancel();
 resolve(new Response(JSON.stringify(fixture()),{status:200}));await new Promise(r=>setImmediate(r));
 assert.equal(feed.fresh(now),null);
});

test('reported snow intensity is independent of rain and excludes blowing-only snow',()=>{
 const snowy=parseDetroitObservation(fixture({textDescription:'Light snow',rawMessage:'KDET 051300Z 00000KT 2SM -SN OVC005 M03/M04 A3000'}),now)!;
 assert.equal(snowy.snowIntensity,.25);assert.equal(snowy.snow,true);assert.equal(snowy.rain,0);
 const mixed=parseDetroitObservation(fixture({textDescription:'Heavy rain and snow',rawMessage:'KDET 051300Z 00000KT 1SM +RASN OVC005 01/00 A3000'}),now)!;
 assert.equal(mixed.snowIntensity,.9);assert.equal(mixed.rain,.9);
 const blowing=parseDetroitObservation(fixture({textDescription:'Blowing snow',rawMessage:'KDET 051300Z 27020KT 2SM BLSN OVC005 M03/M04 A3000'}),now)!;
 assert.equal(blowing.snow,false);assert.equal(blowing.snowIntensity,0);
});
