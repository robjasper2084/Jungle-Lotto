/** Observed airport weather is a regional proxy, not exact conditions at each game location. */
import {reportedSnowStrength} from './snowPrecipitation.ts';
export const DETROIT_OBSERVATION_URL='https://api.weather.gov/stations/KDET/observations/latest';
export const WEATHER_MAX_AGE_MS=2*3600000;
export const WEATHER_POLL_MS=15*60000;
type RecordValue=Record<string,unknown>;
const obj=(v:unknown):RecordValue=>v!==null&&typeof v==='object'&&!Array.isArray(v)?v as RecordValue:{};
const number=(v:unknown,min:number,max:number)=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max?v:null;
const q=(v:unknown,units:Record<string,number>,min:number,max:number)=>{const a=obj(v),scale=typeof a.unitCode==='string'?units[a.unitCode]:undefined;return scale===undefined||typeof a.value!=='number'?null:number(a.value*scale,min,max);};
const cloudAmounts:Record<string,number>={CLR:0,SKC:0,NSC:0,NCD:0,FEW:.1875,SCT:.4375,BKN:.75,OVC:1,VV:1};
export type DetroitObservation=Readonly<{observedAt:number;cloudCover:number|null;windSpeed:number|null;windFromDegrees:number|null;visibilityMetres:number|null;humidity:number|null;temperatureC:number|null;rain:number|null;snow:boolean;snowIntensity:number;storm:boolean;fog:boolean;description:string}>;
export function parseDetroitObservation(value:unknown,now:number):DetroitObservation|null{
 const p=obj(obj(value).properties),observedAt=typeof p.timestamp==='string'?Date.parse(p.timestamp):NaN;
 if(!Number.isFinite(observedAt)||observedAt>now+60000||now-observedAt>WEATHER_MAX_AGE_MS)return null;
 const layers=Array.isArray(p.cloudLayers)?p.cloudLayers:[],covers=layers.map(x=>cloudAmounts[String(obj(x).amount)]).filter(Number.isFinite);
 const raw=typeof p.rawMessage==='string'?p.rawMessage.split(/\s+RMK\s+/)[0]:'';
 const description=typeof p.textDescription==='string'?p.textDescription.slice(0,120):'';
 const present=Array.isArray(p.presentWeather)?p.presentWeather.map(x=>String(obj(x).weather??'')).join(' '):'';
 const codes=raw.split(/\s+/).filter(x=>/^[+-]?(?:(?:SH|TS|FZ|BL|DR|MI|BC|PR)?(?:RA|DZ|SN|SG|PL|GR|GS|FG|BR|UP|IC|TS)){1,3}$/.test(x));
 const words=(description+' '+present).toLowerCase(),snowIntensity=reportedSnowStrength(codes,words),snow=snowIntensity>0,storm=codes.some(x=>x.includes('TS'))||/thunderstorm/.test(words),fog=codes.some(x=>/FG|BR/.test(x))||/\b(fog|mist)\b/.test(words);
 const rainCodes=codes.filter(x=>/RA|DZ/.test(x));
 const rain=rainCodes.length?Math.max(...rainCodes.map(x=>x.startsWith('+')?.9:x.startsWith('-')?.25:.6)):/\b(rain|drizzle)\b/.test(words)?.5:raw||description||present?0:null;
 const result={observedAt,cloudCover:covers.length?Math.max(...covers):null,windSpeed:q(p.windSpeed,{'wmoUnit:km_h-1':1/3.6,'wmoUnit:m_s-1':1,'wmoUnit:kn':.514444},0,100),windFromDegrees:q(p.windDirection,{'wmoUnit:degree_(angle)':1},0,360),visibilityMetres:q(p.visibility,{'wmoUnit:m':1,'wmoUnit:km':1000},0,200000),humidity:q(p.relativeHumidity,{'wmoUnit:percent':.01},0,1),temperatureC:q(p.temperature,{'wmoUnit:degC':1},-90,65),rain,snow,snowIntensity,storm,fog,description};
 return result.cloudCover===null&&result.windSpeed===null&&result.visibilityMetres===null&&result.humidity===null&&result.temperatureC===null&&result.rain===null&&!snow&&!storm&&!fog?null:result;
}
/** Meteorological direction is where wind comes FROM; game +X east,+Z south. */
export function weatherWindDirection(from:number){return ((-from*Math.PI/180)%(2*Math.PI)+2*Math.PI)%(2*Math.PI);}
export function observationWeather(o:DetroitObservation){
 const mode:'clear'|'rain'|'storm'|'fog'|undefined=o.storm?'storm':(o.rain??0)>0?'rain':o.fog?'fog':o.rain===null?undefined:'clear';
 // Falling snow remains separate from rain and its liquid-water effects.
 return {...(mode?{mode}:{}),...(o.rain!==null?{rain:o.rain}:{}),...(o.humidity!==null?{humidity:o.humidity}:{}),...(o.fog?{fog:Math.max(.15,Math.min(1,1-(o.visibilityMetres??2000)/10000))}:{}),...(o.windSpeed!==null&&(o.windFromDegrees!==null||o.windSpeed===0)?{windSpeed:Math.min(20,o.windSpeed),...(o.windFromDegrees!==null?{windDirection:weatherWindDirection(o.windFromDegrees)}:{})}:{})};
}
/** One request per 15 minutes, no per-frame network work; aborted on mode exit. */
export class DetroitWeatherFeed{
 private next=0;private request:AbortController|null=null;private last:DetroitObservation|null=null;private failed=false;
 private readonly load:typeof fetch;private readonly clock:()=>number;
 constructor(load:typeof fetch=fetch,clock:()=>number=Date.now){this.load=load;this.clock=clock;}
 update(enabled:boolean,now=this.clock()){
  if(!enabled){if(this.request){this.request.abort();this.request=null;this.next=0;}return;}
  if(this.request||now<this.next)return;
  this.next=now+WEATHER_POLL_MS;const request=new AbortController();this.request=request;
  const timeout=setTimeout(()=>request.abort(),10000);
  void this.load(DETROIT_OBSERVATION_URL,{headers:{Accept:'application/geo+json'},signal:request.signal,cache:'no-store',credentials:'omit'}).then(response=>{if(!response.ok)throw Error('Weather request failed');return response.json();}).then(value=>{if(this.request!==request||request.signal.aborted)return;const sample=parseDetroitObservation(value,this.clock());if(sample&&(!this.last||sample.observedAt>=this.last.observedAt)){this.last=sample;this.failed=false;}else this.failed=true;}).catch(()=>{if(this.request===request)this.failed=true;}).finally(()=>{clearTimeout(timeout);if(this.request===request)this.request=null;});
 }
 sample(now=this.clock()){return this.last&&now-this.last.observedAt<=WEATHER_MAX_AGE_MS&&this.last.observedAt<=now+60000?this.last:null;}
 status(now=this.clock()){const sample=this.sample(now);return sample?(this.failed?'Cached observation':'Station observation')+' · '+new Date(sample.observedAt).toISOString().slice(11,16)+' UTC'+(sample.snow?' · Snowfall reported · simulated flakes and lawn coverage where supported':''):this.request?'Loading Detroit weather…':'Live observation unavailable · manual weather';}
 dispose(){this.update(false);this.last=null;}
}
