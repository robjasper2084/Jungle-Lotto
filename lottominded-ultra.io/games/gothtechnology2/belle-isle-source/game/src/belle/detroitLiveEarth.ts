import type {CloudType} from './skyModel.ts';

/** Fixed game-world coordinates; independent of player location and device timezone.
 * NOAA fractional-year solar approximation, east +X, up +Y, south +Z.
 * This is a reconstructed environment, not a live photographic sky. */
export const DETROIT_TIME_ZONE='America/Detroit';
export const DETROIT_OBSERVATION_URL='https://api.weather.gov/stations/KDET/observations/latest';
const lat=42.345*Math.PI/180,lon=-82.98,rad=Math.PI/180;
const hourFormat=new Intl.DateTimeFormat('en-GB',{timeZone:DETROIT_TIME_ZONE,hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
const wrap=(n:number,period:number)=>((n%period)+period)%period;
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
 return {timestamp,hour,clock:clock.slice(0,5),direction,paletteHour};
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
export const WEATHER_POLL_MS=10*60*1000,WEATHER_MAX_AGE_MS=90*60*1000;
type Report=Readonly<{observedAt:number;clock:string;description:string;clouds:CloudType|null}>;
export function observationFresh(report:Pick<Report,'observedAt'>,now:number){
 const age=now-report.observedAt;return Number.isFinite(age)&&age>=-5*60*1000&&age<=WEATHER_MAX_AGE_MS;
}
const object=(x:unknown):Record<string,unknown>|null=>x!==null&&typeof x==='object'&&!Array.isArray(x)?x as Record<string,unknown>:null;
/** Cloud categories only: no fabricated radar, rain amount, visibility or snow. */
export function parseDetroitObservation(payload:unknown,now:number):Report|null{
 const properties=object(object(payload)?.properties);if(!properties||typeof properties.timestamp!=='string')return null;
 const observedAt=Date.parse(properties.timestamp);if(!observationFresh({observedAt},now))return null;
 const layers=Array.isArray(properties.cloudLayers)?properties.cloudLayers:[];
 const amounts=layers.map(layer=>object(layer)?.amount);
 const clouds:CloudType|null=amounts.some(x=>x==='OVC'||x==='VV')?'overcast':amounts.includes('BKN')?'layered':amounts.includes('SCT')?'scattered':amounts.includes('FEW')?'wispy':amounts.some(x=>x==='CLR'||x==='SKC'||x==='NSC'||x==='NCD')?'clear':null;
 const description=typeof properties.textDescription==='string'?properties.textDescription.trim().slice(0,100):'Weather description unavailable';
 return {observedAt,clock:hourFormat.format(new Date(observedAt)).slice(0,5),description:description||'Weather description unavailable',clouds};
}
/** Single bounded request, never awaited by game startup or frame submission. */
export class DetroitCloudObservations{
 private nextPoll=0;
 private report:Report|null=null;
 private request:AbortController|null=null;
 private attempted=false;
 fresh(now:number){return this.report&&observationFresh(this.report,now)?this.report:null;}
 status(now:number){
  const r=this.fresh(now);
  return r?'NWS KDET · '+r.description+' · observed '+r.clock+' Detroit'+(r.clouds?' · cloud estimate':' · cloud data missing')
   :this.request?'Fetching Detroit cloud observations…':this.attempted?'Detroit observation unavailable or stale · cinematic clouds retained':'Detroit weather not requested yet';
 }
 poll(now:number){
  if(this.request||now<this.nextPoll)return;
  this.nextPoll=now+WEATHER_POLL_MS;this.attempted=true;
  const request=this.request=new AbortController();
  const timeout=setTimeout(()=>request.abort(),8000);
  void (async()=>{
   try{
    const response=await fetch(DETROIT_OBSERVATION_URL,{headers:{Accept:'application/geo+json'},signal:request.signal,credentials:'omit'});
    if(!response.ok)throw Error('NWS '+response.status);
    const report=parseDetroitObservation(await response.json(),Date.now());
    if(this.request===request&&report)this.report=report;
   }catch{/* Offline, CORS, rate limits and stale data retain only valid cached reports. */}
   finally{clearTimeout(timeout);if(this.request===request)this.request=null;}
  })();
 }
 cancel(){if(this.request){this.request.abort();this.request=null;}}
}
