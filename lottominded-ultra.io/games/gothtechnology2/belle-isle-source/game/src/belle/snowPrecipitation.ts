/** Reported snowfall drives visual intensity, not measured snowfall rate or depth. */
export function reportedSnowStrength(codes:readonly string[],description:string):number{
 const snowCodes=codes.filter(code=>/SN|SG/.test(code)&&!/(?:BL|DR)SN/.test(code));
 if(snowCodes.length)return Math.max(...snowCodes.map(code=>code.startsWith('+')?.9:code.startsWith('-')?.25:.6));
 // Blowing/drifting snow is not necessarily falling snow.
 const words=description.toLowerCase().replace(/\b(?:blowing|drifting)\s+snow\b/g,'').replace(/\bsnow\s+depth\b/g,'');
 if(!/\bsnow(?:\b|fall)/.test(words))return 0;
 return /\bheavy\s+snow/.test(words)?.9:/\blight\s+snow/.test(words)?.25:.6;
}
const unit=(n:number)=>Number.isFinite(n)?Math.max(0,Math.min(1,n)):0;
export type PrecipitationAllocation={rain:number;snow:number;total:number};
/** Share the existing instance pool. No new draw, geometry or physics state. */
export function allocatePrecipitation(rain:number,snow:number,quality:string,visible:boolean,out:PrecipitationAllocation):PrecipitationAllocation{
 const r=unit(rain),s=unit(snow),sum=r+s,capacity=quality==='smooth'?180:720;
 const total=visible?Math.ceil(capacity*Math.min(1,sum)):0;
 out.snow=sum>0?Math.round(total*s/sum):0;out.rain=total-out.snow;out.total=total;return out;
}
