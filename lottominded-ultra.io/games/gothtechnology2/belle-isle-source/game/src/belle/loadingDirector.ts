import type {ParkMap} from './terrain.ts';
export type Shot='harbor'|'sprint'|'grove'|'city';
export type Area='marina'|'course'|'preserve'|'river'|'island';
export const zoneKey='belle-loading-area';
export const shots:Record<Shot,string>={
 harbor:'Harbor Vista',grove:'Nature Preserve Morning',sprint:'Hydroplane Sprint',city:'Detroit to the Riverbed'
};
export function shuffle(area:string,previous:string,random=Math.random):Shot[]{
 const ids=(Object.keys(shots) as Shot[]);
 for(let i=ids.length-1;i>0;i--){
  const j=Math.floor(random()*(i+1));[ids[i],ids[j]]=[ids[j],ids[i]];
 }
 const local:Shot|undefined=area==='preserve'?'grove':area==='course'?'sprint':area==='marina'?'harbor':undefined;
 const first=local&&local!==previous?local:
  ids.find(s=>s!==previous&&(area!=='river'||s!=='grove'))!;
 // Keep the nearby scene early without repeating the last opener.
 const lead:Shot[]=local&&local!==first?[first,local]:[first];
 return [...lead,...ids.filter(s=>!lead.includes(s))];
}
export function loadingArea(map:ParkMap,x:number,z:number,marine:boolean):Area{
 if(marine)return 'course';
 if(Math.hypot(x-3127.02,z+9.59)<265)return 'preserve';
 if(Math.hypot(x-657.085,z-737.947)<105)return 'marina';
 // Compare squared distance to full segments, including a non-repeated seam.
 const close=(points:ParkMap['island'])=>{
  for(let i=0,j=points.length-1;i<points.length;j=i++){
   const [a,b]=points[j],[u,v]=points[i],dx=u-a,dz=v-b;
   if(x<Math.min(a,u)-85||x>Math.max(a,u)+85||z<Math.min(b,v)-85||z>Math.max(b,v)+85)continue;
   const t=Math.max(0,Math.min(1,((x-a)*dx+(z-b)*dz)/(dx*dx+dz*dz||1)));
   if((x-a-t*dx)**2+(z-b-t*dz)**2<=85**2)return true;
  }return false;
 };
 if(map.outerIslets?.some(islet=>close(islet.points)))return 'marina';
 return close(map.island)||close(map.shoreline)||map.water.some(l=>close(l.points))?'river':'island';
}
export function read(key:string){try{return localStorage.getItem(key)||''}catch{return ''}}
export function write(key:string,value:string){try{localStorage.setItem(key,value)}catch{/* Storage is optional. */}}
export function rememberArea(map:ParkMap){
 let previous=read(zoneKey),next=0;
 return (ms:number,x:number,z:number,boat:boolean,sub=false)=>{
  if(!sub&&ms<next)return;
  next=ms+1800;
  const area=sub?'marina':loadingArea(map,x,z,boat);
  if(area!==previous){previous=area;write(zoneKey,area)}
 };
}
