import type {CloudType} from './skyModel.ts';
import {parseObservedWeather,type ObservedWeather} from './detroitObservedWeather.ts';

/** Fixed game-world coordinates; independent of player location and device timezone.
 * NOAA fractional-year solar approximation, east +X, up +Y, south +Z.
 * This is a reconstructed environment, not a live photographic sky. */
export const DETROIT_TIME_ZONE='America/Detroit';
export const DETROIT_OBSERVATION_URL='https://api.weather.gov/stations/KDET/observations/latest';
const lat=42.345*Math.PI/180,lon=-82.98,rad=Math.PI/180;
const monthFormat=new Intl.DateTimeFormat('en-US',{timeZone:DETROIT_TIME_ZONE,month:'numeric'});
const hourFormat=new Intl.DateTimeFormat('en-GB',{timeZone:DETROIT_TIME_ZONE,hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
const wrap=(n:number,period:number)=>((n%period)+period)%period;
/** Convert a real solar elevation into the legacy authored light phase used
 * by the existing bridge/street/traffic lamp controller. The civil clock and
 * true directional light never use this phase. Exact at twilight elevations. */
export function authoredLightingHour(direction:readonly [number,number,number]){
 const y=Math.max(-1,Math.min(1,direction[1])),c=Math.max(-1,Math.min(1,y/Math.sqrt(.82*.82+(1-.82*.82-.30*.30)*y*y)));
 const offset=Math.acos(c)*12/Math.PI;
 return wrap(12+(direction[0]>=0?-offset:offset),24);
}
/** Low-precision lunar ephemeris, with topocentric parallax. Directions are
 * estimates, not an observatory-grade lunar almanac. */
function lunarAt(timestamp:number,sun:readonly [number,number,number]){
 const d=timestamp/86400000-10957.5;
 const L=rad*wrap(218.316+13.176396*d,360),M=rad*wrap(134.963+13.064993*d,360),F=rad*wrap(93.272+13.229350*d,360);
 const l=L+6.289*rad*Math.sin(M),b=5.128*rad*Math.sin(F),e=23.4397*rad;
 const ra=Math.atan2(Math.sin(l)*Math.cos(e)-Math.tan(b)*Math.sin(e),Math.cos(l));
 const dec=Math.asin(Math.sin(b)*Math.cos(e)+Math.cos(b)*Math.sin(e)*Math.sin(l));
 const a=rad*wrap(280.16+360.9856235*d+lon,360)-ra;
 const east=-Math.cos(dec)*Math.sin(a),north=Math.cos(lat)*Math.sin(dec)-Math.sin(lat)*Math.cos(dec)*Math.cos(a);
 const up=Math.sin(lat)*Math.sin(dec)+Math.cos(lat)*Math.cos(dec)*Math.cos(a);
 const distance=385001-20905*Math.cos(M),localUp=up-6371/distance,norm=Math.hypot(east,north,localUp);
 const direction:[number,number,number]=[east/norm,localUp/norm,-north/norm];
 const elongationCos=east*sun[0]+up*sun[1]-north*sun[2];
 return {direction,illumination:Math.max(0,Math.min(1,(1-elongationCos)*.5))};
}
export function detroitSkyAt(timestamp:number){
 if(!Number.isFinite(timestamp))throw new RangeError('Invalid observation time');
 const d=new Date(timestamp),year=d.getUTCFullYear();
 const day=1+(Date.UTC(year,d.getUTCMonth(),d.getUTCDate())-Date.UTC(year,0,1))/86400000;
 const days=(Date.UTC(year+1,0,1)-Date.UTC(year,0,1))/86400000;
 const utcHour=d.getUTCHours()+d.getUTCMinutes()/60+d.getUTCSeconds()/3600;
 const g=2*Math.PI/days*(day-1+(utcHour-12)/24);
 const e=229.18*(.000075+.001868*Math.cos(g)-.032077*Math.sin(g)-.014615*Math.cos(2*g)-.040849*Math.sin(2*g));
 const dec=.006918-.399912*Math.cos(g)+.070257*Math.sin(g)-.006758*Math.cos(2*g)+.000907*Math.sin(2*g)-.002697*Math.cos(3*g)+.00148*Math.sin(3*g);
 const solarHour=wrap(utcHour+(e+4*lon)/60,24),a=(solarHour-12)*15*rad;
 const east=-Math.cos(dec)*Math.sin(a),north=Math.cos(lat)*Math.sin(dec)-Math.sin(lat)*Math.cos(dec)*Math.cos(a);
 const up=Math.sin(lat)*Math.sin(dec)+Math.cos(lat)*Math.cos(dec)*Math.cos(a);
 const direction:[number,number,number]=[east,up,-north];
 const clock=hourFormat.format(d),parts=clock.split(':').map(Number),hour=parts[0]+parts[1]/60+parts[2]/3600;
 // Remap the authored palette to actual seasonal dawn/noon/dusk, rather than
 // imposing its summerlike fixed sunset on the geographically computed sun.
 const half=Math.acos(Math.max(-1,Math.min(1,-Math.tan(lat)*Math.tan(dec))))/rad/15;
 const rise=12-half,set=12+half;
 const paletteHour=solarHour<rise?6*solarHour/rise:solarHour<12?6+6*(solarHour-rise)/half:solarHour<set?12+6.15*(solarHour-12)/half:18.15+5.85*(solarHour-set)/(24-set);
 return {timestamp,hour,month:Number(monthFormat.format(d)),clock:clock.slice(0,5),label:clock.slice(0,5)+' Detroit',elevationDegrees:Math.asin(Math.max(-1,Math.min(1,up)))/rad,direction,paletteHour,lightingHour:authoredLightingHour(direction),moon:lunarAt(timestamp,direction)};
}
export class DetroitLiveClock{
 private second=-Infinity;
 private value:ReturnType<typeof detroitSkyAt>|undefined;
 sample(now=Date.now()){
  const second=Math.floor(now/1000);
  if(!this.value||this.second!==second){this.value=detroitSkyAt(second*1000);this.second=second;}
  return this.value;
 }
}
/** One exponential easing for all cloud parameters, including stale fallback.
 * Does not alter cloud quality, geometry or the rendering budget. */
export function cloudTransition(current:{coverage:number;density:number;stretch:number;scale:number;overcast:number},target:typeof current,seconds:number){
 const t=1-Math.exp(-Math.max(0,Math.min(.1,Number.isFinite(seconds)?seconds:0))/8);
 current.coverage+=(target.coverage-current.coverage)*t;current.density+=(target.density-current.density)*t;
 current.stretch+=(target.stretch-current.stretch)*t;current.scale+=(target.scale-current.scale)*t;current.overcast+=(target.overcast-current.overcast)*t;
 return current;
}
export const WEATHER_POLL_MS=10*60*1000,WEATHER_MAX_AGE_MS=90*60*1000;
type Report=Readonly<{observedAt:number;clock:string;description:string;clouds:CloudType|null;weather:ObservedWeather}>;
export function observationFresh(report:Pick<Report,'observedAt'>,now:number){
 const age=now-report.observedAt;return Number.isFinite(age)&&age>=-60*1000&&age<=WEATHER_MAX_AGE_MS;
}
const object=(x:unknown):Record<string,unknown>|null=>x!==null&&typeof x==='object'&&!Array.isArray(x)?x as Record<string,unknown>:null;
/** Station reports, with null for missing or unsupported observations. */
export function parseDetroitObservation(payload:unknown,now:number):Report|null{
 const properties=object(object(payload)?.properties);if(!properties||typeof properties.timestamp!=='string')return null;
 const observedAt=Date.parse(properties.timestamp);if(!observationFresh({observedAt},now))return null;
 const layers=Array.isArray(properties.cloudLayers)?properties.cloudLayers:[];
 const amounts=layers.map(layer=>object(layer)?.amount);
 const clouds:CloudType|null=amounts.some(x=>x==='OVC'||x==='VV')?'overcast':amounts.includes('BKN')?'layered':amounts.includes('SCT')?'scattered':amounts.includes('FEW')?'wispy':amounts.some(x=>x==='CLR'||x==='SKC'||x==='NSC'||x==='NCD')?'clear':null;
 const description=typeof properties.textDescription==='string'?properties.textDescription.trim().slice(0,100):'Weather description unavailable';
 return {observedAt,clock:hourFormat.format(new Date(observedAt)).slice(0,5),description:description||'Weather description unavailable',clouds,weather:parseObservedWeather(properties)};
}
type ObservationAttempt={
 outcome:'idle'|'pending'|'accepted'|'stale'|'invalid-timestamp'|'http-error'|'network-error'|'invalid-json'|'timeout'|'cancelled';
 requestedAt:number|null;completedAt:number|null;httpStatus:number|null;observedAt:number|null;errorName:string|null;
};
/** Single bounded request, never awaited by game startup or frame submission. */
export class DetroitCloudObservations{
 private nextPoll=0;
 private timeoutRetryAt:number|null=null;
 private report:Report|null=null;
 private request:AbortController|null=null;
 private attempted=false;
 private attempt:ObservationAttempt={outcome:'idle',requestedAt:null,completedAt:null,httpStatus:null,observedAt:null,errorName:null};
 fresh(now:number){return this.report&&observationFresh(this.report,now)?this.report:null;}
 /** Read-only QA receipt, not another fetch or an alternative freshness gate. */
 diagnostics(now:number){return {...this.attempt,ageMs:this.attempt.observedAt===null?null:now-this.attempt.observedAt,fresh:!!this.fresh(now),nextPollAt:this.nextPoll||null};}
 status(now:number){
  const r=this.fresh(now);
  return r?'NWS KDET · '+r.description+' · observed '+r.clock+' Detroit'+(r.clouds?' · cloud estimate':' · cloud data missing')+(r.weather.windSpeed===null?'':' · wind '+r.weather.windSpeed.toFixed(1)+' m/s'+(r.weather.windFrom===null?'':' from '+Math.round(r.weather.windFrom)+'°'))+(r.weather.visibility===null?'':' · visibility '+(r.weather.visibility/1000).toFixed(1)+' km')+(r.weather.precipitation==='unknown'?'':' · '+r.weather.precipitation)
   :this.request?'Fetching Detroit cloud observations…':this.attempted?'Detroit observation unavailable or stale · cinematic clouds retained':'Detroit weather not requested yet';
 }
 poll(now:number){
  if(this.request||now<this.nextPoll)return;
  const retry=this.timeoutRetryAt!==null;
  this.timeoutRetryAt=null;
  this.nextPoll=now+WEATHER_POLL_MS;this.attempted=true;
  const request=this.request=new AbortController();
  this.attempt={outcome:'pending',requestedAt:now,completedAt:null,httpStatus:null,observedAt:null,errorName:null};
  let timedOut=false,readingJson=false;
  const timeout=setTimeout(()=>{timedOut=true;request.abort();},8000);
  void (async()=>{
   try{
    const response=await fetch(DETROIT_OBSERVATION_URL,{headers:{Accept:'application/geo+json'},signal:request.signal,credentials:'omit'});
    if(this.request!==request)return;
    this.attempt.httpStatus=response.status;
    if(!response.ok){this.attempt.outcome='http-error';return;}
    readingJson=true;
    const payload:unknown=await response.json();
    if(this.request!==request)return;
    const receivedAt=Date.now(),stamp=object(object(payload)?.properties)?.timestamp;
    const observedAt=typeof stamp==='string'?Date.parse(stamp):NaN;
    this.attempt.observedAt=Number.isFinite(observedAt)?observedAt:null;
    const report=parseDetroitObservation(payload,receivedAt);
    this.attempt.outcome=report?'accepted':this.attempt.observedAt===null?'invalid-timestamp':'stale';
    if(report&&(!this.report||report.observedAt>=this.report.observedAt||!this.fresh(receivedAt)))this.report=report;
   }catch(error){
    if(this.request===request){this.attempt.outcome=timedOut?'timeout':readingJson?'invalid-json':'network-error';this.attempt.errorName=error instanceof Error?error.name:'Error';}
    // Offline, CORS, rate limits and stale data retain only valid cached reports.
   }finally{
    clearTimeout(timeout);
    if(this.request===request){
     const completedAt=Date.now();this.attempt.completedAt=completedAt;this.request=null;
     // A timed-out initial request must not leave the browser without weather
     // for ten minutes. One bounded retry only, never overlap requests, and
     // retain the original deadline and 90-minute freshness validation.
     if(this.attempt.outcome==='timeout'&&!retry&&!this.fresh(completedAt)){
      this.timeoutRetryAt=completedAt+15000;this.nextPoll=this.timeoutRetryAt;
     }
    }
   }
  })();
 }
 cancel(){
  if(!this.request)return;
  // Preview restoration can interrupt the launch-time observation. An
  // aborted request must not consume the next ten-minute polling slot.
  // Successful or completed requests keep their normal cadence.
  const request=this.request;this.request=null;this.nextPoll=0;this.attempt.outcome='cancelled';this.attempt.completedAt=Date.now();request.abort();
 }
}
