/** Detroit wall-clock astronomy, independent of the player's time zone and GPS.
 * Approximate NOAA fractional-year solar equations; no atmospheric refraction.
 * Map axes: east +X, up +Y, south +Z. Existing art palettes remain authored.
 */
export const DETROIT_SKY_LOCATION=Object.freeze({latitude:42.3450366,longitude:-82.97,timeZone:'America/Detroit'});
const RAD=Math.PI/180;
const format=new Intl.DateTimeFormat('en-US',{timeZone:DETROIT_SKY_LOCATION.timeZone,month:'numeric',hourCycle:'h23',hour:'2-digit',minute:'2-digit',second:'2-digit'});
const mix=(a:number,b:number,t:number)=>a+(b-a)*Math.max(0,Math.min(1,t));
export type DetroitSkySample=Readonly<{civilHour:number;month:number;label:string;paletteHour:number;direction:[number,number,number];elevationDegrees:number}>;
export function detroitSkyAt(epochMs:number):DetroitSkySample{
 if(!Number.isFinite(epochMs))throw new RangeError('Invalid sky timestamp');
 const date=new Date(epochMs);if(!Number.isFinite(date.getTime()))throw new RangeError('Invalid sky timestamp');
 const parts=format.formatToParts(date),part=(type:string)=>Number(parts.find(p=>p.type===type)?.value);
 const h=part('hour'),m=part('minute'),s=part('second'),civilHour=h+m/60+s/3600;
 const utcHour=date.getUTCHours()+date.getUTCMinutes()/60+date.getUTCSeconds()/3600;
 const year=date.getUTCFullYear(),start=Date.UTC(year,0,1),days=(Date.UTC(year+1,0,1)-start)/86400000;
 const day=Math.floor((epochMs-start)/86400000)+1;
 const gamma=2*Math.PI/days*(day-1+(utcHour-12)/24);
 const equation=229.18*(.000075+.001868*Math.cos(gamma)-.032077*Math.sin(gamma)-.014615*Math.cos(2*gamma)-.040849*Math.sin(2*gamma));
 const dec=.006918-.399912*Math.cos(gamma)+.070257*Math.sin(gamma)-.006758*Math.cos(2*gamma)+.000907*Math.sin(2*gamma)-.002697*Math.cos(3*gamma)+.00148*Math.sin(3*gamma);
 const minutes=((utcHour*60+equation+4*DETROIT_SKY_LOCATION.longitude)%1440+1440)%1440;
 const angle=(minutes/4-180)*RAD,lat=DETROIT_SKY_LOCATION.latitude*RAD;
 const east=-Math.cos(dec)*Math.sin(angle),up=Math.sin(lat)*Math.sin(dec)+Math.cos(lat)*Math.cos(dec)*Math.cos(angle);
 const north=Math.cos(lat)*Math.sin(dec)-Math.sin(lat)*Math.cos(dec)*Math.cos(angle);
 const elevationDegrees=Math.asin(Math.max(-1,Math.min(1,up)))/RAD;
 const morning=angle<=0;
 // Remap the artistic palette to solar elevation instead of assuming 6am/6pm
 // sunrise/sunset all year. Normalize the daylight arc around solar noon
 // so the palette cannot jump between morning and evening at the winter apex.
 const sunriseAngle=Math.acos(Math.max(-1,Math.min(1,-Math.tan(lat)*Math.tan(dec))));
 const daylightPhase=1-Math.abs(angle)/Math.max(.001,sunriseAngle);
 const paletteHour=elevationDegrees>=0?mix(morning?6.1:18.15,12,daylightPhase):elevationDegrees>=-6?mix(morning?6.1:18.15,morning?5:19.6,-elevationDegrees/6):mix(morning?5:19.6,morning?0:24,(-elevationDegrees-6)/12);
 return {civilHour,month:part('month'),label:String(h).padStart(2,'0')+':'+String(m).padStart(2,'0')+' Detroit',paletteHour,direction:[east,up,-north],elevationDegrees};
}
/** At most one astronomical calculation per UTC second, including after tab resume. */
export class DetroitLiveClock{
 private second=NaN;
 private value:DetroitSkySample|undefined;
 sample(epochMs=Date.now()):DetroitSkySample{
  const second=Math.floor(epochMs/1000);
  if(!this.value||this.second!==second){this.value=detroitSkyAt(second*1000);this.second=second;}
  return this.value;
 }
}
