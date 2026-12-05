/** Local, deterministic weather. Distances are metres; X is east and Z south. */
export type WeatherMode='clear'|'rain'|'storm'|'fog';
export type WeatherQuality='smooth'|'automatic'|'high';
export type WeatherSettings={mode:WeatherMode;rain:number;humidity:number;fog:number;windSpeed:number;windDirection:number;particles:boolean;thunder:boolean};
export type WeatherSnapshot=Readonly<{
 sequence:number;simulationTime:number;visualTime:number;running:boolean;reducedMotion:boolean;
 mode:WeatherMode;rain:number;humidity:number;wetness:number;windX:number;windZ:number;gust:number;
 fogDensity:number;mist:number;lightning:number;lightningEventId:number;lightningX:number;lightningY:number;lightningZ:number;night:number;
}>;
export type WeatherSample={rain:number;exposure:number;wetness:number;windX:number;windZ:number;fogDensity:number;night:number};
export type WeatherUpdate={running:boolean;reducedMotion:boolean;quality:WeatherQuality;xr?:boolean;night?:number};
export const WEATHER_STORAGE_KEY='belle-local-weather-v1';
export const DEFAULT_WEATHER:Readonly<WeatherSettings>=Object.freeze({mode:'clear',rain:.65,humidity:.35,fog:.55,windSpeed:3,windDirection:1.1,particles:true,thunder:false});
/** Fixed rain cells cover the corridor and island. The camera never moves them. */
export const WEATHER_CELLS=Object.freeze([
 Object.freeze({x:170,z:80,radius:800}),Object.freeze({x:1160,z:1100,radius:860}),
 Object.freeze({x:2310,z:490,radius:920}),Object.freeze({x:3440,z:1110,radius:820}),
]);
const modes:readonly string[]=['clear','rain','storm','fog'];
export const weatherUnit=(n:number)=>Math.max(0,Math.min(1,Number.isFinite(n)?n:0));
const bounded=(value:unknown,fallback:number,maximum=1)=>typeof value==='number'&&Number.isFinite(value)?Math.max(0,Math.min(maximum,value)):fallback;
export function normalizeWeather(value:Partial<WeatherSettings>|null|undefined):WeatherSettings{
 const v=value??{},d=DEFAULT_WEATHER;
 const direction=typeof v.windDirection==='number'&&Number.isFinite(v.windDirection)?((v.windDirection%(Math.PI*2))+Math.PI*2)%(Math.PI*2):d.windDirection;
 return{mode:modes.includes(v.mode??'')?v.mode!:d.mode,rain:bounded(v.rain,d.rain),humidity:bounded(v.humidity,d.humidity),fog:bounded(v.fog,d.fog),windSpeed:bounded(v.windSpeed,d.windSpeed,20),windDirection:direction,particles:typeof v.particles==='boolean'?v.particles:d.particles,thunder:typeof v.thunder==='boolean'?v.thunder:d.thunder};
}
export function weatherCellWeight(x:number,z:number):number{
 if(!Number.isFinite(x)||!Number.isFinite(z))return 0;
 let amount=0;
 for(const cell of WEATHER_CELLS){
  const dx=x-cell.x,dz=z-cell.z;
  // Outside this conservatively padded square the original clamped cell
  // weight is exactly zero. Keep hypot and its arithmetic at every boundary.
  const limit=cell.radius+1;
  if(Math.abs(dx)>limit||Math.abs(dz)>limit)continue;
  const t=weatherUnit(1-Math.hypot(dx,dz)/cell.radius);amount=Math.max(amount,t*t*(3-2*t));
 }
 return .2+.8*amount;
}
export function sampleWeather(frame:WeatherSnapshot,x:number,y:number,z:number,out:WeatherSample={rain:0,exposure:1,wetness:0,windX:0,windZ:0,fogDensity:0,night:0}):WeatherSample{
 out.rain=frame.rain*weatherCellWeight(x,z);out.exposure=1;out.wetness=frame.wetness;
 const shear=weatherUnit((y-10)/290),angle=shear*.28,c=Math.cos(angle),s=Math.sin(angle),speed=1+shear*.6;
 out.windX=(frame.windX*c-frame.windZ*s)*speed;out.windZ=(frame.windX*s+frame.windZ*c)*speed;
 out.fogDensity=frame.fogDensity;out.night=frame.night;return out;
}
/** Weather state has no DOM, scene, timer, random source, physics or render side effects. */
export class WeatherState{
 private settings:WeatherSettings;
 private frame:{-readonly[K in keyof WeatherSnapshot]:WeatherSnapshot[K]}={sequence:0,simulationTime:0,visualTime:0,running:false,reducedMotion:false,mode:'clear',rain:0,humidity:.35,wetness:0,windX:0,windZ:0,gust:0,fogDensity:0,mist:0,lightning:0,lightningEventId:0,lightningX:0,lightningY:180,lightningZ:0,night:0};
 private nextEvent=12;private flashTime=-Infinity;
 constructor(settings:Partial<WeatherSettings>|null=DEFAULT_WEATHER){this.settings=normalizeWeather(settings);this.derive(0);}
 configure(next:Partial<WeatherSettings>){
  const before=this.settings.mode;this.settings=normalizeWeather({...this.settings,...next});
  if(before!==this.settings.mode){this.frame.lightning=0;this.flashTime=-Infinity;this.nextEvent=this.frame.simulationTime+12;}
  this.derive(0);
 }
 getSettings():WeatherSettings{return {...this.settings};}
 /** Snapshot is a copy: consumers cannot mutate the controller's state. */
 getSnapshot():WeatherSnapshot{return {...this.frame};}
 update(seconds:number,input:WeatherUpdate):WeatherSnapshot{
  const dt=input.running&&Number.isFinite(seconds)?Math.max(0,Math.min(.1,seconds)):0;
  this.frame.sequence++;this.frame.running=!!input.running;this.frame.reducedMotion=!!input.reducedMotion;
  this.frame.simulationTime+=dt;if(!input.reducedMotion)this.frame.visualTime+=dt;
  this.frame.night=weatherUnit(input.night??this.frame.night);
  if(this.settings.mode==='storm'&&input.running&&this.frame.simulationTime>=this.nextEvent){
   const event=++this.frame.lightningEventId,cell=WEATHER_CELLS[(event-1)%WEATHER_CELLS.length];
   this.frame.lightningX=cell.x+Math.sin(event*2.17)*210;this.frame.lightningZ=cell.z+Math.cos(event*1.31)*210;
   this.frame.lightningY=150+(event%3)*32;this.flashTime=this.frame.visualTime;
   // A single broad pulse, at most once per twenty seconds; no strobe bursts.
   this.nextEvent=this.frame.simulationTime+20+(event%4)*3;
  }
  if(input.reducedMotion||!input.running)this.flashTime=-Infinity;
  this.derive(dt);return this.getSnapshot();
 }
 private derive(dt:number){
  const s=this.settings,f=this.frame;f.mode=s.mode;f.rain=s.mode==='rain'||s.mode==='storm'?s.rain:0;
  f.humidity=Math.max(s.humidity,s.mode==='rain'?.82:s.mode==='storm'?.92:s.mode==='fog'?.88:0);
  const wetTarget=weatherUnit(f.rain*.9+Math.max(0,f.humidity-.68)*2.2);
  if(dt>0)f.wetness+=(wetTarget-f.wetness)*(1-Math.exp(-dt/(wetTarget>f.wetness?4:50)));
  f.gust=.5+.32*Math.sin(f.simulationTime*.31)+.18*Math.sin(f.simulationTime*.097+1.3);
  const speed=s.windSpeed*(.78+.35*f.gust);f.windX=Math.sin(s.windDirection)*speed;f.windZ=Math.cos(s.windDirection)*speed;
  const fog=s.mode==='fog'?s.fog:s.mode==='storm'?.17*s.rain:s.mode==='rain'?.065*s.rain:0;
  f.fogDensity=fog>0?.00020+fog*.0065:0;f.mist=s.mode==='fog'?s.fog:s.mode==='rain'||s.mode==='storm'?s.rain*.12:0;
  const age=f.visualTime-this.flashTime;
  f.lightning=s.mode==='storm'&&f.running&&!f.reducedMotion&&age>=0&&age<.8?Math.sin(Math.PI*age/.8)**2*.28:0;
 }
}

/** Uniform-driven rain field matches weatherCellWeight; no per-view state. */
export const WEATHER_FIELD_GLSL=`
float belleWeatherCell(vec2 p,vec3 cell){float t=clamp(1.-length(p-cell.xy)/cell.z,0.,1.);return t*t*(3.-2.*t);}
float belleWeatherRainAt(vec2 p){
 return belleWeatherRain*(.2+.8*max(max(belleWeatherCell(p,vec3(170.,80.,800.)),belleWeatherCell(p,vec3(1160.,1100.,860.))),max(belleWeatherCell(p,vec3(2310.,490.,920.)),belleWeatherCell(p,vec3(3440.,1110.,820.)))));
}
`;
/** Same altitude multiplier and veer as sampleWeather. */
export const WEATHER_WIND_GLSL=`
vec2 weatherWindAtHeight(float height){float shear=clamp((height-10.)/290.,0.,1.),angle=shear*.28;float c=cos(angle),s=sin(angle);return mat2(c,s,-s,c)*weatherWind*(1.+shear*.6);}
`;
