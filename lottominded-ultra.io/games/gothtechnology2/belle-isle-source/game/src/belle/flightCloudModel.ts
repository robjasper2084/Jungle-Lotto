/** Fixed world-space cloud formations, heights in metres above the game's local datum.
 * The visual layer never changes aircraft commands, altitude, collision or weather state.
 */
export type CloudBand='low'|'middle'|'upper';
export type FlightCloud={x:number;y:number;z:number;rx:number;ry:number;rz:number;seed:number;band:CloudBand};
const clamp=(x:number)=>Math.max(0,Math.min(1,Number.isFinite(x)?x:0));
const smooth=(a:number,b:number,x:number)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t);};
const formations:readonly (readonly [number,number,CloudBand,number])[]=[
 [-580,290,'low',.2],[1000,890,'low',.7],[2470,-250,'low',.4],
 [-540,-540,'middle',.1],[420,650,'middle',.3],[1150,-520,'middle',.4],
 [-1420,1020,'middle',.6],[2010,1180,'middle',.8],[3210,420,'middle',.5],
 [-1700,-1350,'upper',.4],[230,1780,'upper',.3],[1850,-1750,'upper',.6],
 [3700,1750,'upper',.8],[-3100,280,'upper',.5],
];
/** Two overlapping lobes per formation. No camera-relative placement or random per frame. */
export function flightCloudLayout():FlightCloud[]{
 const out:FlightCloud[]=[];
 for(const [x,z,band,seed] of formations){
  const y=band==='low'?305:band==='middle'?590:1320+seed*460;
  const rx=band==='low'?310:band==='middle'?245:420;
  const ry=band==='low'?66:band==='middle'?120:245;
  const rz=band==='low'?180:band==='middle'?205:330;
  out.push({x,y,z,rx,ry,rz,seed,band});
  out.push({x:x+rx*.69,y:y+ry*.22,z:z-rz*.35,rx:rx*.78,ry:ry*.82,rz:rz*.87,seed:seed+.37,band});
 }
 return out;
}
export function flightCloudOpacity(band:CloudBand,coverage:number,density:number,humidity:number,rain:number,cameraHeight:number){
 const moisture=clamp(humidity),wet=clamp(rain);
 const sky=smooth(.14,.68,coverage);
 const low=band==='low'?(.20+.8*smooth(.38,.86,moisture+wet*.3)):1;
 return clamp(density)*sky*low*smooth(65,120,cameraHeight);
}
export function flightCloudHeightOffset(band:CloudBand,rain:number,humidity:number){
 const wet=clamp(rain),moist=clamp(humidity);
 return band==='upper'?-wet*90:band==='middle'?-wet*105:-wet*65-moist*18;
}
export function flightCloudDistanceLimit(quality:string){return quality==='smooth'?2600:4300;}
export function cloudDistanceFade(distance:number,limit:number){return 1-smooth(limit*.78,limit,distance);}
/** Bounded periodic world field; wrapping occurs beyond the local flight view. */
export function wrapFlightCloud(value:number){return ((value+6500)%14000+14000)%14000-6500;}
/** Analytic ellipsoid occupancy used for diagnostics, not a collision volume. */
export function cloudEnvelope(cloud:FlightCloud,x:number,y:number,z:number){
 const d=Math.hypot((x-cloud.x)/cloud.rx,(y-cloud.y)/cloud.ry,(z-cloud.z)/cloud.rz);
 return 1-smooth(.28,1,d);
}
