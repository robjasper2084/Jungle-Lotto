import {reportedSnowStrength} from './snowPrecipitation.ts';
import type {WeatherSettings} from './weatherState.ts';

export type ObservedWeather=Readonly<{
 windSpeed:number|null;windFrom:number|null;visibility:number|null;temperature:number|null;humidity:number|null;
 precipitation:'unknown'|'none'|'rain'|'snow'|'mixed'|'freezing-rain';intensity:number|null;
 rainStrength?:number;snowStrength?:number;
 previousHourMm:number|null;fog:boolean;thunder:boolean;
}>;
const obj=(x:unknown):Record<string,unknown>|null=>x!==null&&typeof x==='object'&&!Array.isArray(x)?x as Record<string,unknown>:null;
const unit=(n:number)=>Math.min(1,Math.max(0,n));
function quantity(value:unknown,units:Record<string,number>,min:number,max:number):number|null{
 const q=obj(value);if(!q||typeof q.value!=='number'||!Number.isFinite(q.value)||typeof q.unitCode!=='string')return null;
 // Explicitly reject unknown/failed quality flags; never treat null as zero.
 if(typeof q.qualityControl==='string'&&!['V','S','C','G'].includes(q.qualityControl))return null;
 const factor=units[q.unitCode];if(typeof factor!=='number')return null;
 const result=q.value*factor;return result>=min&&result<=max?result:null;
}
const speedUnits={'wmoUnit:km_h-1':1/3.6,'wmoUnit:kn':.514444,'wmoUnit:km_h':1/3.6,'wmoUnit:m_s-1':1,'wmoUnit:kt':.514444};
const degrees={'wmoUnit:degree_(angle)':1,'wmoUnit:degree':1};
export function parseObservedWeather(p:Record<string,unknown>):ObservedWeather{
 const text=typeof p.textDescription==='string'?p.textDescription.toLowerCase():'';
 const groups=Array.isArray(p.presentWeather)?p.presentWeather.map(x=>String(obj(x)?.weather??'').toLowerCase()):[];
 // Only present-weather codes before RMK describe current precipitation.
 const raw=typeof p.rawMessage==='string'?p.rawMessage.split(/\s+RMK\s+/)[0]:'';
 const codes=raw.split(/\s+/).filter(x=>/^[+-]?(?:(?:SH|TS|FZ|BL|DR|MI|BC|PR)?(?:RA|DZ|SN|SG|PL|GR|GS|FG|BR|UP|IC|TS)){1,3}$/.test(x));
 const rainCodes=codes.filter(x=>/RA|DZ/.test(x));
 const rainStrength=rainCodes.length?Math.max(...rainCodes.map(code=>code.startsWith('+')?.9:code.startsWith('-')?.25:.6)):undefined;
 const snowStrength=reportedSnowStrength(codes,'')||undefined;
 const words=[text,...groups].join(' ').replace(/\b(?:blowing|drifting)\s+snow\b|\bsnow\s+depth\b/g,'');
 const condition=words+(rainStrength?' rain':'')+(snowStrength?' snow':'');
 const snow=/\bsnow\b|\bsnow showers?\b|\bsnow grains?\b/.test(condition),rain=/\brain\b|\bdrizzle\b/.test(condition),freezing=/\bfreezing (rain|drizzle)\b/.test(condition);
 const fog=/\bfog\b|\bmist\b/.test(condition),thunder=/\bthunderstorm\b|\bthunderstorms\b/.test(condition);
 const precipitation:ObservedWeather['precipitation']=freezing?'freezing-rain':snow&&rain?'mixed':snow?'snow':rain?'rain':/\b(clear|fair|cloudy|overcast|sunny|fog|mist)\b/.test(condition)?'none':'unknown';
 // A visual intensity category, not a measured instantaneous rain rate.
 const intensity=precipitation==='unknown'?null:precipitation==='none'?0:/\bheavy\b/.test(condition)?1:/\blight\b/.test(condition)?.35:.65;
 return {rainStrength,snowStrength,windSpeed:quantity(p.windSpeed,speedUnits,0,100),windFrom:quantity(p.windDirection,degrees,0,360),
 visibility:quantity(p.visibility,{'wmoUnit:m':1,'wmoUnit:km':1000},0,100000),temperature:quantity(p.temperature,{'wmoUnit:degC':1},-100,70),
 humidity:quantity(p.relativeHumidity,{'wmoUnit:percent':.01},0,1),precipitation,intensity,
 previousHourMm:quantity(p.precipitationLastHour,{'wmoUnit:mm':1,'wmoUnit:m':1000},0,500),fog,thunder};
}
/** Meteorological wind is FROM true north clockwise. The game uses a
 * direction TOWARD +Z south and +X east, hence negative bearing. */
export function windToward(from:number){return ((-from*Math.PI/180)%(2*Math.PI)+2*Math.PI)%(2*Math.PI);}
export function visibilityFog(visibility:number|null){
 return visibility===null?null:Math.min(.008,Math.sqrt(-Math.log(.02))/Math.max(250,visibility));
}
export function observationSettings(w:ObservedWeather):Partial<WeatherSettings>{
 const patch:Partial<WeatherSettings>={};
 if(w.windSpeed!==null&&(w.windFrom!==null||w.windSpeed===0)){patch.windSpeed=Math.min(20,w.windSpeed);if(w.windFrom!==null)patch.windDirection=windToward(w.windFrom);}
 if(w.humidity!==null)patch.humidity=w.humidity;
 if(w.precipitation!=='unknown'){
  const rain=w.precipitation==='rain'||w.precipitation==='mixed'||w.precipitation==='freezing-rain';
  patch.mode=rain?(w.thunder?'storm':'rain'):w.fog?'fog':'clear';
  patch.rain=rain?w.rainStrength??(w.intensity??0)*(w.precipitation==='mixed'?.5:1):0;
  if(w.fog)patch.fog=unit(((visibilityFog(w.visibility)??.001)-.0002)/.0065);
 }
 return patch;
}
export function snowIntensity(w:ObservedWeather|null){return w&&(w.precipitation==='snow'||w.precipitation==='mixed')?w.snowStrength??(w.intensity??0)*(w.precipitation==='mixed'?.5:1):0;}
/** A session-local visual cover estimate. Snow depth is not supplied by the
 * station. No collision, ice/friction, road elevation or gameplay mutation. */
export function evolveSnow(cover:number,w:ObservedWeather|null,seconds:number){
 const dt=Number.isFinite(seconds)?Math.max(0,Math.min(.1,seconds)):0;
 if(!w||w.temperature===null)return unit(cover);
 const accumulation=w.temperature<=1?snowIntensity(w)/3600:0;
 const melt=w.temperature>1?Math.min(1,(w.temperature-1)/10)/1800:0;
 return unit(cover+dt*(accumulation-melt));
}
export function snowSurfaceName(name:string){return /^(Park lawn|Beach sand|Concrete pathways|Poured concrete)$/.test(name);}
/** Compose only with the existing land shader, and only on eligible surfaces.
 * One scalar; no new meshes, textures, render targets or passes. */
export function snowSurfaceShader(fragment:string){
 if(fragment.includes('uniform float belleLiveSnowCover;'))return fragment;
 return 'uniform float belleLiveSnowCover;\n'+fragment.replace('#include <color_fragment>',`#include <color_fragment>
 if(belleLiveSnowCover>.001){
  vec3 snowSurface=cross(dFdx(belleAtmosphereWorld),dFdy(belleAtmosphereWorld));
  float snowSlope=abs(snowSurface.y)/max(.000001,length(snowSurface));
  float snowPatch=.68+.32*sin(belleAtmosphereWorld.x*.19+sin(belleAtmosphereWorld.z*.17));
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.82,.87,.91),clamp(belleLiveSnowCover*smoothstep(.55,.85,snowSlope)*snowPatch,0.,1.));
 }`);
}
